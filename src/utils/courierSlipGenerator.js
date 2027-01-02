/**
 * @file courierSlipGenerator.js
 * @description Generates and prints Courier Dispatch Slips & Tax Invoices formatted
 * identically to official logistics slips (matching user specification).
 */

import { getOrderCodAmounts } from './codUtils.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ZERO_DECIMAL_CURRENCIES = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'HUF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'TWD', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);

/**
 * Convert number to words in Indian numbering system format (Lakhs, Crores, Thousands).
 * @param {number} num 
 * @returns {string}
 */
export function numberToWordsINR(num) {
  const n = Math.round(Number(num) || 0);
  if (n <= 0) return 'Zero';

  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 
             'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function inWords(x) {
    if (x === 0) return '';
    if (x < 20) return a[x] + ' ';
    if (x < 100) return b[Math.floor(x / 10)] + (x % 10 !== 0 ? ' ' + a[x % 10] : '') + ' ';
    if (x < 1000) return a[Math.floor(x / 100)] + ' Hundred ' + inWords(x % 100);
    if (x < 100000) return inWords(Math.floor(x / 1000)) + 'Thousand ' + inWords(x % 1000);
    if (x < 10000000) return inWords(Math.floor(x / 100000)) + 'Lakh ' + inWords(x % 100000);
    return inWords(Math.floor(x / 10000000)) + 'Crore ' + inWords(x % 10000000);
  }

  return inWords(n).trim();
}

/**
 * Format number with Indian comma separators (e.g. 4,000 or 1,25,000)
 */
export function formatCurrencyINR(amount) {
  const val = Math.round(Number(amount) || 0);
  return val.toLocaleString('en-IN');
}

/**
 * Extracts delivery address line from unstructured message text if needed
 */
function parseAddressFromMessage(msg) {
  if (!msg) return '';
  if (msg.includes('Delivery Address:')) {
    const parts = msg.split('Delivery Address:');
    if (parts.length >= 2) return parts[1].split('. Notes:')[0].trim();
  }
  return '';
}

/**
 * Resolves dropshipper custom billed retail price and optional discount.
 * Checks inquiry root fields, items array, and message text fallbacks.
 * @param {object} inquiry 
 * @returns {{ hasCustom: boolean, billedPrice: number, discount: number, netPrice: number }}
 */
export function getDropshipCustomPricing(inquiry) {
  if (!inquiry) {
    return { hasCustom: false, billedPrice: 0, discount: 0, netPrice: 0, itemsRetailTotal: 0, customerShipping: 0 };
  }
  const items = (Array.isArray(inquiry.order_items) && inquiry.order_items.length > 0)
    ? inquiry.order_items
    : (Array.isArray(inquiry.items) ? inquiry.items : []);

  const itemsRetailTotal = items.reduce((sum, it) => {
    if (!it) return sum;
    const unitRetail = Number(it.customer_price || it.selling_price || it.custom_billed_price || it.dropship_billed_price || 0);
    if (unitRetail <= 0) return sum;
    const qty = Math.max(1, parseInt(it.quantity || 1, 10));
    return sum + (unitRetail * qty);
  }, 0);

  const customerShipping = Math.max(0, Number(inquiry.customer_shipping_amount || inquiry.customer_shipping_total || 0) || 0);

  let billedPrice = Number(
    inquiry.dropship_billed_price ||
    inquiry.custom_billed_price ||
    inquiry.customer_price ||
    inquiry.customer_order_amount ||
    inquiry.customer_order_total ||
    0
  );
  let discount = Number(inquiry.dropship_discount || inquiry.custom_discount || 0);

  const msgText = inquiry.shipping_notes || inquiry.message || '';
  if (!billedPrice && msgText) {
    const m = msgText.match(/Billed (?:Retail )?Price on (?:Parcel )?Slip:\s*(?:₹|[$€£¥]|[A-Z]{3}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)/i);
    if (m && m[1]) {
      billedPrice = Number(m[1].replace(/,/g, '')) || 0;
    }
  }

  if (!billedPrice && itemsRetailTotal > 0) {
    billedPrice = itemsRetailTotal + customerShipping;
  }

  if (!discount && msgText) {
    const m = msgText.match(/Discount on (?:Slip|Bill):\s*(?:₹|[$€£¥]|[A-Z]{3}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)/i);
    if (m && m[1]) {
      discount = Number(m[1].replace(/,/g, '')) || 0;
    }
  }

  const netPrice = Math.max(0, billedPrice - discount);

  return {
    hasCustom: billedPrice > 0,
    billedPrice,
    discount,
    netPrice,
    itemsRetailTotal,
    customerShipping,
  };
}

/**
 * Generates the complete HTML string for the courier slip matching the exact visual mockup.
 * @param {object} inquiry 
 * @param {Array} [products] 
 * @returns {string} HTML string
 */
export function generateCourierSlipHtml(inquiry = {}, products = []) {
  const deliveryAddr = Array.isArray(inquiry.order_delivery_addresses) 
    ? inquiry.order_delivery_addresses[0] 
    : inquiry.order_delivery_addresses;
  const dropshipSender = Array.isArray(inquiry.order_dropship_senders) 
    ? inquiry.order_dropship_senders[0] 
    : inquiry.order_dropship_senders;

  // 1. Recipient Details
  const recipientName = deliveryAddr?.recipient_name || inquiry.dropship_recipient_name || inquiry.recipient_name || inquiry.buyer_name || 'Customer';
  const recipientPhone = deliveryAddr?.phone || inquiry.dropship_recipient_phone || inquiry.recipient_phone || inquiry.phone || inquiry.whatsapp || '';

  const rawRecipientCity = deliveryAddr?.city || inquiry.dropship_recipient_city || inquiry.recipient_city || inquiry.city || '';
  const rawRecipientState = deliveryAddr?.state || inquiry.dropship_recipient_state || inquiry.recipient_state || inquiry.state || '';
  const rawRecipientPin = deliveryAddr?.pincode || inquiry.dropship_recipient_pincode || inquiry.recipient_pincode || inquiry.pincode || '';

  let rawRecipientAddress = deliveryAddr?.address_line1
    ? [deliveryAddr.address_line1, deliveryAddr.address_line2].filter(Boolean).join(', ')
    : (inquiry.dropship_recipient_address || inquiry.recipient_address || parseAddressFromMessage(inquiry.message) || '');

  // If the street address string already contains the city name at the end, clean it up
  let cleanStreetAddress = rawRecipientAddress;
  if (rawRecipientCity && cleanStreetAddress.toLowerCase().includes(rawRecipientCity.toLowerCase())) {
    const idx = cleanStreetAddress.toLowerCase().indexOf(rawRecipientCity.toLowerCase());
    const beforeCity = cleanStreetAddress.substring(0, idx).replace(/[,\s]+$/, '').trim();
    if (beforeCity.length > 3) {
      cleanStreetAddress = beforeCity;
    }
  }

  const recipientCity = rawRecipientCity;
  const recipientState = rawRecipientState;
  const recipientPincode = rawRecipientPin;
  const recipientCountryCode = String(
    deliveryAddr?.country_code || inquiry.recipient_country_code || inquiry.dropship_recipient_country_code || inquiry.country_code || ''
  ).trim().toUpperCase();
  const recipientCountry = deliveryAddr?.country
    || inquiry.recipient_country
    || inquiry.dropship_recipient_country
    || inquiry.country_name
    || (inquiry.message?.match(/Country:\s*([^\n\r]+)/i)?.[1]?.trim())
    || '';
  const isInternationalSlip = Boolean(
    inquiry.is_international ||
    (recipientCountryCode && recipientCountryCode !== 'IN') ||
    (recipientCountry && !/^(in|ind|india)$/i.test(recipientCountry))
  );
  const recipientCityStatePin = [
    recipientCity,
    recipientState,
    recipientPincode,
    recipientCountry && !/^(in|ind|india)$/i.test(recipientCountry) ? recipientCountry : null,
  ].filter(Boolean).join(', ');

  // 2. Sender Details (Ship From)
  const senderName = dropshipSender?.sender_name || inquiry.dropship_sender_name || inquiry.business_name || 'Weave 365 Partner';
  const senderPhone = dropshipSender?.sender_phone || inquiry.dropship_sender_phone || inquiry.sender_phone || inquiry.phone || '';
  const senderGstin = dropshipSender?.gstin || inquiry.dropship_sender_gstin || '';

  const rawSenderLine1 = dropshipSender?.address_line1 || dropshipSender?.sender_address || inquiry.dropship_sender_address || '';
  const rawSenderLine2 = dropshipSender?.address_line2 || '';
  const senderCity = dropshipSender?.city || inquiry.dropship_sender_city || '';
  const senderState = dropshipSender?.state || inquiry.dropship_sender_state || '';
  const senderPincode = dropshipSender?.pincode || inquiry.dropship_sender_pincode || '';

  const senderCityStatePin = [senderCity, senderState, senderPincode].filter(Boolean).join(', ') || (rawSenderLine1 ? '' : 'Varanasi, Uttar Pradesh, 221001');
  const senderLine1 = rawSenderLine1 || 'Varanasi Logistics Center';
  const senderLine2 = rawSenderLine2;

  // 3. Logistics & Package Info
  const carrier = inquiry.tracking_carrier || inquiry.shipping_partner || 'Pending Courier';
  const trackingNumber = inquiry.tracking_number || 'Pending';

  // 4. Order & Invoice Meta
  const rawOrderId = inquiry.order_number || String(inquiry.id || '').substring(0, 8);
  const displayOrderId = String(rawOrderId)
    .replace(/^#+/, '')
    .replace(/^ORD[-_\s]*/i, '')
    .replace(/^#+/, '')
    .trim()
    .substring(0, 12)
    .toUpperCase() || 'ORDER';

  const orderDateObj = inquiry.created_at ? new Date(inquiry.created_at) : new Date();
  const orderDate = orderDateObj.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  const invoiceNo = inquiry.invoice_number || `INV-${displayOrderId}`;
  const invoiceDate = inquiry.invoice_date 
    ? new Date(inquiry.invoice_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : orderDate;

  // 5. Items & Pricing
  const rawItems = (Array.isArray(inquiry.order_items) && inquiry.order_items.length > 0)
    ? inquiry.order_items
    : (Array.isArray(inquiry.items) && inquiry.items.length > 0 ? inquiry.items : []);

  const customPricing = getDropshipCustomPricing(inquiry);
  const isApiWholesaleSlip = !customPricing.hasCustom && Boolean(
    inquiry.isApi ||
    inquiry._sourceTable === 'api_orders' ||
    inquiry.reseller_order_id ||
    Number(inquiry.wholesale_subtotal_inr || 0) > 0 ||
    Number(inquiry.total_wholesale_inr || 0) > 0
  );
  const slipCurrency = customPricing.hasCustom
    ? (String(inquiry.order_currency || inquiry.display_currency || inquiry.currency || 'INR').trim().toUpperCase() || 'INR')
    : (isApiWholesaleSlip
        ? 'INR'
        : (String(inquiry.display_currency || inquiry.currency || inquiry.order_currency || 'INR').trim().toUpperCase() || 'INR'));

  const isZeroDecimalSlip = ZERO_DECIMAL_CURRENCIES.has(slipCurrency);
  const formatSlipAmount = (val) => {
    const num = Number(val) || 0;
    if (slipCurrency === 'INR') return formatCurrencyINR(num);
    if (isZeroDecimalSlip) return Math.round(num).toLocaleString('en-US');
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // Fallback if no items array exists
  const itemsList = rawItems.length > 0 ? rawItems : [
    {
      sku: inquiry.variant_code || '121009',
      product_title: 'Handloom Saree',
      quantity: 1,
      price: inquiry.total_amount || inquiry.price || 0
    }
  ];

  let totalQty = 0;
  let grandTotal = 0;
  const applyExportZeroGst = isInternationalSlip || slipCurrency !== 'INR';

  const tableRowsHtml = itemsList.map((item, index) => {
    const skuCode = String(item.variant_code || item.sku || item.product_id || item.code || inquiry.variant_code || 'SKU').trim();
    const displayCode = skuCode.split('-')[0].trim() || skuCode || 'SKU';

    const goods = item.goods_type || item.product_type || ((item.product_title || item.title || '').toLowerCase().includes('suit') ? 'Suit' : 'Saree');
    const hsn = item.hsn || '5407';
    const qty = Math.max(1, parseInt(item.quantity || 1, 10));
    totalQty += qty;

    let unitPrice = 0;
    let discount = 0;

    const directItemPrice = Number(item.customer_price || item.selling_price || item.custom_billed_price || item.dropship_billed_price || 0);
    if (directItemPrice > 0) {
      unitPrice = directItemPrice;
      discount = Number(item.discount || 0);
    } else if (customPricing.hasCustom) {
      if (itemsList.length === 1) {
        unitPrice = customPricing.billedPrice / qty;
        discount = customPricing.discount;
      } else {
        const rawUnit = customPricing.billedPrice / itemsList.length / qty;
        unitPrice = slipCurrency === 'INR' ? Math.round(rawUnit) : Number(rawUnit.toFixed(2));
        discount = index === 0 ? customPricing.discount : 0;
      }
    } else {
      const explicitUnit = isApiWholesaleSlip
        ? Number(item.wholesale_price || item.unit_price || item.price || 0)
        : Number(item.unit_price || item.price || 0);
      unitPrice = explicitUnit || (Number(inquiry.total_amount) ? Number(inquiry.total_amount) / (itemsList.length * qty) : 0);
      discount = Number(item.discount || 0);
    }

    const amount = unitPrice * qty;
    const netAmount = Math.max(0, amount - discount);
    grandTotal += netAmount;

    // GST 5% reverse calculation applies ONLY to domestic INR textiles (exports are zero-rated)
    let taxable = netAmount;
    let igst = 0;
    if (!applyExportZeroGst) {
      taxable = Math.round(netAmount / 1.05);
      igst = netAmount - taxable;
    } else {
      taxable = isZeroDecimalSlip ? Math.round(netAmount) : Number(netAmount.toFixed(2));
      igst = 0;
    }

    return `
      <tr>
        <td style="border: 1px solid #000; padding: 5px 6px; font-size: 12px; text-align: left;">${escapeHtml(displayCode)}</td>
        <td style="border: 1px solid #000; padding: 5px 6px; font-size: 12px; text-align: left;">${escapeHtml(goods)}</td>
        <td style="border: 1px solid #000; padding: 5px 6px; font-size: 12px; text-align: center;">${escapeHtml(hsn)}</td>
        <td style="border: 1px solid #000; padding: 5px 6px; font-size: 12px; text-align: center;">${qty}</td>
        <td style="border: 1px solid #000; padding: 5px 6px; font-size: 12px; text-align: right;">${escapeHtml(formatSlipAmount(unitPrice))}</td>
        <td style="border: 1px solid #000; padding: 5px 6px; font-size: 12px; text-align: right;">${escapeHtml(formatSlipAmount(amount))}</td>
        <td style="border: 1px solid #000; padding: 5px 6px; font-size: 12px; text-align: center;">${discount > 0 ? escapeHtml(formatSlipAmount(discount)) : ''}</td>
        <td style="border: 1px solid #000; padding: 5px 6px; font-size: 12px; text-align: right;">${escapeHtml(formatSlipAmount(taxable))}</td>
        <td style="border: 1px solid #000; padding: 5px 6px; font-size: 12px; text-align: right;">${escapeHtml(formatSlipAmount(igst))}</td>
        <td style="border: 1px solid #000; padding: 5px 6px; font-size: 12px; text-align: right;">${escapeHtml(formatSlipAmount(netAmount))}</td>
      </tr>
    `;
  }).join('');

  const slipShippingAmount = customPricing.hasCustom
    ? customPricing.customerShipping
    : (slipCurrency === 'INR'
        ? Math.max(0, Number(inquiry.shipping_fee_inr || inquiry.shipping_amount || 0) || 0)
        : Math.max(0, Number(inquiry.shipping_amount || 0) || 0));

  const slipCouponDiscount = customPricing.hasCustom
    ? 0
    : Math.max(0, Number(inquiry.coupon_discount || 0) || 0);

  if (grandTotal === 0 && Number(inquiry.total_amount)) {
    grandTotal = Number(inquiry.total_amount);
  }

  let slipGrandTotal = Math.max(0, grandTotal - slipCouponDiscount + slipShippingAmount);
  if (customPricing.hasCustom) {
    slipGrandTotal = customPricing.netPrice;
  } else if (isApiWholesaleSlip && Number(inquiry.total_wholesale_inr || 0) > 0) {
    slipGrandTotal = Number(inquiry.total_wholesale_inr);
  } else if (!customPricing.hasCustom && Number(inquiry.total_amount || 0) > 0 && rawItems.length > 0) {
    slipGrandTotal = Number(inquiry.total_amount);
  }

  // Weight and dimensions
  const billedKgVal = Number(inquiry.billed_weight_kg || 0);
  const packageWeight = inquiry.package_weight
    || (billedKgVal > 0 ? `${billedKgVal} KG` : `${(totalQty * 1.2).toFixed(1)} KG`);
  const packageDimensions = inquiry.package_dimensions || '40 x 30 x 5 CM';

  const amountInWords = slipCurrency === 'INR'
    ? `Rupees ${numberToWordsINR(slipGrandTotal)} Only`
    : `Total Declared Value: ${slipCurrency} ${formatSlipAmount(slipGrandTotal)}`;

  const slipCod = getOrderCodAmounts(inquiry);
  const codBannerHtml = slipCod.isPartialCod
    ? `<div style="margin: 10px 0; padding: 8px 12px; border: 2px solid ${slipCod.isBalanceCollected ? '#166534' : '#000'}; background: ${slipCod.isBalanceCollected ? '#f0fdf4' : '#fef3c7'}; font-weight: 800; font-size: 13px; display: flex; justify-content: space-between; align-items: center;">
         <span>PAYMENT: PARTIAL COD (Advance Paid: ₹${escapeHtml(formatSlipAmount(slipCod.advanceInr))})</span>
         <span>${slipCod.isBalanceCollected ? 'COD COLLECTED — DO NOT COLLECT' : slipCod.isRto ? 'RTO / RETURNED' : `COLLECT ON DELIVERY: ₹${escapeHtml(formatSlipAmount(slipCod.balanceDueInr))}`}</span>
       </div>`
    : '';

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Courier Slip - ${escapeHtml(displayOrderId)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #f1f5f9;
      font-family: Arial, Helvetica, sans-serif;
      color: #000000;
      padding: 24px 15px;
      line-height: 1.35;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-bar {
      max-width: 190mm;
      margin: 0 auto 14px auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .print-btn {
      background: #0f172a;
      color: #ffffff;
      border: none;
      padding: 8px 18px;
      font-size: 13px;
      font-weight: bold;
      border-radius: 6px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .print-btn:hover {
      background: #1e293b;
    }
    .print-hint {
      font-size: 12px;
      color: #64748b;
    }
    .slip-box {
      width: 100%;
      max-width: 190mm;
      margin: 0 auto;
      background: #ffffff;
      border: 2px solid #000000;
      box-sizing: border-box;
    }
    .section-top {
      display: grid;
      grid-template-columns: 1fr 1fr;
      padding: 14px 18px;
    }
    .deliver-to-col {
      padding-right: 16px;
    }
    .ship-from-col {
      padding-left: 8px;
    }
    .section-label {
      font-size: 13.5px;
      margin-bottom: 2px;
    }
    .party-title {
      font-size: 15px;
      font-weight: bold;
      margin-bottom: 2px;
    }
    .party-text {
      font-size: 13px;
      line-height: 1.35;
    }
    .party-bold-location {
      font-size: 13.5px;
      font-weight: bold;
      margin-top: 2px;
      margin-bottom: 10px;
    }
    .party-mobile {
      font-size: 13px;
      margin-top: 8px;
    }
    .section-middle {
      border-top: 2px solid #000000;
      border-bottom: 2px solid #000000;
      display: grid;
      grid-template-columns: 1fr 1fr;
      padding: 12px 18px;
      font-size: 13.5px;
      line-height: 1.5;
    }
    .middle-row {
      display: flex;
    }
    .middle-label-col {
      width: 115px;
      flex-shrink: 0;
    }
    .middle-val-col {
      flex: 1;
    }
    .section-bottom {
      padding: 12px 18px 16px 18px;
    }
    .tax-invoice-heading {
      text-align: center;
      font-size: 15px;
      font-weight: bold;
      margin-bottom: 10px;
    }
    .invoice-meta-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 13px;
      margin-bottom: 10px;
      flex-wrap: nowrap;
    }
    .invoice-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      margin-bottom: 14px;
    }
    .invoice-table th {
      border: 1px solid #000000;
      padding: 5px 6px;
      font-size: 12.5px;
      font-weight: normal;
      background: #ffffff;
      box-sizing: border-box;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .invoice-table td {
      border: 1px solid #000000;
      padding: 5px 6px;
      font-size: 12px;
      box-sizing: border-box;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .amount-words-row {
      font-size: 13.5px;
      font-weight: bold;
      margin-bottom: 12px;
    }
    .disclaimer-block {
      font-size: 12.5px;
      line-height: 1.4;
      margin-bottom: 14px;
    }
    .thank-you-title {
      font-size: 14.5px;
      font-weight: bold;
    }
    @media print {
      @page {
        size: A4 portrait;
        margin: 10mm;
      }
      html, body {
        background: #ffffff !important;
        padding: 0 !important;
        margin: 0 !important;
        width: 100% !important;
      }
      .no-print {
        display: none !important;
      }
      .slip-box {
        border: 2px solid #000000 !important;
        max-width: 190mm !important;
        width: 100% !important;
        margin: 0 auto !important;
        box-shadow: none !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
    }
  </style>
</head>
<body>
  <div class="print-bar no-print">
    <button class="print-btn" onclick="window.print()">
      🖨️ Print Courier Slip
    </button>
    <span class="print-hint">Format optimized for standard thermal & A4 dispatch slips</span>
  </div>

  <div class="slip-box">
    <!-- Top Section: Deliver To (Left) & Ship From (Right) -->
    <div class="section-top">
      <div class="deliver-to-col">
        <div class="section-label">Deliver To</div>
        <div class="party-title">${escapeHtml(recipientName)}</div>
        ${cleanStreetAddress ? `<div class="party-text">${escapeHtml(cleanStreetAddress)}</div>` : ''}
        ${recipientCityStatePin ? `<div class="party-bold-location">${escapeHtml(recipientCityStatePin)}</div>` : ''}
        ${recipientPhone ? `<div class="party-mobile">Mobile: ${escapeHtml(recipientPhone)}</div>` : ''}
      </div>

      <div class="ship-from-col">
        <div class="section-label">Ship From</div>
        <div class="party-title">${escapeHtml(senderName)}</div>
        <div class="party-text">${escapeHtml(senderLine1)}</div>
        ${senderLine2 ? `<div class="party-text">${escapeHtml(senderLine2)}</div>` : ''}
        ${senderCityStatePin ? `<div class="party-text">${escapeHtml(senderCityStatePin)}</div>` : ''}
        ${senderGstin ? `<div class="party-text" style="margin-top: 2px;">GSTIN: ${escapeHtml(senderGstin)}</div>` : ''}
        ${senderPhone ? `<div class="party-text">Mobile: ${escapeHtml(senderPhone)}</div>` : ''}
      </div>
    </div>

    <!-- Middle Section: Logistics & Dimensions -->
    <div class="section-middle">
      <div>
        <div class="middle-row">
          <span class="middle-label-col">Logistics:</span>
          <span class="middle-val-col">${escapeHtml(carrier)}</span>
        </div>
        <div class="middle-row">
          <span class="middle-label-col">AWB No.</span>
          <span class="middle-val-col">${escapeHtml(trackingNumber)}</span>
        </div>
        <div class="middle-row" style="margin-top: 10px;">
          <span class="middle-label-col">Total Quantity:</span>
          <span class="middle-val-col">${totalQty} PC${totalQty > 1 ? 'S' : ''}</span>
        </div>
      </div>

      <div>
        <div class="middle-row">
          <span class="middle-label-col">Weight:</span>
          <span class="middle-val-col">${escapeHtml(packageWeight)}</span>
        </div>
        <div class="middle-row">
          <span class="middle-label-col">Dimensions:</span>
          <span class="middle-val-col">${escapeHtml(packageDimensions)}</span>
        </div>
        <div class="middle-row" style="margin-top: 10px;">
          <span class="middle-label-col">Total Value:</span>
          <span class="middle-val-col">${escapeHtml(slipCurrency === 'INR' ? '₹' : slipCurrency)} ${escapeHtml(formatSlipAmount(slipGrandTotal))}</span>
        </div>
      </div>
    </div>

    ${codBannerHtml}

    <!-- Bottom Section: Tax Invoice -->
    <div class="section-bottom">
      <div class="tax-invoice-heading">${applyExportZeroGst ? 'Commercial Invoice' : 'Tax Invoice'}</div>
      
      <div class="invoice-meta-row">
        <div>Order ID: &nbsp;${escapeHtml(displayOrderId)}</div>
        <div>Order Date: &nbsp;${escapeHtml(orderDate)}</div>
        <div>Invoice No. &nbsp;${escapeHtml(invoiceNo)}</div>
        <div>Invoice Date: &nbsp;${escapeHtml(invoiceDate)}</div>
      </div>

      <table class="invoice-table">
        <thead>
          <tr>
            <th style="width: 13%; text-align: left;">Code</th>
            <th style="width: 13%; text-align: left;">Goods</th>
            <th style="width: 9%; text-align: center;">HSN</th>
            <th style="width: 6%; text-align: center;">Qty</th>
            <th style="width: 10%; text-align: right;">Price</th>
            <th style="width: 11%; text-align: right;">Amount</th>
            <th style="width: 9%; text-align: center;">Discount</th>
            <th style="width: 10%; text-align: right;">Taxable</th>
            <th style="width: 8%; text-align: right;">${applyExportZeroGst ? 'Tax' : 'IGST'}</th>
            <th style="width: 11%; text-align: right;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${tableRowsHtml}
        </tbody>
      </table>

      ${(slipShippingAmount > 0 || slipCouponDiscount > 0) ? `
      <div style="display: flex; justify-content: flex-end; gap: 18px; font-size: 12px; margin-bottom: 10px;">
        ${slipShippingAmount > 0 ? `<div><strong>Shipping:</strong> ${escapeHtml(slipCurrency === 'INR' ? '₹' : slipCurrency)} ${escapeHtml(formatSlipAmount(slipShippingAmount))}</div>` : ''}
        ${slipCouponDiscount > 0 ? `<div><strong>Coupon Discount:</strong> -${escapeHtml(slipCurrency === 'INR' ? '₹' : slipCurrency)} ${escapeHtml(formatSlipAmount(slipCouponDiscount))}</div>` : ''}
      </div>
      ` : ''}

      <!-- Amount in words (resolves Excel formula #VALUE! to correct amount) -->
      <div class="amount-words-row">
        ${escapeHtml(amountInWords)}
      </div>

      <div class="disclaimer-block">
        <div>This is a computer-generated invoice and does not require a signature.</div>
        <div>For any questions, please contact the sender at the address listed under Ship From.</div>
      </div>

      <div class="thank-you-title">Thank you for your purchase!</div>
    </div>
  </div>

  <script>
    // Trigger print dialog after brief rendering delay
    window.addEventListener('load', function() {
      setTimeout(function() {
        window.print();
      }, 350);
    });
  </script>
</body>
</html>
  `;
}

/**
 * Opens a print popup window and loads the courier slip.
 * @param {object} inquiry 
 * @param {Array} [products] 
 */
export function printCourierSlip(inquiry, products = []) {
  if (typeof window === 'undefined') return;
  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Pop-up blocked. Please allow pop-ups to print the courier slip.');
    return;
  }
  const html = generateCourierSlipHtml(inquiry, products);
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
}

