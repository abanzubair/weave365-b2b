/**
 * @file AdminTrackingPanel.jsx
 * @description Master Coordinator & Tracking Management Panel for Weave365 Admin.
 * Provides streamlined order inspection, logistics carrier assignment, real-time status management,
 * automated buyer WhatsApp dispatch alerts, direct courier tracking links, and 
 * blind dropship dispatch label generation with an impeccable, quiet, scan-first interface.
 */

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { 
  Truck, 
  Search, 
  Edit3, 
  X, 
  ExternalLink, 
  MessageSquareText, 
  Copy,
  Check,
  Printer,
  Package,
  Clock,
  CheckCircle2,
  AlertCircle,
  Eye,
  Send,
  ShieldCheck,
  Layers,
  Calendar,
  MapPin,
  User,
  Phone,
  ShoppingBag,
  RotateCcw,
  MessageCircle,
  HelpCircle,
  ArrowUpRight,
  ArrowDown,
  ArrowUp,
  Tag
} from '../../components/icons.jsx';
import { supabase } from '../../supabaseClient.js';
import { fallbackProductImage, formatMoney } from '../../storefrontShared.jsx';
import { PAYPAL_ZERO_DECIMAL_CURRENCIES } from '../../constants/paypal.js';
import { getProductCategorySlug } from '../../config.js';
import AdminLoadingScreen from './AdminLoadingScreen.jsx';
import { printCourierSlip, getDropshipCustomPricing } from '../../utils/courierSlipGenerator.js';
import { getOrderCodAmounts } from '../../utils/codUtils.js';
import { useCountryCurrency } from '../../store/useCountryCurrency.js';
import { DEFAULT_BASELINE_RATES } from '../../constants/currencyRates.js';
import { useSegmentedSlider } from '../../components/developer/SegmentedControl.jsx';
import '../../styles/segmentedControl.css';

function computeDropshipMarkupSummary({ itemsRetailInCurrency = 0, wholesaleInr = 0, currency = 'INR', exchangeRates = {} }) {
  const curr = String(currency || 'INR').trim().toUpperCase() || 'INR';
  const retailVal = Number(itemsRetailInCurrency) || 0;
  const wholesaleVal = Number(wholesaleInr) || 0;
  if (retailVal <= 0 || wholesaleVal <= 0) {
    return { hasMarkup: false, markupInr: 0, markupPct: 0, customerInrApprox: 0, rate: 1, isEstimated: false };
  }
  const rate = curr === 'INR'
    ? 1
    : Number(exchangeRates?.[curr] || DEFAULT_BASELINE_RATES?.[curr] || 0);
  if (rate <= 0) {
    return { hasMarkup: false, markupInr: 0, markupPct: 0, customerInrApprox: 0, rate: 0, isEstimated: curr !== 'INR' };
  }
  const customerInrApprox = curr === 'INR' ? retailVal : Math.round(retailVal / rate);
  const markupInr = customerInrApprox - wholesaleVal;
  const markupPct = wholesaleVal > 0 ? (markupInr / wholesaleVal) * 100 : 0;
  return {
    hasMarkup: true,
    markupInr,
    markupPct,
    customerInrApprox,
    rate,
    isEstimated: curr !== 'INR',
  };
}

async function updateSupabaseOrderTracking(id, { status, trackingCarrier, trackingNumber, trackingMessage, sourceTable }) {
  let table = 'inquiries';
  if (sourceTable === 'api_orders') table = 'api_orders';
  else if (sourceTable === 'orders') table = 'orders';

  const cleanCarrier = trackingCarrier && trackingCarrier.trim() ? trackingCarrier.trim() : null;
  const cleanNumber = trackingNumber && trackingNumber.trim() ? trackingNumber.trim() : null;
  const cleanMessage = trackingMessage && trackingMessage.trim() ? trackingMessage.trim() : null;

  const payload = {
    status: status,
    tracking_carrier: cleanCarrier,
    tracking_number: cleanNumber,
    tracking_message: cleanMessage,
    updated_at: new Date().toISOString()
  };
  const { error } = await supabase.from(table).update(payload).eq('id', id);
  if (error) throw error;

  if (sourceTable === 'orders') {
    try {
      const isShipped = ['shipped', 'dispatched', 'in_transit'].includes(status);
      const isDelivered = status === 'delivered';
      const fulfillmentStatus = isDelivered ? 'delivered' : (isShipped ? 'dispatched' : status);

      // Sync existing order_fulfillments row if present; insert only once when missing
      const { data: existingFulfillments } = await supabase
        .from('order_fulfillments')
        .select('id')
        .eq('order_id', id)
        .limit(1);

      if (Array.isArray(existingFulfillments) && existingFulfillments.length > 0) {
        await supabase.from('order_fulfillments').update({
          status: fulfillmentStatus,
          tracking_message: cleanMessage,
          ...(cleanCarrier ? { tracking_carrier: cleanCarrier } : {}),
          ...(cleanNumber ? { tracking_number: cleanNumber } : {}),
          ...(isShipped ? { dispatched_at: new Date().toISOString() } : {}),
          ...(isDelivered ? { delivered_at: new Date().toISOString() } : {}),
          updated_at: new Date().toISOString()
        }).eq('order_id', id);
      } else if ((cleanCarrier || cleanNumber) && (isShipped || isDelivered)) {
        await supabase.from('order_fulfillments').insert({
          order_id: id,
          tracking_carrier: cleanCarrier || '',
          tracking_number: cleanNumber || '',
          tracking_message: cleanMessage,
          status: fulfillmentStatus,
          dispatched_at: new Date().toISOString(),
          delivered_at: isDelivered ? new Date().toISOString() : null,
        });
      }
    } catch (e) {
      // Non-blocking if table or trigger already handled it
      console.warn('[AdminTrackingPanel] order_fulfillments sync notice:', e);
    }
  }
}

// Carrier tracking link generator
function getCarrierTrackingUrl(carrier = '', awb = '') {
  if (!awb) return null;
  const c = carrier.toLowerCase().trim();
  const cleanAwb = encodeURIComponent(awb.trim());

  // Domestic carriers
  if (c.includes('dtdc')) return `https://www.dtdc.in/tracking/shipment-tracking.asp`;
  if (c.includes('bluedart') || c.includes('blue dart')) return `https://www.bluedart.com/tracking`;
  if (c.includes('delhivery')) return `https://www.delhivery.com/track/package/${cleanAwb}`;
  if (c.includes('ekart')) return `https://ekartlogistics.com/shipmenttrack/${cleanAwb}`;
  if (c.includes('shadowfax')) return `https://tracker.shadowfax.in/#/track?awb=${cleanAwb}`;
  if (c.includes('xpressbees') || c.includes('xpress bees')) return `https://www.xpressbees.com/track?awbNo=${cleanAwb}`;

  // International carriers
  if (c.includes('india post') || c.includes('itps') || c.includes('speed post')) return `https://www.indiapost.gov.in/`;
  if (c.includes('aramex')) return `https://www.aramex.com/track/results?mode=0&ShipmentNumber=${cleanAwb}`;
  if (c.includes('dhl')) return `https://www.dhl.com/en/express/tracking.html?AWB=${cleanAwb}`;

  return `https://www.google.com/search?q=${encodeURIComponent(carrier + ' tracking ' + awb.trim())}`;
}

// Clean packaging preference short label
export function getShortPackagingLabel(pref) {
  if (!pref) return '';
  const p = String(pref).toLowerCase().trim();
  if (p.includes('blind')) return 'Blind Pack';
  if (p.includes('standard') || p.includes('wholesale')) return 'Standard Pack';
  if (p.includes('custom') || p.includes('branded')) return 'Custom Pack';
  if (p.includes('protective')) return 'Protective Pack';
  if (pref.length <= 14) return pref;
  return pref.split(' ')[0] + ' Pack';
}

export const DOMESTIC_CARRIERS = [
  'DTDC',
  'Blue Dart',
  'Delhivery',
  'Ekart',
  'Shadowfax',
  'Xpressbees'
];

export const INTERNATIONAL_CARRIERS = [
  'India Post (ITPS)',
  'Aramex',
  "Blue Dart Int'l",
  'DHL Express'
];

export const ALL_LOGISTIC_CARRIERS = [...DOMESTIC_CARRIERS, ...INTERNATIONAL_CARRIERS];

// Status classification helpers
export function isAwaitingShippingQuoteStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'awaiting_shipping_quote';
}

export function isNeedsAttentionStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  return (
    s === 'new' ||
    s === 'paid' ||
    s === 'unfulfilled' ||
    s === 'payment_received' ||
    s === 'payment received' ||
    s === 'payment_pending' ||
    s === 'pending_payment' ||
    s === 'awaiting_shipping_quote' ||
    s === 'awaiting_bank_transfer' ||
    s === 'partially_refunded' ||
    s === 'disputed' ||
    s === 'reversed'
  );
}

export function isOrderConfirmedStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'order_confirmed' || s === 'confirmed';
}

export function isProcessStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'in_process' || s === 'processing' || s === 'verified' || s === 'packing' || s === 'qc' || s === 'in_fulfillment' || s === 'active';
}

export function isShippedStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'shipped' || s === 'dispatched' || s === 'in_transit';
}

export function isDeliveredStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'delivered' || s === 'done' || s === 'completed';
}

export function isCancelledStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'cancelled' || s === 'rejected' || s === 'expired';
}

// Backwards-compatible aliases
export const isFulfillmentStatus = isProcessStatus;
export const isTransitStatus = isShippedStatus;

export function getOrderStatusDisplay(status) {
  const s = String(status || 'new').toLowerCase().trim();
  if (s === 'awaiting_shipping_quote') {
    return {
      label: 'Awaiting Shipping Quote',
      pillClass: 'pill-needs_attention',
      dotColor: 'var(--orange-600)',
      category: 'needs_attention'
    };
  }
  if (s === 'awaiting_bank_transfer') {
    return {
      label: 'Awaiting Bank Wire',
      pillClass: 'pill-needs_attention',
      dotColor: 'var(--orange-600)',
      category: 'needs_attention'
    };
  }
  if (s === 'pending_payment' || s === 'payment_pending') {
    return {
      label: 'Payment Pending',
      pillClass: 'pill-needs_attention',
      dotColor: 'var(--amber-600)',
      category: 'needs_attention'
    };
  }
  if (s === 'partially_refunded') {
    return {
      label: 'Partially Refunded',
      pillClass: 'pill-needs_attention',
      dotColor: 'var(--amber-600)',
      category: 'refunded'
    };
  }
  if (s === 'refunded') {
    return {
      label: 'Refunded',
      pillClass: 'pill-cancelled',
      dotColor: 'var(--red-600)',
      category: 'refunded'
    };
  }
  if (s === 'reversed') {
    return {
      label: 'Payment Reversed',
      pillClass: 'pill-cancelled',
      dotColor: 'var(--red-600)',
      category: 'reversed'
    };
  }
  if (s === 'disputed') {
    return {
      label: 'PayPal Dispute',
      pillClass: 'pill-cancelled',
      dotColor: 'var(--red-600)',
      category: 'disputed'
    };
  }
  if (s === 'new' || s === 'unfulfilled') {
    return {
      label: s === 'unfulfilled' ? 'Needs Attention' : 'New Order',
      pillClass: 'pill-needs_attention',
      dotColor: 'var(--amber-600)',
      category: 'needs_attention'
    };
  }
  if (s === 'paid' || s === 'payment_received' || s === 'payment received') {
    return {
      label: 'Payment Received',
      pillClass: 'pill-needs_attention',
      dotColor: 'var(--amber-600)',
      category: 'payment_received'
    };
  }
  if (isOrderConfirmedStatus(s)) {
    return {
      label: 'Order Confirmed',
      pillClass: 'pill-confirmed',
      dotColor: 'var(--blue-600)',
      category: 'order_confirmed'
    };
  }
  if (isProcessStatus(s)) {
    return {
      label: 'In Process',
      pillClass: 'pill-fulfillment',
      dotColor: 'var(--indigo-600)',
      category: 'in_process'
    };
  }
  if (isShippedStatus(s)) {
    return {
      label: 'Shipped',
      pillClass: 'pill-transit',
      dotColor: 'var(--pink-600)',
      category: 'shipped'
    };
  }
  if (isDeliveredStatus(s)) {
    return {
      label: 'Delivered',
      pillClass: 'pill-delivered',
      dotColor: 'var(--emerald-600)',
      category: 'delivered'
    };
  }
  if (isCancelledStatus(s)) {
    return {
      label: s === 'expired' ? 'Expired' : s === 'rto' ? 'RTO / Returned' : 'Cancelled',
      pillClass: 'pill-cancelled',
      dotColor: 'var(--red-600)',
      category: 'cancelled'
    };
  }
  if (s === 'rto') {
    return {
      label: 'RTO / Returned',
      pillClass: 'pill-cancelled',
      dotColor: 'var(--red-600)',
      category: 'rto'
    };
  }
  return {
    label: status || 'New',
    pillClass: `pill-${s}`,
    dotColor: 'var(--slate-500)',
    category: 'other'
  };
}

export function AdminTrackingPanel({ inquiries = [], profiles = [], products = [], loadAdminData, loading = false }) {
  const { exchangeRates } = useCountryCurrency();
  const [selectedInquiry, setSelectedInquiry] = useState(null);
  const [codActionLoading, setCodActionLoading] = useState(false);
  const [codActionError, setCodActionError] = useState('');
  const [codRemittanceRef, setCodRemittanceRef] = useState('');
  const [showRtoForm, setShowRtoForm] = useState(false);
  const [rtoDisposition, setRtoDisposition] = useState('forfeit');
  const [rtoRestock, setRtoRestock] = useState(true);
  const [rtoReason, setRtoReason] = useState('');
  const modalDialogRef = useRef(null);
  const [activeModalTab, setActiveModalTab] = useState('tracking'); // 'tracking' | 'details'
  const [showAllCarriers, setShowAllCarriers] = useState(false);
  const { trackRef: modalTabTrackRef, sliderReady: modalTabSliderReady } = useSegmentedSlider(
    activeModalTab,
    selectedInquiry?.id || ''
  );

  useEffect(() => {
    setShowAllCarriers(false);
    setCodActionError('');
    setCodRemittanceRef(selectedInquiry?.cod_remittance_ref || '');
    setShowRtoForm(false);
    setRtoDisposition('forfeit');
    setRtoRestock(true);
    setRtoReason('');
    const dialog = modalDialogRef.current;
    if (!dialog) return;
    if (selectedInquiry) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        let pressedOutside = false;
        const isOutside = (e) => {
          const r = dialog.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        const onPointerDown = (e) => { pressedOutside = isOutside(e); };
        const onPointerUp = (e) => { if (pressedOutside && isOutside(e)) dialog.close(); };
        dialog.addEventListener('pointerdown', onPointerDown);
        dialog.addEventListener('pointerup', onPointerUp);
        return () => {
          dialog.removeEventListener('pointerdown', onPointerDown);
          dialog.removeEventListener('pointerup', onPointerUp);
        };
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [selectedInquiry]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('new'); // Defaults to 'new' (Needs Attention)
  const [typeFilter, setTypeFilter] = useState('orders'); // 'orders' | 'dropship' | 'all'
  const [dateSortOrder, setDateSortOrder] = useState('desc'); // 'desc' = latest at top, 'asc' = oldest at top
  const [actionLoading, setActionLoading] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState({});

  const profileMap = useMemo(() => {
    return new Map((profiles || []).map(p => [p.id, p]));
  }, [profiles]);

  const resolveAccountEmail = useCallback((inquiry) => {
    if (!inquiry) return null;
    if (inquiry.account_email) return inquiry.account_email;
    if (inquiry.user_id && profileMap.has(inquiry.user_id)) {
      const p = profileMap.get(inquiry.user_id);
      if (p?.email) return p.email;
    }
    if (inquiry._sourceTable !== 'api_orders' && inquiry.email) {
      return inquiry.email;
    }
    if (inquiry.shipping_notes) {
      const match = inquiry.shipping_notes.match(/(?:Dispatched to|email[:\s]+)([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
      if (match) return match[1];
    }
    return inquiry.client_email || null;
  }, [profileMap]);

  // Form State for editing order tracking
  const [formStatus, setFormStatus] = useState('payment_received');
  const [formCarrier, setFormCarrier] = useState('');
  const [formTrackingNum, setFormTrackingNum] = useState('');
  const [formMessage, setFormMessage] = useState('');

  // Form State for finalizing international shipping quote
  const [quoteFeeInr, setQuoteFeeInr] = useState('');
  const [quotePartner, setQuotePartner] = useState('Aramex');
  const [quoteZone, setQuoteZone] = useState('');
  const [quoteWeightKg, setQuoteWeightKg] = useState('');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteSubmitting, setQuoteSubmitting] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [quoteSuccess, setQuoteSuccess] = useState('');

  // Open editor modal with selected order details
  const handleOpenEditor = (inquiry, defaultTab = 'tracking') => {
    setSelectedInquiry(inquiry);
    setActiveModalTab(defaultTab);
    setFormStatus(inquiry.status || 'new');
    setFormCarrier(inquiry.tracking_carrier || inquiry.shipping_partner || '');
    setFormTrackingNum(inquiry.tracking_number || '');
    setFormMessage(inquiry.tracking_message || '');
    setQuoteFeeInr(Number(inquiry.shipping_fee_inr || 0) > 0 ? String(inquiry.shipping_fee_inr) : '');
    setQuotePartner(inquiry.shipping_partner || inquiry.tracking_carrier || 'Aramex');
    setQuoteZone(inquiry.shipping_zone || '');
    setQuoteWeightKg(Number(inquiry.billed_weight_kg || 0) > 0 ? String(inquiry.billed_weight_kg) : '');
    setQuoteNotes('');
    setQuoteError('');
    setQuoteSuccess('');
  };

  const handleCopy = (text, id) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopyFeedback(prev => ({ ...prev, [id]: true }));
    setTimeout(() => {
      setCopyFeedback(prev => ({ ...prev, [id]: false }));
    }, 2000);
  };

  // Helper to parse delivery address from message notes
  const getParsedAddress = (msg) => {
    if (!msg) return '';
    if (msg.includes('Delivery Address:')) {
      const parts = msg.split('Delivery Address:');
      if (parts.length >= 2) return parts[1].split('. Notes:')[0].trim();
    }
    if (msg.includes('Shipping to:')) {
      const parts = msg.split('Shipping to:');
      if (parts.length >= 2) return parts[1].split('. Notes:')[0].trim();
    }
    return '';
  };

  // Resolve item image and title from products catalog or item properties
  const resolveItemDetails = (item, orderBillingCurrency = 'INR') => {
    const skuCode = String(item.variant_code || item.sku || item.product_id || item.id || '').trim();
    const baseCode = skuCode.includes('-') ? skuCode.split('-')[0].trim().toLowerCase() : skuCode.toLowerCase();
    const itemColor = String(item.color || '').trim().toLowerCase();

    let matchedProd = (products || []).find(p => {
      const pId = String(p.id || '').toLowerCase();
      const pGroup = String(p.groupKey || '').toLowerCase();
      if (pId === skuCode.toLowerCase() || pGroup === skuCode.toLowerCase()) return true;
      if (p.variants && p.variants.some(v => String(v.code || '').toLowerCase() === skuCode.toLowerCase())) return true;
      return false;
    });

    if (!matchedProd && baseCode) {
      matchedProd = (products || []).find(p => {
        const pId = String(p.id || '').toLowerCase();
        const pGroup = String(p.groupKey || '').toLowerCase();
        return pId === baseCode || pGroup === baseCode;
      });
    }

    let matchedVariant = null;
    if (matchedProd?.variants) {
      matchedVariant = matchedProd.variants.find(v => 
        String(v.code || '').toLowerCase() === skuCode.toLowerCase() ||
        (itemColor && String(v.color || v.colorName || '').toLowerCase() === itemColor)
      );
    }

    let imageSrc = item.thumbnail_url || item.image || item.image_url || '';
    if (!imageSrc && matchedProd) {
      if (itemColor && matchedProd.colorOptions) {
        const matchedOpt = matchedProd.colorOptions.find(c => String(c.name || '').toLowerCase() === itemColor);
        if (matchedOpt?.image) imageSrc = matchedOpt.image;
      }
      if (!imageSrc && itemColor && matchedProd.colorImages && matchedProd.colorImages[itemColor]) {
        imageSrc = matchedProd.colorImages[itemColor];
      }
      if (!imageSrc) {
        imageSrc = matchedVariant?.image || matchedVariant?.images?.[0] || matchedProd.images?.[0] || '';
      }
    }

    const title = item.product_title || item.title || matchedProd?.title || matchedProd?.name || 'Handloom Banarasi Saree';
    const color = item.color || matchedVariant?.color || 'Standard';
    const qty = Math.max(1, parseInt(item.quantity || 1, 10));
    const setSize = matchedProd?.totalColors || matchedProd?.variants?.length || 1;
    const isUnder999 = String(matchedProd?.category || '').toLowerCase() === 'under 999';
    const isSinglePiece = isUnder999 || setSize <= 1 || qty < setSize;

    const b2rPrice = Number(matchedVariant?.prices?.b2r || matchedVariant?.prices?.single || matchedProd?.resellerPrice || 0);
    const mrpPrice = Number(matchedVariant?.prices?.mrp || matchedVariant?.prices?.offer || matchedProd?.price || 0);
    const recordedPrice = Number(item.wholesale_price ?? item.unit_price ?? item.price ?? 0);
    const customerUnitPrice = Number(
      item.selling_price ||
      item.custom_billed_price ||
      item.dropship_billed_price ||
      item.customer_price ||
      0
    );

    let price = recordedPrice;
    const itemCurr = String(item.currency || orderBillingCurrency || 'INR').trim().toUpperCase();
    const isForeignCurrencyItem = itemCurr !== 'INR';
    // Only fall back to INR catalog prices when the order/item is in INR
    if (!isForeignCurrencyItem) {
      if (!Number(item.wholesale_price) && isSinglePiece && b2rPrice > 0 && (recordedPrice <= mrpPrice || recordedPrice === 0)) {
        price = b2rPrice;
      } else if (!price) {
        price = (isSinglePiece && b2rPrice > 0) ? b2rPrice : (mrpPrice || b2rPrice || 0);
      }
    }
    const targetProductId = matchedProd?.id || item.product_id || baseCode || skuCode;
    const categorySlug = getProductCategorySlug(targetProductId, matchedProd?.category);
    const queryParams = [];
    if (color && color !== 'Standard') {
      queryParams.push(`color=${encodeURIComponent(color)}`);
    }
    if (matchedVariant?.code && matchedVariant.code !== targetProductId) {
      queryParams.push(`variant=${encodeURIComponent(matchedVariant.code)}`);
    }
    const queryString = queryParams.length > 0 ? `?${queryParams.join('&')}` : '';
    const productUrl = targetProductId ? `/${categorySlug}/${encodeURIComponent(targetProductId)}${queryString}` : '#';

    return {
      sku: skuCode || 'SKU',
      title,
      color,
      price,
      customerUnitPrice,
      image: imageSrc || fallbackProductImage,
      quantity: Math.max(1, parseInt(item.quantity || 1, 10)),
      productId: targetProductId,
      productUrl
    };
  };

  // Generate WhatsApp message url for buyer
  const getBuyerWhatsAppUrl = (inquiry) => {
    const rawPhone = inquiry.dropship_recipient_phone || inquiry.phone || '';
    const cleanPhone = rawPhone.replace(/[^0-9]/g, '');
    if (!cleanPhone) return null;
    const isIntl = Boolean(
      inquiry.is_international ||
      (inquiry.recipient_country_code && String(inquiry.recipient_country_code).trim().toUpperCase() !== 'IN')
    );
    const phoneWithCountry = (!isIntl && cleanPhone.length === 10) ? `91${cleanPhone}` : cleanPhone;
    
    const recipientName = inquiry.dropship_recipient_name || inquiry.buyer_name || 'Customer';
    const orderIdShort = inquiry.order_number || inquiry.id.substring(0, 8);
    const trackingUrl = `https://weave365.com/order-tracking/${encodeURIComponent(inquiry.order_number || inquiry.id)}`;
    const carrierText = inquiry.tracking_carrier ? ` via ${inquiry.tracking_carrier} (AWB: ${inquiry.tracking_number || 'in transit'})` : '';
    
    const msg = `Hello ${recipientName}, your order #${orderIdShort} from Weave365 is confirmed${carrierText}.\n\nYou can track live delivery status here:\n${trackingUrl}\n\nThank you for choosing authentic Banarasi handlooms!`;
    return `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(msg)}`;
  };

  const handlePrintBlindLabel = (inquiry) => {
    printCourierSlip(inquiry, products);
  };

  // Helper template filler for quick notification message
  const getTrackingNoteForStatus = (type, carrierOverride = formCarrier, trackingOverride = formTrackingNum) => {
    if (type === 'awaiting_shipping_quote') {
      return 'Our export team is confirming the international courier shipping quote for your destination. Your INR payment link will be shared shortly.';
    }
    if (type === 'payment_received' || type === 'paid' || type === 'needs_attention' || type === 'new') {
      return 'Payment received successfully! Your order is queued for confirmation and processing at our Varanasi center.';
    }
    if (type === 'order_confirmed' || type === 'confirmed') {
      return 'Order confirmed! Our weaving and fulfillment team is reviewing your item details and scheduling dispatch.';
    }
    if (type === 'in_process' || type === 'verified' || type === 'processing') {
      return 'Your order is in process! Your pieces are currently undergoing quality inspection and careful packaging at our Varanasi hub.';
    }
    if (type === 'shipped' || type === 'dispatched' || type === 'in_transit') {
      const cleanCarrier = String(carrierOverride || '').trim();
      const cleanTracking = String(trackingOverride || '').trim();
      const carrierStr = cleanCarrier ? ` via ${cleanCarrier}` : '';
      const trackingStr = cleanTracking ? ` (Tracking AWB: ${cleanTracking})` : '';
      return `Package shipped${carrierStr}${trackingStr}! Your shipment is on its way to your destination.`;
    }
    if (type === 'delivered' || type === 'done') {
      return 'Shipment successfully delivered! Thank you for ordering with Weave 365.';
    }
    if (type === 'cancelled' || type === 'rejected') {
      return 'This order has been cancelled. Please reach out to our team if you need assistance.';
    }
    return '';
  };

  const applyTemplate = (type, carrierOverride = formCarrier, trackingOverride = formTrackingNum) => {
    const normalizedType =
      type === 'paid' || type === 'needs_attention' || type === 'new' ? 'payment_received' :
      type === 'confirmed' ? 'order_confirmed' :
      type === 'verified' || type === 'processing' ? 'in_process' :
      type === 'dispatched' || type === 'in_transit' ? 'shipped' :
      type === 'done' ? 'delivered' :
      type === 'rejected' ? 'cancelled' :
      type;
    const note = getTrackingNoteForStatus(normalizedType, carrierOverride, trackingOverride);
    if (note) setFormMessage(note);
    setFormStatus(normalizedType);
  };

  const handleCarrierChange = (nextCarrier) => {
    setFormCarrier(nextCarrier);
    if (isShippedStatus(formStatus) && (!formMessage || formMessage.startsWith('Package shipped'))) {
      setFormMessage(getTrackingNoteForStatus('shipped', nextCarrier, formTrackingNum));
    }
  };

  const handleTrackingNumChange = (nextTracking) => {
    setFormTrackingNum(nextTracking);
    if (isShippedStatus(formStatus) && (!formMessage || formMessage.startsWith('Package shipped'))) {
      setFormMessage(getTrackingNoteForStatus('shipped', formCarrier, nextTracking));
    }
  };

  // Finalize international shipping quote (awaiting_shipping_quote -> payment_pending)
  const handleFinalizeShippingQuote = async () => {
    if (!selectedInquiry) return;
    const feeNum = Number(quoteFeeInr);
    if (!Number.isFinite(feeNum) || feeNum <= 0) {
      setQuoteError('Enter a valid positive shipping quote amount in INR.');
      return;
    }
    if (!quotePartner.trim()) {
      setQuoteError('Select or enter a courier partner name.');
      return;
    }

    setQuoteSubmitting(true);
    setQuoteError('');
    setQuoteSuccess('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || '';
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'finalize_shipping_quote',
          order_id: selectedInquiry.id,
          source_table: selectedInquiry._sourceTable === 'api_orders' ? 'api_orders' : 'orders',
          shipping_fee_inr: feeNum,
          shipping_partner: quotePartner.trim(),
          shipping_zone: quoteZone.trim() || null,
          billed_weight_kg: Number(quoteWeightKg) > 0 ? Number(quoteWeightKg) : (Number(selectedInquiry.billed_weight_kg) || 1),
          shipping_notes: quoteNotes.trim() || null,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to finalize shipping quote.');
      }

      setFormStatus('payment_pending');
      setFormCarrier(quotePartner.trim());
      setQuoteSuccess('Shipping quote finalized and payment notice sent!');
      if (loadAdminData) {
        await loadAdminData({ silent: true });
      }
    } catch (err) {
      setQuoteError(err.message || 'Failed to finalize shipping quote.');
    } finally {
      setQuoteSubmitting(false);
    }
  };

  // Submit updated order tracking to Supabase database
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!selectedInquiry) return;

    setActionLoading(true);
    try {
      await updateSupabaseOrderTracking(selectedInquiry.id, {
        status: formStatus,
        trackingCarrier: formCarrier.trim(),
        trackingNumber: formTrackingNum.trim(),
        trackingMessage: formMessage.trim(),
        sourceTable: selectedInquiry._sourceTable || 'inquiries'
      });

      setSelectedInquiry(null);
      
      if (loadAdminData) {
        await loadAdminData();
      }
    } catch (err) {
      console.error('Error updating tracking details:', err);
      alert(err.message || 'Failed to update order tracking details.');
    } finally {
      setActionLoading(false);
    }
  };

  // Filter orders by channel, status, and search query
  const { filteredInquiries, orderStats, channelCounts } = useMemo(() => {
    let allOrders = [...inquiries]
      .filter(i => {
        const s = String(i.status || '').toLowerCase().trim();
        return s !== 'draft' && s !== 'unpaid';
      })
      .map(i => {
        const isApi = Boolean(
          i.isApi ||
          i._sourceTable === 'api_orders' ||
          i.api_key_id ||
          i.reseller_order_id ||
          i.platform === 'api' ||
          i.inquiry_type === 'reseller_api_order' ||
          (typeof i.order_number === 'string' && (i.order_number.startsWith('API-') || i.order_number.startsWith('api-'))) ||
          i.payment_method === 'api_invoice_payment' ||
          (typeof i.message === 'string' && /\[(?:Wholesale API Order|API Dropship Order|API Order)/i.test(i.message))
        );
        const rawCountryCode = String(i.recipient_country_code || i.dropship_recipient_country_code || i.country_code || '').trim().toUpperCase();
        const rawCountryName = String(i.recipient_country || i.dropship_recipient_country || i.country_name || '').trim();
        const isInternational = Boolean(
          i.is_international ||
          (rawCountryCode && rawCountryCode !== 'IN') ||
          (rawCountryName && !/^(in|ind|india)$/i.test(rawCountryName))
        );
        const resolvedCountry = rawCountryName || (isInternational ? 'International Destination' : 'India');
        const resolvedCountryCode = rawCountryCode || (isInternational ? '' : 'IN');

        return {
          ...i,
          isApi,
          isDropship: Boolean(i.is_dropship || i._sourceTable === 'api_orders' || i.inquiry_type === 'reseller_api_order'),
          cleanStatus: (i.status || 'new').toLowerCase(),
          is_international: isInternational,
          recipient_country: resolvedCountry,
          recipient_country_code: resolvedCountryCode,
          shipping_fee_inr: Number(i.shipping_fee_inr || 0),
          wholesale_subtotal_inr: Number(i.wholesale_subtotal_inr || 0),
          total_wholesale_inr: Number(i.total_wholesale_inr || 0),
          billed_weight_kg: Number(i.billed_weight_kg || 0),
          order_currency: String(i.order_currency || i.display_currency || i.currency || 'INR').trim().toUpperCase() || 'INR',
          customer_shipping_amount: Number(i.customer_shipping_amount || 0),
          customer_shipping_method: i.customer_shipping_method || null,
        };
      });

    const directOrders = allOrders.filter(i => 
      i._sourceTable === 'orders' || 
      i._sourceTable === 'api_orders' ||
      i.inquiry_type === 'cart_payment' || 
      i.inquiry_type === 'cart_payment_fallback' ||
      i.inquiry_type === 'reseller_api_order'
    );
    const dropshipOrders = allOrders.filter(i => i.isDropship);
    const apiOrders = allOrders.filter(i => i.isApi);
    const partialCodDueOrders = allOrders.filter(i => getOrderCodAmounts(i).isBalancePending);

    const chCounts = {
      orders: directOrders.length,
      dropship: dropshipOrders.length,
      api: apiOrders.length,
      partialCodDue: partialCodDueOrders.length,
      all: allOrders.length
    };

    // Calculate overall stats for the active channel filter
    const baseSet = typeFilter === 'orders' 
      ? directOrders 
      : (typeFilter === 'dropship' 
          ? dropshipOrders 
          : (typeFilter === 'api'
              ? apiOrders
              : (typeFilter === 'partial_cod_due' ? partialCodDueOrders : allOrders)));

    const stats = {
      total: baseSet.length,
      newCount: baseSet.filter(i => isNeedsAttentionStatus(i.cleanStatus)).length,
      awaitingQuoteCount: baseSet.filter(i => isAwaitingShippingQuoteStatus(i.cleanStatus)).length,
      confirmedCount: baseSet.filter(i => isOrderConfirmedStatus(i.cleanStatus)).length,
      inProgressCount: baseSet.filter(i => isProcessStatus(i.cleanStatus)).length,
      dispatchedCount: baseSet.filter(i => isShippedStatus(i.cleanStatus)).length,
      deliveredCount: baseSet.filter(i => isDeliveredStatus(i.cleanStatus)).length,
    };

    let result = baseSet;

    if (statusFilter !== 'all') {
      if (statusFilter === 'new') {
        result = result.filter(i => isNeedsAttentionStatus(i.cleanStatus));
      } else if (statusFilter === 'awaiting_shipping_quote') {
        result = result.filter(i => isAwaitingShippingQuoteStatus(i.cleanStatus));
      } else if (statusFilter === 'order_confirmed') {
        result = result.filter(i => isOrderConfirmedStatus(i.cleanStatus));
      } else if (statusFilter === 'in_progress' || statusFilter === 'in_process' || statusFilter === 'in_fulfillment') {
        result = result.filter(i => isProcessStatus(i.cleanStatus));
      } else if (statusFilter === 'dispatched' || statusFilter === 'shipped' || statusFilter === 'in_transit') {
        result = result.filter(i => isShippedStatus(i.cleanStatus));
      } else if (statusFilter === 'delivered') {
        result = result.filter(i => isDeliveredStatus(i.cleanStatus));
      } else if (statusFilter === 'cancelled') {
        result = result.filter(i => isCancelledStatus(i.cleanStatus));
      } else {
        result = result.filter(i => i.cleanStatus === statusFilter.toLowerCase());
      }
    }

    const q = searchQuery.toLowerCase().trim();
    if (q) {
      result = result.filter(i => {
        const accEmail = resolveAccountEmail(i);
        return (
          (i.id && i.id.toLowerCase().includes(q)) ||
          (i.order_number && String(i.order_number).toLowerCase().includes(q)) ||
          (i.reseller_order_id && String(i.reseller_order_id).toLowerCase().includes(q)) ||
          (i.buyer_name && i.buyer_name.toLowerCase().includes(q)) ||
          (i.dropship_sender_name && i.dropship_sender_name.toLowerCase().includes(q)) ||
          (i.dropship_recipient_name && i.dropship_recipient_name.toLowerCase().includes(q)) ||
          (i.recipient_country && i.recipient_country.toLowerCase().includes(q)) ||
          (i.recipient_country_code && i.recipient_country_code.toLowerCase().includes(q)) ||
          (i.phone && i.phone.toLowerCase().includes(q)) ||
          (i.email && i.email.toLowerCase().includes(q)) ||
          (i.account_email && i.account_email.toLowerCase().includes(q)) ||
          (accEmail && accEmail.toLowerCase().includes(q)) ||
          (i.tracking_number && i.tracking_number.toLowerCase().includes(q)) ||
          (i.items && i.items.some(it => String(it.sku || it.variant_code || '').toLowerCase().includes(q)))
        );
      });
    }

    // Sort by date latest at top (descending) by default, or ascending if toggled
    const sortedResult = result.toSorted((a, b) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return dateSortOrder === 'asc' ? timeA - timeB : timeB - timeA;
    });

    return { filteredInquiries: sortedResult, orderStats: stats, channelCounts: chCounts };
  }, [inquiries, searchQuery, statusFilter, typeFilter, dateSortOrder]);

  // Quick carrier suggestions
  const carrierSuggestions = ALL_LOGISTIC_CARRIERS;

  if (loading) {
    return (
      <AdminLoadingScreen
        title="Loading Orders & Live Tracking..."
        subtitle="Syncing dispatches, courier tracking, and order fulfillments…"
      />
    );
  }

  return (
    <div className="admin-tracking-container-refined">
      
      {/* 1. 5 Gradient Metric Cards Row (Matches Dashboard top 5 cards) */}
      <div className="dashtar-gradient-grid">
        {/* Card 1: Total Orders */}
        <button 
          type="button"
          className={`dashtar-gradient-card card-gradient-blue ${statusFilter === 'all' ? 'active' : ''}`}
          onClick={() => setStatusFilter('all')}
        >
          <div className="gradient-icon-wrap text-blue">
            <Package size={18} />
          </div>
          <div className="gradient-card-val-block">
            <div className="gradient-card-large-val">{orderStats.total}</div>
            <span className="gradient-card-label-span">Total Orders</span>
          </div>
        </button>

        {/* Card 2: Needs Attention */}
        <button 
          type="button"
          className={`dashtar-gradient-card card-gradient-teal ${statusFilter === 'new' ? 'active' : ''}`}
          onClick={() => setStatusFilter(statusFilter === 'new' ? 'all' : 'new')}
        >
          <div className="gradient-icon-wrap text-teal">
            <Clock size={18} />
          </div>
          <div className="gradient-card-val-block">
            <div className="gradient-card-large-val">{orderStats.newCount}</div>
            <span className="gradient-card-label-span">Needs Attention</span>
          </div>
        </button>

        {/* Card 3: In Process */}
        <button 
          type="button"
          className={`dashtar-gradient-card card-gradient-purple ${statusFilter === 'in_progress' ? 'active' : ''}`}
          onClick={() => setStatusFilter(statusFilter === 'in_progress' ? 'all' : 'in_progress')}
        >
          <div className="gradient-icon-wrap text-purple">
            <ShieldCheck size={18} />
          </div>
          <div className="gradient-card-val-block">
            <div className="gradient-card-large-val">{orderStats.inProgressCount}</div>
            <span className="gradient-card-label-span">In Process</span>
          </div>
        </button>

        {/* Card 4: Shipped */}
        <button 
          type="button"
          className={`dashtar-gradient-card card-gradient-pink ${statusFilter === 'dispatched' ? 'active' : ''}`}
          onClick={() => setStatusFilter(statusFilter === 'dispatched' ? 'all' : 'dispatched')}
        >
          <div className="gradient-icon-wrap text-pink">
            <Truck size={18} />
          </div>
          <div className="gradient-card-val-block">
            <div className="gradient-card-large-val">{orderStats.dispatchedCount}</div>
            <span className="gradient-card-label-span">Shipped</span>
          </div>
        </button>

        {/* Card 5: Delivered */}
        <button 
          type="button"
          className={`dashtar-gradient-card card-gradient-green ${statusFilter === 'delivered' ? 'active' : ''}`}
          onClick={() => setStatusFilter(statusFilter === 'delivered' ? 'all' : 'delivered')}
        >
          <div className="gradient-icon-wrap text-green">
            <CheckCircle2 size={18} />
          </div>
          <div className="gradient-card-val-block">
            <div className="gradient-card-large-val">{orderStats.deliveredCount}</div>
            <span className="gradient-card-label-span">Delivered</span>
          </div>
        </button>
      </div>

      {/* 2. Unified Filter & Search Toolbar (Clarify & Distill) */}
      <div className="admin-orders-toolbar">
        {/* Channel / Type Segmented Pills */}
        <div className="admin-channel-pill-group">
          <button 
            type="button"
            className={`admin-channel-pill ${typeFilter === 'orders' ? 'active' : ''}`}
            onClick={() => setTypeFilter('orders')}
          >
            All Orders ({channelCounts.orders})
          </button>
          <button 
            type="button"
            className={`admin-channel-pill ${typeFilter === 'dropship' ? 'active' : ''}`}
            onClick={() => setTypeFilter('dropship')}
          >
            Dropship Packages ({channelCounts.dropship})
          </button>
          <button 
            type="button"
            className={`admin-channel-pill ${typeFilter === 'api' ? 'active' : ''}`}
            onClick={() => setTypeFilter('api')}
          >
            API Orders ({channelCounts.api || 0})
          </button>
          <button
            type="button"
            className={`admin-channel-pill ${typeFilter === 'partial_cod_due' ? 'active' : ''}`}
            onClick={() => setTypeFilter('partial_cod_due')}
          >
            Partial COD Due ({channelCounts.partialCodDue || 0})
          </button>
        </div>

        {/* Right Search & Status Filter */}
        <div className="admin-toolbar-right">
          {/* Search Field */}
          <div className="admin-search-wrap-refined">
            <Search size={15} className="admin-search-icon-refined" />
            <input
              type="text"
              placeholder="Search by Order ID, name, phone, SKU..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="admin-input-refined"
            />
            {searchQuery && (
              <button 
                type="button"
                className="admin-clear-search-btn"
                onClick={() => setSearchQuery('')}
                title="Clear Search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Status Dropdown & Reset Action */}
          <div className="admin-status-actions-row">
            <div className="admin-status-dropdown-wrap">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="admin-select-refined"
                aria-label="Filter orders by status"
              >
                <option value="new">Status: Needs Attention ({orderStats.newCount})</option>
                <option value="awaiting_shipping_quote">Status: Awaiting Shipping Quote ({orderStats.awaitingQuoteCount})</option>
                <option value="awaiting_bank_transfer">Status: Awaiting Bank Transfer</option>
                <option value="all">Status: Total Orders ({orderStats.total})</option>
                <option value="order_confirmed">Status: Order Confirmed ({orderStats.confirmedCount})</option>
                <option value="in_progress">Status: In Process ({orderStats.inProgressCount})</option>
                <option value="dispatched">Status: Shipped ({orderStats.dispatchedCount})</option>
                <option value="delivered">Status: Delivered ({orderStats.deliveredCount})</option>
                <option value="partially_refunded">Status: Partially Refunded</option>
                <option value="refunded">Status: Refunded</option>
                <option value="reversed">Status: Reversed / Chargeback</option>
                <option value="disputed">Status: Disputed</option>
                <option value="expired">Status: Expired</option>
                <option value="cancelled">Status: Cancelled</option>
              </select>
            </div>

            {(statusFilter !== 'new' || searchQuery || typeFilter !== 'orders' || dateSortOrder !== 'desc') && (
              <button 
                type="button"
                className="admin-btn-reset-filters"
                onClick={() => {
                  setStatusFilter('new');
                  setSearchQuery('');
                  setTypeFilter('orders');
                  setDateSortOrder('desc');
                }}
                title="Reset to Needs Attention"
              >
                <RotateCcw size={13} /> Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3. Streamlined Orders Table (Scan-First & Quieter) */}
      <div className="admin-orders-card-table">
        <div
          className="admin-table-scroll-container"
          tabIndex={0}
          role="region"
          aria-label="Orders and live tracking table"
        >
          <table className="admin-orders-table">
            <colgroup>
              <col style={{ width: '48px' }} />
              <col style={{ width: '118px' }} />
              <col style={{ width: '184px' }} />
              <col style={{ width: '264px' }} />
              <col style={{ width: '248px' }} />
              <col style={{ width: '154px' }} />
              <col style={{ width: '148px' }} />
              <col style={{ width: '142px' }} />
            </colgroup>
            <thead>
              <tr>
                <th 
                  scope="col"
                  className="admin-th-col admin-th-sno" 
                  style={{ width: '48px', textAlign: 'center', cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => setDateSortOrder(prev => prev === 'desc' ? 'asc' : 'desc')}
                  title={`Sort by Serial Number: currently ${dateSortOrder === 'desc' ? 'Descending (highest first)' : 'Ascending'}. Click to toggle.`}
                >
                  S.No.
                </th>
                <th 
                  scope="col"
                  className="admin-th-col admin-th-date"
                  style={{ width: '118px', textAlign: 'left', cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => setDateSortOrder(prev => prev === 'desc' ? 'asc' : 'desc')}
                  title={`Sort by Date: currently ${dateSortOrder === 'desc' ? 'Latest at top (newest first)' : 'Oldest first'}. Click to toggle.`}
                >
                  <div className="admin-th-sortable">
                    <span>Date</span>
                    {dateSortOrder === 'desc' ? (
                      <ArrowDown size={12} className="admin-sort-icon" />
                    ) : (
                      <ArrowUp size={12} className="admin-sort-icon" />
                    )}
                  </div>
                </th>
                <th scope="col" className="admin-th-col admin-th-order-id" style={{ width: '184px', textAlign: 'left' }}>Order ID</th>
                <th scope="col" className="admin-th-col admin-th-recipient" style={{ width: '264px', textAlign: 'left' }}>Recipient & Destination</th>
                <th scope="col" className="admin-th-col admin-th-items" style={{ width: '248px', textAlign: 'left' }}>Items & Pricing</th>
                <th scope="col" className="admin-th-col admin-th-carrier" style={{ width: '154px', textAlign: 'left' }}>Carrier & Tracking</th>
                <th scope="col" className="admin-th-col admin-th-status" style={{ width: '148px', textAlign: 'left' }}>Status</th>
                <th scope="col" className="admin-th-col admin-th-actions" style={{ width: '142px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInquiries.map((inquiry, index) => {
                const isIntl = Boolean(inquiry.is_international);
                const countryLabel = inquiry.recipient_country || (isIntl ? 'International Destination' : '');
                const countryDisplay = isIntl && countryLabel
                  ? `${countryLabel}${inquiry.recipient_country_code ? ` (${inquiry.recipient_country_code})` : ''}`
                  : '';
                const parsedAddr = getParsedAddress(inquiry.message);
                const addressText = inquiry.dropship_recipient_address 
                  ? `${inquiry.dropship_recipient_address}${inquiry.dropship_recipient_city ? `, ${inquiry.dropship_recipient_city}` : ''}${inquiry.dropship_recipient_state ? `, ${inquiry.dropship_recipient_state}` : ''}${inquiry.dropship_recipient_pincode ? ` - ${inquiry.dropship_recipient_pincode}` : ''}${countryDisplay ? `, ${countryDisplay}` : ''}`
                  : parsedAddr;
                const cityState = (inquiry.dropship_recipient_city || inquiry.dropship_recipient_state)
                  ? [inquiry.dropship_recipient_city, inquiry.dropship_recipient_state].filter(Boolean).join(', ')
                  : (addressText ? addressText.replace(/\s+/g, ' ').trim() : 'Address on file');
                const isDropship = inquiry.isDropship;
                const itemsList = inquiry.items || [];
                const totalItemsQty = itemsList.reduce((sum, it) => sum + Math.max(1, parseInt(it.quantity || 1, 10)), 0);
                const carrierTrackingUrl = getCarrierTrackingUrl(inquiry.tracking_carrier, inquiry.tracking_number);
                const whatsAppUrl = getBuyerWhatsAppUrl(inquiry);
                const customPricing = getDropshipCustomPricing(inquiry);
                const customerOrderCurr = String(inquiry.order_currency || inquiry.currency || 'INR').trim().toUpperCase() || 'INR';
                const isApiWholesaleRow = Boolean(
                  inquiry.isApi ||
                  inquiry.reseller_order_id ||
                  Number(inquiry.wholesale_subtotal_inr || 0) > 0 ||
                  Number(inquiry.total_wholesale_inr || 0) > 0
                );
                const isAwaitingQuote = isAwaitingShippingQuoteStatus(inquiry.status);
                const rowWholesaleInr = Number(inquiry.wholesale_subtotal_inr || 0) > 0
                  ? Number(inquiry.wholesale_subtotal_inr)
                  : (isApiWholesaleRow || customerOrderCurr === 'INR'
                      ? (itemsList.reduce((sum, it) => sum + ((Number(it.wholesale_price ?? it.price ?? it.unit_price ?? 0) || 0) * Math.max(1, parseInt(it.quantity || 1, 10))), 0) || Number(inquiry.total_amount || 0))
                      : 0);
                const rowCustomerItemsBasis = customPricing.itemsRetailTotal > 0
                  ? customPricing.itemsRetailTotal
                  : Math.max(0, customPricing.netPrice - customPricing.customerShipping);
                const rowMarkup = (isDropship && rowWholesaleInr > 0)
                  ? computeDropshipMarkupSummary({
                      itemsRetailInCurrency: rowCustomerItemsBasis,
                      wholesaleInr: rowWholesaleInr,
                      currency: customerOrderCurr,
                      exchangeRates,
                    })
                  : { hasMarkup: false };

                return (
                  <tr key={inquiry.id} className={`admin-order-row ${isDropship ? 'is-dropship-row' : ''}`}>
                    {/* S.No. (Descending) */}
                    <td className="admin-td-sno">
                      <span className="admin-order-sno-num">
                        {dateSortOrder === 'asc' ? index + 1 : filteredInquiries.length - index}
                      </span>
                    </td>

                    {/* Date & Source */}
                    <td>
                      <div className="admin-order-date-col">
                        <span className="admin-date-primary">
                          {inquiry.created_at ? new Date(inquiry.created_at).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric'
                          }) : '—'}
                        </span>
                        {inquiry.created_at && (
                          <span className="admin-date-time">
                            {new Date(inquiry.created_at).toLocaleTimeString('en-US', {
                              hour: 'numeric',
                              minute: '2-digit',
                              hour12: true
                            })}
                          </span>
                        )}
                        <div className="admin-source-badges-row">
                          {inquiry.isApi && (
                            <span className="admin-source-badge badge-api" title="Created via Developer API">
                              API
                            </span>
                          )}
                          <span className={`admin-source-badge ${isDropship ? 'badge-dropship' : 'badge-direct'}`}>
                            {isDropship ? 'Dropship' : 'Direct'}
                          </span>
                          {isIntl && (
                            <span
                              className="admin-source-badge badge-international"
                              title={`International destination: ${countryDisplay || 'International'}`}
                            >
                              INTERNATIONAL
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Order ID */}
                    <td>
                      <div className="admin-order-id-col">
                        <code className="admin-order-code" title={inquiry.order_number || inquiry.id}>
                          {inquiry.order_number || inquiry.id.substring(0, 8)}
                        </code>
                        {inquiry.reseller_order_id && (
                          <span className="admin-reseller-ref-subtext" title={`API Reseller Order Reference: #${inquiry.reseller_order_id}`}>
                            Ref: #{inquiry.reseller_order_id}
                          </span>
                        )}
                        <div className="admin-id-actions-row">
                          <button 
                            type="button" 
                            onClick={() => handleCopy(inquiry.order_number || inquiry.id, inquiry.id)}
                            className="admin-btn-icon-subtle"
                            title="Copy Order ID"
                          >
                            {copyFeedback[inquiry.id] ? <Check size={12} style={{ color: 'var(--admin-success-hover)' }} /> : <Copy size={12} />}
                          </button>
                          <a 
                            href={`/order-tracking/${encodeURIComponent(inquiry.order_number || inquiry.id)}`}
                            target="_blank" 
                            rel="noreferrer"
                            className="admin-btn-icon-subtle"
                            title="Open Buyer Tracking Page"
                          >
                            <ExternalLink size={12} />
                          </a>
                        </div>
                      </div>
                    </td>

                    {/* Recipient & Destination */}
                    <td>
                      <div className="admin-recipient-col">
                        <div className="admin-recipient-name-row">
                          <strong className="admin-recipient-name" title={inquiry.dropship_recipient_name || inquiry.buyer_name}>
                            {inquiry.dropship_recipient_name || inquiry.buyer_name || 'Customer'}
                          </strong>
                          {whatsAppUrl && (
                            <a 
                              href={whatsAppUrl} 
                              target="_blank" 
                              rel="noreferrer"
                              className="admin-wa-icon-link"
                              title="Chat on WhatsApp"
                            >
                              <MessageCircle size={11} />
                            </a>
                          )}
                        </div>
                        <div className="admin-destination-text" title={addressText}>
                          <MapPin size={11} className="admin-pin-icon" />
                          <span className="admin-loc-name">{cityState}</span>
                          {(inquiry.dropship_recipient_phone || inquiry.phone) && (
                            <>
                              <span className="admin-dot-sep">·</span>
                              <span className="admin-phone-text">{inquiry.dropship_recipient_phone || inquiry.phone}</span>
                            </>
                          )}
                        </div>
                        {isIntl && (
                          <div className="admin-sender-subtext" style={{ color: isAwaitingQuote ? 'var(--orange-600)' : 'var(--indigo-600)', fontWeight: 600 }} title={countryDisplay}>
                            {inquiry.recipient_country_code || countryLabel}
                            {inquiry.shipping_partner ? ` · ${inquiry.shipping_partner}` : ''}
                            {inquiry.shipping_zone ? ` (${inquiry.shipping_zone})` : ''}
                            {inquiry.billed_weight_kg > 0 ? ` · ${inquiry.billed_weight_kg} kg` : ''}
                            {' · '}
                            {isAwaitingQuote
                              ? 'Quote Pending'
                              : (!isApiWholesaleRow && Number(inquiry.shipping_amount || 0) > 0
                                  ? `Ship: ${formatMoney(inquiry.shipping_amount, { currency: customerOrderCurr, fractionDigits: customerOrderCurr === 'INR' ? undefined : (PAYPAL_ZERO_DECIMAL_CURRENCIES.has(customerOrderCurr) ? 0 : 2) })}`
                                  : `Ship: ${formatMoney(inquiry.shipping_fee_inr || 0, { currency: 'INR' })}`)}
                          </div>
                        )}
                        {(() => {
                          const accountEmail = resolveAccountEmail(inquiry);
                          if (!accountEmail && !inquiry.dropship_sender_name && !inquiry.business_name) return null;
                          const displaySender = accountEmail || inquiry.dropship_sender_name || inquiry.business_name || 'Account';
                          return (
                            <div 
                              className="admin-sender-subtext"
                              title={accountEmail ? `Account: ${accountEmail}${inquiry.dropship_sender_name ? ` · Sender Label: ${inquiry.dropship_sender_name}` : ''}` : undefined}
                            >
                              via <strong>{displaySender}</strong>
                            </div>
                          );
                        })()}
                      </div>
                    </td>

                    {/* Ordered Items Summary */}
                    <td>
                      {(() => {
                        const pricingStack = isDropship && (customPricing.hasCustom || rowWholesaleInr > 0) ? (
                          <div className="admin-items-pricing-stack">
                            {customPricing.hasCustom && (
                              <span
                                className="admin-slip-price-pill"
                                title={`Retail price printed on customer parcel slip: ${formatMoney(customPricing.netPrice, { currency: customerOrderCurr })}`}
                              >
                                Bill: {formatMoney(customPricing.netPrice, { currency: customerOrderCurr })}{customPricing.discount > 0 ? ` (-${formatMoney(customPricing.discount, { currency: customerOrderCurr })})` : ''}
                              </span>
                            )}
                            {rowMarkup.hasMarkup && (
                              <span
                                className={`admin-markup-pill ${rowMarkup.markupInr >= 0 ? 'is-positive' : 'is-negative'}`}
                                title={rowMarkup.isEstimated ? `Estimated reseller markup at live FX rate (customer items ≈ ${formatMoney(rowMarkup.customerInrApprox, { currency: 'INR' })} vs ₹${rowWholesaleInr} wholesale)` : `Exact reseller markup added over ₹${rowWholesaleInr} wholesale`}
                              >
                                Markup: {rowMarkup.isEstimated ? '≈' : ''}{rowMarkup.markupInr >= 0 ? '+' : ''}{formatMoney(rowMarkup.markupInr, { currency: 'INR' })} ({rowMarkup.markupPct >= 0 ? '+' : ''}{rowMarkup.markupPct.toFixed(0)}%)
                              </span>
                            )}
                          </div>
                        ) : null;

                        if (itemsList.length === 1) {
                          const resolved = resolveItemDetails(itemsList[0]);
                          return (
                            <div className="admin-items-cell-col">
                              <div className="admin-item-single-row">
                                <a 
                                  href={resolved.productUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="admin-item-thumb-link"
                                  title={`View ${resolved.title} on Storefront ↗`}
                                >
                                  <img 
                                    src={resolved.image} 
                                    alt={resolved.title} 
                                    className="admin-item-avatar"
                                    onError={(e) => { e.target.src = fallbackProductImage; }}
                                  />
                                </a>
                                <div className="admin-item-text-info">
                                  <span className="admin-item-sku" title={resolved.sku}>{resolved.sku}</span>
                                  <span className="admin-item-desc" title={`${resolved.color} · ${resolved.quantity} pc`}>
                                    {resolved.color !== 'Standard' ? `${resolved.color} · ` : ''}{resolved.quantity} {resolved.quantity > 1 ? 'pcs' : 'pc'}
                                  </span>
                                </div>
                              </div>
                              {pricingStack}
                            </div>
                          );
                        }

                        if (itemsList.length > 1) {
                          const visibleItems = itemsList.slice(0, 3);
                          const remainingCount = itemsList.length - 3;
                          return (
                            <div className="admin-items-cell-col">
                              <div 
                                className="admin-items-stack-wrap"
                                onClick={() => handleOpenEditor(inquiry, 'details')}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleOpenEditor(inquiry, 'details');
                                  }
                                }}
                                title="Click to view all items in order"
                                role="button"
                                tabIndex={0}
                              >
                                <div className="admin-items-avatar-stack">
                                  {visibleItems.map((it, idx) => {
                                    const resolved = resolveItemDetails(it);
                                    return (
                                      <img 
                                        key={idx} 
                                        src={resolved.image} 
                                        alt={resolved.title} 
                                        className="admin-item-avatar stacked"
                                        style={{ zIndex: 3 - idx }}
                                        onError={(e) => { e.target.src = fallbackProductImage; }}
                                        title={`${resolved.sku} (${resolved.color}) x${resolved.quantity}`}
                                      />
                                    );
                                  })}
                                  {remainingCount > 0 && (
                                    <span className="admin-items-avatar-more" style={{ zIndex: 0 }}>
                                      +{remainingCount}
                                    </span>
                                  )}
                                </div>
                                <div className="admin-item-text-info">
                                  <strong className="admin-item-total-qty">{totalItemsQty} items · {itemsList.length} styles</strong>
                                </div>
                              </div>
                              {pricingStack}
                            </div>
                          );
                        }

                        return <span className="admin-text-muted-subtle">{inquiry.variant_code || '1 Standard Item'}</span>;
                      })()}
                    </td>

                    {/* Logistics Carrier & Tracking */}
                    <td>
                      {inquiry.tracking_carrier || inquiry.shipping_partner || inquiry.tracking_number ? (
                        <div className="admin-carrier-col">
                          <strong className="admin-carrier-title">
                            {inquiry.tracking_carrier || inquiry.shipping_partner || "Courier"}
                          </strong>
                          <div className="admin-awb-row">
                            <span className="admin-carrier-awb" title={inquiry.tracking_number ? `AWB: ${inquiry.tracking_number}` : 'Pending'}>
                              {inquiry.tracking_number || 'Pending AWB'}
                            </span>
                            {inquiry.tracking_number && (
                              <button 
                                type="button"
                                onClick={() => handleCopy(inquiry.tracking_number, `awb-${inquiry.id}`)}
                                className="admin-btn-icon-subtle"
                                title="Copy AWB Number"
                              >
                                {copyFeedback[`awb-${inquiry.id}`] ? <Check size={11} style={{ color: 'var(--admin-success-hover)' }} /> : <Copy size={11} />}
                              </button>
                            )}
                            {carrierTrackingUrl && (
                              <a 
                                href={carrierTrackingUrl} 
                                target="_blank" 
                                rel="noreferrer" 
                                className="admin-btn-icon-subtle"
                                title={`Track on ${inquiry.tracking_carrier || "Courier"}`}
                              >
                                <ArrowUpRight size={11} />
                              </a>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="admin-unassigned-badge">Unassigned</span>
                      )}
                    </td>

                    {/* Status Badge */}
                    <td>
                      {(() => {
                        const badgeInfo = getOrderStatusDisplay(inquiry.status);
                        return (
                          <span className={`admin-status-pill ${badgeInfo.pillClass}`}>
                            <span className="admin-status-dot" style={{ background: badgeInfo.dotColor }} />
                            {badgeInfo.label}
                          </span>
                        );
                      })()}
                    </td>

                    {/* Actions */}
                    <td>
                      <div className="admin-actions-cell">
                        <button
                          type="button"
                          onClick={() => handleOpenEditor(inquiry, 'tracking')}
                          className="admin-btn-action-primary"
                          title="Update Tracking & Fulfillment"
                        >
                          <Edit3 size={13} /> <span>Update</span>
                        </button>
                        <div className="admin-actions-secondary-row">
                          {isDropship && (
                            <button
                              type="button"
                              onClick={() => handlePrintBlindLabel(inquiry)}
                              className="admin-btn-action-slip"
                              title="Print Blind Dispatch Slip"
                            >
                              <Printer size={13} /> <span>Slip</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenEditor(inquiry, 'details')}
                            className="admin-btn-action-ghost"
                            title="View Full Order Details"
                          >
                            <Eye size={13} />
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredInquiries.length === 0 && (
                <tr>
                  <td colSpan="8" className="admin-empty-table-state">
                    <div className="admin-empty-wrap">
                      <Package size={32} style={{ color: 'var(--admin-text-dim)', margin: '0 auto var(--admin-space-2)' }} />
                      <p className="admin-empty-title">No orders found</p>
                      <p className="admin-empty-sub">Try changing your search terms or filter selection.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Interactive Focused Modal (Tracking Update & Order Details) */}
      <dialog
        ref={modalDialogRef}
        closedby="any"
        aria-labelledby="admin-order-modal-title"
        className="admin-modal-dialog"
        onClose={() => setSelectedInquiry(null)}
      >
        {selectedInquiry && (
          <>
            {/* Modal Header */}
            <div className="admin-modal-header">
              <div className="admin-modal-header-left">
                <div className="admin-modal-title-row">
                  <h1 id="admin-order-modal-title" className="admin-modal-title">
                    Order #{selectedInquiry.order_number || (selectedInquiry.id ? selectedInquiry.id.substring(0, 8) : '')}
                  </h1>
                  {selectedInquiry.reseller_order_id && (
                    <span className="admin-modal-ref-inline" title={`Reseller Reference: #${selectedInquiry.reseller_order_id}`}>
                      #{selectedInquiry.reseller_order_id}
                    </span>
                  )}
                  {selectedInquiry.isApi && <span className="badge-api-mini">API</span>}
                  {selectedInquiry.isDropship && <span className="badge-dropship-mini">Dropship</span>}
                  {selectedInquiry.is_international && (
                    <span className="admin-source-badge badge-international">International</span>
                  )}
                </div>
                <div className="admin-modal-sub-row">
                  <span className="admin-modal-meta-text">
                    <strong>{selectedInquiry.dropship_recipient_name || selectedInquiry.buyer_name || 'Customer'}</strong>
                    {selectedInquiry.dropship_recipient_city ? ` · ${selectedInquiry.dropship_recipient_city}` : ''}
                    {selectedInquiry.is_international && (selectedInquiry.recipient_country_code || selectedInquiry.recipient_country)
                      ? `, ${selectedInquiry.recipient_country_code || selectedInquiry.recipient_country}`
                      : ''}
                    {selectedInquiry.shipping_partner ? ` · ${selectedInquiry.shipping_partner}` : ''}
                    {selectedInquiry.shipping_zone ? ` (${selectedInquiry.shipping_zone})` : ''}
                    {selectedInquiry.billed_weight_kg > 0 ? ` · ${selectedInquiry.billed_weight_kg} kg` : ''}
                  </span>
                </div>
              </div>

              <div className="admin-modal-header-right">
                {(() => {
                  const badgeInfo = getOrderStatusDisplay(selectedInquiry.status);
                  return (
                    <span className={`admin-status-pill ${badgeInfo.pillClass}`}>
                      <span className="admin-status-dot" style={{ background: badgeInfo.dotColor }} />
                      {badgeInfo.label}
                    </span>
                  );
                })()}
                <button 
                  type="button" 
                  className="admin-modal-close-btn"
                  onClick={() => setSelectedInquiry(null)}
                  title="Close"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Modal Tab Switcher (Spring-Sliding Segmented Control) */}
            <div className="admin-modal-tabs-strip">
              <div
                ref={modalTabTrackRef}
                data-slider={modalTabSliderReady ? 'ready' : 'static'}
                className="w365-seg-track"
                role="tablist"
                aria-label="Order inspection sections"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeModalTab === 'tracking'}
                  className={`w365-seg-btn w365-seg-btn--tab ${activeModalTab === 'tracking' ? 'active' : ''}`}
                  onClick={() => setActiveModalTab('tracking')}
                >
                  <Truck size={14} />
                  <span>Fulfillment</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeModalTab === 'details'}
                  className={`w365-seg-btn w365-seg-btn--tab ${activeModalTab === 'details' ? 'active' : ''}`}
                  onClick={() => setActiveModalTab('details')}
                >
                  <ShoppingBag size={14} />
                  <span>Order Items ({(selectedInquiry.order_items?.length || selectedInquiry.items?.length || 1)})</span>
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="admin-modal-body">
              
              {/* TAB 1: Tracking & Fulfillment Form */}
              {activeModalTab === 'tracking' && (
                <form onSubmit={handleFormSubmit} className="admin-fulfillment-form">

                  {/* Quote Finalization Section for Awaiting Shipping Quote Orders */}
                  {isAwaitingShippingQuoteStatus(selectedInquiry.status) && (
                    <div className="admin-form-section" style={{ background: 'var(--orange-50)', borderColor: 'var(--orange-100)' }}>
                      <div className="admin-section-header">
                        <span className="admin-section-title" style={{ color: 'var(--orange-600)' }}>
                          Finalize International Shipping Quote
                        </span>
                      </div>
                      <div className="admin-form-grid-2col">
                        <div className="admin-form-field-wrap">
                          <label className="admin-field-label" htmlFor="admin-quote-fee-inr">Quoted Shipping (INR ₹) *</label>
                          <input
                            id="admin-quote-fee-inr"
                            type="number"
                            min="1"
                            step="1"
                            placeholder="e.g. 2450"
                            value={quoteFeeInr}
                            onChange={(e) => setQuoteFeeInr(e.target.value)}
                            className="admin-form-input"
                          />
                        </div>
                        <div className="admin-form-field-wrap">
                          <label className="admin-field-label" htmlFor="admin-quote-partner">Courier Partner *</label>
                          <input
                            id="admin-quote-partner"
                            type="text"
                            placeholder="e.g. Aramex, DHL Express"
                            value={quotePartner}
                            onChange={(e) => setQuotePartner(e.target.value)}
                            className="admin-form-input"
                          />
                        </div>
                        <div className="admin-form-field-wrap">
                          <label className="admin-field-label" htmlFor="admin-quote-zone">Shipping Zone</label>
                          <input
                            id="admin-quote-zone"
                            type="text"
                            placeholder="e.g. Zone 7"
                            value={quoteZone}
                            onChange={(e) => setQuoteZone(e.target.value)}
                            className="admin-form-input"
                          />
                        </div>
                        <div className="admin-form-field-wrap">
                          <label className="admin-field-label" htmlFor="admin-quote-weight">Billed Weight (kg)</label>
                          <input
                            id="admin-quote-weight"
                            type="number"
                            min="0.5"
                            step="0.5"
                            placeholder="e.g. 1.5"
                            value={quoteWeightKg}
                            onChange={(e) => setQuoteWeightKg(e.target.value)}
                            className="admin-form-input"
                          />
                        </div>
                      </div>
                      <div className="admin-form-field-wrap">
                        <label className="admin-field-label" htmlFor="admin-quote-notes">Quote Note (Optional)</label>
                        <input
                          id="admin-quote-notes"
                          type="text"
                          placeholder="Optional transit / customs note for buyer"
                          value={quoteNotes}
                          onChange={(e) => setQuoteNotes(e.target.value)}
                          className="admin-form-input"
                        />
                      </div>
                      {quoteError && (
                        <div role="alert" style={{ fontSize: 'var(--admin-text-xs)', color: 'var(--red-700)', fontWeight: 600 }}>
                          {quoteError}
                        </div>
                      )}
                      {quoteSuccess && (
                        <div role="status" style={{ fontSize: 'var(--admin-text-xs)', color: 'var(--green-700)', fontWeight: 600 }}>
                          ✓ {quoteSuccess}
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          onClick={handleFinalizeShippingQuote}
                          disabled={quoteSubmitting}
                          className="admin-btn-save-primary"
                          style={{ background: 'var(--orange-600)', borderColor: 'var(--orange-600)' }}
                        >
                          {quoteSubmitting ? 'Finalizing Quote...' : 'Finalize Quote & Move to Payment Pending'}
                        </button>
                      </div>
                    </div>
                  )}
                  
                  {/* Section 1: Status Picker */}
                  <div className="admin-form-section">
                    <div className="admin-section-header">
                      <span className="admin-section-title">Order Status</span>
                    </div>
                    <div className="admin-status-picker-grid">
                      {[
                        {
                          id: 'awaiting_shipping_quote',
                          targetStatus: 'awaiting_shipping_quote',
                          label: 'Awaiting Quote',
                          color: 'var(--orange-600)',
                          themeKey: 'amber',
                          isSelected: isAwaitingShippingQuoteStatus(formStatus)
                        },
                        {
                          id: 'payment_received',
                          targetStatus: 'payment_received',
                          label: 'Payment Received',
                          color: 'var(--amber-600)',
                          themeKey: 'amber',
                          isSelected: isNeedsAttentionStatus(formStatus) && !isAwaitingShippingQuoteStatus(formStatus)
                        },
                        {
                          id: 'order_confirmed',
                          targetStatus: 'order_confirmed',
                          label: 'Order Confirmed',
                          color: 'var(--blue-600)',
                          themeKey: 'blue',
                          isSelected: isOrderConfirmedStatus(formStatus)
                        },
                        {
                          id: 'in_process',
                          targetStatus: 'in_process',
                          label: 'In Process',
                          color: 'var(--indigo-600)',
                          themeKey: 'purple',
                          isSelected: isProcessStatus(formStatus)
                        },
                        {
                          id: 'shipped',
                          targetStatus: 'shipped',
                          label: 'Shipped',
                          color: 'var(--pink-600)',
                          themeKey: 'pink',
                          isSelected: isShippedStatus(formStatus)
                        },
                        {
                          id: 'delivered',
                          targetStatus: 'delivered',
                          label: 'Delivered',
                          color: 'var(--emerald-600)',
                          themeKey: 'green',
                          isSelected: isDeliveredStatus(formStatus)
                        },
                        {
                          id: 'cancelled',
                          targetStatus: 'cancelled',
                          label: 'Cancelled',
                          color: 'var(--red-600)',
                          themeKey: 'red',
                          isSelected: isCancelledStatus(formStatus)
                        },
                      ].map(st => (
                        <button
                          key={st.id}
                          type="button"
                          className={`admin-status-card-opt opt-${st.themeKey} ${st.isSelected ? 'selected' : ''}`}
                          onClick={() => applyTemplate(st.targetStatus)}
                        >
                          <span className="admin-status-dot-sm" style={{ background: st.color }} />
                          <span className="admin-status-card-name">{st.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Section 2: Logistics & Tracking Details */}
                  <div className="admin-form-section">
                    <div className="admin-section-header">
                      <span className="admin-section-title">Logistics &amp; Tracking</span>
                    </div>
                    <div className="admin-form-grid-2col">
                      <div className="admin-form-field-wrap">
                        <label className="admin-field-label" htmlFor="admin-carrier-input">Logistics Carrier</label>
                        <input
                          id="admin-carrier-input"
                          type="text"
                          placeholder="Select or enter carrier..."
                          value={formCarrier}
                          onChange={(e) => handleCarrierChange(e.target.value)}
                          className="admin-form-input"
                        />
                      </div>

                      <div className="admin-form-field-wrap">
                        <div className="admin-label-flex-row">
                          <label className="admin-field-label" htmlFor="admin-awb-input">AWB / Tracking Number</label>
                          {formTrackingNum && formCarrier && getCarrierTrackingUrl(formCarrier, formTrackingNum) && (
                            <a 
                              href={getCarrierTrackingUrl(formCarrier, formTrackingNum)} 
                              target="_blank" 
                              rel="noreferrer" 
                              className="admin-preview-track-link"
                            >
                              Track ↗
                            </a>
                          )}
                        </div>
                        <input
                          id="admin-awb-input"
                          type="text"
                          placeholder="Tracking / AWB Number"
                          value={formTrackingNum}
                          onChange={(e) => handleTrackingNumChange(e.target.value)}
                          className="admin-form-input"
                        />
                      </div>
                    </div>

                    {(() => {
                      const isIntlOrder = Boolean(selectedInquiry.is_international);
                      const primaryCarriers = isIntlOrder ? INTERNATIONAL_CARRIERS : DOMESTIC_CARRIERS;
                      const secondaryCarriers = isIntlOrder ? DOMESTIC_CARRIERS : INTERNATIONAL_CARRIERS;
                      const visibleCarriers = showAllCarriers
                        ? [...primaryCarriers, ...secondaryCarriers]
                        : primaryCarriers;
                      return (
                        <div className="admin-carrier-subgroup">
                          <span className="admin-carrier-group-label">
                            {showAllCarriers ? 'Carriers:' : (isIntlOrder ? 'Int’l Carriers:' : 'Carriers:')}
                          </span>
                          <div className="admin-quick-carrier-tags">
                            {visibleCarriers.map(c => (
                              <button 
                                key={c} 
                                type="button" 
                                className={`admin-tag-pill ${(formCarrier || '').toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
                                onClick={() => handleCarrierChange(c)}
                              >
                                {c}
                              </button>
                            ))}
                            <button
                              type="button"
                              className="admin-tag-pill-toggle"
                              onClick={() => setShowAllCarriers(prev => !prev)}
                            >
                              {showAllCarriers ? 'Fewer' : (isIntlOrder ? '+ Domestic' : '+ Int’l')}
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Section 3: Custom Tracking Message with Templates */}
                  <div className="admin-form-section">
                    <div className="admin-section-header-flex">
                      <div className="admin-section-header">
                        <span className="admin-section-title">Tracking Note</span>
                      </div>
                      <div className="admin-quick-templates">
                        <button type="button" onClick={() => applyTemplate('awaiting_shipping_quote')} className="admin-template-btn">Awaiting Quote</button>
                        <button type="button" onClick={() => applyTemplate('payment_received')} className="admin-template-btn">Payment Received</button>
                        <button type="button" onClick={() => applyTemplate('order_confirmed')} className="admin-template-btn">Order Confirmed</button>
                        <button type="button" onClick={() => applyTemplate('in_process')} className="admin-template-btn">In Process</button>
                        <button type="button" onClick={() => applyTemplate('shipped')} className="admin-template-btn">Shipped</button>
                        <button type="button" onClick={() => applyTemplate('delivered')} className="admin-template-btn">Delivered</button>
                        <button type="button" onClick={() => applyTemplate('cancelled')} className="admin-template-btn">Cancelled</button>
                      </div>
                    </div>
                    <textarea
                      placeholder="Optional note visible to customer on live tracking page..."
                      value={formMessage}
                      onChange={(e) => setFormMessage(e.target.value)}
                      rows="2"
                      className="admin-form-textarea"
                    />
                  </div>

                  {/* Form Footer Actions */}
                  <div className="admin-modal-footer">
                    <div className="admin-modal-footer-left">
                      <a 
                        href={`/order-tracking/${selectedInquiry.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="admin-btn-ghost"
                        title="Open Buyer Live Tracking Page"
                      >
                        <ExternalLink size={14} /> <span>Live Tracking</span>
                      </a>
                    </div>
                    <div className="admin-modal-footer-right">
                      <button 
                        type="button"
                        className="admin-btn-secondary"
                        onClick={() => setSelectedInquiry(null)}
                      >
                        Cancel
                      </button>
                      <button 
                        type="submit" 
                        className="admin-btn-save-primary"
                        disabled={actionLoading}
                      >
                        {actionLoading ? 'Saving...' : 'Save Tracking'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* TAB 2: Full Order & Items Inspection (Soft, Minimal Layout) */}
              {activeModalTab === 'details' && (() => {
                const modalCustomPricing = getDropshipCustomPricing(selectedInquiry);
                const modalAccountEmail = resolveAccountEmail(selectedInquiry);
                const modalCustomerCurrency = String(selectedInquiry.order_currency || selectedInquiry.display_currency || selectedInquiry.currency || 'INR').trim().toUpperCase() || 'INR';
                const modalIsApiWholesale = Boolean(
                  selectedInquiry.isApi ||
                  selectedInquiry.reseller_order_id ||
                  Number(selectedInquiry.total_wholesale_inr || 0) > 0 ||
                  Number(selectedInquiry.wholesale_subtotal_inr || 0) > 0
                );
                const modalBillingCurrency = modalIsApiWholesale ? 'INR' : modalCustomerCurrency;
                const modalBillingFractionDigits = modalBillingCurrency === 'INR'
                  ? undefined
                  : (PAYPAL_ZERO_DECIMAL_CURRENCIES.has(modalBillingCurrency) ? 0 : 2);
                const modalIsIntl = Boolean(selectedInquiry.is_international);
                const modalIsAwaitingQuote = isAwaitingShippingQuoteStatus(selectedInquiry.status);
                const modalCountryDisplay = selectedInquiry.recipient_country
                  ? `${selectedInquiry.recipient_country}${selectedInquiry.recipient_country_code ? ` (${selectedInquiry.recipient_country_code})` : ''}`
                  : (modalIsIntl ? 'International Destination' : 'India');
                const inspectItems = (Array.isArray(selectedInquiry.order_items) && selectedInquiry.order_items.length > 0)
                  ? selectedInquiry.order_items
                  : (Array.isArray(selectedInquiry.items) ? selectedInquiry.items : []);
                const showCustomerMarkupCol = Boolean(selectedInquiry.isDropship);

                const totalQuantity = inspectItems.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);
                const itemsSubtotal = inspectItems.reduce((acc, it) => {
                  const resolved = resolveItemDetails(it, modalBillingCurrency);
                  return acc + (resolved.price * resolved.quantity);
                }, 0);

                let couponDiscount = Number(selectedInquiry.coupon_discount || 0);
                let couponCode = selectedInquiry.coupon_code || '';
                if (!couponDiscount && selectedInquiry.message) {
                  const match = selectedInquiry.message.match(/Coupon:\s*([A-Z0-9_-]+)\s*\(-?(?:₹|[$€£¥]|Rs\.?\s*|[A-Z]{3}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)\)/i);
                  if (match) {
                    couponCode = couponCode || match[1];
                    couponDiscount = Number(match[2].replace(/,/g, '')) || 0;
                  }
                }

                const explicitWholesaleSubtotal = Number(selectedInquiry.wholesale_subtotal_inr || 0);
                const explicitIntlShipping = Number(selectedInquiry.shipping_fee_inr || 0);
                const explicitTotalWholesale = Number(selectedInquiry.total_wholesale_inr || 0);
                const effectiveItemsSubtotal = (modalIsApiWholesale && explicitWholesaleSubtotal > 0) ? explicitWholesaleSubtotal : itemsSubtotal;

                const finalTotal = (modalIsApiWholesale && explicitTotalWholesale > 0)
                  ? explicitTotalWholesale
                  : ((selectedInquiry.total_amount !== undefined && selectedInquiry.total_amount !== null && Number(selectedInquiry.total_amount) > 0)
                      ? Number(selectedInquiry.total_amount)
                      : Math.max(0, effectiveItemsSubtotal - couponDiscount + explicitIntlShipping));

                const paymentMethod = selectedInquiry.payment_method
                  ? selectedInquiry.payment_method.toUpperCase()
                  : 'ONLINE PAYMENT';

                let isExpedited = String(selectedInquiry.shipping_speed || '').toLowerCase() === 'expedited' ||
                  /Shipping:\s*Expedited/i.test(selectedInquiry.message || '');

                let explicitShippingFee = !modalIsApiWholesale && Number(selectedInquiry.shipping_amount || 0) > 0
                  ? Number(selectedInquiry.shipping_amount)
                  : (explicitIntlShipping > 0 ? explicitIntlShipping : null);
                if (explicitShippingFee === null) {
                  const feeMatch = (selectedInquiry.message || '').match(/International Shipping[^:]*:\s*(?:₹|[$€£¥]|Rs\.?\s*|[A-Z]{3}\s*)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i) ||
                                   (selectedInquiry.message || '').match(/Shipping Fee:\s*(?:₹|[$€£¥]|Rs\.?\s*|[A-Z]{3}\s*)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i) ||
                                   (selectedInquiry.message || '').match(/Expedited\s*\([^)]*\)\s*\(\+?(?:₹|[$€£¥]|Rs\.?\s*|[A-Z]{3}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)\)/i);
                  if (feeMatch) {
                    explicitShippingFee = Number(feeMatch[1].replace(/,/g, '')) || 0;
                  }
                }

                const netItems = Math.max(0, effectiveItemsSubtotal - couponDiscount);
                const diff = finalTotal - netItems;

                if (modalBillingCurrency === 'INR' && !modalIsIntl && !isExpedited && diff > 0 && Math.round(diff) % 150 === 0) {
                  isExpedited = true;
                  explicitShippingFee = Math.round(diff);
                }

                let shippingFee = 0;
                let displayItemsSubtotal = effectiveItemsSubtotal;

                if (modalIsIntl) {
                  shippingFee = modalIsAwaitingQuote ? 0 : (explicitShippingFee !== null && !isNaN(explicitShippingFee) ? explicitShippingFee : Math.max(0, finalTotal - netItems));
                  if (!modalIsApiWholesale && finalTotal > 0 && Math.abs((displayItemsSubtotal - couponDiscount + shippingFee) - finalTotal) > 0.01) {
                    displayItemsSubtotal = Math.max(0, finalTotal - shippingFee + couponDiscount);
                  }
                } else if (isExpedited) {
                  shippingFee = (explicitShippingFee !== null && !isNaN(explicitShippingFee))
                    ? explicitShippingFee
                    : Math.max(0, finalTotal - netItems);
                  if (Math.abs((displayItemsSubtotal - couponDiscount + shippingFee) - finalTotal) > 0.01) {
                    displayItemsSubtotal = Math.max(0, finalTotal - shippingFee + couponDiscount);
                  }
                } else {
                  shippingFee = (explicitShippingFee !== null && !isNaN(explicitShippingFee)) ? explicitShippingFee : 0;
                  if (finalTotal > 0 && Math.abs((displayItemsSubtotal - couponDiscount + shippingFee) - finalTotal) > 0.01) {
                    displayItemsSubtotal = Math.max(0, finalTotal - shippingFee + couponDiscount);
                  }
                }

                const statusLower = String(selectedInquiry.status || '').toLowerCase().trim();
                const isPendingPayment =
                  statusLower === 'pending_payment' ||
                  statusLower === 'payment_pending' ||
                  statusLower === 'awaiting_bank_transfer' ||
                  statusLower === 'pending';
                const isCancelledOrder = statusLower === 'cancelled' || statusLower === 'expired';
                const isRefundedOrDisputed =
                  statusLower === 'refunded' ||
                  statusLower === 'partially_refunded' ||
                  statusLower === 'reversed' ||
                  statusLower === 'disputed';
                const totalStatusLabel = modalIsAwaitingQuote
                  ? 'Total Payable'
                  : (isPendingPayment
                      ? 'Amount Due'
                      : (isCancelledOrder
                          ? 'Order Total'
                          : (isRefundedOrDisputed ? 'Order Total' : 'Total Paid')));
                const modalSettlementCurrency = String(selectedInquiry.settlement_currency || '').trim().toUpperCase();
                const modalSettlementAmount = Number(selectedInquiry.settlement_amount || 0);
                const modalRefundedAmount = Number(selectedInquiry.refunded_amount || 0);
                const modalRefundCurrency = modalSettlementCurrency || modalBillingCurrency;
                const isModalPayPal =
                  String(selectedInquiry.payment_method || '').toLowerCase() === 'paypal' ||
                  String(selectedInquiry.payment_gateway || '').toLowerCase() === 'paypal' ||
                  Boolean(selectedInquiry.paypal_order_id);

                const customerItemsBasis = modalCustomPricing.itemsRetailTotal > 0
                  ? modalCustomPricing.itemsRetailTotal
                  : Math.max(0, modalCustomPricing.netPrice - modalCustomPricing.customerShipping);
                const modalMarkup = (showCustomerMarkupCol && (modalIsApiWholesale || modalBillingCurrency === 'INR'))
                  ? computeDropshipMarkupSummary({
                      itemsRetailInCurrency: customerItemsBasis,
                      wholesaleInr: displayItemsSubtotal,
                      currency: modalCustomerCurrency,
                      exchangeRates,
                    })
                  : { hasMarkup: false };

                return (
                <div className="admin-order-full-inspection">
                  
                  {/* Compact From / To Cards */}
                  <div className="admin-address-inspection-grid">
                    <div className="admin-inspect-card">
                      <div className="admin-inspect-card-top-row">
                        <span className="admin-inspect-header">
                          <User size={12} /> From (Reseller)
                        </span>
                        {selectedInquiry.dropship_packing_preference && (
                          <span className="admin-inspect-pack-badge" title={selectedInquiry.dropship_packing_preference}>
                            {getShortPackagingLabel(selectedInquiry.dropship_packing_preference)}
                          </span>
                        )}
                      </div>
                      <strong className="admin-inspect-name">
                        {selectedInquiry.dropship_sender_name || selectedInquiry.business_name || 'Weave365 Partner'}
                      </strong>
                      <p className="admin-inspect-detail">
                        {selectedInquiry.dropship_sender_phone || selectedInquiry.phone || '—'}
                        {modalAccountEmail ? ` · ${modalAccountEmail}` : ''}
                      </p>
                      {(selectedInquiry.dropship_sender_city || selectedInquiry.dropship_sender_pincode) && (
                        <p className="admin-inspect-detail" style={{ fontSize: 'var(--admin-text-xs)', fontWeight: 'var(--admin-font-medium)', color: 'var(--slate-500)' }}>
                          {[selectedInquiry.dropship_sender_city, selectedInquiry.dropship_sender_state, selectedInquiry.dropship_sender_pincode].filter(Boolean).join(', ')}
                        </p>
                      )}
                    </div>

                    <div className="admin-inspect-card highlighted">
                      <div className="admin-inspect-card-top-row">
                        <span className="admin-inspect-header primary">
                          <MapPin size={12} /> Ship To
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {selectedInquiry.dropship_recipient_phone && (
                            <a 
                              href={`https://wa.me/${String(selectedInquiry.dropship_recipient_phone).replace(/\D/g, '')}`} 
                              target="_blank" 
                              rel="noreferrer"
                              className="admin-wa-icon-link-sm"
                              title="Chat on WhatsApp"
                            >
                              <MessageCircle size={12} />
                              <span>WhatsApp</span>
                            </a>
                          )}
                        </div>
                      </div>
                      <strong className="admin-inspect-name">
                        {selectedInquiry.dropship_recipient_name || selectedInquiry.buyer_name || 'Customer'}
                      </strong>
                      <p className="admin-inspect-detail">
                        {selectedInquiry.dropship_recipient_phone || selectedInquiry.phone || '—'}
                      </p>
                      <p className="admin-inspect-detail" style={{ color: 'var(--slate-600)' }}>
                        {[
                          selectedInquiry.dropship_recipient_address || getParsedAddress(selectedInquiry.message),
                          selectedInquiry.dropship_recipient_city,
                          selectedInquiry.dropship_recipient_state,
                          selectedInquiry.dropship_recipient_pincode || selectedInquiry.pincode,
                          modalIsIntl ? modalCountryDisplay : null,
                        ].filter(Boolean).join(', ') || 'Address in order notes'}
                      </p>
                      {modalIsIntl && (selectedInquiry.customer_shipping_method || selectedInquiry.customer_shipping_amount > 0) && (
                        <p className="admin-inspect-detail" style={{ fontSize: 'var(--admin-text-xs)', fontWeight: 'var(--admin-font-medium)', color: 'var(--slate-500)', marginTop: '2px' }}>
                          Store shipping: {selectedInquiry.customer_shipping_method || 'Standard'} ({formatMoney(selectedInquiry.customer_shipping_amount || 0, { currency: modalCustomerCurrency })})
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Clean 4-Column Items Table */}
                  <div className="admin-inspect-items-wrap">
                    <div className="admin-inspect-items-header">
                      <span className="admin-inspect-items-title">
                        Items ({inspectItems.length || 1})
                      </span>
                    </div>
                    <table className="admin-inspect-table">
                      <thead>
                        <tr>
                          <th scope="col">Product</th>
                          <th scope="col" style={{ textAlign: 'center', width: '56px' }}>Qty</th>
                          <th scope="col" style={{ textAlign: 'right', width: '105px' }}>{modalIsApiWholesale ? 'Wholesale' : 'Amount'}</th>
                          {showCustomerMarkupCol && (
                            <th scope="col" style={{ textAlign: 'right', width: '145px' }}>Customer / Markup</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {inspectItems.map((it, idx) => {
                          const resolved = resolveItemDetails(it, modalBillingCurrency);
                          const lineWholesale = resolved.price * resolved.quantity;
                          const lineCustomer = resolved.customerUnitPrice > 0 ? resolved.customerUnitPrice * resolved.quantity : 0;
                          const itemMarkup = (lineCustomer > 0 && lineWholesale > 0 && (modalIsApiWholesale || modalBillingCurrency === 'INR'))
                            ? computeDropshipMarkupSummary({
                                itemsRetailInCurrency: lineCustomer,
                                wholesaleInr: lineWholesale,
                                currency: modalCustomerCurrency,
                                exchangeRates,
                              })
                            : { hasMarkup: false };
                          return (
                            <tr key={idx}>
                              <td className="admin-inspect-td-product">
                                <a 
                                  href={resolved.productUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="admin-inspect-item-cell"
                                  title={`Open ${resolved.title} in new tab`}
                                >
                                  <img 
                                    src={resolved.image} 
                                    alt={resolved.title} 
                                    className="admin-inspect-item-img"
                                    onError={(e) => { e.target.src = fallbackProductImage; }}
                                  />
                                  <div className="admin-inspect-item-text">
                                    <span className="admin-inspect-item-title">{resolved.title}</span>
                                    <div className="admin-inspect-item-sub">
                                      <code className="admin-inspect-sku-inline">{resolved.sku}</code>
                                      {resolved.color && resolved.color !== 'Standard' && (
                                        <span>{resolved.color}</span>
                                      )}
                                    </div>
                                  </div>
                                </a>
                              </td>
                              <td className="admin-inspect-td-qty" data-label="Qty" style={{ textAlign: 'center', color: 'var(--slate-600)' }}>×{resolved.quantity}</td>
                              <td className="admin-inspect-td-wholesale" data-label="Wholesale" style={{ textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                                {resolved.price > 0 ? formatMoney(lineWholesale, { currency: modalBillingCurrency, fractionDigits: modalBillingFractionDigits }) : '—'}
                              </td>
                              {showCustomerMarkupCol && (
                                <td className="admin-inspect-td-customer" data-label="Customer" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                  {lineCustomer > 0 ? (
                                    <div className="admin-inspect-customer-stack">
                                      <span style={{ fontWeight: 600, fontSize: 'var(--admin-text-sm)', color: 'var(--slate-900)' }}>
                                        {formatMoney(lineCustomer, { currency: modalCustomerCurrency })}
                                      </span>
                                      {itemMarkup.hasMarkup && (
                                        <span
                                          style={{
                                            fontSize: 'var(--admin-text-xs)',
                                            fontWeight: 600,
                                            color: itemMarkup.markupInr > 0 ? 'var(--green-700)' : (itemMarkup.markupInr < 0 ? 'var(--red-700)' : 'var(--slate-500)'),
                                          }}
                                          title={itemMarkup.isEstimated ? `Approx. ${formatMoney(itemMarkup.customerInrApprox, { currency: 'INR' })} vs ₹${lineWholesale}` : 'Exact markup'}
                                        >
                                          {itemMarkup.markupInr === 0
                                            ? '0%'
                                            : `${itemMarkup.isEstimated ? '≈' : ''}${itemMarkup.markupInr > 0 ? '+' : ''}${formatMoney(itemMarkup.markupInr, { currency: 'INR' })} (${itemMarkup.markupPct > 0 ? '+' : ''}${itemMarkup.markupPct.toFixed(0)}%)`}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span style={{ color: 'var(--admin-text-dim)' }}>—</span>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Clean Totals & Dropship Cards */}
                  <div className="admin-inspect-summary-panel">
                    <div className="admin-inspect-totals-card">
                      <div className="admin-inspect-total-row">
                        <span>{modalIsApiWholesale ? 'Items Wholesale' : 'Items Subtotal'} ({totalQuantity} unit{totalQuantity > 1 ? 's' : ''})</span>
                        <span>{formatMoney(displayItemsSubtotal, { currency: modalBillingCurrency, fractionDigits: modalBillingFractionDigits })}</span>
                      </div>
                      {couponDiscount > 0 && (
                        <div className="admin-inspect-total-row" style={{ color: 'var(--green-700)' }}>
                          <span>Coupon {couponCode ? `(${couponCode})` : ''}</span>
                          <span>-{formatMoney(couponDiscount, { currency: modalBillingCurrency, fractionDigits: modalBillingFractionDigits })}</span>
                        </div>
                      )}
                      {(modalIsIntl || modalIsAwaitingQuote || shippingFee > 0) && (
                        <div className="admin-inspect-total-row">
                          <span>
                            {modalIsIntl
                              ? `International Shipping (${selectedInquiry.recipient_country_code || modalCountryDisplay}${selectedInquiry.shipping_partner ? ` · ${selectedInquiry.shipping_partner}` : ''}${selectedInquiry.shipping_zone ? ` · ${selectedInquiry.shipping_zone}` : ''}${selectedInquiry.billed_weight_kg > 0 ? ` · ${selectedInquiry.billed_weight_kg} kg` : ''})`
                              : `Shipping${isExpedited ? ' (Expedited)' : ''}`}
                          </span>
                          <span style={modalIsAwaitingQuote ? { color: 'var(--amber-700)', fontWeight: 600 } : undefined}>
                            {modalIsAwaitingQuote
                              ? 'Pending Quote'
                              : (shippingFee > 0 ? `+${formatMoney(shippingFee, { currency: modalBillingCurrency, fractionDigits: modalBillingFractionDigits })}` : 'FREE')}
                          </span>
                        </div>
                      )}
                      <div className="admin-inspect-total-row grand">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700 }}>{totalStatusLabel} ({modalBillingCurrency})</span>
                          {modalIsAwaitingQuote ? (
                            <span className="admin-inspect-payment-pill pending">Quote Pending</span>
                          ) : selectedInquiry.payment_method && (
                            <span className={`admin-inspect-payment-pill ${isPendingPayment ? 'pending' : ''}`}>
                              {paymentMethod}{isPendingPayment ? ' · Unpaid' : ''}
                            </span>
                          )}
                        </div>
                        <strong>{modalIsAwaitingQuote ? 'Pending Quote' : formatMoney(finalTotal, { currency: modalBillingCurrency, fractionDigits: modalBillingFractionDigits })}</strong>
                      </div>
                      {(() => {
                        const modalCod = getOrderCodAmounts(selectedInquiry);
                        if (!modalCod.isPartialCod) return null;

                        const runCodAction = async (action, extraPayload = {}) => {
                          setCodActionLoading(true);
                          setCodActionError('');
                          try {
                            const { data: { session } } = await supabase.auth.getSession();
                            const token = session?.access_token || '';
                            const res = await fetch('/api/admin/orders/cod-action', {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                              },
                              body: JSON.stringify({
                                order_id: selectedInquiry.id,
                                action,
                                ...extraPayload,
                              }),
                            });
                            const resData = await res.json().catch(() => ({}));
                            if (!res.ok || !resData.success) {
                              throw new Error(resData?.error || 'Failed to update Partial COD order.');
                            }
                            if (resData.order) {
                              setSelectedInquiry((prev) => prev ? { ...prev, ...resData.order } : prev);
                            }
                            setShowRtoForm(false);
                            if (loadAdminData) {
                              await loadAdminData({ silent: true });
                            }
                          } catch (err) {
                            setCodActionError(err.message || 'Action failed.');
                          } finally {
                            setCodActionLoading(false);
                          }
                        };

                        return (
                          <div
                            style={{
                              marginTop: '10px',
                              padding: '12px',
                              borderRadius: 'var(--admin-radius-md)',
                              background: modalCod.isBalanceCollected ? 'var(--green-50)' : modalCod.isRto ? 'var(--red-50)' : 'var(--slate-50)',
                              border: `1px solid ${modalCod.isBalanceCollected ? 'var(--green-200)' : modalCod.isRto ? 'var(--red-200)' : 'var(--slate-200)'}`,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 'var(--admin-text-xs)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: modalCod.isBalanceCollected ? 'var(--green-700)' : modalCod.isRto ? 'var(--red-800)' : 'var(--slate-700)' }}>
                              <span>Partial COD Reconciliation</span>
                              <span>
                                {modalCod.isBalanceCollected
                                  ? 'Balance Collected'
                                  : modalCod.isRto
                                    ? `RTO · ${modalCod.isForfeited ? 'Advance Forfeited' : 'Advance Refunded'}`
                                    : modalCod.isAdvancePaid
                                      ? 'Advance Paid · Balance Due'
                                      : 'Awaiting Advance'}
                              </span>
                            </div>
                            <div className="admin-inspect-total-row" style={{ fontSize: 'var(--admin-text-sm)', color: 'var(--green-700)', fontWeight: 600 }}>
                              <span>Advance Paid Online ({String(selectedInquiry.payment_gateway || 'pg').toUpperCase()})</span>
                              <span>{formatMoney(modalCod.advanceInr, { currency: 'INR', fractionDigits: 2 })}</span>
                            </div>
                            {modalCod.isBalanceCollected ? (
                              <div className="admin-inspect-total-row" style={{ fontSize: 'var(--admin-text-sm)', color: 'var(--green-700)', fontWeight: 600 }}>
                                <span>COD Collected{modalCod.remittanceRef ? ` (Ref: ${modalCod.remittanceRef})` : ''}</span>
                                <span>{formatMoney(modalCod.collectedAmount ?? (modalCod.totalInr - modalCod.advanceInr), { currency: 'INR', fractionDigits: 2 })}</span>
                              </div>
                            ) : !modalCod.isRto && (
                              <div className="admin-inspect-total-row" style={{ fontSize: 'var(--admin-text-sm)', color: 'var(--slate-900)', fontWeight: 700 }}>
                                <span>COD Balance Due on Delivery</span>
                                <span>{formatMoney(modalCod.balanceDueInr, { currency: 'INR', fractionDigits: 2 })}</span>
                              </div>
                            )}

                            {codActionError && (
                              <div style={{ fontSize: 'var(--admin-text-xs)', color: 'var(--red-700)', fontWeight: 600 }}>
                                {codActionError}
                              </div>
                            )}

                            {modalCod.isBalancePending && !showRtoForm && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                                <input
                                  type="text"
                                  value={codRemittanceRef}
                                  onChange={(e) => setCodRemittanceRef(e.target.value)}
                                  placeholder="Optional courier remittance UTR / ref"
                                  style={{ padding: '7px 10px', borderRadius: 'var(--admin-radius-sm)', border: '1px solid var(--slate-300)', fontSize: 'var(--admin-text-xs)', background: 'var(--color-bg-surface)' }}
                                />
                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    disabled={codActionLoading}
                                    onClick={() => runCodAction('mark_collected', { remittance_ref: codRemittanceRef })}
                                    style={{ flex: 1, padding: '7px 12px', borderRadius: 'var(--admin-radius-sm)', border: 'none', background: 'var(--green-700)', color: 'var(--color-text-inverse)', fontSize: 'var(--admin-text-xs)', fontWeight: 600, cursor: 'pointer' }}
                                  >
                                    {codActionLoading ? 'Updating...' : `Mark COD Collected (${formatMoney(modalCod.balanceDueInr, { currency: 'INR' })})`}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={codActionLoading}
                                    onClick={() => setShowRtoForm(true)}
                                    style={{ padding: '7px 12px', borderRadius: 'var(--admin-radius-sm)', border: '1px solid var(--red-200)', background: 'var(--color-bg-surface)', color: 'var(--red-700)', fontSize: 'var(--admin-text-xs)', fontWeight: 600, cursor: 'pointer' }}
                                  >
                                    Mark RTO
                                  </button>
                                </div>
                              </div>
                            )}

                            {modalCod.isBalancePending && showRtoForm && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px', padding: '10px', background: 'var(--color-bg-surface)', borderRadius: 'var(--admin-radius-sm)', border: '1px solid var(--red-200)' }}>
                                <div style={{ display: 'flex', gap: '12px', fontSize: 'var(--admin-text-xs)', fontWeight: 600 }}>
                                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                                    <input
                                      type="radio"
                                      name="rto_disposition"
                                      checked={rtoDisposition === 'forfeit'}
                                      onChange={() => setRtoDisposition('forfeit')}
                                    />
                                    Forfeit ₹{modalCod.advanceInr} advance
                                  </label>
                                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                                    <input
                                      type="radio"
                                      name="rto_disposition"
                                      checked={rtoDisposition === 'refund'}
                                      onChange={() => setRtoDisposition('refund')}
                                    />
                                    Refund ₹{modalCod.advanceInr} advance
                                  </label>
                                </div>
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: 'var(--admin-text-xs)', cursor: 'pointer' }}>
                                  <input
                                    type="checkbox"
                                    checked={rtoRestock}
                                    onChange={(e) => setRtoRestock(e.target.checked)}
                                  />
                                  Restock returned items back into inventory
                                </label>
                                <input
                                  type="text"
                                  value={rtoReason}
                                  onChange={(e) => setRtoReason(e.target.value)}
                                  placeholder="Optional reason (e.g. customer refused parcel)"
                                  style={{ padding: '7px 10px', borderRadius: 'var(--admin-radius-sm)', border: '1px solid var(--slate-300)', fontSize: 'var(--admin-text-xs)' }}
                                />
                                <div style={{ display: 'flex', gap: '8px' }}>
                                  <button
                                    type="button"
                                    disabled={codActionLoading}
                                    onClick={() => runCodAction('mark_rto', { disposition: rtoDisposition, restock: rtoRestock, reason: rtoReason })}
                                    style={{ flex: 1, padding: '7px 12px', borderRadius: 'var(--admin-radius-sm)', border: 'none', background: 'var(--red-700)', color: 'var(--color-text-inverse)', fontSize: 'var(--admin-text-xs)', fontWeight: 600, cursor: 'pointer' }}
                                  >
                                    {codActionLoading ? 'Saving...' : 'Confirm RTO'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={codActionLoading}
                                    onClick={() => setShowRtoForm(false)}
                                    style={{ padding: '7px 12px', borderRadius: 'var(--admin-radius-sm)', border: '1px solid var(--slate-300)', background: 'var(--color-bg-surface)', color: 'var(--slate-700)', fontSize: 'var(--admin-text-xs)', fontWeight: 600, cursor: 'pointer' }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                      {isModalPayPal && (
                        <>
                          {modalSettlementCurrency && modalSettlementAmount > 0 && (
                            <div className="admin-inspect-total-row" style={{ fontSize: 'var(--admin-text-sm)', fontWeight: 'var(--admin-font-medium)', color: 'var(--slate-700)', marginTop: '6px' }}>
                              <span>PayPal Settlement ({modalSettlementCurrency})</span>
                              <strong>{formatMoney(modalSettlementAmount, { currency: modalSettlementCurrency, fractionDigits: PAYPAL_ZERO_DECIMAL_CURRENCIES.has(modalSettlementCurrency) ? 0 : 2 })}</strong>
                            </div>
                          )}
                          {selectedInquiry.paypal_order_id && (
                            <div className="admin-inspect-total-row" style={{ fontSize: 'var(--admin-text-xs)', fontWeight: 'var(--admin-font-medium)', color: 'var(--slate-600)' }}>
                              <span>PayPal Order ID</span>
                              <code>{selectedInquiry.paypal_order_id}</code>
                            </div>
                          )}
                          {selectedInquiry.paypal_capture_id && (
                            <div className="admin-inspect-total-row" style={{ fontSize: 'var(--admin-text-xs)', fontWeight: 'var(--admin-font-medium)', color: 'var(--slate-600)' }}>
                              <span>PayPal Capture ID</span>
                              <code>{selectedInquiry.paypal_capture_id}</code>
                            </div>
                          )}
                          {modalRefundedAmount > 0 && (
                            <div className="admin-inspect-total-row" style={{ fontSize: 'var(--admin-text-sm)', color: 'var(--red-800)', fontWeight: 600 }}>
                              <span>Refunded via PayPal</span>
                              <span>{formatMoney(modalRefundedAmount, { currency: modalRefundCurrency, fractionDigits: PAYPAL_ZERO_DECIMAL_CURRENCIES.has(modalRefundCurrency) ? 0 : 2 })}</span>
                            </div>
                          )}
                          <div style={{ fontSize: 'var(--admin-text-xs)', fontWeight: 'var(--admin-font-medium)', color: 'var(--slate-500)', marginTop: '6px', textAlign: 'right' }}>
                            PayPal refunds are issued manually in the PayPal Dashboard.
                          </div>
                        </>
                      )}
                    </div>

                    {showCustomerMarkupCol && modalCustomPricing.hasCustom && (
                      <div className="admin-dropship-cards-grid">
                        <div className="admin-dropship-stat-card">
                          <span className="admin-dropship-stat-label">Parcel Slip Value ({modalCustomerCurrency})</span>
                          <strong className="admin-dropship-stat-value">
                            {formatMoney(modalCustomPricing.netPrice, { currency: modalCustomerCurrency })}
                          </strong>
                          <span className="admin-dropship-stat-sub">
                            {modalCustomPricing.itemsRetailTotal > 0 && modalCustomPricing.customerShipping > 0
                              ? `Items ${formatMoney(modalCustomPricing.itemsRetailTotal, { currency: modalCustomerCurrency })} + Ship ${formatMoney(modalCustomPricing.customerShipping, { currency: modalCustomerCurrency })}`
                              : modalCustomPricing.discount > 0
                                ? `After ${formatMoney(modalCustomPricing.discount, { currency: modalCustomerCurrency })} discount`
                                : 'Printed on customer slip'}
                          </span>
                        </div>

                        {modalMarkup.hasMarkup && (
                          <div className={`admin-dropship-stat-card ${modalMarkup.markupInr >= 0 ? 'is-profit' : 'is-loss'}`}>
                            <span className="admin-dropship-stat-label">Reseller Markup Added</span>
                            <strong className="admin-dropship-stat-value">
                              {modalMarkup.isEstimated ? '≈ ' : ''}
                              {modalMarkup.markupInr >= 0 ? '+' : ''}
                              {formatMoney(modalMarkup.markupInr, { currency: 'INR' })} ({modalMarkup.markupPct >= 0 ? '+' : ''}{modalMarkup.markupPct.toFixed(1)}%)
                            </strong>
                            <span className="admin-dropship-stat-sub">
                              {modalMarkup.isEstimated && modalMarkup.rate > 0
                                ? `Customer ${formatMoney(customerItemsBasis, { currency: modalCustomerCurrency })} ≈ ${formatMoney(modalMarkup.customerInrApprox, { currency: 'INR' })} @ 1 ${modalCustomerCurrency} ≈ ₹${(1 / modalMarkup.rate).toFixed(2)}`
                                : `Customer ${formatMoney(customerItemsBasis, { currency: 'INR' })} vs Wholesale ${formatMoney(displayItemsSubtotal, { currency: 'INR' })}`}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Inspection Footer Actions */}
                  <div className="admin-modal-footer">
                    <div className="admin-modal-footer-left">
                      <a
                        href={`/order-tracking/${selectedInquiry.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="admin-btn-ghost"
                        title="Open Buyer Live Tracking Page"
                      >
                        <ExternalLink size={14} /> <span>Live Tracking</span>
                      </a>
                    </div>
                    <div className="admin-modal-footer-right">
                      <button
                        type="button"
                        className="admin-btn-secondary"
                        onClick={() => handlePrintBlindLabel(selectedInquiry)}
                        title="Print Blind Dispatch Slip"
                      >
                        <Printer size={14} /> <span>Print Label</span>
                      </button>
                      {getBuyerWhatsAppUrl(selectedInquiry) && (
                        <a
                          href={getBuyerWhatsAppUrl(selectedInquiry)}
                          target="_blank"
                          rel="noreferrer"
                          className="admin-btn-action-wa"
                          title="Send Customer WhatsApp Dispatch Alert"
                        >
                          <MessageCircle size={14} /> <span>WhatsApp</span>
                        </a>
                      )}
                      <button
                        type="button"
                        className="admin-btn-action-primary"
                        onClick={() => setActiveModalTab('tracking')}
                        title="Update status, enter tracking carrier & dispatch"
                      >
                        <Truck size={14} /> <span>Fulfill / Dispatch</span>
                      </button>
                    </div>
                  </div>
                </div>
                );
              })()}

            </div>

          </>
        )}
      </dialog>

    </div>
  );
}
