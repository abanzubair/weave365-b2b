/**
 * @file app/api/[[...route]]/phonepeHandler.js
 * @description Server-side PhonePe Payment Gateway (Standard Checkout v2) handler for Weave365.
 * Runs alongside cashfreeHandler.js - the customer picks the gateway at checkout.
 *
 * Handles:
 * 1. Order Creation (/api/phonepe/create-order) -> Creates draft order + PhonePe payment, returns redirect_url
 * 2. Order Verification (/api/phonepe/verify-order) -> Server-to-server status check (never trust the browser)
 * 3. Webhook Handler (/api/phonepe/webhook) -> Authorization-verified event processing (SHA256 username:password)
 *
 * Notes:
 * - PhonePe only settles INR. Non-INR carts are charged at the marked-up INR total (base_inr_total).
 * - Amounts are sent to PhonePe in paise (INR x 100).
 * - The PhonePe merchantOrderId is stored in orders.cf_order_id (prefixed "PP_") and
 *   the PhonePe transactionId in orders.cf_payment_id, so no schema migration is needed.
 *   orders.payment_method = 'phonepe' tells the two gateways apart.
 */

import { createClient } from '@supabase/supabase-js';
import { sendBuyerOrderConfirmationEmail } from './buyerEmailService.js';
import { recordCouponUsage } from './couponsHandler.js';
import { adjustOrderVariantStock } from '../../../src/services/catalogRepository.js';
import {
  getExpectedGatewayChargeInr,
  isPartialCodOrder,
} from '../../../src/utils/codUtils.js';
import {
  insertOrderWithSchemaFallback,
  updateOrderWithSchemaFallback,
  verifyOrderPricing,
} from '../../../src/services/orderPricingVerifier.js';
import {
  generateRawApiKeyServer,
  hashApiKey,
  invalidateApiKeyMemoryCache,
  isSandboxKeyRecord,
  maskApiKeyPrefix,
  vaultEncryptedApiKey,
} from './apiKeyVault.js';

const ALLOWED_ORIGINS = [
  'https://www.weave365.com',
  'https://weave365.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

function getCorsHeaders(request) {
  const origin = request?.headers?.get('origin');
  const isAllowed = origin && (ALLOWED_ORIGINS.includes(origin) || origin.endsWith('.weave365.com'));

  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : 'https://www.weave365.com',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

export function getPhonePeConfig() {
  const env = (process.env.PHONEPE_ENVIRONMENT || 'SANDBOX').toUpperCase();
  const isProd = env === 'PRODUCTION' || env === 'PROD';

  return {
    env,
    isProd,
    tokenUrl: isProd
      ? 'https://api.phonepe.com/apis/identity-manager/v1/oauth/token'
      : 'https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token',
    apiBase: isProd
      ? 'https://api.phonepe.com/apis/pg'
      : 'https://api-preprod.phonepe.com/apis/pg-sandbox',
    clientId: process.env.PHONEPE_CLIENT_ID || '',
    clientSecret: process.env.PHONEPE_CLIENT_SECRET || '',
    clientVersion: process.env.PHONEPE_CLIENT_VERSION || '1',
    webhookUsername: process.env.PHONEPE_WEBHOOK_USERNAME || '',
    webhookPassword: process.env.PHONEPE_WEBHOOK_PASSWORD || '',
  };
}

let supabaseAdminInstance = null;
let _mockCatalogOverride = null;
let _mockExchangeRatesOverride = null;

export function _setSupabaseAdminForTesting(client) {
  supabaseAdminInstance = client;
}

export function _setCatalogForTesting(catalog) {
  _mockCatalogOverride = Array.isArray(catalog) ? catalog : null;
}

export function _setExchangeRatesForTesting(rates) {
  _mockExchangeRatesOverride = rates || null;
}

export function getSupabaseAdmin() {
  if (supabaseAdminInstance) return supabaseAdminInstance;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Supabase server credentials (SUPABASE_SERVICE_ROLE_KEY) missing in environment.');
  }

  supabaseAdminInstance = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false },
  });
  return supabaseAdminInstance;
}

// ---------------------------------------------------------------------------
// OAuth token (cached per isolate until ~1 minute before expiry)
// ---------------------------------------------------------------------------
let cachedToken = null; // { value, type, expiresAtMs, cacheKey }

export async function getAccessToken(pp) {
  const cacheKey = `${pp.env}:${pp.clientId}`;
  if (cachedToken && cachedToken.cacheKey === cacheKey && cachedToken.expiresAtMs - 60_000 > Date.now()) {
    return cachedToken;
  }

  const res = await fetch(pp.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: pp.clientId,
      client_version: pp.clientVersion,
      client_secret: pp.clientSecret,
      grant_type: 'client_credentials',
    }).toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    console.error('[PhonePe] OAuth token error:', res.status, data);
    throw new Error(data.message || data.error_description || 'PhonePe authorization failed. Check PHONEPE_CLIENT_* credentials.');
  }

  cachedToken = {
    value: data.access_token,
    type: data.token_type || 'O-Bearer',
    // expires_at is epoch seconds; fall back to 10 minutes if absent
    expiresAtMs: data.expires_at ? Number(data.expires_at) * 1000 : Date.now() + 10 * 60_000,
    cacheKey,
  };
  return cachedToken;
}

export async function phonepeFetch(pp, path, init = {}) {
  const token = await getAccessToken(pp);
  return fetch(`${pp.apiBase}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `${token.type} ${token.value}`,
      ...(init.headers || {}),
    },
  });
}

/** Server-to-server order status. state: PENDING | COMPLETED | FAILED */
export async function fetchOrderStatus(pp, merchantOrderId) {
  const res = await phonepeFetch(
    pp,
    `/checkout/v2/order/${encodeURIComponent(merchantOrderId)}/status?details=false`,
    { method: 'GET' }
  );
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

// ---------------------------------------------------------------------------
// Webhook authorization: PhonePe sends SHA256("username:password") in Authorization
// ---------------------------------------------------------------------------
async function sha256Hex(input) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyWebhookAuth(request, pp) {
  if (!pp.webhookUsername || !pp.webhookPassword) return false;
  const authHeader = (request.headers.get('authorization') || '').trim();
  if (!authHeader) return false;

  // 1. Direct SHA256 hex match (with or without 'SHA256 ' prefix)
  const shaToken = authHeader.replace(/^SHA256\s+/i, '').trim();
  const expectedHash = await sha256Hex(`${pp.webhookUsername}:${pp.webhookPassword}`);
  if (safeEqual(shaToken.toLowerCase(), expectedHash.toLowerCase())) {
    return true;
  }

  // 2. HTTP Basic Auth: 'Basic ' + base64("username:password")
  if (/^Basic\s+/i.test(authHeader)) {
    const b64 = authHeader.replace(/^Basic\s+/i, '').trim();
    try {
      const decoded = atob(b64);
      const expectedPair = `${pp.webhookUsername}:${pp.webhookPassword}`;
      if (safeEqual(decoded, expectedPair)) {
        return true;
      }
    } catch {
      // invalid base64
    }
  }

  return false;
}

// ---------------------------------------------------------------------------
// Shared "mark as paid" used by both verify-order and the webhook (idempotent)
// ---------------------------------------------------------------------------
async function markOrderPaid({ supabase, merchantOrderId, paidAmountPaise, transactionId, source, udf1OrderId = null }) {
  const { data: order, error } = await supabase
    .from('orders')
    .select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)')
    .eq('cf_order_id', merchantOrderId)
    .maybeSingle();

  if (error || !order) {
    if (String(merchantOrderId || '').startsWith('PP_ORD_')) {
      let apiOrd = null;
      if (udf1OrderId) {
        const { data } = await supabase.from('api_orders').select('*').eq('id', udf1OrderId).maybeSingle();
        apiOrd = data || null;
      }
      if (!apiOrd) {
        const { data } = await supabase.from('api_orders').select('*').ilike('shipping_notes', `%${merchantOrderId}%`).maybeSingle();
        apiOrd = data || null;
      }
      if (apiOrd) {
        const expectedApiPaise = Math.round(
          (Number(apiOrd.total_wholesale_inr || 0) || (Number(apiOrd.wholesale_subtotal_inr || 0) + Number(apiOrd.shipping_fee_inr || 0))) * 100
        );
        if (expectedApiPaise > 0 && Number.isFinite(paidAmountPaise) && paidAmountPaise !== expectedApiPaise) {
          return { ok: false, reason: 'amount_mismatch', orderId: apiOrd.id };
        }
        if (['payment_pending', 'pending_payment', 'new'].includes(String(apiOrd.status || '').toLowerCase())) {
          const paymentNote = `[Wholesale Payment Received: PhonePe ${source} (${transactionId || merchantOrderId}) at ${new Date().toISOString()}]`;
          await supabase
            .from('api_orders')
            .update({
              status: 'payment_received',
              shipping_notes: `${apiOrd.shipping_notes ? `${apiOrd.shipping_notes} | ` : ''}${paymentNote}`,
              updated_at: new Date().toISOString(),
            })
            .eq('id', apiOrd.id);
        }
        return { ok: true, orderId: apiOrd.id, orderNumber: apiOrd.reseller_order_id || apiOrd.id };
      }
    }
    console.warn(`[PhonePe ${source}] No order found for ${merchantOrderId}`, error || '');
    return { ok: false, reason: 'order_not_found' };
  }

  // Never accept a payment whose amount differs from what we asked for (advance for Partial COD, total for prepaid)
  const isPartialCod = isPartialCodOrder(order);
  const expectedInr = getExpectedGatewayChargeInr(order);
  const expectedPaise = Math.round(expectedInr * 100);
  if (Number.isFinite(paidAmountPaise) && paidAmountPaise !== expectedPaise) {
    console.error(`[PhonePe ${source}] Amount mismatch for ${merchantOrderId}: expected ${expectedPaise} (${isPartialCod ? 'COD advance' : 'full'}), got ${paidAmountPaise}`);
    return { ok: false, reason: 'amount_mismatch', orderId: order.id };
  }

  // Only flip pending -> paid. Duplicate callbacks must not downgrade shipped/delivered orders.
  if (order.status === 'pending_payment') {
    const nowIso = new Date().toISOString();
    const { data: updatedRows } = await supabase
      .from('orders')
      .update({
        status: 'paid',
        payment_method: isPartialCod ? 'partial_cod' : 'phonepe',
        payment_gateway: 'phonepe',
        payment_status: isPartialCod ? 'PARTIALLY_PAID' : 'COMPLETED',
        payment_status_reason: null,
        captured_amount: Number.isFinite(paidAmountPaise) && paidAmountPaise > 0 ? paidAmountPaise / 100 : (expectedInr || null),
        captured_currency: 'INR',
        paid_at: order.paid_at || nowIso,
        updated_at: nowIso,
        cf_payment_id: transactionId || null,
        message: `${order.message || ''}\n\n[PhonePe ${source} Confirmed${isPartialCod ? ' COD Advance' : ''}] Txn: ${transactionId || 'N/A'} at ${nowIso}`,
      })
      .eq('id', order.id)
      .eq('status', 'pending_payment')
      .select('id');
    if (updatedRows && updatedRows.length > 0) {
      await adjustOrderVariantStock(supabase, order.id, 'decrement');
    }
  }

  // Email service is idempotent (tags the order message once sent)
  try {
    await sendBuyerOrderConfirmationEmail({ orderId: order.id, order, supabase });
    if (order.coupon_code) {
      await recordCouponUsage(supabase, {
        couponCode: order.coupon_code,
        orderId: order.id,
        orderNumber: order.order_number,
        userId: order.user_id,
        email: order.email,
        phone: order.phone,
        discountAmount: order.coupon_discount,
        orderTotal: order.total_amount,
        currency: order.display_currency || order.currency || 'INR',
      });
    }
  } catch (emailErr) {
    console.error(`[PhonePe ${source}] Error sending buyer confirmation email:`, emailErr);
  }

  return {
    ok: true,
    orderId: order.id,
    orderNumber: order.order_number || (order.id ? `ORD-${order.id.slice(0, 8).toUpperCase()}` : null),
    isPartialCod,
    totalAmount: Number(order.total_amount || 0),
    codAdvanceAmount: isPartialCod ? Number(order.cod_advance_amount || expectedInr) : 0,
    codBalanceDue: isPartialCod ? Number(order.cod_balance_due || 0) : 0,
  };
}

/**
 * POST /api/phonepe/create-order
 */
export async function handleCreateOrder(request) {
  const corsHeaders = getCorsHeaders(request);
  const pp = getPhonePeConfig();

  if (!pp.clientId || !pp.clientSecret) {
    return Response.json(
      { success: false, error: 'PhonePe credentials (PHONEPE_CLIENT_ID and PHONEPE_CLIENT_SECRET) are not configured on the server.' },
      { status: 500, headers: corsHeaders }
    );
  }

  try {
    const body = await request.json();
    const supabase = getSupabaseAdmin();

    const verified = await verifyOrderPricing({
      request,
      supabase,
      body,
      gateway: 'phonepe',
      catalogOverride: _mockCatalogOverride,
      exchangeRatesOverride: _mockExchangeRatesOverride,
    });

    if (!verified.ok) {
      return Response.json(
        { success: false, code: verified.code, error: verified.error },
        { status: verified.status || 400, headers: corsHeaders }
      );
    }

    const d = verified.deliveryDetails;
    const ds = verified.dropshipDetails || {};
    const isDropship = verified.isDropship;
    const fullTotalInr = Number(verified.baseInrTotal);
    const isPartialCod = Boolean(verified.isPartialCod);
    const codAdvanceInr = isPartialCod ? Number(verified.codAdvanceInr) : 0;
    const codBalanceDueInr = isPartialCod ? Number(verified.codBalanceDueInr) : 0;
    const gatewayChargeInr = isPartialCod ? codAdvanceInr : fullTotalInr;
    const storedPaymentMethod = isPartialCod ? 'partial_cod' : 'phonepe';
    const resolvedShippingInr = Number(verified.shippingInr) || 0;
    const resolvedCouponInr = Number(verified.discountInr) || 0;
    const amountPaise = Math.round(gatewayChargeInr * 100);

    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      return Response.json(
        { success: false, error: 'Order amount must be at least ₹1.00 for PhonePe.' },
        { status: 400, headers: corsHeaders }
      );
    }

    // 1. Mark stale abandoned PhonePe drafts older than 4 hours as expired (same-gateway only, never delete)
    try {
      const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
      await supabase
        .from('orders')
        .update({
          status: 'expired',
          payment_status: 'EXPIRED',
          payment_status_reason: 'DRAFT_EXPIRED_4H',
          updated_at: new Date().toISOString(),
        })
        .eq('status', 'pending_payment')
        .eq('payment_gateway', 'phonepe')
        .lt('created_at', fourHoursAgo);
    } catch (cleanupErr) {
      console.warn('[PhonePe createOrder] Stale draft expiry note:', cleanupErr);
    }

    // 2. Pre-insert (or refresh) the draft order as 'pending_payment'
    const validUserId = verified.verifiedUserId;
    const generatedOrderNumber = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const shippingLabel = verified.shippingPartner
      ? `${verified.shippingPartner}${verified.shippingZone ? ` (${verified.shippingZone})` : ''}${verified.billedSlabKg ? ` · ${verified.billedSlabKg} kg` : ''}${resolvedShippingInr > 0 ? ` (+₹${resolvedShippingInr})` : ''}`
      : (verified.shippingSpeed === 'expedited'
          ? `Expedited (2-3 Days)${resolvedShippingInr > 0 ? ` (+₹${resolvedShippingInr})` : ''}`
          : (resolvedShippingInr > 0 ? `Standard (+₹${resolvedShippingInr})` : 'Standard Free (4-5 Days)'));

    const codSummaryBlock = isPartialCod
      ? `\nPayment Mode: Partial COD (₹${codAdvanceInr.toLocaleString('en-IN')} Advance Online, ₹${codBalanceDueInr.toLocaleString('en-IN')} Due on Delivery)`
      : '';

    const orderPayload = {
      order_number: generatedOrderNumber,
      user_id: validUserId,
      email: verified.email,
      buyer_name: isDropship ? (ds.sender_name || d.fullName) : d.fullName,
      business_name: isDropship ? (ds.sender_name || null) : d.businessName,
      phone: isDropship ? (ds.sender_phone || d.phone) : d.phone,
      pincode: d.pincode,
      status: 'pending_payment',
      payment_method: storedPaymentMethod,
      payment_gateway: 'phonepe',
      pg_environment: pp.env,
      payment_status: 'CREATED',
      total_amount: fullTotalInr,
      cod_advance_amount: codAdvanceInr,
      cod_balance_due: codBalanceDueInr,
      currency: 'INR',
      display_currency: 'INR',
      display_amount: fullTotalInr,
      settlement_currency: 'INR',
      settlement_amount: fullTotalInr,
      base_inr_total: fullTotalInr,
      fx_rate_inr_to_settlement: 1,
      country_code: d.countryCode,
      country_name: d.countryName,
      shipping_speed: verified.shippingSpeed,
      shipping_amount: resolvedShippingInr,
      shipping_partner: verified.shippingPartner || null,
      shipping_zone: verified.shippingZone || null,
      billed_weight_kg: d.countryCode === 'IN' ? verified.billedWeightKg : (verified.billedSlabKg || verified.billedWeightKg || 0),
      coupon_code: verified.couponCode,
      coupon_discount: resolvedCouponInr,
      message: `${isPartialCod ? 'PARTIAL COD (PHONEPE ADVANCE)' : 'PHONEPE CHECKOUT ORDER'}\nTotal: ₹${fullTotalInr.toLocaleString('en-IN', { maximumFractionDigits: 2 })} (INR)${codSummaryBlock}\nCurrency: INR\nCountry: ${d.countryName} (${d.countryCode})${verified.shippingPartner ? `\nShipping Partner: ${verified.shippingPartner}${verified.shippingZone ? ` (${verified.shippingZone})` : ''}` : ''}\nShipping: ${shippingLabel}${verified.couponCode ? `\nCoupon: ${verified.couponCode} (-₹${resolvedCouponInr})` : ''}${isDropship && ds.custom_billed_price ? `\nBilled Price on Parcel Slip: ₹${Number(ds.custom_billed_price).toLocaleString('en-IN')}` : ''}${isDropship && ds.custom_discount ? `\nDiscount on Slip: ₹${Number(ds.custom_discount).toLocaleString('en-IN')}` : ''}\nStatus: ${isPartialCod ? `Pending PhonePe Advance (₹${codAdvanceInr})` : 'Pending PhonePe Payment'}\nNotes: ${verified.notes || 'None'}`,
      is_dropship: isDropship,
      dropship_sender_name: isDropship ? (ds.sender_name || null) : null,
      dropship_sender_phone: isDropship ? (ds.sender_phone || null) : null,
      dropship_sender_address: isDropship ? (ds.sender_address || null) : null,
      dropship_sender_city: isDropship ? (ds.sender_city || null) : null,
      dropship_sender_state: isDropship ? (ds.sender_state || null) : null,
      dropship_sender_pincode: isDropship ? (ds.sender_pincode || null) : null,
      dropship_recipient_name: d.fullName,
      dropship_recipient_phone: d.phone,
      dropship_recipient_address: `${d.addr1}${d.addr2 ? ', ' + d.addr2 : ''}`,
      dropship_recipient_city: d.city,
      dropship_recipient_state: d.state,
      dropship_recipient_pincode: d.pincode,
      dropship_packing_preference: isDropship ? (ds.packing_preference || 'Blind Packaging') : null,
      items: verified.verifiedItems,
    };

    let dbOrderId = null;
    let resolvedOrderNumber = generatedOrderNumber;
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    let existingPendingQuery = supabase
      .from('orders')
      .select('id, order_number')
      .eq('status', 'pending_payment')
      .eq('payment_method', storedPaymentMethod)
      .eq('payment_gateway', 'phonepe')
      .gt('created_at', twoHoursAgo)
      .order('created_at', { ascending: false })
      .limit(1);

    if (validUserId) {
      existingPendingQuery = existingPendingQuery.eq('user_id', validUserId);
    } else if (orderPayload.phone) {
      existingPendingQuery = existingPendingQuery.eq('phone', orderPayload.phone);
    }

    const { data: existingOrders } = await existingPendingQuery;

    if (existingOrders && existingOrders.length > 0) {
      dbOrderId = existingOrders[0].id;
      if (existingOrders[0].order_number) {
        resolvedOrderNumber = existingOrders[0].order_number;
      }
      const { error: reuseErr } = await updateOrderWithSchemaFallback(
        supabase,
        dbOrderId,
        { ...orderPayload, order_number: resolvedOrderNumber }
      );
      if (reuseErr) {
        return Response.json(
          { success: false, error: 'Failed to update pending order record: ' + reuseErr.message },
          { status: 500, headers: corsHeaders }
        );
      }
    } else {
      const { data: dbOrder, error: dbError } = await insertOrderWithSchemaFallback(
        supabase,
        orderPayload,
        'id, order_number'
      );

      if (dbError) {
        console.error('[PhonePe createOrder] Supabase insert error:', dbError);
        return Response.json(
          { success: false, error: 'Failed to initialize order record: ' + dbError.message },
          { status: 500, headers: corsHeaders }
        );
      }
      dbOrderId = dbOrder.id;
      if (dbOrder.order_number) {
        resolvedOrderNumber = dbOrder.order_number;
      }
    }

    // PhonePe merchantOrderId: max 63 chars, alphanumeric / underscore / hyphen
    const cleanDbId = dbOrderId.replace(/-/g, '').slice(0, 16);
    const merchantOrderId = `PP_${cleanDbId}_${Date.now().toString().slice(-8)}`;

    // 3. Create the PhonePe payment
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com';
    const ppRes = await phonepeFetch(pp, '/checkout/v2/pay', {
      method: 'POST',
      body: JSON.stringify({
        merchantOrderId,
        amount: amountPaise,
        expireAfter: 1200, // 20 min - shorter than the 30 min stale-draft cleanup
        paymentFlow: {
          type: 'PG_CHECKOUT',
          message: isPartialCod
            ? `Weave365 COD Advance #${dbOrderId.slice(0, 8)} (Due: ₹${codBalanceDueInr})`
            : `Weave365 Order #${dbOrderId.slice(0, 8)}`,
          merchantUrls: {
            redirectUrl: `${siteUrl}/checkout?pp_order_id=${merchantOrderId}`,
          },
        },
        metaInfo: { udf1: dbOrderId },
      }),
    });

    const ppData = await ppRes.json().catch(() => ({}));

    if (!ppRes.ok || !ppData.redirectUrl) {
      console.error('[PhonePe createOrder] Pay API error:', ppRes.status, ppData);
      return Response.json(
        {
          success: false,
          error: ppData.message || ppData.code || 'PhonePe payment initialization failed.',
          details: ppData,
        },
        { status: ppRes.status || 500, headers: corsHeaders }
      );
    }

    // 4. Link the PhonePe order to our draft
    await supabase
      .from('orders')
      .update({
        cf_order_id: merchantOrderId,
        message: `${orderPayload.message}\nPhonePe Order ID: ${merchantOrderId}\nPhonePe Ref: ${ppData.orderId || 'N/A'}`,
      })
      .eq('id', dbOrderId);

    return Response.json(
      {
        success: true,
        redirect_url: ppData.redirectUrl,
        order_id: merchantOrderId,
        db_order_id: dbOrderId,
        order_number: resolvedOrderNumber,
        order_currency: 'INR',
        order_amount: gatewayChargeInr,
        total_amount: fullTotalInr,
        is_partial_cod: isPartialCod,
        cod_advance_amount: codAdvanceInr,
        cod_balance_due: codBalanceDueInr,
        shipping_partner: verified.shippingPartner || null,
        shipping_zone: verified.shippingZone || null,
        billed_weight_kg: d.countryCode === 'IN' ? verified.billedWeightKg : (verified.billedSlabKg || verified.billedWeightKg || 0),
        environment: pp.env,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[PhonePe createOrder] Exception:', err);
    return Response.json(
      { success: false, error: err.message || 'Server error creating PhonePe order.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * POST /api/phonepe/verify-order
 * Called when the customer lands back on /checkout?pp_order_id=...
 */
export async function handleVerifyOrder(request) {
  const corsHeaders = getCorsHeaders(request);
  const pp = getPhonePeConfig();

  try {
    const { order_id } = await request.json();

    if (!order_id || !/^PP_[A-Za-z0-9_-]{1,60}$/.test(order_id)) {
      return Response.json(
        { success: false, error: 'Missing or invalid order_id for verification.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const status = await fetchOrderStatus(pp, order_id);
    if (!status.ok) {
      return Response.json(
        { success: false, error: status.data?.message || 'Failed to fetch order status from PhonePe.' },
        { status: status.status || 500, headers: corsHeaders }
      );
    }

    const orderState = status.data.state; // 'COMPLETED' | 'PENDING' | 'FAILED'
    const isPaid = orderState === 'COMPLETED';
    let dbOrderId = null;

    let orderNumber = null;
    let codMeta = { isPartialCod: false, totalAmount: Number(status.data.amount) / 100, codAdvanceAmount: 0, codBalanceDue: 0 };
    if (isPaid) {
      const txn = status.data.paymentDetails?.[0]?.transactionId;
      const result = await markOrderPaid({
        supabase: getSupabaseAdmin(),
        merchantOrderId: order_id,
        paidAmountPaise: Number(status.data.amount),
        transactionId: txn,
        source: 'Verify',
      });
      if (!result.ok) {
        return Response.json(
          { success: false, error: 'Payment received but order could not be reconciled. Please contact support with order ref ' + order_id },
          { status: 409, headers: corsHeaders }
        );
      }
      dbOrderId = result.orderId;
      orderNumber = result.orderNumber;
      codMeta = {
        isPartialCod: Boolean(result.isPartialCod),
        totalAmount: result.totalAmount || Number(status.data.amount) / 100,
        codAdvanceAmount: result.codAdvanceAmount || 0,
        codBalanceDue: result.codBalanceDue || 0,
      };
    }

    return Response.json(
      {
        success: true,
        order_status: orderState,
        is_paid: isPaid,
        db_order_id: dbOrderId,
        order_number: orderNumber || (dbOrderId ? `ORD-${dbOrderId.slice(0, 8).toUpperCase()}` : null),
        order_amount: Number(status.data.amount) / 100,
        total_amount: codMeta.totalAmount,
        is_partial_cod: codMeta.isPartialCod,
        cod_advance_amount: codMeta.codAdvanceAmount,
        cod_balance_due: codMeta.codBalanceDue,
        order_currency: 'INR',
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[PhonePe verifyOrder] Exception:', err);
    return Response.json(
      { success: false, error: err.message || 'Verification failed.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * POST /api/phonepe/webhook
 * Events: checkout.order.completed | checkout.order.failed
 */
export async function handleWebhook(request) {
  const pp = getPhonePeConfig();

  // Safely read body text to support empty test pings / healthchecks
  let rawText = '';
  let body = {};
  try {
    rawText = await request.text();
    if (rawText && rawText.trim()) {
      body = JSON.parse(rawText);
    }
  } catch {
    body = {};
  }

  const event = body.event;
  const payload = body.payload || {};
  const merchantOrderId = payload.merchantOrderId;

  // PhonePe Dashboard pings the webhook URL when creating/testing the webhook.
  // If the request has an empty body, no event, or is a test/ping probe, acknowledge 200 OK
  // so the PhonePe dashboard's URL verification check passes immediately.
  const isTestProbe = !rawText || !rawText.trim() || !event || event === 'ping' || event === 'test' || !merchantOrderId;
  if (isTestProbe) {
    console.log('[PhonePe Webhook] Verification probe / ping received. Responding 200 OK.');
    return Response.json({ status: 'OK', ping: true }, { status: 200 });
  }

  // For actual payment events, strictly verify Authorization
  const isValid = await verifyWebhookAuth(request, pp);
  if (!isValid) {
    console.warn('[PhonePe Webhook] Invalid or missing Authorization header on event:', event);
    return new Response('Invalid webhook authorization', { status: 401 });
  }

  try {
    console.log(`[PhonePe Webhook] Verified event received: ${event} (${merchantOrderId})`);

    if (event === 'checkout.order.completed' && merchantOrderId && payload.state === 'COMPLETED') {
      // 0. Check if this is a Developer API Subscription Order (PP_SUB_*)
      if (merchantOrderId.startsWith('PP_SUB_')) {
        try {
          const supabase = getSupabaseAdmin();

          // Idempotency guard 1: Check if this payment was already recorded in the ledger
          const { data: existingLedger } = await supabase
            .from('api_subscription_payments')
            .select('id')
            .eq('gateway_order_id', merchantOrderId)
            .eq('status', 'completed')
            .maybeSingle();

          if (existingLedger) {
            console.log(`[PhonePe Webhook] Order ${merchantOrderId} has already been fulfilled in ledger. Skipping duplicate credit.`);
            return Response.json({ status: 'OK', subscription: 'already_active' }, { status: 200 });
          }

          // Lookup key record by metaInfo udf1 (keyId) or last_payment_id (clean or pending:*)
          let keyRecord = null;
          const taggedKeyId = payload.metaInfo?.udf1;
          if (taggedKeyId) {
            const { data: keyById } = await supabase
              .from('api_keys')
              .select('*')
              .eq('id', taggedKeyId)
              .maybeSingle();
            keyRecord = keyById;
          }

          if (!keyRecord) {
            const { data: keyByPayment } = await supabase
              .from('api_keys')
              .select('*')
              .or(`last_payment_id.eq.${merchantOrderId},last_payment_id.eq.pending:${merchantOrderId}`)
              .maybeSingle();
            keyRecord = keyByPayment;
          }

          if (keyRecord) {
            // Idempotency guard 2: Check if key was already marked active with this exact fulfilled payment ID
            if (keyRecord.subscription_status === 'active' && keyRecord.last_payment_id === merchantOrderId) {
              console.log(`[PhonePe Webhook] Key ${keyRecord.id} already active for order ${merchantOrderId}. Skipping duplicate credit.`);
              return Response.json({ status: 'OK', subscription: 'already_active' }, { status: 200 });
            }

            const explicitCycle = payload.metaInfo?.udf3 === 'quarterly' || payload.metaInfo?.udf3 === 'monthly'
              ? payload.metaInfo.udf3
              : null;
            const isQuarterly = explicitCycle
              ? explicitCycle === 'quarterly'
              : (merchantOrderId.includes('_3M_')
                || (Number(payload?.amount) > 50000)
                || (Number(keyRecord.subscription_amount) > 500));
            const durationDays = isQuarterly ? 90 : 30;

            const now = new Date();
            const currentExpiryMs = keyRecord.subscription_expires_at ? new Date(keyRecord.subscription_expires_at).getTime() : 0;
            const baseMs = (currentExpiryMs > now.getTime()) ? currentExpiryMs : now.getTime();
            const expiresAt = new Date(baseMs + durationDays * 24 * 60 * 60 * 1000).toISOString();
            const rawMetaPlan = payload.metaInfo?.udf2;
            const plan = (rawMetaPlan === 'pro' || rawMetaPlan === 'growth')
              ? rawMetaPlan
              : ((keyRecord.subscription_plan === 'pro' || keyRecord.subscription_plan === 'growth') ? keyRecord.subscription_plan : 'growth');
            const isPro = plan === 'pro';
            const price = (Number(payload?.amount) ? Number(payload.amount) / 100 : 0) || Number(keyRecord.subscription_amount) || (isQuarterly ? (isPro ? 1422 : 852) : (isPro ? 499 : 299));

            const updatePayload = {
              approval_status: 'approved',
              subscription_status: 'active',
              subscription_plan: plan,
              subscription_amount: price,
              subscription_started_at: keyRecord.subscription_started_at || now.toISOString(),
              subscription_expires_at: expiresAt,
              is_active: true,
              tier: plan,
              monthly_quota: isPro ? 25000 : 10000,
              rate_limit_rps: isPro ? 5 : 3,
              orders_enabled: isPro,
              allowed_endpoints: isPro ? ['catalog', 'stock', 'product', 'orders'] : ['catalog', 'stock', 'product'],
              payment_gateway: 'phonepe',
              last_payment_id: merchantOrderId,
              updated_at: now.toISOString(),
            };

            // If upgrading from Sandbox (w365_test_... / tier === 'free'), rotate to a live production key
            let upgradedRawKey = null;
            if (isSandboxKeyRecord(keyRecord)) {
              upgradedRawKey = generateRawApiKeyServer(false);
              updatePayload.key_hash = await hashApiKey(upgradedRawKey);
              updatePayload.key_prefix = maskApiKeyPrefix(upgradedRawKey);
            }

            const { data: claimedKeys, error: keyUpdateErr } = await supabase
              .from('api_keys')
              .update(updatePayload)
              .eq('id', keyRecord.id)
              .or(`last_payment_id.is.null,last_payment_id.neq.${merchantOrderId}`)
              .select('id');

            if (keyUpdateErr) {
              console.error('[PhonePe Webhook] Failed to activate API key:', keyUpdateErr);
              return Response.json({ status: 'Error', message: 'Subscription update failed' }, { status: 500 });
            }

            if (!claimedKeys || claimedKeys.length === 0) {
              console.log(`[PhonePe Webhook] Key ${keyRecord.id} already claimed for order ${merchantOrderId}. Skipping duplicate ledger insert.`);
              return Response.json({ status: 'OK', subscription: 'already_active' }, { status: 200 });
            }

            if (upgradedRawKey) {
              try {
                await vaultEncryptedApiKey(supabase, keyRecord.user_id, keyRecord.id, upgradedRawKey);
              } catch (vaultErr) {
                console.warn('[PhonePe Webhook] Live key vault notice:', vaultErr?.message);
              }
            }
            invalidateApiKeyMemoryCache();

            try {
              const transactionId = payload.paymentDetails?.[0]?.transactionId || null;
              const { error: ledgerInsertErr } = await supabase
                .from('api_subscription_payments')
                .insert([{
                  api_key_id: keyRecord.id,
                  user_id: keyRecord.user_id || null,
                  plan,
                  amount: price,
                  currency: 'INR',
                  payment_gateway: 'phonepe',
                  gateway_order_id: merchantOrderId,
                  gateway_payment_id: transactionId || 'phonepe_webhook',
                  status: 'completed',
                  billing_cycle_days: durationDays,
                  orders_enabled: isPro,
                  allowed_endpoints: isPro ? ['catalog', 'stock', 'product', 'orders'] : ['catalog', 'stock', 'product'],
                  period_start: now.toISOString(),
                  period_end: expiresAt,
                  created_at: now.toISOString(),
                }]);
              if (ledgerInsertErr && ledgerInsertErr.code !== '23505') {
                console.warn('[PhonePe Webhook] api_subscription_payments ledger record notice:', ledgerInsertErr.message);
              }
            } catch (ledgerErr) {
              console.warn('[PhonePe Webhook] api_subscription_payments ledger record notice:', ledgerErr?.message);
            }

            console.log(`[PhonePe Webhook] Activated developer API subscription for key ${keyRecord.id} (${plan})`);
            return Response.json({ status: 'OK', subscription: 'activated' }, { status: 200 });
          }
        } catch (subErr) {
          console.error('[PhonePe Webhook] Error activating subscription key:', subErr);
        }
      }

      // Defense in depth: confirm with PhonePe directly rather than trusting the callback body alone
      const status = await fetchOrderStatus(pp, merchantOrderId);
      if (status.ok && status.data.state === 'COMPLETED') {
        await markOrderPaid({
          supabase: getSupabaseAdmin(),
          merchantOrderId,
          paidAmountPaise: Number(status.data.amount),
          transactionId: status.data.paymentDetails?.[0]?.transactionId,
          source: 'Webhook',
          udf1OrderId: status.data.metaInfo?.udf1 || payload.metaInfo?.udf1 || null,
        });
      } else {
        console.warn(`[PhonePe Webhook] Status re-check did not confirm ${merchantOrderId}:`, status.data);
      }
    }

    // Always ack with 2xx quickly so PhonePe does not retry; handling is idempotent
    return Response.json({ status: 'OK' }, { status: 200 });
  } catch (err) {
    console.error('[PhonePe Webhook] Error processing event payload:', err);
    return Response.json({ status: 'Error', message: err.message }, { status: 500 });
  }
}
