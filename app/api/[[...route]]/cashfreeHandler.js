/**
 * @file app/api/[[...route]]/cashfreeHandler.js
 * @description Industry-Standard Server-Side Cashfree Payment Gateway Handler for Weave365.
 * Handles:
 * 1. Order Creation (/api/cashfree/create-order) -> Creates Cashfree PG order & returns payment_session_id
 * 2. Order Verification (/api/cashfree/verify-order) -> Server-side status check against Cashfree API
 * 3. Webhook Handler (/api/cashfree/webhook) -> Cryptographically verified event processing (HMAC-SHA256)
 */

import { createClient } from '@supabase/supabase-js';
import { sendBuyerOrderConfirmationEmail } from './buyerEmailService.js';
import { recordCouponUsage } from './couponsHandler.js';
import {
  insertOrderWithSchemaFallback,
  updateOrderWithSchemaFallback,
  verifyOrderPricing,
  verifyRequestUser,
} from '../../../src/services/orderPricingVerifier.js';
import { adjustOrderVariantStock } from '../../../src/services/catalogRepository.js';
import {
  getExpectedGatewayChargeInr,
  isPartialCodOrder,
} from '../../../src/utils/codUtils.js';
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
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-webhook-signature, x-webhook-timestamp',
  };
}

export function getCashfreeConfig() {
  const env = (process.env.CASHFREE_ENVIRONMENT || process.env.NEXT_PUBLIC_CASHFREE_ENVIRONMENT || 'SANDBOX').toUpperCase();
  const isProd = env === 'PRODUCTION' || env === 'PROD';
  const baseUrl = isProd ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
  const appId = process.env.CASHFREE_APP_ID || '';
  const secretKey = process.env.CASHFREE_SECRET_KEY || '';

  return {
    env,
    isProd,
    baseUrl,
    appId,
    secretKey,
    apiVersion: '2025-01-01',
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

/**
 * Verifies Cashfree HMAC-SHA256 signature using Edge-compatible Web Crypto API.
 */
async function verifyCashfreeSignature(timestamp, rawBody, receivedSignature, secretKey) {
  if (!timestamp || !rawBody || !receivedSignature || !secretKey) {
    return false;
  }

  try {
    const signedPayload = `${timestamp}${rawBody}`;
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secretKey),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const signatureBuffer = await crypto.subtle.sign(
      'HMAC',
      key,
      encoder.encode(signedPayload)
    );

    const binary = String.fromCharCode(...new Uint8Array(signatureBuffer));
    const expectedSignature = btoa(binary);

    return expectedSignature === receivedSignature;
  } catch (err) {
    console.error('[Cashfree] Signature verification failed with error:', err);
    return false;
  }
}

/**
 * POST /api/cashfree/create-order
 */
export async function handleCreateOrder(request) {
  const corsHeaders = getCorsHeaders(request);
  const cf = getCashfreeConfig();

  if (!cf.appId || !cf.secretKey) {
    return Response.json(
      {
        success: false,
        error: 'Cashfree credentials (CASHFREE_APP_ID and CASHFREE_SECRET_KEY) are not configured on the server.',
      },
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
      gateway: 'cashfree',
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
    const orderCurrency = 'INR';
    const currencySymbol = '₹';
    const fullTotalInr = Number(verified.baseInrTotal);
    const isPartialCod = Boolean(verified.isPartialCod);
    const codAdvanceInr = isPartialCod ? Number(verified.codAdvanceInr) : 0;
    const codBalanceDueInr = isPartialCod ? Number(verified.codBalanceDueInr) : 0;
    const gatewayChargeInr = isPartialCod ? codAdvanceInr : fullTotalInr;
    const storedPaymentMethod = isPartialCod ? 'partial_cod' : 'cashfree';

    const payerPhoneSource = isDropship ? (ds.sender_phone || d.phone) : d.phone;
    let payerPhoneDigits = String(payerPhoneSource || '').replace(/[^0-9]/g, '');
    if (payerPhoneDigits.length > 10) payerPhoneDigits = payerPhoneDigits.slice(-10);

    // 1. Mark stale abandoned Cashfree pending_payment drafts older than 4 hours as expired (same-gateway only, never delete)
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
        .eq('payment_gateway', 'cashfree')
        .lt('created_at', fourHoursAgo);
    } catch (cleanupErr) {
      console.warn('[Cashfree createOrder] Stale draft expiry note:', cleanupErr);
    }

    // 2. Pre-insert or reuse recent Cashfree 'pending_payment' draft (matching payment_method so Prepaid/Partial COD never collide)
    const validUserId = verified.verifiedUserId;
    const generatedOrderNumber = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const shippingLabel = verified.shippingPartner
      ? `${verified.shippingPartner}${verified.shippingZone ? ` (${verified.shippingZone})` : ''}${verified.billedSlabKg ? ` · ${verified.billedSlabKg} kg` : ''}${verified.shippingInr > 0 ? ` (+${currencySymbol}${verified.shippingInr})` : ''}`
      : (verified.shippingSpeed === 'expedited'
          ? `Expedited (2-3 Days)${verified.shippingInr > 0 ? ` (+${currencySymbol}${verified.shippingInr})` : ''}`
          : (verified.shippingInr > 0 ? `Standard (+${currencySymbol}${verified.shippingInr})` : 'Standard Free (4-5 Days)'));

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
      payment_gateway: 'cashfree',
      pg_environment: cf.env,
      payment_status: 'CREATED',
      total_amount: fullTotalInr,
      cod_advance_amount: codAdvanceInr,
      cod_balance_due: codBalanceDueInr,
      currency: orderCurrency,
      display_currency: orderCurrency,
      display_amount: fullTotalInr,
      settlement_currency: orderCurrency,
      settlement_amount: fullTotalInr,
      base_inr_total: fullTotalInr,
      fx_rate_inr_to_settlement: 1,
      country_code: d.countryCode,
      country_name: d.countryName,
      shipping_speed: verified.shippingSpeed,
      shipping_amount: verified.shippingInr,
      shipping_partner: verified.shippingPartner || null,
      shipping_zone: verified.shippingZone || null,
      billed_weight_kg: d.countryCode === 'IN' ? verified.billedWeightKg : (verified.billedSlabKg || verified.billedWeightKg || 0),
      coupon_code: verified.couponCode,
      coupon_discount: verified.discountInr,
      message: `${isPartialCod ? 'PARTIAL COD (CASHFREE ADVANCE)' : 'CASHFREE CHECKOUT ORDER'}\nTotal: ${currencySymbol}${fullTotalInr.toLocaleString('en-IN', { maximumFractionDigits: 2 })} (${orderCurrency})${codSummaryBlock}\nCurrency: ${orderCurrency}\nCountry: ${d.countryName} (${d.countryCode})${verified.shippingPartner ? `\nShipping Partner: ${verified.shippingPartner}${verified.shippingZone ? ` (${verified.shippingZone})` : ''}` : ''}\nShipping: ${shippingLabel}${verified.couponCode ? `\nCoupon: ${verified.couponCode} (-${currencySymbol}${verified.discountInr})` : ''}${isDropship && ds.custom_billed_price ? `\nBilled Price on Parcel Slip: ₹${Number(ds.custom_billed_price).toLocaleString('en-IN')}` : ''}${isDropship && ds.custom_discount ? `\nDiscount on Slip: ₹${Number(ds.custom_discount).toLocaleString('en-IN')}` : ''}\nStatus: ${isPartialCod ? `Pending Cashfree Advance (₹${codAdvanceInr})` : 'Pending Cashfree Payment'}\nNotes: ${verified.notes || 'None'}`,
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

    // Check if there is an existing pending_payment Cashfree order with the same payment_method created in the last 2 hours
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    let existingPendingQuery = supabase
      .from('orders')
      .select('id, order_number')
      .eq('status', 'pending_payment')
      .eq('payment_method', storedPaymentMethod)
      .eq('payment_gateway', 'cashfree')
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
      await updateOrderWithSchemaFallback(
        supabase,
        dbOrderId,
        { ...orderPayload, order_number: resolvedOrderNumber }
      );
    } else {
      const { data: dbOrder, error: dbError } = await insertOrderWithSchemaFallback(
        supabase,
        orderPayload,
        'id, order_number'
      );

      if (dbError) {
        console.error('[Cashfree createOrder] Supabase insert error:', dbError);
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
    // Cashfree order_id max 45 chars alphanumeric, underscore, hyphen
    const cleanDbId = dbOrderId.replace(/-/g, '').slice(0, 16);
    const cfOrderId = `CF_${cleanDbId}_${Date.now().toString().slice(-6)}`;

    // 2. Call Cashfree PG /orders API in INR
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com';
    const cfReqBody = {
      order_id: cfOrderId,
      order_amount: gatewayChargeInr,
      order_currency: orderCurrency,
      customer_details: {
        customer_id: validUserId || `cust_${payerPhoneDigits || 'guest'}_${cleanDbId.slice(0, 6)}`,
        customer_name: d.fullName.slice(0, 50),
        customer_phone: payerPhoneDigits.length === 10 ? payerPhoneDigits : '9999999999',
        customer_email: (verified.email && verified.email.includes('@')) ? verified.email : 'support@weave365.com',
      },
      order_meta: {
        return_url: `${siteUrl}/checkout?order_id={order_id}`,
        notify_url: `${siteUrl}/api/cashfree/webhook`,
      },
      order_note: isPartialCod
        ? `Weave365 Partial COD Advance #${dbOrderId.slice(0, 8)} (Advance ₹${codAdvanceInr}, COD Due ₹${codBalanceDueInr})`
        : `Weave365 Order #${dbOrderId.slice(0, 8)} (${orderCurrency} ${fullTotalInr})`,
    };

    const cfResponse = await fetch(`${cf.baseUrl}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': cf.appId,
        'x-client-secret': cf.secretKey,
        'x-api-version': cf.apiVersion,
      },
      body: JSON.stringify(cfReqBody),
    });

    const cfData = await cfResponse.json();
    const finalCurrency = orderCurrency;
    const finalAmount = fullTotalInr;

    if (!cfResponse.ok || !cfData.payment_session_id) {
      console.error('[Cashfree createOrder] PG API error:', cfData);
      return Response.json(
        {
          success: false,
          error: cfData.message || 'Payment gateway order initialization failed.',
          details: cfData,
        },
        { status: cfResponse.status || 500, headers: corsHeaders }
      );
    }

    // 3. Update Supabase with cf_order_id & session (keep total_amount as FULL order total)
    await supabase
      .from('orders')
      .update({
        cf_order_id: cfOrderId,
        total_amount: finalAmount,
        message: `${orderPayload.message}\nCashfree Order ID: ${cfOrderId}\nSession: ${cfData.payment_session_id}`,
      })
      .eq('id', dbOrderId);

    return Response.json(
      {
        success: true,
        payment_session_id: cfData.payment_session_id,
        order_id: cfOrderId,
        db_order_id: dbOrderId,
        order_number: resolvedOrderNumber,
        order_currency: cfData.order_currency || finalCurrency,
        order_amount: cfData.order_amount || gatewayChargeInr,
        total_amount: finalAmount,
        is_partial_cod: isPartialCod,
        cod_advance_amount: codAdvanceInr,
        cod_balance_due: codBalanceDueInr,
        shipping_partner: verified.shippingPartner || null,
        shipping_zone: verified.shippingZone || null,
        billed_weight_kg: d.countryCode === 'IN' ? verified.billedWeightKg : (verified.billedSlabKg || verified.billedWeightKg || 0),
        environment: cf.env,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[Cashfree createOrder] Exception:', err);
    return Response.json(
      { success: false, error: err.message || 'Server error creating Cashfree order.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * POST /api/cashfree/verify-order
 */
export async function handleVerifyOrder(request) {
  const corsHeaders = getCorsHeaders(request);
  const cf = getCashfreeConfig();

  try {
    const { order_id, db_order_id } = await request.json();

    if (!order_id) {
      return Response.json(
        { success: false, error: 'Missing order_id for verification.' },
        { status: 400, headers: corsHeaders }
      );
    }

    // Query Cashfree Server-to-Server
    const cfRes = await fetch(`${cf.baseUrl}/orders/${encodeURIComponent(order_id)}`, {
      method: 'GET',
      headers: {
        'x-client-id': cf.appId,
        'x-client-secret': cf.secretKey,
        'x-api-version': cf.apiVersion,
      },
    });

    const cfOrder = await cfRes.json();
    if (!cfRes.ok) {
      return Response.json(
        { success: false, error: cfOrder.message || 'Failed to fetch order status from Cashfree.' },
        { status: cfRes.status || 500, headers: corsHeaders }
      );
    }

    const orderStatus = cfOrder.order_status; // 'PAID', 'ACTIVE', 'EXPIRED', 'FAILED'
    const isPaid = orderStatus === 'PAID';
    let targetOrderId = db_order_id || null;
    let order3NF = null;

    if (isPaid) {
      const supabase = getSupabaseAdmin();
      const paidCurrency = String(cfOrder.order_currency || 'INR').toUpperCase();
      const paidAmount = Number(cfOrder.order_amount);
      if (paidCurrency !== 'INR') {
        return Response.json(
          { success: false, code: 'CURRENCY_MISMATCH', error: `Unexpected Cashfree settlement currency: ${paidCurrency}` },
          { status: 409, headers: corsHeaders }
        );
      }

      // Look up target order first to validate amount & db_order_id consistency
      let matchedOrder = null;
      const selectCols = 'id, cf_order_id, total_amount, currency, status, paid_at, payment_method, payment_gateway, cod_advance_amount, cod_balance_due';
      if (db_order_id) {
        const { data: byId } = await supabase
          .from('orders')
          .select(selectCols)
          .eq('id', db_order_id)
          .maybeSingle();
        matchedOrder = byId || null;
      } else if (order_id) {
        const { data: byCf } = await supabase
          .from('orders')
          .select(selectCols)
          .eq('cf_order_id', order_id)
          .maybeSingle();
        matchedOrder = byCf || null;
      }

      const isPartialCod = isPartialCodOrder(matchedOrder);
      const expectedAmt = matchedOrder ? getExpectedGatewayChargeInr(matchedOrder) : 0;

      if (matchedOrder) {
        if (db_order_id && matchedOrder.cf_order_id && matchedOrder.cf_order_id !== order_id) {
          return Response.json(
            { success: false, code: 'ORDER_ID_MISMATCH', error: 'Cashfree order_id does not match db_order_id.' },
            { status: 409, headers: corsHeaders }
          );
        }
        if (expectedAmt > 0 && Number.isFinite(paidAmount) && Math.abs(expectedAmt - paidAmount) > 0.01) {
          return Response.json(
            { success: false, code: 'AMOUNT_MISMATCH', error: `Paid amount (${paidAmount}) does not match expected ${isPartialCod ? 'COD advance' : 'total'} (${expectedAmt}).` },
            { status: 409, headers: corsHeaders }
          );
        }
      }

      const nowIso = new Date().toISOString();
      const updatePayload = {
        status: 'paid',
        payment_method: isPartialCod ? 'partial_cod' : 'cashfree',
        payment_gateway: 'cashfree',
        payment_status: isPartialCod ? 'PARTIALLY_PAID' : 'COMPLETED',
        payment_status_reason: null,
        captured_amount: Number.isFinite(paidAmount) && paidAmount > 0 ? paidAmount : (expectedAmt || null),
        captured_currency: 'INR',
        paid_at: matchedOrder?.paid_at || nowIso,
        updated_at: nowIso,
      };
      if (order_id) {
        updatePayload.cf_order_id = order_id;
      }

      // Only flip pending_payment -> paid. The status filter makes this atomic and idempotent,
      // so repeat verifies can never downgrade an order that has already progressed (shipped, etc.).
      if (db_order_id) {
        const { data: updatedRows } = await supabase
          .from('orders')
          .update(updatePayload)
          .eq('id', db_order_id)
          .eq('status', 'pending_payment')
          .select('id');
        if (updatedRows && updatedRows.length > 0) {
          await adjustOrderVariantStock(supabase, updatedRows[0].id, 'decrement');
        }
      } else if (order_id) {
        const { data: updatedRows } = await supabase
          .from('orders')
          .update(updatePayload)
          .eq('cf_order_id', order_id)
          .eq('status', 'pending_payment')
          .select('id');
        if (updatedRows && updatedRows.length > 0) {
          targetOrderId = updatedRows[0].id;
          await adjustOrderVariantStock(supabase, targetOrderId, 'decrement');
        } else {
          // Already processed earlier - still resolve the id so the (idempotent) email step can run
          const { data: existing } = await supabase
            .from('orders')
            .select('id')
            .eq('cf_order_id', order_id)
            .maybeSingle();
          if (existing) targetOrderId = existing.id;
        }
      }

      // Automatically dispatch minimal confirmation email to buyer using normalized 3NF data
      if (targetOrderId) {
        try {
          const { data: fetched3NF } = await supabase
            .from('orders')
            .select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)')
            .eq('id', targetOrderId)
            .maybeSingle();

          if (fetched3NF) order3NF = fetched3NF;

          await sendBuyerOrderConfirmationEmail({
            orderId: targetOrderId,
            order: order3NF || null,
            supabase,
          });

          if (order3NF?.coupon_code) {
            await recordCouponUsage(supabase, {
              couponCode: order3NF.coupon_code,
              orderId: targetOrderId,
              orderNumber: order3NF.order_number,
              userId: order3NF.user_id,
              email: order3NF.email,
              phone: order3NF.phone,
              discountAmount: order3NF.coupon_discount,
              orderTotal: order3NF.total_amount,
              currency: order3NF.display_currency || order3NF.currency || 'INR',
            });
          }
        } catch (emailErr) {
          console.error('[Cashfree verifyOrder] Error sending buyer confirmation email:', emailErr);
        }
      }
    }

    const responseIsPartialCod = isPartialCodOrder(order3NF);
    return Response.json(
      {
        success: true,
        order_status: orderStatus,
        is_paid: isPaid,
        order_amount: cfOrder.order_amount,
        total_amount: order3NF?.total_amount != null ? Number(order3NF.total_amount) : cfOrder.order_amount,
        is_partial_cod: responseIsPartialCod,
        cod_advance_amount: responseIsPartialCod ? Number(order3NF?.cod_advance_amount || cfOrder.order_amount) : 0,
        cod_balance_due: responseIsPartialCod ? Number(order3NF?.cod_balance_due || 0) : 0,
        order_currency: cfOrder.order_currency || 'INR',
        cf_order: cfOrder,
        db_order_id: targetOrderId,
        order_id: cfOrder.order_id,
        order_number: order3NF?.order_number || (targetOrderId ? `ORD-${targetOrderId.slice(0, 8).toUpperCase()}` : null),
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[Cashfree verifyOrder] Exception:', err);
    return Response.json(
      { success: false, error: err.message || 'Verification failed.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * POST /api/cashfree/webhook
 */
export async function handleWebhook(request) {
  const cf = getCashfreeConfig();
  const signature = request.headers.get('x-webhook-signature');
  const timestamp = request.headers.get('x-webhook-timestamp');

  const rawBody = await request.text();

  // Verify HMAC-SHA256 signature
  const isValid = await verifyCashfreeSignature(timestamp, rawBody, signature, cf.secretKey);
  if (!isValid) {
    console.warn('[Cashfree Webhook] Invalid signature received.');
    return new Response('Invalid webhook signature', { status: 401 });
  }

  try {
    const payload = JSON.parse(rawBody);
    const eventType = payload.type;
    console.log(`[Cashfree Webhook] Verified event received: ${eventType}`);

    if (eventType === 'PAYMENT_SUCCESS_WEBHOOK') {
      const orderData = payload.data?.order;
      const paymentData = payload.data?.payment;
      const cfOrderId = orderData?.order_id;
      const paymentId = paymentData?.cf_payment_id;

      if (cfOrderId) {
        const supabase = getSupabaseAdmin();

        // 0. Check if this is a Developer API Subscription Order (CF_SUB_*)
        if (cfOrderId.startsWith('CF_SUB_')) {
          try {
            // Idempotency guard 1: Check if this payment was already recorded in the ledger
            const { data: existingLedger } = await supabase
              .from('api_subscription_payments')
              .select('id')
              .eq('gateway_order_id', cfOrderId)
              .eq('status', 'completed')
              .maybeSingle();

            if (existingLedger) {
              console.log(`[Cashfree Webhook] Order ${cfOrderId} has already been fulfilled in ledger. Skipping duplicate credit.`);
              return new Response('Subscription already active', { status: 200 });
            }

            // Lookup key record by order_tags.key_id or by last_payment_id (clean or pending:*)
            let keyRecord = null;
            const taggedKeyId = orderData?.order_tags?.key_id;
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
                .or(`last_payment_id.eq.${cfOrderId},last_payment_id.eq.pending:${cfOrderId}`)
                .maybeSingle();
              keyRecord = keyByPayment;
            }

            if (keyRecord) {
              // Idempotency guard 2: Check if key was already marked active with this exact fulfilled payment ID
              if (keyRecord.subscription_status === 'active' && keyRecord.last_payment_id === cfOrderId) {
                console.log(`[Cashfree Webhook] Key ${keyRecord.id} already active for order ${cfOrderId}. Skipping duplicate credit.`);
                return new Response('Subscription already active', { status: 200 });
              }

              const explicitCycle = orderData?.order_tags?.billing_cycle === 'quarterly' || orderData?.order_tags?.billing_cycle === 'monthly'
                ? orderData.order_tags.billing_cycle
                : null;
              const isQuarterly = explicitCycle
                ? explicitCycle === 'quarterly'
                : (cfOrderId.includes('_3M_')
                  || (Number(orderData?.order_amount) > 500)
                  || (Number(keyRecord.subscription_amount) > 500));
              const durationDays = isQuarterly ? 90 : 30;

              const now = new Date();
              const currentExpiryMs = keyRecord.subscription_expires_at ? new Date(keyRecord.subscription_expires_at).getTime() : 0;
              const baseMs = (currentExpiryMs > now.getTime()) ? currentExpiryMs : now.getTime();
              const expiresAt = new Date(baseMs + durationDays * 24 * 60 * 60 * 1000).toISOString();
              const rawTagPlan = orderData?.order_tags?.plan;
              const plan = (rawTagPlan === 'pro' || rawTagPlan === 'growth')
                ? rawTagPlan
                : ((keyRecord.subscription_plan === 'pro' || keyRecord.subscription_plan === 'growth') ? keyRecord.subscription_plan : 'growth');
              const isPro = plan === 'pro';
              const price = Number(orderData?.order_amount) || Number(keyRecord.subscription_amount) || (isQuarterly ? (isPro ? 1422 : 852) : (isPro ? 499 : 299));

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
                payment_gateway: 'cashfree',
                last_payment_id: cfOrderId,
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
                .or(`last_payment_id.is.null,last_payment_id.neq.${cfOrderId}`)
                .select('id');

              if (keyUpdateErr) {
                console.error('[Cashfree Webhook] Failed to activate API key:', keyUpdateErr);
                return new Response('Subscription update error', { status: 500 });
              }

              if (!claimedKeys || claimedKeys.length === 0) {
                console.log(`[Cashfree Webhook] Key ${keyRecord.id} already claimed for order ${cfOrderId}. Skipping duplicate ledger insert.`);
                return new Response('Subscription already active', { status: 200 });
              }

              if (upgradedRawKey) {
                try {
                  await vaultEncryptedApiKey(supabase, keyRecord.user_id, keyRecord.id, upgradedRawKey);
                } catch (vaultErr) {
                  console.warn('[Cashfree Webhook] Live key vault notice:', vaultErr?.message);
                }
              }
              invalidateApiKeyMemoryCache();

              try {
                const { error: ledgerInsertErr } = await supabase
                  .from('api_subscription_payments')
                  .insert([{
                    api_key_id: keyRecord.id,
                    user_id: keyRecord.user_id || null,
                    plan,
                    amount: price,
                    currency: 'INR',
                    payment_gateway: 'cashfree',
                    gateway_order_id: cfOrderId,
                    gateway_payment_id: paymentId ? String(paymentId) : 'cashfree_webhook',
                    status: 'completed',
                    billing_cycle_days: durationDays,
                    orders_enabled: isPro,
                    allowed_endpoints: isPro ? ['catalog', 'stock', 'product', 'orders'] : ['catalog', 'stock', 'product'],
                    period_start: now.toISOString(),
                    period_end: expiresAt,
                    created_at: now.toISOString(),
                  }]);
                if (ledgerInsertErr && ledgerInsertErr.code !== '23505') {
                  console.warn('[Cashfree Webhook] api_subscription_payments ledger record notice:', ledgerInsertErr.message);
                }
              } catch (ledgerErr) {
                console.warn('[Cashfree Webhook] api_subscription_payments ledger record notice:', ledgerErr?.message);
              }

              console.log(`[Cashfree Webhook] Activated developer API subscription for key ${keyRecord.id} (${plan})`);
              return new Response('Subscription activated via webhook', { status: 200 });
            }
          } catch (subErr) {
            console.error('[Cashfree Webhook] Error activating subscription key:', subErr);
          }
        }

        // 1. Instant indexed lookup via cf_order_id
        let target = null;
        const webhookCols = 'id, status, message, cf_order_id, cf_payment_id, total_amount, paid_at, payment_method, payment_gateway, cod_advance_amount, cod_balance_due';
        const { data: indexedOrders } = await supabase
          .from('orders')
          .select(webhookCols)
          .eq('cf_order_id', cfOrderId)
          .limit(1);

        if (indexedOrders && indexedOrders.length > 0) {
          target = indexedOrders[0];
        } else {
          // Fallback to message search for legacy orders created before migration
          const { data: legacyOrders } = await supabase
            .from('orders')
            .select(webhookCols)
            .ilike('message', `%${cfOrderId}%`)
            .limit(1);
          if (legacyOrders && legacyOrders.length > 0) {
            target = legacyOrders[0];
          }
        }

        if (target) {
          const isPartialCod = isPartialCodOrder(target);
          const paidAmount = Number(orderData?.order_amount);
          const expectedAmt = getExpectedGatewayChargeInr(target);
          const paidCurrency = String(orderData?.order_currency || 'INR').toUpperCase();
          if (paidCurrency !== 'INR' || (expectedAmt > 0 && Number.isFinite(paidAmount) && Math.abs(expectedAmt - paidAmount) > 0.01)) {
            console.error(`[Cashfree Webhook] Amount/currency mismatch for ${cfOrderId}: expected ${expectedAmt} INR (${isPartialCod ? 'COD advance' : 'full'}), got ${paidAmount} ${paidCurrency}`);
            return Response.json({ status: 'Mismatch' }, { status: 409 });
          }

          // Only flip pending_payment -> paid (atomic via the status filter). A late or duplicate
          // webhook must not revert an order that is already paid/shipped/delivered.
          if (target.status === 'pending_payment' || target.status === 'payment_pending') {
            const nowIso = new Date().toISOString();
            const { data: webhookUpdated } = await supabase
              .from('orders')
              .update({
                status: 'paid',
                payment_method: isPartialCod ? 'partial_cod' : 'cashfree',
                payment_gateway: 'cashfree',
                payment_status: isPartialCod ? 'PARTIALLY_PAID' : 'COMPLETED',
                payment_status_reason: null,
                captured_amount: Number.isFinite(paidAmount) && paidAmount > 0 ? paidAmount : (expectedAmt || null),
                captured_currency: 'INR',
                paid_at: target.paid_at || nowIso,
                updated_at: nowIso,
                cf_order_id: cfOrderId,
                cf_payment_id: paymentId ? String(paymentId) : (target.cf_payment_id || null),
                message: `${target.message || ''}\n\n[Webhook Confirmed${isPartialCod ? ' COD Advance' : ''}] Payment ID: ${paymentId || 'N/A'} at ${nowIso}`,
              })
              .eq('id', target.id)
              .in('status', ['pending_payment', 'payment_pending'])
              .select('id');
            if (webhookUpdated && webhookUpdated.length > 0) {
              await adjustOrderVariantStock(supabase, target.id, 'decrement');
            }
          } else {
            console.log(`[Cashfree Webhook] Order ${target.id} already '${target.status}'. Skipping status update.`);
          }

          // Automatically dispatch minimal confirmation email to buyer (idempotency prevents double send)
          try {
            const { data: order3NF } = await supabase
              .from('orders')
              .select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)')
              .eq('id', target.id)
              .maybeSingle();

            await sendBuyerOrderConfirmationEmail({
              orderId: target.id,
              order: order3NF || null,
              supabase,
            });

            if (order3NF?.coupon_code) {
              await recordCouponUsage(supabase, {
                couponCode: order3NF.coupon_code,
                orderId: target.id,
                orderNumber: order3NF.order_number,
                userId: order3NF.user_id,
                email: order3NF.email,
                phone: order3NF.phone,
                discountAmount: order3NF.coupon_discount,
                orderTotal: order3NF.total_amount,
                currency: order3NF.display_currency || order3NF.currency || 'INR',
              });
            }
          } catch (emailErr) {
            console.error('[Cashfree Webhook] Error sending buyer confirmation email:', emailErr);
          }
        } else if (cfOrderId.startsWith('CF_ORD_')) {
          // 2. Reconcile Developer API order (api_orders) via order_tags.order_id or cf_order_id
          try {
            const taggedOrderId = orderData?.order_tags?.order_id;
            let apiOrd = null;
            if (taggedOrderId) {
              const { data } = await supabase.from('api_orders').select('*').eq('id', taggedOrderId).maybeSingle();
              apiOrd = data || null;
            }
            if (!apiOrd) {
              const { data } = await supabase.from('api_orders').select('*').ilike('shipping_notes', `%${cfOrderId}%`).maybeSingle();
              apiOrd = data || null;
            }
            if (apiOrd && ['payment_pending', 'pending_payment', 'new'].includes(String(apiOrd.status || '').toLowerCase())) {
              const paidAmt = Number(orderData?.order_amount);
              const expectedAmt = Number(apiOrd.total_wholesale_inr || 0) || (Number(apiOrd.wholesale_subtotal_inr || 0) + Number(apiOrd.shipping_fee_inr || 0));
              if (expectedAmt <= 0 || !Number.isFinite(paidAmt) || Math.abs(expectedAmt - paidAmt) <= 0.01) {
                const paymentNote = `[Wholesale Payment Received: Cashfree Webhook ${cfOrderId} / ${paymentId || 'N/A'} at ${new Date().toISOString()}]`;
                await supabase
                  .from('api_orders')
                  .update({
                    status: 'payment_received',
                    shipping_notes: `${apiOrd.shipping_notes ? `${apiOrd.shipping_notes} | ` : ''}${paymentNote}`,
                    updated_at: new Date().toISOString(),
                  })
                  .eq('id', apiOrd.id);
              }
            }
          } catch (apiOrdErr) {
            console.warn('[Cashfree Webhook] api_orders reconciliation note:', apiOrdErr?.message || apiOrdErr);
          }
        }
      }
    }

    return Response.json({ status: 'OK' }, { status: 200 });
  } catch (err) {
    console.error('[Cashfree Webhook] Error processing event payload:', err);
    return Response.json({ status: 'Error', message: err.message }, { status: 500 });
  }
}

/**
 * POST /api/cashfree/cancel-order
 * Ownership-verified cancellation: transitions `pending_payment` -> `cancelled` (never hard-deletes).
 */
export async function handleCancelOrder(request) {
  const corsHeaders = getCorsHeaders(request);
  try {
    const { db_order_id, order_id } = await request.json();
    if (!db_order_id && !order_id) {
      return Response.json(
        { success: false, error: 'Missing order identifier.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const supabase = getSupabaseAdmin();
    let order = null;
    if (db_order_id) {
      const { data } = await supabase.from('orders').select('id, user_id, cf_order_id, status').eq('id', db_order_id).maybeSingle();
      order = data || null;
    } else if (order_id) {
      const { data } = await supabase.from('orders').select('id, user_id, cf_order_id, status').eq('cf_order_id', order_id).maybeSingle();
      order = data || null;
    }

    if (!order) {
      return Response.json(
        { success: false, error: 'Order not found.' },
        { status: 404, headers: corsHeaders }
      );
    }

    if (order_id && order.cf_order_id && order.cf_order_id !== order_id) {
      return Response.json(
        { success: false, error: 'order_id does not match db_order_id.' },
        { status: 409, headers: corsHeaders }
      );
    }

    if (order.user_id) {
      const { userId: verifiedUserId } = await verifyRequestUser(request, supabase);
      if (!verifiedUserId || verifiedUserId !== order.user_id) {
        return Response.json(
          { success: false, error: 'Not authorized to cancel this order.' },
          { status: 403, headers: corsHeaders }
        );
      }
    } else if (!db_order_id || !order_id || !order.cf_order_id || order.cf_order_id !== order_id) {
      return Response.json(
        { success: false, error: 'Both db_order_id and order_id are required to cancel a guest order.' },
        { status: 403, headers: corsHeaders }
      );
    }

    if (String(order.status || '').toLowerCase() !== 'pending_payment') {
      return Response.json(
        { success: false, error: `Order cannot be cancelled in status "${order.status}".` },
        { status: 409, headers: corsHeaders }
      );
    }

    const { error: updError } = await supabase
      .from('orders')
      .update({
        status: 'cancelled',
        payment_status: 'CANCELLED',
        payment_status_reason: 'BUYER_CANCELLED',
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id)
      .eq('status', 'pending_payment');

    if (updError) {
      console.warn('[Cashfree cancelOrder] Supabase cancellation error:', updError);
      return Response.json(
        { success: false, error: updError.message },
        { status: 500, headers: corsHeaders }
      );
    }

    return Response.json(
      { success: true, message: 'Unpaid order draft cancelled.' },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[Cashfree cancelOrder] Exception:', err);
    return Response.json(
      { success: false, error: err.message || 'Server error cancelling order.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

