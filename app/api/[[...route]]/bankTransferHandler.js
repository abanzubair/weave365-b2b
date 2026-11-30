/**
 * @file app/api/[[...route]]/bankTransferHandler.js
 * @description Server-side handler for International Direct Bank Transfer (SBI SWIFT / Wire).
 *
 * Handles:
 * 1. POST /api/bank-transfer/create-order -> Creates international order with status 'awaiting_bank_transfer',
 *    returns Proforma Invoice + SBI SWIFT details + mandatory export purpose string, and emails Proforma Invoice.
 * 2. POST /api/bank-transfer/submit-proof -> Records customer's SWIFT / wire reference number for admin verification.
 *
 * Environment Variables Required to Activate:
 * - NEXT_PUBLIC_BANK_TRANSFER_ENABLED=true
 * - SBI_BENEFICIARY_NAME
 * - SBI_ACCOUNT_NUMBER
 * - SBI_IFSC_CODE
 * - SBI_SWIFT_CODE
 * - SBI_BRANCH_NAME (optional)
 * - SBI_BANK_ADDRESS (optional)
 * - SBI_IEC_CODE (optional, printed on Proforma Invoice for export compliance)
 */

import { createClient } from '@supabase/supabase-js';
import { formatCurrency } from '../../../src/services/pricingService.js';
import {
  insertOrderWithSchemaFallback,
  verifyOrderPricing,
  verifyRequestUser,
} from '../../../src/services/orderPricingVerifier.js';

export const runtime = 'edge';

const ALLOWED_ORIGINS = [
  'https://www.weave365.com',
  'https://weave365.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getCorsHeaders(request) {
  const origin = request?.headers?.get('origin');
  const isAllowed = origin && (ALLOWED_ORIGINS.includes(origin) || origin.endsWith('.weave365.com'));

  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : 'https://www.weave365.com',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

export function getSbiBankConfig() {
  const bankName = (process.env.SBI_BANK_NAME || 'State Bank of India').trim();
  const beneficiaryName = (process.env.SBI_BENEFICIARY_NAME || '').trim();
  const accountType = (process.env.SBI_ACCOUNT_TYPE || 'Current Account').trim();
  const accountNumber = (process.env.SBI_ACCOUNT_NUMBER || '').trim();
  const ifscCode = (process.env.SBI_IFSC_CODE || '').trim().toUpperCase();
  const swiftCode = (process.env.SBI_SWIFT_CODE || '').trim().toUpperCase();
  const branchName = (process.env.SBI_BRANCH_NAME || '').trim();
  const bankAddress = (process.env.SBI_BANK_ADDRESS || '').trim();
  const iecCode = (process.env.SBI_IEC_CODE || '').trim().toUpperCase();

  return {
    isConfigured: Boolean(beneficiaryName && accountNumber && (swiftCode || ifscCode)),
    bankName,
    beneficiaryName,
    accountType,
    accountNumber,
    ifscCode,
    swiftCode,
    branchName,
    bankAddress,
    iecCode,
  };
}

let _mockSupabaseAdmin = null;
let _mockCatalog = null;
let _mockExchangeRates = null;
export function _setSupabaseAdminForTesting(mockClient) {
  _mockSupabaseAdmin = mockClient || null;
}
export function _setCatalogForTesting(catalogList) {
  _mockCatalog = catalogList || null;
}
export function _setExchangeRatesForTesting(ratesMap) {
  _mockExchangeRates = ratesMap || null;
}

function getSupabaseAdmin() {
  if (_mockSupabaseAdmin) return _mockSupabaseAdmin;

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !supabaseServiceKey) {
    return null;
  }

  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false },
  });
}

async function sendProformaInvoiceEmail({
  email,
  fullName,
  orderNumber,
  totalFormatted,
  orderCurrency,
  purposeNote,
  bankDetails,
  countryName,
  shippingPartner = null,
  billedWeightKg = 0,
}) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey || !email) return;

  const fromEmail = process.env.RESEND_PAYMENTS_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || 'payments@updates.weave365.com';
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com').replace(/\/+$/, '');
  const trackingUrl = `${siteUrl}/order-tracking/${encodeURIComponent(orderNumber)}`;
  const supportWhatsApp = '919919101369';
  const safeOrderNumber = escapeHtml(orderNumber);
  const safeName = escapeHtml(fullName || 'Valued Buyer');
  const safeCountry = escapeHtml(countryName || 'International');
  const orderDate = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const bankRows = [
    ['Bank Name', bankDetails.bankName],
    ['Branch', bankDetails.branchName],
    ['Account Name', bankDetails.beneficiaryName],
    ['Account Type', bankDetails.accountType],
    ['Account Number', bankDetails.accountNumber],
    ['IFSC Code', bankDetails.ifscCode],
    ['SWIFT / BIC', bankDetails.swiftCode],
    ['Bank Address', bankDetails.bankAddress],
    ['Exporter IEC', bankDetails.iecCode],
    ['Reference Note', purposeNote],
  ]
    .filter(([, val]) => Boolean(val))
    .map(([label, val]) => `
      <tr>
        <td style="padding: 10px 16px 10px 0; border-bottom: 1px solid #f4f4f5; font-size: 13px; color: #71717a; width: 32%; vertical-align: top;">
          ${escapeHtml(label)}
        </td>
        <td style="padding: 10px 0; border-bottom: 1px solid #f4f4f5; font-size: 13px; font-weight: 500; color: #18181b; text-align: left; vertical-align: top; ${['Account Number', 'IFSC Code', 'SWIFT / BIC', 'Reference Note'].includes(label) ? "font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;" : ''}">
          ${label === 'Reference Note' ? escapeHtml(val).replace(' - Order #', '<br>Order #') : escapeHtml(val)}
        </td>
      </tr>
    `)
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Bank Transfer Details - Weave 365</title>
</head>
<body style="margin: 0; padding: 0; background-color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #18181b; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #ffffff; margin: 0; padding: 40px 20px;">
    <tr>
      <td align="center" style="padding: 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 640px; background-color: #ffffff; text-align: left;">
          <!-- Header / Wordmark -->
          <tr>
            <td style="padding: 0 0 24px 0; border-bottom: 1px solid #f4f4f5;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <div style="font-size: 12px; font-weight: 600; letter-spacing: 0.22em; text-transform: uppercase; color: #18181b;">
                      WEAVE 365
                    </div>
                  </td>
                  <td align="right" style="vertical-align: top;">
                    <span style="display: inline-block; font-size: 11px; font-weight: 500; color: #27272a; background-color: #f4f4f5; border: 1px solid #e4e4e7; border-radius: 4px; padding: 4px 8px; letter-spacing: 0.04em;">
                      ${safeOrderNumber}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Notice -->
          <tr>
            <td style="padding: 32px 0 24px 0;">
              <h1 style="margin: 0 0 10px 0; font-size: 22px; font-weight: 500; letter-spacing: -0.015em; color: #18181b; line-height: 1.3;">
                Awaiting Bank Transfer
              </h1>
              <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #52525b;">
                Thank you for your order, ${safeName}. Please complete your International SWIFT / Wire transfer using the details below. Your order will be prepared for dispatch as soon as payment is verified.
              </p>
            </td>
          </tr>

          <!-- Metadata Strip -->
          <tr>
            <td style="padding: 0 0 32px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #fafafa; border: 1px solid #f0f0f0; border-radius: 4px;">
                <tr>
                  <td width="50%" style="padding: 14px 18px; border-right: 1px solid #f0f0f0; border-bottom: 1px solid #f0f0f0;">
                    <div style="font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; margin-bottom: 3px;">
                      ORDER DATE
                    </div>
                    <div style="font-size: 13px; font-weight: 500; color: #18181b;">
                      ${escapeHtml(orderDate)}
                    </div>
                  </td>
                  <td width="50%" style="padding: 14px 18px; border-bottom: 1px solid #f0f0f0;">
                    <div style="font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; margin-bottom: 3px;">
                      PAYMENT STATUS
                    </div>
                    <div style="font-size: 13px; font-weight: 500; color: #18181b;">
                      Awaiting Wire Transfer &middot; SWIFT
                    </div>
                  </td>
                </tr>
                <tr>
                  <td width="50%" style="padding: 14px 18px; border-right: 1px solid #f0f0f0;">
                    <div style="font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; margin-bottom: 3px;">
                      AMOUNT DUE
                    </div>
                    <div style="font-size: 13px; font-weight: 600; color: #18181b; font-variant-numeric: tabular-nums;">
                      ${escapeHtml(totalFormatted)} (${escapeHtml(orderCurrency)})
                    </div>
                  </td>
                  <td width="50%" style="padding: 14px 18px;">
                    <div style="font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; margin-bottom: 3px;">
                      DESTINATION
                    </div>
                    <div style="font-size: 13px; font-weight: 500; color: #18181b;">
                      ${safeCountry}${shippingPartner ? ` &middot; ${escapeHtml(shippingPartner)}` : ''}${billedWeightKg > 0 ? ` (${escapeHtml(billedWeightKg)} kg)` : ''}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Bank Details Table -->
          <tr>
            <td style="padding: 0 0 28px 0;">
              <div style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #71717a; margin-bottom: 10px;">
                BANK TRANSFER DETAILS
              </div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse: collapse; border-top: 1px solid #e4e4e7;">
                <tbody>
                  ${bankRows}
                </tbody>
              </table>
            </td>
          </tr>

          <!-- Action Button -->
          <tr>
            <td style="padding: 4px 0 36px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center">
                    <a href="${trackingUrl}" style="display: inline-block; background-color: #18181b; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 500; padding: 13px 28px; border-radius: 4px; letter-spacing: 0.02em;">
                      Track Consignment &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Quiet Help & Footnote -->
          <tr>
            <td style="padding: 28px 0 32px 0; border-top: 1px solid #f4f4f5; text-align: center;">
              <p style="margin: 0; font-size: 12px; line-height: 1.6; color: #71717a;">
                Once transferred, reply directly to this email with your reference or message us on WhatsApp at <a href="https://wa.me/${supportWhatsApp}" style="color: #18181b; text-decoration: underline;">+91 99191 01369</a>.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `Weave 365 <${fromEmail}>`,
        to: [email],
        subject: `Order #${orderNumber} — Bank Transfer Details`,
        html,
      }),
    });
  } catch (err) {
    console.warn('[BankTransfer] Proforma email send note:', err?.message);
  }
}

/**
 * POST /api/bank-transfer/create-order
 */
export async function handleCreateOrder(request) {
  const corsHeaders = getCorsHeaders(request);
  const bankConfig = getSbiBankConfig();

  if (!bankConfig.isConfigured) {
    return Response.json(
      { success: false, error: 'International bank transfer is coming soon. SBI wire details are not configured yet.' },
      { status: 503, headers: corsHeaders }
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return Response.json(
      { success: false, error: 'Server database configuration error (missing service role key).' },
      { status: 503, headers: corsHeaders }
    );
  }

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json(
        { success: false, error: 'Request body must be valid JSON.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const bankDetails = {
      bankName: bankConfig.bankName,
      beneficiaryName: bankConfig.beneficiaryName,
      accountType: bankConfig.accountType,
      accountNumber: bankConfig.accountNumber,
      ifscCode: bankConfig.ifscCode,
      swiftCode: bankConfig.swiftCode,
      branchName: bankConfig.branchName,
      bankAddress: bankConfig.bankAddress,
      iecCode: bankConfig.iecCode,
    };

    const existingOrderId = body?.existing_order_id ? String(body.existing_order_id).trim() : '';
    if (existingOrderId) {
      const { data: quotedOrder, error: fetchErr } = await supabase
        .from('orders')
        .select('*')
        .eq('id', existingOrderId)
        .maybeSingle();

      if (fetchErr || !quotedOrder) {
        return Response.json(
          { success: false, code: 'ORDER_NOT_FOUND', error: 'Quoted order not found.' },
          { status: 404, headers: corsHeaders }
        );
      }

      const quotedStatus = String(quotedOrder.status || '').toLowerCase();
      if (quotedStatus !== 'payment_pending' && quotedStatus !== 'awaiting_bank_transfer') {
        return Response.json(
          { success: false, code: 'INVALID_ORDER_STATUS', error: `Order cannot use Bank Transfer in status "${quotedOrder.status}".` },
          { status: 409, headers: corsHeaders }
        );
      }
      if (String(quotedOrder.country_code || 'IN').toUpperCase() === 'IN') {
        return Response.json(
          { success: false, code: 'BANK_TRANSFER_DOMESTIC_NOT_SUPPORTED', error: 'International bank transfer is only available for international non-Indian orders.' },
          { status: 400, headers: corsHeaders }
        );
      }
      if (!(Number(quotedOrder.shipping_amount || 0) > 0)) {
        return Response.json(
          { success: false, code: 'AWAITING_SHIPPING_QUOTE', error: 'International shipping quote has not been finalized yet.' },
          { status: 400, headers: corsHeaders }
        );
      }

      const resolvedOrderNumber = quotedOrder.order_number || `ORD-${quotedOrder.id.slice(0, 8).toUpperCase()}`;
      const orderCurrency = quotedOrder.display_currency || quotedOrder.currency || 'USD';
      const orderAmount = Number(quotedOrder.display_amount ?? quotedOrder.total_amount ?? 0);
      const purposeNote = `Export of Banarasi Silk Sarees & Handloom Textiles - Order #${resolvedOrderNumber}`;
      const totalFormatted = formatCurrency(orderAmount, orderCurrency);

      await supabase
        .from('orders')
        .update({
          status: 'awaiting_bank_transfer',
          payment_method: 'bank_transfer',
          payment_gateway: 'bank_transfer',
          payment_status: 'AWAITING_WIRE',
          cf_order_id: `SWIFT_${resolvedOrderNumber}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', quotedOrder.id);

      await sendProformaInvoiceEmail({
        email: quotedOrder.email,
        fullName: quotedOrder.dropship_recipient_name || quotedOrder.buyer_name,
        orderNumber: resolvedOrderNumber,
        totalFormatted,
        orderCurrency,
        purposeNote,
        bankDetails,
        countryName: quotedOrder.country_name || quotedOrder.country_code,
        shippingPartner: quotedOrder.shipping_partner || null,
        billedWeightKg: Number(quotedOrder.billed_weight_kg || 0),
      });

      return Response.json(
        {
          success: true,
          db_order_id: quotedOrder.id,
          order_number: resolvedOrderNumber,
          order_amount: orderAmount,
          order_currency: orderCurrency,
          purpose_note: purposeNote,
          bank_details: bankDetails,
          shipping_partner: quotedOrder.shipping_partner || null,
          shipping_zone: quotedOrder.shipping_zone || null,
          billed_weight_kg: Number(quotedOrder.billed_weight_kg || 0),
        },
        { status: 200, headers: corsHeaders }
      );
    }

    const verified = await verifyOrderPricing({
      request,
      supabase,
      body,
      gateway: 'bank_transfer',
      catalogOverride: _mockCatalog,
      exchangeRatesOverride: _mockExchangeRates,
    });

    if (!verified.ok) {
      return Response.json(
        { success: false, code: verified.code || 'VALIDATION_FAILED', error: verified.error },
        { status: verified.status || 400, headers: corsHeaders }
      );
    }

    const d = verified.deliveryDetails;
    const ds = verified.dropshipDetails || {};
    const orderNumber = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const purposeNote = `Export of Banarasi Silk Sarees & Handloom Textiles - Order #${orderNumber}`;
    const totalFormatted = formatCurrency(verified.displayAmount, verified.displayCurrency, { currencySymbol: verified.displaySymbol });
    const shippingLabel = verified.shippingPartner
      ? `${verified.shippingPartner}${verified.shippingZone ? ` (${verified.shippingZone})` : ''}${verified.billedSlabKg ? ` · ${verified.billedSlabKg} kg` : ''} (+${formatCurrency(verified.displayShipping, verified.displayCurrency)})`
      : (verified.shippingSpeed === 'expedited'
          ? `Expedited (2-3 Days) (+${formatCurrency(verified.displayShipping, verified.displayCurrency)})`
          : (verified.displayShipping > 0 ? `Standard (+${formatCurrency(verified.displayShipping, verified.displayCurrency)})` : 'Standard'));

    const orderPayload = {
      order_number: orderNumber,
      user_id: verified.verifiedUserId,
      email: verified.email,
      buyer_name: verified.isDropship ? (ds.sender_name || d.fullName) : d.fullName,
      business_name: verified.isDropship ? (ds.sender_name || null) : d.businessName,
      phone: verified.isDropship ? (ds.sender_phone || d.phone) : d.phone,
      pincode: d.pincode,
      status: 'awaiting_bank_transfer',
      payment_method: 'bank_transfer',
      payment_gateway: 'bank_transfer',
      payment_status: 'AWAITING_WIRE',
      cf_order_id: `SWIFT_${orderNumber}`,
      total_amount: verified.displayAmount,
      currency: verified.displayCurrency,
      display_currency: verified.displayCurrency,
      display_amount: verified.displayAmount,
      base_inr_total: verified.baseInrTotal,
      country_code: d.countryCode,
      country_name: d.countryName,
      shipping_speed: verified.shippingSpeed,
      shipping_amount: verified.displayShipping,
      shipping_partner: verified.shippingPartner || null,
      shipping_zone: verified.shippingZone || null,
      billed_weight_kg: verified.billedSlabKg || verified.billedWeightKg || 0,
      coupon_code: verified.couponCode,
      coupon_discount: verified.displayDiscount,
      message: `SBI INTERNATIONAL BANK TRANSFER (WIRE)\nTotal: ${totalFormatted} (${verified.displayCurrency})\nMarked-up INR Reference: ₹${Number(verified.baseInrTotal || 0).toLocaleString('en-IN')}\nCurrency: ${verified.displayCurrency}\nCountry: ${d.countryName} (${d.countryCode})\nPurpose Note: ${purposeNote}\nShipping: ${shippingLabel}${verified.couponCode ? `\nCoupon: ${verified.couponCode} (-${formatCurrency(verified.displayDiscount, verified.displayCurrency)})` : ''}\nStatus: Awaiting Bank Wire Transfer\nNotes: ${verified.notes || 'None'}`,
      is_dropship: verified.isDropship,
      dropship_sender_name: verified.isDropship ? (ds.sender_name || null) : null,
      dropship_sender_phone: verified.isDropship ? (ds.sender_phone || null) : null,
      dropship_sender_address: verified.isDropship ? (ds.sender_address || null) : null,
      dropship_sender_city: verified.isDropship ? (ds.sender_city || null) : null,
      dropship_sender_state: verified.isDropship ? (ds.sender_state || null) : null,
      dropship_sender_pincode: verified.isDropship ? (ds.sender_pincode || null) : null,
      dropship_recipient_name: d.fullName,
      dropship_recipient_phone: d.phone,
      dropship_recipient_address: `${d.addr1}${d.addr2 ? `, ${d.addr2}` : ''}`,
      dropship_recipient_city: d.city,
      dropship_recipient_state: d.state,
      dropship_recipient_pincode: d.pincode,
      dropship_packing_preference: verified.isDropship ? (ds.packing_preference || 'Blind Packaging') : null,
      items: verified.verifiedItems,
    };

    const { data: dbOrder, error: dbError } = await insertOrderWithSchemaFallback(
      supabase,
      orderPayload,
      'id, order_number'
    );

    if (dbError) {
      console.error('[BankTransfer createOrder] Supabase insert error:', dbError);
      return Response.json(
        { success: false, error: 'Failed to create bank transfer order: ' + dbError.message },
        { status: 500, headers: corsHeaders }
      );
    }

    const resolvedOrderNumber = dbOrder.order_number || orderNumber;

    await sendProformaInvoiceEmail({
      email: verified.email,
      fullName: d.fullName,
      orderNumber: resolvedOrderNumber,
      totalFormatted,
      orderCurrency: verified.displayCurrency,
      purposeNote,
      bankDetails,
      countryName: d.countryName,
      shippingPartner: verified.shippingPartner || null,
      billedWeightKg: verified.billedSlabKg || verified.billedWeightKg || 0,
    });

    return Response.json(
      {
        success: true,
        db_order_id: dbOrder.id,
        order_number: resolvedOrderNumber,
        order_amount: verified.displayAmount,
        order_currency: verified.displayCurrency,
        purpose_note: purposeNote,
        bank_details: bankDetails,
        shipping_partner: verified.shippingPartner || null,
        shipping_zone: verified.shippingZone || null,
        billed_weight_kg: verified.billedSlabKg || verified.billedWeightKg || 0,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[BankTransfer createOrder] Exception:', err);
    return Response.json(
      { success: false, error: err.message || 'Internal server error creating bank transfer order.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * POST /api/bank-transfer/submit-proof
 * Records the buyer's wire/SWIFT transaction reference for admin verification
 */
export async function handleSubmitProof(request) {
  const corsHeaders = getCorsHeaders(request);
  try {
    const body = await request.json();
    const orderId = String(body.db_order_id || '').trim();
    const orderNumber = String(body.order_number || '').trim();
    const wireReference = String(body.wire_reference || '').trim();
    const senderBank = String(body.sender_bank || '').trim();

    if ((!orderId && !orderNumber) || !wireReference) {
      return Response.json(
        { success: false, error: 'Order reference and wire/SWIFT transaction reference are required.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return Response.json(
        { success: false, error: 'Database configuration missing' },
        { status: 503, headers: corsHeaders }
      );
    }
    let query = supabase.from('orders').select('id, user_id, order_number, status, message');
    query = orderId ? query.eq('id', orderId) : query.eq('order_number', orderNumber);
    const { data: order, error } = await query.maybeSingle();

    if (error || !order) {
      return Response.json(
        { success: false, error: 'Order not found.' },
        { status: 404, headers: corsHeaders }
      );
    }

    if (order.user_id) {
      const { userId: verifiedUserId } = await verifyRequestUser(request, supabase);
      if (verifiedUserId && verifiedUserId !== order.user_id) {
        return Response.json(
          { success: false, error: 'Not authorized to submit proof for this order.' },
          { status: 403, headers: corsHeaders }
        );
      }
      if (!verifiedUserId && (!orderNumber || orderNumber !== order.order_number)) {
        return Response.json(
          { success: false, error: 'Order number verification is required to submit wire proof.' },
          { status: 403, headers: corsHeaders }
        );
      }
    }

    const currentStatus = String(order.status || '').toLowerCase();
    if (!['awaiting_bank_transfer', 'payment_pending', 'payment_proof_submitted'].includes(currentStatus)) {
      return Response.json(
        { success: false, error: `Wire proof cannot be submitted for an order in status "${order.status}".` },
        { status: 409, headers: corsHeaders }
      );
    }

    const proofNote = `\n\n[Bank Wire Proof Submitted] Ref: ${wireReference}${senderBank ? ` | Sender Bank: ${senderBank}` : ''} at ${new Date().toISOString()}`;
    const { error: updateErr } = await supabase
      .from('orders')
      .update({
        status: 'payment_proof_submitted',
        cf_payment_id: wireReference,
        message: `${order.message || ''}${proofNote}`,
      })
      .eq('id', order.id);

    if (updateErr) {
      throw updateErr;
    }

    return Response.json(
      { success: true, message: 'Transfer reference submitted. Our team will verify the credit with SBI and confirm your order.' },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[BankTransfer submitProof] Exception:', err);
    return Response.json(
      { success: false, error: err.message || 'Failed to submit transfer proof.' },
      { status: 500, headers: corsHeaders }
    );
  }
}
