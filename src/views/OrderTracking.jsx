/**
 * OrderTracking Component
 * Purpose: Allows buyers to track their order status, see shipping carrier details,
 * custom tracking messages from the admin, and ordered items.
 */
import { useEffect, useState, useMemo, useRef } from 'react';
import { 
  Truck, 
  Compass, 
  Gift, 
  CreditCard, 
  AlertCircle, 
  ArrowLeft, 
  Search, 
  CheckCircle2, 
  MessageSquareText,
  ExternalLink,
  ShieldCheck,
  Copy,
  Check,
  PackageCheck,
  MapPin,
  Clock,
  Tag
} from '../components/icons.jsx';
import { isSupabaseConfigured, supabase } from '../supabaseClient.js';
import { formatMoney, fallbackProductImage } from '../storefrontShared.jsx';
import { PAYPAL_ZERO_DECIMAL_CURRENCIES } from '../constants/paypal.js';
import { getOptimizedImageUrl, getOriginalImageUrl } from '../utils/imageOptimizer.js';
import { getOrderCodAmounts } from '../utils/codUtils.js';
import { storeConfig } from '../config.js';
import { trackWhatsAppClick } from '../utils/analytics.js';
import Breadcrumb from '../components/Breadcrumb.jsx';
import '../styles/orderTracking.css';

export function OrderTracking({ inquiryId, products = [], navigate, user }) {
  const [searchId, setSearchId] = useState('');
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [catalogProducts, setCatalogProducts] = useState(products || []);
  const [copied, setCopied] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [paymentSuccessMsg, setPaymentSuccessMsg] = useState('');
  const [paymentErrorMsg, setPaymentErrorMsg] = useState('');
  const autoTriggeredRef = useRef(false);

  const handleCopyId = () => {
    const idToCopy = order?.order_number || order?.id;
    if (!idToCopy) return;
    navigator.clipboard.writeText(idToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const orderCurrency = useMemo(() => {
    if (order?.display_currency) return String(order.display_currency).trim().toUpperCase();
    if (order?.currency) return String(order.currency).trim().toUpperCase();
    if (order?.message) {
      const match = order.message.match(/Currency:\s*([A-Z]{3})/i);
      if (match) return match[1].toUpperCase();
    }
    if (Array.isArray(order?.items) && order.items[0]?.currency) {
      return String(order.items[0].currency).toUpperCase();
    }
    return 'INR';
  }, [order]);

  const customerStoreCurrency = useMemo(() => {
    if (order?.order_currency) return String(order.order_currency).trim().toUpperCase();
    return orderCurrency || 'INR';
  }, [order?.order_currency, orderCurrency]);

  const isInternationalOrder = useMemo(() => {
    if (!order) return false;
    const code = String(order.recipient_country_code || order.dropship_recipient_country_code || order.recipient?.country_code || order.country_code || '').trim().toUpperCase();
    const country = String(order.recipient_country || order.dropship_recipient_country || order.recipient?.country || order.country_name || '').trim();
    return Boolean(
      order.is_international ||
      (code && code !== 'IN') ||
      (country && !/^(in|ind|india)$/i.test(country))
    );
  }, [order]);

  const destinationCountry = useMemo(() => {
    if (!order) return '';
    const raw = String(order.recipient_country || order.dropship_recipient_country || order.recipient?.country || order.country_name || '').trim();
    if (raw) return raw;
    return isInternationalOrder ? 'International Destination' : 'India';
  }, [order, isInternationalOrder]);

  const destinationCountryCode = useMemo(() => {
    if (!order) return '';
    const raw = String(order.recipient_country_code || order.dropship_recipient_country_code || order.recipient?.country_code || order.country_code || '').trim().toUpperCase();
    if (raw) return raw;
    return isInternationalOrder ? '' : 'IN';
  }, [order, isInternationalOrder]);

  const isApiWholesaleBilling = useMemo(() => {
    if (!order) return false;
    const method = String(order.payment_method || order.payment_gateway || '').toLowerCase();
    const isStorefrontIntlGateway = order._sourceTable === 'orders' && (method === 'paypal' || method === 'bank_transfer');
    if (isStorefrontIntlGateway) return false;
    return Boolean(
      order._sourceTable === 'api_orders' ||
      order.reseller_order_id ||
      order.inquiry_type === 'reseller_api_order' ||
      Number(order.wholesale_subtotal_inr || 0) > 0 ||
      Number(order.total_wholesale_inr || 0) > 0 ||
      (Number(order.shipping_fee_inr || 0) > 0 && order._sourceTable !== 'orders')
    );
  }, [order]);

  const billingCurrency = useMemo(() => {
    return isApiWholesaleBilling ? 'INR' : orderCurrency;
  }, [isApiWholesaleBilling, orderCurrency]);

  const billingFractionDigits = (billingCurrency === 'INR' || PAYPAL_ZERO_DECIMAL_CURRENCIES.has(billingCurrency)) ? 0 : 2;

  const paymentMethodKey = useMemo(() => {
    return String(order?.payment_gateway || order?.payment_method || '').trim().toLowerCase();
  }, [order?.payment_gateway, order?.payment_method]);

  const settlementInfo = useMemo(() => {
    const curr = String(order?.settlement_currency || order?.captured_currency || '').trim().toUpperCase();
    const amt = Number(order?.settlement_amount || order?.captured_amount || 0);
    if (!curr || !(amt > 0)) return null;
    return { currency: curr, amount: amt };
  }, [order?.settlement_currency, order?.captured_currency, order?.settlement_amount, order?.captured_amount]);

  // Resolve item details (image, title, unitPrice, totalPrice) consistently for display & total calculations
  const resolvedItems = useMemo(() => {
    const rawItems = Array.isArray(order?.order_items) && order.order_items.length > 0
      ? order.order_items
      : (Array.isArray(order?.items) ? order.items : []);

    if (rawItems.length === 0) return [];

    return rawItems.map((item, index) => {
      const itemCode = String(item.variant_code || item.sku || item.product_id || item.id || '').trim().toLowerCase();
      const baseCode = itemCode.includes('-') ? itemCode.split('-')[0].trim().toLowerCase() : itemCode;
      const itemColor = String(item.color || '').trim().toLowerCase();

      // Find product in catalog (exact match first, then baseCode fallback)
      let matchedProduct = (catalogProducts || []).find(p => {
        const pId = String(p.id || '').toLowerCase();
        const pGroup = String(p.groupKey || '').toLowerCase();
        if (pId && pId === itemCode) return true;
        if (pGroup && pGroup === itemCode) return true;
        if (p.variants && p.variants.some(v => String(v.code || '').toLowerCase() === itemCode)) return true;
        return false;
      });

      if (!matchedProduct && baseCode) {
        matchedProduct = (catalogProducts || []).find(p => {
          const pId = String(p.id || '').toLowerCase();
          const pGroup = String(p.groupKey || '').toLowerCase();
          return (pId && pId === baseCode) || (pGroup && pGroup === baseCode);
        });
      }

      let matchedVariant = null;
      if (matchedProduct?.variants) {
        matchedVariant = matchedProduct.variants.find(v => 
          String(v.code || '').toLowerCase() === itemCode || 
          (itemColor && String(v.color || v.colorName || '').toLowerCase() === itemColor)
        );
      }

      // Resolve image
      let imageSrc = item.image || item.image_url || item.thumbnail_url || '';
      if (!imageSrc && matchedProduct) {
        if (item.color && matchedProduct.colorOptions) {
          const matchedColorOpt = matchedProduct.colorOptions.find(c => String(c.name || '').toLowerCase() === itemColor);
          if (matchedColorOpt?.image) imageSrc = matchedColorOpt.image;
        }
        if (!imageSrc && item.color && matchedProduct.colorImages && matchedProduct.colorImages[item.color]) {
          imageSrc = matchedProduct.colorImages[item.color];
        }
        if (!imageSrc) {
          imageSrc = matchedVariant?.image || matchedVariant?.images?.[0] || matchedProduct.images?.[0] || '';
        }
      }
      if (!imageSrc) imageSrc = fallbackProductImage;

      // Resolve title
      const title = item.product_title || item.title || matchedProduct?.title || matchedProduct?.name || 'Handloom Banarasi Saree';

      // Resolve price (handling wholesale_price, unit_price, price, total_price, or catalog prices)
      const qty = Math.max(1, parseInt(item.quantity || 1, 10));
      const setSize = matchedProduct?.totalColors || matchedProduct?.variants?.length || 1;
      const isUnder999 = String(matchedProduct?.category || '').toLowerCase() === 'under 999';
      const isSinglePiece = isUnder999 || setSize <= 1 || qty < setSize;

      const b2rPrice = Number(matchedVariant?.prices?.b2r || matchedVariant?.prices?.single || matchedProduct?.resellerPrice || 0);
      const mrpPrice = Number(matchedVariant?.prices?.mrp || matchedVariant?.prices?.offer || matchedProduct?.price || 0);
      const recordedPrice = Number(item.unit_price ?? item.price ?? 0);

      // Price on Label (Customer billed price / courier slip declared value)
      const labelUnitPrice = Number(
        item.selling_price ||
        item.custom_billed_price ||
        item.dropship_billed_price ||
        item.customer_price ||
        (order?.is_dropship && order?.dropship_billed_price ? order.dropship_billed_price : 0)
      );

      // Actual Product Price owed by dropshipper / reseller to Weave 365 (B2C / B2R price from catalog)
      // Never substitute INR catalog prices when order is in a foreign currency
      const itemCurrency = String(item.currency || orderCurrency || 'INR').trim().toUpperCase();
      const isForeignCurrencyOrder = !isApiWholesaleBilling && (orderCurrency !== 'INR' || itemCurrency !== 'INR');

      let unitPrice = 0;
      if (item.wholesale_price && Number(item.wholesale_price) > 0) {
        unitPrice = Number(item.wholesale_price);
      } else if (isForeignCurrencyOrder) {
        unitPrice = recordedPrice > 0 ? recordedPrice : 0;
      } else if (order?.is_dropship || labelUnitPrice > 0) {
        if (recordedPrice > 0 && labelUnitPrice > 0 && recordedPrice < labelUnitPrice) {
          unitPrice = recordedPrice;
        } else {
          unitPrice = (b2rPrice > 0) ? b2rPrice : (mrpPrice || recordedPrice || 0);
        }
      } else if (isSinglePiece && b2rPrice > 0 && (recordedPrice <= mrpPrice || recordedPrice === 0)) {
        unitPrice = b2rPrice;
      } else if (recordedPrice > 0) {
        unitPrice = recordedPrice;
      } else {
        unitPrice = (isSinglePiece && b2rPrice > 0) ? b2rPrice : (mrpPrice || b2rPrice || 0);
      }

      const totalPrice = unitPrice > 0 ? unitPrice * qty : (Number(item.total_price) || null);

      return {
        ...item,
        index,
        title,
        imageSrc,
        unitPrice,
        labelUnitPrice: labelUnitPrice > 0 ? labelUnitPrice : unitPrice,
        qty,
        totalPrice,
      };
    });
  }, [order?.items, order?.order_items, catalogProducts, isApiWholesaleBilling, orderCurrency, order?.is_dropship, order?.dropship_billed_price]);

  // Robust Total Order Value calculation (INR for API/international orders)
  const totalOrderValue = useMemo(() => {
    const wholesaleSum = resolvedItems.reduce((acc, it) => acc + (it.totalPrice || (it.unitPrice * it.qty) || 0), 0);
    const labelSum = resolvedItems.reduce((acc, it) => acc + (((it.labelUnitPrice || it.unitPrice) * it.qty) || 0), 0);

    if (order?.total_wholesale_inr !== undefined && order?.total_wholesale_inr !== null && Number(order.total_wholesale_inr) > 0) {
      return Number(order.total_wholesale_inr);
    }

    // 1. Explicit positive order.total_amount
    if (order?.total_amount !== undefined && order?.total_amount !== null && Number(order.total_amount) > 0) {
      const explicitAmt = Number(order.total_amount);
      if (wholesaleSum > 0 && labelSum > wholesaleSum && Math.round(explicitAmt) === Math.round(labelSum)) {
        return wholesaleSum;
      }
      return explicitAmt;
    }

    // 2. Parse from message or shipping_notes if available
    const combinedNotes = `${order?.shipping_notes || ''} ${order?.message || ''}`;
    if (combinedNotes) {
      const totalPayableMatch = combinedNotes.match(/Total Payable \(INR\):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
      if (totalPayableMatch) {
        const parsed = Number(totalPayableMatch[1].replace(/,/g, ''));
        if (parsed > 0) return parsed;
      }
      const dueMatch = combinedNotes.match(/Wholesale (?:Subtotal|Due):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
      if (dueMatch) {
        const parsed = Number(dueMatch[1].replace(/,/g, ''));
        if (parsed > 0) return parsed;
      }
      const match = combinedNotes.match(/Total:\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
      if (match) {
        const parsed = Number(match[1].replace(/,/g, ''));
        if (parsed > 0 && (!labelSum || parsed <= wholesaleSum || Math.round(parsed) !== Math.round(labelSum))) {
          return parsed;
        }
      }
    }

    // 3. Sum of resolved item totals
    return wholesaleSum || 0;
  }, [order?.total_wholesale_inr, order?.total_amount, order?.message, order?.shipping_notes, resolvedItems]);

  // Complete Amount Breakup calculation (Subtotal, Coupon Discount, Shipping, Total)
  const amountBreakdown = useMemo(() => {
    const totalQuantity = resolvedItems.reduce((acc, it) => acc + (Number(it.qty) || 1), 0);
    let itemsSubtotal = resolvedItems.reduce((acc, it) => acc + (it.totalPrice || (it.unitPrice * it.qty) || 0), 0);
    const combinedNotes = `${order?.shipping_notes || ''} ${order?.message || ''}`;

    const explicitWholesaleSubtotal = Number(order?.wholesale_subtotal_inr || 0);
    if (explicitWholesaleSubtotal > 0) {
      itemsSubtotal = explicitWholesaleSubtotal;
    } else if (combinedNotes) {
      const subMatch = combinedNotes.match(/Wholesale (?:Subtotal|Due):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
      if (subMatch) {
        const parsedSub = Number(subMatch[1].replace(/,/g, ''));
        if (parsedSub > 0) itemsSubtotal = parsedSub;
      }
    }

    const totalLabelPrice = resolvedItems.reduce((acc, it) => acc + (((it.labelUnitPrice || it.unitPrice) * it.qty) || 0), 0);
    const hasLabelPrice = customerStoreCurrency === 'INR' && totalLabelPrice > 0 && totalLabelPrice > itemsSubtotal;
    const resellerMargin = hasLabelPrice ? Math.max(0, totalLabelPrice - itemsSubtotal) : 0;

    let couponDiscount = Number(order?.coupon_discount || 0);
    let couponCode = order?.coupon_code || '';
    if (!couponDiscount && order?.message) {
      const match = order.message.match(/Coupon:\s*([A-Z0-9_-]+)\s*\(-?(?:[₹$€£¥]|[A-Z]{2,4}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)\)/i);
      if (match) {
        couponCode = couponCode || match[1];
        couponDiscount = Number(match[2].replace(/,/g, '')) || 0;
      }
    }

    const isAwaitingQuote = String(order?.status || '').toLowerCase().trim() === 'awaiting_shipping_quote';
    let billedWeightKg = Number(order?.billed_weight_kg || 0);
    if (!billedWeightKg && combinedNotes) {
      const wtMatch = combinedNotes.match(/International Shipping\s*\([^)]*,\s*([0-9.]+)\s*kg\)/i);
      if (wtMatch) billedWeightKg = Number(wtMatch[1]) || 0;
    }

    let explicitIntlShippingFee = Number(order?.shipping_fee_inr || 0);
    if (!explicitIntlShippingFee && combinedNotes) {
      const intlShipMatch = combinedNotes.match(/International Shipping[^:]*:\s*(?:[₹$€£¥]|[A-Z]{2,4}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)/i);
      if (intlShipMatch) {
        explicitIntlShippingFee = Number(intlShipMatch[1].replace(/,/g, '')) || 0;
      }
    }

    let finalTotal = totalOrderValue;
    const netItems = Math.max(0, itemsSubtotal - couponDiscount);
    const diff = finalTotal - netItems;

    // Check if the order explicitly requested expedited delivery (domestic)
    let isExpedited = false;
    let explicitShippingFee = Number(order?.shipping_amount || 0) > 0 ? Number(order.shipping_amount) : null;

    if (order?.shipping_speed) {
      isExpedited = String(order.shipping_speed).toLowerCase() === 'expedited';
    }

    if (order?.message) {
      if (/Shipping:\s*Expedited/i.test(order.message)) {
        isExpedited = true;
      }
      if (explicitShippingFee === null) {
        const feeMatch = order.message.match(/Shipping Fee:\s*(?:[₹$€£¥]|[A-Z]{2,4}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)/i) ||
                         order.message.match(/(?:Expedited|Standard)\s*\([^)]*\)\s*\(\+?(?:[₹$€£¥]|[A-Z]{2,4}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)\)/i) ||
                         order.message.match(/Shipping:\s*Standard\s*\(\+?(?:[₹$€£¥]|[A-Z]{2,4}\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)\)/i);
        if (feeMatch) {
          explicitShippingFee = Number(feeMatch[1].replace(/,/g, ''));
        }
      }
    }

    // Heuristic for domestic orders where shipping_speed was not saved to DB:
    if (!isInternationalOrder && !isExpedited && diff > 0 && Math.round(diff) % 150 === 0) {
      isExpedited = true;
      explicitShippingFee = Math.round(diff);
    }

    let shippingFee = 0;
    if (isInternationalOrder && isApiWholesaleBilling) {
      shippingFee = isAwaitingQuote ? 0 : Math.max(0, explicitIntlShippingFee);
      if (isAwaitingQuote) {
        finalTotal = netItems;
      } else if (Number(order?.total_wholesale_inr || 0) > 0) {
        finalTotal = Number(order.total_wholesale_inr);
      } else {
        finalTotal = Math.max(0, netItems + shippingFee);
      }
    } else if (isInternationalOrder) {
      shippingFee = isAwaitingQuote ? 0 : (explicitShippingFee !== null && !isNaN(explicitShippingFee) ? explicitShippingFee : Math.max(0, finalTotal - netItems));
      if (finalTotal > 0 && Math.abs((itemsSubtotal - couponDiscount + shippingFee) - finalTotal) > 0.01) {
        itemsSubtotal = Math.max(0, finalTotal - shippingFee + couponDiscount);
      } else if (!(finalTotal > 0)) {
        finalTotal = Math.max(0, netItems + shippingFee);
      }
    } else if (isExpedited) {
      if (explicitShippingFee !== null && !isNaN(explicitShippingFee)) {
        shippingFee = explicitShippingFee;
      } else {
        shippingFee = Math.max(0, finalTotal - netItems);
      }
      if (Math.abs((itemsSubtotal - couponDiscount + shippingFee) - finalTotal) > 0.01) {
        itemsSubtotal = Math.max(0, finalTotal - shippingFee + couponDiscount);
      }
    } else {
      shippingFee = 0;
      if (finalTotal > 0 && Math.abs((itemsSubtotal - couponDiscount) - finalTotal) > 0.01) {
        itemsSubtotal = Math.max(0, finalTotal + couponDiscount);
      }
    }

    const customerOrderTotal = Number(order?.customer_order_amount || order?.dropship_billed_price || 0);
    const customerShippingAmount = Number(order?.customer_shipping_amount || 0);
    const customerShippingMethod = order?.customer_shipping_method || '';

    return {
      totalQuantity,
      itemsSubtotal,
      totalLabelPrice,
      hasLabelPrice,
      resellerMargin,
      couponDiscount,
      couponCode,
      shippingFee,
      billedWeightKg,
      isExpedited,
      finalTotal,
      customerOrderTotal,
      customerShippingAmount,
      customerShippingMethod,
    };
  }, [resolvedItems, order, totalOrderValue, customerStoreCurrency, isInternationalOrder, isApiWholesaleBilling]);

  // Sync passed-in products if available, otherwise fetch only missing product IDs for the active order
  useEffect(() => {
    if (products && products.length > 0) {
      setCatalogProducts(products);
    }
  }, [products]);

  useEffect(() => {
    if (!order) return;
    const rawItems = Array.isArray(order.order_items) && order.order_items.length > 0
      ? order.order_items
      : (Array.isArray(order.items) ? order.items : []);

    const missingIds = Array.from(
      new Set(
        rawItems
          .filter((item) => !item.thumbnail_url && !item.image && !item.image_url)
          .map((item) => {
            const rawCode = String(
              item.product_id || item.product_group_key || item.groupKey || item.variant_code || item.sku || item.id || ''
            ).trim();
            if (!rawCode) return '';
            return rawCode.includes('-') ? rawCode.split('-')[0].trim() : rawCode;
          })
          .filter(Boolean)
      )
    );

    if (missingIds.length === 0) return;

    let active = true;
    async function loadOrderProductsByIds() {
      try {
        const res = await fetch(`/api/catalog?ids=${encodeURIComponent(missingIds.join(','))}`);
        if (!res.ok) return;
        const data = await res.json();
        const fetched = Array.isArray(data) ? data : (Array.isArray(data?.products) ? data.products : []);
        if (active && fetched.length > 0) {
          setCatalogProducts((prev) => {
            const existingIds = new Set((prev || []).map((p) => String(p.id || p.groupKey || '')));
            const merged = [...(prev || [])];
            fetched.forEach((p) => {
              const key = String(p.id || p.groupKey || '');
              if (key && !existingIds.has(key)) {
                existingIds.add(key);
                merged.push(p);
              }
            });
            return merged;
          });
        }
      } catch (err) {
        console.warn('Failed to load order item catalog metadata:', err);
      }
    }

    void loadOrderProductsByIds();
    return () => { active = false; };
  }, [order]);

  // Fetch order tracking data by ID
  useEffect(() => {
    if (!inquiryId) {
      setOrder(null);
      setError('');
      return;
    }

    let active = true;
    async function fetchTracking() {
      setLoading(true);
      setError('');
      try {
        if (!isSupabaseConfigured) {
          setError('Supabase is not configured. Real-time tracking is unavailable.');
          setLoading(false);
          return;
        }

        const cleanId = inquiryId.trim().replace(/^#/, '');
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const isUuid = uuidRegex.test(cleanId);

        const safeQuery = async (queryPromise) => {
          try {
            const res = await queryPromise;
            return res || { data: null };
          } catch (err) {
            console.warn('Tracking query fallback warning:', err);
            return { data: null };
          }
        };

        const normalizeOrdersRow = (ordData, rpcRow = null) => {
          const merged = rpcRow ? { ...ordData, ...rpcRow } : { ...ordData };
          const deliveryAddr = Array.isArray(ordData?.order_delivery_addresses)
            ? ordData.order_delivery_addresses[0]
            : (ordData?.order_delivery_addresses || rpcRow?.recipient || null);
          const dropshipSender = Array.isArray(ordData?.order_dropship_senders)
            ? ordData.order_dropship_senders[0]
            : (ordData?.order_dropship_senders || rpcRow?.sender || null);
          const fulfillments = Array.isArray(ordData?.order_fulfillments) ? ordData.order_fulfillments : [];
          const latestFulfillment = fulfillments.toSorted((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0];
          const rawOrdItems = (Array.isArray(ordData?.order_items) && ordData.order_items.length > 0)
            ? ordData.order_items
            : (Array.isArray(merged.items) ? merged.items : []);
          const itemsList = rawOrdItems.map(it => ({
            ...it,
            price: it.unit_price ?? it.price,
            product_title: it.product_title || it.title,
            image: it.thumbnail_url || it.image,
          }));

          const ordCountryCode = String(
            ordData?.country_code || deliveryAddr?.country_code || ordData?.recipient_country_code || rpcRow?.country_code || ''
          ).trim().toUpperCase();
          const ordCountryName = String(
            ordData?.country_name || deliveryAddr?.country || ordData?.recipient_country || rpcRow?.country_name || ''
          ).trim();
          const ordIsIntl = Boolean(
            ordData?.is_international ||
            (ordCountryCode && ordCountryCode !== 'IN') ||
            (ordCountryName && !/^(in|ind|india)$/i.test(ordCountryName))
          );
          const ordResolvedCountry = ordCountryName || (ordIsIntl ? 'International Destination' : 'India');
          const ordResolvedCode = ordCountryCode || (ordIsIntl ? '' : 'IN');

          return {
            ...merged,
            _sourceTable: 'orders',
            status: ordData?.status || rpcRow?.status,
            paypal_order_id: ordData?.paypal_order_id || rpcRow?.paypal_order_id,
            payment_method: ordData?.payment_method || rpcRow?.payment_method,
            payment_gateway: ordData?.payment_gateway || rpcRow?.payment_gateway,
            payment_status: ordData?.payment_status || rpcRow?.payment_status,
            cod_advance_amount: Number(ordData?.cod_advance_amount ?? rpcRow?.cod_advance_amount ?? 0),
            cod_balance_due: ordData?.cod_balance_due != null ? Number(ordData.cod_balance_due) : (rpcRow?.cod_balance_due != null ? Number(rpcRow.cod_balance_due) : 0),
            cod_collected_at: ordData?.cod_collected_at || rpcRow?.cod_collected_at || null,
            cod_collected_amount: ordData?.cod_collected_amount != null ? Number(ordData.cod_collected_amount) : null,
            cod_remittance_ref: ordData?.cod_remittance_ref || rpcRow?.cod_remittance_ref || null,
            cod_forfeited: Boolean(ordData?.cod_forfeited ?? rpcRow?.cod_forfeited),
            cod_rto_at: ordData?.cod_rto_at || rpcRow?.cod_rto_at || null,
            cod_rto_reason: ordData?.cod_rto_reason || rpcRow?.cod_rto_reason || null,
            refunded_amount: ordData?.refunded_amount ?? rpcRow?.refunded_amount,
            shipping_speed: ordData?.shipping_speed || rpcRow?.shipping_speed,
            shipping_amount: ordData?.shipping_amount ?? rpcRow?.shipping_amount,
            shipping_partner: ordData?.shipping_partner || rpcRow?.shipping_partner || null,
            shipping_zone: ordData?.shipping_zone || rpcRow?.shipping_zone || null,
            shipping_notes: ordData?.shipping_notes || rpcRow?.shipping_notes || null,
            country_code: ordResolvedCode,
            country_name: ordResolvedCountry,
            is_international: ordIsIntl,
            recipient_country: ordResolvedCountry,
            recipient_country_code: ordResolvedCode,
            shipping_fee_inr: Number(ordData?.shipping_fee_inr ?? rpcRow?.shipping_fee_inr ?? 0),
            wholesale_subtotal_inr: Number(ordData?.wholesale_subtotal_inr || 0),
            total_wholesale_inr: Number(ordData?.total_wholesale_inr || 0),
            billed_weight_kg: Number(ordData?.billed_weight_kg ?? rpcRow?.billed_weight_kg ?? 0),
            order_currency: String(ordData?.order_currency || ordData?.display_currency || ordData?.currency || rpcRow?.display_currency || rpcRow?.currency || 'INR').trim().toUpperCase() || 'INR',
            customer_shipping_amount: Number(ordData?.customer_shipping_amount || 0),
            customer_shipping_method: ordData?.customer_shipping_method || null,
            order_delivery_addresses: deliveryAddr,
            order_dropship_senders: dropshipSender,
            order_items: itemsList,
            items: itemsList,
            buyer_name: deliveryAddr?.recipient_name || ordData?.buyer_name || rpcRow?.buyer_name,
            phone: deliveryAddr?.phone || ordData?.phone || rpcRow?.phone,
            email: deliveryAddr?.email || ordData?.email || rpcRow?.email,
            pincode: deliveryAddr?.pincode || ordData?.pincode,
            is_dropship: Boolean(ordData?.is_dropship ?? rpcRow?.is_dropship),
            dropship_sender_name: dropshipSender?.sender_name || ordData?.dropship_sender_name || rpcRow?.dropship_sender_name,
            dropship_sender_phone: dropshipSender?.sender_phone || ordData?.dropship_sender_phone || rpcRow?.dropship_sender_phone,
            dropship_recipient_name: deliveryAddr?.recipient_name || ordData?.dropship_recipient_name || ordData?.buyer_name || rpcRow?.dropship_recipient_name,
            dropship_recipient_phone: deliveryAddr?.phone || ordData?.dropship_recipient_phone || ordData?.phone || rpcRow?.dropship_recipient_phone,
            dropship_recipient_address: deliveryAddr?.address_line1 || ordData?.dropship_recipient_address || rpcRow?.dropship_recipient_address,
            dropship_recipient_city: deliveryAddr?.city || ordData?.dropship_recipient_city || rpcRow?.dropship_recipient_city,
            dropship_recipient_state: deliveryAddr?.state || ordData?.dropship_recipient_state || rpcRow?.dropship_recipient_state,
            dropship_recipient_pincode: deliveryAddr?.pincode || ordData?.dropship_recipient_pincode || ordData?.pincode || rpcRow?.dropship_recipient_pincode,
            dropship_recipient_country: ordResolvedCountry,
            dropship_recipient_country_code: ordResolvedCode,
            dropship_packing_preference: dropshipSender?.packing_preference || ordData?.dropship_packing_preference || rpcRow?.dropship_packing_preference,
            tracking_carrier: latestFulfillment?.tracking_carrier || ordData?.tracking_carrier || rpcRow?.tracking_carrier,
            tracking_number: latestFulfillment?.tracking_number || ordData?.tracking_number || rpcRow?.tracking_number,
            tracking_message: latestFulfillment?.tracking_message || ordData?.tracking_message || rpcRow?.tracking_message,
            dispatched_at: latestFulfillment?.dispatched_at || rpcRow?.dispatched_at || null,
            delivered_at: latestFulfillment?.delivered_at || rpcRow?.delivered_at || null,
            total_amount: (rpcRow?.total_amount !== undefined && rpcRow?.total_amount !== null && Number(rpcRow.total_amount) > 0)
              ? Number(rpcRow.total_amount)
              : (ordData?.total_amount !== undefined && ordData?.total_amount !== null ? Number(ordData.total_amount) : undefined),
          };
        };

        let trackingOrder = null;

        // 1. If UUID, attempt high-performance get_order_tracking RPC
        if (isUuid) {
          try {
            const [{ data, error: rpcError }, { data: ordRow }] = await Promise.all([
              supabase.rpc('get_order_tracking', { order_id: cleanId }),
              safeQuery(supabase.from('orders').select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)').eq('id', cleanId).maybeSingle())
            ]);
            if (!rpcError && data && data.length > 0) {
              trackingOrder = normalizeOrdersRow(ordRow || {}, data[0]);
            }
          } catch (rpcErr) {
            console.warn('get_order_tracking RPC fallback:', rpcErr);
          }
        }

        // 2. Direct table fallback if RPC is unconfigured, returned nothing, or cleanId is an order_number
        if (!trackingOrder) {
          let apiData = null;
          let ordData = null;
          let inqData = null;

          if (isUuid) {
            const [{ data: dApi }, { data: dOrd }, { data: dInq }] = await Promise.all([
              safeQuery(supabase.from('api_orders').select('*').eq('id', cleanId).maybeSingle()),
              safeQuery(supabase.from('orders').select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)').eq('id', cleanId).maybeSingle()),
              safeQuery(supabase.from('inquiries').select('*').eq('id', cleanId).maybeSingle()),
            ]);
            apiData = dApi;
            ordData = dOrd;
            inqData = dInq;
          } else {
            // CleanId is an order_number (e.g. ORD-XXXXXXXX, API-XXXXX, B2B-XXXXX)
            const [{ data: dOrdByNum }, { data: dApiByReseller }] = await Promise.all([
              safeQuery(supabase.from('orders').select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)').eq('order_number', cleanId).maybeSingle()),
              safeQuery(supabase.from('api_orders').select('*').eq('reseller_order_id', cleanId).maybeSingle()),
            ]);
            ordData = dOrdByNum;
            apiData = dApiByReseller;

            // Case-insensitive fallback if exact match wasn't found
            if (!ordData) {
              const { data: dOrdIlike } = await safeQuery(
                supabase
                  .from('orders')
                  .select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)')
                  .ilike('order_number', cleanId)
                  .maybeSingle()
              );
              if (dOrdIlike) ordData = dOrdIlike;
            }

            if (!apiData) {
              const { data: dApiIlike } = await safeQuery(
                supabase
                  .from('api_orders')
                  .select('*')
                  .ilike('reseller_order_id', cleanId)
                  .maybeSingle()
              );
              if (dApiIlike) apiData = dApiIlike;
            }

            // Try RPC with the resolved UUID
            if (ordData?.id && uuidRegex.test(ordData.id)) {
              try {
                const { data: rpcData, error: rpcErr } = await supabase.rpc('get_order_tracking', {
                  order_id: ordData.id
                });
                if (!rpcErr && rpcData && rpcData.length > 0) {
                  trackingOrder = normalizeOrdersRow(ordData, rpcData[0]);
                }
              } catch (e) {
                console.warn('RPC lookup with resolved order ID fallback:', e);
              }
            }
          }

          if (!trackingOrder && ordData) {
            trackingOrder = normalizeOrdersRow(ordData);
          } else if (!trackingOrder) {
            const found = apiData || inqData;
            if (found) {
              let totalWholesale = 0;
              if (Array.isArray(found.items)) {
                totalWholesale = found.items.reduce((acc, it) => {
                  const wp = Number(it.wholesale_price || (it.selling_price && it.price && it.price < it.selling_price ? it.price : 0) || it.price || 0);
                  return acc + (wp * (it.quantity || 1));
                }, 0);
              }
              let parsedShippingFeeInr = 0;
              let parsedWeightKg = 0;
              let parsedTotalPayableInr = 0;
              let parsedCountryFromNotes = '';
              if (found.shipping_notes) {
                const dueMatch = found.shipping_notes.match(/Wholesale (?:Subtotal|Due):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
                if (dueMatch) {
                  const parsedDue = Number(dueMatch[1].replace(/,/g, ''));
                  if (parsedDue > 0) totalWholesale = parsedDue;
                }
                const intlMatch = found.shipping_notes.match(/International Shipping\s*\(([^,)]+)(?:,\s*([0-9.]+)\s*kg)?\):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
                if (intlMatch) {
                  parsedCountryFromNotes = (intlMatch[1] || '').trim();
                  if (intlMatch[2]) parsedWeightKg = Number(intlMatch[2]) || 0;
                  if (intlMatch[3]) parsedShippingFeeInr = Number(intlMatch[3].replace(/,/g, '')) || 0;
                }
                const totMatch = found.shipping_notes.match(/Total Payable \(INR\):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
                if (totMatch) {
                  parsedTotalPayableInr = Number(totMatch[1].replace(/,/g, '')) || 0;
                }
              }

              const foundCountryCode = String(found.recipient_country_code || '').trim().toUpperCase();
              const foundCountryName = String(found.recipient_country || parsedCountryFromNotes || '').trim();
              const foundIsIntl = Boolean(
                found.is_international ||
                (foundCountryCode && foundCountryCode !== 'IN') ||
                (foundCountryName && !/^(in|ind|india)$/i.test(foundCountryName))
              );
              const resolvedFoundCountry = foundCountryName || (foundIsIntl ? 'International Destination' : 'India');
              const resolvedFoundCode = foundCountryCode || (foundIsIntl ? '' : 'IN');

              const wholesaleSubtotalInr = Number(found.wholesale_subtotal_inr || 0) || totalWholesale;
              const shippingFeeInr = Number(found.shipping_fee_inr || 0) || parsedShippingFeeInr;
              const totalWholesaleInr = Number(found.total_wholesale_inr || 0) || parsedTotalPayableInr || (wholesaleSubtotalInr + shippingFeeInr);
              const billedWeightKg = Number(found.billed_weight_kg || 0) || parsedWeightKg;

              trackingOrder = {
                ...found,
                _sourceTable: apiData ? 'api_orders' : 'inquiries',
                is_international: foundIsIntl,
                recipient_country: resolvedFoundCountry,
                recipient_country_code: resolvedFoundCode,
                wholesale_subtotal_inr: wholesaleSubtotalInr,
                shipping_fee_inr: shippingFeeInr,
                total_wholesale_inr: totalWholesaleInr,
                billed_weight_kg: billedWeightKg,
                order_currency: String(found.order_currency || 'INR').trim().toUpperCase() || 'INR',
                customer_order_amount: Number(found.customer_order_amount || 0),
                customer_shipping_amount: Number(found.customer_shipping_amount || 0),
                customer_shipping_method: found.customer_shipping_method || null,
                total_amount: totalWholesaleInr > 0 ? totalWholesaleInr : (totalWholesale > 0 ? totalWholesale : found.total_amount),
                buyer_name: found.recipient_name || found.buyer_name,
                phone: found.recipient_phone || found.phone,
                email: found.recipient_email || found.email,
                pincode: found.recipient_pincode || found.pincode,
                is_dropship: Boolean(found.is_dropship || apiData),
                dropship_sender_name: found.sender_name || found.dropship_sender_name,
                dropship_sender_phone: found.sender_phone || found.dropship_sender_phone,
                dropship_recipient_name: found.recipient_name || found.dropship_recipient_name,
                dropship_recipient_phone: found.recipient_phone || found.dropship_recipient_phone,
                dropship_recipient_address: found.recipient_address || found.dropship_recipient_address,
                dropship_recipient_city: found.recipient_city || found.dropship_recipient_city,
                dropship_recipient_state: found.recipient_state || found.dropship_recipient_state,
                dropship_recipient_pincode: found.recipient_pincode || found.dropship_recipient_pincode,
                dropship_recipient_country: resolvedFoundCountry,
                dropship_recipient_country_code: resolvedFoundCode,
                dropship_packing_preference: found.packing_preference || found.dropship_packing_preference,
                message: found.shipping_notes || found.message,
              };
            }
          }
        }

        if (active) {
          if (trackingOrder) {
            // Normalize items so unit_price and price are always available
            const rawItems = Array.isArray(trackingOrder.order_items) && trackingOrder.order_items.length > 0
              ? trackingOrder.order_items
              : (Array.isArray(trackingOrder.items) ? trackingOrder.items : []);

            const normalizedItems = rawItems.map(it => ({
              ...it,
              price: Number(it.unit_price ?? it.price ?? 0) || 0,
              unit_price: Number(it.unit_price ?? it.price ?? 0) || 0,
              quantity: Math.max(1, parseInt(it.quantity || 1, 10)),
              product_title: it.product_title || it.title,
              image: it.thumbnail_url || it.image,
            }));

            setOrder({
              ...trackingOrder,
              items: normalizedItems,
            });
          } else {
            setError('Order tracking ID not found. Please verify your ID or contact support.');
            setOrder(null);
          }
        }
      } catch (err) {
        console.error('Error fetching order tracking:', err);
        if (active) {
          setError(err.message || 'An error occurred while loading your order.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchTracking();

    return () => {
      active = false;
    };
  }, [inquiryId]);

  // Handle manual tracking lookup
  const handleLookupSubmit = (e) => {
    e.preventDefault();
    const cleanId = searchId.trim().replace(/^#/, '');
    if (!cleanId) return;
    if (navigate) {
      navigate('order-tracking', cleanId);
    }
  };

  // Helper to parse delivery address from message block or dropship fields
  const parsedAddress = useMemo(() => {
    if (!order) return null;

    const deliveryAddr = Array.isArray(order.order_delivery_addresses)
      ? order.order_delivery_addresses[0]
      : (order.order_delivery_addresses || order.recipient);

    if (deliveryAddr && (deliveryAddr.address_line1 || deliveryAddr.city)) {
      return {
        name: deliveryAddr.recipient_name || order.buyer_name,
        phone: deliveryAddr.phone || order.phone,
        address: deliveryAddr.address_line1 + (deliveryAddr.address_line2 ? `, ${deliveryAddr.address_line2}` : ''),
        city: deliveryAddr.city || '',
        state: deliveryAddr.state || '',
        pincode: deliveryAddr.pincode || '',
      };
    }

    // If dedicated dropship columns are populated
    if (order.dropship_recipient_address) {
      return {
        name: order.dropship_recipient_name || order.buyer_name,
        phone: order.dropship_recipient_phone || order.phone,
        address: order.dropship_recipient_address,
        city: order.dropship_recipient_city || '',
        state: order.dropship_recipient_state || '',
        pincode: order.dropship_recipient_pincode || '',
      };
    }

    const msg = order.message || '';

    // Case 1: Structured "Delivery Address:" block
    if (msg.includes('Delivery Address:')) {
      const parts = msg.split('Delivery Address:');
      const addressContent = parts[1].split('\n\n')[0].split('. Notes:')[0].trim();
      const lines = addressContent.split('\n');
      const addressObj = {};
      lines.forEach(line => {
        const index = line.indexOf(':');
        if (index !== -1) {
          const key = line.substring(0, index).trim().toLowerCase();
          const val = line.substring(index + 1).trim();
          if (key.includes('name')) addressObj.name = val;
          else if (key.includes('phone')) addressObj.phone = val;
          else if (key.includes('address')) addressObj.address = val;
          else if (key.includes('city')) addressObj.city = val;
          else if (key.includes('country')) addressObj.country = val;
        }
      });
      if (addressObj.address) {
        return {
          name: addressObj.name || order.buyer_name,
          phone: addressObj.phone || order.phone,
          address: addressObj.address,
          city: addressObj.city || '',
        };
      }
      return {
        name: order.buyer_name,
        phone: order.phone,
        address: addressContent,
        city: '',
      };
    }

    // Case 2: "Shipping to:" format (used in dropship orders)
    if (msg.includes('Shipping to:')) {
      const parts = msg.split('Shipping to:');
      const addressContent = parts[1].split('. Notes:')[0].trim();
      return {
        name: order.buyer_name,
        phone: order.phone,
        address: addressContent,
        city: '',
      };
    }

    return null;
  }, [order]);

  const currentStatus = (() => {
    const raw = (order?.status || 'new').toLowerCase().trim();
    const msg = (order?.tracking_message || '').toLowerCase();
    const hasTrackingInfo = Boolean(order?.tracking_number && String(order.tracking_number).trim());
    // If status says shipped/dispatched but there is no carrier or tracking number,
    // and the tracking message explicitly states the order is in process / undergoing quality inspection:
    if (
      (raw === 'shipped' || raw === 'dispatched' || raw === 'in_transit') &&
      !hasTrackingInfo &&
      (msg.includes('in process') || msg.includes('undergoing quality inspection') || msg.includes('quality inspection') || msg.includes('varanasi hub'))
    ) {
      return 'in_process';
    }
    return raw;
  })();

  // Status mapping and step calculation (5-step customer-facing flow)
  const steps = [
    { label: 'Payment Received', shortLabel: 'Paid', icon: CreditCard, key: 'payment_received' },
    { label: 'Order Confirmed', shortLabel: 'Confirmed', icon: CheckCircle2, key: 'order_confirmed' },
    { label: 'In Process', shortLabel: 'Processing', icon: PackageCheck, key: 'in_process' },
    { label: 'Shipped', shortLabel: 'Shipped', icon: Truck, key: 'shipped' },
    { label: 'Delivered', shortLabel: 'Delivered', icon: Gift, key: 'delivered' }
  ];

  const getStepProgress = () => {
    if (['cancelled', 'rejected', 'refunded', 'reversed', 'expired'].includes(currentStatus)) return -1;
    if (currentStatus === 'awaiting_shipping_quote') return 0;
    if (currentStatus === 'awaiting_bank_transfer' || currentStatus === 'payment_pending' || currentStatus === 'pending_payment') return 0;
    if (currentStatus === 'delivered' || currentStatus === 'done' || currentStatus === 'completed') return 5;
    if (currentStatus === 'shipped' || currentStatus === 'dispatched' || currentStatus === 'in_transit') return 4;
    if (currentStatus === 'in_process' || currentStatus === 'verified' || currentStatus === 'processing' || currentStatus === 'active' || currentStatus === 'qc' || currentStatus === 'packing') return 3;
    if (currentStatus === 'order_confirmed' || currentStatus === 'confirmed') return 2;
    if (currentStatus === 'payment_received' || currentStatus === 'paid' || currentStatus === 'partially_refunded' || currentStatus === 'disputed' || currentStatus === 'new') return 1;
    return 0;
  };

  const stepProgress = getStepProgress();

  const handlePayWholesaleOrder = async () => {
    if (!order?.id) return;
    setIsProcessingPayment(true);
    setPaymentSuccessMsg('');
    setPaymentErrorMsg('');
    try {
      const returnUrl = `${window.location.origin}/order-tracking/${encodeURIComponent(order.order_number || order.id)}`;
      const res = await fetch('/api/v1/initiate-order-payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          order_id: order.id,
          return_url: returnUrl,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.message || 'Failed to initialize payment gateway.');
      }

      if (data.gateway === 'phonepe' && data.redirect_url) {
        window.location.assign(data.redirect_url);
        return;
      }

      if (data.gateway === 'cashfree' && data.payment_session_id) {
        const { load: loadCashfree } = await import('@cashfreepayments/cashfree-js');
        const envMode = (data.environment || 'SANDBOX').toLowerCase() === 'production' ? 'production' : 'sandbox';
        const cashfree = await loadCashfree({ mode: envMode });
        if (!cashfree) throw new Error('Cashfree Payment Gateway SDK failed to initialize.');

        const checkoutResult = await cashfree.checkout({
          paymentSessionId: data.payment_session_id,
          redirectTarget: '_modal',
          appearance: { width: '650px', height: '780px' },
        });

        if (checkoutResult?.error) {
          setIsProcessingPayment(false);
          return;
        }

        if (checkoutResult?.redirect) {
          return;
        }

        const verifyRes = await fetch('/api/v1/verify-order-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_id: order.id,
            gateway: 'cashfree',
            cf_order_id: data.order_id,
          }),
        });
        const vData = await verifyRes.json();
        if (vData?.status === 'success') {
          setPaymentSuccessMsg('Payment confirmed! Your order is verified and released for Varanasi quality check & dispatch.');
          setOrder(prev => ({
            ...prev,
            status: 'payment_received',
            updated_at: new Date().toISOString(),
          }));
        } else {
          setPaymentErrorMsg(vData?.message || 'Payment completed but verification pending. Please refresh in a moment.');
        }
      }
    } catch (e) {
      console.error('Payment gateway initiation error:', e);
      setPaymentErrorMsg(e.message || 'Unable to connect to payment gateway right now. Please try again.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handlePayQuotedInternationalOrder = async (gatewayType = 'paypal') => {
    if (!order?.id) return;
    setIsProcessingPayment(true);
    setPaymentSuccessMsg('');
    setPaymentErrorMsg('');
    try {
      const returnUrl = `${window.location.origin}/order-tracking/${encodeURIComponent(order.order_number || order.id)}`;
      const headers = { 'Content-Type': 'application/json' };
      if (isSupabaseConfigured && supabase) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          if (sessionData?.session?.access_token) {
            headers.Authorization = `Bearer ${sessionData.session.access_token}`;
          }
        } catch {}
      }

      if (gatewayType === 'bank_transfer') {
        const res = await fetch('/api/bank-transfer/create-order', {
          method: 'POST',
          headers,
          body: JSON.stringify({ existing_order_id: order.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Failed to initiate international bank wire.');
        }
        setPaymentSuccessMsg('Bank wire instructions generated! Your order is awaiting SWIFT wire settlement.');
        setOrder(prev => ({
          ...prev,
          status: 'awaiting_bank_transfer',
          payment_method: 'bank_transfer',
          payment_gateway: 'bank_transfer',
          updated_at: new Date().toISOString(),
        }));
        return;
      }

      const res = await fetch('/api/paypal/create-order', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          existing_order_id: order.id,
          return_url: returnUrl,
          cancel_url: returnUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.approve_url) {
        throw new Error(data.error || 'Failed to initialize PayPal checkout.');
      }
      window.location.assign(data.approve_url);
    } catch (e) {
      setPaymentErrorMsg(e.message || 'Unable to initiate payment right now. Please try again.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handleRefreshPayPalStatus = async () => {
    const ppOrderId = order?.paypal_order_id || (String(order?.cf_order_id || '').startsWith('PAYPAL_') ? String(order.cf_order_id).slice(7) : '');
    if (!ppOrderId) return;
    setIsProcessingPayment(true);
    setPaymentErrorMsg('');
    setPaymentSuccessMsg('');
    try {
      const headers = {};
      if (isSupabaseConfigured && supabase) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          if (sessionData?.session?.access_token) {
            headers.Authorization = `Bearer ${sessionData.session.access_token}`;
          }
        } catch {
          // Guest tracking fallback without token
        }
      }
      const res = await fetch(
        `/api/paypal/order-status?paypal_order_id=${encodeURIComponent(ppOrderId)}&db_order_id=${encodeURIComponent(order.id)}`,
        { headers }
      );
      const data = await res.json().catch(() => ({}));
      if (data?.is_paid || data?.order_status === 'COMPLETED' || data?.db_status === 'paid' || data?.status === 'paid') {
        setPaymentSuccessMsg('PayPal payment confirmed! Your order is verified and queued for processing.');
        setOrder(prev => ({
          ...prev,
          status: 'paid',
          payment_status: 'COMPLETED',
          updated_at: new Date().toISOString(),
        }));
      } else if (data?.order_status === 'PENDING' || data?.payment_status === 'PENDING') {
        setPaymentErrorMsg('PayPal is still clearing this payment (e.g. eCheck or review). Status will update automatically once settled.');
      } else {
        setPaymentErrorMsg(data?.error || 'PayPal payment has not been completed yet. You can place a new checkout from your cart if needed.');
      }
    } catch (e) {
      setPaymentErrorMsg('Unable to check PayPal status right now. Please refresh shortly.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  // Handle URL callbacks from payment gateways (PhonePe / Cashfree) and auto-payment link (?pay=1)
  useEffect(() => {
    if (!order?.id || typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    const ppOrderId = params.get('pp_order_id');
    const cfOrderId = params.get('cf_order_id');
    const payFlag = params.get('pay');

    // 1. Returning from PhonePe or Cashfree redirect
    if ((ppOrderId || cfOrderId) && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      setIsProcessingPayment(true);
      setPaymentErrorMsg('');
      fetch('/api/v1/verify-order-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: order.id,
          gateway: ppOrderId ? 'phonepe' : 'cashfree',
          pp_order_id: ppOrderId,
          cf_order_id: cfOrderId,
        }),
      })
        .then(res => res.json())
        .then(data => {
          if (data?.status === 'success') {
            setPaymentSuccessMsg('Payment confirmed! Your order is verified and released for Varanasi quality check & dispatch.');
            setOrder(prev => ({
              ...prev,
              status: 'payment_received',
              updated_at: new Date().toISOString(),
            }));
            try {
              const cleanUrl = window.location.pathname;
              window.history.replaceState({}, document.title, cleanUrl);
            } catch {}
          } else {
            console.warn('Payment verification pending or failed:', data);
            setPaymentErrorMsg(data?.message || 'Payment verification is pending. Please refresh in a moment.');
          }
        })
        .catch(err => {
          console.error('Verification error:', err);
          setPaymentErrorMsg('Unable to verify payment status automatically. Please refresh.');
        })
        .finally(() => setIsProcessingPayment(false));
      return;
    }

    // 2. Opened via invoice payment link (?pay=1) -> prompt / auto-launch INR wholesale PG only (never for PayPal/Bank Transfer or awaiting quote)
    const statusLower = (order.status || '').toLowerCase().trim();
    const isStorefrontIntlMethod = order._sourceTable === 'orders' && (paymentMethodKey === 'paypal' || paymentMethodKey === 'bank_transfer');
    const isPending = ['payment_pending', 'pending_payment', 'new'].includes(statusLower) && statusLower !== 'awaiting_shipping_quote';
    if (payFlag === '1' && isPending && !isStorefrontIntlMethod && billingCurrency === 'INR' && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      const timer = setTimeout(() => {
        handlePayWholesaleOrder();
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [order?.id, order?.status, order?._sourceTable, paymentMethodKey, billingCurrency]);

  const getStatusMessage = () => {
    if (
      order?.tracking_message &&
      !order.tracking_message.toLowerCase().includes('screenshot') &&
      !order.tracking_message.toLowerCase().includes('finance team')
    ) {
      return order.tracking_message.replace(/handwoven\s+/gi, '');
    }

    switch (currentStatus) {
      case 'cancelled':
      case 'rejected':
        return 'This order checkout has been cancelled. Please reach out to our team if you need assistance.';
      case 'expired':
        return 'This pending payment session expired before confirmation. Please return to checkout to place a fresh order.';
      case 'refunded':
        return 'This PayPal payment has been refunded. Funds typically return to your original payment method in 3–5 business days.';
      case 'partially_refunded':
        return 'A partial refund has been issued on this PayPal order. Check your PayPal transaction details or contact support.';
      case 'reversed':
        return 'This PayPal payment was reversed or held by the payment processor. Fulfillment is paused pending review.';
      case 'disputed':
        return 'A PayPal buyer dispute is currently open for this order. Our export support team is reviewing the case.';
      case 'awaiting_bank_transfer':
        return 'Your order is placed and awaiting SBI International Bank Wire (SWIFT) settlement. Dispatch begins once funds clear (1–3 business days).';
      case 'delivered':
      case 'done':
      case 'completed':
        return 'Your package has been successfully delivered. We hope you love your authentic Banarasi weaves!';
      case 'shipped':
      case 'dispatched':
      case 'in_transit':
        return 'Great news! Your saree shipment has been shipped from our Varanasi center and is on its way to you.';
      case 'in_process':
      case 'verified':
      case 'processing':
      case 'active':
      case 'qc':
      case 'packing':
        return 'Your order is in process! Your pieces are currently undergoing quality inspection and careful packaging at our Varanasi hub.';
      case 'order_confirmed':
      case 'confirmed':
        return 'Your order has been confirmed! Our Varanasi weaving and fulfillment team is reviewing all item specifications and dispatch schedules.';
      case 'rto':
        return 'This Cash on Delivery shipment was returned to origin (RTO). Please reach out to our team on WhatsApp if you would like to reorder.';
      case 'payment_received':
      case 'paid':
        return getOrderCodAmounts(order).isPartialCod
          ? `Your COD advance of ₹${getOrderCodAmounts(order).advanceInr.toLocaleString('en-IN')} is confirmed! Please keep ₹${getOrderCodAmounts(order).balanceDueInr.toLocaleString('en-IN')} ready at delivery.`
          : 'Payment received successfully! Your order is confirmed and queued for processing at our Varanasi center.';
      case 'awaiting_shipping_quote':
        return `Weave365's export team is confirming the international courier shipping quote${destinationCountry ? ` for ${destinationCountry}` : ''}. Your ${billingCurrency} payment link will be sent shortly once shipping is finalized.`;
      case 'payment_pending':
      case 'pending_payment':
      case 'new':
        return paymentMethodKey === 'paypal'
          ? 'PayPal payment confirmation is pending. If you just completed PayPal checkout, status will update shortly.'
          : 'Payment pending. Please complete payment to confirm your order and release it for Varanasi quality check & dispatch.';
      default:
        return 'Order received. Our team will verify and update your order status shortly.';
    }
  };

  // Helper to construct carrier tracking URL
  const getCarrierUrl = (carrier, number) => {
    if (!carrier || !number) return null;
    const c = carrier.toLowerCase().trim();
    const num = number.trim();
    const cleanAwb = encodeURIComponent(num);

    // Domestic carriers
    if (c.includes('dtdc')) {
      return `https://www.dtdc.in/tracking/shipment-tracking.asp`;
    }
    if (c.includes('bluedart') || c.includes('blue dart')) {
      return `https://www.bluedart.com/tracking`;
    }
    if (c.includes('delhivery')) {
      return `https://www.delhivery.com/track/package/${cleanAwb}`;
    }
    if (c.includes('ekart')) {
      return `https://ekartlogistics.com/shipmenttrack/${cleanAwb}`;
    }
    if (c.includes('shadowfax')) {
      return `https://tracker.shadowfax.in/#/track?awb=${cleanAwb}`;
    }
    if (c.includes('xpressbees') || c.includes('xpress bees')) {
      return `https://www.xpressbees.com/track?awbNo=${cleanAwb}`;
    }

    // International carriers
    if (c.includes('india post') || c.includes('itps') || c.includes('speed post')) {
      return `https://www.indiapost.gov.in/`;
    }
    if (c.includes('aramex')) {
      return `https://www.aramex.com/track/results?mode=0&ShipmentNumber=${cleanAwb}`;
    }
    if (c.includes('dhl')) {
      return `https://www.dhl.com/en/express/tracking.html?AWB=${cleanAwb}`;
    }

    return `https://www.google.com/search?q=${encodeURIComponent(carrier + ' tracking ' + num)}`;
  };

  // Render order lookup page (no ID provided)
  if (!inquiryId) {
    return (
      <div className="order-tracking-container">
        <Breadcrumb items={[{ name: 'Home', url: '/', route: 'home' }, { name: 'Order Tracking' }]} navigate={navigate} />
        <div className="order-tracking-card">
          <h1 className="order-tracking-title">Track Your Order</h1>
          <p className="order-tracking-subtitle">
            Enter your order or inquiry ID to track the real-time fulfillment status of your Banarasi sarees.
          </p>
          <form onSubmit={handleLookupSubmit} className="lookup-form-wrap">
            <label className="lookup-label">Order or Inquiry ID</label>
            <div className="lookup-input-group">
              <input 
                type="text" 
                placeholder="e.g. c3f76dae-93b5-4a62-97b7-84e1837cf7b3"
                value={searchId}
                onChange={(e) => setSearchId(e.target.value)}
                className="lookup-input"
                required
              />
              <button type="submit" className="lookup-btn">
                <Search size={18} /> Track
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="order-tracking-container">
      <Breadcrumb items={[{ name: 'Home', url: '/', route: 'home' }, { name: 'Order Tracking', url: '/order-tracking', route: 'order-tracking' }, { name: inquiryId }]} navigate={navigate} />

      {loading && (
        <div className="order-tracking-card" style={{ textAlign: 'center', padding: '4rem 2rem' }}>
          <div className="admin-sync-icon-wrap" style={{ margin: '0 auto 1.5rem', animation: 'spin 2s linear infinite' }}>
            <Compass size={24} style={{ color: 'var(--gold)' }} />
          </div>
          <p style={{ color: 'var(--muted)', fontWeight: 500 }}>Retrieving shipping details from Varanasi hub...</p>
        </div>
      )}

      {error && (
        <div className="order-tracking-card" style={{ padding: '3rem 2rem', textAlign: 'center' }}>
          <div style={{ color: 'var(--color-danger)', display: 'flex', justifyContent: 'center', marginBottom: '1rem' }}>
            <AlertCircle size={40} />
          </div>
          <h3 style={{ color: 'var(--ink)', fontSize: 'var(--text-md)', marginBottom: '0.75rem', fontWeight: 600 }}>Tracking Unavailable</h3>
          <p style={{ color: 'var(--muted)', fontSize: 'var(--text-sm)', maxWidth: '460px', margin: '0 auto 1.5rem', lineHeight: 1.6, fontWeight: 'var(--fw-small)' }}>{error}</p>
          <form onSubmit={handleLookupSubmit} className="lookup-form-wrap" style={{ maxWidth: '400px' }}>
            <div className="lookup-input-group">
              <input 
                type="text" 
                placeholder="Try another Inquiry ID"
                value={searchId}
                onChange={(e) => setSearchId(e.target.value)}
                className="lookup-input"
                required
              />
              <button type="submit" className="lookup-btn">Track</button>
            </div>
          </form>
        </div>
      )}

      {order && (
        <>
          <div className="order-tracking-card">
            {/* Header Meta Strip */}
            <div className="tracking-meta-header">
              <div className="tracking-meta-left">
                <div className="tracking-id-group">
                  <strong className="tracking-short-id">
                    {order.order_number ? `#${order.order_number}` : `#${String(order.id).substring(0, 8)}`}
                  </strong>
                  <button 
                    type="button"
                    onClick={handleCopyId}
                    className={`tracking-copy-btn ${copied ? 'copied' : ''}`}
                    title="Copy Order ID"
                  >
                    {copied ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                {(order.is_dropship || order.reseller_order_id || isInternationalOrder || currentStatus === 'awaiting_shipping_quote') && (
                  <div className="tracking-meta-tags">
                    {order.is_dropship && (
                      <span className="tracking-dropship-tag">Dropship</span>
                    )}
                    {isInternationalOrder && (
                      <span
                        className="tracking-dropship-tag"
                        style={{ background: 'var(--blue-50)', color: 'var(--blue-700)', border: '1px solid var(--blue-200)', fontWeight: 700, letterSpacing: '0.04em' }}
                      >
                        INTERNATIONAL
                      </span>
                    )}
                    {isInternationalOrder && destinationCountry && (
                      <span className="tracking-ref-tag">
                        {destinationCountry}{destinationCountryCode ? ` (${destinationCountryCode})` : ''}
                      </span>
                    )}
                    {currentStatus === 'awaiting_shipping_quote' && (
                      <span
                        className="tracking-dropship-tag"
                        style={{ background: 'var(--orange-50)', color: 'var(--orange-600)', border: '1px solid var(--orange-100)', fontWeight: 600 }}
                      >
                        Awaiting Shipping Quote
                      </span>
                    )}
                    {order.reseller_order_id && (
                      <span className="tracking-ref-tag" title={`Ref: #${order.reseller_order_id}`}>
                        Ref: #{order.reseller_order_id}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="tracking-meta-right">
                <span className="tracking-date-val">
                  {new Date(order.created_at).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                  })}
                </span>
              </div>
            </div>

            {/* Desktop Step Progress Timeline */}
            <div className="tracking-steps-container tracking-steps-desktop">
              <div className="tracking-step-line">
                <div 
                  className="tracking-step-line-progress" 
                  style={{ width: `${Math.max(0, (Math.min(stepProgress, 5) - 1) * 25)}%` }}
                />
              </div>
              {steps.map((step, idx) => {
                const stepNum = idx + 1;
                const isCompleted = stepProgress >= stepNum;
                const isActive = stepProgress === stepNum;
                const StepIcon = step.icon;

                return (
                  <div 
                    key={idx} 
                    className={`tracking-step-node ${isCompleted && !isActive ? 'completed' : ''} ${isActive ? 'active' : ''}`}
                  >
                    <div className="tracking-step-icon-wrap">
                      {isCompleted && !isActive ? <Check size={14} strokeWidth={2.5} /> : <StepIcon size={14} />}
                    </div>
                    <span className="tracking-step-label">{step.label}</span>
                  </div>
                );
              })}
            </div>

            {/* Mobile Vertical Timeline */}
            <div className="tracking-steps-vertical">
              {steps.map((step, idx) => {
                const stepNum = idx + 1;
                const isCompleted = stepProgress >= stepNum;
                const isActive = stepProgress === stepNum;
                const StepIcon = step.icon;
                const isLast = idx === steps.length - 1;

                return (
                  <div 
                    key={idx} 
                    className={`vertical-step-row ${isCompleted && !isActive ? 'completed' : ''} ${isActive ? 'active' : ''} ${isLast ? 'last' : ''}`}
                  >
                    <div className="vertical-step-rail">
                      <div className="vertical-step-icon-wrap">
                        {isCompleted && !isActive ? (
                          <Check size={13} strokeWidth={2.5} />
                        ) : (
                          <StepIcon size={13} />
                        )}
                      </div>
                      {!isLast && <div className="vertical-step-line" />}
                    </div>

                    <div className="vertical-step-content">
                      <div className="vertical-step-header">
                        <span className="vertical-step-title">{step.label}</span>
                        {isActive && (
                          <span className="vertical-active-badge">Active</span>
                        )}
                      </div>

                      {isActive && (
                        <div className="vertical-step-active-box">
                          <p className="vertical-active-message">{getStatusMessage()}</p>
                          <span className="vertical-active-time">
                            Updated: {new Date(order.updated_at || order.created_at).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Awaiting International Shipping Quote Banner (Pay Now hidden) */}
            {currentStatus === 'awaiting_shipping_quote' && (
              <div
                className="order-payment-pending-panel"
                role="status"
                style={{
                  background: 'var(--orange-50)',
                  border: '1px solid var(--orange-100)',
                  borderRadius: '0.625rem',
                  padding: '1rem 1.25rem',
                  marginBottom: '1.25rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem'
                }}
              >
                <div>
                  <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--orange-600)' }}>
                    International Shipping Quote Pending
                  </div>
                  <div style={{ fontSize: 'var(--text-base)', fontWeight: 600, color: 'var(--amber-800)', marginTop: '0.25rem' }}>
                    Our export team is confirming the courier quote for {destinationCountry || 'your destination'}
                    {amountBreakdown.billedWeightKg > 0 ? ` (${amountBreakdown.billedWeightKg} kg)` : ''}. Your {billingCurrency} payment link will be sent shortly.
                  </div>
                  {amountBreakdown.itemsSubtotal > 0 && (
                    <div style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--amber-800)', marginTop: '0.25rem' }}>
                      {isApiWholesaleBilling ? 'Items Wholesale Subtotal' : 'Items Subtotal'}:{' '}
                      <strong>{formatMoney(amountBreakdown.itemsSubtotal, { currency: billingCurrency, fractionDigits: billingFractionDigits })}</strong> + International Shipping (Pending Quote)
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Payment Pending / Bank Wire / PayPal Status Action Card */}
            {currentStatus === 'awaiting_bank_transfer' && (
              <div className="order-payment-pending-panel" role="status" style={{
                background: 'var(--amber-50)',
                border: '1px solid var(--amber-200)',
                borderRadius: '0.625rem',
                padding: '1rem 1.25rem',
                marginBottom: '1.25rem',
              }}>
                <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--amber-800)' }}>
                  Awaiting SBI International Wire (SWIFT)
                </div>
                <div style={{ fontSize: 'var(--text-base)', fontWeight: 600, color: 'var(--amber-800)', marginTop: '0.25rem' }}>
                  Amount Due: {formatMoney(amountBreakdown.finalTotal, { currency: billingCurrency, fractionDigits: billingFractionDigits })}
                </div>
                <div style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--amber-800)', marginTop: '0.25rem' }}>
                  Dispatch begins automatically once your SWIFT wire transfer is confirmed by our finance desk.
                </div>
              </div>
            )}

            {currentStatus !== 'awaiting_shipping_quote' && currentStatus !== 'awaiting_bank_transfer' && (currentStatus === 'payment_pending' || currentStatus === 'pending_payment' || currentStatus === 'new') && (
              <div className="order-payment-pending-panel" style={{
                background: 'var(--slate-50)',
                border: '1px solid var(--slate-200)',
                borderRadius: '0.625rem',
                padding: '1rem 1.25rem',
                marginBottom: '1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem'
              }}>
                <div>
                  <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--slate-700)' }}>
                    {paymentMethodKey === 'paypal' ? 'PayPal Payment Pending' : (isInternationalOrder && amountBreakdown.shippingFee > 0 ? 'Shipping Quote Finalized — Payment Ready' : 'Action Required')}
                  </div>
                  <div style={{ fontSize: 'var(--text-md)', fontWeight: 800, color: 'var(--slate-900)', marginTop: '0.25rem' }}>
                    Amount Due: {formatMoney(amountBreakdown.finalTotal, { currency: billingCurrency, fractionDigits: billingFractionDigits })}
                    {settlementInfo && settlementInfo.currency !== billingCurrency && (
                      <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--slate-600)', marginLeft: '0.5rem' }}>
                        (PayPal: {formatMoney(settlementInfo.amount, { currency: settlementInfo.currency, fractionDigits: PAYPAL_ZERO_DECIMAL_CURRENCIES.has(settlementInfo.currency) ? 0 : 2 })})
                      </span>
                    )}
                  </div>
                  {isInternationalOrder && (order.shipping_partner || amountBreakdown.shippingFee > 0) && (
                    <div style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--slate-600)', marginTop: '0.25rem' }}>
                      {order.shipping_partner ? <>Courier: <strong>{order.shipping_partner}</strong></> : null}
                      {order.shipping_partner && amountBreakdown.shippingFee > 0 ? ' · ' : ''}
                      {amountBreakdown.shippingFee > 0 ? <>Quoted Shipping: <strong>{formatMoney(amountBreakdown.shippingFee, { currency: billingCurrency, fractionDigits: billingFractionDigits })}</strong></> : null}
                      {amountBreakdown.billedWeightKg > 0 ? ` (${amountBreakdown.billedWeightKg} kg)` : ''}
                    </div>
                  )}
                </div>
                {paymentMethodKey === 'paypal' ? (
                  <button
                    type="button"
                    disabled={isProcessingPayment}
                    onClick={handleRefreshPayPalStatus}
                    style={{
                      background: 'var(--slate-900)',
                      color: 'var(--neutral-0)',
                      border: 'none',
                      padding: '0 1.25rem',
                      height: '2.25rem',
                      borderRadius: '0.5rem',
                      fontSize: 'var(--text-sm)',
                      fontWeight: 600,
                      cursor: isProcessingPayment ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.375rem',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
                    }}
                  >
                    {isProcessingPayment ? 'Checking PayPal...' : 'Verify PayPal Payment Status'}
                  </button>
                ) : (isApiWholesaleBilling || billingCurrency === 'INR') ? (
                  <button
                    type="button"
                    disabled={isProcessingPayment}
                    onClick={handlePayWholesaleOrder}
                    style={{
                      background: 'var(--slate-900)',
                      color: 'var(--neutral-0)',
                      border: 'none',
                      padding: '0 1.25rem',
                      height: '2.25rem',
                      borderRadius: '0.5rem',
                      fontSize: 'var(--text-sm)',
                      fontWeight: 600,
                      cursor: isProcessingPayment ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.375rem',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
                    }}
                  >
                    {isProcessingPayment ? 'Connecting...' : `Pay ${formatMoney(amountBreakdown.finalTotal, { currency: billingCurrency, fractionDigits: billingFractionDigits })} →`}
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {process.env.NEXT_PUBLIC_PAYPAL_ENABLED === 'true' && (
                      <button
                        type="button"
                        disabled={isProcessingPayment}
                        onClick={() => handlePayQuotedInternationalOrder('paypal')}
                        style={{
                          background: 'var(--slate-900)',
                          color: 'var(--neutral-0)',
                          border: 'none',
                          padding: '0 1.25rem',
                          height: '2.25rem',
                          borderRadius: '0.5rem',
                          fontSize: 'var(--text-sm)',
                          fontWeight: 600,
                          cursor: isProcessingPayment ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.375rem',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
                        }}
                      >
                        {isProcessingPayment ? 'Connecting...' : `Pay ${formatMoney(amountBreakdown.finalTotal, { currency: billingCurrency, fractionDigits: billingFractionDigits })} via PayPal →`}
                      </button>
                    )}
                    {process.env.NEXT_PUBLIC_BANK_TRANSFER_ENABLED === 'true' && (
                      <button
                        type="button"
                        disabled={isProcessingPayment}
                        onClick={() => handlePayQuotedInternationalOrder('bank_transfer')}
                        style={{
                          background: 'var(--neutral-0)',
                          color: 'var(--slate-900)',
                          border: '1px solid var(--slate-300)',
                          padding: '0 1rem',
                          height: '2.25rem',
                          borderRadius: '0.5rem',
                          fontSize: 'var(--text-sm)',
                          fontWeight: 600,
                          cursor: isProcessingPayment ? 'not-allowed' : 'pointer',
                        }}
                      >
                        Bank Wire (SWIFT)
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {paymentErrorMsg && (
              <div role="alert" style={{
                background: 'var(--orange-50)',
                border: '1px solid var(--orange-100)',
                borderRadius: '0.625rem',
                padding: '0.875rem 1.125rem',
                marginBottom: '1.25rem',
                color: 'var(--amber-800)',
                fontSize: 'var(--text-sm)',
                fontWeight: 600,
              }}>
                {paymentErrorMsg}
              </div>
            )}

            {paymentSuccessMsg && (
              <div role="status" style={{
                background: 'var(--green-50)',
                border: '1px solid var(--green-200)',
                borderRadius: '0.625rem',
                padding: '1rem 1.25rem',
                marginBottom: '1.25rem',
                color: 'var(--green-700)',
                fontSize: 'var(--text-sm)',
                fontWeight: 600,
              }}>
                ✓ {paymentSuccessMsg}
              </div>
            )}

            {/* Status Update Alert Box (Desktop) */}
            <div className="status-update-panel tracking-status-desktop">
              <div className="status-header-row">
                <div className="status-title-group">
                  <span className="status-pulse-dot" />
                  <span className="status-title">Latest Update</span>
                </div>
                <span className="status-date">
                  Updated: {new Date(order.updated_at || order.created_at).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </span>
              </div>
              <p className="status-message">{getStatusMessage()}</p>
            </div>

            {/* Integrated Single Split Panel (Shipping & Destination) */}
            <div className="tracking-split-panel">
              {/* Shipping Method / Carrier */}
              <div className="tracking-split-col">
                <div className="split-col-header">
                  <Truck size={14} className="split-col-icon" />
                  <span className="split-col-title">Shipping Details</span>
                </div>
                {order.tracking_carrier ? (
                  <div className="carrier-assigned-box">
                    <span className="carrier-name-tag">{order.tracking_carrier}</span>
                    {order.tracking_number ? (
                      <p className="carrier-awb-line">
                        <span>AWB:</span>
                        <strong>{order.tracking_number}</strong>
                        <span className="carrier-awb-sep">·</span>
                        <a 
                          href={getCarrierUrl(order.tracking_carrier, order.tracking_number)} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="carrier-track-inline-link"
                        >
                          Track package <ExternalLink size={12} />
                        </a>
                      </p>
                    ) : (
                      <p className="carrier-sub-hint">Tracking AWB is being synchronized.</p>
                    )}
                  </div>
                ) : (
                  <div className="carrier-pending-box">
                    {order.shipping_partner && (
                      <div style={{ marginBottom: '0.375rem' }}>
                        <span className="carrier-name-tag">{order.shipping_partner}</span>
                        {order.shipping_zone && (
                          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--slate-600)', marginLeft: '0.5rem' }}>
                            ({order.shipping_zone})
                          </span>
                        )}
                      </div>
                    )}
                    <p className="carrier-status-note">
                      Order is undergoing inspection at Varanasi fulfillment hub.
                    </p>
                    <div className="carrier-pending-hint">
                      <Clock size={12} />
                      <span>AWB assigned upon courier dispatch</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Delivery Address / Dropship Info */}
              <div className="tracking-split-col">
                <div className="split-col-header">
                  <MapPin size={14} className="split-col-icon" />
                  <span className="split-col-title">Delivery Address</span>
                </div>
                <div className="recipient-info-box">
                  <strong className="recipient-name">
                    {order.dropship_recipient_name || parsedAddress?.name || order.buyer_name || 'Customer'}
                  </strong>
                  {(order.dropship_recipient_phone || parsedAddress?.phone || order.phone) && (
                    <p className="recipient-phone">
                      Phone:{' '}
                      <a 
                        href={`tel:${String(order.dropship_recipient_phone || parsedAddress?.phone || order.phone).replace(/\s+/g, '')}`}
                        className="recipient-phone-link"
                      >
                        {order.dropship_recipient_phone || parsedAddress?.phone || order.phone}
                      </a>
                    </p>
                  )}
                  <p className="recipient-address">
                    {order.dropship_recipient_address || parsedAddress?.address || (order.message && order.message.includes('Delivery Address:') ? order.message.split('Delivery Address:')[1].trim() : (order.message || 'Standard Address'))}
                  </p>
                  {(order.dropship_recipient_city || parsedAddress?.city || order.dropship_recipient_pincode || parsedAddress?.pincode || order.pincode) && (
                    <p className="recipient-pin-row">
                      {[order.dropship_recipient_city || parsedAddress?.city, order.dropship_recipient_state || parsedAddress?.state].filter(Boolean).join(', ')}
                      {(order.dropship_recipient_pincode || parsedAddress?.pincode || order.pincode) ? ` • ${isInternationalOrder ? 'Postal Code' : 'PIN'}: ${order.dropship_recipient_pincode || parsedAddress?.pincode || order.pincode}` : ''}
                    </p>
                  )}
                  {(isInternationalOrder || (destinationCountry && destinationCountry !== 'India')) && (
                    <p className="recipient-pin-row" style={{ fontWeight: 600, color: 'var(--blue-700)' }}>
                      Country: {destinationCountry}{destinationCountryCode ? ` (${destinationCountryCode})` : ''}
                      {amountBreakdown.billedWeightKg > 0 ? ` · Billed Weight: ${amountBreakdown.billedWeightKg} kg` : ''}
                    </p>
                  )}
                  {order.is_dropship && (
                    <div className="dropship-parcel-sender">
                      <span>Sender:</span> <strong>{order.dropship_sender_name || 'Partner Store'}</strong>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Items Summary Section (Distilled) */}
            {resolvedItems.length > 0 && (
              <div className="tracking-items-section">
                <div className="tracking-items-header">
                  <h3 className="tracking-items-title">
                    Items ({resolvedItems.length})
                  </h3>
                </div>

                <div className="tracking-items-list">
                  {resolvedItems.map((item, index) => (
                    <div key={index} className="tracking-item-row">
                      <img 
                        src={getOptimizedImageUrl(item.imageSrc, 'thumbnail')} 
                        alt={item.title} 
                        className="tracking-item-img"
                        loading="lazy"
                        onError={(e) => {
                          const fallback = getOriginalImageUrl(item.imageSrc);
                          if (e.currentTarget.src !== fallback && fallback) {
                            e.currentTarget.src = fallback;
                          } else {
                            e.currentTarget.src = fallbackProductImage;
                          }
                        }}
                      />
                      <div className="tracking-item-info">
                        <div className="tracking-item-name">{item.title}</div>
                        <div className="tracking-item-meta">
                          {(item.variant_code || item.sku) && (
                            <span className="item-meta-item">SKU: <strong>{item.variant_code || item.sku}</strong></span>
                          )}
                          {item.color && (
                            <span className="item-meta-item">Color: <strong>{item.color}</strong></span>
                          )}
                          <span className="item-meta-item">Qty: {item.qty}</span>
                          {item.labelUnitPrice > 0 && (customerStoreCurrency !== 'INR' || item.labelUnitPrice > item.unitPrice) && (
                            <span className="item-meta-item">
                              Invoice Price: <strong>{formatMoney(item.labelUnitPrice * item.qty, { currency: customerStoreCurrency })}</strong>
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="tracking-item-price">
                        <div>
                          <strong>{item.totalPrice ? formatMoney(item.totalPrice, { currency: billingCurrency, fractionDigits: billingFractionDigits }) : (item.price ? formatMoney(item.price * item.qty, { currency: billingCurrency, fractionDigits: billingFractionDigits }) : 'Direct')}</strong>
                          {item.labelUnitPrice > 0 && (customerStoreCurrency !== 'INR' || item.labelUnitPrice > item.unitPrice) && (
                            <div className="item-slip-subtext">
                              Invoice: {formatMoney(item.labelUnitPrice * item.qty, { currency: customerStoreCurrency })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Complete Amount Breakup */}
                <div className="tracking-amount-breakup-card">
                  <div className="tracking-breakup-row">
                    <span className="tracking-breakup-label">
                      Items {isApiWholesaleBilling ? 'Wholesale' : 'Subtotal'} ({amountBreakdown.totalQuantity} unit{amountBreakdown.totalQuantity > 1 ? 's' : ''})
                    </span>
                    <span className="tracking-breakup-val">
                      {formatMoney(amountBreakdown.itemsSubtotal, { currency: billingCurrency, fractionDigits: billingFractionDigits })}
                    </span>
                  </div>

                  {amountBreakdown.hasLabelPrice && (
                    <>
                      <div className="tracking-breakup-row">
                        <span className="tracking-breakup-label">
                          Price on Invoice
                        </span>
                        <span className="tracking-breakup-val">
                          {formatMoney(amountBreakdown.totalLabelPrice, { currency: billingCurrency, fractionDigits: billingFractionDigits })}
                        </span>
                      </div>

                      <div className="tracking-breakup-row" style={{ color: 'var(--green-700)' }}>
                        <span className="tracking-breakup-label">
                          Reseller Margin
                        </span>
                        <span className="tracking-breakup-val" style={{ fontWeight: 600, color: 'var(--green-700)' }}>
                          +{formatMoney(amountBreakdown.resellerMargin, { currency: billingCurrency, fractionDigits: billingFractionDigits })}
                        </span>
                      </div>
                    </>
                  )}

                  {amountBreakdown.couponDiscount > 0 && (
                    <div className="tracking-breakup-row tracking-coupon-row">
                      <span className="tracking-breakup-label">
                        Applied Coupon
                        {amountBreakdown.couponCode && (
                          <span className="tracking-coupon-pill">
                            <Tag size={12} /> {amountBreakdown.couponCode}
                          </span>
                        )}
                      </span>
                      <span className="tracking-breakup-val tracking-coupon-amount">
                        -{formatMoney(amountBreakdown.couponDiscount, { currency: billingCurrency, fractionDigits: billingFractionDigits })}
                      </span>
                    </div>
                  )}

                  <div className="tracking-breakup-row">
                    <span className="tracking-breakup-label">
                      {isInternationalOrder
                        ? `International Shipping (${destinationCountry}${order.shipping_partner ? ` · ${order.shipping_partner}` : ''}${amountBreakdown.billedWeightKg > 0 ? ` · ${amountBreakdown.billedWeightKg} kg` : ''})`
                        : 'Shipping & Delivery'}
                      {amountBreakdown.isExpedited && (
                        <span className="tracking-shipping-badge">Expedited</span>
                      )}
                    </span>
                    <span
                      className={`tracking-breakup-val ${!isInternationalOrder && amountBreakdown.shippingFee === 0 ? 'tracking-free-shipping' : ''}`}
                      style={currentStatus === 'awaiting_shipping_quote' ? { color: 'var(--orange-600)', fontWeight: 600 } : undefined}
                    >
                      {currentStatus === 'awaiting_shipping_quote'
                        ? 'Pending Quote'
                        : amountBreakdown.shippingFee > 0
                          ? `+${formatMoney(amountBreakdown.shippingFee, { currency: billingCurrency, fractionDigits: billingFractionDigits })}`
                          : 'FREE'}
                    </span>
                  </div>

                  <div className="tracking-breakup-divider" />

                  {(() => {
                    const cod = getOrderCodAmounts(order);
                    if (cod.isPartialCod) {
                      return (
                        <>
                          <div className="tracking-breakup-row tracking-total-row">
                            <span className="tracking-total-label">Order Total (INR)</span>
                            <strong className="tracking-total-amount">
                              {formatMoney(amountBreakdown.finalTotal || cod.totalInr, { currency: 'INR', fractionDigits: 2 })}
                            </strong>
                          </div>
                          <div className="tracking-breakup-row" style={{ color: 'var(--green-700)', fontWeight: 600 }}>
                            <span className="tracking-breakup-label">Advance Paid Online</span>
                            <span className="tracking-breakup-val">
                              -{formatMoney(cod.advanceInr, { currency: 'INR', fractionDigits: 2 })}
                            </span>
                          </div>
                          {cod.isBalanceCollected ? (
                            <div className="tracking-breakup-row" style={{ color: 'var(--green-700)', fontWeight: 600 }}>
                              <span className="tracking-breakup-label">COD Balance Paid</span>
                              <span className="tracking-breakup-val">
                                {formatMoney(cod.collectedAmount ?? (cod.totalInr - cod.advanceInr), { currency: 'INR', fractionDigits: 2 })} (Collected)
                              </span>
                            </div>
                          ) : cod.isRto ? (
                            <div className="tracking-breakup-row" style={{ color: 'var(--red-700)', fontWeight: 600 }}>
                              <span className="tracking-breakup-label">COD Status</span>
                              <span className="tracking-breakup-val">
                                RTO / Returned ({cod.isForfeited ? 'Advance Forfeited' : 'Advance Refunded'})
                              </span>
                            </div>
                          ) : (
                            <div className="tracking-breakup-row" style={{ color: 'var(--slate-900)', fontWeight: 700 }}>
                              <span className="tracking-breakup-label">Balance Due on Delivery (COD)</span>
                              <span className="tracking-breakup-val">
                                {formatMoney(cod.balanceDueInr, { currency: 'INR', fractionDigits: 2 })}
                              </span>
                            </div>
                          )}
                        </>
                      );
                    }
                    return (
                      <div className="tracking-breakup-row tracking-total-row">
                        <span className="tracking-total-label">
                          {currentStatus === 'awaiting_shipping_quote'
                            ? `Total Payable (${billingCurrency})`
                            : (['payment_pending', 'pending_payment', 'awaiting_bank_transfer', 'new'].includes(currentStatus)
                                ? `Amount Due (${billingCurrency})`
                                : currentStatus === 'refunded'
                                  ? `Order Total — Refunded (${billingCurrency})`
                                  : `Total Paid (${billingCurrency})`)}
                        </span>
                        <strong className="tracking-total-amount">
                          {currentStatus === 'awaiting_shipping_quote'
                            ? 'Pending Shipping Quote'
                            : formatMoney(amountBreakdown.finalTotal, { currency: billingCurrency, fractionDigits: billingFractionDigits })}
                        </strong>
                      </div>
                    );
                  })()}

                  {settlementInfo && (settlementInfo.currency !== billingCurrency || paymentMethodKey === 'paypal') && (
                    <div className="tracking-breakup-row">
                      <span className="tracking-breakup-label">
                        PayPal Settlement ({settlementInfo.currency})
                      </span>
                      <span className="tracking-breakup-val">
                        {formatMoney(settlementInfo.amount, {
                          currency: settlementInfo.currency,
                          fractionDigits: PAYPAL_ZERO_DECIMAL_CURRENCIES.has(settlementInfo.currency) ? 0 : 2,
                        })}
                      </span>
                    </div>
                  )}

                  {Number(order?.refunded_amount || 0) > 0 && (
                    <div className="tracking-breakup-row" style={{ color: 'var(--red-700)' }}>
                      <span className="tracking-breakup-label">
                        Refunded via PayPal
                      </span>
                      <span className="tracking-breakup-val">
                        -{formatMoney(Number(order.refunded_amount), {
                          currency: settlementInfo?.currency || billingCurrency,
                          fractionDigits: PAYPAL_ZERO_DECIMAL_CURRENCIES.has(settlementInfo?.currency || billingCurrency) ? 0 : 2,
                        })}
                      </span>
                    </div>
                  )}

                  {(amountBreakdown.customerOrderTotal > 0 || amountBreakdown.customerShippingAmount > 0 || (customerStoreCurrency && customerStoreCurrency !== billingCurrency)) && (
                    <>
                      <div className="tracking-breakup-divider" />
                      {amountBreakdown.customerOrderTotal > 0 && (
                        <div className="tracking-breakup-row">
                          <span className="tracking-breakup-label">
                            Customer Store Total ({customerStoreCurrency})
                          </span>
                          <span className="tracking-breakup-val">
                            {formatMoney(amountBreakdown.customerOrderTotal, { currency: customerStoreCurrency })}
                          </span>
                        </div>
                      )}
                      {(amountBreakdown.customerShippingAmount > 0 || amountBreakdown.customerShippingMethod) && (
                        <div className="tracking-breakup-row">
                          <span className="tracking-breakup-label">
                            Customer Shipping{amountBreakdown.customerShippingMethod ? ` (${amountBreakdown.customerShippingMethod})` : ''}
                          </span>
                          <span className="tracking-breakup-val">
                            {formatMoney(amountBreakdown.customerShippingAmount, { currency: customerStoreCurrency })}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Action Center Links */}
          <div className="tracking-actions">
            <a 
              href={`https://wa.me/${storeConfig.phone}?text=${encodeURIComponent(
                `Hello Weave 365, I am tracking my order (${order.id}). Status is currently "${currentStatus}". Can I get an update?`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-whatsapp-support"
              onClick={() =>
                trackWhatsAppClick({
                  source: 'order_tracking_support',
                  page_path: '/order-tracking',
                  label: 'WhatsApp Support',
                })
              }
            >
              <MessageSquareText size={16} /> <span>Chat with Support</span>
            </a>
            <button 
              type="button" 
              onClick={() => navigate('home')}
              className="btn-back-catalog"
            >
              <span>Continue Sourcing</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
