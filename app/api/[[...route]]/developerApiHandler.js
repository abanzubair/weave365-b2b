/**
 * @file developerApiHandler.js
 * @description Cloudflare Edge-optimized B2B Developer API handler for Weave365.
 * Provides high-speed, cached endpoints for external reseller websites (Shopify, WooCommerce, PrestaShop)
 * while strictly protecting Supabase Free Tier quotas with zero DB bloat.
 */

export const runtime = 'edge';

import { getCashfreeConfig } from './cashfreeHandler.js';
import { getPhonePeConfig, phonepeFetch, fetchOrderStatus } from './phonepeHandler.js';
import { sendResellerInvoiceEmail } from './resellerInvoiceEmailService.js';
import { checkAndSendRenewalReminders, sendApiRenewalEmail } from './apiRenewalReminderService.js';
import { API_USE_CASES, INTEGRATION_PLATFORMS } from '../../../src/constants/developerOptions.js';
import {
  calculateInternationalShippingQuotes,
  getDefaultShippingPartners,
  loadShippingPartnersFromSupabase,
} from '../../../src/services/internationalShippingService.js';
import {
  clearEdgeMemoryCache,
  getCachedSheetDataRow,
  getOrFetchEdgeCached,
  isRealSupabaseClient,
  registerCatalogMemoryInvalidator,
} from '../../../src/utils/edgeDataCache.js';
import {
  fetchProductsByIdentifiers,
  getUnifiedCatalog,
} from '../../../src/services/catalogRepository.js';
import { isWholesaleProduct } from '../../../src/utils/categoryHelpers.js';

let _mockPartnersForTesting = null;
export function _setShippingPartnersForTesting(partners) {
  _mockPartnersForTesting = Array.isArray(partners) ? partners : null;
}

let supabaseInstance = null;
export function _setSupabaseClientForTesting(client) {
  supabaseInstance = client;
}

async function getSupabase() {
  if (!supabaseInstance) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    const { createClient } = await import('@supabase/supabase-js');
    supabaseInstance = createClient(url, key);
  }
  return supabaseInstance;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeFilterId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{3,120}$/.test(value);
}

/**
 * Combines street address line 1 and line 2 without duplicating when line 1 already includes line 2.
 */
function extractCombinedAddress(rawShip = {}, rawCust = {}) {
  const shipLine1 = String(rawShip.address_line1 || rawShip.address1 || rawShip.address || '').trim();
  const shipLine2 = String(rawShip.address_line2 || rawShip.address2 || '').trim();
  const custLine1 = String(rawCust.address_line1 || rawCust.address1 || rawCust.address || '').trim();
  const custLine2 = String(rawCust.address_line2 || rawCust.address2 || '').trim();

  const line1 = shipLine1 || custLine1;
  const line2 = shipLine1 ? shipLine2 : (shipLine2 || custLine2);

  if (!line1) return line2;
  if (!line2) return line1;
  if (line1.toLowerCase().includes(line2.toLowerCase())) return line1;
  return `${line1}, ${line2}`.trim();
}

/**
 * Extracts ISO country code, full country name, and international flag from shipping/customer/body payloads.
 */
function extractCountryDetails(rawShip = {}, rawCust = {}, body = {}) {
  const rawCode = String(
    rawShip.country_code ||
    rawCust.country_code ||
    body?.country_code ||
    ''
  ).trim();

  const rawNameOrCountry = String(
    rawShip.country_name ||
    rawCust.country_name ||
    body?.country_name ||
    rawShip.country ||
    rawCust.country ||
    body?.country ||
    ''
  ).trim();

  let countryCode = rawCode.toUpperCase();
  if (!countryCode && /^[A-Za-z]{2,3}$/.test(rawNameOrCountry)) {
    countryCode = rawNameOrCountry.toUpperCase();
  }
  if (countryCode === 'IND') {
    countryCode = 'IN';
  }
  if (countryCode.length !== 2) {
    countryCode = /^[A-Za-z]{2}$/.test(countryCode) ? countryCode : '';
  }

  let countryName = rawNameOrCountry;
  if (/^(in|ind|india)$/i.test(countryName)) {
    countryName = 'India';
  }

  const normalizedNameLower = countryName.toLowerCase();
  const isIndiaByName = !normalizedNameLower || normalizedNameLower === 'in' || normalizedNameLower === 'ind' || normalizedNameLower === 'india';
  const hasNonIndiaCode = Boolean(countryCode) && countryCode !== 'IN';
  const hasNonIndiaName = Boolean(countryName) && !isIndiaByName;
  const isInternational = hasNonIndiaCode || hasNonIndiaName || body?.is_international === true;

  if (!isInternational) {
    return {
      recipientCountryCode: 'IN',
      recipientCountry: countryName || 'India',
      isInternational: false,
    };
  }

  return {
    recipientCountryCode: countryCode,
    recipientCountry: /^[A-Za-z]{2}$/.test(countryName) ? '' : countryName,
    isInternational: true,
  };
}

/**
 * Formats end-customer retail values without mislabeling foreign currencies with INR symbol.
 */
function formatCustomerCurrency(amount, currencyCode = 'INR') {
  const code = String(currencyCode || 'INR').trim().toUpperCase() || 'INR';
  const num = Number(amount) || 0;
  if (code === 'INR') {
    return `₹${num.toLocaleString('en-IN')}`;
  }
  return `${code} ${num.toFixed(2)}`;
}

/**
 * Computes total package weight in grams strictly across Weave365 normalized items.
 */
function calculateWeaveItemsWeightGrams(items = []) {
  return (Array.isArray(items) ? items : []).reduce((acc, item) => {
    const qty = Math.max(1, parseInt(item?.quantity || 1, 10));
    const rawGrams = Number(item?.weight_grams);
    if (Number.isFinite(rawGrams) && rawGrams > 0) {
      return acc + Math.round(rawGrams) * qty;
    }
    const rawW = item?.weight ?? item?.variant?.weight ?? item?.product?.weight;
    let grams = 1200;
    if (rawW !== undefined && rawW !== null && rawW !== '' && !isNaN(Number(rawW)) && Number(rawW) > 0) {
      const num = Number(rawW);
      grams = Math.round(num > 15 ? num : num * 1000);
    }
    return acc + grams * qty;
  }, 0);
}

/**
 * Fetches country pricing & shipping rate configs using the same merged source as countryPricingHandler.js.
 */
async function fetchCountryPricingConfigs(supabase) {
  let sheetCountries = [];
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
  } catch (err) {
    console.warn('[developerApi] sheet_data country_pricing_config fetch note:', err?.message || err);
  }

  let dbRows = [];
  try {
    const useEdgeCache = isRealSupabaseClient(supabase);
    dbRows = await getOrFetchEdgeCached(
      'table:country_pricing_configs',
      async () => {
        const res = await supabase
          .from('country_pricing_configs')
          .select('*');
        return !res?.error && Array.isArray(res?.data) ? res.data : [];
      },
      { ttlSeconds: 1800, r2TtlSeconds: 21600, bypass: !useEdgeCache }
    );
  } catch (err) {
    console.warn('[developerApi] country_pricing_configs fetch note:', err?.message || err);
  }

  const merged = [];
  if (dbRows.length > 0) {
    for (const r of dbRows) {
      const rCode = String(r.code || '').trim().toUpperCase();
      const sheetMatch = sheetCountries.find((sc) => String(sc.code || '').trim().toUpperCase() === rCode);
      const rateVal = Number(
        r.shipping_fee ??
        r.shipping_rate ??
        sheetMatch?.shippingRate ??
        sheetMatch?.shippingFee ??
        sheetMatch?.shipping_fee ??
        0
      );
      const unitVal = String(r.shipping_unit || sheetMatch?.shippingUnit || 'kg').toLowerCase() === 'g' ? 'g' : 'kg';
      merged.push({
        code: rCode,
        name: String(r.name || sheetMatch?.name || '').trim(),
        shippingRate: isNaN(rateVal) ? 0 : rateVal,
        shippingUnit: unitVal,
        enabled: r.enabled !== false,
      });
    }
  }

  for (const sc of sheetCountries) {
    const scCode = String(sc.code || '').trim().toUpperCase();
    const scName = String(sc.name || '').trim().toLowerCase();
    const exists = merged.some(
      (c) => (scCode && c.code === scCode) || (scName && c.name.toLowerCase() === scName)
    );
    if (!exists) {
      const rateVal = Number(sc.shippingRate ?? sc.shippingFee ?? sc.shipping_fee ?? 0);
      const unitVal = String(sc.shippingUnit || 'kg').toLowerCase() === 'g' ? 'g' : 'kg';
      merged.push({
        code: scCode,
        name: String(sc.name || '').trim(),
        shippingRate: isNaN(rateVal) ? 0 : rateVal,
        shippingUnit: unitVal,
        enabled: sc.enabled !== false,
      });
    }
  }

  return merged;
}

/**
 * Matches an international destination country case-insensitively by ISO code or full name.
 */
function resolveCountryShippingConfig(countryConfigs = [], countryCode = '', countryName = '') {
  const codeUpper = String(countryCode || '').trim().toUpperCase();
  const nameLower = String(countryName || '').trim().toLowerCase();
  return countryConfigs.find((c) => {
    const cCode = String(c.code || '').trim().toUpperCase();
    const cName = String(c.name || '').trim().toLowerCase();
    if (codeUpper && cCode && cCode === codeUpper) return true;
    if (nameLower && cName && cName === nameLower) return true;
    return false;
  }) || null;
}

/**
 * Calculate product weight with +100g (0.1kg) offset as requested for API consumers.
 * Handles database records stored in kg (e.g. 0.7, 0.8, 1.2) or grams.
 */
function getAdjustedWeight(p) {
  const rawWeight = Number(p?.weight ?? p?.raw?.Weight ?? 0.8);
  const baseWeightKg = (!isNaN(rawWeight) && rawWeight > 0)
    ? (rawWeight > 20 ? rawWeight / 1000 : rawWeight)
    : 0.8;
  const adjustedWeightKg = Math.round((baseWeightKg + 0.1) * 1000) / 1000;
  const adjustedWeightGrams = Math.round(adjustedWeightKg * 1000);
  return {
    kg: adjustedWeightKg,
    grams: adjustedWeightGrams,
  };
}

/**
 * Resolve authentic product quantity from database & sheet records.
 * Returns 0 if product is marked out-of-stock, archived, or sheet quantity is 0.
 */
function getProductQuantity(p, isOutOfStock) {
  if (isOutOfStock || p?.isOutOfStock || p?.isArchived) {
    return 0;
  }
  if (typeof p?.quantity === 'number' && !isNaN(p.quantity)) {
    return Math.max(0, p.quantity);
  }
  if (Array.isArray(p?.variants) && p.variants.some((v) => typeof v?.quantity === 'number')) {
    return p.variants.reduce((acc, v) => acc + (typeof v?.quantity === 'number' && !isNaN(v.quantity) ? Math.max(0, v.quantity) : 0), 0);
  }
  if (p?.raw && p.raw.Quantity !== undefined && p.raw.Quantity !== null && p.raw.Quantity !== '') {
    const parsed = Number(String(p.raw.Quantity).replace(/[^\d.]/g, ''));
    if (!isNaN(parsed)) return Math.max(0, parsed);
  }
  return 5;
}

function getVariantQuantity(v, p, isOutOfStock) {
  if (isOutOfStock || p?.isOutOfStock || p?.isArchived) {
    return 0;
  }
  if (typeof v?.quantity === 'number' && !isNaN(v.quantity)) {
    return Math.max(0, v.quantity);
  }
  return getProductQuantity(p, isOutOfStock);
}

/**
 * Construct expanded, white-labeled HTML product details for paid and standard API users.
 * Removes supplier branding ("Certified Weave365 Authentic" -> "100% Banarasi")
 * and expands comprehensive attributes available in the database (Fabric, Weave, Work, Pattern, etc.).
 * Appends standard product disclaimer note for external sync feeds.
 */
function buildProductDescriptionHtml(p, weightInfo) {
  const descParagraph = escapeHtml(p?.description || p?.fullDescription || p?.summary || p?.title || '');
  const lines = [];

  if (p?.fabric) {
    lines.push(`<strong>Fabric:</strong> ${escapeHtml(p.fabric)}`);
  } else if (!p?.fabricTop) {
    lines.push(`<strong>Fabric:</strong> Pure Silk`);
  }
  if (p?.fabricTop) {
    lines.push(`<strong>Fabric (Top):</strong> ${escapeHtml(p.fabricTop)}`);
  }
  if (p?.fabricBottom) {
    lines.push(`<strong>Fabric (Bottom):</strong> ${escapeHtml(p.fabricBottom)}`);
  }
  if (p?.fabricDupatta) {
    lines.push(`<strong>Fabric (Dupatta):</strong> ${escapeHtml(p.fabricDupatta)}`);
  }
  if (p?.weave) {
    lines.push(`<strong>Weave:</strong> ${escapeHtml(p.weave)}`);
  } else {
    lines.push(`<strong>Weave:</strong> Handloom`);
  }
  if (p?.work) {
    lines.push(`<strong>Work / Craft:</strong> ${escapeHtml(p.work)}`);
  }
  if (p?.pattern) {
    lines.push(`<strong>Pattern:</strong> ${escapeHtml(p.pattern)}`);
  }
  if (p?.purity) {
    lines.push(`<strong>Purity:</strong> ${escapeHtml(p.purity)}`);
  }
  if (p?.type) {
    lines.push(`<strong>Type:</strong> ${escapeHtml(p.type)}`);
  }
  if (p?.style) {
    lines.push(`<strong>Style:</strong> ${escapeHtml(p.style)}`);
  }
  if (p?.occasion) {
    lines.push(`<strong>Occasion:</strong> ${escapeHtml(p.occasion)}`);
  }
  if (p?.category) {
    lines.push(`<strong>Category:</strong> ${escapeHtml(p.category)}`);
  }
  if (p?.subCategory) {
    lines.push(`<strong>Sub Category:</strong> ${escapeHtml(p.subCategory)}`);
  }
  if (weightInfo && weightInfo.kg) {
    lines.push(`<strong>Weight:</strong> ${weightInfo.kg} kg (${weightInfo.grams} g)`);
  }
  if (p?.care || (!p?.fabric || /silk/i.test(p.fabric))) {
    lines.push(`<strong>Care Instructions:</strong> ${escapeHtml(p?.care || 'Dry Clean Only')}`);
  }
  lines.push(`<strong>Authenticity:</strong> ${escapeHtml(p?.authenticity || '100% Banarasi')}`);

  const detailsHtml = lines.join('<br>');
  const disclaimerHtml = `<strong>Disclaimer:</strong> Slight variations in color, fabric, and weaving are possible.<br>Model/Cover image is for reference only. Making a payment indicates your agreement to this.`;

  return descParagraph
    ? `<p>${descParagraph}</p><p>${detailsHtml}</p><p>${disclaimerHtml}</p>`
    : `<p>${detailsHtml}</p><p>${disclaimerHtml}</p>`;
}

/**
 * Format product into comprehensive standard B2B/API representation.
 * Includes actual database quantity, +100g adjusted weight, white-labeled expanded HTML description,
 * and all rich attributes from the database.
 */
function formatStandardProduct(p) {
  const firstPrices = p.variants?.[0]?.prices || {};
  const resellerPrice = Number(firstPrices.b2r || p.reseller_price || p.resellerPrice || p.price || (firstPrices.single ? firstPrices.single : 0));
  const suggestedMrp = Number(firstPrices.single || p.mrp || p.suggestedMrp || Math.round(resellerPrice * 1.5));
  
  const isOutOfStock = Boolean(p.isOutOfStock || p.isArchived || (typeof p.quantity === 'number' && p.quantity <= 0));
  const productQty = getProductQuantity(p, isOutOfStock);
  const weightInfo = getAdjustedWeight(p);
  const descHtml = buildProductDescriptionHtml(p, weightInfo);

  const extractedColors = Array.isArray(p.colorOptions) && p.colorOptions.length > 0
    ? p.colorOptions.map(c => c.name).filter(Boolean)
    : (Array.isArray(p.colors) && p.colors.length > 0
      ? p.colors
      : (Array.isArray(p.variants)
        ? Array.from(new Set(p.variants.map(v => v.color).filter(Boolean)))
        : []));

  const structuredVariants = (p.variants || []).map((v, idx) => {
    const vPrices = v.prices || {};
    const vPrice = Number(vPrices.b2r || v.price || resellerPrice);
    const vStock = getVariantQuantity(v, p, isOutOfStock);
    return {
      code: v.code || `${p.id || p.groupKey}-${idx + 1}`,
      sku: v.code || `${p.id || p.groupKey}-${idx + 1}`,
      color: v.color || '',
      image: v.image || '',
      price: vPrice,
      compare_at_price: suggestedMrp,
      quantity: vStock,
      inventory_quantity: vStock,
      stock: vStock,
      weight: weightInfo.kg,
      weight_unit: 'kg',
      grams: weightInfo.grams,
      is_available: !isOutOfStock && vStock > 0,
    };
  });

  return {
    id: p.id || p.groupKey,
    sku: p.id || p.groupKey,
    title: p.title || p.name,
    category: p.category || 'Sarees',
    sub_category: p.subCategory || '',
    fabric: p.fabric || 'Pure Silk',
    fabric_top: p.fabricTop || '',
    fabric_bottom: p.fabricBottom || '',
    fabric_dupatta: p.fabricDupatta || '',
    weave: p.weave || 'Handloom',
    work: p.work || '',
    pattern: p.pattern || '',
    purity: p.purity || '',
    type: p.type || '',
    style: p.style || '',
    occasion: p.occasion || '',
    price: resellerPrice,
    compare_at_price: suggestedMrp,
    currency: 'INR',
    quantity: productQty,
    inventory_quantity: productQty,
    stock: productQty,
    weight: weightInfo.kg,
    weight_unit: 'kg',
    grams: weightInfo.grams,
    stock_status: p.stockStatusOverride || (isOutOfStock ? 'out-of-stock' : 'ready-stock'),
    stock_status_label: p.stockStatusLabel || (isOutOfStock ? 'Out of Stock' : 'Ready Stock'),
    is_available: !isOutOfStock && productQty > 0,
    colors: extractedColors,
    color_options: p.colorOptions || [],
    variants: structuredVariants,
    images: p.images || [],
    description: descHtml,
    plain_description: p.description || p.fullDescription || p.summary || p.title || '',
    body_html: descHtml,
  };
}

function sanitizeRawProduct(product) {
  if (!product || typeof product !== 'object') return product;
  const { b2bPrice, wholesaleBulkPrice, costPrice, ...rest } = product;
  const weightInfo = getAdjustedWeight(product);
  rest.weight = weightInfo.kg;
  rest.weight_unit = 'kg';
  rest.grams = weightInfo.grams;
  if (Array.isArray(rest.variants)) {
    rest.variants = rest.variants.map((v) => {
      if (!v || typeof v !== 'object') return v;
      const prices = v.prices && typeof v.prices === 'object'
        ? {
            ...(v.prices.b2r !== undefined ? { b2r: v.prices.b2r } : {}),
            ...(v.prices.single !== undefined ? { single: v.prices.single } : {}),
          }
        : undefined;
      return {
        ...v,
        weight: weightInfo.kg,
        weight_unit: 'kg',
        grams: weightInfo.grams,
        ...(prices ? { prices } : {}),
      };
    });
  }
  return rest;
}

const defaultCorsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
  'Vary': 'Origin, X-API-Key, Authorization',
};

function getCorsHeaders(request, clientWebsite = null) {
  const origin = request?.headers?.get('origin');
  if (!origin) return defaultCorsHeaders;

  const allowedOrigins = [
    'https://www.weave365.com',
    'https://weave365.com',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ];
  if (clientWebsite) {
    try {
      allowedOrigins.push(new URL(clientWebsite).origin);
    } catch { }
  }

  const isAllowed = allowedOrigins.includes(origin) || origin.endsWith('.weave365.com');
  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : 'https://www.weave365.com',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
    'Vary': 'Origin, X-API-Key, Authorization',
  };
}

// Authenticated responses are account-specific and MUST NOT be cached by public/shared CDN caches
const securePrivateHeaders = {
  'Content-Type': 'application/json',
  'Cache-Control': 'private, no-cache, no-store, must-revalidate',
  'Pragma': 'no-cache',
  'Vary': 'X-API-Key, Authorization, Origin',
  ...defaultCorsHeaders,
};

// Edge In-Memory Cache for API Keys (TTL: 60 seconds) to prevent repeated DB hits
const keyMemoryCache = new Map();
const KEY_CACHE_TTL_MS = 60 * 1000;

export function _clearKeyMemoryCacheForTesting() {
  keyMemoryCache.clear();
}

// Lightweight 5-minute in-memory edge cache for formatted sync feeds (Stock Sync, Matrixify, SyncX)
const syncFeedCache = new Map();
const syncFeedResponseCache = new Map();
const SYNC_FEED_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_FEED_CACHE_ENTRIES = 100;

function setBoundedCache(map, key, value, maxSize = MAX_FEED_CACHE_ENTRIES) {
  if (map.size >= maxSize) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) {
      map.delete(firstKey);
    }
  }
  map.set(key, value);
}

export function _clearSyncFeedCacheForTesting() {
  syncFeedCache.clear();
  syncFeedResponseCache.clear();
}

// Edge in-memory cache for parsed catalog products (TTL: 5 minutes)
let catalogDataCache = null;
const CATALOG_DATA_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function _clearCatalogDataCacheForTesting() {
  catalogDataCache = null;
  clearEdgeMemoryCache();
}

export function _setCatalogProductsForTesting(products) {
  catalogDataCache = products ? { products, timestamp: Date.now() } : null;
}

let stockMapDataCache = null;
const STOCK_MAP_CACHE_TTL_MS = 60 * 1000; // 1 minute Edge cache for live stock map

export function _clearStockMapCacheForTesting() {
  stockMapDataCache = null;
  clearEdgeMemoryCache();
}

export function _setStockMapForTesting() {
  // No-op: stock_map table/cache removed; stock is queried directly from products & product_variants.
}

export async function getCachedStockMap() {
  return null;
}

async function getCachedCatalogProducts(supabase) {
  const now = Date.now();
  if (catalogDataCache && (now - catalogDataCache.timestamp < CATALOG_DATA_CACHE_TTL_MS)) {
    return catalogDataCache.products;
  }

  const { products } = await getUnifiedCatalog(supabase, {
    includeArchived: true,
    includeCost: false,
    includeWholesale: false,
  });

  catalogDataCache = {
    products: Array.isArray(products) ? products.filter((p) => !isWholesaleProduct(p)) : [],
    timestamp: now,
  };
  return catalogDataCache.products;
}

registerCatalogMemoryInvalidator(() => {
  catalogDataCache = null;
  syncFeedCache.clear();
  syncFeedResponseCache.clear();
});

/**
 * Compute SHA-256 hash using native Web Crypto API (Edge-safe)
 */
export async function hashApiKey(rawKey) {
  const encoder = new TextEncoder();
  const data = encoder.encode(rawKey.trim());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Authenticate API Key and check monthly quota.
 * Strictly requires full unmasked API secret via X-API-Key or Authorization: Bearer header.
 */
export async function authenticateApiKey(request, supabase) {
  let queryKey = '';
  try {
    const url = new URL(request.url);
    queryKey = url.searchParams.get('api_key') || url.searchParams.get('key') || '';
    // Smart fallback: if user accidentally omitted 'key=' (e.g. ?w365_live_...&format=matrixify)
    if (!queryKey) {
      for (const [paramName, paramVal] of url.searchParams.entries()) {
        if (paramName.startsWith('w365_')) {
          queryKey = paramName;
          break;
        } else if (typeof paramVal === 'string' && paramVal.startsWith('w365_')) {
          queryKey = paramVal;
          break;
        }
      }
    }
  } catch {}

  const rawKey = (
    request.headers.get('x-api-key') ||
    (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') ||
    queryKey
  ).trim();

  if (!rawKey) {
    return {
      authenticated: false,
      status: 401,
      error: 'Missing API Key. Pass your key in the "X-API-Key" header, "Authorization: Bearer <key>", or "?api_key=<key>" query parameter.',
    };
  }

  // Reject masked placeholder strings (e.g. w365_live_... or bullet points)
  if (rawKey.includes('...') || rawKey.includes('••••')) {
    return {
      authenticated: false,
      status: 401,
      error: 'Invalid API Key. Masked key prefixes cannot be used for authentication. Pass the full unmasked secret.',
    };
  }

  const now = Date.now();
  let keyRecord = null;

  const keyHash = await hashApiKey(rawKey);
  const useEdgeKeyCache = isRealSupabaseClient(supabase);
  const cached = keyMemoryCache.get(keyHash);
  if (cached && (now - cached.timestamp < KEY_CACHE_TTL_MS)) {
    if (cached.notFound) {
      keyRecord = null;
    } else if (cached.data?.is_active && cached.data?.subscription_status === 'active') {
      keyRecord = cached.data;
    }
  }

  if (!keyRecord && !(cached && cached.notFound && (now - cached.timestamp < KEY_CACHE_TTL_MS))) {
    const fetchKeyLookup = async () => {
      const { data, error } = await supabase
        .from('api_keys')
        .select('*')
        .eq('key_hash', keyHash)
        .maybeSingle();
      if (error) return null;
      return data ? { found: true, data } : { found: false };
    };

    const lookupResult = useEdgeKeyCache
      ? await getOrFetchEdgeCached(
          `auth:api_key:${keyHash}`,
          fetchKeyLookup,
          { ttlSeconds: 60, skipR2: true }
        )
      : await fetchKeyLookup();

    if (lookupResult?.found && lookupResult.data) {
      keyRecord = lookupResult.data;
      if (keyRecord.is_active && keyRecord.subscription_status === 'active') {
        keyMemoryCache.set(keyHash, { data: keyRecord, timestamp: now });
      } else {
        keyMemoryCache.delete(keyHash);
      }
    } else if (useEdgeKeyCache && lookupResult && lookupResult.found === false) {
      keyMemoryCache.set(keyHash, { notFound: true, timestamp: now });
    }
  }

  if (!keyRecord) {
    return {
      authenticated: false,
      status: 401,
      error: 'Invalid or revoked API Key. Please check your developer dashboard or contact support.',
    };
  }

  // 0. Rejection check
  if (keyRecord.approval_status === 'rejected') {
    return {
      authenticated: false,
      status: 403,
      code: 'KEY_REJECTED',
      error: 'This API key access has been rejected by Weave365 administration.',
      keyRecord,
    };
  }

  // 1. Monthly Subscription Expiry & Active Plan Enforcement
  if (keyRecord.subscription_expires_at) {
    const expiresAt = new Date(keyRecord.subscription_expires_at).getTime();
    if (!Number.isNaN(expiresAt) && expiresAt < now) {
      return {
        authenticated: false,
        status: 403,
        code: 'SUBSCRIPTION_EXPIRED',
        error: 'Your API subscription has expired. Please renew your plan in the developer dashboard to restore API access.',
        keyRecord,
      };
    }
  } else if (keyRecord.subscription_status === 'expired') {
    return {
      authenticated: false,
      status: 403,
      code: 'SUBSCRIPTION_EXPIRED',
      error: 'Your API subscription has expired. Please renew your plan in the developer dashboard to restore API access.',
      keyRecord,
    };
  }

  if (keyRecord.subscription_status && keyRecord.subscription_status !== 'active') {
    return {
      authenticated: false,
      status: 403,
      code: 'SUBSCRIPTION_PENDING_PAYMENT',
      error: 'API access requires an active plan subscription. Please complete your subscription payment in the developer dashboard.',
      keyRecord,
    };
  }

  // 2. Active status enforcement
  if (!keyRecord.is_active) {
    return {
      authenticated: false,
      status: 403,
      error: 'This API Key is currently deactivated. Please contact Weave365 admin.',
      keyRecord,
    };
  }

  // Calculate current month usage across user account (from 1st of current month in UTC)
  const nowDate = new Date();
  const year = nowDate.getUTCFullYear();
  const month = String(nowDate.getUTCMonth() + 1).padStart(2, '0');
  const dateStr = `${year}-${month}-01`;

  let usageQuery = supabase
    .from('api_usage_daily')
    .select('total_requests')
    .gte('usage_date', dateStr);

  if (keyRecord.user_id) {
    usageQuery = usageQuery.or(`api_key_id.eq.${keyRecord.id},user_id.eq.${keyRecord.user_id}`);
  } else {
    usageQuery = usageQuery.eq('api_key_id', keyRecord.id);
  }

  const { data: usageData } = await usageQuery;
  const monthTotal = (usageData || []).reduce((sum, r) => sum + (r.total_requests || 0), 0);

  if (monthTotal >= keyRecord.monthly_quota) {
    // Record rate limited request asynchronously
    void (async () => {
      try {
        await supabase.rpc('record_api_request', {
          p_key_id: keyRecord.id,
          p_is_success: false,
          p_is_rate_limited: true,
        });
      } catch (e) {
        console.warn('[developerApi] record_api_request error:', e);
      }
    })();

    return {
      authenticated: false,
      status: 429,
      error: `Monthly API request quota reached (${keyRecord.monthly_quota} requests). Upgrade to Growth Partner (₹299/mo) or Pro Scale (₹499/mo), or contact support on WhatsApp to increase your limit.`,
      code: 'QUOTA_EXCEEDED',
      isQuotaExceeded: true,
      keyRecord,
    };
  }

  // Record successful request asynchronously
  void (async () => {
    try {
      await supabase.rpc('record_api_request', {
        p_key_id: keyRecord.id,
        p_is_success: true,
        p_is_rate_limited: false,
      });
    } catch (e) {
      console.warn('[developerApi] record_api_request error:', e);
    }
  })();

  return {
    authenticated: true,
    keyRecord,
    monthTotal,
  };
}

/**
 * Establish authorization boundary for products.
 * The client can NEVER access products outside its authorized catalog.
 */
export function isSandboxKey(keyRecord) {
  return keyRecord?.tier === 'free' || String(keyRecord?.key_prefix || '').startsWith('w365_test_');
}

function getEnvironmentHeaders(keyRecord) {
  return {
    'X-Weave365-Environment': isSandboxKey(keyRecord) ? 'sandbox' : 'production',
  };
}

function selectSandboxProductsPerCategory(products) {
  if (!Array.isArray(products)) return [];
  const chosenByCategory = new Map();
  for (const p of products) {
    if (!p || typeof p !== 'object' || p.isArchived || isWholesaleProduct(p)) continue;
    const catKey = String(p.category || 'uncategorized').trim().toLowerCase() || 'uncategorized';
    const isInStock = !p.isOutOfStock && getProductQuantity(p, false) > 0;
    const existing = chosenByCategory.get(catKey);
    if (!existing) {
      chosenByCategory.set(catKey, { product: p, isInStock });
    } else if (!existing.isInStock && isInStock) {
      chosenByCategory.set(catKey, { product: p, isInStock });
    }
  }
  return Array.from(chosenByCategory.values()).map((entry) => entry.product);
}

/**
 * Filter master products strictly to the authenticated API key's authorized SKUs (and 1 per category in Sandbox).
 */
export function getAuthorizedProducts(products, keyRecord) {
  if (!Array.isArray(products)) return [];
  // Hard isolation: wholesale products are NEVER exposed via Developer API even if listed in selected_skus
  const retailProducts = products.filter((p) => p && !isWholesaleProduct(p));
  const isCurated = keyRecord?.catalog_mode === 'curated' || (Array.isArray(keyRecord?.selected_skus) && keyRecord.selected_skus.length > 0);
  let filtered = retailProducts;

  if (isCurated) {
    const authorizedSet = new Set((keyRecord?.selected_skus || []).map(s => String(s).trim().toLowerCase()).filter(Boolean));
    filtered = retailProducts.filter((p) => {
      const pId = String(p.id || '').trim().toLowerCase();
      const pGroup = String(p.groupKey || '').trim().toLowerCase();
      if (authorizedSet.has(pId) || authorizedSet.has(pGroup)) return true;
      if (Array.isArray(p.variants) && p.variants.some(v => authorizedSet.has(String(v.code || '').trim().toLowerCase()))) {
        return true;
      }
      return false;
    });
  }

  if (isSandboxKey(keyRecord)) {
    return selectSandboxProductsPerCategory(filtered);
  }

  return filtered;
}

/**
 * Apply live stock status overrides to product list
 */
function applyStockOverrides(products, stockRows) {
  if (!Array.isArray(products) || !Array.isArray(stockRows) || !stockRows.length) return products;
  const map = new Map();
  for (const row of stockRows) {
    if (row.product_id) map.set(row.product_id, row);
  }
  return products.map((product) => {
    const key = product.id || product.groupKey;
    let override = map.get(key);
    if (!override && Array.isArray(product.variants)) {
      for (const v of product.variants) {
        if (v?.code && map.has(v.code)) {
          override = map.get(v.code);
          break;
        }
      }
    }
    if (!override) return product;
    const stockKey = override.stock_status;
    const stockLabel = override.stock_status_label;
    const isArchived = stockKey === 'archived' || Boolean(product.isArchived);
    const isInStockOverride = stockKey === 'ready-stock' || stockKey === 'pre-order' || stockKey === 'back-soon';
    const resolvedQuantity = isInStockOverride
      ? (typeof override.quantity === 'number' && override.quantity > 0
          ? override.quantity
          : (typeof product.quantity === 'number' && product.quantity > 0 ? product.quantity : 5))
      : product.quantity;
    const nonStockTags = (product.statusTags || []).filter(
      (tag) => !['ready-stock', 'pre-order', 'out-of-stock', 'back-soon', 'archived'].includes(tag.key)
    );
    const updatedTags = [{ key: stockKey, label: stockLabel }, ...nonStockTags];
    return {
      ...product,
      quantity: resolvedQuantity,
      stockStatusOverride: stockKey,
      stockStatusLabel: stockLabel,
      stockLastUpdatedIST: override.updated_at_ist,
      statusTags: updatedTags,
      isOutOfStock: stockKey === 'out-of-stock',
      isReadyStock: stockKey === 'ready-stock',
      isPreOrder: stockKey === 'pre-order',
      isBackSoon: stockKey === 'back-soon',
      isArchived,
    };
  });
}

/**
 * Transform standard products into Shopify-ready feed format (Reseller Price Only)
 */
export function formatForShopify(products, cacheKey = null) {
  if (!Array.isArray(products) || products.length === 0) return [];

  const effectiveKey = cacheKey || `shopify:${products.length}:${products[0]?.id || products[0]?.groupKey || ''}:${products[products.length - 1]?.id || products[products.length - 1]?.groupKey || ''}:${products[0]?.stockLastUpdatedIST || ''}`;

  if (effectiveKey) {
    const cached = syncFeedCache.get(effectiveKey);
    if (cached && (Date.now() - cached.timestamp < SYNC_FEED_CACHE_TTL_MS)) {
      return cached.data;
    }
  }

  const result = products.map((p) => {
    const baseSlug = (p.title || p.name || 'product')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const idSlug = String(p.id || p.groupKey || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const handle = idSlug && !baseSlug.endsWith(idSlug) ? `${baseSlug}-${idSlug}` : baseSlug;

    const firstPrices = p.variants?.[0]?.prices || {};
    // Strictly B2R Reseller Price (B2B bulk wholesale / cost prices are strictly blocked from the API)
    const resellerPrice = Number(firstPrices.b2r || p.resellerPrice || (firstPrices.single ? firstPrices.single : 0));
    // Compare-at price: Use D2C single price or markup, never the B2B bulk column
    const suggestedMrp = Number(firstPrices.single || p.suggestedMrp || Math.round(resellerPrice * 1.5));
    const primaryImage = (Array.isArray(p.images) && p.images[0]) || '';
    
    const isOutOfStock = Boolean(p.isOutOfStock || p.isArchived || (typeof p.quantity === 'number' && p.quantity <= 0));
    const productQty = getProductQuantity(p, isOutOfStock);
    const weightInfo = getAdjustedWeight(p);
    const descHtml = buildProductDescriptionHtml(p, weightInfo);

    const tagsStr = [
      p.fabric,
      p.weave,
      p.work,
      p.pattern,
      p.purity,
      p.type,
      p.style,
      p.occasion,
      p.category,
      p.subCategory,
      p.stockStatusLabel || (isOutOfStock ? 'Out of Stock' : 'Ready Stock')
    ].filter(Boolean).join(', ');

    const hasExplicitVariants = Array.isArray(p.variants) && p.variants.length > 0;
    const shopifyVariants = hasExplicitVariants
      ? p.variants.map((v, idx) => {
        const vPrices = v.prices || {};
        const vPrice = Number(vPrices.b2r || resellerPrice);
        const vSku = v.code || `${p.id || p.groupKey}-${(v.color || `VAR${idx + 1}`).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) || `V${idx + 1}`}-${idx + 1}`;
        const vStock = getVariantQuantity(v, p, isOutOfStock);
        return {
          id: `${p.id || p.groupKey}-${idx + 1}`,
          title: v.color || `Option ${idx + 1}`,
          sku: vSku,
          SKU: vSku,
          price: vPrice,
          compare_at_price: suggestedMrp,
          inventory_management: 'shopify',
          inventory_policy: 'deny',
          inventory_quantity: vStock,
          option1: v.color || 'Default',
          image: v.image || primaryImage,
          weight: weightInfo.kg,
          weight_unit: 'kg',
          grams: weightInfo.grams,
        };
      })
      : (p.colors || ['Default']).map((color, idx) => {
        const vSku = `${p.id || p.groupKey}-${color.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) || `C${idx + 1}`}-${idx + 1}`;
        const vStock = productQty;
        return {
          id: `${p.id || p.groupKey}-${idx + 1}`,
          title: color,
          sku: vSku,
          SKU: vSku,
          price: resellerPrice,
          compare_at_price: suggestedMrp,
          inventory_management: 'shopify',
          inventory_policy: 'deny',
          inventory_quantity: vStock,
          option1: color,
          weight: weightInfo.kg,
          weight_unit: 'kg',
          grams: weightInfo.grams,
        };
      });

    const rootSku = shopifyVariants[0]?.sku || p.id || p.groupKey;
    const stockQty = productQty;

    return {
      id: p.id || p.groupKey,
      title: p.title || p.name,
      Title: p.title || p.name,
      handle: handle,
      Handle: handle,
      sku: rootSku,
      SKU: rootSku,
      barcode: rootSku,
      Barcode: rootSku,
      price: resellerPrice,
      Price: resellerPrice,
      compare_at_price: suggestedMrp,
      Compare_At_Price: suggestedMrp,
      quantity: stockQty,
      Quantity: stockQty,
      inventory_quantity: stockQty,
      stock: stockQty,
      weight: weightInfo.kg,
      Weight: weightInfo.kg,
      weight_unit: 'kg',
      grams: weightInfo.grams,
      is_available: !isOutOfStock && stockQty > 0,
      body_html: descHtml,
      description: descHtml,
      Description: descHtml,
      vendor: 'Weave365 Wholesale',
      Vendor: 'Weave365 Wholesale',
      product_type: p.category || 'Sarees',
      category: p.category || 'Sarees',
      Category: p.category || 'Sarees',
      sub_category: p.subCategory || '',
      fabric: p.fabric || 'Pure Silk',
      weave: p.weave || 'Handloom',
      work: p.work || '',
      pattern: p.pattern || '',
      purity: p.purity || '',
      type: p.type || '',
      style: p.style || '',
      occasion: p.occasion || '',
      tags: tagsStr,
      Tags: tagsStr,
      published: !isOutOfStock,
      status: isOutOfStock ? 'draft' : 'active',
      image: primaryImage,
      Image: primaryImage,
      image_src: primaryImage,
      variants: shopifyVariants,
      images: (p.images || []).map((src, pos) => ({
        src,
        position: pos + 1,
        alt: `${p.title || p.name} - View ${pos + 1}`,
      })),
    };
  });

  if (effectiveKey) {
    setBoundedCache(syncFeedCache, effectiveKey, {
      data: result,
      timestamp: Date.now(),
    });
  }

  return result;
}

/**
 * Transform standard products into Stock Sync / syncX auto-mapping feed format.
 * Emits a flat list of variant items so Stock Sync can auto-map SKU, Price,
 * Quantity, Image, Handle, and Color without requiring nested "Variants Path" configuration.
 */
export function formatForStockSync(products, cacheKey = null) {
  if (!Array.isArray(products) || products.length === 0) return [];

  const effectiveKey = cacheKey || `stocksync:${products.length}:${products[0]?.id || products[0]?.groupKey || ''}:${products[products.length - 1]?.id || products[products.length - 1]?.groupKey || ''}:${products[0]?.stockLastUpdatedIST || ''}`;

  if (effectiveKey) {
    const cached = syncFeedCache.get(effectiveKey);
    if (cached && (Date.now() - cached.timestamp < SYNC_FEED_CACHE_TTL_MS)) {
      return cached.data;
    }
  }

  const items = [];

  for (const p of products) {
    const baseSlug = (p.title || p.name || 'product')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const idSlug = String(p.id || p.groupKey || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const handle = idSlug && !baseSlug.endsWith(idSlug) ? `${baseSlug}-${idSlug}` : baseSlug;

    const firstPrices = p.variants?.[0]?.prices || {};
    const baseResellerPrice = Number(firstPrices.b2r || p.reseller_price || p.resellerPrice || p.price || (firstPrices.single ? firstPrices.single : 0));
    const baseSuggestedMrp = Number(firstPrices.single || p.mrp || p.suggestedMrp || Math.round(baseResellerPrice * 1.5));
    const rawImages = Array.isArray(p.images) ? p.images : (p.images ? [p.images] : []);
    const cleanImageList = rawImages.map(s => String(s || '').trim()).filter(s => s.startsWith('http'));
    const primaryImage = cleanImageList[0] || (typeof p.image === 'string' ? p.image.trim() : '');
    if (primaryImage && !cleanImageList.includes(primaryImage)) cleanImageList.unshift(primaryImage);
    const allImagesStr = cleanImageList.join(',');

    const isOutOfStock = Boolean(p.isOutOfStock || p.isArchived || (typeof p.quantity === 'number' && p.quantity <= 0));
    const productQty = getProductQuantity(p, isOutOfStock);
    const weightInfo = getAdjustedWeight(p);
    const descHtml = buildProductDescriptionHtml(p, weightInfo);

    const tagsStr = [
      p.fabric,
      p.weave,
      p.work,
      p.pattern,
      p.purity,
      p.type,
      p.style,
      p.occasion,
      p.category,
      p.subCategory,
      p.stockStatusLabel || (isOutOfStock ? 'Out of Stock' : 'Ready Stock')
    ].filter(Boolean).join(', ');

    const hasExplicitVariants = Array.isArray(p.variants) && p.variants.length > 0;

    if (hasExplicitVariants) {
      p.variants.forEach((v, idx) => {
        const vPrices = v.prices || {};
        const vPrice = (vPrices.b2r !== undefined && vPrices.b2r !== null && vPrices.b2r !== '') ? Number(vPrices.b2r) : baseResellerPrice;
        const vMrp = (vPrices.single !== undefined && vPrices.single !== null && vPrices.single !== '') ? Number(vPrices.single) : baseSuggestedMrp;
        const vSku = v.code || `${p.id || p.groupKey}-${(v.color || `VAR${idx + 1}`).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) || `V${idx + 1}`}-${idx + 1}`;
        const vColor = v.color || `Option ${idx + 1}`;
        const vImage = (v.image || primaryImage || '').trim();
        const vStock = getVariantQuantity(v, p, isOutOfStock);

        items.push({
          id: `${p.id || p.groupKey}-${idx + 1}`,
          product_id: p.id || p.groupKey,
          handle: handle,
          Handle: handle,
          title: p.title || p.name,
          Title: p.title || p.name,
          sku: vSku,
          SKU: vSku,
          barcode: vSku,
          Barcode: vSku,
          price: vPrice,
          Price: vPrice,
          compare_at_price: vMrp,
          Compare_At_Price: vMrp,
          mrp: vMrp,
          quantity: vStock,
          Quantity: vStock,
          inventory_quantity: vStock,
          Inventory_Quantity: vStock,
          qty: vStock,
          Qty: vStock,
          stock: vStock,
          Stock: vStock,
          inventory: vStock,
          Inventory: vStock,
          stock_quantity: vStock,
          Stock_Quantity: vStock,
          available: vStock,
          Available: vStock,
          available_quantity: vStock,
          Available_Quantity: vStock,
          is_available: !isOutOfStock && vStock > 0,
          stock_status: p.stockStatusOverride || (isOutOfStock ? 'out-of-stock' : 'ready-stock'),
          stock_status_label: p.stockStatusLabel || (isOutOfStock ? 'Out of Stock' : 'Ready Stock'),
          inventory_management: 'shopify',
          inventory_policy: 'deny',
          option1_name: 'Color',
          option1_value: vColor,
          color: vColor,
          Color: vColor,
          image: vImage || primaryImage,
          Image: vImage || primaryImage,
          image_url: vImage || primaryImage,
          Image_URL: vImage || primaryImage,
          Image_Url: vImage || primaryImage,
          image_src: vImage || primaryImage,
          Image_Src: vImage || primaryImage,
          product_images: allImagesStr,
          Product_Images: allImagesStr,
          product_image: primaryImage,
          Product_Image: primaryImage,
          variant_image: vImage || primaryImage,
          Variant_Image: vImage || primaryImage,
          variant_image_url: vImage || primaryImage,
          Variant_Image_URL: vImage || primaryImage,
          Variant_Image_Url: vImage || primaryImage,
          variant_image_src: vImage || primaryImage,
          Variant_Image_Src: vImage || primaryImage,
          variant_img: vImage || primaryImage,
          Variant_Img: vImage || primaryImage,
          featured_image: primaryImage,
          Featured_Image: primaryImage,
          images: allImagesStr,
          Images: allImagesStr,
          image_1: cleanImageList[0] || '',
          image_2: cleanImageList[1] || '',
          image_3: cleanImageList[2] || '',
          image_4: cleanImageList[3] || '',
          image_5: cleanImageList[4] || '',
          image_6: cleanImageList[5] || '',
          body_html: descHtml,
          description: descHtml,
          Description: descHtml,
          vendor: 'Weave365 Wholesale',
          Vendor: 'Weave365 Wholesale',
          product_type: p.category || 'Sarees',
          category: p.category || 'Sarees',
          Category: p.category || 'Sarees',
          sub_category: p.subCategory || '',
          fabric: p.fabric || '',
          Fabric: p.fabric || '',
          weave: p.weave || '',
          Weave: p.weave || '',
          work: p.work || '',
          Work: p.work || '',
          pattern: p.pattern || '',
          Pattern: p.pattern || '',
          purity: p.purity || '',
          Purity: p.purity || '',
          type: p.type || '',
          Type: p.type || '',
          style: p.style || '',
          Style: p.style || '',
          occasion: p.occasion || '',
          Occasion: p.occasion || '',
          tags: tagsStr,
          Tags: tagsStr,
          published: !isOutOfStock,
          inventory_tracked: true,
          status: isOutOfStock ? 'draft' : 'active',
          weight: weightInfo.kg,
          Weight: weightInfo.kg,
          weight_unit: 'kg',
          Weight_Unit: 'kg',
          grams: weightInfo.grams,
          Grams: weightInfo.grams,
          weight_g: weightInfo.grams,
        });
      });
    } else {
      const colors = (Array.isArray(p.colors) && p.colors.length > 0) ? p.colors : ['Default'];
      colors.forEach((color, idx) => {
        const vSku = `${p.id || p.groupKey}-${color.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) || `C${idx + 1}`}-${idx + 1}`;
        const vStock = productQty;
        items.push({
          id: `${p.id || p.groupKey}-${idx + 1}`,
          product_id: p.id || p.groupKey,
          handle: handle,
          Handle: handle,
          title: p.title || p.name,
          Title: p.title || p.name,
          sku: vSku,
          SKU: vSku,
          barcode: vSku,
          Barcode: vSku,
          price: baseResellerPrice,
          Price: baseResellerPrice,
          compare_at_price: baseSuggestedMrp,
          Compare_At_Price: baseSuggestedMrp,
          mrp: baseSuggestedMrp,
          quantity: vStock,
          Quantity: vStock,
          inventory_quantity: vStock,
          Inventory_Quantity: vStock,
          qty: vStock,
          Qty: vStock,
          stock: vStock,
          Stock: vStock,
          inventory: vStock,
          Inventory: vStock,
          stock_quantity: vStock,
          Stock_Quantity: vStock,
          available: vStock,
          Available: vStock,
          available_quantity: vStock,
          Available_Quantity: vStock,
          is_available: !isOutOfStock && vStock > 0,
          stock_status: p.stockStatusOverride || (isOutOfStock ? 'out-of-stock' : 'ready-stock'),
          stock_status_label: p.stockStatusLabel || (isOutOfStock ? 'Out of Stock' : 'Ready Stock'),
          inventory_management: 'shopify',
          inventory_policy: 'deny',
          option1_name: 'Color',
          option1_value: color || 'Default',
          color: color,
          Color: color,
          image: primaryImage,
          Image: primaryImage,
          image_url: primaryImage,
          Image_URL: primaryImage,
          Image_Url: primaryImage,
          image_src: primaryImage,
          Image_Src: primaryImage,
          product_images: allImagesStr,
          Product_Images: allImagesStr,
          product_image: primaryImage,
          Product_Image: primaryImage,
          variant_image: primaryImage,
          Variant_Image: primaryImage,
          variant_image_url: primaryImage,
          Variant_Image_URL: primaryImage,
          Variant_Image_Url: primaryImage,
          variant_image_src: primaryImage,
          Variant_Image_Src: primaryImage,
          variant_img: primaryImage,
          Variant_Img: primaryImage,
          featured_image: primaryImage,
          Featured_Image: primaryImage,
          images: allImagesStr,
          Images: allImagesStr,
          image_1: cleanImageList[0] || '',
          image_2: cleanImageList[1] || '',
          image_3: cleanImageList[2] || '',
          image_4: cleanImageList[3] || '',
          image_5: cleanImageList[4] || '',
          image_6: cleanImageList[5] || '',
          body_html: descHtml,
          description: descHtml,
          Description: descHtml,
          vendor: 'Weave365 Wholesale',
          Vendor: 'Weave365 Wholesale',
          product_type: p.category || 'Sarees',
          category: p.category || 'Sarees',
          Category: p.category || 'Sarees',
          sub_category: p.subCategory || '',
          fabric: p.fabric || '',
          Fabric: p.fabric || '',
          weave: p.weave || '',
          Weave: p.weave || '',
          work: p.work || '',
          Work: p.work || '',
          pattern: p.pattern || '',
          Pattern: p.pattern || '',
          purity: p.purity || '',
          Purity: p.purity || '',
          type: p.type || '',
          Type: p.type || '',
          style: p.style || '',
          Style: p.style || '',
          occasion: p.occasion || '',
          Occasion: p.occasion || '',
          tags: tagsStr,
          Tags: tagsStr,
          published: !isOutOfStock,
          inventory_tracked: true,
          status: isOutOfStock ? 'draft' : 'active',
          weight: weightInfo.kg,
          Weight: weightInfo.kg,
          weight_unit: 'kg',
          Weight_Unit: 'kg',
          grams: weightInfo.grams,
          Grams: weightInfo.grams,
          weight_g: weightInfo.grams,
        });
      });
    }
  }

  if (effectiveKey) {
    setBoundedCache(syncFeedCache, effectiveKey, {
      data: items,
      timestamp: Date.now(),
    });
  }

  return items;
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const SHOPIFY_CSV_HEADERS = [
  'Handle',
  'Title',
  'Body (HTML)',
  'Vendor',
  'Standardized Product Type',
  'Custom Product Type',
  'Tags',
  'Published',
  'Option1 Name',
  'Option1 Value',
  'Option2 Name',
  'Option2 Value',
  'Option3 Name',
  'Option3 Value',
  'Variant SKU',
  'Variant Grams',
  'Variant Inventory Tracker',
  'Variant Inventory Qty',
  'Variant Inventory Policy',
  'Variant Fulfillment Service',
  'Variant Price',
  'Variant Compare At Price',
  'Variant Requires Shipping',
  'Variant Taxable',
  'Variant Barcode',
  'Image Src',
  'Image Position',
  'Image Alt Text',
  'Gift Card',
  'SEO Title',
  'SEO Description',
  'Google Shopping / Google Product Category',
  'Google Shopping / Gender',
  'Google Shopping / Age Group',
  'Google Shopping / MPN',
  'Google Shopping / Condition',
  'Google Shopping / Custom Product',
  'Google Shopping / Custom Label 0',
  'Google Shopping / Custom Label 1',
  'Google Shopping / Custom Label 2',
  'Google Shopping / Custom Label 3',
  'Google Shopping / Custom Label 4',
  'Variant Image',
  'Variant Weight Unit',
  'Variant Tax Code',
  'Cost per item',
  'Status',
];

/**
 * Transform standard products into Matrixify / Shopify standard CSV feed.
 * Fully compliant with Matrixify import engine and Shopify native bulk product importer.
 * Produces handle-grouped rows for color variants and all gallery images.
 */
function formatForMatrixifyCsv(products, effectiveKey = null) {
  if (effectiveKey) {
    const cached = syncFeedCache.get(effectiveKey);
    if (cached && (Date.now() - cached.timestamp < SYNC_FEED_CACHE_TTL_MS)) {
      return cached.data;
    }
  }

  const rows = [];
  rows.push(SHOPIFY_CSV_HEADERS.map(escapeCsvCell).join(','));

  for (const p of products) {
    const baseSlug = (p.title || p.name || 'product')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const idSlug = String(p.id || p.groupKey || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const handle = idSlug && !baseSlug.endsWith(idSlug) ? `${baseSlug}-${idSlug}` : baseSlug;

    const firstPrices = p.variants?.[0]?.prices || {};
    const resellerPrice = Number(firstPrices.b2r || p.resellerPrice || (firstPrices.single ? firstPrices.single : 0));
    const suggestedMrp = Number(firstPrices.single || p.suggestedMrp || Math.round(resellerPrice * 1.5));
    const isOutOfStock = Boolean(p.isOutOfStock || p.isArchived || (typeof p.quantity === 'number' && p.quantity <= 0));
    const productQty = getProductQuantity(p, isOutOfStock);
    const weightInfo = getAdjustedWeight(p);
    const descHtml = buildProductDescriptionHtml(p, weightInfo);

    const tagsStr = [
      p.fabric,
      p.weave,
      p.work,
      p.pattern,
      p.purity,
      p.type,
      p.style,
      p.occasion,
      p.category,
      p.subCategory,
      p.stockStatusLabel || (isOutOfStock ? 'Out of Stock' : 'Ready Stock'),
    ].filter(Boolean).join(', ');

    const rawImages = Array.isArray(p.images) ? p.images : (p.images ? [p.images] : []);
    const cleanImageList = rawImages.map(s => String(s || '').trim()).filter(s => s.startsWith('http'));
    const primaryImage = cleanImageList[0] || (typeof p.image === 'string' ? p.image.trim() : '');
    if (primaryImage && !cleanImageList.includes(primaryImage)) cleanImageList.unshift(primaryImage);

    const hasExplicitVariants = Array.isArray(p.variants) && p.variants.length > 0;
    
    // Deduplicate variants strictly by unique color name to prevent Shopify variant collision errors
    const seenColors = new Set();
    const uniqueVariantsRaw = [];
    if (hasExplicitVariants) {
      for (let idx = 0; idx < p.variants.length; idx++) {
        const v = p.variants[idx];
        const rawColor = String(v.color || `Option ${idx + 1}`).trim();
        const colorKey = rawColor.toLowerCase();
        if (seenColors.has(colorKey)) {
          if (v.image && !cleanImageList.includes(v.image.trim())) {
            cleanImageList.push(v.image.trim());
          }
          continue;
        }
        seenColors.add(colorKey);
        uniqueVariantsRaw.push({ ...v, color: rawColor, _index: idx });
      }
    } else {
      const colorArr = Array.isArray(p.colors) && p.colors.length > 0 ? p.colors : ['Default'];
      for (let idx = 0; idx < colorArr.length; idx++) {
        const c = String(colorArr[idx] || `Option ${idx + 1}`).trim();
        const colorKey = c.toLowerCase();
        if (seenColors.has(colorKey)) continue;
        seenColors.add(colorKey);
        uniqueVariantsRaw.push({ color: c, _index: idx });
      }
    }

    const variantList = uniqueVariantsRaw.map((v, idx) => {
      const vPrices = v.prices || {};
      const vPrice = (vPrices.b2r !== undefined && vPrices.b2r !== null && vPrices.b2r !== '') ? Number(vPrices.b2r) : resellerPrice;
      const vMrp = (vPrices.single !== undefined && vPrices.single !== null && vPrices.single !== '') ? Number(vPrices.single) : suggestedMrp;
      const vSku = v.code || `${p.id || p.groupKey}-${(v.color || `VAR${idx + 1}`).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) || `V${idx + 1}`}-${idx + 1}`;
      const vStock = getVariantQuantity(v, p, isOutOfStock);
      const vImg = (v.image || '').trim();
      if (vImg && !cleanImageList.includes(vImg)) {
        cleanImageList.push(vImg);
      }
      return {
        sku: vSku,
        color: v.color,
        price: vPrice,
        compare_at_price: vMrp,
        stock: vStock,
        image: vImg,
      };
    });

    const totalRowsForProduct = Math.max(variantList.length, cleanImageList.length, 1);

    for (let i = 0; i < totalRowsForProduct; i++) {
      const isFirst = (i === 0);
      const variant = variantList[i] || null;
      const imgSrc = cleanImageList[i] || '';
      const imgPos = imgSrc ? i + 1 : '';
      const imgAlt = imgSrc ? `${p.title || p.name} - View ${i + 1}` : '';

      // Product-level attributes (populated only on the primary row)
      const titleVal = isFirst ? (p.title || p.name) : '';
      const bodyVal = isFirst ? descHtml : '';
      const vendorVal = isFirst ? 'Weave365 Wholesale' : '';
      const stdTypeVal = isFirst ? (p.category || 'Sarees') : '';
      const custTypeVal = isFirst ? (p.subCategory || '') : '';
      const tagsVal = isFirst ? tagsStr : '';
      const pubVal = isFirst ? (!isOutOfStock ? 'TRUE' : 'FALSE') : '';
      const opt1Name = isFirst ? (variantList.length > 0 ? 'Color' : 'Title') : '';
      const statusVal = isFirst ? (isOutOfStock ? 'draft' : 'active') : '';
      const giftCardVal = isFirst ? 'FALSE' : '';
      const seoTitleVal = isFirst ? (p.title || p.name) : '';
      const seoDescVal = isFirst ? (p.description || p.fullDescription || p.summary || p.title || '') : '';

      // Variant-level attributes
      const opt1Val = variant ? (variant.color || 'Default') : '';
      const skuVal = variant ? variant.sku : '';
      const gramsVal = variant ? weightInfo.grams : '';
      const invTrackerVal = variant ? 'shopify' : '';
      const invQtyVal = variant ? variant.stock : '';
      const invPolicyVal = variant ? 'deny' : '';
      const fulfillVal = variant ? 'manual' : '';
      const priceVal = variant ? variant.price : '';
      const comparePriceVal = variant ? variant.compare_at_price : '';
      const reqShipVal = variant ? 'TRUE' : '';
      const taxableVal = variant ? 'TRUE' : '';
      const barcodeVal = variant ? variant.sku : '';
      const variantImgVal = variant ? (variant.image || (isFirst ? primaryImage : '')) : '';
      const weightUnitVal = variant ? 'kg' : '';

      const row = [
        handle,
        titleVal,
        bodyVal,
        vendorVal,
        stdTypeVal,
        custTypeVal,
        tagsVal,
        pubVal,
        opt1Name,
        opt1Val,
        '', // Option2 Name
        '', // Option2 Value
        '', // Option3 Name
        '', // Option3 Value
        skuVal,
        gramsVal,
        invTrackerVal,
        invQtyVal,
        invPolicyVal,
        fulfillVal,
        priceVal,
        comparePriceVal,
        reqShipVal,
        taxableVal,
        barcodeVal,
        imgSrc,
        imgPos,
        imgAlt,
        giftCardVal,
        seoTitleVal,
        seoDescVal,
        '', // Google Shopping Category
        '', // Gender
        '', // Age Group
        '', // MPN
        '', // Condition
        '', // Custom Product
        '', // Custom Label 0
        '', // Custom Label 1
        '', // Custom Label 2
        '', // Custom Label 3
        '', // Custom Label 4
        variantImgVal,
        weightUnitVal,
        '', // Variant Tax Code
        '', // Cost per item
        statusVal,
      ];

      rows.push(row.map(escapeCsvCell).join(','));
    }
  }

  const csvResult = rows.join('\r\n');

  if (effectiveKey) {
    setBoundedCache(syncFeedCache, effectiveKey, {
      data: csvResult,
      timestamp: Date.now(),
    });
  }

  return csvResult;
}

const WOO_CSV_HEADERS = [
  'Type',
  'SKU',
  'Name',
  'Published',
  'Is featured?',
  'Visibility in catalog',
  'Short description',
  'Description',
  'In stock?',
  'Stock',
  'Backorders allowed?',
  'Weight (kg)',
  'Regular price',
  'Sale price',
  'Categories',
  'Tags',
  'Images',
  'Parent',
  'Attribute 1 name',
  'Attribute 1 value(s)',
  'Attribute 1 visible',
  'Attribute 1 global',
];

function firstPositiveNumber(...candidates) {
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null || candidate === '') continue;
    const num = Number(candidate);
    if (Number.isFinite(num) && num > 0) {
      return num;
    }
  }
  return 0;
}

function normalizeHttpsImageUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  const candidate = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  if (!candidate.startsWith('https://')) return '';
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' ? candidate : '';
  } catch {
    return '';
  }
}

/**
 * Apply reseller markup (% and/or flat) and optional price rounding,
 * clamping to safe bounds and guaranteeing finalPrice >= basePrice.
 */
export function applyResellerMarkup(basePrice, markupPct = 0, markupFlat = 0, roundTo = 'none') {
  const base = Number(basePrice);
  if (!Number.isFinite(base) || base <= 0) {
    return 0;
  }

  const rawPct = Number(markupPct);
  const pct = Number.isFinite(rawPct) ? Math.min(500, Math.max(0, rawPct)) : 0;
  const rawFlat = Number(markupFlat);
  const flat = Number.isFinite(rawFlat) ? Math.min(100000, Math.max(0, rawFlat)) : 0;
  const normalizedRound = String(roundTo || 'none').trim().toLowerCase();
  const mode = ['none', '10', '50', '99'].includes(normalizedRound) ? normalizedRound : 'none';

  const cleanMarkedUp = Math.round((base * (1 + pct / 100) + flat) * 100) / 100;
  let finalPrice = cleanMarkedUp;

  if (mode === '10') {
    finalPrice = Math.round(cleanMarkedUp / 10) * 10;
    if (finalPrice < base) {
      finalPrice = Math.ceil(base / 10) * 10;
    }
  } else if (mode === '50') {
    finalPrice = Math.round(cleanMarkedUp / 50) * 50;
    if (finalPrice < base) {
      finalPrice = Math.ceil(base / 50) * 50;
    }
  } else if (mode === '99') {
    finalPrice = Math.floor(cleanMarkedUp / 100) * 100 + 99;
    if (finalPrice < cleanMarkedUp) {
      finalPrice += 100;
    }
    while (finalPrice < base) {
      finalPrice += 100;
    }
  }

  if (finalPrice < base) {
    finalPrice = base;
  }

  return Math.round(finalPrice * 100) / 100;
}

/**
 * Transform products into the official WooCommerce Product CSV Importer format (22 columns).
 * Prepends UTF-8 BOM (\uFEFF), emits simple vs variable+variation rows, preserves variant _index
 * for stock_map-compatible fallback SKUs, and applies optional reseller price markup/rounding.
 */
export function formatForWooCommerceCsv(products, effectiveKey = null, markupOptions = {}) {
  if (effectiveKey) {
    const cached = syncFeedCache.get(effectiveKey);
    if (cached && (Date.now() - cached.timestamp < SYNC_FEED_CACHE_TTL_MS)) {
      return cached.data;
    }
  }

  const markupPct = markupOptions?.markupPct ?? 0;
  const markupFlat = markupOptions?.markupFlat ?? 0;
  const roundTo = markupOptions?.roundTo ?? 'none';

  const rows = [];
  rows.push(WOO_CSV_HEADERS.map(escapeCsvCell).join(','));

  for (const p of (Array.isArray(products) ? products : [])) {
    if (!p || typeof p !== 'object') continue;
    if (p.isArchived || p.stockStatusOverride === 'archived') continue;

    const parentSku = String(p.id || p.groupKey || '').trim();
    if (!parentSku) continue;

    const title = String(p.title || p.name || '').trim();
    const firstPrices = p.variants?.[0]?.prices || {};
    const baseResellerPrice = firstPositiveNumber(
      firstPrices.b2r,
      p.reseller_price,
      p.resellerPrice,
      p.price,
      p.variants?.[0]?.price,
      firstPrices.single
    );

    const productStockKey = p.stockStatusOverride || '';
    const productIsOutOfStock = Boolean(
      p.isOutOfStock ||
      p.isArchived ||
      productStockKey === 'out-of-stock' ||
      productStockKey === 'archived' ||
      (typeof p.quantity === 'number' && p.quantity <= 0)
    );
    const productQty = getProductQuantity(p, productIsOutOfStock);
    const weightInfo = getAdjustedWeight(p);
    const shortDesc = String(p.summary || p.description || '').trim();
    const descHtml = buildProductDescriptionHtml(p, weightInfo);

    const cat = String(p.category || '').trim();
    const subCat = String(p.subCategory || '').trim();
    const categoriesStr = cat ? (subCat ? `${cat} > ${subCat}` : cat) : '';

    const tagsStr = Array.from(new Set([
      p.fabric,
      p.weave,
      p.work,
      p.pattern,
      p.purity,
      p.type,
      p.style,
      p.occasion,
      p.category,
      p.subCategory,
      p.stockStatusLabel || (productIsOutOfStock ? 'Out of Stock' : 'Ready Stock'),
    ].map(s => String(s || '').trim()).filter(Boolean))).join(', ');

    const rawImages = Array.isArray(p.images) ? p.images : (p.images ? [p.images] : []);
    const cleanImageList = [];
    const addGalleryImage = (url) => {
      const normalized = normalizeHttpsImageUrl(url);
      if (normalized && !cleanImageList.includes(normalized)) {
        cleanImageList.push(normalized);
      }
    };
    for (const img of rawImages) {
      addGalleryImage(img);
    }
    addGalleryImage(p.image);

    const hasExplicitVariants = Array.isArray(p.variants) && p.variants.length > 0;
    const seenColors = new Set();
    const uniqueVariantsRaw = [];
    const extraDuplicateVariantImages = [];

    if (hasExplicitVariants) {
      for (let idx = 0; idx < p.variants.length; idx++) {
        const v = p.variants[idx];
        if (!v || typeof v !== 'object') continue;
        const origColor = String(v.color || '').trim();
        const displayColor = origColor || `Option ${idx + 1}`;
        const colorKey = displayColor.toLowerCase();
        if (seenColors.has(colorKey)) {
          extraDuplicateVariantImages.push(v.image);
          if (Array.isArray(v.images)) {
            extraDuplicateVariantImages.push(...v.images);
          }
          continue;
        }
        seenColors.add(colorKey);
        uniqueVariantsRaw.push({
          ...v,
          color: displayColor,
          _origColor: origColor,
          _index: idx,
        });
      }
    } else if (Array.isArray(p.colors) && p.colors.length > 0) {
      for (let idx = 0; idx < p.colors.length; idx++) {
        const origColor = String(p.colors[idx] || '').trim();
        const displayColor = origColor || `Option ${idx + 1}`;
        const colorKey = displayColor.toLowerCase();
        if (seenColors.has(colorKey)) continue;
        seenColors.add(colorKey);
        uniqueVariantsRaw.push({
          color: displayColor,
          _origColor: displayColor,
          _index: idx,
        });
      }
    }

    const variantList = uniqueVariantsRaw.map((v) => {
      const vPrices = v.prices || {};
      const vBasePrice = firstPositiveNumber(
        vPrices.b2r,
        v.reseller_price,
        v.resellerPrice,
        v.price,
        baseResellerPrice,
        vPrices.single
      );

      // Preserve _index so fallback SKU matches stockMapService.js / fallback stock_map
      const slugSource = hasExplicitVariants ? (v._origColor || `VAR${v._index + 1}`) : v.color;
      const vColorSlug = slugSource
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 16) || `V${v._index + 1}`;
      const fallbackSku = `${parentSku}-${vColorSlug}-${v._index + 1}`;
      const explicitSku = String(v.code || '').trim() || String(v.sku || '').trim();
      const vSku = (explicitSku && explicitSku !== parentSku) ? explicitSku : fallbackSku;

      const vStockKey = v.stockStatusOverride || (productIsOutOfStock ? 'out-of-stock' : productStockKey);
      const vIsArchived = vStockKey === 'archived' || Boolean(v.isArchived) || Boolean(p.isArchived);
      const vIsOutOfStock = productIsOutOfStock ||
        vIsArchived ||
        vStockKey === 'out-of-stock' ||
        Boolean(v.isOutOfStock) ||
        (typeof v.quantity === 'number' && v.quantity <= 0);
      const vStock = vIsOutOfStock ? 0 : getVariantQuantity(v, p, vIsOutOfStock);
      const vInStock = !vIsOutOfStock && vStock > 0;

      const vColorOptImg = Array.isArray(p.colorOptions)
        ? p.colorOptions.find((c) => String(c?.name || '').trim().toLowerCase() === v.color.toLowerCase())?.image
        : '';
      const vColorMapImg = p.colorImages && typeof p.colorImages === 'object'
        ? p.colorImages[v.color]
        : '';
      const vImg = normalizeHttpsImageUrl(
        v.image || (Array.isArray(v.images) ? v.images[0] : '') || vColorOptImg || vColorMapImg || ''
      );
      if (vImg) {
        addGalleryImage(vImg);
      }
      if (Array.isArray(v.images)) {
        for (const vi of v.images) addGalleryImage(vi);
      }

      return {
        sku: vSku,
        color: v.color,
        basePrice: vBasePrice,
        stock: vStock,
        inStock: vInStock,
        image: vImg,
      };
    });

    for (const extraImg of extraDuplicateVariantImages) {
      addGalleryImage(extraImg);
    }

    if (variantList.length <= 1) {
      const soleVariant = variantList[0] || null;
      const simpleBasePrice = soleVariant ? soleVariant.basePrice : baseResellerPrice;
      const simpleStock = (hasExplicitVariants && soleVariant) ? soleVariant.stock : productQty;
      const simpleInStock = (hasExplicitVariants && soleVariant)
        ? soleVariant.inStock
        : (!productIsOutOfStock && productQty > 0);
      const regularPrice = applyResellerMarkup(simpleBasePrice, markupPct, markupFlat, roundTo);

      rows.push([
        'simple',
        parentSku,
        title,
        1,
        0,
        'visible',
        shortDesc,
        descHtml,
        simpleInStock ? 1 : 0,
        simpleStock,
        0,
        weightInfo.kg,
        regularPrice,
        '',
        categoriesStr,
        tagsStr,
        cleanImageList.join(', '),
        '',
        '',
        '',
        '',
        '',
      ].map(escapeCsvCell).join(','));
    } else {
      const anyVariantInStock = variantList.some((v) => v.inStock);
      const colorValuesStr = variantList.map((v) => v.color).join(', ');

      rows.push([
        'variable',
        parentSku,
        title,
        1,
        0,
        'visible',
        shortDesc,
        descHtml,
        anyVariantInStock ? 1 : 0,
        '',
        0,
        weightInfo.kg,
        '',
        '',
        categoriesStr,
        tagsStr,
        cleanImageList.join(', '),
        '',
        'Color',
        colorValuesStr,
        1,
        0,
      ].map(escapeCsvCell).join(','));

      for (const v of variantList) {
        const vRegularPrice = applyResellerMarkup(v.basePrice, markupPct, markupFlat, roundTo);
        const vName = title ? `${title} - ${v.color}` : v.color;

        rows.push([
          'variation',
          v.sku,
          vName,
          1,
          0,
          'visible',
          '',
          '',
          v.inStock ? 1 : 0,
          v.stock,
          0,
          weightInfo.kg,
          vRegularPrice,
          '',
          '',
          '',
          v.image,
          parentSku,
          'Color',
          v.color,
          '',
          0,
        ].map(escapeCsvCell).join(','));
      }
    }
  }

  const csvResult = `\uFEFF${rows.join('\r\n')}`;

  if (effectiveKey) {
    setBoundedCache(syncFeedCache, effectiveKey, {
      data: csvResult,
      timestamp: Date.now(),
    });
  }

  return csvResult;
}

/**
 * Stock status route handler querying `products` + `product_variants` directly.
 */
export async function handleStockStatusRequest(request, supabase, auth, searchParams) {
  const cors = getCorsHeaders(request, auth?.keyRecord?.client_website);
  const envHeaders = getEnvironmentHeaders(auth?.keyRecord);
  const isSandbox = isSandboxKey(auth?.keyRecord);
  const responseHeaders = { ...securePrivateHeaders, ...cors, ...envHeaders };

  const stockSkusParam = searchParams?.get('skus') || searchParams?.get('ids') || searchParams?.get('sku');
  const requestedList = stockSkusParam
    ? stockSkusParam.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  const products = requestedList.length > 0
    ? await fetchProductsByIdentifiers(supabase, requestedList, { includeArchived: true, includeCost: false, includeWholesale: false })
    : await getCachedCatalogProducts(supabase);

  const authorizedProducts = getAuthorizedProducts(products, auth?.keyRecord);
  let resultProducts = authorizedProducts;

  let requestedSkus = null;
  if (requestedList.length > 0) {
    requestedSkus = new Set(requestedList.map((s) => s.toLowerCase()));
    resultProducts = resultProducts.filter((p) => {
      const pId = String(p.id || '').trim().toLowerCase();
      const pGroup = String(p.groupKey || '').trim().toLowerCase();
      if (requestedSkus.has(pId) || requestedSkus.has(pGroup)) return true;
      if (Array.isArray(p.variants) && p.variants.some((v) => {
        const vCode = String(v?.code || '').trim().toLowerCase();
        const vSku = String(v?.sku || '').trim().toLowerCase();
        const vId = String(v?.id || '').trim().toLowerCase();
        return (vCode && requestedSkus.has(vCode)) ||
               (vSku && requestedSkus.has(vSku)) ||
               (vId && requestedSkus.has(vId));
      })) return true;
      return false;
    });
  }

  const stockMap = {};
  resultProducts.forEach((p) => {
    if (!p || typeof p !== 'object') return;
    const parentKey = String(p.id || p.groupKey || '').trim();
    if (!parentKey) return;

    const isOutOfStock = Boolean(p.isOutOfStock || p.isArchived || (typeof p.quantity === 'number' && p.quantity <= 0));
    const productQty = getProductQuantity(p, isOutOfStock);
    const stockStatus = p.stockStatusOverride || (isOutOfStock ? 'out-of-stock' : 'ready-stock');
    const inStock = !isOutOfStock && productQty > 0;
    const stockLabel = p.stockStatusLabel || (isOutOfStock ? (p.isArchived ? 'Archived (Hidden)' : 'Out of Stock') : (stockStatus === 'pre-order' ? 'Pre-Order' : (stockStatus === 'back-soon' ? 'Back Soon' : 'Ready Stock')));
    const updatedAt = p.stockLastUpdatedIST || p.stockLastUpdated || new Date().toISOString();

    const parentItem = {
      title: p.title || p.name || '',
      in_stock: inStock,
      quantity: productQty,
      stock_status: stockStatus,
      status: stockStatus,
      is_available: inStock,
      stock_label: stockLabel,
      updated_at: updatedAt,
    };

    const isParentDirectlyRequested = Boolean(
      requestedSkus && (
        requestedSkus.has(parentKey.toLowerCase()) ||
        (p.id && requestedSkus.has(String(p.id).toLowerCase())) ||
        (p.groupKey && requestedSkus.has(String(p.groupKey).toLowerCase()))
      )
    );

    // If no specific SKUs requested, or if parent was directly requested:
    if (!requestedSkus || isParentDirectlyRequested) {
      stockMap[parentKey] = parentItem;
      if (p.id && String(p.id).trim() !== parentKey) stockMap[String(p.id).trim()] = parentItem;
      if (p.groupKey && String(p.groupKey).trim() !== parentKey) stockMap[String(p.groupKey).trim()] = parentItem;
    }

    // Populate variant SKUs
    if (Array.isArray(p.variants) && p.variants.length > 0) {
      p.variants.forEach((v, idx) => {
        if (!v || typeof v !== 'object') return;
        const vCode = String(v.code || '').trim();
        const vSkuProp = String(v.sku || '').trim();
        const vIdProp = String(v.id || '').trim();
        const vIndexSku = `${parentKey}-${idx + 1}`;
        const colorSlug = (v.color || `VAR${idx + 1}`).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) || `V${idx + 1}`;
        const vMatrixifySku = `${parentKey}-${colorSlug}-${idx + 1}`;

        const vStockKey = v.stockStatusOverride || (isOutOfStock ? 'out-of-stock' : stockStatus);
        const vIsArchived = vStockKey === 'archived' || Boolean(v.isArchived) || p.isArchived;
        const vIsOutOfStock = isOutOfStock || vIsArchived || vStockKey === 'out-of-stock' || Boolean(v.isOutOfStock) || (typeof v.quantity === 'number' && v.quantity <= 0);
        const vStock = getVariantQuantity(v, p, isOutOfStock);
        const vStatus = vStockKey || (vIsOutOfStock ? 'out-of-stock' : 'ready-stock');
        const vInStock = !vIsOutOfStock && vStock > 0;

        let vStockLabel = v.stockStatusLabel;
        if (!vStockLabel) {
          if (vIsOutOfStock) {
            vStockLabel = vIsArchived ? 'Archived (Hidden)' : 'Out of Stock';
          } else if (vStatus === 'pre-order') {
            vStockLabel = 'Pre-Order';
          } else if (vStatus === 'back-soon') {
            vStockLabel = 'Back Soon';
          } else {
            vStockLabel = 'Ready Stock';
          }
        }

        const vTitle = v.title || (p.title || p.name ? `${p.title || p.name}${v.color ? ` - ${v.color}` : ''}` : '');

        const variantItem = {
          title: vTitle,
          in_stock: vInStock,
          quantity: vStock,
          stock_status: vStatus,
          status: vStatus,
          is_available: vInStock,
          stock_label: vStockLabel,
          updated_at: v.stockLastUpdatedIST || updatedAt,
        };

        const keysForVariant = new Set();
        if (vCode) keysForVariant.add(vCode);
        if (vSkuProp) keysForVariant.add(vSkuProp);
        if (vIdProp) keysForVariant.add(vIdProp);
        keysForVariant.add(vIndexSku);
        keysForVariant.add(vMatrixifySku);

        for (const k of keysForVariant) {
          if (!k || k === parentKey) continue;
          const kLower = k.toLowerCase();
          const isVariantRequested = !requestedSkus || requestedSkus.has(kLower) || isParentDirectlyRequested;
          if (isVariantRequested) {
            stockMap[k] = variantItem;
          }
        }
      });
    } else if (Array.isArray(p.colors) && p.colors.length > 0) {
      p.colors.forEach((color, idx) => {
        const c = String(color || `Option ${idx + 1}`).trim();
        const colorSlug = c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) || `V${idx + 1}`;
        const vIndexSku = `${parentKey}-${idx + 1}`;
        const vMatrixifySku = `${parentKey}-${colorSlug}-${idx + 1}`;
        const vTitle = p.title || p.name ? `${p.title || p.name} - ${c}` : '';

        const variantItem = {
          title: vTitle,
          in_stock: inStock,
          quantity: productQty,
          stock_status: stockStatus,
          status: stockStatus,
          is_available: inStock,
          stock_label: stockLabel,
          updated_at: updatedAt,
        };

        const keysForVariant = new Set([vIndexSku, vMatrixifySku]);

        for (const k of keysForVariant) {
          if (!k || k === parentKey) continue;
          const kLower = k.toLowerCase();
          const isVariantRequested = !requestedSkus || requestedSkus.has(kLower) || isParentDirectlyRequested;
          if (isVariantRequested) {
            stockMap[k] = variantItem;
          }
        }
      });
    }
  });

  return Response.json({
    status: 'success',
    environment: isSandbox ? 'sandbox' : 'production',
    is_sandbox: isSandbox,
    timestamp: new Date().toISOString(),
    total_items: Object.keys(stockMap).length,
    stock_map: stockMap,
  }, {
    status: 200,
    headers: responseHeaders,
  });
}

/**
 * Main GET router for /api/v1/*
 */
export async function handleDeveloperApiGet(request, pathSegments) {
  const supabase = await getSupabase();
  if (!supabase) {
    return Response.json({ status: 'error', code: 'DATABASE_ERROR', message: 'Database unconfigured' }, { status: 500, headers: defaultCorsHeaders });
  }

  const rawEndpoint = pathSegments[1] || ''; // e.g. 'catalog', 'catalog.json', 'catalog.csv', 'stock-status', 'products', 'me'
  const endpoint = rawEndpoint.replace(/\.(json|csv)$/i, '');
  const isJsonExtension = rawEndpoint.toLowerCase().endsWith('.json');
  const isCsvExtension = rawEndpoint.toLowerCase().endsWith('.csv');
  const { searchParams } = new URL(request.url);

  // 0. Automated Cron Endpoint for Subscription Renewal Reminders (7-day and 3-day notices)
  if (endpoint === 'cron-renewal-reminders' || endpoint === 'check-renewal-reminders') {
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get('authorization') || '';
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return Response.json({ status: 'error', code: 'UNAUTHORIZED', message: 'Valid cron secret required.' }, { status: 401, headers: defaultCorsHeaders });
    }
    const result = await checkAndSendRenewalReminders(supabase);
    return Response.json({ status: 'success', result }, { headers: defaultCorsHeaders });
  }

  // 1. Authenticate Request
  const auth = await authenticateApiKey(request, supabase);
  if (!auth.authenticated) {
    const errorBody = {
      status: 'error',
      code: auth.code || 'UNAUTHORIZED',
      message: auth.error,
      upgrade_info: auth.isQuotaExceeded ? {
        current_tier: auth.keyRecord?.tier,
        monthly_quota: auth.keyRecord?.monthly_quota,
        growth_tier_price: '₹299/month (10,000 requests)',
        pro_tier_price: '₹499/month (25,000 requests)',
        whatsapp_support: '+91 9919101369',
      } : undefined,
    };
    return Response.json(errorBody, { status: auth.status, headers: defaultCorsHeaders });
  }

  // 2. Route: /api/v1/catalog (and aliases catalog-feed, reseller-pricing)
  if (endpoint === 'catalog' || endpoint === 'catalog-feed' || endpoint === 'reseller-pricing') {
    const cors = getCorsHeaders(request, auth.keyRecord?.client_website);
    const isSandbox = isSandboxKey(auth.keyRecord);
    const envHeaders = getEnvironmentHeaders(auth.keyRecord);

    // Common file download & live sync headers (guarantees Stock Sync auto-detects JSON without CSV fallback)
    const feedHeaders = {
      ...securePrivateHeaders,
      ...cors,
      ...envHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'inline; filename="catalog.json"',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    };

    // Feed format detection: explicit query param or automated Stock Sync / Matrixify crawler detection
    const userAgent = request.headers.get('user-agent') || '';
    const isStockSyncAgent = /stock[-_]?sync|syncx/i.test(userAgent);
    const isMatrixifyAgent = /matrixify|excelify/i.test(userAgent);
    const requestedFormat = (searchParams.get('format') || '').trim().toLowerCase();
    const format = requestedFormat || (isStockSyncAgent ? 'stocksync' : (isMatrixifyAgent || isCsvExtension ? 'matrixify' : ''));
    const isWooCsv = format === 'woocommerce' || format === 'woo';
    const isCsvRequested = isCsvExtension || format === 'matrixify' || format === 'csv' || format === 'matrixify_csv' || isWooCsv;
    const isRaw = searchParams.get('raw') === 'true' || searchParams.get('array') === 'true';
    const isSyncFeed = format === 'stocksync' || format === 'syncx' || format === 'shopify' || isCsvRequested;

    const rawMarkupPct = searchParams.get('markup_pct');
    const parsedMarkupPct = (rawMarkupPct !== null && rawMarkupPct !== '') ? Number(rawMarkupPct) : 0;
    const markupPct = Number.isFinite(parsedMarkupPct) ? Math.min(500, Math.max(0, parsedMarkupPct)) : 0;

    const rawMarkupFlat = searchParams.get('markup_flat');
    const parsedMarkupFlat = (rawMarkupFlat !== null && rawMarkupFlat !== '') ? Number(rawMarkupFlat) : 0;
    const markupFlat = Number.isFinite(parsedMarkupFlat) ? Math.min(100000, Math.max(0, parsedMarkupFlat)) : 0;

    const rawRoundTo = (searchParams.get('round_to') || 'none').trim().toLowerCase();
    const roundTo = ['none', '10', '50', '99'].includes(rawRoundTo) ? rawRoundTo : 'none';

    const csvHeaders = {
      ...securePrivateHeaders,
      ...cors,
      ...envHeaders,
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': isWooCsv
        ? 'attachment; filename="weave365-woocommerce-catalog.csv"'
        : 'attachment; filename="weave365-catalog.csv"',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    };

    const isCuratedScope = auth.keyRecord?.catalog_mode === 'curated' || (Array.isArray(auth.keyRecord?.selected_skus) && auth.keyRecord.selected_skus.length > 0);
    const baseScope = isCuratedScope
      ? `curated:${auth.keyRecord.id || auth.keyRecord.key_hash}`
      : 'all';
    const authScope = isSandbox ? `sandbox:${baseScope}` : baseScope;
    const category = searchParams.get('category');
    const skusParam = searchParams.get('skus') || searchParams.get('ids');
    const pageParam = searchParams.get('page');
    const limitParam = searchParams.get('limit');
    const offsetParam = searchParams.get('offset');
    const envelope = searchParams.get('envelope') === 'true';

    // 5-minute in-memory edge cache check for formatted sync feed response
    const syncResponseKey = isSyncFeed
      ? `${format}:${envelope}:${isRaw}:${authScope}:${category || ''}:${skusParam || ''}:${pageParam || ''}:${limitParam || ''}:${offsetParam || ''}:${markupPct}:${markupFlat}:${roundTo}`
      : null;

    if (syncResponseKey) {
      const cachedResponse = syncFeedResponseCache.get(syncResponseKey);
      if (cachedResponse && (Date.now() - cachedResponse.timestamp < SYNC_FEED_CACHE_TTL_MS)) {
        if (isCsvRequested) {
          return new Response(cachedResponse.data, {
            status: 200,
            headers: csvHeaders,
          });
        }
        return Response.json(cachedResponse.data, {
          status: 200,
          headers: feedHeaders,
        });
      }
    }

    const products = await getCachedCatalogProducts(supabase);

    // Mandatory Curated Product Selection Filter:
    // Restrict products to the authenticated account's authorized catalog first and exclude archived items
    const authorizedProducts = getAuthorizedProducts(products, auth.keyRecord);

    let resultProducts = authorizedProducts.filter((p) => !p.isArchived);

    // Optional Category Filtering (within authorized catalog)
    if (category) {
      resultProducts = resultProducts.filter(p => (p.category || '').toLowerCase() === category.toLowerCase());
    }

    // Optional SKU filtering: ?skus= can only narrow authorized products, never expand access
    if (skusParam) {
      const requestedSkus = new Set(skusParam.split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
      resultProducts = resultProducts.filter((p) => {
        const pId = String(p.id || '').trim().toLowerCase();
        const pGroup = String(p.groupKey || '').trim().toLowerCase();
        if (requestedSkus.has(pId) || requestedSkus.has(pGroup)) return true;
        if (Array.isArray(p.variants) && p.variants.some(v => requestedSkus.has(String(v.code || '').trim().toLowerCase()))) return true;
        return false;
      });
    }

    // Pagination & Cursor Limits (Default limit 50, higher default for sync feeds so catalog isn't truncated)
    const totalProducts = resultProducts.length;

    const maxAllowedLimit = isSyncFeed ? 10000 : 2500;
    const defaultLimit = isSyncFeed ? (totalProducts || 1) : 50;

    let limit;
    if (limitParam === 'all' || limitParam === 'max') {
      limit = Math.min(totalProducts || 1, maxAllowedLimit);
    } else {
      const parsedLimit = parseInt(limitParam || String(defaultLimit), 10);
      limit = Math.min(maxAllowedLimit, Math.max(1, Number.isFinite(parsedLimit) ? parsedLimit : defaultLimit));
    }

    const parsedPage = parseInt(pageParam || '1', 10);
    const page = Math.max(1, Number.isFinite(parsedPage) ? parsedPage : 1);
    const parsedOffset = offsetParam !== null ? parseInt(offsetParam, 10) : NaN;
    const offset = offsetParam !== null
      ? Math.max(0, Number.isFinite(parsedOffset) ? parsedOffset : 0)
      : (page - 1) * limit;

    const totalPages = Math.ceil(totalProducts / limit);
    const hasMore = offset + limit < totalProducts;

    const paginationMeta = {
      total: totalProducts,
      page,
      limit,
      total_pages: totalPages,
      has_more: hasMore,
      next_page: hasMore ? page + 1 : null,
      prev_page: page > 1 ? page - 1 : null,
      next_offset: hasMore ? offset + limit : null,
      prev_offset: offset > 0 ? Math.max(0, offset - limit) : null,
    };

    // Slice products BEFORE running CPU-heavy variant/color mappings
    const paginatedProducts = resultProducts.slice(offset, offset + limit);

    // Format for WooCommerce Product CSV Importer or Matrixify / Shopify Native CSV Import
    if (isCsvRequested) {
      const feedFormatKey = isWooCsv
        ? `woocommerce_csv:${authScope}:${category || ''}:${skusParam || ''}:${offset}:${limit}:${markupPct}:${markupFlat}:${roundTo}`
        : `matrixify_csv:${authScope}:${category || ''}:${skusParam || ''}:${offset}:${limit}:${markupPct}:${markupFlat}:${roundTo}`;
      const csvString = isWooCsv
        ? formatForWooCommerceCsv(paginatedProducts, feedFormatKey, { markupPct, markupFlat, roundTo })
        : formatForMatrixifyCsv(paginatedProducts, feedFormatKey);
      if (syncResponseKey) {
        setBoundedCache(syncFeedResponseCache, syncResponseKey, {
          data: csvString,
          timestamp: Date.now(),
        });
      }
      return new Response(csvString, {
        status: 200,
        headers: csvHeaders,
      });
    }

    // Format for Stock Sync / syncX:
    // Emits a direct JSON array of variant rows for out-of-the-box auto-mapping
    if (format === 'stocksync' || format === 'syncx') {
      const feedFormatKey = `stocksync:${authScope}:${category || ''}:${skusParam || ''}:${offset}:${limit}`;
      const syncxFeed = formatForStockSync(paginatedProducts, feedFormatKey);
      let responsePayload;
      if (envelope) {
        responsePayload = {
          status: 'success',
          pagination: paginationMeta,
          total_products: totalProducts,
          total_items: syncxFeed.length,
          products: syncxFeed,
        };
      } else {
        responsePayload = syncxFeed;
      }
      if (syncResponseKey) {
        setBoundedCache(syncFeedResponseCache, syncResponseKey, {
          data: responsePayload,
          timestamp: Date.now(),
        });
      }
      return Response.json(responsePayload, {
        status: 200,
        headers: feedHeaders,
      });
    }

    // Format for Shopify REST API (Nested Shopify REST structure + root fallbacks)
    if (format === 'shopify') {
      const feedFormatKey = `shopify:${authScope}:${category || ''}:${skusParam || ''}:${offset}:${limit}`;
      const shopifyFeed = formatForShopify(paginatedProducts, feedFormatKey);
      let responsePayload;
      if (isRaw) {
        responsePayload = shopifyFeed;
      } else {
        responsePayload = {
          status: 'success',
          pagination: paginationMeta,
          total_products: totalProducts,
          page_products: shopifyFeed.length,
          products: shopifyFeed,
        };
      }
      if (syncResponseKey) {
        setBoundedCache(syncFeedResponseCache, syncResponseKey, {
          data: responsePayload,
          timestamp: Date.now(),
        });
      }
      return Response.json(responsePayload, {
        status: 200,
        headers: feedHeaders,
      });
    }

    // Raw array export for standard feed if requested (strictly strip B2B bulk/cost prices)
    if (isRaw) {
      return Response.json(paginatedProducts.map(sanitizeRawProduct), {
        status: 200,
        headers: isJsonExtension ? feedHeaders : { ...securePrivateHeaders, ...cors, ...envHeaders },
      });
    }

    // Standard B2B Reseller Catalog Feed (Strictly Reseller Price Only)
    return Response.json({
      status: 'success',
      environment: isSandbox ? 'sandbox' : 'production',
      is_sandbox: isSandbox,
      tier: auth.keyRecord.tier,
      client_name: auth.keyRecord.client_name,
      pagination: paginationMeta,
      total_products: totalProducts,
      page_products: paginatedProducts.length,
      last_synced_at: new Date().toISOString(),
      products: paginatedProducts.map(formatStandardProduct),
    }, {
      status: 200,
      headers: isJsonExtension ? feedHeaders : { ...securePrivateHeaders, ...cors, ...envHeaders },
    });
  }

  // 3. Route: /api/v1/stock-status (and alias stock)
  if (endpoint === 'stock-status' || endpoint === 'stock') {
    return handleStockStatusRequest(request, supabase, auth, searchParams);
  }

  // 4. Route: /api/v1/products (Single or Batch product query - Reseller Price Only)
  if (endpoint === 'products' || endpoint === 'product') {
    const cors = getCorsHeaders(request, auth.keyRecord?.client_website);
    const isSandbox = isSandboxKey(auth.keyRecord);
    const envHeaders = getEnvironmentHeaders(auth.keyRecord);
    const skuParam = searchParams.get('sku') || searchParams.get('id') || searchParams.get('skus') || searchParams.get('ids') || pathSegments[2];
    if (!skuParam) {
      return Response.json({
        status: 'error',
        code: 'MISSING_SKU',
        message: 'Please provide product SKU(s) via /api/v1/products/:sku or ?sku=..., ?skus=SKU1,SKU2',
      }, { status: 400, headers: { ...cors, ...envHeaders } });
    }

    const rawSkus = skuParam.split(',').map(s => s.trim()).filter(Boolean);
    const products = await fetchProductsByIdentifiers(supabase, rawSkus, { includeArchived: true, includeCost: false, includeWholesale: false });

    // Restrict product search to authorized catalog FIRST
    const authorizedProducts = getAuthorizedProducts(products, auth.keyRecord);
    const skuList = rawSkus.map(s => s.toLowerCase());

    // If multiple SKUs requested (Batch Mode)
    if (skuList.length > 1) {
      const skuSet = new Set(skuList);
      const matchedList = authorizedProducts.filter((p) => {
        const pId = String(p.id || '').trim().toLowerCase();
        const pGroup = String(p.groupKey || '').trim().toLowerCase();
        if (skuSet.has(pId) || skuSet.has(pGroup)) return true;
        if (Array.isArray(p.variants) && p.variants.some(v => skuSet.has(String(v.code || '').trim().toLowerCase()))) return true;
        return false;
      });

      return Response.json({
        status: 'success',
        environment: isSandbox ? 'sandbox' : 'production',
        is_sandbox: isSandbox,
        total_products: matchedList.length,
        products: matchedList.map(formatStandardProduct),
      }, {
        status: 200,
        headers: { ...securePrivateHeaders, ...cors, ...envHeaders },
      });
    }

    // Single SKU Mode: strictly check inside authorizedProducts
    const singleSku = skuList[0];
    const matched = authorizedProducts.find((p) => {
      const pId = String(p.id || '').trim().toLowerCase();
      const pGroup = String(p.groupKey || '').trim().toLowerCase();
      if (pId === singleSku || pGroup === singleSku) return true;
      if (Array.isArray(p.variants) && p.variants.some(v => String(v.code || '').trim().toLowerCase() === singleSku)) return true;
      return false;
    });

    if (!matched) {
      return Response.json({
        status: 'error',
        code: 'PRODUCT_NOT_FOUND',
        message: isSandbox
          ? 'Product not found in Sandbox sample catalog (Sandbox exposes 1 sample product per category).'
          : 'Product not found.',
      }, { status: 404, headers: { ...cors, ...envHeaders } });
    }

    return Response.json({
      status: 'success',
      environment: isSandbox ? 'sandbox' : 'production',
      is_sandbox: isSandbox,
      product: formatStandardProduct(matched),
    }, {
      status: 200,
      headers: { ...securePrivateHeaders, ...cors, ...envHeaders },
    });
  }

  // 5. Route: /api/v1/me (Developer metrics & credentials - strictly sanitized, no secrets/internal IDs)
  if (endpoint === 'me') {
    const cors = getCorsHeaders(request, auth.keyRecord?.client_website);
    const isSandbox = isSandboxKey(auth.keyRecord);
    const envHeaders = getEnvironmentHeaders(auth.keyRecord);

    // Sanitize client_website: if it contains localhost, resolve base via configured siteUrl
    const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com';
    let clientWebsite = auth.keyRecord.client_website || '';
    if (clientWebsite.includes('localhost') || clientWebsite.includes('127.0.0.1')) {
      try {
        const parsed = new URL(clientWebsite);
        const baseParsed = new URL(configuredSiteUrl);
        clientWebsite = `${baseParsed.origin}${parsed.pathname}${parsed.search}`;
      } catch {
        clientWebsite = configuredSiteUrl;
      }
    }

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30);
    const year30 = thirtyDaysAgo.getUTCFullYear();
    const month30 = String(thirtyDaysAgo.getUTCMonth() + 1).padStart(2, '0');
    const day30 = String(thirtyDaysAgo.getUTCDate()).padStart(2, '0');
    const dateStr = `${year30}-${month30}-${day30}`;

    // Expose only non-sensitive aggregation fields (no internal api_key_id or user_id)
    let historyQuery = supabase
      .from('api_usage_daily')
      .select('usage_date, total_requests, successful_requests, rate_limited_requests')
      .gte('usage_date', dateStr)
      .order('usage_date', { ascending: true });

    if (auth.keyRecord.user_id) {
      historyQuery = historyQuery.or(`api_key_id.eq.${auth.keyRecord.id},user_id.eq.${auth.keyRecord.user_id}`);
    } else {
      historyQuery = historyQuery.eq('api_key_id', auth.keyRecord.id);
    }

    const { data: usageHistory } = await historyQuery;

    return Response.json({
      status: 'success',
      environment: isSandbox ? 'sandbox' : 'production',
      is_sandbox: isSandbox,
      client_name: auth.keyRecord.client_name,
      client_website: clientWebsite,
      tier: auth.keyRecord.tier,
      monthly_quota: auth.keyRecord.monthly_quota,
      month_total_used: auth.monthTotal,
      remaining_quota: Math.max(0, auth.keyRecord.monthly_quota - auth.monthTotal),
      rate_limit_rps: auth.keyRecord.rate_limit_rps,
      is_active: auth.keyRecord.is_active,
      orders_enabled: Boolean(auth.keyRecord.orders_enabled),
      sandbox_rules: isSandbox ? {
        catalog_scope: '1_product_per_category',
        orders_mode: 'simulated_dry_run',
        expires_at: null,
      } : undefined,
      usage_history: usageHistory || [],
    }, {
      status: 200,
      headers: { ...securePrivateHeaders, ...cors, ...envHeaders },
    });
  }

  // 6. Route: /api/v1/orders (Fetch Reseller Orders & Live Fulfillment/Tracking Status)
  if (endpoint === 'orders' || endpoint === 'order') {
    const cors = getCorsHeaders(request, auth.keyRecord?.client_website);
    const isSandbox = isSandboxKey(auth.keyRecord);
    const envHeaders = getEnvironmentHeaders(auth.keyRecord);

    // Backend enforcement of Admin-Controlled Order API Access Toggle
    if (!auth.keyRecord.orders_enabled) {
      return Response.json({
        status: 'error',
        code: 'FORBIDDEN',
        message: 'Order API access is not enabled for this API key.',
      }, { status: 403, headers: { ...cors, ...envHeaders } });
    }

    const singleOrderId = searchParams.get('id') || searchParams.get('order_id') || pathSegments[2];
    const resellerOrderId = searchParams.get('reseller_order_id');
    const statusFilter = searchParams.get('status');

    if (isSandbox) {
      const sampleOrder = {
        id: singleOrderId || 'sandbox_ord_sample_01',
        order_number: 'SANDBOX-ORD-1001',
        reseller_order_id: resellerOrderId || 'TEST-1001',
        status: statusFilter || 'sandbox_simulated',
        payment_status: 'sandbox_simulated',
        sandbox: true,
        environment: 'sandbox',
        created_at: new Date().toISOString(),
        is_international: false,
        destination_country: 'India',
        destination_country_code: 'IN',
        shipping_partner: 'Sandbox Courier',
        shipping_zone: null,
        billed_weight_kg: 1,
        pricing: {
          wholesale_subtotal_inr: 1500,
          shipping_fee_inr: 0,
          total_payable_inr: 1500,
          billing_currency: 'INR',
          customer_billed_price: 2299,
          customer_currency: 'INR',
        },
        tracking: {
          carrier: 'Delhivery (Sandbox)',
          tracking_number: 'SANDBOX-AWB-0001',
          tracking_message: 'Simulated sandbox order ready for testing.',
          tracking_url: null,
          is_dispatched: false,
        },
        customer: {
          name: 'Sandbox Test Customer',
          phone: '+919999999999',
          email: 'sandbox-customer@example.com',
          address: '123 Test Street',
          full_address: '123 Test Street, Varanasi, Uttar Pradesh - PIN: 221001, India',
          city: 'Varanasi',
          state: 'Uttar Pradesh',
          pincode: '221001',
          country: 'India',
          country_code: 'IN',
        },
        sender: {
          name: auth.keyRecord.client_name || 'Sandbox Partner Store',
          phone: null,
        },
        items: [],
        notes: 'Simulated Sandbox Order (Dry-Run)',
      };

      if (singleOrderId) {
        return Response.json({
          status: 'success',
          sandbox: true,
          environment: 'sandbox',
          order: sampleOrder,
        }, { status: 200, headers: { ...securePrivateHeaders, ...cors, ...envHeaders } });
      }

      return Response.json({
        status: 'success',
        sandbox: true,
        environment: 'sandbox',
        total_orders: 1,
        orders: [sampleOrder],
      }, { status: 200, headers: { ...securePrivateHeaders, ...cors, ...envHeaders } });
    }
    const parsedOrderLimit = parseInt(searchParams.get('limit') || '50', 10);
    const limit = Math.min(100, Math.max(1, Number.isFinite(parsedOrderLimit) ? parsedOrderLimit : 50));
    const parsedOrderOffset = parseInt(searchParams.get('offset') || '0', 10);
    const offset = Math.max(0, Number.isFinite(parsedOrderOffset) ? parsedOrderOffset : 0);

    // STRICT ACCOUNT ISOLATION: Scoped strictly to authenticated api_key_id or user_id
    let apiOrdersQuery = supabase
      .from('api_orders')
      .select('*');

    let ordersQuery = supabase
      .from('orders')
      .select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)');

    let inquiriesQuery = supabase
      .from('inquiries')
      .select('*')
      .eq('inquiry_type', 'reseller_api_order');

    if (auth.keyRecord.user_id) {
      apiOrdersQuery = apiOrdersQuery.or(`api_key_id.eq.${auth.keyRecord.id},user_id.eq.${auth.keyRecord.user_id}`);
      ordersQuery = ordersQuery.eq('user_id', auth.keyRecord.user_id);
      inquiriesQuery = inquiriesQuery.eq('user_id', auth.keyRecord.user_id);
    } else {
      apiOrdersQuery = apiOrdersQuery.eq('api_key_id', auth.keyRecord.id);
      ordersQuery = null;
      inquiriesQuery = null;
    }

    if (singleOrderId) {
      apiOrdersQuery = apiOrdersQuery.eq('id', singleOrderId);
      if (ordersQuery) ordersQuery = ordersQuery.eq('id', singleOrderId);
      if (inquiriesQuery) inquiriesQuery = inquiriesQuery.eq('id', singleOrderId);
    }

    if (statusFilter && statusFilter !== 'all') {
      apiOrdersQuery = apiOrdersQuery.eq('status', statusFilter.toLowerCase());
      if (ordersQuery) ordersQuery = ordersQuery.eq('status', statusFilter.toLowerCase());
      if (inquiriesQuery) inquiriesQuery = inquiriesQuery.eq('status', statusFilter.toLowerCase());
    }

    const fetchWindow = Math.min(500, offset + limit);
    const [{ data: apiOrdersData }, ordersRes, inqRes] = await Promise.all([
      apiOrdersQuery.order('created_at', { ascending: false }).limit(fetchWindow),
      ordersQuery ? ordersQuery.order('created_at', { ascending: false }).limit(fetchWindow) : Promise.resolve({ data: [] }),
      inquiriesQuery ? inquiriesQuery.order('created_at', { ascending: false }).limit(fetchWindow) : Promise.resolve({ data: [] }),
    ]);
    const ordersData = ordersRes?.data || [];
    const inqData = inqRes?.data || [];

    // Normalize api_orders fields to match unified order representation
    const normalizedApiOrders = (apiOrdersData || []).map(a => ({
      ...a,
      _sourceTable: 'api_orders',
      buyer_name: a.recipient_name,
      phone: a.recipient_phone,
      email: a.recipient_email,
      pincode: a.recipient_pincode,
      is_dropship: true,
      dropship_sender_name: a.sender_name,
      dropship_sender_phone: a.sender_phone,
      dropship_recipient_name: a.recipient_name,
      dropship_recipient_phone: a.recipient_phone,
      dropship_recipient_address: a.recipient_address,
      dropship_recipient_city: a.recipient_city,
      dropship_recipient_state: a.recipient_state,
      dropship_recipient_pincode: a.recipient_pincode,
      dropship_packing_preference: a.packing_preference,
      recipient_country: a.recipient_country || null,
      recipient_country_code: a.recipient_country_code || null,
      is_international: Boolean(a.is_international),
      order_currency: a.order_currency || 'INR',
      customer_shipping_amount: Number(a.customer_shipping_amount || 0),
      customer_shipping_method: a.customer_shipping_method || null,
      wholesale_subtotal_inr: Number(a.wholesale_subtotal_inr || 0),
      shipping_fee_inr: Number(a.shipping_fee_inr || 0),
      total_wholesale_inr: Number(a.total_wholesale_inr || 0),
      billed_weight_kg: Number(a.billed_weight_kg || 0),
      message: a.shipping_notes || a.message,
    }));

    const normalizedOrders = (ordersData || []).map(o => {
      const deliveryAddr = Array.isArray(o.order_delivery_addresses) ? o.order_delivery_addresses[0] : o.order_delivery_addresses;
      const dropshipSender = Array.isArray(o.order_dropship_senders) ? o.order_dropship_senders[0] : o.order_dropship_senders;
      const fulfillments = Array.isArray(o.order_fulfillments) ? o.order_fulfillments : [];
      const latestFulfillment = fulfillments.toSorted((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0];
      const itemsList = (Array.isArray(o.order_items) && o.order_items.length > 0)
        ? o.order_items.map(it => ({
          sku: it.variant_code || it.product_id,
          product_id: it.product_id,
          title: it.product_title || it.title,
          color: it.color || 'Standard',
          quantity: it.quantity || 1,
          price: it.unit_price ?? it.price ?? 0,
          image: it.thumbnail_url || it.image,
        }))
        : (o.items || []);

      return {
        ...o,
        _sourceTable: 'orders',
        buyer_name: deliveryAddr?.recipient_name || o.buyer_name,
        phone: deliveryAddr?.phone || o.phone,
        email: deliveryAddr?.email || o.email,
        pincode: deliveryAddr?.pincode || o.pincode,
        dropship_recipient_name: deliveryAddr?.recipient_name || o.dropship_recipient_name,
        dropship_recipient_phone: deliveryAddr?.phone || o.dropship_recipient_phone,
        dropship_recipient_address: deliveryAddr?.address_line1 || o.dropship_recipient_address,
        dropship_recipient_city: deliveryAddr?.city || o.dropship_recipient_city,
        dropship_recipient_state: deliveryAddr?.state || o.dropship_recipient_state,
        dropship_recipient_pincode: deliveryAddr?.pincode || o.dropship_recipient_pincode,
        dropship_sender_name: dropshipSender?.sender_name || o.dropship_sender_name,
        dropship_sender_phone: dropshipSender?.sender_phone || o.dropship_sender_phone,
        tracking_carrier: latestFulfillment?.tracking_carrier || o.tracking_carrier,
        tracking_number: latestFulfillment?.tracking_number || o.tracking_number,
        tracking_message: latestFulfillment?.tracking_message || o.tracking_message,
        items: itemsList,
      };
    });

    const combinedRaw = [...normalizedApiOrders, ...normalizedOrders, ...(inqData || [])];
    // Deduplicate by ID
    const seen = new Set();
    const rawOrders = [];
    for (const item of combinedRaw) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        rawOrders.push(item);
      }
    }
    rawOrders.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

    const formatStatusLabel = (status) => {
      switch ((status || '').toLowerCase()) {
        case 'awaiting_shipping_quote': return 'Awaiting Shipping Quote';
        case 'payment_pending': return 'Payment Pending';
        case 'payment_received': return 'Payment Received';
        case 'new': return 'Payment Pending';
        case 'order_confirmed':
        case 'confirmed': return 'Order Confirmed';
        case 'in_process': return 'In Process';
        case 'verified': return 'In Process';
        case 'processing': return 'In Process';
        case 'shipped': return 'Shipped';
        case 'dispatched': return 'Shipped';
        case 'delivered': return 'Delivered';
        case 'cancelled': return 'Cancelled';
        default: return status || 'Payment Pending';
      }
    };

    let list = rawOrders.map((o) => {
      let extractedResellerOrderId = o.reseller_order_id || null;
      if (!extractedResellerOrderId && o.message) {
        const match = o.message.match(/\[(?:API Dropship Order|Wholesale API Order) #([^\]]+)\]/);
        if (match && match[1] !== 'N/A') extractedResellerOrderId = match[1];
      }

      const orderStatus = o.status || 'payment_pending';
      const orderStatusLower = orderStatus.toLowerCase();
      const isAwaitingQuote = orderStatusLower === 'awaiting_shipping_quote';
      const isPaid = ['payment_received', 'order_confirmed', 'in_process', 'shipped', 'verified', 'processing', 'dispatched', 'delivered'].includes(orderStatusLower);
      const requestOrigin = request?.headers?.get('origin');
      const requestHost = request?.headers?.get('host');
      let siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com';
      if (requestOrigin && (requestOrigin.includes('localhost') || requestOrigin.includes('127.0.0.1'))) {
        siteUrl = requestOrigin;
      } else if (requestHost && (requestHost.includes('localhost') || requestHost.includes('127.0.0.1'))) {
        siteUrl = `http://${requestHost}`;
      }

      const notesText = o.shipping_notes || o.message || '';
      const destCountryCode = o.recipient_country_code
        ? String(o.recipient_country_code).trim().toUpperCase()
        : (o.is_international ? null : 'IN');
      const isInternational = Boolean(o.is_international) || (Boolean(destCountryCode) && destCountryCode !== 'IN');
      const destCountry = o.recipient_country
        ? String(o.recipient_country).trim()
        : (isInternational ? (destCountryCode || 'International Destination') : 'India');

      const addrStreet = o.dropship_recipient_address || null;
      const addrCity = o.dropship_recipient_city || null;
      const addrState = o.dropship_recipient_state || null;
      const addrPin = o.dropship_recipient_pincode || o.pincode || '';
      const addrBody = [addrStreet, addrCity, addrState].filter(Boolean).join(', ');
      const pinSegment = addrPin ? (isInternational ? ` ${addrPin}` : ` - PIN: ${addrPin}`) : '';
      const fullAddress = `${addrBody}${pinSegment}${destCountry ? `, ${destCountry}` : ''}`.replace(/^,\s*/, '') || null;

      const itemsWholesaleSum = (Array.isArray(o.items) ? o.items : []).reduce((acc, it) => {
        const wp = Number(it.wholesale_price ?? it.price ?? it.unit_price ?? 0);
        const qty = Math.max(1, parseInt(it.quantity || 1, 10));
        return acc + (wp * qty);
      }, 0);
      const wholesaleSubtotalInr = Number(o.wholesale_subtotal_inr || 0) > 0
        ? Number(o.wholesale_subtotal_inr)
        : (itemsWholesaleSum > 0 ? itemsWholesaleSum : Number(o.total_amount || 0));

      let shippingFeeInr = Number(o.shipping_fee_inr || 0);
      if (shippingFeeInr <= 0 && notesText) {
        const intlMatch = notesText.match(/International Shipping[^:]*:\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
        if (intlMatch) {
          shippingFeeInr = Number(intlMatch[1].replace(/,/g, '')) || 0;
        }
      }
      const totalPayableInr = Number(o.total_wholesale_inr || 0) > 0
        ? Number(o.total_wholesale_inr)
        : (wholesaleSubtotalInr + shippingFeeInr);

      const customerCurrency = String(o.order_currency || 'INR').trim().toUpperCase() || 'INR';
      let customerBilledPrice = (Array.isArray(o.items) ? o.items : []).reduce((acc, it) => {
        const sp = Number(it.selling_price ?? it.custom_billed_price ?? it.dropship_billed_price ?? it.wholesale_price ?? it.price ?? 0);
        const qty = Math.max(1, parseInt(it.quantity || 1, 10));
        return acc + (sp * qty);
      }, 0);
      if (notesText) {
        const slipMatch = notesText.match(/Billed Retail Price on Parcel Slip:\s*(?:₹|[A-Z]{3}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)/i);
        if (slipMatch) {
          const parsedSlip = Number(slipMatch[1].replace(/,/g, ''));
          if (!isNaN(parsedSlip) && parsedSlip > 0) customerBilledPrice = parsedSlip;
        }
      }

      let billedWeightKg = Number(o.billed_weight_kg || 0);
      if (billedWeightKg <= 0 && notesText) {
        const weightMatch = notesText.match(/International Shipping\s*\([^,]+,\s*([0-9.]+)\s*kg\)/i);
        if (weightMatch) billedWeightKg = Number(weightMatch[1]) || 0;
      }
      if (billedWeightKg <= 0 && Array.isArray(o.items) && o.items.length > 0) {
        billedWeightKg = Math.max(1, Math.ceil(calculateWeaveItemsWeightGrams(o.items) / 1000));
      }

      return {
        id: o.id,
        order_number: o.order_number || null,
        reseller_order_id: extractedResellerOrderId,
        created_at: o.created_at,
        updated_at: o.updated_at,
        status: orderStatus,
        status_label: formatStatusLabel(orderStatus),
        payment_status: isPaid ? 'paid' : (isAwaitingQuote ? 'awaiting_quote' : 'pending'),
        payment_link: (!isPaid && !isAwaitingQuote) ? `${siteUrl}/order-tracking/${o.id}?pay=1` : null,
        is_international: isInternational,
        destination_country: destCountry,
        destination_country_code: destCountryCode,
        shipping_partner: o.shipping_partner || null,
        shipping_zone: o.shipping_zone || null,
        billed_weight_kg: billedWeightKg,
        pricing: {
          wholesale_subtotal_inr: wholesaleSubtotalInr,
          shipping_fee_inr: shippingFeeInr,
          total_payable_inr: totalPayableInr,
          billing_currency: 'INR',
          customer_billed_price: customerBilledPrice,
          customer_currency: customerCurrency,
        },
        tracking: {
          carrier: o.tracking_carrier || null,
          tracking_number: o.tracking_number || null,
          tracking_message: o.tracking_message || null,
          tracking_url: `${siteUrl}/order-tracking/${o.id}`,
          is_dispatched: ['shipped', 'dispatched', 'delivered'].includes(orderStatusLower),
        },
        customer: {
          name: o.dropship_recipient_name || o.buyer_name,
          phone: o.dropship_recipient_phone || o.phone,
          email: o.email || null,
          address: addrStreet,
          full_address: fullAddress,
          city: addrCity,
          state: addrState,
          pincode: addrPin || null,
          country: destCountry,
          country_code: destCountryCode,
        },
        sender: {
          name: o.dropship_sender_name || o.business_name || 'B2B Partner Store',
          phone: o.dropship_sender_phone || null,
        },
        items: o.items || [],
        notes: notesText,
      };
    });

    if (resellerOrderId) {
      list = list.filter(o => o.reseller_order_id === resellerOrderId);
    }
    if (!singleOrderId) {
      list = list.slice(offset, offset + limit);
    }

    if (singleOrderId) {
      if (list.length === 0) {
        return Response.json({ status: 'error', error: `Order with ID '${singleOrderId}' not found.` }, { status: 404, headers: cors });
      }
      return Response.json({
        status: 'success',
        order: list[0],
      }, { status: 200, headers: { ...securePrivateHeaders, ...cors } });
    }

    return Response.json({
      status: 'success',
      total_orders: list.length,
      orders: list,
    }, { status: 200, headers: { ...securePrivateHeaders, ...cors } });
  }

  return Response.json({
    status: 'error',
    code: 'NOT_FOUND',
    message: `Endpoint /api/v1/${endpoint} not found. Available endpoints: /api/v1/catalog, /api/v1/stock-status, /api/v1/products, /api/v1/orders, /api/v1/me`,
  }, { status: 404, headers: defaultCorsHeaders });
}

/**
 * Cryptographic helper functions for on-demand key encryption / decryption (Edge-safe Web Crypto)
 */
function bufToHex(buf) {
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function hexToBuf(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

function getVaultSecret() {
  return process.env.API_KEY_VAULT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'weave365-vault-edge-secret';
}

async function encryptSecret(plaintext, secretKey) {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.digest('SHA-256', encoder.encode(secretKey));
  const aesKey = await crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertextBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoder.encode(plaintext));
  return bufToHex(iv) + ':' + bufToHex(ciphertextBuf);
}

async function decryptSecret(payload, secretKey) {
  const [ivHex, cipherHex] = (payload || '').split(':');
  if (!ivHex || !cipherHex) throw new Error('Invalid encrypted payload');
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const keyMaterial = await crypto.subtle.digest('SHA-256', encoder.encode(secretKey));
  const aesKey = await crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, ['decrypt']);
  const iv = hexToBuf(ivHex);
  const cipherBuf = hexToBuf(cipherHex);
  const decryptedBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, cipherBuf);
  return decoder.decode(decryptedBuf);
}

const ALLOWED_INTEGRATION_PLATFORMS = INTEGRATION_PLATFORMS;
const ALLOWED_API_USE_CASES = API_USE_CASES;

function sanitizeServerKeyRecord(record) {
  if (!record || typeof record !== 'object') return record;
  const { key_hash, encrypted_key, ...safe } = record;
  if (safe.key_prefix && safe.key_prefix.length > 20) {
    safe.key_prefix = `${safe.key_prefix.slice(0, 14)}...${safe.key_prefix.slice(-4)}`;
  }
  if (safe.profiles?.qualification?.encrypted_api_keys) {
    const safeQual = { ...safe.profiles.qualification };
    delete safeQual.encrypted_api_keys;
    safe.profiles = { ...safe.profiles, qualification: safeQual };
  }
  return safe;
}

function generateRawApiKeyServer(isSandbox = false) {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return `${isSandbox ? 'w365_test_' : 'w365_live_'}${bufToHex(bytes)}`;
}

function normalizeAndValidateWebsiteUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) return null;
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

async function authenticateSessionUser(request, supabase, cors) {
  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!token) {
    return {
      errorResponse: Response.json({
        success: false,
        code: 'UNAUTHORIZED',
        error: 'Authentication token required.',
      }, { status: 401, headers: cors }),
    };
  }

  const { data: { user: authUser }, error: userError } = await supabase.auth.getUser(token);
  if (userError || !authUser) {
    return {
      errorResponse: Response.json({
        success: false,
        code: 'UNAUTHORIZED',
        error: 'Invalid or expired session. Please sign in again.',
      }, { status: 401, headers: cors }),
    };
  }

  return { authUser };
}

async function isAdminUser(authUser, supabase) {
  const adminEmails = String(process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);
  const userEmail = (authUser?.email || '').trim().toLowerCase();
  if (adminEmails.includes(userEmail)) return true;

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', authUser.id)
    .maybeSingle();
  return profile?.role === 'admin';
}

async function vaultEncryptedApiKey(supabase, userId, keyId, rawKey) {
  const vaultSecret = getVaultSecret();
  const ciphertext = await encryptSecret(rawKey, vaultSecret);

  const { data: prof } = await supabase.from('profiles').select('qualification').eq('id', userId).maybeSingle();
  const currentQual = (prof?.qualification && typeof prof.qualification === 'object') ? prof.qualification : {};
  const existingVault = (currentQual.encrypted_api_keys && typeof currentQual.encrypted_api_keys === 'object')
    ? currentQual.encrypted_api_keys
    : {};

  await supabase.from('profiles').update({
    qualification: {
      ...currentQual,
      encrypted_api_keys: { ...existingVault, [keyId]: ciphertext },
    },
  }).eq('id', userId);

  try {
    await supabase.from('api_keys').update({ encrypted_key: ciphertext }).eq('id', keyId);
  } catch (_) { }

  try {
    await supabase.from('admin_notes').insert([{
      buyer_id: userId,
      note: JSON.stringify({ type: 'encrypted_api_key', keyId, ciphertext, createdAt: new Date().toISOString() }),
    }]);
  } catch (_) { }

  return ciphertext;
}

/**
 * Check whether an API key has an active, paid, unexpired subscription.
 */
function hasActivePaidSubscription(keyRecord) {
  if (!keyRecord || !keyRecord.is_active) return false;
  if (keyRecord.approval_status === 'rejected') return false;
  if (keyRecord.subscription_status !== 'active') return false;
  if (keyRecord.subscription_expires_at) {
    const expiresAt = new Date(keyRecord.subscription_expires_at).getTime();
    if (!Number.isNaN(expiresAt) && expiresAt < Date.now()) return false;
  }
  return true;
}

/**
 * Handle on-demand secure reveal of full API key.
 * Strictly verifies authenticated user session, ownership, and paid active status for non-admins.
 */
async function handleRevealApiKey(request, supabase) {
  const cors = getCorsHeaders(request);
  const { authUser, errorResponse } = await authenticateSessionUser(request, supabase, cors);
  if (errorResponse) return errorResponse;

  let body = {};
  try {
    body = await request.json();
  } catch { }
  const { keyId } = body || {};

  if (!keyId) {
    return Response.json({
      success: false,
      code: 'BAD_REQUEST',
      error: 'Missing required keyId parameter.',
    }, { status: 400, headers: cors });
  }

  // 2. Fetch the target key record
  const { data: keyRecord, error: keyError } = await supabase
    .from('api_keys')
    .select('*')
    .eq('id', keyId)
    .maybeSingle();

  if (keyError || !keyRecord) {
    return Response.json({
      success: false,
      code: 'NOT_FOUND',
      error: 'API key record not found.',
    }, { status: 404, headers: cors });
  }

  // 3. Authorize: Caller must be the key owner or an authorized administrator
  const callerIsAdmin = await isAdminUser(authUser, supabase);
  const isOwner = authUser.id === keyRecord.user_id;

  if (!isOwner && !callerIsAdmin) {
    return Response.json({
      success: false,
      code: 'FORBIDDEN',
      error: 'You do not have permission to inspect this API key.',
    }, { status: 403, headers: cors });
  }

  // 3b. Anti-bypass guard: Non-admin owners CANNOT reveal their raw secret key until payment is active
  if (!callerIsAdmin && !hasActivePaidSubscription(keyRecord)) {
    return Response.json({
      success: false,
      code: 'PAYMENT_REQUIRED',
      error: 'Complete your plan payment to unlock and reveal your API key.',
    }, { status: 403, headers: cors });
  }

  // 4. Retrieve encrypted ciphertext from:
  //    (a) api_keys.encrypted_key column
  //    (b) profiles.qualification.encrypted_api_keys[keyId]
  //    (c) admin_notes audit vault backup
  let ciphertext = keyRecord.encrypted_key || null;

  if (!ciphertext) {
    const { data: prof } = await supabase
      .from('profiles')
      .select('qualification')
      .eq('id', keyRecord.user_id)
      .maybeSingle();
    ciphertext = prof?.qualification?.encrypted_api_keys?.[keyId] || null;
  }

  if (!ciphertext) {
    try {
      const { data: notes } = await supabase
        .from('admin_notes')
        .select('note')
        .eq('buyer_id', keyRecord.user_id)
        .order('created_at', { ascending: false });

      for (const n of notes || []) {
        try {
          const parsed = JSON.parse(n.note);
          if (parsed?.type === 'encrypted_api_key' && parsed.keyId === keyId && parsed.ciphertext) {
            ciphertext = parsed.ciphertext;
            break;
          }
        } catch { }
      }
    } catch { }
  }

  if (!ciphertext) {
    return Response.json({
      success: false,
      code: 'LEGACY_KEY_NEEDS_REGENERATION',
      error: 'This API key was created before secure on-demand retrieval was available. Please click "Regenerate Key" above to generate a new key.',
    }, { status: 404, headers: cors });
  }

  // 5. Decrypt using the server vault secret
  try {
    const vaultSecret = getVaultSecret();
    const rawKey = await decryptSecret(ciphertext, vaultSecret);

    return Response.json({
      success: true,
      rawKey,
    }, {
      status: 200,
      headers: {
        ...cors,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        'Pragma': 'no-cache',
      },
    });
  } catch (decErr) {
    console.error('[handleRevealApiKey] Decryption failed:', decErr);
    return Response.json({
      success: false,
      code: 'DECRYPTION_ERROR',
      error: 'Failed to decrypt API key credentials.',
    }, { status: 500, headers: cors });
  }
}

/**
 * Handle secure vaulting of raw API key immediately upon generation / regeneration.
 * Verifies rawKey matches the stored key_hash to prevent tampering.
 */
async function handleVaultApiKey(request, supabase) {
  const cors = getCorsHeaders(request);
  const { authUser, errorResponse } = await authenticateSessionUser(request, supabase, cors);
  if (errorResponse) return errorResponse;

  let body = {};
  try {
    body = await request.json();
  } catch { }
  const { keyId, rawKey, userId } = body || {};

  if (!keyId || !rawKey || !userId) {
    return Response.json({ success: false, code: 'BAD_REQUEST', error: 'Missing keyId, rawKey, or userId' }, { status: 400, headers: cors });
  }

  const callerIsAdmin = await isAdminUser(authUser, supabase);
  if (authUser.id !== userId && !callerIsAdmin) {
    return Response.json({ success: false, code: 'FORBIDDEN', error: 'Unauthorized to vault this key' }, { status: 403, headers: cors });
  }

  const { data: keyRecord } = await supabase
    .from('api_keys')
    .select('id, user_id, key_hash')
    .eq('id', keyId)
    .maybeSingle();

  if (!keyRecord || (keyRecord.user_id !== userId && !callerIsAdmin)) {
    return Response.json({ success: false, code: 'NOT_FOUND', error: 'API key record not found' }, { status: 404, headers: cors });
  }

  const suppliedHash = await hashApiKey(rawKey);
  if (keyRecord.key_hash && suppliedHash !== keyRecord.key_hash) {
    return Response.json({ success: false, code: 'FORBIDDEN', error: 'Supplied secret does not match stored key hash.' }, { status: 403, headers: cors });
  }

  try {
    await vaultEncryptedApiKey(supabase, userId, keyId, rawKey);
    return Response.json({ success: true }, { status: 200, headers: cors });
  } catch (err) {
    console.error('[handleVaultApiKey] Vaulting failed:', err);
    return Response.json({ success: false, code: 'VAULT_ERROR', error: err.message }, { status: 500, headers: cors });
  }
}

/**
 * Server-side onboarding endpoint: submits the API Access form, validates required fields,
 * generates + hashes + vaults an inactive key (pending_payment), and immediately unlocks plan selection.
 * Never returns the raw secret key prior to payment verification.
 */
export async function handleRequestDeveloperAccess(request, supabase) {
  const cors = getCorsHeaders(request);
  const { authUser, errorResponse } = await authenticateSessionUser(request, supabase, cors);
  if (errorResponse) return errorResponse;

  let body = {};
  try {
    body = await request.json();
  } catch { }

  const gstin = String(body?.gstin || '').trim().toUpperCase();
  const normalizedUrl = normalizeAndValidateWebsiteUrl(body?.websiteUrl || body?.clientWebsite);
  const platform = String(body?.platform || '').trim();
  const rawUseCases = Array.isArray(body?.apiUseCases) ? body.apiUseCases : [];
  const apiUseCases = [...new Set(rawUseCases.map(v => String(v || '').trim()).filter(v => ALLOWED_API_USE_CASES.includes(v)))];
  const goals = String(body?.goals || '').trim().slice(0, 1000);

  if (gstin && !/^[A-Z0-9]{15}$/.test(gstin)) {
    return Response.json({
      success: false,
      code: 'INVALID_GSTIN',
      error: 'Please enter a valid 15-character alphanumeric GSTIN.',
    }, { status: 400, headers: cors });
  }

  if (!normalizedUrl) {
    return Response.json({
      success: false,
      code: 'INVALID_WEBSITE_URL',
      error: 'Please enter a valid Store / Website URL (e.g. https://www.yourstore.com).',
    }, { status: 400, headers: cors });
  }

  if (!ALLOWED_INTEGRATION_PLATFORMS.includes(platform)) {
    return Response.json({
      success: false,
      code: 'INVALID_PLATFORM',
      error: 'Please select a valid integration platform.',
    }, { status: 400, headers: cors });
  }

  if (apiUseCases.length === 0) {
    return Response.json({
      success: false,
      code: 'INVALID_USE_CASES',
      error: 'Please select at least one API feature.',
    }, { status: 400, headers: cors });
  }

  // Fetch user profile for storefront metadata and qualification preservation
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, full_name, business_name, qualification')
    .eq('id', authUser.id)
    .maybeSingle();

  const clientName = String(profile?.business_name || profile?.full_name || authUser.user_metadata?.full_name || 'B2B Client Portal').trim();
  const domainOwnerName = String(profile?.full_name || authUser.user_metadata?.full_name || '').trim();
  const nowIso = new Date().toISOString();

  const requestDetails = {
    ...(gstin ? { gstin } : {}),
    websiteUrl: normalizedUrl,
    platform,
    apiUseCases,
    ...(goals ? { goals } : {}),
    submittedAt: nowIso,
  };

  // Prevent duplicate active keys or silent bypass of suspended/rejected keys
  const { data: existingKeyRows } = await supabase
    .from('api_keys')
    .select('*')
    .eq('user_id', authUser.id)
    .order('is_active', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1);
  const existingKey = Array.isArray(existingKeyRows) ? (existingKeyRows[0] || null) : null;

  if (existingKey?.approval_status === 'rejected') {
    return Response.json({
      success: false,
      code: 'KEY_REJECTED',
      error: 'Your API access request was declined by Weave365 administration. Please contact support.',
    }, { status: 403, headers: cors });
  }

  if (existingKey && (existingKey.is_active || existingKey.subscription_status === 'active')) {
    return Response.json({
      success: true,
      alreadyExists: true,
      keyRecord: sanitizeServerKeyRecord(existingKey),
    }, { status: 200, headers: cors });
  }

  const currentQual = (profile?.qualification && typeof profile.qualification === 'object') ? profile.qualification : {};
  await supabase.from('profiles').update({
    ...(clientName ? { business_name: clientName } : {}),
    ...(domainOwnerName ? { full_name: domainOwnerName } : {}),
    qualification: {
      ...currentQual,
      api_access_request: requestDetails,
    },
  }).eq('id', authUser.id);

  // If user already created an unpaid pending_payment key, update its details rather than creating orphans
  if (existingKey?.id) {
    const { data: updatedExisting, error: updateErr } = await supabase
      .from('api_keys')
      .update({
        client_name: clientName,
        client_website: normalizedUrl,
        domain_owner_name: domainOwnerName,
        gst_number: gstin,
        approval_status: 'approved',
        subscription_status: existingKey.subscription_status === 'expired' ? 'expired' : 'pending_payment',
        is_active: false,
        orders_enabled: false,
        updated_at: nowIso,
      })
      .eq('id', existingKey.id)
      .select('*, profiles:user_id(id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification)')
      .single();

    if (updateErr) {
      return Response.json({
        success: false,
        code: 'DATABASE_ERROR',
        error: updateErr.message || 'Failed to update API access record.',
      }, { status: 500, headers: cors });
    }

    return Response.json({
      success: true,
      keyRecord: sanitizeServerKeyRecord(updatedExisting),
    }, { status: 200, headers: cors });
  }

  // Generate secret & hash exclusively server-side; raw key is vaulted & locked until payment succeeds
  const rawKey = generateRawApiKeyServer(false);
  const keyHash = await hashApiKey(rawKey);
  const maskedPrefix = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;

  const { data: insertedKey, error: insertErr } = await supabase
    .from('api_keys')
    .insert([{
      user_id: authUser.id,
      key_prefix: maskedPrefix,
      key_hash: keyHash,
      client_name: clientName,
      client_website: normalizedUrl,
      domain_owner_name: domainOwnerName,
      gst_number: gstin,
      tier: 'growth',
      monthly_quota: 10000,
      rate_limit_rps: 3,
      is_active: false,
      orders_enabled: false,
      allowed_endpoints: ['catalog', 'stock', 'product'],
      approval_status: 'approved',
      subscription_status: 'pending_payment',
    }])
    .select('*, profiles:user_id(id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification)')
    .single();

  if (insertErr || !insertedKey) {
    return Response.json({
      success: false,
      code: 'DATABASE_ERROR',
      error: insertErr?.message || 'Failed to register API access request.',
    }, { status: 500, headers: cors });
  }

  await vaultEncryptedApiKey(supabase, authUser.id, insertedKey.id, rawKey);

  return Response.json({
    success: true,
    keyRecord: sanitizeServerKeyRecord(insertedKey),
  }, { status: 200, headers: cors });
}

/**
 * Server-side API key secret rotation endpoint.
 * Non-admin callers must have an active, paid, unexpired subscription.
 */
export async function handleRegenerateApiKey(request, supabase) {
  const cors = getCorsHeaders(request);
  const { authUser, errorResponse } = await authenticateSessionUser(request, supabase, cors);
  if (errorResponse) return errorResponse;

  let body = {};
  try {
    body = await request.json();
  } catch { }
  const { keyId } = body || {};

  if (!keyId) {
    return Response.json({ success: false, code: 'BAD_REQUEST', error: 'Missing required keyId.' }, { status: 400, headers: cors });
  }

  const { data: keyRecord, error: keyError } = await supabase
    .from('api_keys')
    .select('*')
    .eq('id', keyId)
    .maybeSingle();

  if (keyError || !keyRecord) {
    return Response.json({ success: false, code: 'NOT_FOUND', error: 'API key record not found.' }, { status: 404, headers: cors });
  }

  const callerIsAdmin = await isAdminUser(authUser, supabase);
  if (authUser.id !== keyRecord.user_id && !callerIsAdmin) {
    return Response.json({ success: false, code: 'FORBIDDEN', error: 'Unauthorized to regenerate this API key.' }, { status: 403, headers: cors });
  }

  if (!callerIsAdmin && !hasActivePaidSubscription(keyRecord)) {
    return Response.json({
      success: false,
      code: 'PAYMENT_REQUIRED',
      error: 'An active subscription is required to regenerate your API key.',
    }, { status: 403, headers: cors });
  }

  const rawKey = generateRawApiKeyServer(isSandboxKey(keyRecord));
  const keyHash = await hashApiKey(rawKey);
  const maskedPrefix = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;

  const { data: updated, error: updateErr } = await supabase
    .from('api_keys')
    .update({
      key_hash: keyHash,
      key_prefix: maskedPrefix,
      updated_at: new Date().toISOString(),
    })
    .eq('id', keyId)
    .select('*, profiles:user_id(id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification)')
    .single();

  if (updateErr || !updated) {
    return Response.json({
      success: false,
      code: 'DATABASE_ERROR',
      error: updateErr?.message || 'Failed to regenerate API key.',
    }, { status: 500, headers: cors });
  }

  await vaultEncryptedApiKey(supabase, keyRecord.user_id, keyId, rawKey);
  keyMemoryCache.clear();

  return Response.json({
    success: true,
    keyRecord: sanitizeServerKeyRecord(updated),
  }, { status: 200, headers: cors });
}

/**
 * Handle creation of Cashfree or PhonePe order for developer API monthly subscription.
 * Strictly verifies authenticated user session, key ownership, and completed onboarding form.
 */
export async function handleCreateSubscriptionOrder(request, supabase) {
  const cors = getCorsHeaders(request);
  const { authUser, errorResponse } = await authenticateSessionUser(request, supabase, cors);
  if (errorResponse) return errorResponse;

  let body = {};
  try {
    body = await request.json();
  } catch { }

  const { keyId, plan = 'growth', billingCycle = 'monthly', gateway = 'cashfree', returnUrl } = body || {};

  if (!keyId) {
    return Response.json({
      success: false,
      code: 'BAD_REQUEST',
      error: 'Missing required keyId parameter.',
    }, { status: 400, headers: cors });
  }

  const isQuarterly = (billingCycle === 'quarterly' || billingCycle === '3_months' || billingCycle === '3months');
  const planKey = (plan === 'pro') ? 'pro' : 'growth';
  let planAmount = 299;
  if (planKey === 'pro') {
    planAmount = isQuarterly ? 1422 : 499;
  } else {
    planAmount = isQuarterly ? 852 : 299;
  }

  // 2. Fetch target API key record
  const { data: keyRecord, error: keyError } = await supabase
    .from('api_keys')
    .select('*, profiles:user_id(id, email, full_name, business_name, whatsapp)')
    .eq('id', keyId)
    .maybeSingle();

  if (keyError || !keyRecord) {
    return Response.json({
      success: false,
      code: 'NOT_FOUND',
      error: 'API key record not found.',
    }, { status: 404, headers: cors });
  }

  // 3. Authorize: key owner or admin
  const callerIsAdmin = await isAdminUser(authUser, supabase);
  const isOwner = authUser.id === keyRecord.user_id;

  if (!isOwner && !callerIsAdmin) {
    return Response.json({
      success: false,
      code: 'FORBIDDEN',
      error: 'You do not have permission to manage subscriptions for this API key.',
    }, { status: 403, headers: cors });
  }

  // 4. Reject declined requests and verify onboarding form details exist before payment
  if (!callerIsAdmin && keyRecord.approval_status === 'rejected') {
    return Response.json({
      success: false,
      code: 'KEY_REJECTED',
      error: 'This API access request was declined by Weave365 administration. Please contact support.',
    }, { status: 403, headers: cors });
  }

  const hasCompletedForm = Boolean(
    String(keyRecord.client_website || '').trim()
  );
  if (!callerIsAdmin && !hasCompletedForm && keyRecord.subscription_status !== 'active' && !keyRecord.is_active) {
    return Response.json({
      success: false,
      code: 'FORM_INCOMPLETE',
      error: 'Please complete the API Access form before selecting a plan.',
    }, { status: 400, headers: cors });
  }

  // Auto-mark legacy 'pending' records as approved since manual admin gating has been removed
  if (keyRecord.approval_status !== 'approved' && keyRecord.approval_status !== 'rejected') {
    try {
      await supabase.from('api_keys').update({ approval_status: 'approved' }).eq('id', keyId);
      keyRecord.approval_status = 'approved';
    } catch { }
  }

  // 5. Verify that key is not suspended by Weave365 admin
  const isExpired = keyRecord.subscription_status === 'expired' || (keyRecord.subscription_expires_at && new Date(keyRecord.subscription_expires_at).getTime() < Date.now());
  if (!keyRecord.is_active && keyRecord.subscription_status === 'active' && !isExpired) {
    return Response.json({
      success: false,
      code: 'KEY_SUSPENDED',
      error: 'This API key has been suspended by Weave365 administration. Please contact support before initiating payment.',
    }, { status: 403, headers: cors });
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com';
  const cleanKeyId = keyId.replace(/-/g, '').slice(0, 12);

  if (gateway === 'phonepe') {
    const pp = getPhonePeConfig();
    if (!pp.clientId || !pp.clientSecret) {
      return Response.json({
        success: false,
        error: 'PhonePe gateway credentials are not configured on the server.',
      }, { status: 500, headers: cors });
    }

    const cycleTag = isQuarterly ? '3M' : '1M';
    const merchantOrderId = `PP_SUB_${cleanKeyId}_${cycleTag}_${Date.now().toString().slice(-8)}`;
    const amountPaise = planAmount * 100;

    let finalRedirectUrl = returnUrl || `${siteUrl}/account?tab=developer`;
    const sep = finalRedirectUrl.includes('?') ? '&' : '?';
    if (!finalRedirectUrl.includes('pp_sub_id') && !finalRedirectUrl.includes(merchantOrderId)) {
      finalRedirectUrl = `${finalRedirectUrl}${sep}pp_sub_id=${merchantOrderId}&key_id=${keyId}`;
    }

    const ppRes = await phonepeFetch(pp, '/checkout/v2/pay', {
      method: 'POST',
      body: JSON.stringify({
        merchantOrderId,
        amount: amountPaise,
        expireAfter: 1200,
        paymentFlow: {
          type: 'PG_CHECKOUT',
          message: `Weave365 API Subscription - ${planKey === 'pro' ? (isQuarterly ? 'Pro Scale (₹1,422 / 3 Months - 5% OFF)' : 'Pro Scale (₹499/mo)') : (isQuarterly ? 'Growth Partner (₹852 / 3 Months - 5% OFF)' : 'Growth Partner (₹299/mo)')}`,
          merchantUrls: {
            redirectUrl: finalRedirectUrl,
          },
        },
        metaInfo: { udf1: keyId, udf2: planKey, udf3: isQuarterly ? 'quarterly' : 'monthly' },
      }),
    });

    const ppData = await ppRes.json().catch(() => ({}));
    if (!ppRes.ok || !ppData.redirectUrl) {
      return Response.json({
        success: false,
        error: ppData.message || 'Failed to initialize PhonePe payment session.',
        details: ppData,
      }, { status: ppRes.status || 500, headers: cors });
    }

    // Save gateway info on api_keys record (mark as pending so fulfillment is idempotent)
    try {
      await supabase.from('api_keys').update({
        payment_gateway: 'phonepe',
        last_payment_id: `pending:${merchantOrderId}`,
        subscription_plan: planKey,
        subscription_amount: planAmount,
      }).eq('id', keyId);
    } catch (saveErr) {
      console.warn('[handleCreateSubscriptionOrder] Error recording pending payment info:', saveErr);
    }

    return Response.json({
      success: true,
      redirect_url: ppData.redirectUrl,
      order_id: merchantOrderId,
      gateway: 'phonepe',
      plan: planKey,
      amount: planAmount,
    }, { status: 200, headers: cors });
  } else {
    // Default: Cashfree
    const cf = getCashfreeConfig();
    if (!cf.appId || !cf.secretKey) {
      return Response.json({
        success: false,
        error: 'Cashfree gateway credentials are not configured on the server.',
      }, { status: 500, headers: cors });
    }

    const cycleTag = isQuarterly ? '3M' : '1M';
    const cfOrderId = `CF_SUB_${cleanKeyId}_${cycleTag}_${Date.now().toString().slice(-6)}`;
    const customerPhone = (keyRecord.profiles?.whatsapp || '').replace(/[^0-9]/g, '').slice(-10) || '9999999999';
    const customerName = (keyRecord.domain_owner_name || keyRecord.client_name || authUser.email || 'Developer Partner').slice(0, 50);

    let finalReturnUrl = returnUrl || `${siteUrl}/account?tab=developer`;
    const sep = finalReturnUrl.includes('?') ? '&' : '?';
    if (!finalReturnUrl.includes('cf_sub_id') && !finalReturnUrl.includes('{order_id}')) {
      finalReturnUrl = `${finalReturnUrl}${sep}cf_sub_id={order_id}&key_id=${keyId}`;
    }

    const cfReqBody = {
      order_id: cfOrderId,
      order_amount: planAmount,
      order_currency: 'INR',
      customer_details: {
        customer_id: authUser.id,
        customer_name: customerName,
        customer_phone: customerPhone.length === 10 ? customerPhone : '9999999999',
        customer_email: authUser.email || 'support@weave365.com',
      },
      order_meta: {
        return_url: finalReturnUrl,
        notify_url: `${siteUrl}/api/cashfree/webhook`,
      },
      order_tags: {
        key_id: keyId,
        plan: planKey,
        billing_cycle: isQuarterly ? 'quarterly' : 'monthly',
      },
      order_note: `Weave365 API Subscription - ${planKey === 'pro' ? (isQuarterly ? 'Pro Scale (₹1,422 / 3 Months - 5% OFF)' : 'Pro Scale (₹499/mo)') : (isQuarterly ? 'Growth Partner (₹852 / 3 Months - 5% OFF)' : 'Growth Partner (₹299/mo)')}`,
    };

    const cfRes = await fetch(`${cf.baseUrl}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': cf.appId,
        'x-client-secret': cf.secretKey,
        'x-api-version': cf.apiVersion,
      },
      body: JSON.stringify(cfReqBody),
    });

    const cfData = await cfRes.json();
    if (!cfRes.ok || !cfData.payment_session_id) {
      return Response.json({
        success: false,
        error: cfData.message || 'Failed to initialize Cashfree payment order.',
        details: cfData,
      }, { status: cfRes.status || 500, headers: cors });
    }

    try {
      await supabase.from('api_keys').update({
        payment_gateway: 'cashfree',
        last_payment_id: `pending:${cfOrderId}`,
        subscription_plan: planKey,
        subscription_amount: planAmount,
      }).eq('id', keyId);
    } catch (saveErr) {
      console.warn('[handleCreateSubscriptionOrder] Error recording pending payment info:', saveErr);
    }

    return Response.json({
      success: true,
      payment_session_id: cfData.payment_session_id,
      order_id: cfOrderId,
      gateway: 'cashfree',
      environment: cf.env,
      plan: planKey,
      amount: planAmount,
    }, { status: 200, headers: cors });
  }
}

/**
 * Server-to-server payment verification and subscription activation.
 */
export async function handleVerifySubscription(request, supabase) {
  const cors = getCorsHeaders(request);
  const { authUser, errorResponse } = await authenticateSessionUser(request, supabase, cors);
  if (errorResponse) return errorResponse;

  let body = {};
  try {
    body = await request.json();
  } catch { }

  const { keyId, order_id, gateway } = body || {};

  if (!keyId || !order_id) {
    return Response.json({
      success: false,
      code: 'BAD_REQUEST',
      error: 'Missing required keyId or order_id.',
    }, { status: 400, headers: cors });
  }

  const { data: keyRecord, error: keyError } = await supabase
    .from('api_keys')
    .select('*')
    .eq('id', keyId)
    .maybeSingle();

  if (keyError || !keyRecord) {
    return Response.json({
      success: false,
      code: 'NOT_FOUND',
      error: 'API key not found.',
    }, { status: 404, headers: cors });
  }

  const callerIsAdmin = await isAdminUser(authUser, supabase);
  const isOwner = authUser.id === keyRecord.user_id;

  if (!isOwner && !callerIsAdmin) {
    return Response.json({
      success: false,
      code: 'FORBIDDEN',
      error: 'You do not have permission to verify payments for this API key.',
    }, { status: 403, headers: cors });
  }

  if (!callerIsAdmin && keyRecord.approval_status === 'rejected') {
    return Response.json({
      success: false,
      code: 'KEY_REJECTED',
      error: 'This API access request was declined by Weave365 administration.',
    }, { status: 403, headers: cors });
  }

  const hasCompletedForm = Boolean(
    String(keyRecord.client_website || '').trim()
  );
  if (!callerIsAdmin && !hasCompletedForm && keyRecord.subscription_status !== 'active' && !keyRecord.is_active) {
    return Response.json({
      success: false,
      code: 'FORM_INCOMPLETE',
      error: 'Please complete the API Access form before activating a plan.',
    }, { status: 400, headers: cors });
  }

  const cleanOrderId = String(order_id || '').trim();
  const cleanKeyId = String(keyId).replace(/-/g, '').slice(0, 12);
  const matchesKeyOrder = cleanOrderId.includes(cleanKeyId)
    || keyRecord.last_payment_id === cleanOrderId
    || keyRecord.last_payment_id === `pending:${cleanOrderId}`;

  if (!matchesKeyOrder) {
    return Response.json({
      success: false,
      code: 'ORDER_KEY_MISMATCH',
      error: 'This payment order ID does not match your API subscription record.',
    }, { status: 403, headers: cors });
  }

  // Idempotency check 1: Has this order already been recorded as completed for this API key?
  const { data: existingPayment } = await supabase
    .from('api_subscription_payments')
    .select('id, gateway_order_id, period_end')
    .eq('gateway_order_id', cleanOrderId)
    .eq('api_key_id', keyId)
    .eq('status', 'completed')
    .maybeSingle();

  if (existingPayment) {
    const { data: freshKey } = await supabase
      .from('api_keys')
      .select('*, profiles:user_id(id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification)')
      .eq('id', keyId)
      .maybeSingle();

    return Response.json({
      success: true,
      is_paid: true,
      message: 'Subscription is already active!',
      keyRecord: sanitizeServerKeyRecord(freshKey || keyRecord),
    }, { status: 200, headers: cors });
  }

  // Idempotency check 2: If key is already active and marked with this exact fulfilled payment ID
  if (keyRecord.subscription_status === 'active' && keyRecord.is_active && keyRecord.last_payment_id === cleanOrderId) {
    return Response.json({
      success: true,
      is_paid: true,
      message: 'Subscription is already active!',
      keyRecord: sanitizeServerKeyRecord(keyRecord),
    }, { status: 200, headers: cors });
  }

  const isQuarterlyHint = (Number(keyRecord.subscription_amount) > 500) || cleanOrderId.includes('_3M_');
  const planHint = keyRecord.subscription_plan === 'pro' ? 'pro' : 'growth';
  const expectedAmount = Number(keyRecord.subscription_amount)
    || (isQuarterlyHint ? (planHint === 'pro' ? 1422 : 852) : (planHint === 'pro' ? 499 : 299));

  let isPaid = false;
  let verifiedPaymentId = null;
  const isPhonePe = (gateway === 'phonepe') || String(order_id).startsWith('PP_');

  if (isPhonePe) {
    const pp = getPhonePeConfig();
    const status = await fetchOrderStatus(pp, order_id);
    const paidPaise = status.data?.amount;
    const amountOk = paidPaise === undefined || Number(paidPaise) >= expectedAmount * 100;
    if (status.ok && (status.data.state === 'COMPLETED' || status.data.code === 'PAYMENT_SUCCESS') && amountOk) {
      isPaid = true;
      verifiedPaymentId = status.data?.paymentDetails?.[0]?.transactionId || null;
    }
  } else {
    // Cashfree
    const cf = getCashfreeConfig();
    const cfRes = await fetch(`${cf.baseUrl}/orders/${encodeURIComponent(order_id)}`, {
      method: 'GET',
      headers: {
        'x-client-id': cf.appId,
        'x-client-secret': cf.secretKey,
        'x-api-version': cf.apiVersion,
      },
    });
    const cfOrder = await cfRes.json();
    const amountOk = cfOrder?.order_amount === undefined || Number(cfOrder.order_amount) >= expectedAmount;
    const tagKeyMatches = !cfOrder?.order_tags?.key_id || cfOrder.order_tags.key_id === keyId;
    if (cfRes.ok && cfOrder.order_status === 'PAID' && amountOk && tagKeyMatches) {
      isPaid = true;
      verifiedPaymentId = cfOrder?.cf_order_id ? String(cfOrder.cf_order_id) : null;
    }
  }

  if (!isPaid) {
    return Response.json({
      success: false,
      is_paid: false,
      error: 'Payment unconfirmed. If funds were deducted, please wait a moment and try refreshing.',
    }, { status: 400, headers: cors });
  }

  // Payment verified! Apply billing cycle duration (30 days vs 90 days for quarterly / 3 months)
  const isQuarterly = (Number(keyRecord.subscription_amount) > 500) || cleanOrderId.includes('_3M_');
  const durationDays = isQuarterly ? 90 : 30;

  const now = new Date();
  const currentExpiryMs = keyRecord.subscription_expires_at ? new Date(keyRecord.subscription_expires_at).getTime() : 0;
  // If user renews early, add durationDays to existing expiry date; otherwise durationDays from now
  const baseMs = (currentExpiryMs > now.getTime()) ? currentExpiryMs : now.getTime();
  const expiresAt = new Date(baseMs + durationDays * 24 * 60 * 60 * 1000).toISOString();

  const plan = keyRecord.subscription_plan || 'growth';
  const isPro = plan === 'pro';
  const monthlyQuota = isPro ? 25000 : 10000;
  const rateLimitRps = isPro ? 5 : 3;
  const price = Number(keyRecord.subscription_amount) || (isQuarterly ? (isPro ? 1422 : 852) : (isPro ? 499 : 299));

  const updatePayload = {
    approval_status: 'approved',
    subscription_status: 'active',
    subscription_plan: plan,
    subscription_amount: price,
    subscription_started_at: keyRecord.subscription_started_at || now.toISOString(),
    subscription_expires_at: expiresAt,
    is_active: true,
    tier: plan,
    monthly_quota: monthlyQuota,
    rate_limit_rps: rateLimitRps,
    orders_enabled: isPro,
    allowed_endpoints: isPro ? ['catalog', 'stock', 'product', 'orders'] : ['catalog', 'stock', 'product'],
    payment_gateway: isPhonePe ? 'phonepe' : 'cashfree',
    last_payment_id: order_id,
    updated_at: now.toISOString(),
  };

  // If upgrading from Sandbox (w365_test_... / tier === 'free'), rotate to a live production key
  let upgradedRawKey = null;
  if (isSandboxKey(keyRecord)) {
    upgradedRawKey = generateRawApiKeyServer(false);
    updatePayload.key_hash = await hashApiKey(upgradedRawKey);
    updatePayload.key_prefix = `${upgradedRawKey.slice(0, 14)}...${upgradedRawKey.slice(-4)}`;
  }

  let updatedKey = null;
  let claimedThisOrder = false;
  const { data: updatedData, error: updateErr } = await supabase
    .from('api_keys')
    .update(updatePayload)
    .eq('id', keyId)
    .or(`last_payment_id.is.null,last_payment_id.neq.${cleanOrderId}`)
    .select('*, profiles:user_id(id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification)')
    .maybeSingle();

  if (updateErr) {
    const { data: fallbackUpdated, error: fallbackErr } = await supabase
      .from('api_keys')
      .update(updatePayload)
      .eq('id', keyId)
      .or(`last_payment_id.is.null,last_payment_id.neq.${cleanOrderId}`)
      .select()
      .maybeSingle();

    if (fallbackErr) {
      console.error('[handleVerifySubscription] Error updating key record:', fallbackErr);
      return Response.json({
        success: false,
        error: 'Payment was verified, but database update failed: ' + fallbackErr.message,
      }, { status: 500, headers: cors });
    }
    if (fallbackUpdated) {
      claimedThisOrder = true;
      updatedKey = { ...fallbackUpdated, profiles: keyRecord.profiles || null };
    }
  } else if (updatedData) {
    claimedThisOrder = true;
    updatedKey = updatedData;
  }

  // Concurrent webhook already claimed & activated this exact order
  if (!claimedThisOrder) {
    const { data: alreadyActiveKey } = await supabase
      .from('api_keys')
      .select('*, profiles:user_id(id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification)')
      .eq('id', keyId)
      .maybeSingle();

    keyMemoryCache.clear();
    return Response.json({
      success: true,
      is_paid: true,
      message: 'Subscription is already active!',
      keyRecord: sanitizeServerKeyRecord(alreadyActiveKey || keyRecord),
    }, { status: 200, headers: cors });
  }

  if (upgradedRawKey) {
    try {
      await vaultEncryptedApiKey(supabase, keyRecord.user_id, keyId, upgradedRawKey);
    } catch (vaultErr) {
      console.warn('[handleVerifySubscription] Live key vault notice:', vaultErr?.message);
    }
  }

  // Record immutable transaction record into api_subscription_payments ledger table
  try {
    const { error: ledgerInsertErr } = await supabase
      .from('api_subscription_payments')
      .insert([{
        api_key_id: keyId,
        user_id: keyRecord.user_id || null,
        plan,
        amount: price,
        currency: 'INR',
        payment_gateway: isPhonePe ? 'phonepe' : 'cashfree',
        gateway_order_id: cleanOrderId,
        gateway_payment_id: verifiedPaymentId ? String(verifiedPaymentId) : (isPhonePe ? 'phonepe_verified' : 'cashfree_verified'),
        status: 'completed',
        billing_cycle_days: durationDays,
        orders_enabled: isPro,
        allowed_endpoints: isPro ? ['catalog', 'stock', 'product', 'orders'] : ['catalog', 'stock', 'product'],
        period_start: now.toISOString(),
        period_end: expiresAt,
        created_at: now.toISOString(),
      }]);
    if (ledgerInsertErr && ledgerInsertErr.code !== '23505') {
      console.warn('[handleVerifySubscription] api_subscription_payments ledger insert notice:', ledgerInsertErr.message);
    }
  } catch (ledgerErr) {
    console.warn('[handleVerifySubscription] api_subscription_payments ledger insert notice:', ledgerErr?.message);
  }

  // Clear Edge in-memory cache so client requests immediately see the active key
  keyMemoryCache.clear();

  return Response.json({
    success: true,
    is_paid: true,
    message: `Subscription successfully activated for ${durationDays} days!`,
    keyRecord: sanitizeServerKeyRecord(updatedKey),
  }, { status: 200, headers: cors });
}

/**
 * Handles verifying and settling wholesale order payment.
 * Transitions order status from 'payment_pending' to 'payment_received'.
 */
export async function handleInitiateOrderPayment(request, supabase, corsHeaders = defaultCorsHeaders) {
  try {
    const body = await request.json();
    const orderId = String(body?.order_id || body?.id || body?.order_number || '').trim();
    if (!orderId || !isSafeFilterId(orderId)) {
      return Response.json({
        success: false,
        status: 'error',
        code: 'MISSING_ORDER_ID',
        message: 'A valid order_id or id is required.',
      }, { status: 400, headers: corsHeaders });
    }

    let order = null;
    const { data: apiOrd } = await supabase
      .from('api_orders')
      .select('*')
      .or(`id.eq.${orderId},reseller_order_id.eq.${orderId}`)
      .maybeSingle();

    if (apiOrd) {
      order = apiOrd;
    } else {
      const { data: ord } = await supabase
        .from('orders')
        .select('*')
        .or(`id.eq.${orderId},order_number.eq.${orderId}`)
        .maybeSingle();
      if (ord) {
        order = ord;
      }
    }

    if (!order) {
      return Response.json({
        success: false,
        status: 'error',
        code: 'ORDER_NOT_FOUND',
        message: `Order '${orderId}' was not found.`,
      }, { status: 404, headers: corsHeaders });
    }

    const isApiOrder = Boolean(apiOrd);
    const currentStatus = String(order.status || '').toLowerCase();
    if (currentStatus === 'paid' || currentStatus === 'payment_received') {
      return Response.json({
        success: false,
        status: 'already_paid',
        message: 'This wholesale order has already been paid and verified.',
      }, { status: 400, headers: corsHeaders });
    }

    if (currentStatus === 'awaiting_shipping_quote') {
      return Response.json({
        success: false,
        status: 'error',
        code: 'AWAITING_SHIPPING_QUOTE',
        message: 'International shipping quote is pending confirmation. Payment cannot be initiated until the shipping rate is finalized.',
      }, { status: 400, headers: corsHeaders });
    }

    // Calculate exact wholesale subtotal in INR
    let wholesaleSubtotalInr = 0;
    const items = Array.isArray(order.items) ? order.items : [];
    items.forEach((it) => {
      const wp = Number(it.wholesale_price || (it.selling_price && it.price && it.price < it.selling_price ? it.price : 0) || it.price || 0);
      const qty = Math.max(1, parseInt(it.quantity || 1, 10));
      wholesaleSubtotalInr += wp * qty;
    });

    if (wholesaleSubtotalInr <= 0 && Number(order.wholesale_subtotal_inr) > 0) {
      wholesaleSubtotalInr = Number(order.wholesale_subtotal_inr);
    }
    if (wholesaleSubtotalInr <= 0 && order.shipping_notes) {
      const dueMatch = order.shipping_notes.match(/Wholesale Subtotal:\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i)
        || order.shipping_notes.match(/Wholesale Due:\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
      if (dueMatch) {
        wholesaleSubtotalInr = Number(dueMatch[1].replace(/,/g, '')) || 0;
      }
    }
    if (wholesaleSubtotalInr <= 0 && order.total_amount && Number(order.total_amount) > 0) {
      wholesaleSubtotalInr = Number(order.total_amount);
    }

    // Add international shipping (INR) or domestic expedited shipping (INR)
    const isInternationalOrder = Boolean(order.is_international) || (
      Boolean(order.recipient_country_code) &&
      String(order.recipient_country_code).trim().toUpperCase() !== 'IN'
    );

    let shippingFeeInr = Number(order.shipping_fee_inr || 0);
    if (shippingFeeInr <= 0 && order.shipping_notes) {
      const intlShipMatch = order.shipping_notes.match(/International Shipping[^:]*:\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
      if (intlShipMatch) {
        shippingFeeInr = Number(intlShipMatch[1].replace(/,/g, '')) || 0;
      }
    }
    if (!isInternationalOrder && shippingFeeInr <= 0 && order.message && /Shipping:\s*Expedited/i.test(order.message)) {
      const feeMatch = order.message.match(/Shipping Fee:\s*₹?([0-9][0-9,]*(?:\.[0-9]+)?)/i);
      const fallbackWeightKg = Number(order.billed_weight_kg || 0) > 0
        ? Number(order.billed_weight_kg)
        : Math.max(1, Math.ceil(calculateWeaveItemsWeightGrams(items) / 1000));
      shippingFeeInr = feeMatch ? (Number(feeMatch[1].replace(/,/g, '')) || (fallbackWeightKg * 150)) : (fallbackWeightKg * 150);
    }

    const totalWholesaleAmount = wholesaleSubtotalInr + shippingFeeInr;

    if (totalWholesaleAmount <= 0) {
      return Response.json({
        success: false,
        status: 'error',
        code: 'INVALID_AMOUNT',
        message: 'Order total wholesale amount could not be determined.',
      }, { status: 400, headers: corsHeaders });
    }

    // Resolve reseller's Indian phone and email FIRST for api_orders / international orders
    // (never rely on international recipient_phone, which fails Indian gateway validation)
    let resellerProfile = null;
    if (order.user_id) {
      try {
        const { data: prof } = await supabase
          .from('profiles')
          .select('email, whatsapp, whatsapp_number, full_name, business_name')
          .eq('id', order.user_id)
          .maybeSingle();
        if (prof) resellerProfile = prof;
      } catch (profErr) {
        console.warn('[handleInitiateOrderPayment] Reseller profile lookup warning:', profErr?.message || profErr);
      }
    }

    const extractIndianPhone = (raw) => {
      const digits = String(raw || '').replace(/[^0-9]/g, '');
      if (!digits) return '';
      if (digits.length === 10) return digits;
      if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
      if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
      return digits.length > 10 ? digits.slice(-10) : '';
    };

    const resellerPhoneCandidate =
      extractIndianPhone(order.sender_phone) ||
      extractIndianPhone(resellerProfile?.whatsapp) ||
      extractIndianPhone(resellerProfile?.phone) ||
      extractIndianPhone(resellerProfile?.whatsapp_number);

    const domesticRecipientPhoneFallback = !isInternationalOrder
      ? extractIndianPhone(order.recipient_phone || order.phone)
      : '';

    const payerPhone = (isApiOrder || isInternationalOrder)
      ? (resellerPhoneCandidate || domesticRecipientPhoneFallback || '9999999999')
      : (domesticRecipientPhoneFallback || resellerPhoneCandidate || '9999999999');

    const payerEmail = (isApiOrder || isInternationalOrder)
      ? (
          resellerProfile?.email ||
          order.sender_email ||
          (!isInternationalOrder ? (order.recipient_email || order.email) : '') ||
          'support@weave365.com'
        )
      : (order.recipient_email || order.email || resellerProfile?.email || 'support@weave365.com');

    const requestOrigin = request.headers.get('origin');
    const requestHost = request.headers.get('host');
    let siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com';
    if (requestOrigin && (requestOrigin.includes('localhost') || requestOrigin.includes('127.0.0.1'))) {
      siteUrl = requestOrigin;
    } else if (requestHost && (requestHost.includes('localhost') || requestHost.includes('127.0.0.1'))) {
      siteUrl = `http://${requestHost}`;
    }

    let returnUrl = `${siteUrl}/order-tracking/${order.id}`;
    if (body?.return_url) {
      try {
        const parsedReturn = new URL(body.return_url);
        const isAllowedReturn =
          parsedReturn.origin === siteUrl ||
          parsedReturn.hostname === 'www.weave365.com' ||
          parsedReturn.hostname === 'weave365.com' ||
          parsedReturn.hostname.endsWith('.weave365.com');
        if (isAllowedReturn) returnUrl = parsedReturn.toString();
      } catch {}
    }
    const cleanId = order.id.replace(/-/g, '').slice(0, 12);

    const requestedGateway = String(body?.gateway || '').toLowerCase();
    const phonepeEnabled = process.env.NEXT_PUBLIC_PHONEPE_ENABLED === 'true';
    const gateway = (requestedGateway === 'cashfree' || requestedGateway === 'phonepe')
      ? requestedGateway
      : (phonepeEnabled ? 'phonepe' : 'cashfree');

    if (gateway === 'phonepe') {
      const pp = getPhonePeConfig();
      if (!pp.clientId || !pp.clientSecret) {
        return Response.json({
          success: false,
          error: 'PhonePe credentials are not configured on the server.',
        }, { status: 500, headers: corsHeaders });
      }

      const merchantOrderId = `PP_ORD_${cleanId}_${Date.now().toString().slice(-6)}`;
      const amountPaise = Math.round(totalWholesaleAmount * 100);
      const sep = returnUrl.includes('?') ? '&' : '?';
      const redirectCallbackUrl = `${returnUrl}${sep}pp_order_id=${merchantOrderId}&order_id=${order.id}`;

      const ppRes = await phonepeFetch(pp, '/checkout/v2/pay', {
        method: 'POST',
        body: JSON.stringify({
          merchantOrderId,
          amount: amountPaise,
          expireAfter: 1200,
          paymentFlow: {
            type: 'PG_CHECKOUT',
            message: `Weave365 Wholesale Invoice #${(order.order_number || order.id).slice(0, 8)}`,
            merchantUrls: {
              redirectUrl: redirectCallbackUrl,
            },
          },
          metaInfo: { udf1: order.id, udf2: 'wholesale_api_order' },
        }),
      });

      const ppData = await ppRes.json().catch(() => ({}));
      if (!ppRes.ok || !ppData.redirectUrl) {
        return Response.json({
          success: false,
          error: ppData.message || 'Failed to initialize PhonePe payment session.',
          details: ppData,
        }, { status: ppRes.status || 500, headers: corsHeaders });
      }

      if (isApiOrder) {
        await supabase
          .from('api_orders')
          .update({
            shipping_notes: `${order.shipping_notes ? `${order.shipping_notes} | ` : ''}[PhonePe Ref: ${merchantOrderId}]`,
            updated_at: new Date().toISOString(),
          })
          .eq('id', order.id);
      } else {
        await supabase
          .from('orders')
          .update({ cf_order_id: merchantOrderId, updated_at: new Date().toISOString() })
          .eq('id', order.id);
      }

      return Response.json({
        success: true,
        gateway: 'phonepe',
        redirect_url: ppData.redirectUrl,
        order_id: merchantOrderId,
        amount: totalWholesaleAmount,
        wholesale_subtotal_inr: wholesaleSubtotalInr,
        shipping_fee_inr: shippingFeeInr,
        currency: 'INR',
      }, { status: 200, headers: corsHeaders });
    } else {
      const cf = getCashfreeConfig();
      if (!cf.appId || !cf.secretKey) {
        return Response.json({
          success: false,
          error: 'Cashfree credentials are not configured on the server.',
        }, { status: 500, headers: corsHeaders });
      }

      const cfOrderId = `CF_ORD_${cleanId}_${Date.now().toString().slice(-6)}`;
      const sep = returnUrl.includes('?') ? '&' : '?';
      const redirectCallbackUrl = `${returnUrl}${sep}cf_order_id={order_id}&order_id=${order.id}`;

      const cfReqBody = {
        order_id: cfOrderId,
        order_amount: totalWholesaleAmount,
        order_currency: 'INR',
        customer_details: {
          customer_id: order.user_id || `CUST_${cleanId}`,
          customer_name: (order.sender_name || resellerProfile?.business_name || resellerProfile?.full_name || order.buyer_name || order.recipient_name || 'Reseller').slice(0, 50),
          customer_phone: payerPhone.length === 10 ? payerPhone : '9999999999',
          customer_email: String(payerEmail).trim() || 'support@weave365.com',
        },
        order_meta: {
          return_url: redirectCallbackUrl,
          notify_url: `${siteUrl}/api/cashfree/webhook`,
        },
        order_tags: {
          order_id: order.id,
        },
        order_note: `Weave365 Wholesale Order #${order.order_number || order.id.slice(0, 8)}`,
      };

      const cfRes = await fetch(`${cf.baseUrl}/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-client-id': cf.appId,
          'x-client-secret': cf.secretKey,
          'x-api-version': cf.apiVersion,
        },
        body: JSON.stringify(cfReqBody),
      });

      const cfData = await cfRes.json();
      if (!cfRes.ok || !cfData.payment_session_id) {
        return Response.json({
          success: false,
          error: cfData.message || 'Failed to initialize Cashfree payment order.',
          details: cfData,
        }, { status: cfRes.status || 500, headers: corsHeaders });
      }

      if (isApiOrder) {
        await supabase
          .from('api_orders')
          .update({
            shipping_notes: `${order.shipping_notes ? `${order.shipping_notes} | ` : ''}[Cashfree Ref: ${cfOrderId}]`,
            updated_at: new Date().toISOString(),
          })
          .eq('id', order.id);
      } else {
        await supabase
          .from('orders')
          .update({ cf_order_id: cfOrderId, updated_at: new Date().toISOString() })
          .eq('id', order.id);
      }

      return Response.json({
        success: true,
        gateway: 'cashfree',
        payment_session_id: cfData.payment_session_id,
        order_id: cfOrderId,
        environment: cf.env,
        amount: totalWholesaleAmount,
        wholesale_subtotal_inr: wholesaleSubtotalInr,
        shipping_fee_inr: shippingFeeInr,
        currency: 'INR',
      }, { status: 200, headers: corsHeaders });
    }
  } catch (err) {
    console.error('[handleInitiateOrderPayment] Error:', err);
    return Response.json({
      success: false,
      status: 'error',
      code: 'GATEWAY_ERROR',
      message: err.message || 'Payment initiation failed',
    }, { status: 500, headers: corsHeaders });
  }
}

export async function handleVerifyOrderPayment(request, supabase, corsHeaders = defaultCorsHeaders) {
  try {
    const body = await request.json();
    const orderId = String(body?.order_id || body?.id || body?.order_number || '').trim();
    if (!orderId || !isSafeFilterId(orderId)) {
      return Response.json({
        status: 'error',
        code: 'MISSING_ORDER_ID',
        message: 'A valid order_id or id is required.',
      }, { status: 400, headers: corsHeaders });
    }

    const gateway = String(body?.gateway || '').toLowerCase();
    const requestedPaymentMethod = String(body?.payment_method || '').toLowerCase();
    const ppOrderId = String(body?.pp_order_id || body?.merchant_order_id || '').trim();
    const cfOrderId = String(body?.cf_order_id || body?.payment_id || '').trim();
    const isAdminReconciliation = requestedPaymentMethod === 'admin_reconciliation';

    if (!isAdminReconciliation && !ppOrderId && !cfOrderId) {
      return Response.json({
        status: 'error',
        code: 'GATEWAY_VERIFICATION_REQUIRED',
        message: 'A valid PhonePe (pp_order_id) or Cashfree (cf_order_id) transaction ID is required.',
      }, { status: 400, headers: corsHeaders });
    }

    // Look up order record first so we can verify amount and ID references
    const { data: apiOrd } = await supabase
      .from('api_orders')
      .select('*')
      .or(`id.eq.${orderId},reseller_order_id.eq.${orderId}`)
      .maybeSingle();

    const { data: ord } = await supabase
      .from('orders')
      .select('*')
      .or(`id.eq.${orderId},order_number.eq.${orderId}`)
      .maybeSingle();

    const targetOrder = apiOrd || ord;
    if (!targetOrder) {
      return Response.json({
        status: 'error',
        code: 'ORDER_NOT_FOUND',
        message: `Order '${orderId}' was not found in the database.`,
      }, { status: 404, headers: corsHeaders });
    }

    const expectedAmountInr = apiOrd
      ? (Number(apiOrd.total_wholesale_inr || 0) || (Number(apiOrd.wholesale_subtotal_inr || 0) + Number(apiOrd.shipping_fee_inr || 0)))
      : Number(ord.base_inr_total || ord.total_amount || 0);

    let paymentMethod = ppOrderId ? 'phonepe' : (cfOrderId ? 'cashfree' : 'admin_reconciliation');
    let paymentReference = ppOrderId || cfOrderId || 'ADMIN_MANUAL';
    let gatewayVerified = false;

    if (isAdminReconciliation) {
      const authHeader = request.headers.get('Authorization') || request.headers.get('authorization') || '';
      const token = authHeader.replace(/^Bearer\s+/i, '').trim();
      if (!token || !supabase?.auth?.getUser) {
        return Response.json({ status: 'error', code: 'UNAUTHORIZED', message: 'Admin authentication required.' }, { status: 401, headers: corsHeaders });
      }
      const { data: { user: authUser } = {}, error: userErr } = await supabase.auth.getUser(token);
      if (userErr || !authUser?.email) {
        return Response.json({ status: 'error', code: 'UNAUTHORIZED', message: 'Invalid or expired admin token.' }, { status: 401, headers: corsHeaders });
      }
      const adminEmails = String(process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
      let isAdmin = adminEmails.includes(authUser.email.trim().toLowerCase());
      if (!isAdmin) {
        const { data: prof } = await supabase.from('profiles').select('role').eq('id', authUser.id).maybeSingle();
        if (prof?.role === 'admin') isAdmin = true;
      }
      if (!isAdmin) {
        return Response.json({ status: 'error', code: 'FORBIDDEN', message: 'Admin privileges required.' }, { status: 403, headers: corsHeaders });
      }
      paymentMethod = 'admin_reconciliation';
      paymentReference = `ADMIN_${authUser.email.split('@')[0]}`;
      gatewayVerified = true;
    }

    // 1. Verify with PhonePe if pp_order_id is provided
    if (!gatewayVerified && (ppOrderId || gateway === 'phonepe')) {
      const pp = getPhonePeConfig();
      if (!pp.clientId || !pp.clientSecret || !ppOrderId) {
        return Response.json({ status: 'error', message: 'PhonePe verification unavailable.' }, { status: 500, headers: corsHeaders });
      }
      const status = await fetchOrderStatus(pp, ppOrderId);
      if (status.ok && status.data?.state === 'COMPLETED') {
        const metaOrderId = status.data?.metaInfo?.udf1;
        const cleanTargetId = String(targetOrder.id || '').replace(/-/g, '').slice(0, 12);
        if (metaOrderId && metaOrderId !== targetOrder.id && (!cleanTargetId || !ppOrderId.includes(cleanTargetId))) {
          return Response.json({ status: 'error', message: 'Payment reference does not match order.' }, { status: 400, headers: corsHeaders });
        }
        const paidInr = Number(status.data?.amount) / 100;
        if (expectedAmountInr > 0 && Number.isFinite(paidInr) && Math.abs(expectedAmountInr - paidInr) > 0.01) {
          return Response.json({ status: 'error', code: 'AMOUNT_MISMATCH', message: 'Paid amount does not match order total.' }, { status: 409, headers: corsHeaders });
        }
        paymentMethod = 'phonepe';
        paymentReference = status.data?.paymentDetails?.[0]?.transactionId || ppOrderId;
        gatewayVerified = true;
      } else if (status.data?.state === 'PENDING') {
        return Response.json({
          status: 'pending',
          message: 'PhonePe payment is still processing.',
        }, { status: 202, headers: corsHeaders });
      } else {
        return Response.json({
          status: 'failed',
          message: 'PhonePe payment failed or was not completed.',
        }, { status: 400, headers: corsHeaders });
      }
    }

    // 2. Verify with Cashfree if cf_order_id is provided
    if (!gatewayVerified && (cfOrderId || gateway === 'cashfree')) {
      const cf = getCashfreeConfig();
      if (!cf.appId || !cf.secretKey || !cfOrderId) {
        return Response.json({ status: 'error', message: 'Cashfree verification unavailable.' }, { status: 500, headers: corsHeaders });
      }
      const cfRes = await fetch(`${cf.baseUrl}/orders/${encodeURIComponent(cfOrderId)}`, {
        method: 'GET',
        headers: {
          'x-client-id': cf.appId,
          'x-client-secret': cf.secretKey,
          'x-api-version': cf.apiVersion,
        },
      });
      const cfData = await cfRes.json();
      if (cfRes.ok && cfData?.order_status === 'PAID') {
        const tagOrderId = cfData?.order_tags?.order_id;
        const cleanTargetId = String(targetOrder.id || '').replace(/-/g, '').slice(0, 12);
        if (tagOrderId && tagOrderId !== targetOrder.id && (!cleanTargetId || !cfOrderId.includes(cleanTargetId))) {
          return Response.json({ status: 'error', message: 'Payment reference does not match order.' }, { status: 400, headers: corsHeaders });
        }
        const paidInr = Number(cfData?.order_amount);
        if (expectedAmountInr > 0 && Number.isFinite(paidInr) && Math.abs(expectedAmountInr - paidInr) > 0.01) {
          return Response.json({ status: 'error', code: 'AMOUNT_MISMATCH', message: 'Paid amount does not match order total.' }, { status: 409, headers: corsHeaders });
        }
        paymentMethod = 'cashfree';
        paymentReference = cfOrderId;
        gatewayVerified = true;
      } else if (cfData?.order_status === 'ACTIVE') {
        return Response.json({
          status: 'pending',
          message: 'Cashfree payment is still pending.',
        }, { status: 202, headers: corsHeaders });
      } else {
        return Response.json({
          status: 'failed',
          message: 'Cashfree payment failed or was cancelled.',
        }, { status: 400, headers: corsHeaders });
      }
    }

    if (!gatewayVerified) {
      return Response.json({
        status: 'error',
        code: 'PAYMENT_NOT_VERIFIED',
        message: 'Payment could not be verified with the payment gateway.',
      }, { status: 402, headers: corsHeaders });
    }

    let updatedOrder = null;

    if (apiOrd) {
      const paymentNote = `[Wholesale Payment Received: Verified via ${paymentMethod} (Ref: ${paymentReference}) on ${new Date().toISOString()}]`;
      const { data: updatedApiOrd, error: updateErr } = await supabase
        .from('api_orders')
        .update({
          status: 'payment_received',
          shipping_notes: `${apiOrd.shipping_notes ? `${apiOrd.shipping_notes} | ` : ''}${paymentNote}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', apiOrd.id)
        .select()
        .single();

      if (!updateErr && updatedApiOrd) {
        updatedOrder = updatedApiOrd;
      }
    }

    if (ord) {
      const paymentNote = `\n[Wholesale Payment Received: Verified via ${paymentMethod} (Ref: ${paymentReference}) on ${new Date().toISOString()}]`;
      const { data: updatedOrd } = await supabase
        .from('orders')
        .update({
          status: 'payment_received',
          payment_method: paymentMethod,
          message: `${ord.message || ''}${paymentNote}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', ord.id)
        .select()
        .single();

      if (!updatedOrder && updatedOrd) {
        updatedOrder = updatedOrd;
      }
    }

    if (!updatedOrder) {
      return Response.json({
        status: 'error',
        code: 'ORDER_NOT_FOUND',
        message: `Order '${orderId}' was not found in the database.`,
      }, { status: 404, headers: corsHeaders });
    }

    return Response.json({
      status: 'success',
      order_id: updatedOrder.id,
      order_number: updatedOrder.order_number || null,
      order_status: 'payment_received',
      payment_status: 'paid',
      status_label: 'Payment Received / In QC',
      payment_reference: paymentReference,
      message: 'Payment verified successfully. Order status updated to Payment Received and forwarded to Varanasi fulfillment queue.',
    }, { status: 200, headers: corsHeaders });
  } catch (err) {
    console.error('[developerApi verify-order-payment] Error:', err);
    return Response.json({
      status: 'error',
      code: 'INTERNAL_ERROR',
      message: err.message || 'Failed to verify order payment',
    }, { status: 500, headers: corsHeaders });
  }
}

/**
 * Main POST router for /api/v1/* and /api/developer/*
 */
export async function handleDeveloperApiPost(request, pathSegments) {
  const supabase = await getSupabase();
  if (!supabase) {
    return Response.json({ status: 'error', code: 'DATABASE_ERROR', message: 'Database unconfigured' }, { status: 500, headers: defaultCorsHeaders });
  }

  const rawEndpoint = pathSegments[1] || '';
  const endpoint = rawEndpoint.replace(/\.json$/i, '');

  // 0. Public or Session-Based Order Payment Verification & Initiation (invoked from order tracking payment link)
  if (endpoint === 'initiate-order-payment' || endpoint === 'pay-order' || endpoint === 'initiate-payment') {
    return handleInitiateOrderPayment(request, supabase, defaultCorsHeaders);
  }
  if (endpoint === 'verify-order-payment') {
    return handleVerifyOrderPayment(request, supabase, defaultCorsHeaders);
  }

  // 0b. Onboarding, Key Reveal/Regeneration, Vaulting & Subscription for Authenticated Users (Session Auth)
  if (endpoint === 'request-access') {
    return handleRequestDeveloperAccess(request, supabase);
  }
  if (endpoint === 'regenerate-key') {
    return handleRegenerateApiKey(request, supabase);
  }
  if (endpoint === 'reveal-key') {
    return handleRevealApiKey(request, supabase);
  }
  if (endpoint === 'vault-key') {
    return handleVaultApiKey(request, supabase);
  }
  if (endpoint === 'subscribe' || endpoint === 'create-subscription-order') {
    return handleCreateSubscriptionOrder(request, supabase);
  }
  if (endpoint === 'verify-subscription') {
    return handleVerifySubscription(request, supabase);
  }
  if (endpoint === 'send-renewal-reminders' || endpoint === 'cron-renewal-reminders') {
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get('authorization') || '';
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return Response.json({ status: 'error', code: 'UNAUTHORIZED', message: 'Valid cron secret required.' }, { status: 401, headers: defaultCorsHeaders });
    }
    const result = await checkAndSendRenewalReminders(supabase);
    return Response.json({ status: 'success', result }, { headers: defaultCorsHeaders });
  }

  // 1. Authenticate Request via API Key
  const auth = await authenticateApiKey(request, supabase);
  if (!auth.authenticated) {
    return Response.json({ status: 'error', code: auth.code || 'UNAUTHORIZED', message: auth.error }, { status: auth.status, headers: defaultCorsHeaders });
  }

  const cors = getCorsHeaders(request, auth.keyRecord?.client_website);
  const isSandbox = isSandboxKey(auth.keyRecord);
  const envHeaders = getEnvironmentHeaders(auth.keyRecord);

  // 2. Route: POST /api/v1/orders (Automated Reseller Order Placement & Payment Verification)
  if (endpoint === 'orders' || endpoint === 'order') {
    // 2a. Payment Verification Subroute: POST /api/v1/orders/verify-payment or POST /api/v1/orders/pay
    if (pathSegments[2] === 'verify-payment') {
      return handleVerifyOrderPayment(request, supabase, cors);
    }
    if (pathSegments[2] === 'initiate-payment' || pathSegments[2] === 'pay') {
      return handleInitiateOrderPayment(request, supabase, cors);
    }

    // Backend enforcement of Admin-Controlled Order API Access Toggle
    if (!auth.keyRecord.orders_enabled) {
      return Response.json({
        status: 'error',
        code: 'FORBIDDEN',
        message: 'Order API access is not enabled for this API key.',
      }, { status: 403, headers: { ...cors, ...envHeaders } });
    }

    try {
      const body = await request.json();
      const {
        reseller_order_id,
        customer,
        shipping_address,
        sender,
        items,
        shipping_notes,
        packing_preference,
        platform,
      } = body || {};

      // Support 'shipping_address', 'customer', or native Shopify/WooCommerce webhook structure
      const rawShip = shipping_address || body?.shipping_address || body?.billing_address || {};
      const rawCust = customer || body?.customer || {};

      const customerName = (
        rawShip.name ||
        [rawShip.first_name, rawShip.last_name].filter(Boolean).join(' ') ||
        rawCust.name ||
        [rawCust.first_name, rawCust.last_name].filter(Boolean).join(' ') ||
        ''
      ).trim();

      // Preserve full international dial codes (e.g. +1..., +44..., +971...) without truncating
      const customerPhone = (
        rawShip.phone ||
        rawCust.phone ||
        body?.phone ||
        rawShip.mobile ||
        rawCust.mobile ||
        ''
      ).trim();

      const customerPincode = (
        rawShip.pincode ||
        rawShip.zip ||
        rawShip.postal_code ||
        rawShip.postcode ||
        rawCust.pincode ||
        rawCust.zip ||
        rawCust.postal_code ||
        rawCust.postcode ||
        ''
      ).trim();

      const recipientAddress = extractCombinedAddress(rawShip, rawCust);
      const recipientCity = (rawShip.city || rawCust.city || '').trim();
      const recipientState = (rawShip.state || rawShip.province || rawShip.state_code || rawCust.state || rawCust.province || '').trim();
      const recipientEmail = (
        rawCust.email ||
        rawShip.email ||
        body?.email ||
        body?.contact_email ||
        ''
      ).trim().toLowerCase();

      const {
        recipientCountryCode: initialCountryCode,
        recipientCountry: initialCountryName,
        isInternational,
      } = extractCountryDetails(rawShip, rawCust, body);

      const orderCurrency = (
        String(
          body?.order_currency ||
          body?.currency ||
          body?.presentment_currency ||
          rawCust.currency ||
          'INR'
        ).trim().toUpperCase() || 'INR'
      );

      const shopifyShippingLinesTotal = Array.isArray(body?.shipping_lines)
        ? body.shipping_lines.reduce((acc, sl) => acc + (Number(sl?.price || sl?.discounted_price || 0) || 0), 0)
        : 0;
      const customerShippingAmount = Number(
        body?.customer_shipping_amount ??
        body?.customer_shipping_total ??
        body?.shipping_total ??
        body?.shipping_amount ??
        body?.total_shipping_price_set?.shop_money?.amount ??
        shopifyShippingLinesTotal ??
        0
      ) || 0;
      const customerShippingMethod = String(
        body?.customer_shipping_method ||
        body?.shipping_method ||
        (Array.isArray(body?.shipping_lines) && body.shipping_lines[0]?.title) ||
        ''
      ).trim() || null;

      const paymentType = String(body?.payment_type || body?.payment_mode || '').toLowerCase();
      const paymentMethodStr = String(body?.payment_method || '').toLowerCase();
      const gatewayStr = String(body?.gateway || '').toLowerCase();
      const isCod = (
        paymentType === 'cod' ||
        paymentType === 'cash_on_delivery' ||
        paymentMethodStr === 'cod' ||
        paymentMethodStr === 'cash_on_delivery' ||
        gatewayStr.includes('cod') ||
        gatewayStr.includes('cash on delivery') ||
        gatewayStr.includes('cash_on_delivery')
      );

      // International orders must strictly be prepaid (COD blocked)
      if (isInternational && isCod) {
        return Response.json({
          status: 'error',
          code: 'COD_NOT_SUPPORTED_INTERNATIONAL',
          message: 'Cash on Delivery (COD) is not supported for international dropship orders. International orders must be prepaid.',
        }, { status: 400, headers: cors });
      }

      // Pincode is mandatory for India, optional for international (require address or city instead)
      if (!customerName || !customerPhone || (!isInternational && !customerPincode) || (isInternational && !recipientAddress && !recipientCity)) {
        return Response.json({
          status: 'error',
          code: 'INVALID_CUSTOMER_DETAILS',
          message: isInternational
            ? 'Missing customer details. Name, phone number, and street address or city are required for international delivery.'
            : 'Missing customer details. Name, phone number, and pincode/zip are required for delivery.',
        }, { status: 400, headers: cors });
      }

      // Support 'items', 'line_items' (Shopify), or 'order_items'
      const rawItems = items || body?.line_items || body?.order_items;
      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        return Response.json({
          status: 'error',
          code: 'EMPTY_ITEMS',
          message: 'Items array cannot be empty. Please specify at least one product SKU and quantity.',
        }, { status: 400, headers: cors });
      }

      // Fetch catalog for SKU validation and item metadata enrichment (title, images, price)
      let catalogList = [];
      try {
        catalogList = await getCachedCatalogProducts(supabase);
      } catch (e) {
        console.warn('Failed to load catalog for order enrichment:', e);
      }

      if (!Array.isArray(catalogList) || catalogList.length === 0) {
        return Response.json({
          status: 'error',
          code: 'CATALOG_UNAVAILABLE',
          message: 'Product catalog is temporarily unavailable for order validation.',
        }, { status: 503, headers: cors });
      }

      const isShopify = Boolean(
        body?.line_items ||
        platform === 'shopify' ||
        request.headers.get('x-shopify-topic') ||
        request.headers.get('x-shopify-shop-domain')
      );
      const isStorefrontPlugin = isShopify || platform === 'woocommerce';

      // Hard wholesale isolation for ALL POST /api/v1/orders branches (including Shopify/WooCommerce plugin requests)
      const requestedOrderSkus = new Set();
      for (const item of rawItems) {
        const skuVal = String(item?.sku || item?.product_id || item?.code || item?.variant_code || item?.id || '').trim();
        if (!skuVal) continue;
        const skuLower = skuVal.toLowerCase();
        const baseSku = skuLower.includes('-') ? skuLower.split('-')[0].trim() : skuLower;
        requestedOrderSkus.add(skuVal);
        if (baseSku && baseSku !== skuLower) requestedOrderSkus.add(baseSku);

        // If a wholesale product somehow exists in catalogList or payload itself, reject immediately
        if (isWholesaleProduct(item)) {
          return Response.json({
            status: 'error',
            code: 'UNAUTHORIZED_PRODUCT',
            message: `Product SKU '${skuVal}' is a wholesale-only item and is not authorized for Developer API orders.`,
          }, { status: 403, headers: { ...cors, ...envHeaders } });
        }

        const matchedInCatalog = (catalogList || []).find((p) => {
          const pId = String(p?.id || '').trim().toLowerCase();
          const pGroup = String(p?.groupKey || '').trim().toLowerCase();
          if (pId === skuLower || pGroup === skuLower || pId === baseSku || pGroup === baseSku) return true;
          return Array.isArray(p?.variants) && p.variants.some((v) => String(v?.code || '').trim().toLowerCase() === skuLower);
        });
        if (matchedInCatalog && isWholesaleProduct(matchedInCatalog)) {
          return Response.json({
            status: 'error',
            code: 'UNAUTHORIZED_PRODUCT',
            message: `Product SKU '${skuVal}' is a wholesale-only item and is not authorized for Developer API orders.`,
          }, { status: 403, headers: { ...cors, ...envHeaders } });
        }
      }

      // Check Supabase for any SKU absent from retail catalogList (since catalogList excludes wholesale by default)
      const retailMatchedKeys = new Set();
      (catalogList || []).forEach((p) => {
        if (!p || isWholesaleProduct(p)) return;
        if (p.id) retailMatchedKeys.add(String(p.id).trim().toLowerCase());
        if (p.groupKey) retailMatchedKeys.add(String(p.groupKey).trim().toLowerCase());
        if (p.sku) retailMatchedKeys.add(String(p.sku).trim().toLowerCase());
        if (Array.isArray(p.variants)) {
          p.variants.forEach((v) => {
            if (v?.code) retailMatchedKeys.add(String(v.code).trim().toLowerCase());
            if (v?.sku) retailMatchedKeys.add(String(v.sku).trim().toLowerCase());
          });
        }
      });
      const unresolvedSkus = Array.from(requestedOrderSkus).filter(
        (s) => !retailMatchedKeys.has(s.toLowerCase()) && isSafeFilterId(s)
      );
      if (unresolvedSkus.length > 0 && typeof supabase?.from === 'function') {
        try {
          const safeList = unresolvedSkus.slice(0, 50).map((s) => `"${s.replace(/"/g, '')}"`).join(',');
          const { data: wholesaleHits } = await supabase
            .from('products')
            .select('id, legacy_id, sku, category, category_slug')
            .or(`legacy_id.in.(${safeList}),sku.in.(${safeList})`);
          const wholesaleHit = (Array.isArray(wholesaleHits) ? wholesaleHits : []).find((row) => isWholesaleProduct(row));
          if (wholesaleHit) {
            return Response.json({
              status: 'error',
              code: 'UNAUTHORIZED_PRODUCT',
              message: `Product SKU '${wholesaleHit.legacy_id || wholesaleHit.sku || wholesaleHit.id}' is a wholesale-only item and is not authorized for Developer API orders.`,
            }, { status: 403, headers: { ...cors, ...envHeaders } });
          }
        } catch {
          // Ignore lookup errors on mock clients; retail catalog matching still blocks unknown SKUs below
        }
      }

      // Enforce product authorization boundary: ensure all requested SKUs are authorized for this API key
      const isCurated = auth.keyRecord?.catalog_mode === 'curated' || (Array.isArray(auth.keyRecord?.selected_skus) && auth.keyRecord.selected_skus.length > 0);
      const isRestrictedCatalog = isCurated || isSandbox;
      let authorizedSkuSet = null;
      if (isRestrictedCatalog) {
        const authorizedProducts = getAuthorizedProducts(catalogList, auth.keyRecord);
        authorizedSkuSet = new Set(authorizedProducts.map(p => String(p.id || p.groupKey || '').trim().toLowerCase()));
        authorizedProducts.forEach((p) => {
          if (Array.isArray(p.variants)) {
            p.variants.forEach((v) => {
              if (v.code) authorizedSkuSet.add(String(v.code).trim().toLowerCase());
            });
          }
        });

        // For direct manual API calls, strictly reject unauthorized products
        if (!isStorefrontPlugin) {
          for (const item of rawItems) {
            const itemSku = String(item.sku || item.product_id || item.code || item.variant_code || item.id || '').trim().toLowerCase();
            const baseSku = itemSku.includes('-') ? itemSku.split('-')[0].trim() : itemSku;
            if (!authorizedSkuSet.has(itemSku) && !authorizedSkuSet.has(baseSku)) {
              return Response.json({
                status: 'error',
                code: 'UNAUTHORIZED_PRODUCT',
                message: isSandbox
                  ? `Product SKU '${item.sku || item.product_id || item.id}' is not in your Sandbox sample catalog (only 1 sample product per category is enabled in Sandbox).`
                  : `Product SKU '${item.sku || item.product_id || item.id}' is not authorized for this account.`,
              }, { status: 403, headers: { ...cors, ...envHeaders } });
            }
          }
        }
      }

      // Normalize items array with full catalog metadata
      const candidateItems = rawItems.map((item) => {
        const sku = String(item.sku || item.product_id || item.code || item.variant_code || item.id || '').trim();
        const skuLower = sku.toLowerCase();
        const baseSku = skuLower.includes('-') ? skuLower.split('-')[0].trim() : skuLower;
        const itemColor = String(item.color || item.variant_title || item.title || '').trim();
        const itemColorLower = itemColor.toLowerCase();

        // In curated or sandbox catalog mode, ensure this SKU is in the reseller's authorized list
        if (isRestrictedCatalog && authorizedSkuSet) {
          if (!authorizedSkuSet.has(skuLower) && !authorizedSkuSet.has(baseSku)) {
            return null;
          }
        }

        // 1. Match in catalog (exact match first, then base SKU fallback)
        let matchedProduct = (catalogList || []).find(p => {
          const pId = String(p.id || '').toLowerCase();
          const pGroup = String(p.groupKey || '').toLowerCase();
          if (pId === skuLower || pGroup === skuLower) return true;
          if (p.variants && p.variants.some(v => String(v.code || '').toLowerCase() === skuLower)) return true;
          return false;
        });

        if (!matchedProduct && baseSku) {
          matchedProduct = (catalogList || []).find(p => {
            const pId = String(p.id || '').toLowerCase();
            const pGroup = String(p.groupKey || '').toLowerCase();
            return pId === baseSku || pGroup === baseSku;
          });
        }

        if (!matchedProduct) {
          return null; // Not a Weave 365 product
        }

        // 2. Resolve matched variant / color
        let matchedVariant = null;
        if (matchedProduct?.variants && matchedProduct.variants.length > 0) {
          matchedVariant = matchedProduct.variants.find(v => String(v.code || '').toLowerCase() === skuLower);

          if (!matchedVariant && itemColorLower) {
            matchedVariant = matchedProduct.variants.find(v =>
              String(v.color || v.colorName || '').toLowerCase() === itemColorLower
            );
          }

          if (!matchedVariant && itemColorLower && Array.isArray(matchedProduct.colorOptions)) {
            const colorOption = matchedProduct.colorOptions.find(c =>
              String(c.name || '').toLowerCase() === itemColorLower
            );
            if (colorOption) {
              matchedVariant = {
                color: colorOption.name,
                image: colorOption.image,
              };
            }
          }

          if (!matchedVariant) {
            matchedVariant = matchedProduct.variants[0];
          }
        }

        const colorName = itemColor || matchedVariant?.color || matchedVariant?.colorName || matchedProduct?.colorOptions?.[0]?.name || 'Standard';

        let imageSrc = item.image || item.image_url || '';
        if (!imageSrc && matchedProduct) {
          if (colorName && matchedProduct.colorOptions) {
            const matchedColorOpt = matchedProduct.colorOptions.find(c => String(c.name || '').toLowerCase() === colorName.toLowerCase());
            if (matchedColorOpt?.image) imageSrc = matchedColorOpt.image;
          }
          if (!imageSrc && matchedProduct.colorImages && matchedProduct.colorImages[colorName]) {
            imageSrc = matchedProduct.colorImages[colorName];
          }
          if (!imageSrc) {
            imageSrc = matchedVariant?.image || matchedVariant?.images?.[0] || matchedProduct.images?.[0] || '';
          }
        }

        // 1. Reseller B2R price from Weave 365 catalog (what reseller owes Weave 365 - B2B bulk price is strictly excluded)
        let wholesalePrice = 0;
        if (matchedVariant || matchedProduct) {
          const prices = matchedVariant?.prices || matchedProduct?.variants?.[0]?.prices || {};
          wholesalePrice = Number(
            prices.b2r ||
            matchedProduct?.reseller_price ||
            matchedProduct?.resellerPrice ||
            (prices.single ? prices.single : 0) ||
            matchedVariant?.price ||
            matchedProduct?.price ||
            0
          );
        }

        if (!wholesalePrice || wholesalePrice <= 0) {
          return null;
        }

        // 2. Selling price / Retail price charged to end customer (what appears on courier slip & invoice)
        const customerItemPrice = Number(
          item.selling_price ||
          item.customer_price ||
          item.retail_price ||
          item.custom_billed_price ||
          item.price ||
          0
        );
        const finalSellingPrice = customerItemPrice > 0 ? customerItemPrice : (wholesalePrice || 0);

        const productTitle = item.product_title || matchedProduct?.title || matchedProduct?.name || 'Handloom Banarasi Saree';

        // Weight per item in grams (default 1200g = 1.2kg, matching CheckoutPage.jsx)
        const rawItemGrams = matchedVariant?.weight_grams ?? matchedProduct?.weight_grams;
        const rawItemWeight = matchedVariant?.weight ?? matchedProduct?.weight;
        let itemWeightGrams = 1200;
        if (rawItemGrams !== undefined && rawItemGrams !== null && rawItemGrams !== '' && !isNaN(Number(rawItemGrams)) && Number(rawItemGrams) > 0) {
          itemWeightGrams = Math.round(Number(rawItemGrams));
        } else if (rawItemWeight !== undefined && rawItemWeight !== null && rawItemWeight !== '' && !isNaN(Number(rawItemWeight)) && Number(rawItemWeight) > 0) {
          const numWeight = Number(rawItemWeight);
          itemWeightGrams = Math.round(numWeight > 20 ? numWeight : numWeight * 1000);
        }

        return {
          sku: sku,
          variant_code: matchedVariant?.code || sku,
          product_id: matchedProduct?.id || baseSku || sku,
          product_title: productTitle,
          color: colorName,
          quantity: Math.max(1, parseInt(item.quantity || 1, 10)),
          wholesale_price: wholesalePrice,
          selling_price: finalSellingPrice,
          custom_billed_price: finalSellingPrice,
          dropship_billed_price: finalSellingPrice,
          price: wholesalePrice,
          unit_price: wholesalePrice,
          weight_grams: itemWeightGrams,
          image: imageSrc || undefined,
        };
      });

      // Filter out non-Weave 365 items
      const validWeaveItems = candidateItems.filter(Boolean);

      // Handle Case A: Zero Weave 365 items found in this order
      if (validWeaveItems.length === 0) {
        if (isStorefrontPlugin) {
          const resolvedResellerOrderId = String(reseller_order_id || body?.order_number || body?.name || body?.id || '').trim() || null;
          return Response.json({
            status: 'ignored',
            code: 'NO_WEAVE365_ITEMS',
            message: 'Order contains no Weave 365 products. Ignored successfully without creating an invoice.',
            reseller_order_id: resolvedResellerOrderId,
          }, { status: 200, headers: cors });
        }

        const firstInvalid = candidateItems.find((it) => !it) ? rawItems[0] : null;
        return Response.json({
          status: 'error',
          code: 'INVALID_PRODUCT_SKU',
          message: `Unknown or unpriced product SKU '${firstInvalid?.sku || firstInvalid?.id || 'unknown'}'.`,
        }, { status: 400, headers: cors });
      }

      // Handle Case B: Direct non-storefront API calls that supplied unknown SKUs alongside valid ones
      if (!isStorefrontPlugin && validWeaveItems.length < rawItems.length) {
        return Response.json({
          status: 'error',
          code: 'INVALID_PRODUCT_SKU',
          message: 'One or more product SKUs in your order do not match valid Weave 365 catalog products.',
        }, { status: 400, headers: cors });
      }

      const isMixedOrder = validWeaveItems.length < rawItems.length;
      const normalizedItems = validWeaveItems;

      // Compute weight strictly for normalizedItems (excluding third-party items in mixed carts)
      const totalGrams = calculateWeaveItemsWeightGrams(normalizedItems);
      const billedWeightKg = Math.max(1, Math.ceil(totalGrams / 1000));

      // Compute total wholesale amount vs total retail customer amount for Weave 365 products
      const totalWholesaleAmount = normalizedItems.reduce((acc, it) => acc + ((Number(it.wholesale_price) || 0) * (it.quantity || 1)), 0);
      const calculatedRetailTotal = normalizedItems.reduce((acc, it) => acc + ((Number(it.selling_price) || 0) * (it.quantity || 1)), 0);

      // For mixed orders, customerOrderAmount MUST be strictly the retail total of the Weave 365 items
      const customerOrderAmount = isMixedOrder
        ? calculatedRetailTotal
        : Number(
            body?.customer_price ||
            body?.customer_selling_price ||
            body?.selling_price ||
            body?.retail_price ||
            body?.billed_price ||
            body?.custom_billed_price ||
            body?.total_customer_price ||
            body?.customer_order_total ||
            calculatedRetailTotal ||
            totalWholesaleAmount
          );

      const codAmountToCollect = isCod ? (isMixedOrder ? calculatedRetailTotal : Number(body?.cod_amount || customerOrderAmount)) : 0;
      const resellerProfitMargin = orderCurrency === 'INR' ? Math.max(0, customerOrderAmount - totalWholesaleAmount) : 0;

      // Check Real-Time Stock Availability for ordered items directly from products & product_variants
      const checkIds = Array.from(
        new Set(
          normalizedItems
            .flatMap((it) => [it.sku, it.product_id])
            .map((v) => String(v || '').trim())
            .filter(Boolean)
        )
      );
      const checkedProducts = checkIds.length > 0
        ? await fetchProductsByIdentifiers(supabase, checkIds, { includeArchived: true, includeCost: false })
        : [];
      const outOfStockItems = [];

      for (const item of normalizedItems) {
        const itemSkuLower = String(item.sku || '').toLowerCase();
        const itemProdLower = String(item.product_id || '').toLowerCase();
        const matched = checkedProducts.find((p) => {
          const pId = String(p.id || '').toLowerCase();
          const pSku = String(p.sku || '').toLowerCase();
          return (itemProdLower && (pId === itemProdLower || pSku === itemProdLower)) ||
            (itemSkuLower && (pId === itemSkuLower || pSku === itemSkuLower)) ||
            (Array.isArray(p.variants) && p.variants.some((v) => String(v.code || '').toLowerCase() === itemSkuLower));
        });
        if (matched && (matched.isOutOfStock || matched.isArchived || matched.stockStatusOverride === 'out-of-stock')) {
          outOfStockItems.push({ sku: item.sku, reason: 'Out of stock in warehouse' });
        }
      }

      if (outOfStockItems.length > 0) {
        return Response.json({
          status: 'error',
          code: 'STOCK_UNAVAILABLE',
          message: 'One or more items in your order are currently out of stock.',
          unavailable_items: outOfStockItems,
        }, { status: 409, headers: cors });
      }

      const resolvedResellerOrderId = String(reseller_order_id || body?.order_number || body?.name || body?.id || '').trim() || null;

      // Idempotency / Deduplication: Prevent duplicate orders from webhook retries (skipped in Sandbox so testers can replay payloads)
      if (resolvedResellerOrderId && !isSandbox) {
        try {
          const cleanResellerId = resolvedResellerOrderId.replace(/^#/, '');
          const idVariants = Array.from(new Set([resolvedResellerOrderId, cleanResellerId, `#${cleanResellerId}`]));
          let existingCheck = supabase
            .from('api_orders')
            .select('*')
            .in('reseller_order_id', idVariants);

          if (auth.keyRecord?.id) {
            existingCheck = existingCheck.eq('api_key_id', auth.keyRecord.id);
          } else if (auth.keyRecord?.user_id) {
            existingCheck = existingCheck.eq('user_id', auth.keyRecord.user_id);
          }

          const { data: existingOrder } = await existingCheck.maybeSingle();

          if (existingOrder) {
            const requestOrigin = request.headers.get('origin');
            const requestHost = request.headers.get('host');
            let siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com';
            if (requestOrigin && (requestOrigin.includes('localhost') || requestOrigin.includes('127.0.0.1'))) {
              siteUrl = requestOrigin;
            } else if (requestHost && (requestHost.includes('localhost') || requestHost.includes('127.0.0.1'))) {
              siteUrl = `http://${requestHost}`;
            }

            const existingStatus = String(existingOrder.status || 'payment_pending').toLowerCase();
            const isExistingPaid = ['paid', 'payment_received', 'order_confirmed', 'in_process', 'shipped', 'verified', 'processing', 'dispatched', 'delivered'].includes(existingStatus);
            const isExistingAwaitingQuote = existingStatus === 'awaiting_shipping_quote';

            return Response.json({
              status: 'success',
              order_id: existingOrder.id,
              order_number: existingOrder.order_number || null,
              reseller_order_id: existingOrder.reseller_order_id,
              order_status: existingOrder.status,
              payment_status: isExistingPaid ? 'paid' : (isExistingAwaitingQuote ? 'awaiting_quote' : 'pending'),
              payment_link: (isExistingPaid || isExistingAwaitingQuote) ? null : `${siteUrl}/order-tracking/${existingOrder.id}?pay=1`,
              is_duplicate: true,
              message: `Order #${resolvedResellerOrderId} was already received and processed. Duplicate webhook ignored safely.`,
              order: existingOrder,
            }, { status: 200, headers: cors });
          }
        } catch (dupErr) {
          console.warn('[developerApi POST /orders] Deduplication check warning:', dupErr);
        }
      }

      // Compute country-wise international shipping strictly in INR
      let recipientCountryCode = initialCountryCode;
      let recipientCountry = initialCountryName;
      let shippingFeeInr = 0;
      let shippingPartner = null;
      let shippingZone = null;
      let effectiveBilledWeightKg = billedWeightKg;
      let awaitingQuote = false;
      let orderStatus = 'payment_pending';
      const requestedShippingPartner = String(body?.shipping_partner || body?.shippingPartner || '').trim() || null;

      if (isInternational) {
        let partners = [];
        let hasConfiguredPartners = false;
        if (Array.isArray(_mockPartnersForTesting)) {
          partners = _mockPartnersForTesting;
          hasConfiguredPartners = true;
        } else {
          const loaded = await loadShippingPartnersFromSupabase(supabase, {
            fallbackToSeed: false,
            activeOnly: true,
          });
          partners = loaded.partners;
          hasConfiguredPartners = loaded.hasConfiguredPartners;
        }

        if (!hasConfiguredPartners && !requestedShippingPartner) {
          const countryConfigs = await fetchCountryPricingConfigs(supabase);
          const matchedCountryConfig = resolveCountryShippingConfig(countryConfigs, initialCountryCode, initialCountryName);
          recipientCountryCode = initialCountryCode || matchedCountryConfig?.code || '';
          recipientCountry = initialCountryName || matchedCountryConfig?.name || recipientCountryCode || 'International Destination';

          if (!matchedCountryConfig || matchedCountryConfig.enabled === false || !(matchedCountryConfig.shippingRate > 0)) {
            awaitingQuote = true;
            orderStatus = 'awaiting_shipping_quote';
            shippingFeeInr = 0;
          } else {
            awaitingQuote = false;
            orderStatus = 'payment_pending';
            shippingFeeInr = matchedCountryConfig.shippingUnit === 'g'
              ? Math.round(totalGrams * matchedCountryConfig.shippingRate)
              : Math.round(billedWeightKg * matchedCountryConfig.shippingRate);
          }
        } else {
          const effectivePartners = hasConfiguredPartners
            ? partners
            : getDefaultShippingPartners().filter((p) => p.enabled !== false);
          const quoteRes = calculateInternationalShippingQuotes({
            countryCode: initialCountryCode,
            countryName: initialCountryName,
            totalGrams,
            partners: effectivePartners,
            shippingPartner: requestedShippingPartner,
          });
          recipientCountryCode = quoteRes.countryCode || initialCountryCode || '';
          recipientCountry = quoteRes.countryName || initialCountryName || recipientCountryCode || 'International Destination';
          effectiveBilledWeightKg = quoteRes.billedSlabKg || billedWeightKg;

          if (requestedShippingPartner && !quoteRes.requestedPartnerValid) {
            return Response.json({
              status: 'error',
              code: 'INVALID_SHIPPING_PARTNER',
              message: `Courier partner '${requestedShippingPartner}' is unavailable or does not quote ${recipientCountry} at ${effectiveBilledWeightKg} kg.`,
            }, { status: 400, headers: cors });
          }

          if (quoteRes.awaitingQuote || !quoteRes.selectedQuote || !(quoteRes.selectedQuote.finalRateInr > 0)) {
            awaitingQuote = true;
            orderStatus = 'awaiting_shipping_quote';
            shippingFeeInr = 0;
          } else {
            const chosen = quoteRes.selectedQuote;
            awaitingQuote = false;
            orderStatus = 'payment_pending';
            shippingFeeInr = chosen.finalRateInr;
            shippingPartner = chosen.partnerName;
            shippingZone = chosen.zoneKey;
          }
        }
      } else {
        recipientCountryCode = 'IN';
        recipientCountry = initialCountryName || 'India';
        shippingFeeInr = 0;
        awaitingQuote = false;
        orderStatus = 'payment_pending';
      }

      const totalPayableInr = totalWholesaleAmount + shippingFeeInr;
      const countryDisplay = recipientCountry || recipientCountryCode || (isInternational ? 'International Destination' : 'India');

      const resolvedPlatform = platform || (isShopify ? 'shopify' : 'api');
      const platformLabel = resolvedPlatform === 'woocommerce' ? 'WooCommerce' : (resolvedPlatform === 'shopify' ? 'Shopify' : 'API');
      const filterNote = isMixedOrder ? `[${platformLabel} Multi-Vendor: ${normalizedItems.length} of ${rawItems.length} items fulfilled by Weave 365]` : '';
      const resolvedNotes = [shipping_notes || body?.note || body?.notes || '', filterNote].filter(Boolean).join(' | ');

      const addressBody = [recipientAddress, recipientCity, recipientState].filter(Boolean).join(', ');
      const pinPart = customerPincode ? (isInternational ? ` ${customerPincode}` : ` - PIN: ${customerPincode}`) : '';
      const fullAddressStr = `${addressBody}${pinPart}${countryDisplay ? `, ${countryDisplay}` : ''}`.replace(/^,\s*/, '');

      const senderName = sender?.name || auth.keyRecord.client_name || 'B2B Partner Store';
      const senderPhone = sender?.phone || '';

      const formattedRetailSlipValue = formatCustomerCurrency(customerOrderAmount, orderCurrency);
      const formattedCodValue = formatCustomerCurrency(codAmountToCollect, orderCurrency);
      const marginNote = orderCurrency === 'INR'
        ? ` Reseller Margin: ₹${resellerProfitMargin.toLocaleString('en-IN')}.`
        : '';
      const courierSlipSummary = `Billed Retail Price on Parcel Slip: ${formattedRetailSlipValue}. Payment Mode: ${isCod ? `COD (Collect ${formattedCodValue})` : 'PREPAID'}. Wholesale Due: ₹${totalWholesaleAmount.toLocaleString('en-IN')}.${marginNote}`;

      let intlShippingNote = '';
      if (isInternational) {
        const partnerTag = shippingPartner ? `, ${shippingPartner}${shippingZone ? ` - ${shippingZone}` : ''}` : '';
        intlShippingNote = awaitingQuote
          ? `Wholesale Subtotal: ₹${totalWholesaleAmount.toLocaleString('en-IN')} | International Shipping (${countryDisplay}, ${effectiveBilledWeightKg} kg): Pending Quote (Manual international shipping quote required before payment) | Total Payable (INR): Pending Quote`
          : `Wholesale Subtotal: ₹${totalWholesaleAmount.toLocaleString('en-IN')} | International Shipping (${countryDisplay}${partnerTag}, ${effectiveBilledWeightKg} kg): ₹${shippingFeeInr.toLocaleString('en-IN')} | Total Payable (INR): ₹${totalPayableInr.toLocaleString('en-IN')}`;
      }

      const finalShippingNotes = [resolvedNotes, courierSlipSummary, intlShippingNote].filter(Boolean).join(' | ');

      // Resolve reseller email to send the wholesale invoice & payment link
      let resellerEmail = (body?.reseller_email || body?.reseller?.email || sender?.email || '').trim().toLowerCase();
      if (!resellerEmail && auth.keyRecord?.user_id) {
        try {
          const { data: profile } = await supabase
            .from('profiles')
            .select('email, full_name, business_name')
            .eq('id', auth.keyRecord.user_id)
            .maybeSingle();
          if (profile?.email) {
            resellerEmail = profile.email.trim().toLowerCase();
          }
        } catch (e) {
          console.warn('Failed to resolve reseller profile email:', e);
        }
      }
      if (!resellerEmail || !resellerEmail.includes('@')) {
        resellerEmail = auth.keyRecord?.client_email || auth.keyRecord?.email || '';
      }

      const pricingResponse = {
        wholesale_subtotal_inr: totalWholesaleAmount,
        shipping_fee_inr: shippingFeeInr,
        total_payable_inr: totalPayableInr,
        billing_currency: 'INR',
        wholesale_amount: totalWholesaleAmount,
        customer_billed_price: customerOrderAmount,
        customer_currency: orderCurrency,
        reseller_margin: resellerProfitMargin,
        payment_mode: isCod ? 'COD' : 'PREPAID',
        cod_amount_to_collect: codAmountToCollect,
        currency: 'INR',
      };

      const completeCustomerResponse = {
        name: customerName,
        phone: customerPhone,
        email: recipientEmail || null,
        address: recipientAddress,
        full_address: fullAddressStr,
        city: recipientCity || null,
        state: recipientState || null,
        pincode: customerPincode || null,
        country: countryDisplay,
        country_code: recipientCountryCode || null,
      };

      // Sandbox Dry-Run Mode: Validate everything cleanly, never create real DB orders or dispatch invoices
      if (isSandbox) {
        const sandboxOrderId = `sandbox_ord_${crypto.randomUUID().slice(0, 8)}`;
        const sandboxOrderNumber = resolvedResellerOrderId
          ? `SANDBOX-${resolvedResellerOrderId}`
          : `SANDBOX-ORD-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

        return Response.json({
          status: 'success',
          sandbox: true,
          environment: 'sandbox',
          order_id: sandboxOrderId,
          order_number: sandboxOrderNumber,
          reseller_order_id: resolvedResellerOrderId,
          order_status: 'sandbox_simulated',
          payment_status: awaitingQuote ? 'awaiting_quote' : 'sandbox_simulated',
          payment_link: null,
          is_international: isInternational,
          destination_country: countryDisplay,
          destination_country_code: recipientCountryCode || null,
          shipping_partner: shippingPartner,
          shipping_zone: shippingZone,
          billed_weight_kg: effectiveBilledWeightKg,
          invoice_email_sent_to: null,
          email_dispatched: false,
          pricing: pricingResponse,
          items_filtered: isMixedOrder ? {
            total_order_items: rawItems.length,
            weave365_items_processed: normalizedItems.length,
          } : undefined,
          courier_slip: {
            sender_name: senderName,
            sender_phone: senderPhone,
            recipient_name: customerName,
            recipient_address: fullAddressStr,
            parcel_declared_value: customerOrderAmount,
            parcel_declared_currency: orderCurrency,
            cod_amount_to_collect: codAmountToCollect,
          },
          message: 'Sandbox dry-run order validated successfully. No real warehouse order or invoice was created.',
          tracking_url: null,
          estimated_dispatch: 'Simulated (Sandbox Mode)',
          order: {
            id: sandboxOrderId,
            order_number: sandboxOrderNumber,
            status: 'sandbox_simulated',
            status_label: 'Sandbox Simulated (Dry-Run)',
            payment_status: awaitingQuote ? 'awaiting_quote' : 'sandbox_simulated',
            payment_link: null,
            sandbox: true,
            is_international: isInternational,
            destination_country: countryDisplay,
            destination_country_code: recipientCountryCode || null,
            shipping_partner: shippingPartner,
            shipping_zone: shippingZone,
            billed_weight_kg: effectiveBilledWeightKg,
            pricing: pricingResponse,
            items: normalizedItems,
            customer: completeCustomerResponse,
          },
        }, { status: 201, headers: { ...cors, ...envHeaders } });
      }

      // 1. Primary: Insert into dedicated api_orders table (strictly bound to authenticated key)
      const baseApiOrderPayload = {
        api_key_id: auth.keyRecord?.id || null,
        user_id: auth.keyRecord?.user_id || null,
        reseller_order_id: resolvedResellerOrderId,
        platform: resolvedPlatform,
        recipient_name: customerName,
        recipient_phone: customerPhone,
        recipient_email: recipientEmail,
        recipient_address: recipientAddress,
        recipient_city: recipientCity,
        recipient_state: recipientState,
        recipient_pincode: customerPincode || '',
        sender_name: senderName,
        sender_phone: senderPhone,
        packing_preference: packing_preference || 'Standard Protective Wholesale Packaging',
        items: normalizedItems,
        status: orderStatus,
        shipping_notes: finalShippingNotes,
      };

      const fullApiOrderPayload = {
        ...baseApiOrderPayload,
        recipient_country: countryDisplay,
        recipient_country_code: recipientCountryCode || (isInternational ? '' : 'IN'),
        is_international: isInternational,
        order_currency: orderCurrency,
        customer_shipping_amount: customerShippingAmount,
        customer_shipping_method: customerShippingMethod,
        wholesale_subtotal_inr: totalWholesaleAmount,
        shipping_fee_inr: shippingFeeInr,
        total_wholesale_inr: totalPayableInr,
        billed_weight_kg: effectiveBilledWeightKg,
        shipping_partner: shippingPartner,
        shipping_zone: shippingZone,
      };

      let insertedOrder = null;
      let insertError = null;

      let apiRes = await supabase
        .from('api_orders')
        .insert([fullApiOrderPayload])
        .select()
        .single();

      // Zero-downtime DB insert fallback: retry with base columns if schema-cache / column error occurs
      if (apiRes.error) {
        const errCode = String(apiRes.error.code || '');
        const errMsg = String(apiRes.error.message || '');
        if (errCode === 'PGRST204' || errCode === '42703' || /column|schema cache/i.test(errMsg)) {
          console.warn('[developerApi POST /orders] Retrying api_orders insert with base columns:', errMsg);
          apiRes = await supabase
            .from('api_orders')
            .insert([baseApiOrderPayload])
            .select()
            .single();
        }
      }

      if (!apiRes.error && apiRes.data) {
        insertedOrder = apiRes.data;
      } else {
        // 2. Fallback: orders table
        const orderNumber = resolvedResellerOrderId ? `API-${resolvedResellerOrderId}` : `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        const orderPayload = {
          order_number: orderNumber,
          user_id: auth.keyRecord.user_id,
          buyer_name: customerName,
          business_name: senderName,
          phone: customerPhone,
          email: recipientEmail || resellerEmail || '',
          pincode: customerPincode || '',
          country_code: recipientCountryCode || (isInternational ? '' : 'IN'),
          country_name: countryDisplay,
          is_dropship: true,
          currency: 'INR',
          display_currency: 'INR',
          display_amount: totalPayableInr,
          base_inr_total: totalPayableInr,
          shipping_amount: shippingFeeInr,
          shipping_partner: shippingPartner,
          shipping_zone: shippingZone,
          billed_weight_kg: effectiveBilledWeightKg,
          message: `[Wholesale API Order #${resolvedResellerOrderId || 'N/A'}] Delivery Address: ${fullAddressStr}. ${courierSlipSummary}${intlShippingNote ? ` ${intlShippingNote}.` : ''} Notes: ${resolvedNotes || 'Wholesale Packaging'}`,
          items: normalizedItems,
          total_amount: totalPayableInr,
          payment_method: isCod ? 'cod' : 'api_invoice_payment',
          status: orderStatus,
        };

        const ordersRes = await supabase
          .from('orders')
          .insert([orderPayload])
          .select()
          .single();

        if (!ordersRes.error && ordersRes.data) {
          insertedOrder = ordersRes.data;
        } else {
          // 3. Fallback: inquiries table
          const fallbackPayload = {
            ...orderPayload,
            inquiry_type: 'reseller_api_order',
          };
          const inqRes = await supabase
            .from('inquiries')
            .insert([fallbackPayload])
            .select()
            .single();

          insertedOrder = inqRes.data;
          insertError = inqRes.error;
        }
      }

      if (insertError) {
        throw new Error('Database insert failed');
      }

      const requestOrigin = request.headers.get('origin');
      const requestHost = request.headers.get('host');
      let siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com';
      if (requestOrigin && (requestOrigin.includes('localhost') || requestOrigin.includes('127.0.0.1'))) {
        siteUrl = requestOrigin;
      } else if (requestHost && (requestHost.includes('localhost') || requestHost.includes('127.0.0.1'))) {
        siteUrl = `http://${requestHost}`;
      }
      const paymentLink = awaitingQuote ? null : `${siteUrl}/order-tracking/${insertedOrder.id}?pay=1`;

      // Dispatch automated wholesale invoice & payment link (or quote-pending notice) email to reseller
      let emailResult = { success: false };
      try {
        emailResult = await sendResellerInvoiceEmail({
          order: insertedOrder,
          resellerOrderId: resolvedResellerOrderId,
          totalWholesaleAmount,
          wholesaleSubtotalInr: totalWholesaleAmount,
          shippingFeeInr,
          totalPayableInr,
          isInternational,
          destinationCountry: countryDisplay,
          billedWeightKg: effectiveBilledWeightKg,
          shippingPartner,
          shippingZone,
          awaitingQuote,
          items: normalizedItems,
          recipientName: customerName,
          shippingAddress: fullAddressStr,
          recipientEmail: resellerEmail,
          paymentLink,
          supabase,
        });
      } catch (eErr) {
        console.error('[developerApi POST /orders] Reseller invoice email dispatch error:', eErr);
      }

      const orderStatusLabel = awaitingQuote ? 'Awaiting Shipping Quote' : 'Payment Pending';

      return Response.json({
        status: 'success',
        order_id: insertedOrder.id,
        order_number: insertedOrder.order_number || null,
        reseller_order_id: resolvedResellerOrderId,
        order_status: orderStatus,
        payment_status: awaitingQuote ? 'awaiting_quote' : 'pending',
        payment_link: paymentLink,
        is_international: isInternational,
        destination_country: countryDisplay,
        destination_country_code: recipientCountryCode || null,
        shipping_partner: shippingPartner,
        shipping_zone: shippingZone,
        billed_weight_kg: effectiveBilledWeightKg,
        invoice_email_sent_to: resellerEmail,
        email_dispatched: Boolean(emailResult?.success),
        pricing: pricingResponse,
        items_filtered: isMixedOrder ? {
          total_order_items: rawItems.length,
          weave365_items_processed: normalizedItems.length,
        } : undefined,
        courier_slip: {
          sender_name: senderName,
          sender_phone: senderPhone,
          recipient_name: customerName,
          recipient_address: fullAddressStr,
          parcel_declared_value: customerOrderAmount,
          parcel_declared_currency: orderCurrency,
          cod_amount_to_collect: codAmountToCollect,
        },
        message: awaitingQuote
          ? `Order received. Our export team is confirming the international shipping quote for ${countryDisplay} and will send the INR payment link shortly.`
          : 'Order received. An invoice and instant payment link has been emailed to your reseller account. Order fulfillment begins upon payment confirmation.',
        tracking_url: `${siteUrl}/order-tracking/${encodeURIComponent(insertedOrder.order_number || insertedOrder.id)}`,
        estimated_dispatch: '24-48 Business Hours after payment confirmation',
        order: {
          id: insertedOrder.id,
          order_number: insertedOrder.order_number || null,
          status: orderStatus,
          status_label: orderStatusLabel,
          payment_status: awaitingQuote ? 'awaiting_quote' : 'pending',
          payment_link: paymentLink,
          is_international: isInternational,
          destination_country: countryDisplay,
          destination_country_code: recipientCountryCode || null,
          shipping_partner: shippingPartner,
          shipping_zone: shippingZone,
          billed_weight_kg: effectiveBilledWeightKg,
          pricing: pricingResponse,
          items: normalizedItems,
          customer: completeCustomerResponse,
        },
      }, { status: 201, headers: cors });

    } catch (err) {
      console.error('[developerApi POST /orders] Error:', err);
      return Response.json({
        status: 'error',
        code: 'ORDER_PROCESSING_FAILED',
        message: 'Failed to process order. Please verify your request data format.',
      }, { status: 500, headers: cors });
    }
  }

  return Response.json({
    status: 'error',
    code: 'NOT_FOUND',
    message: `POST /api/v1/${endpoint} not supported.`,
  }, { status: 404, headers: defaultCorsHeaders });
}
