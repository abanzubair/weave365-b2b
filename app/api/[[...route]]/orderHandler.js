/**
 * @file app/api/[[...route]]/orderHandler.js
 * @description Server-Side Order Placement, International Quote Request, and Admin Quote Finalization Handler.
 * Never trusts client-supplied item prices, shipping fees, coupon discounts, or user_id.
 */

import { createClient } from '@supabase/supabase-js';
import { sendBuyerOrderConfirmationEmail } from './buyerEmailService.js';
import { sendResellerInvoiceEmail } from './resellerInvoiceEmailService.js';
import { recordCouponUsage } from './couponsHandler.js';
import { getExchangeRates, DEFAULT_BASELINE_RATES } from '../../../src/services/exchangeRateService.js';
import { roundCurrency, formatCurrency } from '../../../src/services/pricingService.js';
import { convertShippingInrToCurrency } from '../../../src/services/internationalShippingService.js';
import {
  insertOrderWithSchemaFallback,
  updateOrderWithSchemaFallback,
  verifyOrderPricing,
} from '../../../src/services/orderPricingVerifier.js';
import { isWholesaleProduct } from '../../../src/utils/categoryHelpers.js';

export const runtime = 'edge';

let _mockSupabaseAdmin = null;
let _mockCatalog = null;
let _mockExchangeRates = null;
let _mockPartners = null;

export function _setSupabaseAdminForTesting(client) {
  _mockSupabaseAdmin = client || null;
}
export function _setCatalogForTesting(catalog) {
  _mockCatalog = Array.isArray(catalog) ? catalog : null;
}
export function _setExchangeRatesForTesting(rates) {
  _mockExchangeRates = rates || null;
}
export function _setPartnersForTesting(partners) {
  _mockPartners = Array.isArray(partners) ? partners : null;
}

function getSupabaseAdmin() {
  if (_mockSupabaseAdmin) return _mockSupabaseAdmin;
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !supabaseServiceKey) return null;
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false },
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

async function verifyAdminCaller(request, supabase) {
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token || !supabase?.auth?.getUser) {
    return { ok: false, status: 401, error: 'Missing admin authentication token.' };
  }

  const { data: { user: authUser } = {}, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !authUser?.email) {
    return { ok: false, status: 401, error: 'Invalid or expired admin session token.' };
  }

  const adminEmails = String(process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const userEmail = authUser.email.trim().toLowerCase();
  if (adminEmails.includes(userEmail)) {
    return { ok: true, user: authUser };
  }

  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', authUser.id)
      .maybeSingle();
    if (profile?.role === 'admin') {
      return { ok: true, user: authUser };
    }
  } catch {}

  return { ok: false, status: 403, error: 'Forbidden: Admin privileges required.' };
}

async function handleFinalizeShippingQuote({ request, supabase, body, corsHeaders }) {
  const authCheck = await verifyAdminCaller(request, supabase);
  if (!authCheck.ok) {
    return Response.json(
      { success: false, error: authCheck.error },
      { status: authCheck.status, headers: corsHeaders }
    );
  }

  const orderId = String(body?.order_id || body?.id || '').trim();
  const sourceTable = String(body?.source_table || body?.sourceTable || 'orders').trim() === 'api_orders'
    ? 'api_orders'
    : 'orders';
  const shippingFeeInr = Number(body?.shipping_fee_inr ?? body?.shippingFeeInr ?? 0);
  const shippingPartner = String(body?.shipping_partner || body?.shippingPartner || '').trim();
  const shippingZone = String(body?.shipping_zone || body?.shippingZone || '').trim() || null;
  const billedWeightKg = Number(body?.billed_weight_kg ?? body?.billedWeightKg ?? 0) || 0;
  const extraNotes = String(body?.shipping_notes || body?.notes || '').trim();

  if (!orderId) {
    return Response.json({ success: false, error: 'order_id is required.' }, { status: 400, headers: corsHeaders });
  }
  if (!Number.isFinite(shippingFeeInr) || shippingFeeInr <= 0) {
    return Response.json({ success: false, error: 'shipping_fee_inr must be greater than 0.' }, { status: 400, headers: corsHeaders });
  }
  if (!shippingPartner) {
    return Response.json({ success: false, error: 'shipping_partner is required.' }, { status: 400, headers: corsHeaders });
  }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com').replace(/\/+$/, '');
  const nowIso = new Date().toISOString();

  if (sourceTable === 'api_orders') {
    const { data: apiOrd, error: fetchErr } = await supabase
      .from('api_orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr || !apiOrd) {
      return Response.json({ success: false, error: 'API order not found.' }, { status: 404, headers: corsHeaders });
    }

    const items = Array.isArray(apiOrd.items) ? apiOrd.items : [];
    const itemsSubtotal = items.reduce((acc, it) => {
      const wp = Number(it.wholesale_price ?? it.price ?? it.unit_price ?? 0);
      const qty = Math.max(1, parseInt(it.quantity || 1, 10));
      return acc + wp * qty;
    }, 0);
    const wholesaleSubtotalInr = Number(apiOrd.wholesale_subtotal_inr || 0) > 0
      ? Number(apiOrd.wholesale_subtotal_inr)
      : itemsSubtotal;
    const resolvedWeightKg = billedWeightKg > 0 ? billedWeightKg : Number(apiOrd.billed_weight_kg || 0);
    const totalPayableInr = roundCurrency(wholesaleSubtotalInr + shippingFeeInr, 'INR');
    const quoteNote = `[Shipping Quote Finalized: ${shippingPartner}${shippingZone ? ` (${shippingZone})` : ''}${resolvedWeightKg > 0 ? `, ${resolvedWeightKg} kg` : ''} — ₹${shippingFeeInr.toLocaleString('en-IN')} at ${nowIso}]${extraNotes ? ` | ${extraNotes}` : ''}`;

    const fullPatch = {
      status: 'payment_pending',
      shipping_fee_inr: shippingFeeInr,
      total_wholesale_inr: totalPayableInr,
      shipping_partner: shippingPartner,
      shipping_zone: shippingZone,
      ...(resolvedWeightKg > 0 ? { billed_weight_kg: resolvedWeightKg } : {}),
      shipping_notes: `${apiOrd.shipping_notes ? `${apiOrd.shipping_notes} | ` : ''}${quoteNote}`,
      updated_at: nowIso,
    };

    let updRes = await supabase.from('api_orders').update(fullPatch).eq('id', apiOrd.id).select().single();
    if (updRes.error && /column|schema cache/i.test(String(updRes.error.message || ''))) {
      const { shipping_partner: _sp, shipping_zone: _sz, ...basePatch } = fullPatch;
      updRes = await supabase.from('api_orders').update(basePatch).eq('id', apiOrd.id).select().single();
    }
    if (updRes.error) {
      return Response.json({ success: false, error: updRes.error.message }, { status: 500, headers: corsHeaders });
    }

    // Dispatch updated reseller invoice & payment link email
    let resellerEmail = (apiOrd.sender_email || '').trim().toLowerCase();
    if (!resellerEmail && apiOrd.user_id) {
      try {
        const { data: prof } = await supabase.from('profiles').select('email').eq('id', apiOrd.user_id).maybeSingle();
        if (prof?.email) resellerEmail = prof.email.trim().toLowerCase();
      } catch {}
    }
    if (resellerEmail) {
      await sendResellerInvoiceEmail({
        order: updRes.data || apiOrd,
        resellerOrderId: apiOrd.reseller_order_id,
        totalWholesaleAmount: wholesaleSubtotalInr,
        wholesaleSubtotalInr,
        shippingFeeInr,
        totalPayableInr,
        isInternational: true,
        destinationCountry: apiOrd.recipient_country || apiOrd.recipient_country_code || '',
        billedWeightKg: resolvedWeightKg,
        shippingPartner,
        shippingZone,
        awaitingQuote: false,
        items,
        recipientName: apiOrd.recipient_name,
        shippingAddress: [apiOrd.recipient_address, apiOrd.recipient_city, apiOrd.recipient_state, apiOrd.recipient_country].filter(Boolean).join(', '),
        recipientEmail: resellerEmail,
        paymentLink: `${siteUrl}/order-tracking/${apiOrd.id}?pay=1`,
        supabase,
      }).catch(() => {});
    }

    return Response.json({
      success: true,
      order: updRes.data,
      shipping_fee_inr: shippingFeeInr,
      total_payable_inr: totalPayableInr,
      shipping_partner: shippingPartner,
      shipping_zone: shippingZone,
    }, { status: 200, headers: corsHeaders });
  }

  // Storefront `orders` table
  const { data: ord, error: ordErr } = await supabase
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle();

  if (ordErr || !ord) {
    return Response.json({ success: false, error: 'Order not found.' }, { status: 404, headers: corsHeaders });
  }

  let rates = DEFAULT_BASELINE_RATES;
  if (_mockExchangeRates && typeof _mockExchangeRates === 'object') {
    rates = { ...DEFAULT_BASELINE_RATES, ..._mockExchangeRates, INR: 1 };
  } else {
    try {
      const rateRes = await getExchangeRates();
      if (rateRes?.rates) rates = { ...DEFAULT_BASELINE_RATES, ...rateRes.rates, INR: 1 };
    } catch {}
  }

  const displayCurrency = String(ord.display_currency || ord.currency || 'INR').trim().toUpperCase() || 'INR';
  const displayShipping = displayCurrency === 'INR'
    ? roundCurrency(shippingFeeInr, 'INR')
    : convertShippingInrToCurrency(shippingFeeInr, displayCurrency, rates);

  const prevDisplayShipping = Number(ord.shipping_amount || 0);
  const prevDisplayTotal = Number(ord.display_amount ?? ord.total_amount ?? 0);
  const itemsNetDisplay = Math.max(0, roundCurrency(prevDisplayTotal - prevDisplayShipping, displayCurrency));
  const nextDisplayTotal = roundCurrency(itemsNetDisplay + displayShipping, displayCurrency);

  const prevBaseInr = Number(ord.base_inr_total || 0);
  const prevShippingInr = displayCurrency === 'INR'
    ? prevDisplayShipping
    : (Number(rates?.[displayCurrency]) > 0 ? roundCurrency(prevDisplayShipping / Number(rates[displayCurrency]), 'INR') : 0);
  const itemsNetInr = prevBaseInr > 0
    ? Math.max(0, roundCurrency(prevBaseInr - prevShippingInr, 'INR'))
    : (displayCurrency === 'INR'
        ? itemsNetDisplay
        : (Number(rates?.[displayCurrency]) > 0 ? roundCurrency(itemsNetDisplay / Number(rates[displayCurrency]), 'INR') : 0));
  const nextBaseInrTotal = roundCurrency(itemsNetInr + shippingFeeInr, 'INR');
  const resolvedWeightKg = billedWeightKg > 0 ? billedWeightKg : Number(ord.billed_weight_kg || 0);

  const quoteNote = `\n[Shipping Quote Finalized: ${shippingPartner}${shippingZone ? ` (${shippingZone})` : ''}${resolvedWeightKg > 0 ? `, ${resolvedWeightKg} kg` : ''} — ₹${shippingFeeInr.toLocaleString('en-IN')} (${formatCurrency(displayShipping, displayCurrency)}) at ${nowIso}]${extraNotes ? ` | ${extraNotes}` : ''}`;

  const orderUpdate = {
    status: 'payment_pending',
    payment_status: 'QUOTED_PAYMENT_PENDING',
    shipping_partner: shippingPartner,
    shipping_zone: shippingZone,
    ...(resolvedWeightKg > 0 ? { billed_weight_kg: resolvedWeightKg } : {}),
    shipping_amount: displayShipping,
    display_amount: nextDisplayTotal,
    total_amount: nextDisplayTotal,
    base_inr_total: nextBaseInrTotal,
    shipping_notes: `${ord.shipping_notes ? `${ord.shipping_notes} | ` : ''}${quoteNote.trim()}`,
    message: `${ord.message || ''}${quoteNote}`,
    updated_at: nowIso,
  };

  const updRes = await updateOrderWithSchemaFallback(supabase, ord.id, orderUpdate, '*');
  if (updRes?.error) {
    return Response.json({ success: false, error: updRes.error.message }, { status: 500, headers: corsHeaders });
  }

  const resendApiKey = process.env.RESEND_API_KEY;
  if (resendApiKey && ord.email && ord.email.includes('@')) {
    const fromEmail = process.env.RESEND_PAYMENTS_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || 'payments@updates.weave365.com';
    const orderRef = ord.order_number || `ORD-${ord.id.slice(0, 8).toUpperCase()}`;
    const trackUrl = `${siteUrl}/order-tracking/${encodeURIComponent(orderRef)}`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; color: #18181b;">
        <div style="font-size: 12px; font-weight: 600; letter-spacing: 0.2em; text-transform: uppercase; border-bottom: 1px solid #f4f4f5; padding-bottom: 16px;">WEAVE 365</div>
        <h2 style="margin: 24px 0 8px; font-size: 20px;">Your International Shipping Quote is Ready</h2>
        <p style="margin: 0 0 16px; color: #52525b; font-size: 14px; line-height: 1.6;">
          Order <strong>#${escapeHtml(orderRef)}</strong> has been quoted via <strong>${escapeHtml(shippingPartner)}</strong>${shippingZone ? ` (${escapeHtml(shippingZone)})` : ''}.
        </p>
        <div style="background: #fafafa; border: 1px solid #e4e4e7; border-radius: 6px; padding: 14px 18px; margin-bottom: 20px; font-size: 13px;">
          <div><strong>Shipping Fee:</strong> ${escapeHtml(formatCurrency(displayShipping, displayCurrency))}</div>
          <div style="margin-top: 6px;"><strong>Total Payable:</strong> ${escapeHtml(formatCurrency(nextDisplayTotal, displayCurrency))}</div>
        </div>
        <a href="${trackUrl}" style="display: inline-block; background: #18181b; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 4px; font-size: 13px; font-weight: 500;">Complete Payment &rarr;</a>
      </div>`;
    fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${resendApiKey}` },
      body: JSON.stringify({
        from: `Weave 365 <${fromEmail}>`,
        to: ord.email,
        subject: `Shipping Quote Ready for Order #${orderRef} (${formatCurrency(nextDisplayTotal, displayCurrency)})`,
        html,
      }),
    }).catch(() => {});
  }

  return Response.json({
    success: true,
    order: updRes?.data?.[0] || { ...ord, ...orderUpdate },
    shipping_fee_inr: shippingFeeInr,
    display_shipping: displayShipping,
    display_currency: displayCurrency,
    display_amount: nextDisplayTotal,
    base_inr_total: nextBaseInrTotal,
    shipping_partner: shippingPartner,
    shipping_zone: shippingZone,
  }, { status: 200, headers: corsHeaders });
}

export async function POST(request) {
  const corsHeaders = getCorsHeaders(request);

  try {
    const body = await request.json();
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return Response.json(
        { success: false, error: 'Server database configuration is missing.' },
        { status: 500, headers: corsHeaders }
      );
    }

    const action = String(body?.action || '').trim().toLowerCase();
    if (action === 'finalize_shipping_quote') {
      return handleFinalizeShippingQuote({ request, supabase, body, corsHeaders });
    }

    const isQuoteRequest = action === 'request_shipping_quote' || action === 'quote_request';
    const payment_method = isQuoteRequest ? 'quote_request' : String(body?.payment_method || 'upi').trim();

    const verified = await verifyOrderPricing({
      request,
      supabase,
      body,
      gateway: isQuoteRequest ? 'quote_request' : 'storefront_order',
      catalogOverride: _mockCatalog,
      exchangeRatesOverride: _mockExchangeRates,
      partnersOverride: _mockPartners,
      allowAwaitingQuote: isQuoteRequest,
    });

    if (!verified.ok) {
      return Response.json(
        { success: false, code: verified.code || 'VALIDATION_FAILED', error: verified.error },
        { status: verified.status || 400, headers: corsHeaders }
      );
    }

    // Defense-in-depth: explicitly reject any wholesale SKU on retail /api/orders
    const hasWholesaleItem = Array.isArray(verified.verifiedItems) && verified.verifiedItems.some((it) => isWholesaleProduct(it));
    const hasRawWholesaleItem = Array.isArray(body?.items) && body.items.some((it) => {
      if (isWholesaleProduct(it)) return true;
      if (Array.isArray(_mockCatalog) && _mockCatalog.length > 0) {
        const sku = String(it?.sku || it?.variant_code || it?.product_id || it?.id || '').trim().toLowerCase();
        if (!sku) return false;
        const baseSku = sku.includes('-') ? sku.split('-')[0].trim() : sku;
        return _mockCatalog.some((p) => {
          if (!isWholesaleProduct(p)) return false;
          const pId = String(p?.id || p?.sku || p?.legacy_id || '').trim().toLowerCase();
          const pGroup = String(p?.groupKey || '').trim().toLowerCase();
          if (pId === sku || pId === baseSku || pGroup === sku || pGroup === baseSku) return true;
          return Array.isArray(p?.variants) && p.variants.some((v) => String(v?.code || v?.sku || '').trim().toLowerCase() === sku);
        });
      }
      return false;
    });
    if (hasWholesaleItem || hasRawWholesaleItem) {
      return Response.json(
        {
          success: false,
          code: 'UNAUTHORIZED_PRODUCT',
          error: 'Wholesale products cannot be ordered via retail checkout. Please submit an inquiry on /wholesale.',
        },
        { status: 403, headers: corsHeaders }
      );
    }

    const d = verified.deliveryDetails;
    const ds = verified.dropshipDetails || {};
    const orderCurrency = verified.displayCurrency;
    const billedWeightForDb = d.countryCode === 'IN'
      ? verified.billedWeightKg
      : (verified.billedSlabKg || verified.billedWeightKg || 0);

    const orderItemsSummary = verified.verifiedItems.map((it, idx) =>
      `${idx + 1}. ${it.product_title || 'Item'} (Code: ${it.variant_code || 'N/A'}, Color: ${it.color || 'Standard'}) x ${it.quantity} @ ${formatCurrency(it.price || 0, orderCurrency)}`
    ).join('\n');

    const paymentLabel = isQuoteRequest
      ? 'International Shipping Quote Request'
      : payment_method === 'cod'
        ? 'Cash on Delivery (COD)'
        : payment_method === 'whatsapp'
          ? 'Direct WhatsApp Confirmation'
          : 'Instant UPI / QR Transfer';

    const dropshipPricingNote = verified.isDropship && ds.custom_billed_price
      ? `\nBilled Price on Parcel Slip: ${orderCurrency === 'INR' ? '₹' : `${orderCurrency} `}${Number(ds.custom_billed_price).toLocaleString(orderCurrency === 'INR' ? 'en-IN' : 'en-US')}${ds.custom_discount ? `\nDiscount on Slip: ${orderCurrency === 'INR' ? '₹' : `${orderCurrency} `}${Number(ds.custom_discount).toLocaleString(orderCurrency === 'INR' ? 'en-IN' : 'en-US')}` : ''}`
      : '';

    const shippingSummaryLine = isQuoteRequest
      ? `International Shipping: Pending Quote (${billedWeightForDb} kg)`
      : verified.shippingPartner
        ? `Shipping: ${verified.shippingPartner}${verified.shippingZone ? ` (${verified.shippingZone})` : ''} (+${formatCurrency(verified.displayShipping, orderCurrency)})`
        : verified.shippingSpeed === 'expedited'
          ? `Shipping: Expedited (2-3 Days)${verified.displayShipping > 0 ? ` (+${formatCurrency(verified.displayShipping, orderCurrency)})` : ''}`
          : `Shipping: ${verified.displayShipping > 0 ? `Standard (+${formatCurrency(verified.displayShipping, orderCurrency)})` : 'Standard Free (4-5 Days)'}`;

    const orderMessage = verified.isDropship
      ? `DIRECT DROPSHIP ORDER (BLIND PACKAGING)\nPayment: ${paymentLabel}\nTotal: ${formatCurrency(verified.displayAmount, orderCurrency)} (${orderCurrency})\nCurrency: ${orderCurrency}\n${shippingSummaryLine}${dropshipPricingNote}\n\nSender (Parcel Label):\nName: ${ds.sender_name || 'Reseller'}\nPhone: ${ds.sender_phone || 'N/A'}\nAddress: ${ds.sender_address || ''}, ${ds.sender_city || ''}, ${ds.sender_state || ''} - ${ds.sender_pincode || ''}\nCountry: ${verified.senderCountry || 'India'}\n\nDeliver To (Recipient):\nName: ${d.fullName}\nPhone: ${d.phone}\nAddress: ${d.addr1}${d.addr2 ? ', ' + d.addr2 : ''}\nCity: ${d.city}, ${d.state} - ${d.pincode}\nCountry: ${d.countryName}\nPackaging: ${ds.packing_preference || 'Blind Shipping'}\n\nItems:\n${orderItemsSummary}${verified.notes ? '\n\nNotes: ' + verified.notes : ''}`
      : `B2B ORDER (${paymentLabel})\nTotal: ${formatCurrency(verified.displayAmount, orderCurrency)} (${orderCurrency})\nCurrency: ${orderCurrency}\n${shippingSummaryLine}\n\nDelivery Address:\nName: ${d.fullName}\nPhone: ${d.phone}\nEmail: ${verified.email || 'N/A'}\nAddress: ${d.addr1}${d.addr2 ? ', ' + d.addr2 : ''}\nCity: ${d.city}, ${d.state} - ${d.pincode}\nCountry: ${d.countryName}\n\nItems:\n${orderItemsSummary}${verified.notes ? '\n\nNotes: ' + verified.notes : ''}`;

    const orderNumber = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const orderPayload = {
      order_number: orderNumber,
      user_id: verified.verifiedUserId,
      email: verified.email,
      buyer_name: verified.isDropship ? (ds.sender_name || d.fullName) : d.fullName,
      business_name: verified.isDropship ? (ds.sender_name || null) : d.businessName,
      phone: verified.isDropship ? (ds.sender_phone || d.phone) : d.phone,
      pincode: d.pincode,
      status: isQuoteRequest ? 'awaiting_shipping_quote' : 'new',
      payment_method,
      payment_gateway: isQuoteRequest ? 'quote_request' : payment_method,
      payment_status: isQuoteRequest ? 'AWAITING_QUOTE' : 'CREATED',
      total_amount: verified.displayAmount,
      currency: orderCurrency,
      display_currency: orderCurrency,
      display_amount: verified.displayAmount,
      base_inr_total: verified.baseInrTotal,
      country_code: d.countryCode,
      country_name: d.countryName,
      shipping_speed: verified.shippingSpeed,
      shipping_amount: isQuoteRequest ? 0 : verified.displayShipping,
      shipping_partner: isQuoteRequest ? null : (verified.shippingPartner || null),
      shipping_zone: isQuoteRequest ? null : (verified.shippingZone || null),
      billed_weight_kg: billedWeightForDb,
      coupon_code: verified.couponCode,
      coupon_discount: verified.displayDiscount,
      message: orderMessage,
      is_dropship: verified.isDropship,
      dropship_sender_name: verified.isDropship ? (ds.sender_name || null) : null,
      dropship_sender_phone: verified.isDropship ? (ds.sender_phone || null) : null,
      dropship_sender_address: verified.isDropship ? (ds.sender_address || null) : null,
      dropship_sender_city: verified.isDropship ? (ds.sender_city || null) : null,
      dropship_sender_state: verified.isDropship ? (ds.sender_state || null) : null,
      dropship_sender_pincode: verified.isDropship ? (ds.sender_pincode || null) : null,
      dropship_recipient_name: d.fullName,
      dropship_recipient_phone: d.phone,
      dropship_recipient_address: `${d.addr1}${d.addr2 ? ', ' + d.addr2 : ''}`,
      dropship_recipient_city: d.city,
      dropship_recipient_state: d.state,
      dropship_recipient_pincode: d.pincode,
      dropship_packing_preference: verified.isDropship ? (ds.packing_preference || 'Blind Packaging') : null,
      items: verified.verifiedItems,
    };

    const { data: insertedOrder, error: insertError } = await insertOrderWithSchemaFallback(
      supabase,
      orderPayload,
      'id, order_number, created_at'
    );

    if (insertError) {
      console.error('[orderHandler] Database insertion failed:', insertError);
      return Response.json(
        { success: false, error: 'Database order registration failed: ' + insertError.message },
        { status: 500, headers: corsHeaders }
      );
    }

    const orderId = insertedOrder?.id;
    const resolvedOrderNumber = insertedOrder?.order_number || orderNumber;

    if (verified.couponCode) {
      await recordCouponUsage(supabase, {
        couponCode: verified.couponCode,
        orderId,
        orderNumber: resolvedOrderNumber,
        userId: verified.verifiedUserId,
        email: verified.email,
        phone: d.phone,
        discountAmount: verified.displayDiscount,
        orderTotal: verified.displayAmount,
        currency: orderCurrency,
      });
    }

    let normalizedOrder = null;
    try {
      const { data: fetched3NF } = await supabase
        .from('orders')
        .select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)')
        .eq('id', orderId)
        .maybeSingle();
      if (fetched3NF) normalizedOrder = fetched3NF;
    } catch {}

    const resendApiKey = process.env.RESEND_API_KEY;
    if (resendApiKey) {
      const fromEmail = process.env.RESEND_NOTIFICATIONS_FROM_EMAIL || process.env.RESEND_DEFAULT_FROM_EMAIL || 'notifications@updates.weave365.com';
      const targetEmail = process.env.NEXT_PUBLIC_STORE_EMAIL || 'weave365@gmail.com';
      const totalFormatted = formatCurrency(verified.displayAmount, orderCurrency);

      const itemsRowsHtml = verified.verifiedItems.map((item, idx) => `
        <tr>
          <td style="padding: 10px; border-bottom: 1px solid #e5e7eb;">${idx + 1}</td>
          <td style="padding: 10px; border-bottom: 1px solid #e5e7eb;">
            <strong>${escapeHtml(item.product_title || 'Handloom Saree / Textile')}</strong>
            <br/><span style="font-size: 11px; color: #6b7280;">Color: ${escapeHtml(item.color || 'Standard')} | Code: ${escapeHtml(item.variant_code || 'N/A')}</span>
          </td>
          <td style="padding: 10px; border-bottom: 1px solid #e5e7eb; text-align: center;">${item.quantity || 1}</td>
          <td style="padding: 10px; border-bottom: 1px solid #e5e7eb; text-align: right;">${escapeHtml(formatCurrency(item.total_price ?? ((item.price || 0) * (item.quantity || 1)), orderCurrency))}</td>
        </tr>
      `).join('');

      const safeFullName = escapeHtml(d.fullName).replace(/[\r\n]/g, ' ');
      const emailSubject = isQuoteRequest
        ? `📦 Shipping Quote Request #${resolvedOrderNumber}: ${d.fullName.replace(/[\r\n]/g, ' ')} (${d.countryName}, ${billedWeightForDb} kg)`
        : `🎉 New Order #${resolvedOrderNumber || orderId?.slice(0, 8)}: ${d.fullName.replace(/[\r\n]/g, ' ')} (${totalFormatted}) - ${paymentLabel}`;
      const emailHtml = `
        <!DOCTYPE html>
        <html>
        <head><meta charset="utf-8"></head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f8fafc; color: #0f172a; margin: 0; padding: 30px 15px;">
          <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
            <div style="background: #0f172a; color: #ffffff; padding: 24px; text-align: center;">
              <h1 style="margin: 0 0 6px 0; font-size: 20px; font-weight: 700;">${isQuoteRequest ? 'INTERNATIONAL SHIPPING QUOTE REQUEST' : 'NEW WEAVE 365 ORDER RECEIVED'}</h1>
              <p style="margin: 0; font-size: 13px; color: #94a3b8;">Order Ref: ${escapeHtml(resolvedOrderNumber)} &middot; ID: ${escapeHtml(orderId)}</p>
            </div>
            <div style="padding: 24px;">
              <div style="background: #f1f5f9; padding: 14px 18px; border-radius: 8px; margin-bottom: 20px;">
                <p style="margin: 0 0 6px 0; font-size: 14px;"><strong>Payment Method:</strong> ${escapeHtml(paymentLabel)}</p>
                <p style="margin: 0 0 6px 0; font-size: 14px;"><strong>${isQuoteRequest ? 'Items Subtotal' : 'Order Total'}:</strong> ${escapeHtml(totalFormatted)}</p>
                <p style="margin: 0 0 6px 0; font-size: 14px;"><strong>Shipping Mode:</strong> ${verified.isDropship ? 'White-Label Dropship' : 'Standard Delivery'}${billedWeightForDb > 0 ? ` (${escapeHtml(billedWeightForDb)} kg)` : ''}</p>
                ${verified.notes ? `<p style="margin: 0; font-size: 14px; color: #0369a1;"><strong>Notes:</strong> ${escapeHtml(verified.notes)}</p>` : ''}
              </div>
              <h3 style="font-size: 14px; text-transform: uppercase; color: #64748b; margin: 0 0 10px 0;">Delivery Address</h3>
              <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #334155; background: #fafafa; padding: 12px; border-radius: 6px; border: 1px solid #f1f5f9;">
                <strong>${safeFullName}</strong><br/>
                Phone: ${escapeHtml(d.phone)}<br/>
                ${verified.email ? 'Email: ' + escapeHtml(verified.email) + '<br/>' : ''}
                ${escapeHtml(d.addr1)}${d.addr2 ? ', ' + escapeHtml(d.addr2) : ''}<br/>
                ${escapeHtml(d.city)}, ${escapeHtml(d.state)} - ${escapeHtml(d.pincode)}<br/>
                ${escapeHtml(d.countryName)}
              </p>
              <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
                <thead>
                  <tr style="background: #f8fafc; border-bottom: 2px solid #e2e8f0;">
                    <th style="padding: 8px; text-align: left;">#</th>
                    <th style="padding: 8px; text-align: left;">Product</th>
                    <th style="padding: 8px; text-align: center;">Qty</th>
                    <th style="padding: 8px; text-align: right;">Total</th>
                  </tr>
                </thead>
                <tbody>${itemsRowsHtml}</tbody>
              </table>
            </div>
          </div>
        </body>
        </html>`;

      fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendApiKey}`,
        },
        body: JSON.stringify({
          from: `Weave365 Orders <${fromEmail}>`,
          to: targetEmail,
          reply_to: verified.email || undefined,
          subject: emailSubject,
          html: emailHtml,
        }),
      }).catch((err) => console.error('[orderHandler] Resend notification dispatch error:', err));

      if (!isQuoteRequest && verified.email && verified.email.includes('@')) {
        sendBuyerOrderConfirmationEmail({
          orderId,
          order: normalizedOrder || { ...orderPayload, id: orderId, order_number: resolvedOrderNumber },
          supabase,
        }).catch((err) => console.error('[orderHandler] Buyer confirmation email dispatch error:', err));
      }
    }

    return Response.json(
      {
        success: true,
        orderId,
        orderNumber: resolvedOrderNumber,
        status: orderPayload.status,
        payment_status: orderPayload.payment_status,
        billed_weight_kg: billedWeightForDb,
        display_currency: orderCurrency,
        display_amount: verified.displayAmount,
        shipping_amount: orderPayload.shipping_amount,
        shipping_partner: orderPayload.shipping_partner,
        shipping_zone: orderPayload.shipping_zone,
        message: isQuoteRequest
          ? 'International shipping quote request submitted. Our export team will confirm courier charges shortly.'
          : 'Order registered successfully.',
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[orderHandler] Unexpected error:', err);
    return Response.json(
      { success: false, error: err.message || 'Internal server error processing order.' },
      { status: 500, headers: corsHeaders }
    );
  }
}
