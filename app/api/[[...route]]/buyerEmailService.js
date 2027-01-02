/**
 * @file app/api/[[...route]]/buyerEmailService.js
 * @description Distilled, Minimal Buyer Order Confirmation Email Service for Weave 365.
 * Designed according to "impeccable distill & quieter" principles:
 * - Restrained palette: Neutral canvas, dark charcoal ink (#18181b), muted hairlines (#ebebeb).
 * - Refined typography: Single system stack, clean proportions, generous whitespace.
 * - Understated luxury: High-end Varanasi handloom atelier tone, zero visual clutter or marketing noise.
 * - Bulletproof idempotency: Prevents duplicate dispatches across verify-order & webhook invocations.
 * - Edge-runtime compatible: Zero external heavy dependencies, native Fetch to Resend API.
 */

/**
 * Format a UUID or string into a clean short order reference: ORD-XXXXXXXX
 */
export function formatOrderNumber(orderOrId) {
  if (!orderOrId) return 'ORD-WEAVE';
  if (typeof orderOrId === 'object' && orderOrId?.order_number) {
    return orderOrId.order_number;
  }
  const str = typeof orderOrId === 'object' ? (orderOrId.id || 'WEAVE') : String(orderOrId);
  if (str.startsWith('ORD-') || str.startsWith('B2B-') || str.startsWith('API-')) return str;
  const clean = str.replace(/[^a-zA-Z0-9]/g, '');
  return `ORD-${clean.slice(0, 8).toUpperCase()}`;
}

/**
 * Escape HTML special characters for safe email interpolation
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ZERO_DECIMAL_CURRENCIES = new Set(['HUF', 'JPY', 'TWD', 'KRW']);

/**
 * Detect currency from order payload or message narrative
 */
export function detectOrderCurrency(order = {}) {
  const explicit = order.display_currency || order.currency;
  if (explicit) return String(explicit).trim().toUpperCase();
  if (order.message) {
    const match = order.message.match(/Currency:\s*([A-Z]{3})/i) || order.message.match(/\(([A-Z]{3})\)/);
    if (match) return match[1].toUpperCase();
  }
  if (Array.isArray(order.items) && order.items[0]?.currency) {
    return String(order.items[0].currency).trim().toUpperCase();
  }
  return 'INR';
}

/**
 * Resolve PayPal/gateway settlement currency & amount when different from display currency
 */
function resolveOrderSettlementDetails(order = {}, displayCurrency = 'INR') {
  const settledCurr = order.captured_currency || order.settlement_currency || null;
  const settledAmt = Number(order.captured_amount ?? order.settlement_amount ?? 0);

  if (settledCurr && Number.isFinite(settledAmt) && settledAmt > 0) {
    return {
      currency: String(settledCurr).trim().toUpperCase(),
      amount: settledAmt,
    };
  }

  if (order.message) {
    const settleMatch = order.message.match(/PayPal Settlement:\s*[^\d\r\n]*([0-9][0-9,]*(?:\.[0-9]+)?)\s+([A-Z]{3})/i);
    if (settleMatch) {
      const parsedAmt = Number(settleMatch[1].replace(/,/g, '')) || 0;
      const parsedCurr = settleMatch[2].toUpperCase();
      if (parsedAmt > 0 && parsedCurr) {
        return { currency: parsedCurr, amount: parsedAmt };
      }
    }
  }

  return {
    currency: displayCurrency,
    amount: Number(order.display_amount ?? order.total_amount) || 0,
  };
}

/**
 * Format amount into localized currency string (INR, USD, EUR, etc.)
 */
export function formatCurrency(amount, currency = 'INR', currencySymbol = null) {
  const num = Number(amount) || 0;
  const curr = String(currency || 'INR').trim().toUpperCase();
  if (curr === 'INR') {
    return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  const symbolMap = {
    USD: '$',
    EUR: '€',
    GBP: '£',
    CAD: 'CA$',
    AUD: 'A$',
    NZD: 'NZ$',
    SGD: 'S$',
    HKD: 'HK$',
    JPY: '¥',
    CHF: 'CHF ',
    THB: '฿',
    PLN: 'zł',
    MXN: 'MX$',
    AED: 'AED ',
    QAR: 'QAR ',
    SAR: 'SAR ',
    KWD: 'KWD ',
    OMR: 'OMR ',
    BHD: 'BHD ',
  };
  const sym = currencySymbol || symbolMap[curr] || `${curr} `;
  const digits = ZERO_DECIMAL_CURRENCIES.has(curr) ? 0 : 2;
  return `${sym}${num.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/**
 * Render the minimal, distilled buyer confirmation HTML email.
 */
export function renderBuyerConfirmationEmailHtml({
  order,
  orderNumber,
  trackingUrl,
  siteUrl = 'https://www.weave365.com',
  supportWhatsApp = '918948489484',
}) {
  const deliveryAddr = Array.isArray(order.order_delivery_addresses) ? order.order_delivery_addresses[0] : order.order_delivery_addresses;
  const dropshipSender = Array.isArray(order.order_dropship_senders) ? order.order_dropship_senders[0] : order.order_dropship_senders;

  const recipientName = escapeHtml(deliveryAddr?.recipient_name || order.buyer_name || order.dropship_recipient_name || 'Valued Buyer');
  const orderCurrency = detectOrderCurrency(order);
  const displayTotalAmount = Number(order.display_amount ?? order.total_amount) || 0;
  const totalAmountFormatted = formatCurrency(displayTotalAmount, orderCurrency);
  const settlement = resolveOrderSettlementDetails(order, orderCurrency);
  const hasDifferentSettlement = Boolean(
    order.payment_method === 'paypal' &&
    settlement.currency &&
    settlement.currency !== orderCurrency &&
    settlement.amount > 0
  );
  const settledAmountFormatted = hasDifferentSettlement
    ? formatCurrency(settlement.amount, settlement.currency)
    : null;

  const orderDate = order.created_at
    ? new Date(order.created_at).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

  const isDropship = Boolean(order.is_dropship);
  const destName = escapeHtml(deliveryAddr?.recipient_name || order.dropship_recipient_name || order.buyer_name || 'Valued Buyer');
  const destPhone = escapeHtml(deliveryAddr?.phone || order.dropship_recipient_phone || order.phone || '');
  const destAddress = escapeHtml(deliveryAddr?.address_line1 || order.dropship_recipient_address || '');
  const destCity = escapeHtml(deliveryAddr?.city || order.dropship_recipient_city || '');
  const destState = escapeHtml(deliveryAddr?.state || order.dropship_recipient_state || '');
  const destPincode = escapeHtml(deliveryAddr?.pincode || order.dropship_recipient_pincode || order.pincode || '');

  const msgCountry = order.message?.match(/Country:\s*([^\n\r]+)/i)?.[1]?.trim() || '';
  const rawOrderCountry = String(order.country_name || '').trim();
  const rawAddrCountry = String(deliveryAddr?.country || '').trim();
  const resolvedCountryCode = String(order.country_code || deliveryAddr?.country_code || '').trim().toUpperCase();
  const addrIsStaleIndia = rawAddrCountry.toLowerCase() === 'india' && (
    (resolvedCountryCode && resolvedCountryCode !== 'IN') ||
    (rawOrderCountry && rawOrderCountry.toLowerCase() !== 'india') ||
    (msgCountry && msgCountry.toLowerCase() !== 'india')
  );
  const destCountry = escapeHtml(
    addrIsStaleIndia
      ? (rawOrderCountry || msgCountry || rawAddrCountry)
      : (rawOrderCountry || rawAddrCountry || msgCountry || 'India')
  );

  const rawItems = (Array.isArray(order.order_items) && order.order_items.length > 0)
    ? order.order_items
    : (Array.isArray(order.items) ? order.items : []);
  const items = rawItems;

  const rawSubtotal = items.reduce((acc, it) => {
    if (it.total_price !== undefined && it.total_price !== null && Number.isFinite(Number(it.total_price))) {
      return acc + Number(it.total_price);
    }
    const itemPrice = Number(it.unit_price ?? it.price ?? 0) || 0;
    const qty = Number(it.quantity || 1);
    return acc + (itemPrice * qty);
  }, 0);

  let couponDiscount = Number(order.coupon_discount || 0);
  let couponCode = order.coupon_code || '';
  if (!couponDiscount && order.message) {
    const match = order.message.match(/Coupon:\s*([A-Z0-9_-]+)\s*\(\s*-?(?:CA\$|A\$|S\$|NZ\$|HK\$|MX\$|zł|Ft|Kč|lei|[A-Z]{2,4}\s*|[₹$€£¥฿]\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)\s*\)/i);
    if (match) {
      couponCode = couponCode || match[1];
      couponDiscount = Number(match[2].replace(/,/g, '')) || 0;
    }
  }

  let shippingFee = 0;
  const isExpedited = order.shipping_speed === 'expedited' || (order.message && /Shipping:\s*Expedited/i.test(order.message));
  const shippingPartner = String(
    order.shipping_partner ||
    order.tracking_carrier ||
    order.message?.match(/Shipping Partner:\s*([^\n\r(]+)/i)?.[1] ||
    ''
  ).trim();
  const billedWeightKg = Number(order.billed_weight_kg || 0) || 0;

  if (order.shipping_amount && Number(order.shipping_amount) > 0) {
    shippingFee = Number(order.shipping_amount);
  } else if (order.message) {
    const currPrefix = '(?:CA\\$|A\\$|S\\$|NZ\\$|HK\\$|MX\\$|zł|Ft|Kč|lei|[A-Z]{2,4}\\s*|[₹$€£¥฿]\\s*)?';
    const feeMatch = order.message.match(new RegExp(`Shipping Fee:\\s*${currPrefix}([0-9][0-9,]*(?:\\.[0-9]+)?)`, 'i')) ||
                     order.message.match(new RegExp(`Expedited\\s*\\([^)]*\\)\\s*\\(\\+?${currPrefix}([0-9][0-9,]*(?:\\.[0-9]+)?)\\)`, 'i')) ||
                     order.message.match(new RegExp(`Standard\\s*\\(\\+?${currPrefix}([0-9][0-9,]*(?:\\.[0-9]+)?)\\)`, 'i'));
    if (feeMatch) {
      shippingFee = Number(feeMatch[1].replace(/,/g, ''));
    }
  }

  const finalPaidTotal = displayTotalAmount;
  let itemsSubtotal = rawSubtotal;
  if (!itemsSubtotal || itemsSubtotal <= 0) {
    itemsSubtotal = Math.max(0, finalPaidTotal + couponDiscount - shippingFee);
  }

  const itemsRowsHtml = items.length > 0
    ? items.map((item) => {
        const title = escapeHtml(item.product_title || item.title || 'Handloom Textile');
        const color = escapeHtml(item.color || item.selectedColorName || 'Standard');
        const code = escapeHtml(item.variant_code || 'N/A');
        const qty = item.quantity || 1;
        const itemPrice = item.unit_price ?? item.price ?? 0;
        const rawLine = (item.total_price !== undefined && item.total_price !== null && Number.isFinite(Number(item.total_price)))
          ? Number(item.total_price)
          : (Number(itemPrice) || 0) * (Number(qty) || 1);
        const lineTotal = formatCurrency(rawLine, orderCurrency);

        return `
          <tr>
            <td style="padding: 16px 0; border-bottom: 1px solid #f4f4f5; vertical-align: top;">
              <div style="font-size: 13px; font-weight: 500; color: #18181b; line-height: 1.4;">
                ${title}
              </div>
              <div style="font-size: 11px; color: #71717a; margin-top: 4px; letter-spacing: 0.01em;">
                ${color}${code !== 'N/A' ? ` &middot; Code: ${code}` : ''}
              </div>
            </td>
            <td style="padding: 16px 8px; border-bottom: 1px solid #f4f4f5; font-size: 13px; color: #52525b; text-align: center; vertical-align: top;">
              ${qty}
            </td>
            <td style="padding: 16px 0; border-bottom: 1px solid #f4f4f5; font-size: 13px; font-weight: 500; color: #18181b; text-align: right; vertical-align: top; font-variant-numeric: tabular-nums;">
              ${lineTotal}
            </td>
          </tr>
        `;
      }).join('')
    : `
      <tr>
        <td colspan="3" style="padding: 16px 0; border-bottom: 1px solid #f4f4f5; font-size: 13px; color: #52525b;">
          B2B Order Items Confirmed
        </td>
      </tr>
    `;

  const safeOrderNumber = escapeHtml(orderNumber);
  const isPartialCod =
    String(order.payment_method || '').toLowerCase() === 'partial_cod' ||
    Number(order.cod_advance_amount || 0) > 0;
  const codAdvanceAmount = isPartialCod ? Number(order.cod_advance_amount || 0) : 0;
  const codBalanceDue = isPartialCod
    ? (order.cod_balance_due != null ? Number(order.cod_balance_due) : Math.max(0, displayTotalAmount - codAdvanceAmount))
    : 0;
  const codAdvanceFormatted = isPartialCod ? formatCurrency(codAdvanceAmount, orderCurrency) : null;
  const codBalanceFormatted = isPartialCod ? formatCurrency(codBalanceDue, orderCurrency) : null;
  const gatewayLabel = String(order.payment_gateway || '').toLowerCase() === 'phonepe'
    ? 'PhonePe'
    : 'Cashfree PG';
  const paymentGatewayText = isPartialCod
    ? `Partial COD (${gatewayLabel} Advance)`
    : order.payment_method === 'paypal'
      ? (hasDifferentSettlement ? `PayPal (${settlement.currency} settled)` : `PayPal (${orderCurrency})`)
      : order.payment_method === 'bank_transfer'
        ? `SBI International Wire (${orderCurrency})`
        : order.payment_method === 'phonepe'
          ? `PhonePe (${orderCurrency})`
          : `Cashfree PG (${orderCurrency})`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Order Confirmation - Weave 365</title>
</head>
<body style="margin: 0; padding: 0; background-color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #18181b; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #ffffff; margin: 0; padding: 40px 20px;">
    <tr>
      <td align="center" style="padding: 0;">
        <!-- Main Content Area (Unboxed, Seamless, 640px) -->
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
                Order Confirmed
              </h1>
              <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #52525b;">
                ${isPartialCod
                  ? `Thank you for your order, ${recipientName}. Your ${codAdvanceFormatted} online advance has been received and verified. Please keep ${codBalanceFormatted} ready to pay upon delivery.`
                  : `Thank you for your order, ${recipientName}. Your payment has been received and verified. Our fulfillment team is now preparing your pieces for dispatch.`}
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
                      ${orderDate}
                    </div>
                  </td>
                  <td width="50%" style="padding: 14px 18px; border-bottom: 1px solid #f0f0f0;">
                    <div style="font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; margin-bottom: 3px;">
                      PAYMENT STATUS
                    </div>
                    <div style="font-size: 13px; font-weight: 500; color: #18181b;">
                      ${isPartialCod ? 'Advance Paid' : 'Verified'} &middot; ${paymentGatewayText}
                    </div>
                  </td>
                </tr>
                <tr>
                  <td width="50%" style="padding: 14px 18px; border-right: 1px solid #f0f0f0;">
                    <div style="font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; margin-bottom: 3px;">
                      ${isPartialCod ? 'DUE ON DELIVERY (COD)' : 'TOTAL AMOUNT'}
                    </div>
                    <div style="font-size: 13px; font-weight: 600; color: #18181b; font-variant-numeric: tabular-nums;">
                      ${isPartialCod
                        ? `${codBalanceFormatted}<div style="font-size: 11px; font-weight: 400; color: #71717a; margin-top: 2px;">Advance paid: ${codAdvanceFormatted} of ${totalAmountFormatted}</div>`
                        : `${totalAmountFormatted}${hasDifferentSettlement ? `<div style="font-size: 11px; font-weight: 400; color: #71717a; margin-top: 2px;">Charged: ${settledAmountFormatted} (${escapeHtml(settlement.currency)})</div>` : ''}`}
                    </div>
                  </td>
                  <td width="50%" style="padding: 14px 18px;">
                    <div style="font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; margin-bottom: 3px;">
                      FULFILLMENT
                    </div>
                    <div style="font-size: 13px; font-weight: 500; color: #18181b;">
                      ${isDropship ? 'White-Label Dropship' : 'Direct Atelier Dispatch'}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Items Table -->
          <tr>
            <td style="padding: 0 0 24px 0;">
              <div style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #71717a; margin-bottom: 12px;">
                SUMMARY OF PIECES
              </div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse: collapse;">
                <thead>
                  <tr>
                    <th align="left" style="font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; padding-bottom: 10px; border-bottom: 1px solid #e4e4e7;">Item</th>
                    <th align="center" style="font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; padding-bottom: 10px; border-bottom: 1px solid #e4e4e7; width: 48px;">Qty</th>
                    <th align="right" style="font-size: 10px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; padding-bottom: 10px; border-bottom: 1px solid #e4e4e7; width: 100px;">Total</th>
                  </tr>
                </thead>
                <tbody>
                  ${itemsRowsHtml}
                </tbody>
              </table>

              <!-- Totals Breakdown -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top: 16px;">
                <tr>
                  <td align="right" style="font-size: 12px; color: #71717a; padding: 4px 0;">
                    Items Subtotal:
                  </td>
                  <td align="right" style="font-size: 12px; color: #18181b; width: 120px; padding: 4px 0; font-variant-numeric: tabular-nums;">
                    ${formatCurrency(itemsSubtotal, orderCurrency)}
                  </td>
                </tr>
                ${couponDiscount > 0 ? `
                <tr>
                  <td align="right" style="font-size: 12px; color: #15803d; padding: 4px 0;">
                    Coupon Discount:
                  </td>
                  <td align="right" style="font-size: 12px; font-weight: 500; color: #15803d; width: 120px; padding: 4px 0; font-variant-numeric: tabular-nums;">
                    -${formatCurrency(couponDiscount, orderCurrency)}
                  </td>
                </tr>
                ` : ''}
                <tr>
                  <td align="right" style="font-size: 12px; color: #71717a; padding: 4px 0;">
                    ${shippingPartner
                      ? `Insured Shipping (${escapeHtml(shippingPartner)}${billedWeightKg > 0 ? ` &middot; ${escapeHtml(billedWeightKg)} kg` : ''}):`
                      : (isExpedited ? 'Expedited Shipping (2-3 Days):' : 'Insured Shipping:')}
                  </td>
                  <td align="right" style="font-size: 12px; color: #18181b; width: 120px; padding: 4px 0; font-variant-numeric: tabular-nums;">
                    ${shippingFee > 0 ? formatCurrency(shippingFee, orderCurrency) : 'Complimentary'}
                  </td>
                </tr>
                <tr>
                  <td align="right" style="font-size: 14px; font-weight: 600; color: #18181b; padding: 10px 0 0 0; border-top: 1px solid #e4e4e7;">
                    ${isPartialCod ? 'Order Total:' : 'Total Paid:'}
                  </td>
                  <td align="right" style="font-size: 14px; font-weight: 600; color: #18181b; width: 120px; padding: 10px 0 0 0; border-top: 1px solid #e4e4e7; font-variant-numeric: tabular-nums;">
                    ${totalAmountFormatted}
                  </td>
                </tr>
                ${isPartialCod ? `
                <tr>
                  <td align="right" style="font-size: 12px; color: #15803d; padding: 4px 0 0 0;">
                    Advance Paid Online (${escapeHtml(gatewayLabel)}):
                  </td>
                  <td align="right" style="font-size: 12px; font-weight: 500; color: #15803d; width: 120px; padding: 4px 0 0 0; font-variant-numeric: tabular-nums;">
                    -${codAdvanceFormatted}
                  </td>
                </tr>
                <tr>
                  <td align="right" style="font-size: 14px; font-weight: 600; color: #b45309; padding: 6px 0 0 0;">
                    Balance Due on Delivery:
                  </td>
                  <td align="right" style="font-size: 14px; font-weight: 600; color: #b45309; width: 120px; padding: 6px 0 0 0; font-variant-numeric: tabular-nums;">
                    ${codBalanceFormatted}
                  </td>
                </tr>
                <tr>
                  <td colspan="2" align="right" style="font-size: 11px; color: #71717a; padding: 6px 0 0 0;">
                    The advance is adjusted against your bill and is non-refundable on refusal or RTO.
                  </td>
                </tr>
                ` : ''}
                ${hasDifferentSettlement ? `
                <tr>
                  <td align="right" style="font-size: 12px; color: #71717a; padding: 4px 0 0 0;">
                    Charged via PayPal (${escapeHtml(settlement.currency)}):
                  </td>
                  <td align="right" style="font-size: 12px; font-weight: 500; color: #18181b; width: 120px; padding: 4px 0 0 0; font-variant-numeric: tabular-nums;">
                    ${settledAmountFormatted}
                  </td>
                </tr>
                ` : ''}
              </table>
            </td>
          </tr>

          ${destAddress ? `
          <!-- Destination Details -->
          <tr>
            <td style="padding: 0 0 32px 0;">
              <div style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #71717a; margin-bottom: 8px;">
                DELIVERY DESTINATION
              </div>
              <div style="font-size: 13px; line-height: 1.6; color: #52525b; background-color: #fafafa; border: 1px solid #f0f0f0; border-radius: 4px; padding: 14px 18px;">
                <div style="font-weight: 500; color: #18181b;">${destName}</div>
                ${destPhone ? `<div>Phone: ${destPhone}</div>` : ''}
                <div>${destAddress}</div>
                <div>${[destCity, destState, destPincode].filter(Boolean).join(', ')}</div>
                <div>${destCountry}</div>
              </div>
            </td>
          </tr>
          ` : ''}

          <!-- Action Button -->
          <tr>
            <td style="padding: 8px 0 36px 0;">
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
                Need assistance with your consignment? Reply directly to this email or message our concierge on WhatsApp at <a href="https://wa.me/${supportWhatsApp.replace(/\D/g, '')}" style="color: #18181b; text-decoration: underline;">+91 8948489484</a>.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Dispatch buyer confirmation email via Resend with idempotency protection.
 *
 * @param {Object} params
 * @param {string} [params.orderId] - Order UUID in Supabase
 * @param {Object} [params.order] - Order record if already fetched
 * @param {Object} [params.supabase] - Supabase Admin Client
 * @param {string} [params.overrideEmail] - Explicit recipient for testing
 * @param {boolean} [params.forceSend] - Bypass idempotency check (for manual tests)
 */
export async function sendBuyerOrderConfirmationEmail({
  orderId,
  order = null,
  supabase = null,
  overrideEmail = null,
  forceSend = false,
  claimedByCaller = false,
}) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.warn('[buyerEmailService] RESEND_API_KEY is not configured in environment.');
    return { success: false, reason: 'missing_resend_api_key' };
  }

  let orderRecord = order;

  // If orderRecord not provided, query Supabase
  if (!orderRecord && orderId && supabase) {
    const { data, error } = await supabase
      .from('orders')
      .select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)')
      .eq('id', orderId)
      .maybeSingle();

    if (error || !data) {
      console.error('[buyerEmailService] Failed to fetch order record:', error);
      return { success: false, reason: 'order_not_found', error };
    }
    orderRecord = data;
  }

  if (!orderRecord) {
    console.warn('[buyerEmailService] No order record provided.');
    return { success: false, reason: 'no_order_record' };
  }

  const deliveryAddr = Array.isArray(orderRecord.order_delivery_addresses) ? orderRecord.order_delivery_addresses[0] : orderRecord.order_delivery_addresses;
  const targetEmail = overrideEmail || deliveryAddr?.email || orderRecord.email;

  const envAdminEmails = String(process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => Boolean(e) && e.includes('@'));

  const defaultAdmins = ['abanzubair@gmail.com', 'weave365@gmail.com'];
  const adminEmails = Array.from(new Set([...defaultAdmins, ...envAdminEmails]));

  if ((!targetEmail || !targetEmail.includes('@')) && adminEmails.length === 0) {
    console.warn('[buyerEmailService] Order has no valid recipient or admin email:', targetEmail);
    return { success: false, reason: 'invalid_email' };
  }

  const orderNumber = formatOrderNumber(orderRecord);

  // Idempotency check: don't double send if already confirmed unless forced or already claimed atomically by caller RPC
  const emailSentTag = '[Buyer Confirmation Sent]';
  const alreadyMarked = Boolean(orderRecord.confirmation_email_sent_at) || Boolean(orderRecord.message && orderRecord.message.includes(emailSentTag));
  if (!forceSend && !claimedByCaller && alreadyMarked) {
    console.log(`[buyerEmailService] Confirmation email already sent for order ${orderRecord.id}. Skipping.`);
    return { success: true, skipped: true, reason: 'already_sent' };
  }

  // Atomically claim email dispatch in DB before calling Resend when caller hasn't already claimed it via RPC
  if (!forceSend && !claimedByCaller && supabase && orderRecord.id) {
    const nowIso = new Date().toISOString();
    const updatedMessage = `${orderRecord.message || ''}\n${emailSentTag}: ${nowIso}`;

    let claimRes = null;
    const claimBuilder = supabase
      .from('orders')
      .update({
        confirmation_email_sent_at: nowIso,
        message: updatedMessage,
      })
      .eq('id', orderRecord.id);

    if (typeof claimBuilder?.is === 'function') {
      const isBuilder = claimBuilder.is('confirmation_email_sent_at', null);
      claimRes = typeof isBuilder?.select === 'function'
        ? await isBuilder.select('id')
        : await isBuilder;
    } else {
      await supabase
        .from('orders')
        .update({ message: updatedMessage })
        .eq('id', orderRecord.id);
    }

    if (claimRes?.error) {
      const errMsg = String(claimRes.error.message || '');
      const errCode = String(claimRes.error.code || '');
      if (errCode === '42703' || errCode === 'PGRST204' || /confirmation_email_sent_at|column|schema cache/i.test(errMsg)) {
        await supabase
          .from('orders')
          .update({ message: updatedMessage })
          .eq('id', orderRecord.id);
      } else {
        console.warn('[buyerEmailService] Atomic email claim error:', claimRes.error);
      }
    } else if (Array.isArray(claimRes?.data) && claimRes.data.length === 0) {
      console.log(`[buyerEmailService] Concurrent worker already claimed confirmation email for order ${orderRecord.id}. Skipping.`);
      return { success: true, skipped: true, reason: 'already_sent' };
    }
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com';
  const trackingUrl = `${siteUrl}/order-tracking/${orderRecord.id || ''}`;
  const fromEmail = process.env.RESEND_PAYMENTS_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || 'payments@updates.weave365.com';
  const replyToEmail = process.env.RESEND_PAYMENTS_REPLY_TO_EMAIL || process.env.RESEND_REPLY_TO_EMAIL || 'payments@weave365.com';
  const supportWhatsApp = process.env.NEXT_PUBLIC_STORE_WHATSAPP || '918948489484';

  const htmlContent = renderBuyerConfirmationEmailHtml({
    order: orderRecord,
    orderNumber,
    trackingUrl,
    siteUrl,
    supportWhatsApp,
  });

  const subject = `Order Confirmed: ${orderNumber} · Weave 365`;

  let buyerResult = null;

  try {
    const dispatchTasks = [];

    // 1. Send confirmation to buyer if valid email provided
    if (targetEmail && targetEmail.includes('@')) {
      dispatchTasks.push(
        fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: `Weave 365 <${fromEmail}>`,
            to: targetEmail,
            reply_to: replyToEmail,
            subject: subject,
            html: htmlContent,
          }),
        }).then(async (resendResponse) => {
          const resData = await resendResponse.json();
          if (resendResponse.ok) {
            buyerResult = resData;
            console.log(`[buyerEmailService] Confirmation email sent successfully to ${targetEmail}. Resend ID: ${resData.id}`);
          } else {
            console.error('[buyerEmailService] Resend buyer dispatch failed:', resData);
          }
        })
      );
    }

    // 2. Dispatch instant order alert to admin email(s)
    if (adminEmails.length > 0) {
      const recipientName = deliveryAddr?.recipient_name || orderRecord.buyer_name || orderRecord.dropship_recipient_name || 'Valued Buyer';
      const orderCurrency = detectOrderCurrency(orderRecord);
      const displayTotalAmount = Number(orderRecord.display_amount ?? orderRecord.total_amount) || 0;
      const totalAmountFormatted = formatCurrency(displayTotalAmount, orderCurrency);
      const settlement = resolveOrderSettlementDetails(orderRecord, orderCurrency);
      const hasDifferentSettlement = Boolean(
        orderRecord.payment_method === 'paypal' &&
        settlement.currency &&
        settlement.currency !== orderCurrency &&
        settlement.amount > 0
      );
      const settledSuffix = hasDifferentSettlement
        ? ` / ${formatCurrency(settlement.amount, settlement.currency)} ${settlement.currency}`
        : '';
      const paymentGatewayLabel = orderRecord.payment_method === 'paypal'
        ? 'PayPal'
        : orderRecord.payment_method === 'bank_transfer'
          ? 'SBI International Wire'
          : orderRecord.payment_method === 'phonepe'
            ? 'PhonePe'
            : 'Cashfree PG';
      const adminSubject = `🎉 New Order #${orderNumber}: ${recipientName} (${totalAmountFormatted}${settledSuffix}) - ${paymentGatewayLabel}`;

      dispatchTasks.push(
        fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: `Weave 365 Orders <${fromEmail}>`,
            to: adminEmails,
            reply_to: (targetEmail && targetEmail.includes('@')) ? targetEmail : replyToEmail,
            subject: adminSubject,
            html: htmlContent,
          }),
        }).then(async (adminRes) => {
          const adminData = await adminRes.json();
          if (adminRes.ok) {
            console.log(`[buyerEmailService] Admin order notification sent to ${adminEmails.join(', ')}. Resend ID: ${adminData.id}`);
          } else {
            console.error('[buyerEmailService] Resend admin dispatch failed:', adminData);
          }
        })
      );
    }

    const settled = await Promise.allSettled(dispatchTasks);
    settled.forEach((outcome) => {
      if (outcome.status === 'rejected') {
        console.error('[buyerEmailService] Email dispatch task rejected:', outcome.reason);
      }
    });

    return {
      success: true,
      resendId: buyerResult?.id || null,
      recipient: targetEmail,
      orderNumber,
    };
  } catch (err) {
    console.error('[buyerEmailService] Network or unexpected error during email dispatch:', err);
    return { success: false, reason: 'network_error', error: err.message };
  }
}
