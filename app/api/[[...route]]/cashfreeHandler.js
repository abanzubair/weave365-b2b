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
import { verifyOrderPricing } from '../../../src/services/orderPricingVerifier.js';

export const runtime = 'edge';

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
    const chargeInr = Number(verified.baseInrTotal);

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
        .eq('payment_method', 'cashfree')
        .lt('created_at', fourHoursAgo);
    } catch (cleanupErr) {
      console.warn('[Cashfree createOrder] Stale draft expiry note:', cleanupErr);
    }

    // 2. Pre-insert or reuse recent Cashfree 'pending_payment' draft
    const validUserId = verified.verifiedUserId;
    const generatedOrderNumber = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const orderPayload = {
      order_number: generatedOrderNumber,
      user_id: validUserId,
      email: verified.email,
      buyer_name: isDropship ? (ds.sender_name || d.fullName) : d.fullName,
      business_name: isDropship ? (ds.sender_name || null) : d.businessName,
      phone: isDropship ? (ds.sender_phone || d.phone) : d.phone,
      pincode: d.pincode,
      status: 'pending_payment',
      payment_method: 'cashfree',
      payment_gateway: 'cashfree',
      pg_environment: cf.env,
      payment_status: 'CREATED',
      total_amount: chargeInr,
      currency: orderCurrency,
      display_currency: orderCurrency,
      display_amount: chargeInr,
      settlement_currency: orderCurrency,
      settlement_amount: chargeInr,
      base_inr_total: chargeInr,
      fx_rate_inr_to_settlement: 1,
      country_code: d.countryCode,
      country_name: d.countryName,
      shipping_speed: verified.shippingSpeed,
      shipping_amount: verified.shippingInr,
      coupon_code: verified.couponCode,
      coupon_discount: verified.discountInr,
      message: `CASHFREE CHECKOUT ORDER\nTotal: ${currencySymbol}${chargeInr.toLocaleString('en-IN', { maximumFractionDigits: 2 })} (${orderCurrency})\nCurrency: ${orderCurrency}\nCountry: ${d.countryName} (${d.countryCode})\nShipping: ${verified.shippingSpeed === 'expedited' ? `Expedited (2-3 Days)${verified.shippingInr > 0 ? ` (+${currencySymbol}${verified.shippingInr})` : ''}` : (verified.shippingInr > 0 ? `Standard (+${currencySymbol}${verified.shippingInr})` : 'Standard Free (4-5 Days)')}${verified.couponCode ? `\nCoupon: ${verified.couponCode} (-${currencySymbol}${verified.discountInr})` : ''}${isDropship && ds.custom_billed_price ? `\nBilled Price on Parcel Slip: ₹${Number(ds.custom_billed_price).toLocaleString('en-IN')}` : ''}${isDropship && ds.custom_discount ? `\nDiscount on Slip: ₹${Number(ds.custom_discount).toLocaleString('en-IN')}` : ''}\nStatus: Pending Cashfree Payment\nNotes: ${verified.notes || 'None'}`,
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

    // Check if there is an existing pending_payment Cashfree order for this user/phone created in the last 2 hours
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    let existingPendingQuery = supabase
      .from('orders')
      .select('id, order_number')
      .eq('status', 'pending_payment')
      .eq('payment_method', 'cashfree')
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
      await supabase
        .from('orders')
        .update({ ...orderPayload, order_number: resolvedOrderNumber })
        .eq('id', dbOrderId);
    } else {
      const { data: dbOrder, error: dbError } = await supabase
        .from('orders')
        .insert(orderPayload)
        .select('id, order_number')
        .single();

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
      order_amount: chargeInr,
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
      order_note: `Weave365 Order #${dbOrderId.slice(0, 8)} (${orderCurrency} ${chargeInr})`,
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
    const finalAmount = chargeInr;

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

    // 3. Update Supabase with cf_order_id & session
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
        order_amount: cfData.order_amount || finalAmount,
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

    if (isPaid) {
      const supabase = getSupabaseAdmin();
      const updatePayload = {
        status: 'paid',
        payment_method: 'cashfree',
      };
      if (order_id) {
        updatePayload.cf_order_id = order_id;
      }

      // Only flip pending_payment -> paid. The status filter makes this atomic and idempotent,
      // so repeat verifies can never downgrade an order that has already progressed (shipped, etc.).
      let targetOrderId = db_order_id;
      if (db_order_id) {
        await supabase
          .from('orders')
          .update(updatePayload)
          .eq('id', db_order_id)
          .eq('status', 'pending_payment');
      } else if (order_id) {
        const { data: updatedRows } = await supabase
          .from('orders')
          .update(updatePayload)
          .eq('cf_order_id', order_id)
          .eq('status', 'pending_payment')
          .select('id');
        if (updatedRows && updatedRows.length > 0) {
          targetOrderId = updatedRows[0].id;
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

      let order3NF = null;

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

    return Response.json(
      {
        success: true,
        order_status: orderStatus,
        is_paid: isPaid,
        order_amount: cfOrder.order_amount,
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

              const isQuarterly = (orderData?.order_tags?.billing_cycle === 'quarterly')
                || (Number(keyRecord.subscription_amount) > 500)
                || cfOrderId.includes('_3M_')
                || (Number(orderData?.order_amount) > 500);
              const durationDays = isQuarterly ? 90 : 30;

              const now = new Date();
              const currentExpiryMs = keyRecord.subscription_expires_at ? new Date(keyRecord.subscription_expires_at).getTime() : 0;
              const baseMs = (currentExpiryMs > now.getTime()) ? currentExpiryMs : now.getTime();
              const expiresAt = new Date(baseMs + durationDays * 24 * 60 * 60 * 1000).toISOString();
              const plan = orderData?.order_tags?.plan || keyRecord.subscription_plan || 'growth';
              const isPro = plan === 'pro';
              const price = Number(orderData?.order_amount) || Number(keyRecord.subscription_amount) || (isQuarterly ? (isPro ? 1422 : 852) : (isPro ? 499 : 299));

              await supabase
                .from('api_keys')
                .update({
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
                })
                .eq('id', keyRecord.id);

              try {
                await supabase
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
        const { data: indexedOrders } = await supabase
          .from('orders')
          .select('id, status, message, cf_order_id, cf_payment_id')
          .eq('cf_order_id', cfOrderId)
          .limit(1);

        if (indexedOrders && indexedOrders.length > 0) {
          target = indexedOrders[0];
        } else {
          // Fallback to message search for legacy orders created before migration
          const { data: legacyOrders } = await supabase
            .from('orders')
            .select('id, status, message, cf_order_id, cf_payment_id')
            .ilike('message', `%${cfOrderId}%`)
            .limit(1);
          if (legacyOrders && legacyOrders.length > 0) {
            target = legacyOrders[0];
          }
        }

        if (target) {
          // Only flip pending_payment -> paid (atomic via the status filter). A late or duplicate
          // webhook must not revert an order that is already paid/shipped/delivered.
          if (target.status === 'pending_payment') {
            await supabase
              .from('orders')
              .update({
                status: 'paid',
                payment_method: 'cashfree',
                cf_order_id: cfOrderId,
                cf_payment_id: paymentId ? String(paymentId) : (target.cf_payment_id || null),
                message: `${target.message || ''}\n\n[Webhook Confirmed] Payment ID: ${paymentId || 'N/A'} at ${new Date().toISOString()}`,
              })
              .eq('id', target.id)
              .eq('status', 'pending_payment');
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
 * Discards unfulfilled/abandoned draft order if user dismisses Cashfree payment modal without paying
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
    // Safety check: ONLY delete rows that are still in 'pending_payment' status (never touch paid orders)
    let query = supabase.from('orders').delete().eq('status', 'pending_payment');
    if (db_order_id) {
      query = query.eq('id', db_order_id);
    } else if (order_id) {
      query = query.eq('cf_order_id', order_id);
    }

    const { error: delError } = await query;
    if (delError) {
      console.warn('[Cashfree cancelOrder] Supabase deletion error:', delError);
      return Response.json(
        { success: false, error: delError.message },
        { status: 500, headers: corsHeaders }
      );
    }

    return Response.json(
      { success: true, message: 'Unpaid order draft deleted.' },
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

