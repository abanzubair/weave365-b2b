import { useState, useMemo } from 'react';
import {
  Truck,
  Printer,
  Search,
  Copy,
  Check,
  RefreshCw,
} from '../../components/icons.jsx';
import AdminLoadingScreen from './AdminLoadingScreen.jsx';
import { printCourierSlip } from '../../utils/courierSlipGenerator.js';
import { formatMoney } from '../../storefrontShared.jsx';
import { getOrderCodAmounts } from '../../utils/codUtils.js';
import { supabase } from '../../supabaseClient.js';
import { PAYPAL_ZERO_DECIMAL_CURRENCIES } from '../../constants/paypal.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInvoiceRowStatusInfo(status) {
  const s = String(status || '').toLowerCase().trim();
  if (s === 'awaiting_shipping_quote') {
    return {
      label: 'Awaiting Quote',
      bg: 'var(--orange-50)',
      color: 'var(--admin-warning-text)',
    };
  }
  if (s === 'payment_received' || s === 'paid' || s === 'completed' || s === 'delivered') {
    return {
      label: s === 'payment_received' || s === 'paid' ? 'Payment Received' : s.replace(/_/g, ' '),
      bg: 'var(--admin-success-bg)',
      color: 'var(--admin-success-text)',
    };
  }
  if (s === 'payment_pending' || s === 'pending_payment' || s === 'awaiting_bank_transfer' || s === 'partially_refunded' || s === 'new') {
    return {
      label: s === 'awaiting_bank_transfer'
        ? 'Awaiting Bank Wire'
        : s === 'partially_refunded'
          ? 'Partially Refunded'
          : 'Payment Pending',
      bg: 'var(--admin-warning-bg)',
      color: 'var(--admin-warning-text)',
    };
  }
  if (s === 'refunded' || s === 'reversed' || s === 'disputed' || s === 'cancelled' || s === 'expired') {
    return {
      label: s === 'disputed' ? 'PayPal Dispute' : s === 'reversed' ? 'Payment Reversed' : s.replace(/_/g, ' '),
      bg: 'var(--admin-danger-bg)',
      color: 'var(--admin-danger-text)',
    };
  }
  return {
    label: s ? s.replace(/_/g, ' ') : 'Verified',
    bg: 'var(--admin-surface-muted)',
    color: 'var(--admin-text-secondary)',
  };
}

/**
 * InvoiceCourierManager Component
 * Admin View for managing and generating:
 * - Pro-Forma Commercial Invoices
 * - Blind Courier Shipping Labels
 * - Delivery tracking records
 */
export function InvoiceCourierManager({ inquiries = [], products = [], loadAdminData, loading = false }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('orders');
  const [copyFeedback, setCopyFeedback] = useState({});

  const filteredInquiries = useMemo(() => {
    const list = inquiries.filter((inq) => {
      if (typeFilter === 'orders' && inq._sourceTable !== 'orders' && inq._sourceTable !== 'api_orders') return false;
      if (typeFilter === 'inquiries' && inq._sourceTable !== 'inquiries') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const text = `${inq.id} ${inq.order_number || ''} ${inq.reseller_order_id || ''} ${inq.buyer_name || ''} ${inq.business_name || ''} ${inq.email || ''} ${inq.phone || ''} ${inq.tracking_number || ''}`.toLowerCase();
        return text.includes(q);
      }
      return true;
    });

    return list.toSorted((a, b) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return timeB - timeA;
    });
  }, [inquiries, typeFilter, searchQuery]);

  const handleCopy = (text, id) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopyFeedback(prev => ({ ...prev, [id]: true }));
    setTimeout(() => {
      setCopyFeedback(prev => ({ ...prev, [id]: false }));
    }, 2000);
  };

  const handlePrintInvoice = (inquiry) => {
    if (typeof window === 'undefined') return;
    const methodLower = String(inquiry.payment_method || inquiry.payment_gateway || '').toLowerCase();
    const isStorefrontIntlGateway = inquiry._sourceTable === 'orders' && (methodLower === 'paypal' || methodLower === 'bank_transfer');
    const isApiWholesale = !isStorefrontIntlGateway && Boolean(
      inquiry.isApi ||
      inquiry._sourceTable === 'api_orders' ||
      inquiry.reseller_order_id ||
      Number(inquiry.wholesale_subtotal_inr || 0) > 0 ||
      Number(inquiry.total_wholesale_inr || 0) > 0
    );
    const invCurrency = isApiWholesale
      ? 'INR'
      : (String(inquiry.display_currency || inquiry.currency || inquiry.order_currency || 'INR').trim().toUpperCase() || 'INR');
    const invFrac = invCurrency === 'INR'
      ? undefined
      : (PAYPAL_ZERO_DECIMAL_CURRENCIES.has(invCurrency) ? 0 : 2);
    const invFmtOpts = { currency: invCurrency, fractionDigits: invFrac };

    const invoiceCode = inquiry.order_number || (inquiry.id ? String(inquiry.id).slice(0, 8).toUpperCase() : 'INV-1001');
    const dateStr = inquiry.created_at ? new Date(inquiry.created_at).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN');
    const buyerName = inquiry.buyer_name || inquiry.full_name || inquiry.business_name || 'Valued B2B Client';
    const buyerBusiness = inquiry.business_name || '';
    const buyerPhone = inquiry.phone || inquiry.whatsapp || 'N/A';
    const buyerEmail = inquiry.email || 'N/A';
    const countryLabel = inquiry.recipient_country || inquiry.country || '';
    const buyerCity = (inquiry.city || inquiry.pincode || countryLabel)
      ? [inquiry.city, inquiry.pincode, countryLabel].filter(Boolean).join(' - ')
      : 'India';

    const invItems = Array.isArray(inquiry.order_items) && inquiry.order_items.length > 0
      ? inquiry.order_items
      : (Array.isArray(inquiry.items) ? inquiry.items : []);

    let itemsHtml = '';
    let itemsSubtotal = 0;

    if (invItems.length > 0) {
      itemsHtml = invItems.map((it, idx) => {
        const qty = Math.max(1, Number(it.quantity || 1));
        const price = isApiWholesale
          ? Number(it.wholesale_price || it.unit_price || it.price || 0)
          : Number(it.unit_price || it.price || it.wholesale_price || 0);
        const lineTotal = qty * price;
        itemsSubtotal += lineTotal;
        return `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">${idx + 1}</td>
            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(it.product_title || it.title || 'Banarasi Handloom Textile')}</td>
            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${escapeHtml(it.variant_code || it.sku || 'N/A')}</td>
            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: center;">${qty}</td>
            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: right;">${escapeHtml(formatMoney(price, invFmtOpts))}</td>
            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: bold;">${escapeHtml(formatMoney(lineTotal, invFmtOpts))}</td>
          </tr>
        `;
      }).join('');
    } else {
      itemsSubtotal = Number(inquiry.total_amount || inquiry.estimated_amount || 0);
      itemsHtml = `
        <tr>
          <td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">1</td>
          <td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(inquiry.message || 'Banarasi Silk Saree Wholesale Order')}</td>
          <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${escapeHtml(inquiry.variant_code || 'B2B-BULK')}</td>
          <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: center;">1 Lot</td>
          <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: right;">${escapeHtml(formatMoney(itemsSubtotal, invFmtOpts))}</td>
          <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: bold;">${escapeHtml(formatMoney(itemsSubtotal, invFmtOpts))}</td>
        </tr>
      `;
    }

    const invShippingFee = invCurrency === 'INR'
      ? Math.max(0, Number(inquiry.shipping_fee_inr || inquiry.shipping_amount || 0) || 0)
      : Math.max(0, Number(inquiry.shipping_amount || 0) || 0);
    const invCouponDiscount = Math.max(0, Number(inquiry.coupon_discount || 0) || 0);
    const invCarrier = inquiry.tracking_carrier || inquiry.shipping_partner || '';
    const invWeight = Number(inquiry.billed_weight_kg || 0);

    let totalAmt = Math.max(0, itemsSubtotal - invCouponDiscount + invShippingFee);
    if (isApiWholesale && Number(inquiry.total_wholesale_inr || 0) > 0) {
      totalAmt = Number(inquiry.total_wholesale_inr);
    } else if (Number(inquiry.total_amount || 0) > 0 && (invItems.length === 0 || invShippingFee > 0 || invCouponDiscount > 0 || invCurrency !== 'INR')) {
      totalAmt = Number(inquiry.total_amount);
    }

    const summaryRowsHtml = `
      ${(invShippingFee > 0 || invCouponDiscount > 0) ? `
        <div style="font-size: 13px; color: #475569; font-weight: 500; margin-bottom: 4px;">
          Items Subtotal: ${escapeHtml(formatMoney(itemsSubtotal, invFmtOpts))}
        </div>
      ` : ''}
      ${invCouponDiscount > 0 ? `
        <div style="font-size: 13px; color: #166534; font-weight: 500; margin-bottom: 4px;">
          Coupon Discount: -${escapeHtml(formatMoney(invCouponDiscount, invFmtOpts))}
        </div>
      ` : ''}
      ${invShippingFee > 0 ? `
        <div style="font-size: 13px; color: #475569; font-weight: 500; margin-bottom: 8px;">
          Shipping${invCarrier ? ` (${escapeHtml(invCarrier)}${invWeight > 0 ? ` · ${invWeight} kg` : ''})` : ''}: +${escapeHtml(formatMoney(invShippingFee, invFmtOpts))}
        </div>
      ` : ''}
    `;

    const settlementCurr = String(inquiry.settlement_currency || '').trim().toUpperCase();
    const settlementAmt = Number(inquiry.settlement_amount || 0);
    const invCod = getOrderCodAmounts(inquiry);
    const codInvoiceHtml = invCod.isPartialCod
      ? `<div style="margin-top: 10px; padding: 10px 14px; background: #fffbeb; border: 1px solid #f59e0b; border-radius: 6px; text-align: right;">
           <div style="font-size: 13px; color: #166534; font-weight: 600;">Advance Paid Online: -${escapeHtml(formatMoney(invCod.advanceInr, invFmtOpts))}</div>
           ${invCod.isBalanceCollected
             ? `<div style="font-size: 15px; color: #166534; font-weight: 700; margin-top: 3px;">COD Balance Collected: ${escapeHtml(formatMoney(invCod.collectedAmount ?? (invCod.totalInr - invCod.advanceInr), invFmtOpts))}${invCod.remittanceRef ? ` (Ref: ${escapeHtml(invCod.remittanceRef)})` : ''}</div>`
             : invCod.isRto
               ? `<div style="font-size: 15px; color: #b91c1c; font-weight: 700; margin-top: 3px;">RTO / RETURNED (${invCod.isForfeited ? 'Advance Forfeited' : 'Advance Refunded'})</div>`
               : `<div style="font-size: 16px; color: #92400e; font-weight: 800; margin-top: 3px;">COLLECT ON DELIVERY (COD): ${escapeHtml(formatMoney(invCod.balanceDueInr, invFmtOpts))}</div>`}
         </div>`
      : '';
    const paypalMetaHtml = (String(inquiry.payment_method || '').toLowerCase() === 'paypal' || inquiry.paypal_order_id)
      ? `<div style="font-size: 12px; color: #475569; margin-top: 6px;">
           Payment: PayPal${inquiry.paypal_order_id ? ` · Order ID: ${escapeHtml(inquiry.paypal_order_id)}` : ''}${settlementCurr && settlementAmt > 0 ? ` · Settled: ${escapeHtml(formatMoney(settlementAmt, { currency: settlementCurr, fractionDigits: 2 }))}` : ''}
         </div>`
      : '';

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Commercial Pro-Forma Invoice #${escapeHtml(invoiceCode)} - Weave365</title>
        <style>
          body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; margin: 30px; color: #1f2937; line-height: 1.5; }
          .invoice-box { border: 1px solid #e5e7eb; border-radius: 8px; padding: 32px; max-width: 800px; margin: 0 auto; box-shadow: 0 4px 12px rgba(0,0,0,0.05); }
          .header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 20px; border-bottom: 2px solid #b45309; }
          .brand { font-size: 24px; font-weight: bold; color: #b45309; letter-spacing: 0.05em; }
          .subbrand { font-size: 12px; text-transform: uppercase; color: #6b7280; }
          .title { text-align: right; }
          .title h2 { margin: 0; font-size: 22px; color: #111827; }
          .title span { font-size: 14px; color: #6b7280; font-weight: 600; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin: 24px 0; }
          .card { background: #fdfbf7; border: 1px solid #f3ebe0; border-radius: 6px; padding: 16px; }
          .card-title { font-size: 11px; text-transform: uppercase; font-weight: bold; color: #b45309; margin-bottom: 8px; }
          table { width: 100%; border-collapse: collapse; margin-top: 16px; }
          th { background: #f8fafc; border-bottom: 2px solid #cbd5e1; padding: 10px; text-align: left; font-size: 12px; text-transform: uppercase; color: #475569; }
          .total-box { margin-top: 24px; text-align: right; font-size: 18px; font-weight: bold; color: #b45309; border-top: 2px solid #e2e8f0; padding-top: 12px; }
          .footer { margin-top: 40px; text-align: center; font-size: 12px; color: #9ca3af; border-top: 1px solid #e5e7eb; padding-top: 16px; }
        </style>
      </head>
      <body>
        <div class="invoice-box">
          <div class="header">
            <div>
              <div class="brand">WEAVE 365</div>
              <div class="subbrand">Wholesale Handloom & Saree Hub · Varanasi</div>
            </div>
            <div class="title">
              <h2>PRO-FORMA INVOICE</h2>
              <span>#${escapeHtml(invoiceCode)}</span>
              <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">Date: ${escapeHtml(dateStr)}</div>
            </div>
          </div>

          <div class="grid">
            <div class="card">
              <div class="card-title">Billed To (Buyer Profile)</div>
              <div style="font-size: 16px; font-weight: bold; color: #111827;">${escapeHtml(buyerName)}</div>
              ${buyerBusiness ? `<div style="font-weight: 600; color: #4b5563;">${escapeHtml(buyerBusiness)}</div>` : ''}
              <div>${escapeHtml(buyerCity)}</div>
              <div>Email: ${escapeHtml(buyerEmail)}</div>
              <div>Phone: ${escapeHtml(buyerPhone)}</div>
            </div>
            <div class="card">
              <div class="card-title">Supplier Details</div>
              <div style="font-size: 16px; font-weight: bold; color: #111827;">Weave365 Wholesale Central</div>
              <div>CK 12/45, Chowk, Varanasi, UP - 221001</div>
              <div>GSTIN: 09AAAAA0000A1Z5 (Pro-Forma)</div>
              <div>Contact: +91 8948489484</div>
              <div>Support: weave365@gmail.com</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width: 40px;">#</th>
                <th>Item Description</th>
                <th>SKU Code</th>
                <th style="text-align: center;">Qty</th>
                <th style="text-align: right;">Unit Price</th>
                <th style="text-align: right;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>

          <div class="total-box">
            ${summaryRowsHtml}
            Grand Total (${escapeHtml(invCurrency)}): ${escapeHtml(formatMoney(totalAmt, invFmtOpts))}
            ${codInvoiceHtml}
            ${paypalMetaHtml}
          </div>

          <div class="footer">
            This is an official pro-forma commercial invoice generated by Weave365 Admin Portal.<br/>
            Thank you for doing business with Varanasi Master Weavers.
          </div>
        </div>
        <script>
          window.onload = function() { window.print(); }
        </script>
      </body>
      </html>
    `;

    const printWin = window.open('', '_blank');
    if (printWin) {
      printWin.document.write(htmlContent);
      printWin.document.close();
    } else {
      alert('Pop-up blocked. Please allow pop-ups to print pro-forma invoice.');
    }
  };

  const handlePrintCourierSlip = (inquiry) => {
    printCourierSlip(inquiry, products);
  };

  if (loading) {
    return (
      <AdminLoadingScreen
        title="Loading Invoices & Courier Slips..."
        subtitle="Preparing print-ready shipping manifests and order receipts…"
      />
    );
  }

  return (
    <div className="invoice-courier-container" style={{ padding: 'var(--admin-space-6)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--admin-space-6)' }}>
        <div>
          <h1 className="admin-page-title" style={{ fontSize: 'var(--text-xl)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-heading)', margin: 0 }}>Invoice / Courier Slip</h1>
          <p style={{ color: 'var(--admin-text-muted)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', margin: 'var(--admin-space-1) 0 0 0' }}>Generate Pro-Forma Invoices, print Courier Dispatch Slips, and track fulfillment.</p>
        </div>
        <button
          type="button"
          className="admin-refresh-btn"
          onClick={() => loadAdminData && loadAdminData()}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--admin-space-1)', padding: 'var(--admin-space-2) var(--admin-space-3)', background: 'var(--admin-surface)', border: '1px solid var(--admin-border)', borderRadius: 'var(--radius-btn)', cursor: 'pointer' }}
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {/* Search Bar */}
      <div style={{ display: 'flex', gap: 'var(--admin-space-4)', marginBottom: 'var(--admin-space-5)', background: 'var(--admin-surface)', padding: 'var(--admin-space-4)', borderRadius: 'var(--radius-btn)', border: '1px solid var(--admin-border)' }}>
        <div style={{ flex: 1, position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search size={16} style={{ position: 'absolute', left: 'var(--admin-space-3)', color: 'var(--admin-text-dim)' }} />
          <input
            type="text"
            placeholder="Search by Invoice #, Buyer Name, Email, Phone or Courier Tracking #..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: '100%', padding: '9px var(--admin-space-3) 9px var(--admin-space-9)', border: '1px solid var(--admin-border-strong)', borderRadius: 'var(--admin-radius-sm)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          style={{ padding: '9px var(--admin-space-3)', border: '1px solid var(--admin-border-strong)', borderRadius: 'var(--admin-radius-sm)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', background: 'var(--admin-surface)' }}
        >
          <option value="all">All Records</option>
          <option value="orders">Orders Only</option>
          <option value="inquiries">Inquiries Only</option>
        </select>
      </div>

      {/* Table */}
      <div style={{ background: 'var(--admin-surface)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-md)', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
          <thead style={{ background: 'var(--admin-surface-subtle)', borderBottom: '1px solid var(--admin-border)' }}>
            <tr>
              <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-secondary)' }}>Invoice / Ref #</th>
              <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-secondary)' }}>Buyer Info</th>
              <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-secondary)' }}>Courier / Tracking</th>
              <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-secondary)' }}>Status</th>
              <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-secondary)', textAlign: 'center' }}>Print & Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredInquiries.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: 'var(--admin-space-6)', textAlign: 'center', color: 'var(--admin-text-muted)' }}>
                  No order or inquiry records found for invoice generation.
                </td>
              </tr>
            ) : (
              filteredInquiries.map((inq) => {
                const invCode = inq.order_number || (inq.id ? String(inq.id).slice(0, 8).toUpperCase() : 'INV-1001');
                const isCopied = copyFeedback[inq.id];

                const items = Array.isArray(inq.order_items) && inq.order_items.length > 0 ? inq.order_items : (Array.isArray(inq.items) ? inq.items : []);
                const rowMethodLower = String(inq.payment_method || inq.payment_gateway || '').toLowerCase();
                const rowIsStorefrontIntl = inq._sourceTable === 'orders' && (rowMethodLower === 'paypal' || rowMethodLower === 'bank_transfer');
                const rowIsApiWholesale = !rowIsStorefrontIntl && Boolean(
                  inq.isApi ||
                  inq._sourceTable === 'api_orders' ||
                  inq.reseller_order_id ||
                  Number(inq.wholesale_subtotal_inr || 0) > 0 ||
                  Number(inq.total_wholesale_inr || 0) > 0
                );
                const rowBillingCurrency = rowIsApiWholesale
                  ? 'INR'
                  : (String(inq.display_currency || inq.currency || inq.order_currency || 'INR').trim().toUpperCase() || 'INR');
                const rowCustomerCurrency = String(inq.order_currency || inq.currency || 'INR').trim().toUpperCase() || 'INR';
                const rowBillingFrac = rowBillingCurrency === 'INR'
                  ? undefined
                  : (PAYPAL_ZERO_DECIMAL_CURRENCIES.has(rowBillingCurrency) ? 0 : 2);
                const rowCustomerFrac = rowCustomerCurrency === 'INR'
                  ? undefined
                  : (PAYPAL_ZERO_DECIMAL_CURRENCIES.has(rowCustomerCurrency) ? 0 : 2);
                const rowBillingFmtOpts = { currency: rowBillingCurrency, fractionDigits: rowBillingFrac };
                const rowStatusInfo = getInvoiceRowStatusInfo(inq.status);
                const isPayPalOrder =
                  String(inq.payment_method || '').toLowerCase() === 'paypal' ||
                  String(inq.payment_gateway || '').toLowerCase() === 'paypal' ||
                  Boolean(inq.paypal_order_id);
                const rowSettlementCurr = String(inq.settlement_currency || '').trim().toUpperCase();
                const rowSettlementAmt = Number(inq.settlement_amount || 0);
                
                // 1. Slip retail price (declared retail value on dropship parcel slip)
                let slipPrice = 0;
                const noteText = inq.shipping_notes || inq.message || '';
                const mSlip = noteText.match(/Billed (?:Retail )?Price on (?:Parcel )?Slip:\s*(?:₹|[$€£¥]|[A-Z]{3}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)/i);
                if (mSlip && mSlip[1]) {
                  slipPrice = Number(mSlip[1].replace(/,/g, '')) || 0;
                } else if (items.length > 0 && inq.is_dropship) {
                  slipPrice = items.reduce((acc, it) => acc + (Number(it.customer_price || it.selling_price || it.custom_billed_price || 0) * (it.quantity || 1)), 0);
                }

                // 2. Wholesale due (authoritative total_wholesale_inr / total_amount including shipping)
                let wholesaleDue = rowIsApiWholesale
                  ? Number(inq.total_wholesale_inr || inq.total_amount || 0)
                  : Number(inq.total_amount || 0);
                if (!wholesaleDue && noteText) {
                  const mTotalPayable = noteText.match(/Total Payable \(INR\):\s*(?:₹|[A-Z]{3}\s*)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
                  const mWholesale = noteText.match(/Wholesale (?:Subtotal|Due):\s*(?:₹|[A-Z]{3}\s*)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
                  if (mTotalPayable?.[1]) {
                    wholesaleDue = Number(mTotalPayable[1].replace(/,/g, '')) || 0;
                  } else if (mWholesale?.[1]) {
                    wholesaleDue = Number(mWholesale[1].replace(/,/g, '')) || 0;
                  }
                }
                if (!wholesaleDue && items.length > 0) {
                  wholesaleDue = items.reduce((acc, it) => acc + (Number(it.wholesale_price || it.unit_price || it.price || 0) * (it.quantity || 1)), 0);
                }

                const rowShippingDisplay = rowBillingCurrency === 'INR'
                  ? Number(inq.shipping_fee_inr || inq.shipping_amount || 0)
                  : Number(inq.shipping_amount || 0);
                const rowCarrierLabel = inq.tracking_carrier || inq.shipping_partner || 'Standard Courier';
                const rowCod = getOrderCodAmounts(inq);

                return (
                  <tr key={inq.id} style={{ borderBottom: '1px solid var(--admin-border-subtle)' }}>
                    <td style={{ padding: '14px var(--admin-space-4)' }}>
                      <span style={{ fontFamily: 'monospace', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-primary)', background: 'var(--admin-surface-muted)', padding: '3px var(--admin-space-2)', borderRadius: 'var(--admin-radius-xs)' }}>
                        #{invCode}
                      </span>
                      {inq.reseller_order_id && (
                        <div style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', marginTop: 'var(--admin-space-1)' }}>
                          Ref: {inq.reseller_order_id}
                        </div>
                      )}
                      {isPayPalOrder && (
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--admin-info-text)', marginTop: '4px', fontWeight: 'var(--fw-semibold)' }}>
                          PayPal{rowSettlementCurr && rowSettlementAmt > 0 ? ` (${formatMoney(rowSettlementAmt, { currency: rowSettlementCurr, fractionDigits: 2 })})` : ''}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '14px var(--admin-space-4)' }}>
                      <div style={{ fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-heading)' }}>{inq.buyer_name || inq.full_name || 'B2B Buyer'}</div>
                      {inq.business_name && <div style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-secondary)' }}>{inq.business_name}</div>}
                      <div style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>{inq.email || 'No email'} · {inq.phone || 'No phone'}</div>
                      {(slipPrice > 0 || wholesaleDue > 0) && (
                        <div style={{ marginTop: 'var(--admin-space-1)', display: 'flex', gap: 'var(--admin-space-1)', alignItems: 'center', flexWrap: 'wrap' }}>
                          {slipPrice > 0 && (
                            <span style={{ fontSize: 'var(--text-xs)', background: 'var(--admin-metric-green-bg)', color: 'var(--admin-metric-green)', border: '1px solid var(--admin-metric-green-border)', padding: '2px 7px', borderRadius: 'var(--admin-radius-xs)', fontWeight: 'var(--fw-bold)' }} title="Declared retail price to print on the parcel courier slip">
                              Slip Value: {formatMoney(slipPrice, { currency: rowCustomerCurrency, fractionDigits: rowCustomerFrac })}
                            </span>
                          )}
                          {wholesaleDue > 0 && (
                            <span style={{ fontSize: 'var(--text-xs)', background: 'var(--admin-surface-subtle)', color: 'var(--admin-text-secondary)', border: '1px solid var(--admin-border)', padding: '2px 7px', borderRadius: 'var(--admin-radius-xs)', fontWeight: 'var(--fw-medium)' }} title={rowIsApiWholesale ? 'Your wholesale procurement price from reseller' : 'Order total'}>
                              {rowIsApiWholesale ? 'Wholesale' : 'Total'}: {formatMoney(wholesaleDue, rowBillingFmtOpts)}
                            </span>
                          )}
                          {rowCod.isPartialCod && (
                            <span
                              style={{
                                fontSize: 'var(--text-xs)',
                                padding: '2px 7px',
                                borderRadius: 'var(--admin-radius-xs)',
                                fontWeight: 'var(--fw-bold)',
                                background: rowCod.isBalanceCollected ? 'var(--green-50)' : (rowCod.isRto ? 'var(--red-50)' : 'var(--slate-100)'),
                                color: rowCod.isBalanceCollected ? 'var(--green-700)' : (rowCod.isRto ? 'var(--red-800)' : 'var(--slate-800)'),
                                border: `1px solid ${rowCod.isBalanceCollected ? 'var(--green-200)' : (rowCod.isRto ? 'var(--red-200)' : 'var(--slate-200)')}`,
                              }}
                            >
                              {rowCod.isBalanceCollected
                                ? 'COD Collected'
                                : rowCod.isRto
                                  ? `RTO (${rowCod.isForfeited ? 'Forfeited' : 'Refunded'})`
                                  : `Collect COD: ${formatMoney(rowCod.balanceDueInr, { currency: 'INR' })} (Adv: ${formatMoney(rowCod.advanceInr, { currency: 'INR' })})`}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '14px var(--admin-space-4)' }}>
                      <div style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-medium)' }}>
                        {rowCarrierLabel}{inq.shipping_zone ? ` (${inq.shipping_zone})` : ''}
                      </div>
                      <div style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', fontFamily: 'monospace', color: 'var(--admin-info)' }}>
                        {inq.tracking_number || 'No tracking ID'}
                      </div>
                      {(rowShippingDisplay > 0 || Number(inq.billed_weight_kg || 0) > 0) && (
                        <div style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', marginTop: '2px' }}>
                          {Number(inq.billed_weight_kg || 0) > 0 ? `${inq.billed_weight_kg} kg` : ''}
                          {Number(inq.billed_weight_kg || 0) > 0 && rowShippingDisplay > 0 ? ' · ' : ''}
                          {rowShippingDisplay > 0 ? `Ship: ${formatMoney(rowShippingDisplay, rowBillingFmtOpts)}` : ''}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '14px var(--admin-space-4)' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '4px 10px',
                        borderRadius: 'var(--admin-radius-full)',
                        fontSize: 'var(--text-xs)',
                        fontWeight: 'var(--fw-bold)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        background: rowStatusInfo.bg,
                        color: rowStatusInfo.color,
                      }}>
                        {rowStatusInfo.label}
                      </span>
                    </td>
                    <td style={{ padding: '14px var(--admin-space-4)', textAlign: 'center' }}>
                      <div style={{ display: 'flex', gap: 'var(--admin-space-2)', justifyContent: 'center' }}>
                        {(inq.status === 'payment_pending' || inq.status === 'new' || inq.status === 'awaiting_bank_transfer') && !isPayPalOrder && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const { data: { session } } = await supabase.auth.getSession();
                                const token = session?.access_token || '';
                                const res = await fetch('/api/v1/verify-order-payment', {
                                  method: 'POST',
                                  headers: {
                                    'Content-Type': 'application/json',
                                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                                  },
                                  body: JSON.stringify({ order_id: inq.id, payment_method: 'admin_reconciliation' }),
                                });
                                const resData = await res.json().catch(() => ({}));
                                if (!res.ok) {
                                  alert(resData?.message || resData?.error || 'Failed to mark order as paid.');
                                  return;
                                }
                                if (loadAdminData) loadAdminData({ silent: true });
                              } catch (e) {
                                console.error('Error marking order paid:', e);
                                alert(e.message || 'Failed to mark order as paid.');
                              }
                            }}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--admin-space-1)', padding: '6px var(--admin-space-2)', background: 'var(--admin-success-text)', color: 'var(--admin-text-inverse)', border: 'none', borderRadius: 'var(--admin-radius-sm)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', cursor: 'pointer' }}
                            title="Mark Wholesale Payment Received"
                          >
                            <Check size={12} /> Mark Paid
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handlePrintInvoice(inq)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--admin-space-1)', padding: '6px var(--admin-space-3)', background: 'var(--admin-info)', color: 'var(--admin-text-inverse)', border: 'none', borderRadius: 'var(--radius-btn)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', cursor: 'pointer' }}
                          title="Print Commercial Pro-Forma Invoice"
                        >
                          <Printer size={13} /> Invoice
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintCourierSlip(inq)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--admin-space-1)', padding: '6px var(--admin-space-3)', background: 'var(--admin-metric-green)', color: 'var(--admin-text-inverse)', border: 'none', borderRadius: 'var(--radius-btn)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', cursor: 'pointer' }}
                          title="Print Courier Shipping Slip"
                        >
                          <Truck size={13} /> Courier Slip
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(`Invoice #${invCode}\nBuyer: ${inq.buyer_name || ''}\nCarrier: ${inq.tracking_carrier || 'Delhivery'}\nTracking: ${inq.tracking_number || 'N/A'}`, inq.id)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--admin-space-1)', padding: '6px var(--admin-space-2)', background: 'var(--admin-surface-muted)', color: 'var(--admin-text-secondary)', border: '1px solid var(--admin-border-strong)', borderRadius: 'var(--radius-btn)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', cursor: 'pointer' }}
                          title="Copy Info"
                        >
                          {isCopied ? <Check size={13} style={{ color: 'var(--admin-success)' }} /> : <Copy size={13} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
