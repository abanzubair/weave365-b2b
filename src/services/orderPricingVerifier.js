/**
 * @file src/services/orderPricingVerifier.js
 * @description Authoritative server-side order pricing, catalog/stock, shipping, coupon,
 * and settlement verifier for storefront checkout gateways (PayPal, Cashfree, PhonePe).
 *
 * Never trusts client-supplied item prices, subtotal, shipping fees, coupon discounts,
 * exchange rates, or authenticated user_id.
 */

import { ALL_EXISTING_COUNTRIES } from '../constants/allCountries.js';
import {
  PAYPAL_SUPPORTED_CURRENCIES,
  isPayPalCurrencySupported,
  isPayPalZeroDecimalCurrency,
  formatPayPalAmount,
  toPayPalMinorUnits,
  fromPayPalMinorUnits,
} from '../constants/paypal.js';
import { getExchangeRates, DEFAULT_BASELINE_RATES } from './exchangeRateService.js';
import {
  calculateLocalizedHybridCartTotals,
  roundCurrency,
} from './pricingService.js';
import {
  calculateInternationalShippingQuotes,
  convertShippingInrToCurrency,
  getDefaultShippingPartners,
  loadShippingPartnersFromSupabase,
} from './internationalShippingService.js';
import { getCachedSheetDataRow, getOrFetchEdgeCached, isRealSupabaseClient } from '../utils/edgeDataCache.js';
import { fetchProductsByIdentifiers, getUnifiedCatalog } from './catalogRepository.js';
import { isWholesaleProduct } from '../utils/categoryHelpers.js';
import { calculatePartialCodBreakdown } from '../utils/codUtils.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const FIRST_ORDER_CODE_PATTERN = /^(?:WELCOME|FIRST)\d*$|^FIRST[-_]?ORDER/i;
const FIRST_ORDER_DESC_PATTERN = /first[- ]order|new (?:customer|buyer)s? only/i;

const TERMINATED_ORDER_STATUSES = new Set([
  'cancelled',
  'canceled',
  'refunded',
  'expired',
  'failed',
]);

const NON_QUALIFYING_ORDER_STATUSES = new Set([
  ...TERMINATED_ORDER_STATUSES,
  'pending_payment',
  'payment_pending',
  'awaiting_shipping_quote',
  'new',
]);

const QUALIFYING_PAYMENT_STATUSES = new Set([
  'PAID',
  'PARTIALLY_PAID',
  'COMPLETED',
  'SUCCESS',
  'CAPTURED',
  'PAYMENT_RECEIVED',
]);

/**
 * Determines whether a coupon is restricted to first-time buyers.
 */
export function isFirstOrderCoupon(coupon) {
  if (!coupon || typeof coupon !== 'object') return false;
  if (coupon.first_order_only === true) return true;
  const code = String(coupon.code || '').trim().toUpperCase();
  if (code && FIRST_ORDER_CODE_PATTERN.test(code)) return true;
  const description = String(coupon.description || '').trim();
  if (description && FIRST_ORDER_DESC_PATTERN.test(description)) return true;
  return false;
}

/**
 * Returns true if an order row represents a real non-cancelled/paid/fulfilled order.
 * Cancelled, refunded, expired, and failed orders are checked FIRST so they never
 * disqualify a buyer even if payment_status remained PAID/COMPLETED.
 */
export function isDisqualifyingPriorOrder(order) {
  if (!order || typeof order !== 'object') return false;
  const status = String(order.status || '').trim().toLowerCase();
  if (status && TERMINATED_ORDER_STATUSES.has(status)) {
    return false;
  }

  const paymentStatus = String(order.payment_status || '').trim().toUpperCase();
  if (QUALIFYING_PAYMENT_STATUSES.has(paymentStatus)) {
    return true;
  }
  if (!status) return false;
  return !NON_QUALIFYING_ORDER_STATUSES.has(status);
}

/**
 * Builds sanitized PostgREST `.or()` filter conditions for buyer identity fields.
 */
export function buildBuyerLookupConditions(
  { userId = null, email = '', phone = '' },
  { emailCol = 'buyer_email', phoneCol = 'buyer_phone' } = {}
) {
  const conditions = [];
  const rawUserId = String(userId || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhoneDigits = String(phone || '').replace(/[^0-9]/g, '');

  if (rawUserId && UUID_PATTERN.test(rawUserId)) {
    conditions.push(`user_id.eq.${rawUserId}`);
  }
  if (cleanEmail && EMAIL_PATTERN.test(cleanEmail)) {
    conditions.push(`${emailCol}.eq.${cleanEmail}`);
  }
  if (cleanPhoneDigits.length >= 10) {
    conditions.push(`${phoneCol}.ilike.%${cleanPhoneDigits.slice(-10)}%`);
  }
  return conditions;
}

/**
 * Checks whether a buyer already has a prior non-cancelled/paid/delivered order.
 * Fails open when no identifiers are available or on transient lookup errors.
 */
export async function checkHasPriorCompletedOrder(supabase, { userId = null, email = '', phone = '' }) {
  if (!supabase?.from) return { hasPriorOrder: false, checked: false };

  const conditions = buildBuyerLookupConditions(
    { userId, email, phone },
    { emailCol: 'email', phoneCol: 'phone' }
  );
  if (conditions.length === 0) {
    return { hasPriorOrder: false, checked: false };
  }

  try {
    const { data: priorOrders, error } = await supabase
      .from('orders')
      .select('id, status, payment_status')
      .or(conditions.join(','))
      .limit(25);

    if (error) {
      console.warn('[orderPricingVerifier] Prior orders lookup notice:', error.message);
      return { hasPriorOrder: false, checked: false };
    }

    const hasPriorOrder = Array.isArray(priorOrders) && priorOrders.some(isDisqualifyingPriorOrder);
    return { hasPriorOrder, checked: true };
  } catch (err) {
    console.warn('[orderPricingVerifier] Prior orders lookup exception:', err);
    return { hasPriorOrder: false, checked: false };
  }
}

const OPTIONAL_ORDER_COLUMNS = [
  'shipping_partner',
  'shipping_zone',
  'billed_weight_kg',
  'shipping_notes',
];

function isMissingColumnSchemaError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return code === 'PGRST204' || code === '42703' || /column|schema cache/i.test(msg);
}

function stripOptionalOrderColumns(payload) {
  const cleaned = { ...payload };
  for (const col of OPTIONAL_ORDER_COLUMNS) {
    delete cleaned[col];
  }
  return cleaned;
}

/**
 * Inserts an order row with graceful fallback if optional shipping columns
 * (`shipping_partner`, `shipping_zone`, `billed_weight_kg`, `shipping_notes`)
 * are not yet present in Supabase schema cache.
 */
export async function insertOrderWithSchemaFallback(supabase, orderPayload, selectCols = 'id, order_number') {
  let res = await supabase
    .from('orders')
    .insert(orderPayload)
    .select(selectCols)
    .single();

  if (res?.error && isMissingColumnSchemaError(res.error)) {
    console.warn('[orderPricingVerifier] Retrying orders insert without optional shipping columns:', res.error.message);
    res = await supabase
      .from('orders')
      .insert(stripOptionalOrderColumns(orderPayload))
      .select(selectCols)
      .single();
  }
  return res;
}

/**
 * Updates an order row by id with graceful fallback if optional shipping columns
 * are not yet present in Supabase schema cache.
 */
export async function updateOrderWithSchemaFallback(supabase, orderId, updatePayload, selectCols = null) {
  const execUpdate = async (payload) => {
    const base = supabase.from('orders').update(payload).eq('id', orderId);
    return selectCols && typeof base.select === 'function' ? await base.select(selectCols) : await base;
  };

  let res = await execUpdate(updatePayload);
  if (res?.error && isMissingColumnSchemaError(res.error)) {
    console.warn('[orderPricingVerifier] Retrying orders update without optional shipping columns:', res.error.message);
    res = await execUpdate(stripOptionalOrderColumns(updatePayload));
  }
  return res;
}

function firstPositiveNumber(...values) {
  for (const val of values) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

function parseVariantCodeMarker(rawCode = '') {
  const value = String(rawCode || '').trim();
  const marker = '::color=';
  const idx = value.indexOf(marker);
  if (idx === -1) return { baseCode: value, encodedColor: '' };
  let encodedColor = '';
  try {
    encodedColor = decodeURIComponent(value.slice(idx + marker.length));
  } catch {
    encodedColor = value.slice(idx + marker.length);
  }
  return { baseCode: value.slice(0, idx).trim(), encodedColor: encodedColor.trim() };
}

function applyStockOverridesToCatalog(products, stockRows) {
  if (!Array.isArray(products) || !Array.isArray(stockRows) || stockRows.length === 0) {
    return Array.isArray(products) ? products : [];
  }
  const stockMap = new Map();
  for (const row of stockRows) {
    if (row?.product_id) {
      stockMap.set(String(row.product_id).trim().toLowerCase(), row);
    }
  }
  return products.map((product) => {
    if (!product || typeof product !== 'object') return product;
    const key = String(product.id || product.groupKey || '').trim().toLowerCase();
    const override = stockMap.get(key);
    if (!override) return product;
    const stockKey = String(override.stock_status || '').toLowerCase();
    return {
      ...product,
      stockStatusOverride: stockKey || product.stockStatusOverride,
      stockStatusLabel: override.stock_status_label || product.stockStatusLabel,
      isOutOfStock: stockKey === 'out-of-stock',
      isArchived: stockKey === 'archived' || Boolean(product.isArchived),
    };
  });
}

function mapSellerProduct(sp) {
  if (!sp || !sp.sku) return null;
  const baseSku = String(sp.sku).trim();
  const colors = Array.isArray(sp.colors) ? sp.colors : [];
  const wholesalePrice = Number(sp.wholesale_price) || 0;
  const variants = colors.map((c, idx) => ({
    code: c.sku || `${baseSku}-${idx + 1}`,
    color: c.color || '',
    image: c.image_url || sp.cover_image || '',
    prices: {
      mrp: wholesalePrice || null,
      b2r: wholesalePrice || null,
      single: wholesalePrice || null,
    },
  }));
  return {
    id: baseSku,
    groupKey: baseSku,
    category: sp.category || 'Saree',
    title: sp.title || `${sp.fabric || ''} ${sp.work || ''} ${sp.category || 'Product'}`.trim(),
    variants,
    colorOptions: colors.map((c) => ({ name: c.color || 'Standard', image: c.image_url || sp.cover_image || '' })),
    totalColors: colors.length || variants.length || 1,
    isOutOfStock: false,
    isArchived: false,
  };
}

/**
 * Verifies the optional Bearer JWT from the Authorization header via Supabase Auth.
 * Never trusts unauthenticated body.user_id.
 *
 * @param {Request} request
 * @param {Object} supabase
 * @returns {Promise<{ userId: string|null, authEmail: string|null }>}
 */
export async function verifyRequestUser(request, supabase) {
  const authHeader = request?.headers?.get('authorization') || request?.headers?.get('Authorization') || '';
  const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!bearerToken || !supabase?.auth?.getUser) {
    return { userId: null, authEmail: null };
  }

  try {
    const { data, error } = await supabase.auth.getUser(bearerToken);
    if (!error && data?.user?.id) {
      return {
        userId: data.user.id,
        authEmail: data.user.email ? String(data.user.email).trim().toLowerCase() : null,
      };
    }
  } catch (err) {
    console.warn('[orderPricingVerifier] Optional JWT verification note:', err?.message || err);
  }
  return { userId: null, authEmail: null };
}

/**
 * Loads the authoritative catalog from Supabase (`products` + `product_variants`).
 *
 * @param {Object} supabase
 * @returns {Promise<Array<Object>>}
 */
export async function loadVerifiedCatalog(supabase) {
  if (!supabase?.from) return [];

  try {
    const { products } = await getUnifiedCatalog(supabase, {
      includeArchived: true,
      includeCost: false,
      includeWholesale: false,
    });
    return Array.isArray(products) ? products.filter((p) => !isWholesaleProduct(p)) : [];
  } catch (err) {
    console.error('[orderPricingVerifier] Failed to load verified catalog:', err?.message || err);
    return [];
  }
}

/**
 * Loads merged country pricing configs matching countryPricingHandler.js.
 *
 * @param {Object} supabase
 * @returns {Promise<Array<Object>>}
 */
export async function loadVerifiedCountryConfigs(supabase) {
  let sheetCountries = [];
  if (supabase?.from) {
    try {
      const sheetData = await getCachedSheetDataRow(supabase, 'country_pricing_config');
      if (sheetData?.csv_data) {
        const parsed = typeof sheetData.csv_data === 'string'
          ? JSON.parse(sheetData.csv_data)
          : sheetData.csv_data;
        if (Array.isArray(parsed) && parsed.length > 0) {
          sheetCountries = parsed;
        }
      }
    } catch {
      // Optional backup config
    }

    try {
      const useEdgeCache = isRealSupabaseClient(supabase);
      const dbRows = await getOrFetchEdgeCached(
        'table:country_pricing_configs',
        async () => {
          const { data, error: dbErr } = await supabase
            .from('country_pricing_configs')
            .select('*');
          if (dbErr) return null;
          return Array.isArray(data) ? data : [];
        },
        { ttlSeconds: 1800, r2TtlSeconds: 21600, bypass: !useEdgeCache }
      );
      if (Array.isArray(dbRows) && dbRows.length > 0) {
        return dbRows.map((r) => {
          const code = String(r.code || '').trim().toUpperCase();
          const sheetMatch = sheetCountries.find((sc) => String(sc.code || '').trim().toUpperCase() === code);
          const shippingVal = Number(
            r.shipping_fee ??
            r.shipping_rate ??
            sheetMatch?.shippingRate ??
            sheetMatch?.shippingFee ??
            sheetMatch?.shipping_fee ??
            0
          );
          const shippingUnit = String(r.shipping_unit || sheetMatch?.shippingUnit || 'kg').toLowerCase() === 'g' ? 'g' : 'kg';
          return {
            code,
            name: String(r.name || sheetMatch?.name || code).trim(),
            currency: String(r.currency || sheetMatch?.currency || 'USD').trim().toUpperCase(),
            currencySymbol: String(r.currency_symbol || sheetMatch?.currencySymbol || r.currency || '').trim(),
            markupPercent: Number(r.markup_percent ?? sheetMatch?.markupPercent ?? 0) || 0,
            shippingFee: Number.isFinite(shippingVal) ? Math.max(0, shippingVal) : 0,
            shippingRate: Number.isFinite(shippingVal) ? Math.max(0, shippingVal) : 0,
            shippingUnit,
            enabled: r.enabled !== false,
            isBase: Boolean(r.is_base),
          };
        });
      }
    } catch {
      // Fall back to sheet or baseline countries
    }
  }

  if (sheetCountries.length > 0) {
    return sheetCountries.map((c) => {
      const shippingVal = Number(c.shippingRate ?? c.shippingFee ?? c.shipping_fee ?? 0);
      return {
        code: String(c.code || '').trim().toUpperCase(),
        name: String(c.name || '').trim(),
        currency: String(c.currency || 'USD').trim().toUpperCase(),
        currencySymbol: String(c.currencySymbol || c.currency || '').trim(),
        markupPercent: Number(c.markupPercent || 0) || 0,
        shippingFee: Number.isFinite(shippingVal) ? Math.max(0, shippingVal) : 0,
        shippingRate: Number.isFinite(shippingVal) ? Math.max(0, shippingVal) : 0,
        shippingUnit: String(c.shippingUnit || 'kg').toLowerCase() === 'g' ? 'g' : 'kg',
        enabled: c.enabled !== false,
        isBase: Boolean(c.isBase),
      };
    });
  }

  return ALL_EXISTING_COUNTRIES.map((c) => ({
    ...c,
    code: String(c.code || '').trim().toUpperCase(),
    currency: String(c.currency || 'USD').trim().toUpperCase(),
    markupPercent: Number(c.markupPercent || 0) || 0,
    shippingFee: Number(c.shippingFee || 0) || 0,
    shippingRate: Number(c.shippingRate || c.shippingFee || 0) || 0,
    shippingUnit: 'kg',
    enabled: c.enabled !== false,
  }));
}

export function buildPayPalBreakdownAndItems({
  tierEntries,
  settlementCurrency,
  settlementAmount,
  shippingAmountInr,
  discountAmountInr,
  shippingInDisplay,
  discountInDisplay,
  convertedToUsd,
  usdRate,
}) {
  const targetMinor = toPayPalMinorUnits(settlementAmount, settlementCurrency);
  if (targetMinor <= 0 || !Array.isArray(tierEntries) || tierEntries.length === 0) {
    return { items: undefined, breakdown: undefined };
  }

  const paypalItems = [];
  let itemTotalMinor = 0;

  for (const entry of tierEntries) {
    const qty = Math.max(1, Math.round(Number(entry.quantity) || 1));
    const unitRaw = convertedToUsd
      ? roundCurrency(entry.unitInr * usdRate, 'USD')
      : entry.unitDisplay;
    const unitMinor = toPayPalMinorUnits(unitRaw, settlementCurrency);
    if (unitMinor <= 0) {
      return { items: undefined, breakdown: undefined };
    }
    const formattedUnit = formatPayPalAmount(fromPayPalMinorUnits(unitMinor, settlementCurrency), settlementCurrency);
    const label = entry.tierLabel
      ? `${entry.title} (${entry.tierLabel})`
      : entry.title;

    paypalItems.push({
      name: String(label || 'Banarasi Handloom Textile').trim().slice(0, 127),
      sku: String(entry.sku || 'W365-ITEM').trim().slice(0, 127),
      unit_amount: {
        currency_code: settlementCurrency,
        value: formattedUnit,
      },
      quantity: String(qty),
      category: 'PHYSICAL_GOODS',
    });
    itemTotalMinor += unitMinor * qty;
  }

  let shippingMinor = toPayPalMinorUnits(
    convertedToUsd ? roundCurrency(shippingAmountInr * usdRate, 'USD') : shippingInDisplay,
    settlementCurrency
  );
  let discountMinor = toPayPalMinorUnits(
    convertedToUsd ? roundCurrency(discountAmountInr * usdRate, 'USD') : discountInDisplay,
    settlementCurrency
  );

  // Reconcile minor-unit FX rounding delta (<= a few cents) or omit breakdown safely
  const delta = targetMinor - (itemTotalMinor + shippingMinor - discountMinor);
  if (delta !== 0) {
    if (delta < 0 && Math.abs(delta) <= Math.max(2, paypalItems.length)) {
      discountMinor += Math.abs(delta);
    } else if (delta > 0 && discountMinor >= delta) {
      discountMinor -= delta;
    } else if (delta > 0 && shippingMinor > 0 && delta <= 5) {
      shippingMinor += delta;
    }
  }

  if (
    shippingMinor < 0 ||
    discountMinor < 0 ||
    itemTotalMinor + shippingMinor - discountMinor !== targetMinor
  ) {
    return { items: undefined, breakdown: undefined };
  }

  const breakdown = {
    item_total: {
      currency_code: settlementCurrency,
      value: formatPayPalAmount(fromPayPalMinorUnits(itemTotalMinor, settlementCurrency), settlementCurrency),
    },
  };

  if (shippingMinor > 0) {
    breakdown.shipping = {
      currency_code: settlementCurrency,
      value: formatPayPalAmount(fromPayPalMinorUnits(shippingMinor, settlementCurrency), settlementCurrency),
    };
  }
  if (discountMinor > 0) {
    breakdown.discount = {
      currency_code: settlementCurrency,
      value: formatPayPalAmount(fromPayPalMinorUnits(discountMinor, settlementCurrency), settlementCurrency),
    };
  }

  return { items: paypalItems, breakdown };
}

/**
 * Validates and computes authoritative pricing, shipping, coupon discount,
 * user identity, and gateway currency settlement for storefront checkout orders.
 *
 * @param {Object} params
 * @param {Request} params.request
 * @param {Object} params.supabase
 * @param {Object} params.body
 * @param {'paypal'|'bank_transfer'|'cashfree'|'phonepe'|'quote_request'|'storefront_order'} [params.gateway='paypal']
 * @param {Array<Object>|null} [params.catalogOverride=null]
 * @param {Object|null} [params.exchangeRatesOverride=null]
 * @param {Array<Object>|null} [params.partnersOverride=null]
 * @param {boolean} [params.allowAwaitingQuote=false]
 * @returns {Promise<Object>}
 */
export async function verifyOrderPricing({
  request,
  supabase,
  body = {},
  gateway = 'paypal',
  catalogOverride = null,
  exchangeRatesOverride = null,
  partnersOverride = null,
  allowAwaitingQuote = false,
}) {
  const deliveryDetails = body?.delivery_details || {};
  const dropshipDetails = body?.dropship_details || {};
  const rawItems = body?.items;

  const fullName = String(deliveryDetails.full_name || '').trim();
  const phone = String(deliveryDetails.phone_number || '').trim();
  const addr1 = String(deliveryDetails.address_line1 || '').trim();
  const city = String(deliveryDetails.city || '').trim();
  const state = String(deliveryDetails.state || '').trim();
  const pincode = String(deliveryDetails.pincode || '').trim();

  if (!fullName || !phone || !addr1 || !city || !state || !pincode) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_DELIVERY_DETAILS',
      error: 'Recipient name, phone, address, city, state, and postal code are required.',
    };
  }

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CART',
      error: 'Cart cannot be empty.',
    };
  }

  const shippingMode = String(body?.shipping_mode || 'standard').trim().toLowerCase() === 'dropship'
    ? 'dropship'
    : 'standard';
  const isDropship = shippingMode === 'dropship';
  const shippingSpeed = String(body?.shipping_speed || 'standard').trim().toLowerCase() === 'expedited'
    ? 'expedited'
    : 'standard';

  const senderCountry = String(dropshipDetails?.sender_country || deliveryDetails?.dropship_sender_country || '').trim();
  const senderCountryIsIndia = /^(in|ind|india)$/i.test(senderCountry);

  const countryCode = String(deliveryDetails.country_code || body?.country_code || '').trim().toUpperCase();
  if (!countryCode || !/^[A-Z]{2}$/.test(countryCode)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_COUNTRY_CODE',
      error: 'A valid 2-letter destination country_code is required.',
    };
  }

  const isInternationalGateway = gateway === 'paypal' || gateway === 'bank_transfer';
  const isQuoteRequest = gateway === 'quote_request';
  const isStorefrontOrder = gateway === 'storefront_order';
  const requestedCurrency = String(body?.currency || '').trim().toUpperCase();
  if (isQuoteRequest && countryCode === 'IN') {
    return {
      ok: false,
      status: 400,
      code: 'QUOTE_NOT_REQUIRED_FOR_INDIA',
      error: 'Domestic Indian orders have instant checkout and do not require an international shipping quote.',
    };
  }
  if (isInternationalGateway && (countryCode === 'IN' || requestedCurrency === 'INR' || (isDropship && senderCountryIsIndia))) {
    return {
      ok: false,
      status: 400,
      code: gateway === 'paypal' ? 'PAYPAL_DOMESTIC_NOT_SUPPORTED' : 'BANK_TRANSFER_DOMESTIC_NOT_SUPPORTED',
      error: `${gateway === 'paypal' ? 'PayPal' : 'International bank transfer'} is only available for international non-Indian orders. Please use PhonePe or Cashfree for Indian (INR) payments.`,
    };
  }

  const countryConfigs = await loadVerifiedCountryConfigs(supabase);
  const countryRow = countryConfigs.find((c) => c.code === countryCode) || null;
  if (!countryRow) {
    return {
      ok: false,
      status: 400,
      code: 'UNSUPPORTED_COUNTRY',
      error: `Destination country "${countryCode}" is not configured for checkout.`,
    };
  }
  if (countryRow.enabled === false) {
    return {
      ok: false,
      status: 400,
      code: 'COUNTRY_DISABLED',
      error: `Checkout is currently disabled for ${countryRow.name || countryCode}.`,
    };
  }

  const rawPref = String(body?.preferred_settlement_currency || '').trim().toUpperCase();

  if (isInternationalGateway) {
    if (countryRow.currency === 'INR') {
      return {
        ok: false,
        status: 400,
        code: gateway === 'paypal' ? 'PAYPAL_DOMESTIC_NOT_SUPPORTED' : 'BANK_TRANSFER_DOMESTIC_NOT_SUPPORTED',
        error: `${gateway === 'paypal' ? 'PayPal' : 'International bank transfer'} is not available for INR countries. Please use PhonePe or Cashfree.`,
      };
    }
    const isAllowedUsdRequest = gateway === 'paypal' && requestedCurrency === 'USD' && (!rawPref || rawPref === 'USD');
    if (requestedCurrency && requestedCurrency !== countryRow.currency && !isAllowedUsdRequest) {
      return {
        ok: false,
        status: 400,
        code: 'CURRENCY_COUNTRY_MISMATCH',
        error: `Requested currency (${requestedCurrency}) does not match ${countryRow.name} (${countryRow.currency}).`,
      };
    }
  } else if (!isQuoteRequest && !isStorefrontOrder) {
    const allowedInrIndia = countryCode === 'IN' && (!requestedCurrency || requestedCurrency === 'INR');
    const allowedInrIndianDropship = isDropship && senderCountryIsIndia && (
      !requestedCurrency ||
      requestedCurrency === 'INR' ||
      requestedCurrency === countryRow.currency
    );
    if (!allowedInrIndia && !allowedInrIndianDropship) {
      return {
        ok: false,
        status: 400,
        code: 'GATEWAY_INR_ONLY',
        error: `${gateway === 'phonepe' ? 'PhonePe' : 'Cashfree'} is enabled for Indian (INR) payments only. International orders use PayPal or International Bank Transfer.`,
      };
    }
  }

  // Verify authenticated user (never trust raw body.user_id)
  const { userId: verifiedUserId, authEmail } = await verifyRequestUser(request, supabase);

  // Load ONLY the products referenced by the ordered items (unless catalogOverride is passed in tests)
  let catalogList;
  if (Array.isArray(catalogOverride)) {
    catalogList = catalogOverride;
    if (catalogList.length === 0) {
      return {
        ok: false,
        status: 503,
        code: 'CATALOG_UNAVAILABLE',
        error: 'Product catalog is temporarily unavailable for price verification.',
      };
    }
  } else {
    const itemIdSet = new Set();
    for (const rawItem of rawItems) {
      const { baseCode } = parseVariantCodeMarker(rawItem?.variant_code || rawItem?.sku || '');
      const candidates = [
        rawItem?.product_id,
        rawItem?.productGroupKey,
        baseCode,
        baseCode && baseCode.includes('-') ? baseCode.split('-')[0] : null,
        rawItem?.variant_code,
        rawItem?.sku,
      ];
      for (const c of candidates) {
        const trimmed = String(c || '').trim();
        if (trimmed) itemIdSet.add(trimmed);
      }
    }

    try {
      catalogList = await fetchProductsByIdentifiers(supabase, Array.from(itemIdSet), {
        includeArchived: true,
        includeCost: false,
        includeWholesale: false,
      });
    } catch (err) {
      console.error('[orderPricingVerifier] Targeted catalog lookup failed:', err?.message || err);
      return {
        ok: false,
        status: 503,
        code: 'CATALOG_UNAVAILABLE',
        error: 'Product catalog is temporarily unavailable for price verification.',
      };
    }
  }

  const matchedItems = [];
  let totalGrams = 0;

  for (const rawItem of rawItems) {
    const qty = Number(rawItem?.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 500) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_QUANTITY',
        error: 'Each item quantity must be an integer between 1 and 500.',
      };
    }

    const { baseCode, encodedColor } = parseVariantCodeMarker(rawItem?.variant_code || rawItem?.sku || '');
    const skuRaw = String(baseCode || rawItem?.product_id || rawItem?.productGroupKey || '').trim();
    const skuLower = skuRaw.toLowerCase();
    const parentIdRaw = String(rawItem?.product_id || rawItem?.productGroupKey || '').trim().toLowerCase();
    const baseSku = skuLower.includes('-') ? skuLower.split('-')[0].trim() : skuLower;

    const matchedProduct = catalogList.find((p) => {
      const pId = String(p?.id || '').trim().toLowerCase();
      const pGroup = String(p?.groupKey || '').trim().toLowerCase();
      if (parentIdRaw && (pId === parentIdRaw || pGroup === parentIdRaw)) return true;
      if (skuLower && (pId === skuLower || pGroup === skuLower)) return true;
      if (baseSku && (pId === baseSku || pGroup === baseSku)) return true;
      return Array.isArray(p?.variants) && p.variants.some((v) => String(v?.code || '').trim().toLowerCase() === skuLower);
    });

    if (!matchedProduct) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PRODUCT_SKU',
        error: `Unknown product SKU: ${skuRaw || 'unknown'}`,
      };
    }

    if (isWholesaleProduct(matchedProduct)) {
      return {
        ok: false,
        status: 403,
        code: 'WHOLESALE_PRODUCT_NOT_ALLOWED',
        error: `Wholesale lot "${skuRaw || matchedProduct.id}" cannot be ordered through retail checkout. Please enquire on WhatsApp.`,
      };
    }

    if (matchedProduct.isArchived || matchedProduct.isOutOfStock || matchedProduct.stockStatusOverride === 'out-of-stock' || matchedProduct.stockStatusOverride === 'archived') {
      return {
        ok: false,
        status: 409,
        code: 'OUT_OF_STOCK',
        error: `${matchedProduct.title || matchedProduct.id} is currently out of stock.`,
      };
    }

    const colorRaw = String(rawItem?.color || rawItem?.selectedColorName || encodedColor || '').trim();
    const colorLower = colorRaw.toLowerCase();

    let matchedVariant = Array.isArray(matchedProduct.variants)
      ? matchedProduct.variants.find((v) => skuLower && String(v?.code || '').trim().toLowerCase() === skuLower)
      : null;

    if (!matchedVariant && colorLower && Array.isArray(matchedProduct.variants)) {
      matchedVariant = matchedProduct.variants.find(
        (v) => String(v?.color || '').trim().toLowerCase() === colorLower
      );
    }
    if (!matchedVariant && Array.isArray(matchedProduct.variants) && matchedProduct.variants.length > 0) {
      matchedVariant = matchedProduct.variants[0];
    }

    if (matchedVariant?.isOutOfStock || matchedVariant?.isArchived || matchedVariant?.stockStatusOverride === 'out-of-stock') {
      return {
        ok: false,
        status: 409,
        code: 'OUT_OF_STOCK',
        error: `${matchedProduct.title || matchedProduct.id} (${colorRaw || matchedVariant?.code || 'selected variant'}) is out of stock.`,
      };
    }

    const stockStatus = String(
      matchedVariant?.stockStatusOverride || matchedProduct?.stockStatusOverride || ''
    ).toLowerCase();
    const rawTrackedStock =
      matchedVariant?.availableStock ??
      matchedVariant?.stock ??
      matchedVariant?.quantity ??
      matchedProduct?.availableStock ??
      matchedProduct?.stock ??
      matchedProduct?.quantity;
    if (
      stockStatus !== 'pre-order' &&
      rawTrackedStock !== undefined &&
      rawTrackedStock !== null &&
      rawTrackedStock !== '' &&
      Number.isFinite(Number(rawTrackedStock))
    ) {
      const trackedQty = Number(rawTrackedStock);
      if (trackedQty <= 0) {
        return {
          ok: false,
          status: 409,
          code: 'OUT_OF_STOCK',
          error: `${matchedProduct.title || matchedProduct.id} is currently out of stock.`,
        };
      }
      if (qty > trackedQty) {
        return {
          ok: false,
          status: 400,
          code: 'INSUFFICIENT_STOCK',
          error: `Only ${trackedQty} units of ${matchedProduct.title || matchedProduct.id} are currently in stock.`,
        };
      }
    }

    const fallbackPrices = matchedProduct.variants?.[0]?.prices || {};
    const rawPrices = matchedVariant?.prices || fallbackPrices;
    const baseWholesaleInr = firstPositiveNumber(rawPrices.mrp, rawPrices.offer, matchedProduct.wholesale_price, matchedProduct.wholesalePrice);
    const baseResellerInr = firstPositiveNumber(
      rawPrices.b2r,
      rawPrices.single,
      rawPrices.reseller,
      matchedVariant?.price,
      matchedProduct.resellerPrice,
      matchedProduct.reseller_price,
      matchedProduct.price,
      matchedProduct.retail_price,
      baseWholesaleInr
    );

    if (baseResellerInr <= 0 && baseWholesaleInr <= 0) {
      return {
        ok: false,
        status: 400,
        code: 'UNPRICED_PRODUCT_SKU',
        error: `Product SKU "${skuRaw || matchedProduct.id}" has no valid price.`,
      };
    }

    const normalizedVariant = {
      ...(matchedVariant || {}),
      code: matchedVariant?.code || skuRaw || String(matchedProduct.id || ''),
      prices: {
        ...fallbackPrices,
        ...rawPrices,
        mrp: baseWholesaleInr || baseResellerInr,
        b2r: baseResellerInr || baseWholesaleInr,
      },
    };

    const explicitGrams = matchedVariant?.weight_grams ?? matchedProduct?.weight_grams;
    const rawW = matchedVariant?.weight ?? matchedProduct?.weight;
    let grams = 1200;
    if (explicitGrams !== undefined && explicitGrams !== null && explicitGrams !== '' && Number.isFinite(Number(explicitGrams)) && Number(explicitGrams) > 0) {
      grams = Number(explicitGrams);
    } else if (rawW !== undefined && rawW !== null && rawW !== '' && Number.isFinite(Number(rawW)) && Number(rawW) > 0) {
      const numW = Number(rawW);
      grams = numW > 20 ? numW : numW * 1000;
    }
    totalGrams += Math.round(grams) * qty;

    matchedItems.push({
      productGroupKey: String(matchedProduct.id || matchedProduct.groupKey || rawItem?.product_id || ''),
      product: matchedProduct,
      variant: normalizedVariant,
      colorOptions: matchedProduct.colorOptions || [],
      quantity: qty,
      color: colorRaw || matchedVariant?.color || 'Standard',
      rawItem,
    });
  }

  // Load exchange rates
  let rates = DEFAULT_BASELINE_RATES;
  let rateMeta = { provider: 'Baseline Fallback', lastUpdated: new Date().toISOString() };
  if (exchangeRatesOverride && typeof exchangeRatesOverride === 'object') {
    rates = { ...DEFAULT_BASELINE_RATES, ...exchangeRatesOverride, INR: 1 };
    rateMeta = { provider: 'Override', lastUpdated: new Date().toISOString() };
  } else {
    try {
      const rateRes = await getExchangeRates();
      if (rateRes?.rates) {
        rates = { ...DEFAULT_BASELINE_RATES, ...rateRes.rates, INR: 1 };
        rateMeta = {
          provider: rateRes.provider || 'ExchangeRate-API',
          lastUpdated: rateRes.lastUpdated || new Date().toISOString(),
        };
      }
    } catch {
      // Fallback to baseline rates
    }
  }

  const displayCurrency = (gateway !== 'paypal' && isDropship && senderCountryIsIndia)
    ? 'INR'
    : countryRow.currency;
  const displaySymbol = displayCurrency === 'INR' ? '₹' : (countryRow.currencySymbol || displayCurrency);

  const fxDisplayRate = displayCurrency === 'INR'
    ? 1
    : (Number(rates?.[displayCurrency]) || Number(DEFAULT_BASELINE_RATES[displayCurrency]) || 0);
  if (displayCurrency !== 'INR' && (!Number.isFinite(fxDisplayRate) || fxDisplayRate <= 0)) {
    return {
      ok: false,
      status: 400,
      code: 'EXCHANGE_RATE_UNAVAILABLE',
      error: `Exchange rate unavailable for ${displayCurrency}.`,
    };
  }

  const displayCountryConfig = {
    code: countryRow.code,
    name: countryRow.name,
    currency: displayCurrency,
    currencySymbol: displaySymbol,
    markupPercent: countryRow.markupPercent,
  };
  const inrCountryConfig = {
    code: countryRow.code,
    name: countryRow.name,
    currency: 'INR',
    currencySymbol: '₹',
    markupPercent: countryRow.markupPercent,
  };

  const displayTotals = calculateLocalizedHybridCartTotals(matchedItems, null, displayCountryConfig, rates);
  const inrTotals = calculateLocalizedHybridCartTotals(matchedItems, null, inrCountryConfig, rates);

  const verifiedSubtotal = roundCurrency(displayTotals.subtotal, displayCurrency);
  const markedUpInrSubtotal = roundCurrency(inrTotals.subtotal, 'INR');

  // Reconcile verified line items & PayPal tier entries directly from hybrid groups
  const verifiedItems = [];
  const tierEntries = [];

  for (const grp of displayTotals.groups || []) {
    const inrGrp = (inrTotals.groups || []).find((ig) => ig.key === grp.key) || grp;
    const p = grp.pricing || {};
    const pInr = inrGrp.pricing || {};
    const setSize = Math.max(1, Number(p.setSize) || 1);
    const completeSets = Number(p.completeSets) || 0;
    const extraPieces = Number(p.extraPieces) || 0;
    let remainingWholesaleQty = completeSets * setSize;

    const firstItem = grp.items[0];
    const groupTitle = String(grp.product?.title || firstItem?.rawItem?.product_title || 'Banarasi Handloom Textile').trim();
    const groupSku = String(firstItem?.variant?.code || grp.key || 'W365').trim();

    if (completeSets > 0) {
      tierEntries.push({
        title: groupTitle,
        tierLabel: extraPieces > 0 ? 'Wholesale Set' : '',
        sku: groupSku,
        quantity: completeSets * setSize,
        unitDisplay: Number(p.wholesalePrice) || 0,
        unitInr: Number(pInr.wholesalePrice) || 0,
      });
    }
    if (extraPieces > 0) {
      tierEntries.push({
        title: groupTitle,
        tierLabel: completeSets > 0 ? 'Single Piece' : '',
        sku: groupSku,
        quantity: extraPieces,
        unitDisplay: Number(p.resellerPrice) || 0,
        unitInr: Number(pInr.resellerPrice) || 0,
      });
    }

    for (const item of grp.items) {
      const qty = item.quantity;
      const wholesaleUnitsForRow = Math.min(qty, remainingWholesaleQty);
      const resellerUnitsForRow = qty - wholesaleUnitsForRow;
      remainingWholesaleQty -= wholesaleUnitsForRow;

      const rowDisplayTotal = roundCurrency(
        wholesaleUnitsForRow * (Number(p.wholesalePrice) || 0) +
        resellerUnitsForRow * (Number(p.resellerPrice) || 0),
        displayCurrency
      );
      const rowInrTotal = roundCurrency(
        wholesaleUnitsForRow * (Number(pInr.wholesalePrice) || 0) +
        resellerUnitsForRow * (Number(pInr.resellerPrice) || 0),
        'INR'
      );
      const effectiveUnitDisplay = roundCurrency(rowDisplayTotal / qty, displayCurrency);
      const effectiveUnitInr = roundCurrency(rowInrTotal / qty, 'INR');

      verifiedItems.push({
        product_id: item.productGroupKey,
        product_title: groupTitle,
        variant_code: item.variant.code || '',
        color: item.color || 'Standard',
        quantity: qty,
        price: effectiveUnitDisplay,
        unit_price: effectiveUnitDisplay,
        total_price: rowDisplayTotal,
        currency: displayCurrency,
        base_inr_price: effectiveUnitInr,
        thumbnail_url: item.variant?.image || item.product?.images?.[0] || item.product?.cover || null,
        custom_billed_price: item.rawItem?.custom_billed_price || dropshipDetails?.custom_billed_price || null,
        custom_discount: item.rawItem?.custom_discount || dropshipDetails?.custom_discount || null,
      });
    }
  }

  // Weight-based shipping calculation:
  // - Domestic India ('IN'): standard country_pricing_configs rate + optional ₹150/kg expedited
  // - International (!== 'IN'): multi-partner zone-slab matrix via internationalShippingService
  const totalKg = totalGrams / 1000;
  const billedWeightKg = Math.max(1, Math.ceil(totalGrams / 1000));
  let billedSlabKg = Math.max(0.5, Math.ceil((totalGrams / 1000) * 2) / 2);
  let baseShippingInr = 0;
  let expExtraInr = 0;
  let totalShippingInr = 0;
  let shippingPartner = null;
  let shippingPartnerSlug = null;
  let shippingZone = null;
  let shippingTransitEstimate = null;
  let shippingQuote = null;
  let awaitingQuote = false;
  const requestedShippingPartner = String(
    body?.shipping_partner || body?.shippingPartner || ''
  ).trim() || null;

  if (countryCode === 'IN') {
    const shippingRate = Number(countryRow.shippingRate ?? countryRow.shippingFee ?? 0);
    baseShippingInr = shippingRate > 0
      ? (countryRow.shippingUnit === 'g'
          ? Math.round(totalGrams * shippingRate)
          : Math.round(totalKg * shippingRate))
      : 0;
    expExtraInr = shippingSpeed === 'expedited' ? billedWeightKg * 150 : 0;
    totalShippingInr = baseShippingInr + expExtraInr;
  } else {
    let partnersToUse = null;
    let hasConfiguredPartners = false;
    if (Array.isArray(partnersOverride)) {
      partnersToUse = partnersOverride;
      hasConfiguredPartners = true;
    } else {
      const loaded = await loadShippingPartnersFromSupabase(supabase, {
        fallbackToSeed: false,
        activeOnly: true,
      });
      hasConfiguredPartners = loaded.hasConfiguredPartners;
      partnersToUse = loaded.partners;
    }

    const legacyCountryShippingRate = Number(countryRow.shippingRate ?? countryRow.shippingFee ?? 0);
    const useLegacyCountryFallback =
      !hasConfiguredPartners &&
      !requestedShippingPartner &&
      !isQuoteRequest &&
      legacyCountryShippingRate > 0;

    if (useLegacyCountryFallback) {
      baseShippingInr = countryRow.shippingUnit === 'g'
        ? Math.round(totalGrams * legacyCountryShippingRate)
        : Math.round(totalKg * legacyCountryShippingRate);
      expExtraInr = shippingSpeed === 'expedited' ? billedWeightKg * 150 : 0;
      totalShippingInr = baseShippingInr + expExtraInr;
    } else {
      const effectivePartners = hasConfiguredPartners
        ? partnersToUse
        : getDefaultShippingPartners().filter((p) => p.enabled !== false);
      const quoteRes = calculateInternationalShippingQuotes({
        countryCode,
        countryName: countryRow.name,
        totalGrams,
        partners: effectivePartners,
        shippingPartner: requestedShippingPartner,
      });
      billedSlabKg = quoteRes.billedSlabKg;

      if (requestedShippingPartner && !quoteRes.requestedPartnerValid) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_SHIPPING_PARTNER',
          error: quoteRes.awaitingQuote
            ? `Courier partner "${requestedShippingPartner}" is unavailable for ${countryRow.name || countryCode} (${quoteRes.billedSlabKg} kg). Manual shipping quote is required.`
            : `Courier partner "${requestedShippingPartner}" is not available or does not quote ${countryRow.name || countryCode} at ${quoteRes.billedSlabKg} kg.`,
        };
      }

      if (quoteRes.awaitingQuote || !quoteRes.selectedQuote || !(quoteRes.selectedQuote.finalRateInr > 0)) {
        awaitingQuote = true;
        if (!allowAwaitingQuote && !isQuoteRequest) {
          return {
            ok: false,
            status: 400,
            code: 'AWAITING_SHIPPING_QUOTE',
            error: `Automatic courier rate is not available for ${countryRow.name || countryCode} (${quoteRes.billedSlabKg} kg). Please submit an International Shipping Quote Request.`,
          };
        }
        baseShippingInr = 0;
        totalShippingInr = 0;
      } else {
        if (isQuoteRequest) {
          return {
            ok: false,
            status: 400,
            code: 'INSTANT_SHIPPING_AVAILABLE',
            error: `Instant courier rates are available for ${countryRow.name || countryCode}. Please select a shipping partner and complete checkout.`,
          };
        }
        const chosen = quoteRes.selectedQuote;
        baseShippingInr = chosen.finalRateInr;
        totalShippingInr = chosen.finalRateInr;
        shippingPartner = chosen.partnerName;
        shippingPartnerSlug = chosen.partnerSlug;
        shippingZone = chosen.zoneKey;
        shippingTransitEstimate = chosen.transitEstimate;
        shippingQuote = chosen;
      }
    }
  }

  const stdShippingDisplay = displayCurrency === 'INR'
    ? baseShippingInr
    : convertShippingInrToCurrency(baseShippingInr, displayCurrency, rates);
  const expExtraDisplay = expExtraInr > 0
    ? (displayCurrency === 'INR' ? expExtraInr : roundCurrency(expExtraInr * fxDisplayRate, displayCurrency))
    : 0;
  const verifiedShipping = expExtraInr > 0
    ? roundCurrency(stdShippingDisplay + expExtraDisplay, displayCurrency)
    : stdShippingDisplay;

  // Authoritative Coupon Validation (strictly one coupon per order — never stackable)
  const cleanEmail = String(body?.email || authEmail || '').trim().toLowerCase();
  const cleanPhoneDigits = String(phone || '').replace(/[^0-9]/g, '');
  const rawCouponField = body?.coupon_code;
  const rawCouponList = body?.coupon_codes;
  if (
    Array.isArray(rawCouponField) ||
    (Array.isArray(rawCouponList) && rawCouponList.length > 1) ||
    (typeof rawCouponField === 'string' && rawCouponField.includes(','))
  ) {
    return {
      ok: false,
      status: 400,
      code: 'MULTIPLE_COUPONS_NOT_ALLOWED',
      error: 'Only one coupon code can be used per order.',
    };
  }
  const normalizedCouponCode = rawCouponField ? String(rawCouponField).trim().toUpperCase() : null;
  let verifiedCoupon = null;
  let verifiedDiscount = 0;
  let verifiedDiscountInr = 0;

  if (normalizedCouponCode) {
    // Require authenticated user for ALL coupon redemptions (prevents guest abuse & email spoofing)
    if (!verifiedUserId) {
      return {
        ok: false,
        status: 401,
        code: 'LOGIN_REQUIRED',
        error: 'Please sign in to use a coupon code.',
      };
    }

    const { data: couponRow, error: couponErr } = await supabase
      .from('coupons')
      .select('*')
      .ilike('code', normalizedCouponCode)
      .maybeSingle();

    if (couponErr || !couponRow) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_COUPON',
        error: 'Invalid coupon code.',
      };
    }

    if (!couponRow.is_active) {
      return {
        ok: false,
        status: 400,
        code: 'INACTIVE_COUPON',
        error: 'This coupon code is currently inactive.',
      };
    }

    if (couponRow.expires_at && new Date(couponRow.expires_at).getTime() <= Date.now()) {
      return {
        ok: false,
        status: 400,
        code: 'EXPIRED_COUPON',
        error: 'This coupon code has expired.',
      };
    }

    const timesUsed = Number(couponRow.times_used) || 0;
    const usageLimit = Number(couponRow.usage_limit) || 1;
    if (timesUsed >= usageLimit) {
      return {
        ok: false,
        status: 400,
        code: 'COUPON_LIMIT_REACHED',
        error: 'This coupon code has reached its maximum usage limit.',
      };
    }

    const perUserLimit = Number(couponRow.per_user_limit) || 1;
    const verifiedAuthEmail = authEmail ? String(authEmail).trim().toLowerCase() : '';
    if (perUserLimit > 0) {
      try {
        const conditions = buildBuyerLookupConditions(
          { userId: verifiedUserId, email: verifiedAuthEmail, phone: cleanPhoneDigits },
          { emailCol: 'buyer_email', phoneCol: 'buyer_phone' }
        );
        if (conditions.length > 0) {
          const usageQuery = supabase
            .from('coupon_usages')
            .select('id', { count: 'exact' })
            .eq('coupon_id', couponRow.id)
            .or(conditions.join(','));
          const { count, error: countErr } = await usageQuery;
          if (!countErr && typeof count === 'number' && count >= perUserLimit) {
            return {
              ok: false,
              status: 400,
              code: 'COUPON_USER_LIMIT_REACHED',
              error: `You have already redeemed this coupon the maximum allowed times (${perUserLimit}).`,
            };
          }
        }
      } catch {
        // Non-fatal fallback
      }
    }

    if (isFirstOrderCoupon(couponRow)) {
      const { hasPriorOrder } = await checkHasPriorCompletedOrder(supabase, {
        userId: verifiedUserId,
        email: verifiedAuthEmail,
        phone: cleanPhoneDigits,
      });
      if (hasPriorOrder) {
        return {
          ok: false,
          status: 400,
          code: 'FIRST_ORDER_ONLY',
          error: 'This offer is valid for first-time buyers only. Your account or email already has a previous order with us.',
        };
      }
    }

    const convertInrToDisplay = (inrVal) =>
      displayCurrency === 'INR'
        ? Number(inrVal)
        : roundCurrency(Number(inrVal) * fxDisplayRate, displayCurrency);

    const minOrderLocalized = Number(couponRow.min_order_amount) > 0
      ? convertInrToDisplay(Number(couponRow.min_order_amount))
      : 0;
    if (minOrderLocalized > 0 && verifiedSubtotal < minOrderLocalized) {
      return {
        ok: false,
        status: 400,
        code: 'COUPON_MIN_NOT_MET',
        error: `Minimum order requirement for coupon ${couponRow.code} is not met.`,
      };
    }

    if (couponRow.discount_type === 'percentage') {
      let rawDisc = (verifiedSubtotal * Number(couponRow.discount_value || 0)) / 100;
      if (Number(couponRow.max_discount_amount) > 0) {
        rawDisc = Math.min(rawDisc, convertInrToDisplay(Number(couponRow.max_discount_amount)));
      }
      verifiedDiscount = roundCurrency(Math.max(0, Math.min(verifiedSubtotal, rawDisc)), displayCurrency);
    } else {
      const fixedDisc = convertInrToDisplay(Number(couponRow.discount_value || 0));
      verifiedDiscount = roundCurrency(Math.max(0, Math.min(verifiedSubtotal, fixedDisc)), displayCurrency);
    }

    verifiedDiscountInr = displayCurrency === 'INR'
      ? verifiedDiscount
      : roundCurrency(verifiedDiscount / fxDisplayRate, 'INR');
    verifiedCoupon = couponRow;
  }

  const verifiedDisplayTotal = roundCurrency(
    Math.max(0, verifiedSubtotal - verifiedDiscount) + verifiedShipping,
    displayCurrency
  );
  const verifiedMarkedUpInrTotal = roundCurrency(
    Math.max(0, markedUpInrSubtotal - verifiedDiscountInr) + totalShippingInr,
    'INR'
  );

  if (!Number.isFinite(verifiedDisplayTotal) || verifiedDisplayTotal <= 0 || verifiedMarkedUpInrTotal <= 0) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_ORDER_TOTAL',
      error: 'Unable to calculate a valid positive order total.',
    };
  }

  // Authoritative Partial COD (tiered advance) calculation — never trust client advance amounts.
  const wantsPartialCod = Boolean(
    body?.is_partial_cod === true ||
    String(body?.payment_mode || '').trim().toLowerCase() === 'partial_cod' ||
    String(body?.payment_method || '').trim().toLowerCase() === 'partial_cod'
  );
  let isPartialCod = false;
  let codAdvanceInr = 0;
  let codBalanceDueInr = 0;
  let gatewayChargeInr = verifiedMarkedUpInrTotal;

  if (wantsPartialCod) {
    if (gateway !== 'cashfree' && gateway !== 'phonepe') {
      return {
        ok: false,
        status: 400,
        code: 'COD_GATEWAY_UNSUPPORTED',
        error: 'Partial COD advance must be paid via PhonePe or Cashfree.',
      };
    }
    if (countryCode !== 'IN' || displayCurrency !== 'INR') {
      return {
        ok: false,
        status: 400,
        code: 'COD_INDIA_ONLY',
        error: 'Cash on Delivery (Partial Advance) is only available for Indian (INR) orders.',
      };
    }
    const excludedCodItem = matchedItems.find(
      (item) => item.product?.codEnabled === false || item.product?.cod_enabled === false
    );
    if (excludedCodItem) {
      const excludedTitle = excludedCodItem.product?.title || excludedCodItem.productGroupKey || 'Selected item';
      return {
        ok: false,
        status: 400,
        code: 'COD_PRODUCT_EXCLUDED',
        error: `"${excludedTitle}" is not eligible for Cash on Delivery. Please pay online in full.`,
      };
    }
    const codBreakdown = calculatePartialCodBreakdown(verifiedMarkedUpInrTotal);
    if (!codBreakdown.eligible) {
      return {
        ok: false,
        status: 400,
        code: 'COD_NOT_ELIGIBLE',
        error: `Orders of ₹${codBreakdown.advanceInr} or less are not eligible for Partial COD. Please pay online in full.`,
      };
    }
    isPartialCod = true;
    codAdvanceInr = codBreakdown.advanceInr;
    codBalanceDueInr = codBreakdown.balanceDueInr;
    gatewayChargeInr = codBreakdown.advanceInr;
  }

  // Settlement currency logic (for PayPal: Local supported OR USD fallback / explicit USD preference)
  const usdRate = Number(rates?.USD || DEFAULT_BASELINE_RATES.USD || 0.0118);
  const localPayPalSupported = isPayPalCurrencySupported(displayCurrency);
  const availableSettlementCurrencies = localPayPalSupported
    ? (displayCurrency === 'USD' ? ['USD'] : [displayCurrency, 'USD'])
    : ['USD'];

  if (rawPref && rawPref !== 'LOCAL' && rawPref !== 'USD' && rawPref !== displayCurrency) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_SETTLEMENT_CURRENCY',
      error: `Settlement currency "${rawPref}" is not valid for ${displayCurrency}.`,
    };
  }

  const wantsUsd = gateway === 'paypal' && (
    !localPayPalSupported ||
    displayCurrency === 'USD' ||
    rawPref === 'USD' ||
    (!rawPref && requestedCurrency === 'USD')
  );

  let settlementCurrency = displayCurrency;
  let settlementAmount = verifiedDisplayTotal;
  let convertedToUsd = false;
  let fxRateInrToSettlement = fxDisplayRate;

  if (gateway === 'paypal') {
    if (!wantsUsd) {
      settlementCurrency = displayCurrency;
      settlementAmount = isPayPalZeroDecimalCurrency(displayCurrency)
        ? Math.round(verifiedDisplayTotal)
        : roundCurrency(verifiedDisplayTotal, displayCurrency);
      convertedToUsd = false;
      fxRateInrToSettlement = fxDisplayRate;
    } else {
      if (!Number.isFinite(usdRate) || usdRate <= 0) {
        return {
          ok: false,
          status: 400,
          code: 'USD_RATE_UNAVAILABLE',
          error: 'USD exchange rate is temporarily unavailable.',
        };
      }
      settlementCurrency = 'USD';
      settlementAmount = displayCurrency === 'USD'
        ? roundCurrency(verifiedDisplayTotal, 'USD')
        : roundCurrency(verifiedMarkedUpInrTotal * usdRate, 'USD');
      convertedToUsd = displayCurrency !== 'USD';
      fxRateInrToSettlement = usdRate;
    }
  }

  const formattedSettlementValue = gateway === 'paypal'
    ? formatPayPalAmount(settlementAmount, settlementCurrency)
    : Number(settlementAmount).toFixed(2);

  const paypalBreakdown = gateway === 'paypal'
    ? buildPayPalBreakdownAndItems({
        tierEntries,
        settlementCurrency,
        settlementAmount,
        shippingAmountInr: totalShippingInr,
        discountAmountInr: verifiedDiscountInr,
        shippingInDisplay: verifiedShipping,
        discountInDisplay: verifiedDiscount,
        convertedToUsd,
        usdRate,
      })
    : { items: undefined, breakdown: undefined };

  return {
    ok: true,
    verifiedUserId,
    authEmail,
    email: cleanEmail || null,
    deliveryDetails: {
      fullName,
      phone,
      addr1,
      addr2: deliveryDetails.address_line2 ? String(deliveryDetails.address_line2).trim() : null,
      city,
      state,
      pincode,
      businessName: deliveryDetails.business_name ? String(deliveryDetails.business_name).trim() : null,
      countryCode,
      countryName: countryRow.name || String(deliveryDetails.country || body?.country_name || countryCode).trim(),
    },
    isDropship,
    senderCountry,
    senderCountryIsIndia,
    dropshipDetails,
    shippingSpeed,
    totalGrams,
    billedWeightKg,
    billedSlabKg,
    shippingPartner,
    shippingPartnerSlug,
    shippingZone,
    shippingTransitEstimate,
    shippingQuote,
    awaitingQuote,
    displayCurrency,
    displaySymbol,
    displaySubtotal: verifiedSubtotal,
    displayShipping: verifiedShipping,
    displayDiscount: verifiedDiscount,
    displayAmount: verifiedDisplayTotal,
    baseInrTotal: verifiedMarkedUpInrTotal,
    isPartialCod,
    codAdvanceInr,
    codBalanceDueInr,
    gatewayChargeInr,
    shippingInr: totalShippingInr,
    discountInr: verifiedDiscountInr,
    settlementCurrency,
    settlementAmount,
    formattedSettlementValue,
    convertedToUsd,
    availableSettlementCurrencies,
    fxRateInrToDisplay: fxDisplayRate,
    fxRateInrToSettlement,
    fxProvider: rateMeta.provider,
    fxTimestamp: rateMeta.lastUpdated,
    coupon: verifiedCoupon,
    couponCode: verifiedCoupon?.code || null,
    verifiedItems,
    paypalItems: paypalBreakdown.items,
    paypalAmountBreakdown: paypalBreakdown.breakdown,
    notes: String(body?.notes || '').trim(),
  };
}
