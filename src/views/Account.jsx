/**
 * @file Account.jsx
 * @description The user account area view for boutique owners and resellers. Aggregates and displays
 * buyer profile details, approved B2B pricing groups, active bulk order lists, saved favorites,
 * and entry points to the personalized Reseller Business Center (white-label storefront tools).
 * 
 * @module views/Account
 * @param {Object} props
 * @param {Object} props.user - Current user object from Supabase authentication
 * @param {Object} props.buyerProfile - Buyer profile data including business name, pincode, etc.
 * @param {Object} props.priceAccess - Evaluated price permissions, buyer groups, and approval states
 * @param {Array} props.cartItems - Items currently in the draft order list
 * @param {Array} props.favoriteProducts - Bookmarked products list
 * @param {Function} props.navigate - Application route/navigation handler
 * @param {Function} props.openAuth - Trigger callback to display login/registration modal
 * @param {Function} props.updateQuantity - Callback to adjust the quantity of items in the draft order list
 * @param {Function} props.onSignOut - Callback to end the user session
 */

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  Bookmark, 
  ClipboardList, 
  Heart, 
  History, 
  Lock,
  LockKeyhole, 
  ShoppingBag, 
  UserRound, 
  MapPin, 
  Plus, 
  Edit, 
  Edit3,
  Trash2, 
  RefreshCw, 
  AlertTriangle, 
  Boxes, 
  Store, 
  Globe,
  Code2, 
  ArrowUpRight, 
  LogOut, 
  Copy,
  ExternalLink,
  FileText,
  Phone,
  Check,
  Share2,
  User,
  Upload,
  List,
  LayoutGrid,
  ChevronDown,
  ChevronUp
} from '../components/icons.jsx';
import { customerPrice, fallbackProductImage, formatMoney, calculateLocalizedHybridCartTotals, getLocalizedPrice, calculateComboDiscount } from '../storefrontShared.jsx';
import { PAYPAL_ZERO_DECIMAL_CURRENCIES } from '../constants/paypal.js';
import { useCountryCurrency } from '../store/useCountryCurrency.js';
import { getOptimizedImageUrl, getOriginalImageUrl } from '../utils/imageOptimizer.js';
import { priceNoticeForAccess, isAccountLocked, detectAccountCategory, isVendorProfile } from '../utils/buyerAccess.js';
import { ResellerTools } from '../components/ResellerTools.jsx';
import { ResellerUpgradeCard } from '../components/ResellerUpgradeCard.jsx';
import { UserProfileTab } from '../components/UserProfileTab.jsx';
import { VendorStockPanel } from '../components/VendorStockPanel.jsx';
import { SellerProductUpload } from '../components/SellerProductUpload.jsx';
import { DeveloperDashboard } from '../components/developer/DeveloperDashboard.jsx';
import { isSupabaseConfigured, supabase } from '../supabaseClient.js';
import { applyAsInfluencer, fetchInfluencerStats } from '../utils/influencerHelpers.js';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';
import { ProfileCompletionCard } from '../components/ProfileCompletionCard.jsx';
import { adminEmails, storeConfig } from '../config.js';
import '../styles/developerDashboard.css';
import '../styles/accountMinimal.css';

function titleCase(value) {
  return String(value || 'pending')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getStatusBadgeStyle(status) {
  const s = String(status || 'new').toLowerCase();
  switch (s) {
    case 'delivered':
    case 'done':
    case 'completed':
      return { backgroundColor: '#eafaf1', color: '#2e7d32', border: '1px solid rgba(46, 125, 50, 0.2)' };
    case 'dispatched':
    case 'in_transit':
    case 'shipped':
      return { backgroundColor: '#fdf2f8', color: '#be185d', border: '1px solid #fbcfe8' };
    case 'order_confirmed':
    case 'confirmed':
      return { backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' };
    case 'paid':
    case 'payment_received':
    case 'payment received':
      return { backgroundColor: '#fffbeb', color: '#b45309', border: '1px solid #fde68a' };
    case 'in_process':
    case 'verified':
    case 'processing':
    case 'qc':
    case 'in_fulfillment':
    case 'active':
      return { backgroundColor: '#eef2ff', color: '#4338ca', border: '1px solid #c7d2fe' };
    case 'awaiting_shipping_quote':
    case 'awaiting_bank_transfer':
      return { backgroundColor: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa' };
    case 'pending_payment':
    case 'payment_pending':
    case 'partially_refunded':
      return { backgroundColor: '#fffbeb', color: '#b45309', border: '1px solid #fde68a' };
    case 'cancelled':
    case 'rejected':
    case 'refunded':
    case 'reversed':
    case 'disputed':
    case 'expired':
      return { backgroundColor: '#ffebee', color: '#c62828', border: '1px solid rgba(198, 40, 40, 0.2)' };
    default:
      return { backgroundColor: '#f5f5f5', color: '#616161', border: '1px solid rgba(97, 97, 97, 0.2)' };
  }
}

function isOrderDropship(order) {
  if (!order) return false;
  if (order.is_dropship || order.isDropship) return true;
  if (order._sourceTable === 'api_orders') return true;
  if (order.inquiry_type === 'reseller_api_order') return true;
  if (Array.isArray(order.order_dropship_senders) && order.order_dropship_senders.length > 0) return true;
  if (order.order_dropship_senders && typeof order.order_dropship_senders === 'object' && Object.keys(order.order_dropship_senders).length > 0) return true;
  if (order.dropship_sender_name || order.dropship_recipient_name) return true;
  return false;
}

function getOrderIntlMetadata(order) {
  if (!order) {
    return {
      isInternational: false,
      recipientCountry: 'India',
      recipientCountryCode: 'IN',
      countryDisplay: '',
      shippingFeeInr: 0,
      wholesaleSubtotalInr: 0,
      totalWholesaleInr: 0,
      billedWeightKg: 0,
      orderCurrency: 'INR',
      billingCurrency: 'INR',
      billingFractionDigits: undefined,
      settlementCurrency: '',
      settlementAmount: 0,
      settlementFractionDigits: 2,
      shippingAmount: 0,
      isApiWholesale: false,
      customerOrderAmount: 0,
      isAwaitingQuote: false,
    };
  }
  const deliveryAddr = Array.isArray(order.order_delivery_addresses) ? order.order_delivery_addresses[0] : order.order_delivery_addresses;
  const rawCode = String(order.recipient_country_code || order.dropship_recipient_country_code || order.country_code || deliveryAddr?.country_code || '').trim().toUpperCase();
  const rawCountry = String(order.country_name || order.recipient_country || order.dropship_recipient_country || deliveryAddr?.country || '').trim();
  const isInternational = Boolean(
    order.is_international ||
    (rawCode && rawCode !== 'IN') ||
    (rawCountry && !/^(in|ind|india)$/i.test(rawCountry))
  );
  const recipientCountry = rawCountry || (isInternational ? 'International Destination' : 'India');
  const recipientCountryCode = rawCode || (isInternational ? '' : 'IN');
  const countryDisplay = isInternational
    ? `${recipientCountry}${recipientCountryCode ? ` (${recipientCountryCode})` : ''}`
    : '';
  const statusLower = String(order.status || '').toLowerCase().trim();
  const isAwaitingQuote = statusLower === 'awaiting_shipping_quote';
  const orderCurrency = String(order.display_currency || order.currency || order.order_currency || 'INR').trim().toUpperCase() || 'INR';
  const method = String(order.payment_gateway || order.payment_method || '').trim().toLowerCase();
  const isStorefrontIntlGateway = order._sourceTable === 'orders' && (method === 'paypal' || method === 'bank_transfer');
  const isApiWholesale = !isStorefrontIntlGateway && Boolean(
    order._sourceTable === 'api_orders' ||
    order.reseller_order_id ||
    order.inquiry_type === 'reseller_api_order' ||
    Number(order.wholesale_subtotal_inr || 0) > 0 ||
    Number(order.total_wholesale_inr || 0) > 0 ||
    (Number(order.shipping_fee_inr || 0) > 0 && order._sourceTable !== 'orders')
  );
  const billingCurrency = isApiWholesale ? 'INR' : orderCurrency;
  const billingFractionDigits = billingCurrency === 'INR'
    ? undefined
    : (PAYPAL_ZERO_DECIMAL_CURRENCIES.has(billingCurrency) ? 0 : 2);
  const settlementCurrency = String(order.settlement_currency || order.captured_currency || '').trim().toUpperCase();
  const settlementAmount = Number(order.settlement_amount || order.captured_amount || 0);
  const settlementFractionDigits = PAYPAL_ZERO_DECIMAL_CURRENCIES.has(settlementCurrency) ? 0 : 2;
  return {
    isInternational,
    recipientCountry,
    recipientCountryCode,
    countryDisplay,
    shippingFeeInr: Number(order.shipping_fee_inr || 0),
    wholesaleSubtotalInr: Number(order.wholesale_subtotal_inr || 0),
    totalWholesaleInr: Number(order.total_wholesale_inr || 0),
    billedWeightKg: Number(order.billed_weight_kg || 0),
    orderCurrency,
    billingCurrency,
    billingFractionDigits,
    settlementCurrency,
    settlementAmount,
    settlementFractionDigits,
    shippingAmount: Number(order.shipping_amount || 0),
    isApiWholesale,
    customerOrderAmount: Number(order.customer_order_amount || 0),
    isAwaitingQuote,
  };
}

function formatOrderStatusLabel(order) {
  const s = String(order?.status || '').toLowerCase().trim();
  if (s === 'awaiting_shipping_quote') return 'Awaiting Shipping Quote';
  if (s === 'awaiting_bank_transfer') return 'Awaiting Bank Wire';
  if (s === 'payment_received') return 'Payment Received';
  if (s === 'order_confirmed') return 'Order Confirmed';
  if (s === 'in_process') return 'In Process';
  if (s === 'shipped') return 'Shipped';
  if (s === 'pending_payment' || s === 'payment_pending') return 'Payment Pending';
  if (s === 'partially_refunded') return 'Partially Refunded';
  if (s === 'refunded') return 'Refunded';
  if (s === 'reversed') return 'Payment Reversed';
  if (s === 'disputed') return 'Payment Disputed';
  if (s === 'expired') return 'Expired';
  return order?.status?.replace(/_/g, ' ') || (order?._sourceTable === 'inquiries' ? 'Inquiry Submitted' : 'Received');
}

export function Account({
  user,
  setUser,
  buyerProfile,
  setBuyerProfile,
  priceAccess,
  cartItems,
  favoriteProducts,
  products = [],
  navigate,
  openAuth,
  updateQuantity,
  onSignOut,
  initialTab,
}) {
  const { currentCountry, exchangeRates } = useCountryCurrency();
  const userEmail = String(user?.email || '').toLowerCase().trim();
  const isAdmin = Boolean(userEmail && adminEmails.includes(userEmail)) || user?.role === 'admin' || user?.user_metadata?.role === 'admin' || buyerProfile?.role === 'admin';

  const isVendor = !isAdmin && (
                   isVendorProfile(buyerProfile) ||
                   isVendorProfile(user?.user_metadata?.buyer_profile) ||
                   isVendorProfile(user?.buyer_profile) ||
                   buyerProfile?.buyer_type === 'vendor' ||
                   user?.user_metadata?.buyer_profile?.buyer_type === 'vendor' ||
                   user?.buyer_profile?.buyer_type === 'vendor' ||
                   buyerProfile?.buyer_subtype?.toLowerCase().includes('vendor') ||
                   user?.user_metadata?.buyer_profile?.buyer_subtype?.toLowerCase().includes('vendor') ||
                   user?.buyer_profile?.buyer_subtype?.toLowerCase().includes('vendor') ||
                   buyerProfile?.role === 'vendor' ||
                   user?.user_metadata?.role === 'vendor' ||
                   user?.role === 'vendor' ||
                   buyerProfile?.user_type === 'supplier' ||
                   user?.user_metadata?.user_type === 'supplier' ||
                   priceAccess?.buyerType === 'vendor' ||
                   Boolean(buyerProfile?.vendor_code) ||
                   Boolean(user?.user_metadata?.buyer_profile?.vendor_code) ||
                   Boolean(user?.buyer_profile?.vendor_code));

  const accountLocked = isAccountLocked(buyerProfile, user);

  const isCustomer = !isAdmin && !isVendor && (priceAccess?.isCustomer ?? (detectAccountCategory(user, buyerProfile) === 'customer'));
  const profileCompletion = useMemo(() => calculateProfileCompletion(user, buyerProfile), [user, buyerProfile]);

  // Quick WhatsApp upgrade link for customer accounts wishing to switch to a business account
  const cleanStoreWa = String(storeConfig?.whatsapp || '9919101369').replace(/\D/g, '');
  const fullWaPhone = cleanStoreWa.length === 10 ? `91${cleanStoreWa}` : cleanStoreWa;
  const activeCustomerName = buyerProfile?.full_name || user?.user_metadata?.full_name || '';
  const activeCustomerEmail = user?.email || buyerProfile?.email || '';
  const businessWaMsg = `Hi Weave365, I would like to switch my account to a Business & Reseller account.\nName: ${activeCustomerName || 'N/A'}\nEmail: ${activeCustomerEmail || 'N/A'}`;
  const businessWaUrl = `https://wa.me/${fullWaPhone}?text=${encodeURIComponent(businessWaMsg)}`;

  const userSwitchedTabRef = useRef(false);

  const resolveDefaultTab = useCallback(() => {
    if (initialTab === 'upload' || initialTab === 'vendor-upload') {
      return isVendor ? 'vendor-upload' : 'orders';
    }
    if (
      initialTab === 'stock' ||
      initialTab === 'vendor' ||
      initialTab === 'vendor-stock' ||
      initialTab === 'inventory' ||
      initialTab === 'stock-inventory'
    ) {
      return isVendor ? 'vendor-stock' : 'orders';
    }
    if (isVendor && (initialTab === 'influencer' || initialTab === 'affiliates' || initialTab === 'developer')) {
      return 'vendor-stock';
    }
    if (initialTab) return initialTab;
    if (isVendor && !accountLocked) return 'vendor-stock';
    return 'profile';
  }, [initialTab, isVendor, accountLocked]);

  const [activeTab, setActiveTab] = useState(() => {
    if (accountLocked) return 'profile';
    return resolveDefaultTab();
  });
  const [profileDirty, setProfileDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState(null);
  const [leavingSaving, setLeavingSaving] = useState(false);
  const profileActionsRef = useRef(null);
  const unsavedDialogRef = useRef(null);

  const handleRegisterProfileActions = useCallback((actions) => {
    profileActionsRef.current = actions;
  }, []);

  const handleSelectTab = useCallback((tabName) => {
    if (activeTab === 'profile' && tabName !== 'profile' && profileDirty) {
      setPendingTab(tabName);
      return;
    }
    userSwitchedTabRef.current = true;
    setActiveTab(tabName);
  }, [activeTab, profileDirty]);

  useEffect(() => {
    const dialog = unsavedDialogRef.current;
    if (!dialog) return;
    if (pendingTab) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [pendingTab]);

  const handleDiscardAndLeave = useCallback(() => {
    if (!pendingTab || leavingSaving) return;
    const nextTab = pendingTab;
    profileActionsRef.current?.discard?.();
    setProfileDirty(false);
    setPendingTab(null);
    userSwitchedTabRef.current = true;
    setActiveTab(nextTab);
  }, [pendingTab, leavingSaving]);

  const handleSaveAndLeave = useCallback(async () => {
    if (!pendingTab || leavingSaving) return;
    const nextTab = pendingTab;
    setLeavingSaving(true);
    try {
      const saved = await profileActionsRef.current?.save?.();
      if (saved) {
        setProfileDirty(false);
        setPendingTab(null);
        userSwitchedTabRef.current = true;
        setActiveTab(nextTab);
      } else {
        setPendingTab(null);
      }
    } finally {
      setLeavingSaving(false);
    }
  }, [pendingTab, leavingSaving]);

  const [orderSubTab, setOrderSubTab] = useState('history');
  const [historyFilter, setHistoryFilter] = useState('all'); // 'all' | 'dropship' | 'direct'

  useEffect(() => {
    if (accountLocked) {
      setActiveTab('profile');
      return;
    }
    if (initialTab) {
      userSwitchedTabRef.current = false;
      if (initialTab === 'upload' || initialTab === 'vendor-upload') {
        setActiveTab(isVendor ? 'vendor-upload' : 'orders');
      } else if (
        initialTab === 'stock' ||
        initialTab === 'vendor' ||
        initialTab === 'vendor-stock' ||
        initialTab === 'inventory' ||
        initialTab === 'stock-inventory'
      ) {
        setActiveTab(isVendor ? 'vendor-stock' : 'orders');
      } else if (isVendor && (initialTab === 'influencer' || initialTab === 'affiliates' || initialTab === 'developer')) {
        setActiveTab('vendor-stock');
      } else {
        setActiveTab(initialTab);
      }
      return;
    }

    // Default opening tab for seller account is stock inventory
    if (isVendor && !userSwitchedTabRef.current) {
      setActiveTab('vendor-stock');
    }
  }, [initialTab, isVendor, accountLocked]);

  const [addresses, setAddresses] = useState([]);
  const [addressLoading, setAddressLoading] = useState(false);
  const [showAddEditForm, setShowAddEditForm] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null);

  // Placed orders state
  const [placedOrders, setPlacedOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [copiedTrackingId, setCopiedTrackingId] = useState(null);
  const [orderViewMode, setOrderViewMode] = useState('ledger');
  const [expandedOrderId, setExpandedOrderId] = useState(null);

  // Default to cards view mode on mobile devices
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      setOrderViewMode('cards');
    }
  }, []);

  const copyCustomerTrackingLink = (orderRef) => {
    if (typeof window === 'undefined') return;
    const link = `${window.location.origin}/order-tracking/${encodeURIComponent(orderRef)}`;
    navigator.clipboard.writeText(link);
    setCopiedTrackingId(orderRef);
    setTimeout(() => setCopiedTrackingId(null), 2000);
  };

  // Influencer Program State
  const [influencerProfile, setInfluencerProfile] = useState(null);
  const [influencerLoading, setInfluencerLoading] = useState(false);
  const [influencerStats, setInfluencerStats] = useState({ clicks: 0, referrals: [] });
  const [copiedAffKey, setCopiedAffKey] = useState(null);
  const [copyAffStatus, setCopyAffStatus] = useState({ key: null, ok: true, text: '' });
  const affCopyTimerRef = useRef(null);
  const lastAffCopyMsgRef = useRef('');

  useEffect(() => {
    return () => {
      if (affCopyTimerRef.current) {
        clearTimeout(affCopyTimerRef.current);
      }
    };
  }, []);

  const copyAffiliateLink = async (key, url) => {
    if (!url || typeof window === 'undefined') return;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok && typeof document !== 'undefined') {
      const previousFocus = document.activeElement;
      const field = Object.assign(document.createElement('textarea'), { value: url });
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
      document.body.append(field);
      field.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      } finally {
        field.remove();
        previousFocus?.focus?.({ preventScroll: true });
      }
    }

    if (affCopyTimerRef.current) {
      clearTimeout(affCopyTimerRef.current);
    }
    let msg = ok ? 'Copied' : 'Copy failed';
    if (msg === lastAffCopyMsgRef.current) {
      msg += '\u00A0';
    }
    lastAffCopyMsgRef.current = msg;

    setCopiedAffKey(ok ? key : null);
    setCopyAffStatus({ key, ok, text: msg });
    affCopyTimerRef.current = setTimeout(() => {
      setCopiedAffKey(null);
      setCopyAffStatus({ key: null, ok: true, text: '' });
    }, 2000);
  };

  // Application Form State
  const [infFormCode, setInfFormCode] = useState('');
  const [infFormPayoutMethod, setInfFormPayoutMethod] = useState('upi');
  const [infFormUpiId, setInfFormUpiId] = useState('');
  const [infFormBankName, setInfFormBankName] = useState('');
  const [infFormAccountNo, setInfFormAccountNo] = useState('');
  const [infFormIfsc, setInfFormIfsc] = useState('');
  const [infFormSubmitting, setInfFormSubmitting] = useState(false);
  const [infFormError, setInfFormError] = useState('');

  const fetchInfluencerData = async () => {
    if (!user?.id || !isSupabaseConfigured) return;
    setInfluencerLoading(true);
    try {
      const stats = await fetchInfluencerStats(user.id);
      setInfluencerProfile(stats.profile);
      setInfluencerStats({
        clicks: stats.clicks,
        referrals: stats.referrals
      });
      // prefill referral code form with full name slug if empty
      if (!stats.profile && !infFormCode) {
        const name = buyerProfile?.full_name || buyerProfile?.business_name || '';
        if (name) {
          const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '');
          setInfFormCode(slug.toUpperCase().slice(0, 10));
        }
      }
    } catch (err) {
      console.error('Error loading influencer data:', err);
    } finally {
      setInfluencerLoading(false);
    }
  };

  const handleApplyInfluencer = async (e) => {
    e.preventDefault();
    if (!user?.id) return;
    if (!infFormCode || infFormCode.length < 3) {
      setInfFormError('Referral code must be at least 3 characters.');
      return;
    }
    setInfFormSubmitting(true);
    setInfFormError('');
    try {
      const paymentDetails = infFormPayoutMethod === 'upi' 
        ? { payout_method: 'upi', upi_id: infFormUpiId }
        : { payout_method: 'bank', bank_name: infFormBankName, account_number: infFormAccountNo, ifsc: infFormIfsc };

      const { data, error: applyErr } = await applyAsInfluencer(user.id, infFormCode, paymentDetails);
      if (applyErr) {
        setInfFormError(applyErr.message || 'Failed to submit application.');
      } else {
        await fetchInfluencerData();
      }
    } catch (err) {
      console.error('Apply influencer error:', err);
      setInfFormError(err.message || 'Error occurred while applying.');
    } finally {
      setInfFormSubmitting(false);
    }
  };

  // Address form fields
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formAddr1, setFormAddr1] = useState('');
  const [formAddr2, setFormAddr2] = useState('');
  const [formCity, setFormCity] = useState('');
  const [formState, setFormState] = useState('');
  const [formPincode, setFormPincode] = useState('');
  const [formCountry, setFormCountry] = useState('India');
  const [isDefault, setIsDefault] = useState(false);

  const normalizePincodeInput = (value) => {
    return String(value || '').replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 12);
  };

  const fetchAddresses = async () => {
    if (!user?.id || !isSupabaseConfigured) return;
    setAddressLoading(true);
    try {
      const { data, error } = await supabase
      .from('addresses')
      .select('*')
      .eq('user_id', user.id)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });
      if (error) throw error;
      setAddresses(data || []);
    } catch (err) {
      console.error('Error loading addresses:', err);
    } finally {
      setAddressLoading(false);
    }
  };

  const fetchPlacedOrders = async () => {
    if (!user?.id || !isSupabaseConfigured) return;
    setOrdersLoading(true);
    try {
      const queries = [
        supabase
          .from('orders')
          .select('*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)')
          .eq('user_id', user.id),
        supabase.from('inquiries').select('*').eq('user_id', user.id)
      ];

      try {
        queries.push(
          supabase
            .from('api_orders')
            .select('*')
            .eq('user_id', user.id)
        );
      } catch (e) {
        // Safe catch if api_orders is unavailable
      }

      const results = await Promise.allSettled(queries);
      const ordersRes = results[0]?.status === 'fulfilled' ? results[0].value : { data: [], error: results[0]?.reason };
      const inquiriesRes = results[1]?.status === 'fulfilled' ? results[1].value : { data: [], error: results[1]?.reason };
      const apiOrdersRes = results[2]?.status === 'fulfilled' ? results[2].value : { data: [], error: results[2]?.reason };

      const rawOrders = (ordersRes.data || []).map(o => ({ ...o, _sourceTable: 'orders' }));
      const rawInquiries = (inquiriesRes.data || []).map(i => ({ ...i, _sourceTable: 'inquiries' }));
      const rawApiOrders = (!apiOrdersRes?.error && apiOrdersRes?.data) ? apiOrdersRes.data.map(a => {
        let parsedItems = [];
        if (Array.isArray(a.items)) {
          parsedItems = a.items;
        } else if (typeof a.items === 'string') {
          try {
            parsedItems = JSON.parse(a.items);
          } catch (_) {
            parsedItems = [];
          }
        }

        let explicitSenderAddress = null;
        let parsedShippingFeeInr = 0;
        let parsedWholesaleInr = 0;
        let parsedTotalInr = 0;
        let parsedWeightKg = 0;
        let parsedCountryFromNotes = '';
        if (a.shipping_notes) {
          const addrMatch = a.shipping_notes.match(/\[Sender Address:\s*({[^}]+})\]/i);
          if (addrMatch) {
            try {
              explicitSenderAddress = JSON.parse(addrMatch[1]);
            } catch (_) {}
          }
          const intlMatch = a.shipping_notes.match(/International Shipping\s*\(([^,)]+)(?:,\s*([0-9.]+)\s*kg)?\):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
          if (intlMatch) {
            parsedCountryFromNotes = (intlMatch[1] || '').trim();
            if (intlMatch[2]) parsedWeightKg = Number(intlMatch[2]) || 0;
            if (intlMatch[3]) parsedShippingFeeInr = Number(intlMatch[3].replace(/,/g, '')) || 0;
          }
          const subMatch = a.shipping_notes.match(/Wholesale (?:Subtotal|Due):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
          if (subMatch) parsedWholesaleInr = Number(subMatch[1].replace(/,/g, '')) || 0;
          const totMatch = a.shipping_notes.match(/Total Payable \(INR\):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
          if (totMatch) parsedTotalInr = Number(totMatch[1].replace(/,/g, '')) || 0;
        }

        const rawCountryCode = String(a.recipient_country_code || '').trim().toUpperCase();
        const rawCountryName = String(a.recipient_country || parsedCountryFromNotes || '').trim();
        const isInternational = Boolean(
          a.is_international ||
          (rawCountryCode && rawCountryCode !== 'IN') ||
          (rawCountryName && !/^(in|ind|india)$/i.test(rawCountryName))
        );
        const resolvedCountry = rawCountryName || (isInternational ? 'International Destination' : 'India');
        const resolvedCountryCode = rawCountryCode || (isInternational ? '' : 'IN');

        const computedItemsWholesale = parsedItems.reduce((sum, it) => {
          const wp = Number(it.wholesale_price || (it.selling_price && it.price && it.price < it.selling_price ? it.price : 0) || it.price || 0);
          return sum + wp * Math.max(1, parseInt(it.quantity || 1, 10));
        }, 0);
        const wholesaleSubtotalInr = Number(a.wholesale_subtotal_inr || 0) || parsedWholesaleInr || computedItemsWholesale;
        const shippingFeeInr = Number(a.shipping_fee_inr || 0) || parsedShippingFeeInr;
        const totalWholesaleInr = Number(a.total_wholesale_inr || 0) || parsedTotalInr || (wholesaleSubtotalInr + shippingFeeInr);
        const billedWeightKg = Number(a.billed_weight_kg || 0) || parsedWeightKg;

        const userDefaultAddr = addresses.find(ad => ad.is_default) || addresses[0] || null;
        const customDispatchAddr = buyerProfile?.qualification?.dispatch_address || null;

        const senderName = a.sender_name || customDispatchAddr?.name || customDispatchAddr?.full_name || userDefaultAddr?.full_name || buyerProfile?.business_name || buyerProfile?.full_name || 'Reseller';
        const senderPhone = a.sender_phone || customDispatchAddr?.phone || customDispatchAddr?.phone_number || userDefaultAddr?.phone_number || buyerProfile?.whatsapp || '';
        const senderLine1 = explicitSenderAddress?.address || customDispatchAddr?.address_line1 || userDefaultAddr?.address_line1 || '';
        const senderLine2 = explicitSenderAddress?.address_line2 || customDispatchAddr?.address_line2 || userDefaultAddr?.address_line2 || '';
        const fullSenderStreet = [senderLine1, senderLine2].filter(Boolean).join(', ');
        const senderCity = explicitSenderAddress?.city || customDispatchAddr?.city || userDefaultAddr?.city || buyerProfile?.city || '';
        const senderState = explicitSenderAddress?.state || customDispatchAddr?.state || userDefaultAddr?.state || buyerProfile?.state || '';
        const senderPincode = explicitSenderAddress?.pincode || customDispatchAddr?.pincode || userDefaultAddr?.pincode || buyerProfile?.pincode || '';

        return {
          ...a,
          _sourceTable: 'api_orders',
          is_dropship: true,
          is_international: isInternational,
          recipient_country: resolvedCountry,
          recipient_country_code: resolvedCountryCode,
          shipping_fee_inr: shippingFeeInr,
          wholesale_subtotal_inr: wholesaleSubtotalInr,
          total_wholesale_inr: totalWholesaleInr,
          billed_weight_kg: billedWeightKg,
          order_currency: String(a.order_currency || 'INR').trim().toUpperCase() || 'INR',
          customer_order_amount: Number(a.customer_order_amount || 0),
          customer_shipping_amount: Number(a.customer_shipping_amount || 0),
          customer_shipping_method: a.customer_shipping_method || null,
          total_amount: Number(a.total_amount || 0) > 0 ? Number(a.total_amount) : (totalWholesaleInr > 0 ? totalWholesaleInr : undefined),
          order_number: a.order_number || (a.reseller_order_id ? (String(a.reseller_order_id).startsWith('API-') ? a.reseller_order_id : `API-${a.reseller_order_id}`) : a.id),
          buyer_name: a.recipient_name || a.buyer_name,
          phone: a.recipient_phone || a.phone,
          email: a.recipient_email || a.email,
          pincode: a.recipient_pincode || a.pincode,
          dropship_sender_name: senderName,
          dropship_sender_phone: senderPhone,
          dropship_sender_address: fullSenderStreet,
          dropship_sender_city: senderCity,
          dropship_sender_state: senderState,
          dropship_sender_pincode: senderPincode,
          dropship_recipient_name: a.recipient_name,
          dropship_recipient_phone: a.recipient_phone,
          dropship_recipient_address: a.recipient_address,
          dropship_recipient_city: a.recipient_city,
          dropship_recipient_state: a.recipient_state,
          dropship_recipient_pincode: a.recipient_pincode,
          dropship_recipient_country: resolvedCountry,
          dropship_recipient_country_code: resolvedCountryCode,
          dropship_packing_preference: a.packing_preference,
          order_items: parsedItems,
          items: parsedItems,
          message: a.shipping_notes || a.message,
        };
      }) : [];

      const combined = [...rawOrders, ...rawInquiries, ...rawApiOrders];

      combined.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      setPlacedOrders(combined);
    } catch (err) {
      console.error('Error loading placed orders:', err);
    } finally {
      setOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'addresses' && user?.id) {
      fetchAddresses();
    } else if (activeTab === 'orders' && user?.id) {
      fetchPlacedOrders();
    } else if (activeTab === 'influencer' && user?.id) {
      fetchInfluencerData();
    }
  }, [activeTab, user?.id]);

  useEffect(() => {
    if (user?.id) {
      fetchAddresses();
      fetchPlacedOrders();
      fetchInfluencerData();
    }
  }, [user?.id]);

  const handleStartEdit = (addr) => {
    setEditingAddress(addr);
    setFormName(addr.full_name || '');
    setFormPhone(addr.phone_number || '');
    setFormAddr1(addr.address_line1 || '');
    setFormAddr2(addr.address_line2 || '');
    setFormCity(addr.city || '');
    setFormState(addr.state || '');
    setFormPincode(addr.pincode || '');
    setFormCountry(addr.country || 'India');
    setIsDefault(addr.is_default || false);
    setShowAddEditForm(true);
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    if (!user?.id || !isSupabaseConfigured) return;

    const addrData = {
      full_name: formName.trim(),
      phone_number: formPhone.trim(),
      address_line1: formAddr1.trim(),
      address_line2: formAddr2.trim() || null,
      city: formCity.trim(),
      state: formState.trim(),
      pincode: formPincode.trim(),
      country: formCountry.trim(),
      is_default: isDefault,
    };

    try {
      if (isDefault) {
        await supabase
          .from('addresses')
          .update({ is_default: false })
          .eq('user_id', user.id);
      }

      if (editingAddress) {
        const { error } = await supabase
          .from('addresses')
          .update(addrData)
          .eq('id', editingAddress.id)
          .eq('user_id', user.id);
        if (error) throw error;
      } else {
        const isFirst = addresses.length === 0;
        const { error } = await supabase
          .from('addresses')
          .insert({
            ...addrData,
            user_id: user.id,
            is_default: isDefault || isFirst,
          });
        if (error) throw error;
      }

      setShowAddEditForm(false);
      setEditingAddress(null);
      await fetchAddresses();
    } catch (err) {
      console.error('Failed to save address:', err);
      alert('Error saving address. Please try again.');
    }
  };

  const handleDeleteAddress = async (id) => {
    if (!confirm('Are you sure you want to delete this address?')) return;
    if (!isSupabaseConfigured || !user?.id) return;

    try {
      const target = addresses.find(a => a.id === id);
      const { error } = await supabase
        .from('addresses')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw error;

      if (target?.is_default && addresses.length > 1) {
        const remaining = addresses.filter(a => a.id !== id);
        await supabase
          .from('addresses')
          .update({ is_default: true })
          .eq('id', remaining[0].id)
          .eq('user_id', user.id);
      }

      await fetchAddresses();
    } catch (err) {
      console.error('Failed to delete address:', err);
      alert('Error deleting address.');
    }
  };

  const handleSetDefault = async (id) => {
    if (!user?.id || !isSupabaseConfigured) return;

    try {
      await supabase
        .from('addresses')
        .update({ is_default: false })
        .eq('user_id', user.id);

      const { error } = await supabase
        .from('addresses')
        .update({ is_default: true })
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw error;

      await fetchAddresses();
    } catch (err) {
      console.error('Failed to set default address:', err);
      alert('Error setting default address.');
    }
  };

  const hybridTotals = useMemo(() => {
    return calculateLocalizedHybridCartTotals(cartItems || [], priceAccess, currentCountry, exchangeRates);
  }, [cartItems, priceAccess, currentCountry, exchangeRates]);

  const subtotal = hybridTotals.subtotal;
  const discount = hybridTotals.discount;
  const total = hybridTotals.total;

  const groupedCartItems = useMemo(() => {
    const groups = new Map();

    (cartItems || []).forEach((item) => {
      const key = item.productGroupKey || item.product?.id || item.productId || item.product?.title || 'unknown';
      const group = groups.get(key) || {
        key,
        product: item.product,
        variant: item.variant,
        colorOptions: item.colorOptions || item.product?.colorOptions || [],
        items: [],
      };

      group.items.push(item);
      groups.set(key, group);
    });

    return Array.from(groups.values()).map((group) => {
      const activeItems = group.items.filter(
        (item) => item.selectedColorName && item.selectedColorName !== 'Select Color'
      );
      return {
        ...group,
        totalQuantity: group.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
        selectedColorsCount: activeItems.length,
      };
    });
  }, [cartItems]);

  const userInitials = (buyerProfile?.full_name || buyerProfile?.business_name || user?.email || 'U')
    .trim()
    .split(' ')
    .slice(0, 2)
    .map(w => w[0])
    .join('')
    .toUpperCase();

  const enquiriesList = useMemo(() => {
    return (placedOrders || []).filter(o => o._sourceTable === 'inquiries' || String(o.status || '').toLowerCase() === 'inquiry');
  }, [placedOrders]);


  const allPaidOrdersList = useMemo(() => {
    const EXCLUDED_STATUSES = ['draft'];
    return (placedOrders || []).filter(o => {
      if (o._sourceTable === 'inquiries' || String(o.status || '').toLowerCase() === 'inquiry') return false;
      const st = String(o.status || '').toLowerCase().trim();
      if (EXCLUDED_STATUSES.includes(st)) return false;
      return true;
    });
  }, [placedOrders]);

  const dropshipOrdersList = useMemo(() => {
    return allPaidOrdersList.filter(o => isOrderDropship(o));
  }, [allPaidOrdersList]);

  const directOrdersList = useMemo(() => {
    return allPaidOrdersList.filter(o => !isOrderDropship(o));
  }, [allPaidOrdersList]);

  const resolveOrderItemImage = useCallback((item) => {
    if (!item) return fallbackProductImage;
    if (item.thumbnail_url) return item.thumbnail_url;
    if (item.image) return item.image;
    if (item.image_url) return item.image_url;
    if (item.selectedColorImage) return item.selectedColorImage;

    const skuCode = String(item.variant_code || item.sku || item.product_id || item.id || '').trim().toLowerCase();
    const itemColor = String(item.color || '').trim().toLowerCase();

    if (Array.isArray(products) && products.length > 0) {
      const matched = products.find(p => {
        if (String(p.id).toLowerCase() === skuCode || String(p.code || '').toLowerCase() === skuCode) return true;
        if (p.variants?.some(v => String(v.code || '').toLowerCase() === skuCode)) return true;
        return false;
      });

      if (matched) {
        if (itemColor && matched.colorOptions) {
          const opt = matched.colorOptions.find(c => String(c.name || '').toLowerCase() === itemColor);
          if (opt?.image) return opt.image;
        }
        if (itemColor && matched.colorImages && matched.colorImages[itemColor]) {
          return matched.colorImages[itemColor];
        }
        return matched.images?.[0] || fallbackProductImage;
      }

      if (item.product_title || item.title) {
        const titleLower = String(item.product_title || item.title).trim().toLowerCase();
        const matchedByTitle = products.find(p => String(p.title || p.name || '').toLowerCase() === titleLower);
        if (matchedByTitle) {
          if (itemColor && matchedByTitle.colorOptions) {
            const opt = matchedByTitle.colorOptions.find(c => String(c.name || '').toLowerCase() === itemColor);
            if (opt?.image) return opt.image;
          }
          if (itemColor && matchedByTitle.colorImages && matchedByTitle.colorImages[itemColor]) {
            return matchedByTitle.colorImages[itemColor];
          }
          return matchedByTitle.images?.[0] || fallbackProductImage;
        }
      }
    }
    return fallbackProductImage;
  }, [products]);

  if (!user) {
    return (
      <section className="section empty-page">
        <LockKeyhole size={32} />
        <h1>Login to access your B2B account</h1>
        <p>Your orders, saved items, addresses and wholesale pricing tier stay linked to your buyer account.</p>
        <button className="primary-button" type="button" onClick={() => navigate ? navigate('signup') : (openAuth && openAuth())}>
          Sign In / Register
        </button>
      </section>
    );
  }

  return (
    <section className="account-page-minimal">
      {/* 1. MINIMAL HERO HEADER (COMMENTED OUT)
      <div className="account-hero-minimal">
        <div className="account-hero-left">
          <div className="account-avatar-minimal">
            <span>{userInitials}</span>
            <span className="account-avatar-online-dot" title="Active B2B Session" />
          </div>
          <div className="account-identity-block">
            <div className="account-name-row">
              <h1 className="account-user-name">
                {buyerProfile?.business_name || buyerProfile?.full_name || (userEmail ? userEmail.split('@')[0] : 'My Account')}
              </h1>
              {(isAdmin || isVendor) && (
                <div className="account-chips-row">
                  <span className="account-chip role">
                    {isAdmin ? 'Administrator' : 'Vendor Partner'}
                  </span>
                </div>
              )}
            </div>
            <div className="account-sub-meta">
              <span className="account-email-text">{user.email}</span>
              {buyerProfile?.city && (
                <>
                  <span className="account-meta-dot">•</span>
                  <span>{buyerProfile.city}</span>
                </>
              )}
              {buyerProfile?.pincode && (
                <>
                  <span className="account-meta-dot">•</span>
                  <span>PIN {buyerProfile.pincode}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="account-hero-actions-minimal">
          <button 
            type="button" 
            className="account-action-outline-btn"
            onClick={() => navigate('catalogue')}
          >
            <span>Browse Catalogue</span>
            <ArrowUpRight size={14} />
          </button>
          <button 
            type="button" 
            className="account-action-logout-btn"
            onClick={onSignOut}
            title="Log Out"
          >
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
      */}

      {/* 2. PROGRESSIVE PROFILE COMPLETION OR LOCKED NOTICE */}
      {!accountLocked && !profileCompletion.isComplete && activeTab !== 'profile' && (
        <ProfileCompletionCard
          completion={profileCompletion}
          primaryActionLabel="Complete Profile"
          onPrimaryAction={() => handleSelectTab('profile')}
        />
      )}

      {/* 3. MINIMAL TAB NAVIGATION */}
      <nav className="account-nav-bar" aria-label="Account Tabs">
        {isVendor && (
          <>
            <button 
              type="button" 
              className={`account-nav-item ${activeTab === 'vendor-stock' ? 'active' : ''} ${accountLocked ? 'locked' : ''}`}
              onClick={() => !accountLocked && handleSelectTab('vendor-stock')}
              disabled={accountLocked}
              title={accountLocked ? 'Account locked: Contact support to unlock' : undefined}
            >
              {accountLocked ? <Lock size={15} /> : <Boxes size={16} />}
              <span>Stock Inventory</span>
            </button>
            <button 
              type="button" 
              className={`account-nav-item ${activeTab === 'vendor-upload' ? 'active' : ''} ${accountLocked ? 'locked' : ''}`}
              onClick={() => !accountLocked && handleSelectTab('vendor-upload')}
              disabled={accountLocked}
              title={accountLocked ? 'Account locked: Contact support to unlock' : undefined}
            >
              {accountLocked ? <Lock size={15} /> : <Upload size={16} />}
              <span>Upload Design</span>
            </button>
          </>
        )}
        <button 
          type="button" 
          className={`account-nav-item ${activeTab === 'profile' ? 'active' : ''}`}
          onClick={() => handleSelectTab('profile')}
        >
          <User size={16} />
          <span>Profile</span>
        </button>
        <button 
          type="button" 
          className={`account-nav-item ${activeTab === 'orders' ? 'active' : ''} ${accountLocked ? 'locked' : ''}`}
          onClick={() => !accountLocked && handleSelectTab('orders')}
          disabled={accountLocked}
          title={accountLocked ? 'Account locked: Contact support to unlock' : undefined}
        >
          {accountLocked ? <Lock size={15} /> : <ClipboardList size={16} />}
          <span>Orders</span>
          {allPaidOrdersList.length > 0 && <span className="nav-count">{allPaidOrdersList.length}</span>}
        </button>
        <button 
          type="button" 
          className={`account-nav-item ${activeTab === 'addresses' ? 'active' : ''} ${accountLocked ? 'locked' : ''}`}
          onClick={() => !accountLocked && handleSelectTab('addresses')}
          disabled={accountLocked}
          title={accountLocked ? 'Account locked: Contact support to unlock' : undefined}
        >
          {accountLocked ? <Lock size={15} /> : <MapPin size={16} />}
          <span>Addresses</span>
          {addresses.length > 0 && <span className="nav-count">{addresses.length}</span>}
        </button>
        {/* <button 
          type="button" 
          className={`account-nav-item ${activeTab === 'reseller' ? 'active' : ''}`}
          onClick={() => setActiveTab('reseller')}
        >
          <Globe size={16} />
          <span>Build Your Own Website</span>
        </button> */}
        {!isVendor && (
          <button 
            type="button" 
            className={`account-nav-item ${activeTab === 'influencer' ? 'active' : ''} ${accountLocked ? 'locked' : ''}`}
            onClick={() => !accountLocked && handleSelectTab('influencer')}
            disabled={accountLocked}
            title={accountLocked ? 'Account locked: Contact support to unlock' : undefined}
          >
            {accountLocked ? <Lock size={15} /> : <UserRound size={16} />}
            <span>Affiliates</span>
          </button>
        )}
        {!isVendor && (
          <button 
            type="button" 
            className={`account-nav-item ${activeTab === 'developer' ? 'active' : ''} ${accountLocked ? 'locked' : ''}`}
            onClick={() => !accountLocked && handleSelectTab('developer')}
            disabled={accountLocked}
            title={accountLocked ? 'Account locked: Contact support to unlock' : undefined}
          >
            {accountLocked ? <Lock size={15} /> : <Code2 size={16} />}
            <span>Developer API</span>
          </button>
        )}
        {isVendor && (
          <a
            href="/supplier-terms-conditions"
            target="_blank"
            rel="noopener noreferrer"
            className="account-nav-item"
            style={{ marginLeft: 'auto', textDecoration: 'none' }}
          >
            <FileText size={16} />
            <span>Terms &amp; Conditions</span>
            <ExternalLink size={13} />
          </a>
        )}
      </nav>

      {/* 4. ACTIVE TAB CONTENT */}
      <div className="account-tab-content-area">
        {/* PROFILE TAB */}
        {activeTab === 'profile' && (
          <div className="account-panel-minimal panel-transparent">
            <UserProfileTab
              user={user}
              buyerProfile={buyerProfile}
              setBuyerProfile={setBuyerProfile}
              setUser={setUser}
              onDirtyChange={setProfileDirty}
              registerActions={handleRegisterProfileActions}
            />
          </div>
        )}

        {/* ORDERS TAB */}
        {activeTab === 'orders' && (
          <div className="account-panel-minimal panel-transparent">
            <div className="account-section-header">
              <div className="account-order-subtabs">
                <button
                  type="button"
                  className={`account-order-subtab-btn ${orderSubTab === 'history' ? 'active' : ''}`}
                  onClick={() => setOrderSubTab('history')}
                >
                  Order History {allPaidOrdersList.length > 0 && <span className="subtab-badge">({allPaidOrdersList.length})</span>}
                </button>
                <button
                  type="button"
                  className={`account-order-subtab-btn ${orderSubTab === 'pending' ? 'active' : ''}`}
                  onClick={() => setOrderSubTab('pending')}
                >
                  Pending Order {(cartItems?.length || 0) > 0 && (
                    <span className="subtab-badge">({cartItems.length})</span>
                  )}
                </button>
                <button
                  type="button"
                  className={`account-order-subtab-btn ${orderSubTab === 'enquiry' ? 'active' : ''}`}
                  onClick={() => setOrderSubTab('enquiry')}
                >
                  Enquiry {enquiriesList.length > 0 && <span className="subtab-badge">({enquiriesList.length})</span>}
                </button>
              </div>
            </div>

            {orderSubTab === 'pending' ? (
              <div className="pending-orders-section">
                {/* 1. DRAFT SOURCING CART ITEMS */}
                {cartItems && cartItems.length > 0 && (
                  <div className="draft-cart-container">
                    <div className="draft-cart-groups-stack">
                      {groupedCartItems.map((group) => {
                        const hybridInfo = hybridTotals.productPricing?.[group.product?.id];
                        const isUnder999 = String(group.product?.category || '').toLowerCase() === 'under 999';

                        return (
                          <div className="draft-cart-group-card" key={group.key}>
                            {/* Product Header */}
                            <div className="draft-cart-group-header">
                              <div className="draft-cart-group-main">
                                {(() => {
                                  const raw = group.items[0]?.selectedColorImage || group.product?.images?.[0] || fallbackProductImage;
                                  return (
                                    <img 
                                      src={getOptimizedImageUrl(raw, 'thumbnail')} 
                                      alt={group.product?.title} 
                                      className="draft-cart-group-thumb"
                                      loading="lazy" 
                                      onError={(e) => {
                                        const fallback = getOriginalImageUrl(raw);
                                        if (e.currentTarget.src !== fallback && fallback) {
                                          e.currentTarget.src = fallback;
                                        } else {
                                          e.currentTarget.src = fallbackProductImage;
                                        }
                                      }}
                                    />
                                  );
                                })()}
                                <div className="draft-cart-group-meta">
                                  <h4 className="draft-cart-group-title">{group.product?.title || 'Product'}</h4>
                                  <div className="draft-cart-group-sub">
                                    <span className="draft-cart-code">Code: {group.variant?.code || group.product?.code || '—'}</span>
                                    <span className="account-meta-dot">•</span>
                                    <span>{group.items.length} {group.items.length === 1 ? 'Color' : 'Colors'} ({group.totalQuantity} pcs)</span>
                                  </div>
                                </div>
                              </div>

                              {!isUnder999 && hybridInfo && hybridInfo.setSize > 1 && (
                                <div className="draft-cart-tier-badge">
                                  {hybridInfo.completeSets > 0 && hybridInfo.extraPieces === 0 ? (
                                    <span className="tier-pill tier-pill-wholesale">
                                      {hybridInfo.completeSets} Full Set{hybridInfo.completeSets > 1 ? 's' : ''} ({group.totalQuantity} pcs) · Wholesale Rate
                                    </span>
                                  ) : (
                                    <span className="tier-pill tier-pill-reseller">
                                      {group.totalQuantity} pcs · Single Piece Rate
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Color Variants Rows */}
                            <div className="draft-cart-variants-list">
                              {group.items.map((item) => {
                                const unitPrice =
                                  hybridInfo && group.totalQuantity >= hybridInfo.setSize
                                    ? hybridInfo.wholesalePrice
                                    : hybridInfo?.resellerPrice || getLocalizedPrice(customerPrice(item.variant?.prices, priceAccess) || 0, currentCountry, exchangeRates).finalPrice;

                                return (
                                  <div className="draft-cart-variant-row" key={item.variantCode || `${item.productId}-${item.selectedColorName}`}>
                                    <div className="draft-cart-variant-left">
                                      {item.selectedColorImage && (
                                        <img 
                                          src={item.selectedColorImage} 
                                          alt={item.selectedColorName || 'Color'}
                                          className="draft-cart-variant-swatch"
                                          onError={(e) => { e.target.style.display = 'none'; }}
                                        />
                                      )}
                                      <div className="draft-cart-variant-label-group">
                                        <span className="draft-cart-variant-name">
                                          {item.selectedColorName || item.variant?.code || 'Selected Color'}
                                        </span>
                                        {priceAccess.canViewPrices && (
                                          <span className="draft-cart-unit-rate">
                                            {formatMoney(unitPrice, { currency: currentCountry?.currency })} / pc
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <div className="draft-cart-variant-right">
                                      <div className="draft-qty-picker">
                                        <button type="button" onClick={() => updateQuantity(item, item.quantity - 1)} aria-label="Decrease">−</button>
                                        <output>{item.quantity}</output>
                                        <button type="button" onClick={() => updateQuantity(item, item.quantity + 1)} aria-label="Increase">+</button>
                                      </div>

                                      <div className="draft-cart-variant-price">
                                        {priceAccess.canViewPrices ? (
                                          formatMoney(unitPrice * item.quantity, { currency: currentCountry?.currency })
                                        ) : (
                                          <span style={{ fontSize: '12px', color: '#6b7280' }}>Verified Only</span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="draft-cart-footer">
                      <div className="draft-cart-total-summary">
                        <span style={{ fontSize: '14px', color: '#6b7280' }}>Draft Subtotal:</span>
                        <strong style={{ fontSize: '20px', color: 'var(--ink)' }}>
                          {total != null ? formatMoney(total, { currency: currentCountry?.currency }) : priceNoticeForAccess(priceAccess)}
                        </strong>
                      </div>
                      <div className="draft-cart-actions">
                        <button type="button" className="secondary-button" onClick={() => navigate('catalogue')}>
                          Add More Products
                        </button>
                        <button type="button" className="primary-button" onClick={() => navigate('checkout')}>
                          Proceed to Checkout →
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* EMPTY STATE IF CART IS EMPTY */}
                {(!cartItems || cartItems.length === 0) && (
                  <div className="account-empty-state">
                    <ShoppingBag size={36} strokeWidth={1.5} />
                    <h3 className="account-empty-title">No pending cart items</h3>
                    <p className="account-empty-desc">Explore the wholesale catalogue to select sarees and add them to your draft order.</p>
                    <button type="button" className="primary-button" onClick={() => navigate('catalogue')}>
                      Browse Wholesale Catalogue
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="placed-orders-container">
                {ordersLoading ? (
                  <p style={{ textAlign: 'center', padding: '36px', color: '#6b7280' }}>Loading orders...</p>
                ) : (
                  (() => {
                    const currentList = orderSubTab === 'enquiry'
                      ? enquiriesList
                      : historyFilter === 'dropship'
                        ? dropshipOrdersList
                        : historyFilter === 'direct'
                          ? directOrdersList
                          : allPaidOrdersList;

                    return (
                      <>
                        {orderSubTab === 'history' && allPaidOrdersList.length > 0 && (
                          <div className="account-orders-filter-bar">
                            <div className="account-segmented-pills">
                              <button
                                type="button"
                                className={`segmented-pill ${historyFilter === 'all' ? 'active' : ''}`}
                                onClick={() => setHistoryFilter('all')}
                              >
                                All Orders ({allPaidOrdersList.length})
                              </button>
                              <button
                                type="button"
                                className={`segmented-pill ${historyFilter === 'dropship' ? 'active' : ''}`}
                                onClick={() => setHistoryFilter('dropship')}
                              >
                                Dropship ({dropshipOrdersList.length})
                              </button>
                              <button
                                type="button"
                                className={`segmented-pill ${historyFilter === 'direct' ? 'active' : ''}`}
                                onClick={() => setHistoryFilter('direct')}
                              >
                                Direct Orders ({directOrdersList.length})
                              </button>
                            </div>

                            <div className="account-orders-view-toggle">
                              <button
                                type="button"
                                className={`view-toggle-pill ${orderViewMode === 'ledger' ? 'active' : ''}`}
                                onClick={() => setOrderViewMode('ledger')}
                                title="Modern B2B Order Ledger"
                              >
                                <List size={13} />
                                <span>Ledger</span>
                              </button>
                              <button
                                type="button"
                                className={`view-toggle-pill ${orderViewMode === 'cards' ? 'active' : ''}`}
                                onClick={() => setOrderViewMode('cards')}
                                title="2-Column Balanced Card Grid"
                              >
                                <LayoutGrid size={13} />
                                <span>Cards</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {currentList.length === 0 ? (
                          <div className="account-empty-state">
                            <ClipboardList size={36} strokeWidth={1.5} />
                            <h3 className="account-empty-title">
                              {orderSubTab === 'enquiry'
                                ? 'No inquiries yet'
                                : historyFilter === 'dropship'
                                  ? 'No dropshipping orders found'
                                  : historyFilter === 'direct'
                                    ? 'No direct orders found'
                                    : 'No orders yet'}
                            </h3>
                            <p className="account-empty-desc">
                              {orderSubTab === 'enquiry'
                                ? 'Once you submit a wholesale or custom sourcing inquiry, your live updates will appear here.'
                                : historyFilter === 'dropship'
                                  ? 'You have not placed any dropship orders matching this filter.'
                                  : historyFilter === 'direct'
                                    ? 'You have not placed any direct wholesale orders matching this filter.'
                                    : 'Your placed direct wholesale orders and live tracking updates will appear here.'}
                            </p>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '14px' }}>
                              {orderSubTab === 'history' && historyFilter !== 'all' && (
                                <button type="button" className="secondary-button" onClick={() => setHistoryFilter('all')}>
                                  View All Orders ({allPaidOrdersList.length}) →
                                </button>
                              )}
                              <button type="button" className="primary-button" onClick={() => navigate('catalogue')}>
                                Browse Wholesale Catalogue
                              </button>
                            </div>
                          </div>
                        ) : orderViewMode === 'ledger' ? (
                          /* ─────────────────────────────────────────────────────────────
                             APPROACH 1: B2B ORDER LEDGER TABLE
                             Distributes information across 6 structured columns,
                             perfectly balancing wide displays without empty voids.
                             ───────────────────────────────────────────────────────────── */
                          <div className="account-orders-ledger">
                            <div className="orders-ledger-header">
                              <div className="ledger-th col-order">Order Reference</div>
                              <div className="ledger-th col-product">Products</div>
                              <div className="ledger-th col-routing">Fulfillment & Delivery</div>
                              <div className="ledger-th col-total">Total</div>
                              <div className="ledger-th col-status">Status</div>
                              <div className="ledger-th col-actions">Actions</div>
                            </div>

                            <div className="orders-ledger-body">
                              {currentList.map((order) => {
                                const orderDate = new Date(order.created_at).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric'
                                });
                                const statusStyle = getStatusBadgeStyle(order.status);
                                const deliveryAddr = Array.isArray(order.order_delivery_addresses) ? order.order_delivery_addresses[0] : order.order_delivery_addresses;
                                const dropshipSender = Array.isArray(order.order_dropship_senders) ? order.order_dropship_senders[0] : order.order_dropship_senders;
                                const orderItemsList = (Array.isArray(order.order_items) && order.order_items.length > 0)
                                  ? order.order_items
                                  : (Array.isArray(order.items) ? order.items : []);

                                const intlMeta = getOrderIntlMetadata(order);
                                const orderTotal = intlMeta.totalWholesaleInr > 0
                                  ? intlMeta.totalWholesaleInr
                                  : ((order.total_amount !== undefined && order.total_amount !== null && Number(order.total_amount) > 0)
                                      ? Number(order.total_amount)
                                      : (orderItemsList.length > 0
                                        ? orderItemsList.reduce((sum, it) => sum + (Number(it.unit_price ?? it.price) || 0) * (Number(it.quantity) || 1), 0)
                                        : 0));
                                const isDropshipOrder = isOrderDropship(order);
                                const displayRef = order.order_number || order.id;
                                const senderName = dropshipSender?.sender_name || order.dropship_sender_name || order.sender_name || order.business_name || 'Reseller';
                                const senderPhone = dropshipSender?.sender_phone || order.dropship_sender_phone || order.sender_phone || '';
                                const recipientName = deliveryAddr?.recipient_name || order.dropship_recipient_name || order.recipient_name || order.buyer_name || 'Customer';
                                const recipientPhone = deliveryAddr?.phone || order.dropship_recipient_phone || order.recipient_phone || '';
                                const recipientCity = deliveryAddr?.city || order.dropship_recipient_city || order.recipient_city || '';
                                const recipientPincode = deliveryAddr?.pincode || order.dropship_recipient_pincode || order.recipient_pincode || '';
                                const recipientAddress = deliveryAddr?.address_line1 || deliveryAddr?.address || order.dropship_recipient_address || '';

                                const primaryItem = orderItemsList[0] || {};
                                const primaryThumb = resolveOrderItemImage(primaryItem);
                                const isExpanded = expandedOrderId === order.id;

                                return (
                                  <div key={order.id} className={`orders-ledger-item-wrap ${isExpanded ? 'is-expanded' : ''}`}>
                                    <div className={`orders-ledger-row ${isDropshipOrder ? 'is-dropship' : ''}`}>
                                      {/* COL 1: ORDER REF */}
                                      <div className="ledger-td col-order">
                                        <span className="order-ref-code" title={displayRef}>
                                          #{displayRef}
                                        </span>
                                        <div className="order-ref-meta-row">
                                          <span className="order-date-text">{orderDate}</span>
                                          <span className="order-ref-dot">·</span>
                                          <span className="order-type-text">
                                            {isDropshipOrder ? 'Dropship' : 'Direct Wholesale'}
                                          </span>
                                          {intlMeta.isInternational && (
                                            <span
                                              className="order-badge-dropship"
                                              style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '1px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', marginLeft: '4px' }}
                                            >
                                              INTERNATIONAL
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      {/* COL 2: PRODUCTS */}
                                      <div className="ledger-td col-product">
                                        <div className="ledger-product-cell">
                                          <img
                                            src={getOptimizedImageUrl(primaryThumb, 'thumbnail')}
                                            alt={primaryItem?.product_title || primaryItem?.title || 'Saree'}
                                            className="order-item-thumb"
                                            loading="lazy"
                                            onError={(e) => {
                                              const fallback = getOriginalImageUrl(primaryThumb);
                                              if (e.currentTarget.src !== fallback && fallback) {
                                                e.currentTarget.src = fallback;
                                              } else {
                                                e.currentTarget.src = fallbackProductImage;
                                              }
                                            }}
                                          />
                                          <div className="order-item-details">
                                            <span className="order-item-title" title={primaryItem?.product_title || primaryItem?.title || 'Banarasi Saree'}>
                                              {primaryItem?.product_title || primaryItem?.title || 'Banarasi Saree'}
                                            </span>
                                            <div className="order-item-meta-pills">
                                              {primaryItem?.color && <span className="order-item-pill">{primaryItem.color}</span>}
                                              <span className="order-item-pill">Qty {primaryItem?.quantity || 1}</span>
                                              {(primaryItem?.sku || primaryItem?.variant_code) && (
                                                <span className="order-item-sku">#{primaryItem.sku || primaryItem.variant_code}</span>
                                              )}
                                              {orderItemsList.length > 1 && (
                                                <button
                                                  type="button"
                                                  className="order-more-items-pill"
                                                  onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                                                >
                                                  +{orderItemsList.length - 1} more
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      </div>

                                      {/* COL 3: ROUTING & DELIVERY */}
                                      <div className="ledger-td col-routing">
                                        <div className="ledger-routing-block">
                                          <div className="routing-line">
                                            <span className="routing-role-label">To:</span>
                                            <span className="routing-name">{recipientName}</span>
                                            <span className="routing-sub">
                                              {[recipientCity, recipientPincode, intlMeta.countryDisplay].filter(Boolean).join(' · ')}
                                            </span>
                                          </div>
                                          {isDropshipOrder && (
                                            <div className="routing-line sender-line">
                                              <span className="routing-role-label">From:</span>
                                              <span className="routing-name">{senderName}</span>
                                              <span className="routing-sub">
                                                {[order.dropship_sender_city, order.dropship_sender_pincode].filter(Boolean).join(' - ')}
                                              </span>
                                            </div>
                                          )}
                                        </div>
                                      </div>

                                      {/* COL 4: TOTAL */}
                                      <div className="ledger-td col-total">
                                        <div className="ledger-total-info">
                                          <span className="ledger-total-label">Total</span>
                                          <span className="ledger-items-count">
                                            ({orderItemsList.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0)} items)
                                          </span>
                                        </div>
                                        <span className="ledger-total-value">
                                          {intlMeta.isAwaitingQuote
                                            ? 'Quote Pending'
                                            : (orderTotal > 0 ? formatMoney(orderTotal, { currency: intlMeta.billingCurrency, fractionDigits: intlMeta.billingFractionDigits }) : 'Price on request')}
                                        </span>
                                        {intlMeta.settlementCurrency && intlMeta.settlementCurrency !== intlMeta.billingCurrency && intlMeta.settlementAmount > 0 && (
                                          <span style={{ fontSize: '11px', color: '#475569', display: 'block' }}>
                                            PayPal: {formatMoney(intlMeta.settlementAmount, { currency: intlMeta.settlementCurrency, fractionDigits: intlMeta.settlementFractionDigits })}
                                          </span>
                                        )}
                                        {intlMeta.isInternational && intlMeta.isApiWholesale && (intlMeta.shippingFeeInr > 0 || intlMeta.billedWeightKg > 0 || intlMeta.isAwaitingQuote) && (
                                          <span style={{ fontSize: '11px', color: intlMeta.isAwaitingQuote ? '#c2410c' : '#475569', display: 'block' }}>
                                            {intlMeta.isAwaitingQuote
                                              ? `${intlMeta.wholesaleSubtotalInr > 0 ? `Items ${formatMoney(intlMeta.wholesaleSubtotalInr, { currency: 'INR' })} · ` : ''}Ship Quote Pending`
                                              : `Ship ${formatMoney(intlMeta.shippingFeeInr, { currency: 'INR' })}${intlMeta.billedWeightKg > 0 ? ` · ${intlMeta.billedWeightKg} kg` : ''}`}
                                          </span>
                                        )}
                                      </div>

                                      {/* COL 5: STATUS */}
                                      <div className="ledger-td col-status">
                                        <span className="order-status-pill" style={statusStyle}>
                                          <span className="status-dot" />
                                          {formatOrderStatusLabel(order)}
                                        </span>
                                      </div>

                                      {/* COL 6: ACTIONS */}
                                      <div className="ledger-td col-actions">
                                        <div className="ledger-actions-group">
                                          {isDropshipOrder && (
                                            <button
                                              type="button"
                                              className="order-copy-link-btn"
                                              onClick={() => copyCustomerTrackingLink(displayRef)}
                                              title="Copy tracking link for your customer"
                                            >
                                              {copiedTrackingId === displayRef ? (
                                                <>
                                                  <Check size={13} style={{ color: '#059669' }} />
                                                  <span style={{ color: '#059669' }}>Copied</span>
                                                </>
                                              ) : (
                                                <>
                                                  <Share2 size={13} />
                                                  <span>Customer Link</span>
                                                </>
                                              )}
                                            </button>
                                          )}
                                          <button 
                                            type="button" 
                                            className="order-track-btn"
                                            onClick={() => navigate('order-tracking', displayRef)}
                                          >
                                            <span>Track Order</span>
                                            <ArrowUpRight size={13} />
                                          </button>
                                          <button
                                            type="button"
                                            className="order-expand-toggle-btn"
                                            onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                                            title={isExpanded ? 'Collapse details' : 'Expand full details'}
                                          >
                                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                          </button>
                                        </div>
                                      </div>
                                    </div>

                                    {/* EXPANDED ACCORDION DRAWER */}
                                    {isExpanded && (
                                      <div className="orders-ledger-expand-panel">
                                        <div className="expand-panel-grid">
                                          <div className="expand-panel-col">
                                            <h4 className="expand-col-heading">Delivery Address</h4>
                                            <p className="expand-addr-text">
                                              <strong>{recipientName}</strong><br />
                                              {recipientAddress && <>{recipientAddress}<br /></>}
                                              {[recipientCity, recipientPincode].filter(Boolean).join(' - ')}
                                              {intlMeta.countryDisplay && <>{(recipientCity || recipientPincode) ? ' · ' : ''}{intlMeta.countryDisplay}</>}
                                              {(recipientCity || recipientPincode || intlMeta.countryDisplay) && <br />}
                                              {recipientPhone && <>Phone: {recipientPhone}</>}
                                            </p>
                                          </div>
                                          {isDropshipOrder && (
                                            <div className="expand-panel-col">
                                              <h4 className="expand-col-heading">Sender (Ship From)</h4>
                                              <p className="expand-addr-text">
                                                <strong>{senderName}</strong><br />
                                                {order.dropship_sender_address && <>{order.dropship_sender_address}<br /></>}
                                                {[order.dropship_sender_city, order.dropship_sender_pincode].filter(Boolean).join(' - ')}<br />
                                                {senderPhone && <>Phone: {senderPhone}</>}
                                              </p>
                                            </div>
                                          )}
                                          <div className="expand-panel-col">
                                            <h4 className="expand-col-heading">All Order Items ({orderItemsList.length})</h4>
                                            <div className="expand-items-list">
                                              {orderItemsList.map((it, iIdx) => {
                                                const itThumb = resolveOrderItemImage(it);
                                                return (
                                                  <div key={iIdx} className="expand-item-row">
                                                    <img
                                                      src={getOptimizedImageUrl(itThumb, 'thumbnail')}
                                                      alt={it.product_title || it.title || 'Saree'}
                                                      className="expand-item-thumb"
                                                      loading="lazy"
                                                    />
                                                    <div className="expand-item-info">
                                                      <span className="expand-item-title">{it.product_title || it.title || 'Banarasi Saree'}</span>
                                                      <span className="expand-item-meta">
                                                        {it.color ? `${it.color} · ` : ''}Qty {it.quantity || 1}
                                                        {(it.unit_price || it.price) ? ` · ${formatMoney(it.unit_price || it.price, { currency: intlMeta.billingCurrency, fractionDigits: intlMeta.billingFractionDigits })}` : ''}
                                                      </span>
                                                    </div>
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          /* ─────────────────────────────────────────────────────────────
                             APPROACH 2: 2-COLUMN BALANCED CARD GRID
                             Cards sit in a clean 2-column grid (~770px wide each)
                             rather than spanning across the full 1600px width.
                             ───────────────────────────────────────────────────────────── */
                          <div className="account-orders-grid">
                            {currentList.map((order) => {
                              const orderDate = new Date(order.created_at).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric'
                              });
                              const statusStyle = getStatusBadgeStyle(order.status);
                              const deliveryAddr = Array.isArray(order.order_delivery_addresses) ? order.order_delivery_addresses[0] : order.order_delivery_addresses;
                              const dropshipSender = Array.isArray(order.order_dropship_senders) ? order.order_dropship_senders[0] : order.order_dropship_senders;
                              const orderItemsList = (Array.isArray(order.order_items) && order.order_items.length > 0)
                                ? order.order_items
                                : (Array.isArray(order.items) ? order.items : []);

                              const intlMeta = getOrderIntlMetadata(order);
                              const orderTotal = intlMeta.totalWholesaleInr > 0
                                ? intlMeta.totalWholesaleInr
                                : ((order.total_amount !== undefined && order.total_amount !== null && Number(order.total_amount) > 0)
                                    ? Number(order.total_amount)
                                    : (orderItemsList.length > 0
                                      ? orderItemsList.reduce((sum, it) => sum + (Number(it.unit_price ?? it.price) || 0) * (Number(it.quantity) || 1), 0)
                                      : 0));
                              const isDropshipOrder = isOrderDropship(order);
                              const isExpanded = expandedOrderId === order.id;
                              const primaryItem = orderItemsList[0] || {};
                              const extraItems = orderItemsList.slice(1);
                              const displayRef = order.order_number || order.id;
                              const senderName = dropshipSender?.sender_name || order.dropship_sender_name || order.sender_name || order.business_name || 'Reseller';
                              const senderPhone = dropshipSender?.sender_phone || order.dropship_sender_phone || order.sender_phone || '';
                              const recipientName = deliveryAddr?.recipient_name || order.dropship_recipient_name || order.recipient_name || order.buyer_name || 'Customer';
                              const recipientPhone = deliveryAddr?.phone || order.dropship_recipient_phone || order.recipient_phone || '';
                              const recipientCity = deliveryAddr?.city || order.dropship_recipient_city || order.recipient_city || '';
                              const recipientPincode = deliveryAddr?.pincode || order.dropship_recipient_pincode || order.recipient_pincode || '';

                              return (
                                <div 
                                  key={order.id} 
                                  className={`account-minimal-order-card ${isDropshipOrder ? 'is-dropship' : ''}`}
                                >
                                  {/* TOP BAR */}
                                  <div className="order-card-top-bar">
                                    <div className="order-ref-group">
                                      <span className="order-ref-code" title={displayRef}>
                                        #{displayRef}
                                      </span>
                                      <div className="order-ref-meta-row">
                                        <span className="order-date-text">{orderDate}</span>
                                        <span className="order-ref-dot">·</span>
                                        <span className="order-type-text">
                                          {isDropshipOrder ? 'Dropship' : 'Direct Wholesale'}
                                        </span>
                                        {intlMeta.isInternational && (
                                          <span
                                            className="order-badge-dropship"
                                            style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '1px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', marginLeft: '4px' }}
                                          >
                                            INTERNATIONAL
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <span 
                                      className="order-status-pill"
                                      style={statusStyle}
                                    >
                                      <span className="status-dot" />
                                      {formatOrderStatusLabel(order)}
                                    </span>
                                  </div>

                                  {/* DROPSHIP SENDER & RECIPIENT - CLEAN FLAT TEXT, NO NESTED CARDS */}
                                  {isDropshipOrder && (
                                    <div className="order-delivery-flat-info">
                                      <div className="delivery-flat-line">
                                        <span className="delivery-flat-label">To:</span>
                                        <span className="delivery-flat-name">{recipientName}</span>
                                        <span className="delivery-flat-sub">
                                          {[recipientCity, recipientPincode, intlMeta.countryDisplay].filter(Boolean).join(' · ')}
                                          {recipientPhone ? ` · Ph: ${recipientPhone}` : ''}
                                        </span>
                                      </div>

                                      <div className="delivery-flat-line">
                                        <span className="delivery-flat-label">From:</span>
                                        <span className="delivery-flat-name">{senderName}</span>
                                        {order.dropship_sender_city && (
                                          <span className="delivery-flat-sub">· {[order.dropship_sender_city, order.dropship_sender_pincode].filter(Boolean).join(' - ')}</span>
                                        )}
                                      </div>
                                    </div>
                                  )}

                                  {/* ITEMS LIST (Minimal: 1st Item + Clean Toggle) */}
                                  <div className="order-items-list">
                                    {/* Primary Item */}
                                    <div className="order-item-row">
                                      <img
                                        src={getOptimizedImageUrl(resolveOrderItemImage(primaryItem), 'thumbnail')}
                                        alt={primaryItem.product_title || primaryItem.title || 'Saree'}
                                        className="order-item-thumb"
                                        loading="lazy"
                                        onError={(e) => {
                                          const fallback = getOriginalImageUrl(resolveOrderItemImage(primaryItem));
                                          if (e.currentTarget.src !== fallback && fallback) {
                                            e.currentTarget.src = fallback;
                                          } else {
                                            e.currentTarget.src = fallbackProductImage;
                                          }
                                        }}
                                      />
                                      <div className="order-item-details">
                                        <span className="order-item-title">
                                          {primaryItem.product_title || primaryItem.title || 'Banarasi Saree'}
                                        </span>
                                        <div className="order-item-meta-line">
                                          {primaryItem.color && <span className="order-item-meta-part">{primaryItem.color}</span>}
                                          {primaryItem.color && <span className="order-item-meta-dot">·</span>}
                                          <span className="order-item-meta-part">Qty {primaryItem.quantity || 1}</span>
                                          {(primaryItem.sku || primaryItem.variant_code) && (
                                            <>
                                              <span className="order-item-meta-dot">·</span>
                                              <span className="order-item-meta-sku">#{primaryItem.sku || primaryItem.variant_code}</span>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Extra Items when expanded */}
                                    {isExpanded && extraItems.map((item, idx) => {
                                      const itemThumb = resolveOrderItemImage(item);
                                      return (
                                        <div key={idx} className="order-item-row extra-item">
                                          <img
                                            src={getOptimizedImageUrl(itemThumb, 'thumbnail')}
                                            alt={item.product_title || item.title || 'Saree'}
                                            className="order-item-thumb"
                                            loading="lazy"
                                            onError={(e) => {
                                              const fallback = getOriginalImageUrl(itemThumb);
                                              if (e.currentTarget.src !== fallback && fallback) {
                                                e.currentTarget.src = fallback;
                                              } else {
                                                e.currentTarget.src = fallbackProductImage;
                                              }
                                            }}
                                          />
                                          <div className="order-item-details">
                                            <span className="order-item-title">
                                              {item.product_title || item.title || 'Banarasi Saree'}
                                            </span>
                                            <div className="order-item-meta-line">
                                              {item.color && <span className="order-item-meta-part">{item.color}</span>}
                                              {item.color && <span className="order-item-meta-dot">·</span>}
                                              <span className="order-item-meta-part">Qty {item.quantity || 1}</span>
                                              {(item.sku || item.variant_code) && (
                                                <>
                                                  <span className="order-item-meta-dot">·</span>
                                                  <span className="order-item-meta-sku">#{item.sku || item.variant_code}</span>
                                                </>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}

                                    {/* Multi-item Toggle - CLEAN FLAT LINK, NO NESTED CARD */}
                                    {extraItems.length > 0 && (
                                      <button
                                        type="button"
                                        className="order-card-expand-link"
                                        onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                                      >
                                        <span>{isExpanded ? 'Hide extra items' : `+${extraItems.length} more item${extraItems.length > 1 ? 's' : ''} in this order`}</span>
                                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                      </button>
                                    )}
                                  </div>

                                  {/* BOTTOM BAR */}
                                  <div className="order-card-bottom-bar">
                                    <div className="order-total-block">
                                      <span className="order-total-label">
                                        Total ({orderItemsList.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0)} items)
                                      </span>
                                      <span className="order-total-value">
                                        {intlMeta.isAwaitingQuote
                                          ? 'Quote Pending'
                                          : (orderTotal > 0 ? formatMoney(orderTotal, { currency: intlMeta.billingCurrency, fractionDigits: intlMeta.billingFractionDigits }) : 'Price on request')}
                                      </span>
                                      {intlMeta.settlementCurrency && intlMeta.settlementCurrency !== intlMeta.billingCurrency && intlMeta.settlementAmount > 0 && (
                                        <span style={{ fontSize: '11px', color: '#475569', display: 'block' }}>
                                          PayPal: {formatMoney(intlMeta.settlementAmount, { currency: intlMeta.settlementCurrency, fractionDigits: intlMeta.settlementFractionDigits })}
                                        </span>
                                      )}
                                      {intlMeta.isInternational && intlMeta.isApiWholesale && (intlMeta.shippingFeeInr > 0 || intlMeta.billedWeightKg > 0 || intlMeta.isAwaitingQuote) && (
                                        <span style={{ fontSize: '11px', color: intlMeta.isAwaitingQuote ? '#c2410c' : '#475569', display: 'block' }}>
                                          {intlMeta.isAwaitingQuote
                                            ? `${intlMeta.wholesaleSubtotalInr > 0 ? `Items ${formatMoney(intlMeta.wholesaleSubtotalInr, { currency: 'INR' })} · ` : ''}Ship Quote Pending`
                                            : `Ship ${formatMoney(intlMeta.shippingFeeInr, { currency: 'INR' })}${intlMeta.billedWeightKg > 0 ? ` · ${intlMeta.billedWeightKg} kg` : ''}`}
                                        </span>
                                      )}
                                    </div>

                                    <div className="order-card-actions">
                                      {isDropshipOrder && (
                                        <button
                                          type="button"
                                          className="order-copy-link-btn"
                                          onClick={() => copyCustomerTrackingLink(displayRef)}
                                          title="Copy tracking link for your customer"
                                        >
                                          {copiedTrackingId === displayRef ? (
                                            <>
                                              <Check size={13} style={{ color: '#059669' }} />
                                              <span style={{ color: '#059669' }}>Copied</span>
                                            </>
                                          ) : (
                                            <>
                                              <Share2 size={13} />
                                              <span>Customer Link</span>
                                            </>
                                          )}
                                        </button>
                                      )}
                                      <button 
                                        type="button" 
                                        className="order-track-btn"
                                        onClick={() => navigate('order-tracking', displayRef)}
                                      >
                                        <span>Track Order</span>
                                        <ArrowUpRight size={13} />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()
                )}
              </div>
            )}
          </div>
        )}

        {/* ADDRESSES TAB */}
        {activeTab === 'addresses' && (
          <div className="account-panel-minimal panel-transparent">
            <div className="account-section-header">
              <span className="account-section-title">
                <MapPin size={18} />
                <span>Delivery Addresses</span>
              </span>
              {!showAddEditForm && (
                <button 
                  type="button" 
                  className="account-action-outline-btn"
                  onClick={() => {
                    setEditingAddress(null);
                    setFormName('');
                    setFormPhone('');
                    setFormAddr1('');
                    setFormAddr2('');
                    setFormCity('');
                    setFormState('');
                    setFormPincode('');
                    setFormCountry('India');
                    setIsDefault(false);
                    setShowAddEditForm(true);
                  }}
                >
                  <Plus size={14} />
                  <span>Add Address</span>
                </button>
              )}
            </div>

            {showAddEditForm ? (
              <form onSubmit={handleSaveAddress} className="account-address-form-minimal">
                <h3 className="address-form-title">{editingAddress ? 'Edit Delivery Address' : 'Add New Delivery Address'}</h3>
                <div className="address-form-grid">
                  <label className="field-label">
                    Full Name *
                    <input 
                      type="text" 
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      required 
                    />
                  </label>
                  <label className="field-label">
                    Phone Number *
                    <input 
                      type="tel" 
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      required 
                    />
                  </label>
                  <label className="field-label full-width">
                    Address Line 1 *
                    <input 
                      type="text" 
                      value={formAddr1}
                      onChange={(e) => setFormAddr1(e.target.value)}
                      required 
                    />
                  </label>
                  <label className="field-label full-width">
                    Address Line 2 (Optional)
                    <input 
                      type="text" 
                      value={formAddr2}
                      onChange={(e) => setFormAddr2(e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    City *
                    <input 
                      type="text" 
                      value={formCity}
                      onChange={(e) => setFormCity(e.target.value)}
                      required 
                    />
                  </label>
                  <label className="field-label">
                    State *
                    <input 
                      type="text" 
                      value={formState}
                      onChange={(e) => setFormState(e.target.value)}
                      required 
                    />
                  </label>
                  <label className="field-label">
                    Postal / Pincode *
                    <input 
                      type="text" 
                      value={formPincode}
                      onChange={(e) => setFormPincode(normalizePincodeInput(e.target.value))}
                      placeholder="Postal / Pincode"
                      maxLength={12}
                      required 
                    />
                  </label>
                  <label className="field-label">
                    Country *
                    <input 
                      type="text" 
                      value={formCountry}
                      onChange={(e) => setFormCountry(e.target.value)}
                      required 
                    />
                  </label>
                </div>

                <label className="address-checkbox-label">
                  <input 
                    type="checkbox" 
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                    disabled={editingAddress?.is_default}
                  />
                  <span>Set as default delivery address</span>
                </label>

                <div className="form-actions-row">
                  <button type="submit" className="primary-button">
                    Save Address
                  </button>
                  <button 
                    type="button" 
                    className="secondary-button" 
                    onClick={() => setShowAddEditForm(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div>
                {addressLoading && <p style={{ textAlign: 'center', padding: '36px', color: '#6b7280' }}>Loading saved addresses...</p>}
                {!addressLoading && addresses.length === 0 && (
                  <div className="account-empty-state">
                    <MapPin size={36} strokeWidth={1.5} />
                    <h3 className="account-empty-title">No saved addresses</h3>
                    <p className="account-empty-desc">Add your dispatch and delivery addresses for quick one-click checkout.</p>
                    <button 
                      type="button" 
                      className="primary-button"
                      onClick={() => {
                        setEditingAddress(null);
                        setFormName('');
                        setFormPhone('');
                        setFormAddr1('');
                        setFormAddr2('');
                        setFormCity('');
                        setFormState('');
                        setFormPincode('');
                        setFormCountry('India');
                        setIsDefault(false);
                        setShowAddEditForm(true);
                      }}
                    >
                      Add Address
                    </button>
                  </div>
                )}
                {!addressLoading && (
                  <div className="account-addresses-grid-minimal">
                    {addresses.map((addr) => (
                      <div 
                        key={addr.id} 
                        className={`account-address-card-minimal ${addr.is_default ? 'is-default' : ''}`}
                      >
                        <div className="address-card-content">
                          <div className="address-card-top">
                            <h4 className="address-name">{addr.full_name}</h4>
                            {addr.is_default && (
                              <span className="address-default-badge">
                                <Check size={11} strokeWidth={2.5} />
                                <span>Default</span>
                              </span>
                            )}
                          </div>
                          
                          <div className="address-phone-pill">
                            <Phone size={12} strokeWidth={2} />
                            <span>{addr.phone_number}</span>
                          </div>

                          <div className="address-lines">
                            <p className="address-street">{addr.address_line1}{addr.address_line2 ? `, ${addr.address_line2}` : ''}</p>
                            <p className="address-location">{addr.city}, {addr.state} — <strong>{addr.pincode}</strong></p>
                            <p className="address-country">{addr.country || 'India'}</p>
                          </div>
                        </div>

                        <div className="address-card-actions-minimal">
                          <div className="address-actions-left">
                            <button 
                              type="button" 
                              className="address-action-chip"
                              onClick={() => handleStartEdit(addr)}
                            >
                              <Edit3 size={13} />
                              <span>Edit</span>
                            </button>
                            <button 
                              type="button" 
                              className="address-action-chip danger"
                              onClick={() => handleDeleteAddress(addr.id)}
                            >
                              <Trash2 size={13} />
                              <span>Delete</span>
                            </button>
                          </div>
                          {!addr.is_default && (
                            <button 
                              type="button" 
                              className="address-action-link default-action"
                              onClick={() => handleSetDefault(addr.id)}
                            >
                              Set Default
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* BUILD YOUR OWN WEBSITE */}
        {activeTab === 'reseller' && (
          <div className="account-panel-minimal panel-transparent">
            <div className="account-section-header">
              <span className="account-section-title">
                <Globe size={18} />
                <span>Build Your Own Website</span>
              </span>
              {priceAccess.resellerDashboardEnabled && (
                <button 
                  type="button" 
                  onClick={() => navigate('reseller-dashboard')}
                  className="account-action-outline-btn"
                >
                  <span>Fullscreen Dashboard</span>
                  <ArrowUpRight size={14} />
                </button>
              )}
            </div>
            {priceAccess.resellerDashboardEnabled ? (
              <ResellerTools user={user} buyerProfile={buyerProfile} navigate={navigate} />
            ) : (
              <ResellerUpgradeCard user={user} buyerProfile={buyerProfile} />
            )}
          </div>
        )}

        {/* AFFILIATES TAB */}
        {!isVendor && activeTab === 'influencer' && (
          <div className="account-panel-minimal panel-transparent">
            <div className="account-section-header">
              <span className="account-section-title">
                <UserRound size={18} />
                <span>Weave 365 Affiliate Partner Program</span>
              </span>
            </div>

            {influencerLoading ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: '#6b7280' }}>
                <RefreshCw size={24} className="spin" style={{ margin: '0 auto 10px' }} />
                <p>Loading partner dashboard...</p>
              </div>
            ) : !influencerProfile ? (
              /* Application Form */
              <div style={{ maxWidth: '580px', margin: '1rem auto' }}>
                <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--ink)', marginBottom: '6px', textAlign: 'center' }}>
                  Join the B2B Affiliate Partner Program
                </h2>
                <p style={{ fontSize: '13.5px', color: '#4b5563', marginBottom: '16px', lineHeight: '1.55', textAlign: 'center' }}>
                  Refer boutiques, retail stores, wholesalers &amp; export buyers directly to Varanasi looms and earn <strong>2%–10% tiered commissions</strong> (starting at <strong>5.0%</strong> for online catalog referrals).
                </p>

                <div style={{ background: '#ffffff', border: '1px solid var(--line)', borderRadius: '8px', padding: '14px 16px', marginBottom: '16px', display: 'grid', gap: '8px' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--ink)' }}>
                    B2B Tiered Commission Structure
                  </div>
                  <div style={{ display: 'grid', gap: '6px', fontSize: '12.5px', color: '#374151', lineHeight: '1.45' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderBottom: '1px dashed var(--line)', paddingBottom: '5px' }}>
                      <span><strong>Tier 1</strong> · Reseller &amp; Small Boutique Starter (Catalog checkouts)</span>
                      <strong style={{ color: 'var(--gold-dark)', whiteSpace: 'nowrap' }}>5% – 7% (5% start)</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderBottom: '1px dashed var(--line)', paddingBottom: '5px' }}>
                      <span><strong>Tier 2</strong> · Wholesale &amp; Retail Store Bulk (₹50k – ₹3L)</span>
                      <strong style={{ color: 'var(--gold-dark)', whiteSpace: 'nowrap' }}>3% – 5%</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderBottom: '1px dashed var(--line)', paddingBottom: '5px' }}>
                      <span><strong>Tier 3</strong> · Export, Private Label &amp; Custom Weaving POs (₹3L+)</span>
                      <strong style={{ color: 'var(--gold-dark)', whiteSpace: 'nowrap' }}>2% – 3%</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                      <span><strong>High-Volume Bonus</strong> · Verified monthly GMV &gt; ₹5,00,000</span>
                      <strong style={{ color: '#2e7d32', whiteSpace: 'nowrap' }}>+1% – 2% (10% cap)</strong>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleApplyInfluencer} aria-label="Affiliate partner application" style={{ display: 'grid', gap: '16px' }}>
                  <div style={{ background: '#fdfaf5', border: '1px solid #fef3c7', borderRadius: '8px', padding: '12px 14px', fontSize: '12px', color: '#78350f', display: 'flex', gap: '8px', alignItems: 'flex-start', lineHeight: '1.5' }}>
                    <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px', color: '#d97706' }} />
                    <div style={{ display: 'grid', gap: '4px' }}>
                      <div>
                        <strong>Commission &amp; Tracking Terms:</strong> Calculated on net product value after discounts/coupons, excluding GST, shipping, insurance, and customs. 30-day referral attribution; applications reviewed in 24–48 business hours.
                      </div>
                      <div>
                        <strong>Approval &amp; Monthly Settlement:</strong> Referrals move from Pending to Approved after buyer payment verification, delivery, and the 7-day post-delivery inspection &amp; defect-claim window. Manual monthly payouts run between the 1st–7th of the following month (₹2,000 minimum threshold) via UPI/NEFT/IMPS/RTGS (India) or SWIFT/Wise (export) with PAN/bank &amp; TDS 194H / GST compliance.
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="aff-referral-code" style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--ink)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                      Desired Referral Code *
                    </label>
                    <input
                      id="aff-referral-code"
                      name="referral_code"
                      type="text"
                      placeholder="e.g. VARANASI5"
                      value={infFormCode}
                      onChange={e => setInfFormCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      minLength={3}
                      required
                      aria-describedby="aff-code-help"
                      style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--line)', borderRadius: '6px', fontSize: '13.5px', outline: 'none' }}
                    />
                    <span id="aff-code-help" style={{ display: 'block', fontSize: '11.5px', color: '#6b7280', marginTop: '4px' }}>
                      Minimum 3 alphanumeric characters (uppercase letters &amp; numbers).
                    </span>
                  </div>

                  <div>
                    <span id="aff-payout-method-label" style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--ink)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '8px' }}>
                      Payout Method *
                    </span>
                    <div role="group" aria-labelledby="aff-payout-method-label" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <button
                        type="button"
                        aria-pressed={infFormPayoutMethod === 'upi'}
                        onClick={() => setInfFormPayoutMethod('upi')}
                        style={{
                          padding: '10px',
                          borderRadius: '6px',
                          border: infFormPayoutMethod === 'upi' ? '2px solid var(--gold-dark)' : '1px solid var(--line)',
                          background: infFormPayoutMethod === 'upi' ? 'rgba(183,134,70,0.06)' : '#ffffff',
                          cursor: 'pointer',
                          fontWeight: 700,
                          fontSize: '13px',
                          color: infFormPayoutMethod === 'upi' ? 'var(--gold-dark)' : 'var(--ink)'
                        }}
                      >
                        UPI ID (India)
                      </button>

                      <button
                        type="button"
                        aria-pressed={infFormPayoutMethod === 'bank'}
                        onClick={() => setInfFormPayoutMethod('bank')}
                        style={{
                          padding: '10px',
                          borderRadius: '6px',
                          border: infFormPayoutMethod === 'bank' ? '2px solid var(--gold-dark)' : '1px solid var(--line)',
                          background: infFormPayoutMethod === 'bank' ? 'rgba(183,134,70,0.06)' : '#ffffff',
                          cursor: 'pointer',
                          fontWeight: 700,
                          fontSize: '13px',
                          color: infFormPayoutMethod === 'bank' ? 'var(--gold-dark)' : 'var(--ink)'
                        }}
                      >
                        Bank / SWIFT / Wise
                      </button>
                    </div>
                  </div>

                  {infFormPayoutMethod === 'upi' ? (
                    <div>
                      <label htmlFor="aff-upi-id" style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--ink)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                        UPI ID *
                      </label>
                      <input
                        id="aff-upi-id"
                        name="upi_id"
                        type="text"
                        placeholder="yourname@bank"
                        value={infFormUpiId}
                        onChange={e => setInfFormUpiId(e.target.value)}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                        style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--line)', borderRadius: '6px', fontSize: '13px', outline: 'none' }}
                      />
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: '10px' }}>
                      <div>
                        <label htmlFor="aff-bank-name" style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--ink)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
                          Bank / Wise Institution Name *
                        </label>
                        <input
                          id="aff-bank-name"
                          name="bank_name"
                          type="text"
                          placeholder="Bank Name (e.g. HDFC Bank or Wise)"
                          value={infFormBankName}
                          onChange={e => setInfFormBankName(e.target.value)}
                          required
                          style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--line)', borderRadius: '6px', fontSize: '13px', outline: 'none' }}
                        />
                      </div>
                      <div>
                        <label htmlFor="aff-account-no" style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--ink)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
                          Account Number / IBAN *
                        </label>
                        <input
                          id="aff-account-no"
                          name="account_number"
                          type="text"
                          placeholder="Bank Account Number / IBAN"
                          value={infFormAccountNo}
                          onChange={e => setInfFormAccountNo(e.target.value)}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          required
                          style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--line)', borderRadius: '6px', fontSize: '13px', outline: 'none' }}
                        />
                      </div>
                      <div>
                        <label htmlFor="aff-ifsc-swift" style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--ink)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
                          IFSC / SWIFT Code *
                        </label>
                        <input
                          id="aff-ifsc-swift"
                          name="ifsc_or_swift"
                          type="text"
                          placeholder="11-digit IFSC (India) or SWIFT/BIC (Export)"
                          value={infFormIfsc}
                          onChange={e => setInfFormIfsc(e.target.value.toUpperCase())}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          required
                          style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--line)', borderRadius: '6px', fontSize: '13px', outline: 'none' }}
                        />
                      </div>
                    </div>
                  )}

                  {infFormError && (
                    <p role="alert" style={{ color: '#dc2626', fontSize: '12px', fontWeight: 600, textAlign: 'center' }}>{infFormError}</p>
                  )}

                  <button
                    type="submit"
                    className="primary-button"
                    disabled={infFormSubmitting}
                    style={{ width: '100%', padding: '10px', marginTop: '4px' }}
                  >
                    {infFormSubmitting ? 'Submitting…' : 'Submit Affiliate Application'}
                  </button>
                </form>
              </div>
            ) : !influencerProfile.is_approved ? (
              <div style={{ maxWidth: '500px', margin: '1rem auto', padding: '24px', border: '1px solid #fed7aa', borderRadius: '10px', background: '#fffdf7', textAlign: 'center' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#9a3412', marginBottom: '6px' }}>Application Under Review (24–48 Business Hours)</h3>
                <p style={{ fontSize: '13px', color: '#6b7280', lineHeight: '1.5' }}>
                  Your referral code <strong>{influencerProfile.referral_code}</strong> is being validated by our partner team. Once approved, your dashboard and deep-link tracking URLs will activate automatically.
                </p>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '20px' }}>
                <div className="affiliate-stats-row">
                  <div className="affiliate-stat-box">
                    <span className="affiliate-stat-label">Total Visitors</span>
                    <div className="affiliate-stat-value">{influencerStats.clicks}</div>
                    <span className="affiliate-stat-hint">Unique Clicks</span>
                  </div>
                  <div className="affiliate-stat-box">
                    <span className="affiliate-stat-label">Conversions</span>
                    <div className="affiliate-stat-value">{influencerStats.referrals.filter(r => r.status !== 'cancelled').length}</div>
                    <span className="affiliate-stat-hint">Orders &amp; Leads</span>
                  </div>
                  <div className="affiliate-stat-box">
                    <span className="affiliate-stat-label">Commission</span>
                    <div className="affiliate-stat-value">
                      {formatMoney(
                        influencerStats.referrals
                          .filter(r => r.status !== 'cancelled')
                          .reduce((sum, r) => sum + (Number(r.commission_amount) || 0), 0)
                      )}
                    </div>
                    <span className="affiliate-stat-hint">Base Rate: {influencerProfile.commission_percentage}% (2%–10% tiered)</span>
                  </div>
                  <div className="affiliate-stat-box">
                    <span className="affiliate-stat-label">Settled Payouts</span>
                    <div className="affiliate-stat-value" style={{ color: '#2e7d32' }}>
                      {formatMoney(
                        influencerStats.referrals
                          .filter(r => r.status === 'paid')
                          .reduce((sum, r) => sum + (Number(r.commission_amount) || 0), 0)
                      )}
                    </div>
                    <span className="affiliate-stat-hint">
                      Pending: {formatMoney(
                        influencerStats.referrals
                          .filter(r => r.status === 'pending')
                          .reduce((sum, r) => sum + (Number(r.commission_amount) || 0), 0)
                      )}
                    </span>
                  </div>
                </div>

                <div className="affiliate-share-box-minimal">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    <label htmlFor="aff-primary-share-link" style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--ink)' }}>
                      Your Unique Partner Link &amp; Quick-Copy Deep Links
                    </label>
                    <span style={{ fontSize: '12px', color: '#6b7280' }}>
                      30-day attribution · Monthly payout 1st–7th (₹2,000 min)
                    </span>
                  </div>
                  <div className="affiliate-share-input-row">
                    <input
                      id="aff-primary-share-link"
                      type="text"
                      readOnly
                      value={typeof window !== 'undefined' ? `${window.location.origin}/?ref=${influencerProfile.referral_code}` : `/?ref=${influencerProfile.referral_code}`}
                      className="affiliate-share-input"
                      onClick={e => e.target.select()}
                    />
                    <button
                      type="button"
                      className="primary-button"
                      aria-label="Copy primary partner referral link"
                      style={{ padding: '0 16px', whiteSpace: 'nowrap', fontSize: '12.5px', minHeight: '36px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      onClick={() => {
                        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.weave365.com';
                        void copyAffiliateLink('primary', `${origin}/?ref=${influencerProfile.referral_code}`);
                      }}
                    >
                      {copiedAffKey === 'primary' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      <span>{copiedAffKey === 'primary' ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    <span role="status" style={{ fontSize: '12px', fontWeight: 600, color: copyAffStatus.ok ? '#2e7d32' : '#dc2626', alignSelf: 'center', minWidth: copyAffStatus.key === 'primary' ? '52px' : '0' }}>
                      {copyAffStatus.key === 'primary' ? copyAffStatus.text : ''}
                    </span>
                  </div>

                  <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px dashed var(--line)', display: 'grid', gap: '8px' }}>
                    <span style={{ fontSize: '11.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#4b5563' }}>
                      Deep-Link Quick Copy
                    </span>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
                      {[
                        { key: 'home', label: 'Storefront Home', path: `/?ref=${influencerProfile.referral_code}` },
                        { key: 'sarees', label: 'Banarasi Sarees', path: `/sarees?ref=${influencerProfile.referral_code}` },
                        { key: 'bulk', label: 'Bulk Inquiry Desk', path: `/bulk-inquiry?ref=${influencerProfile.referral_code}` },
                        { key: 'whitelabel', label: 'White-Label Partner', path: `/white-label?ref=${influencerProfile.referral_code}` },
                      ].map((item) => {
                        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.weave365.com';
                        const fullUrl = `${origin}${item.path}`;
                        const isCopied = copiedAffKey === item.key;
                        return (
                          <div
                            key={item.key}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '8px',
                              padding: '8px 10px',
                              background: '#ffffff',
                              border: '1px solid var(--line)',
                              borderRadius: '6px',
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--ink)' }}>{item.label}</div>
                              <div style={{ fontSize: '11px', color: '#6b7280', fontFamily: 'ui-monospace, monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {item.path}
                              </div>
                            </div>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                              <button
                                type="button"
                                aria-label={`Copy ${item.label} referral link`}
                                onClick={() => void copyAffiliateLink(item.key, fullUrl)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '5px 10px',
                                  minHeight: '30px',
                                  borderRadius: '5px',
                                  border: '1px solid var(--line)',
                                  background: isCopied ? '#eafaf1' : '#f9fafb',
                                  color: isCopied ? '#2e7d32' : 'var(--ink)',
                                  fontSize: '11.5px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                {isCopied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                                <span>{isCopied ? 'Copied' : 'Copy'}</span>
                              </button>
                              <span
                                role="status"
                                style={
                                  copyAffStatus.key === item.key && !copyAffStatus.ok
                                    ? { fontSize: '11.5px', fontWeight: 600, color: '#dc2626' }
                                    : {
                                        position: 'absolute',
                                        clipPath: 'inset(50%)',
                                        overflow: 'hidden',
                                        width: '1px',
                                        height: '1px',
                                        margin: '-1px',
                                        padding: 0,
                                        border: 0,
                                        whiteSpace: 'nowrap',
                                      }
                                }
                              >
                                {copyAffStatus.key === item.key ? copyAffStatus.text : ''}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--ink)', display: 'block', marginBottom: '10px' }}>
                    Referred Conversion History
                  </span>
                  {influencerStats.referrals.length === 0 ? (
                    <p style={{ textAlign: 'center', padding: '24px', border: '1px dashed var(--line)', borderRadius: '8px', color: '#6b7280', fontSize: '13px' }}>
                      No referred orders yet. Share your partner link to start earning commissions.
                    </p>
                  ) : (
                    <div style={{ overflowX: 'auto', border: '1px solid var(--line)', borderRadius: '8px' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
                        <thead>
                          <tr style={{ background: '#f9fafb', borderBottom: '1px solid var(--line)' }}>
                            <th style={{ padding: '8px 12px' }}>Date</th>
                            <th style={{ padding: '8px 12px' }}>Reference</th>
                            <th style={{ padding: '8px 12px' }}>Buyer</th>
                            <th style={{ padding: '8px 12px' }}>Order Total</th>
                            <th style={{ padding: '8px 12px' }}>Commission</th>
                            <th style={{ padding: '8px 12px' }}>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {influencerStats.referrals.map(ref => (
                            <tr key={ref.id} style={{ borderBottom: '1px solid var(--line)' }}>
                              <td style={{ padding: '8px 12px' }}>{new Date(ref.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td>
                              <td style={{ padding: '8px 12px' }}><code>{ref.order_id || ref.inquiry_id || 'N/A'}</code></td>
                              <td style={{ padding: '8px 12px' }}>{ref.buyer_name || 'Buyer'}</td>
                              <td style={{ padding: '8px 12px', fontWeight: 600 }}>{formatMoney(ref.sale_amount)}</td>
                              <td style={{ padding: '8px 12px', fontWeight: 700, color: 'var(--gold-dark)' }}>{formatMoney(ref.commission_amount)}</td>
                              <td style={{ padding: '8px 12px' }}>
                                <span style={{ textTransform: 'uppercase', fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: ref.status === 'paid' ? '#eafaf1' : '#fff8e1', color: ref.status === 'paid' ? '#2e7d32' : '#b78646' }}>
                                  {ref.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STOCK TAB */}
        {activeTab === 'vendor-stock' && (
          <div className="account-panel-minimal panel-transparent">
            <VendorStockPanel
              user={user}
              buyerProfile={buyerProfile}
              products={products}
            />
          </div>
        )}

        {/* VENDOR PRODUCT UPLOAD TAB */}
        {activeTab === 'vendor-upload' && (
          <div className="account-panel-minimal panel-transparent">
            <SellerProductUpload
              user={user}
              buyerProfile={buyerProfile}
              catalogProducts={products}
            />
          </div>
        )}

        {/* DEVELOPER API TAB */}
        {!isVendor && activeTab === 'developer' && (
          <div className="account-panel-minimal panel-transparent">
            {isCustomer ? (
              <div className="account-empty-state" style={{ padding: '56px 20px', maxWidth: '480px', margin: '0 auto', textAlign: 'center' }}>
                <div style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  background: 'rgba(183, 134, 70, 0.08)',
                  border: '1px solid rgba(183, 134, 70, 0.22)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--gold-dark, #805d31)',
                  margin: '0 auto 12px'
                }}>
                  <Code2 size={22} strokeWidth={1.8} />
                </div>
                <h3 className="account-empty-title" style={{ fontSize: '1.125rem', fontWeight: 700, color: 'var(--ink, #1a1a1a)', margin: '0 0 8px' }}>
                  Developer API
                </h3>
                <p className="account-empty-desc" style={{ fontSize: '0.875rem', color: '#6b7280', margin: '0 0 20px', lineHeight: '1.6' }}>
                  Developer API keys, webhooks, and catalogue endpoints are available exclusively for Business & Reseller accounts.
                </p>
                <div style={{ display: 'inline-flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="primary-button"
                    style={{ padding: '10px 24px', fontSize: '0.875rem', borderRadius: '8px', fontWeight: 600 }}
                    onClick={() => handleSelectTab('profile')}
                  >
                    Switch to Business Account
                  </button>
                  <a
                    href={businessWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      fontSize: '0.75rem',
                      color: 'var(--gold-dark, #805d31)',
                      textDecoration: 'none',
                      fontWeight: 500,
                    }}
                  >
                    <span>Request upgrade on WhatsApp</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            ) : !isAdmin && !profileCompletion.isComplete ? (
              <div className="account-empty-state" style={{ padding: '56px 20px', maxWidth: '480px', margin: '0 auto', textAlign: 'center' }}>
                <div style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  background: 'rgba(183, 134, 70, 0.08)',
                  border: '1px solid rgba(183, 134, 70, 0.22)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--gold-dark, #805d31)',
                  margin: '0 auto 12px'
                }}>
                  <Lock size={22} strokeWidth={1.8} />
                </div>
                <h3 className="account-empty-title" style={{ fontSize: '1.125rem', fontWeight: 700, color: 'var(--ink, #1a1a1a)', margin: '0 0 8px' }}>
                  Complete Profile to Unlock Developer API
                </h3>
                <p className="account-empty-desc" style={{ fontSize: '0.875rem', color: '#6b7280', margin: '0 0 20px', lineHeight: '1.6' }}>
                  Finish your business profile ({profileCompletion.percentage}% complete) to generate API keys and access bulk catalogue endpoints.
                </p>
                <button
                  type="button"
                  className="primary-button"
                  style={{ padding: '10px 24px', fontSize: '0.875rem', borderRadius: '8px', fontWeight: 600 }}
                  onClick={() => {
                    if (navigate) navigate('account', null, null, { tab: 'profile' });
                    else handleSelectTab('profile');
                  }}
                >
                  Complete Profile ({profileCompletion.percentage}%)
                </button>
              </div>
            ) : (
              <DeveloperDashboard user={user} buyerProfile={buyerProfile} setBuyerProfile={setBuyerProfile} navigate={navigate} />
            )}
          </div>
        )}
      </div>

      <dialog
        ref={unsavedDialogRef}
        className="account-unsaved-dialog"
        aria-labelledby="account-unsaved-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!leavingSaving) setPendingTab(null);
        }}
      >
        <div className="account-unsaved-dialog-inner">
          <div className="account-unsaved-dialog-icon" aria-hidden="true">
            <AlertTriangle size={20} />
          </div>
          <h2 id="account-unsaved-dialog-title" className="account-unsaved-dialog-title">
            You have unsaved changes
          </h2>
          <p className="account-unsaved-dialog-desc">
            Your profile changes have not been saved yet. Save them before switching tabs or discard your edits.
          </p>
          <div className="account-unsaved-dialog-actions">
            <button
              type="button"
              className="account-unsaved-dialog-btn stay"
              autoFocus
              disabled={leavingSaving}
              onClick={() => setPendingTab(null)}
            >
              Stay
            </button>
            <button
              type="button"
              className="account-unsaved-dialog-btn discard"
              disabled={leavingSaving}
              onClick={handleDiscardAndLeave}
            >
              Discard &amp; Leave
            </button>
            <button
              type="button"
              className="account-unsaved-dialog-btn save"
              disabled={leavingSaving}
              onClick={handleSaveAndLeave}
            >
              {leavingSaving ? 'Saving...' : 'Save & Leave'}
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}

