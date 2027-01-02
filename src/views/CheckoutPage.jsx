/**
 * Dedicated Stripe-Inspired Checkout Page Component
 * Handles both Standard Shipping & White-Label Direct Dropshipping.
 */
import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  Truck,
  Package,
  ShieldCheck,
  CreditCard,
  Check,
  ShoppingBag,
  ArrowDown,
  AlertCircle,
  ArrowRight,
  Tag,
  X,
  Lock,
} from '../components/icons.jsx';
import { storeConfig } from '../config.js';
import { BUSINESS_FACTS } from '../data/businessFacts.js';
import { NEW_YEAR_OFFER, isOfferExpired } from '../features/new-year-offer/newYearOffer.config.js';
import {
  calculateLocalizedHybridCartTotals,
  customerPrice,
  formatMoney,
  getLocalizedPrice,
  roundCurrency,
  fallbackProductImage,
} from '../storefrontShared.jsx';
import { PAYPAL_SUPPORTED_CURRENCIES, PAYPAL_ZERO_DECIMAL_CURRENCIES } from '../constants/paypal.js';
import { useCountryCurrency } from '../store/useCountryCurrency.js';
import {
  trackAddPaymentInfo,
  trackAddShippingInfo,
  trackBeginCheckout,
  trackPurchase,
  trackWhatsAppClick,
} from '../utils/analytics.js';
import { ALL_EXISTING_COUNTRIES } from '../constants/allCountries.js';
import { DEFAULT_BASELINE_RATES } from '../constants/currencyRates.js';
import {
  calculateInternationalShippingQuotes,
  convertShippingInrToCurrency,
} from '../services/internationalShippingService.js';
import { getOptimizedImageUrl, getOriginalImageUrl } from '../utils/imageOptimizer.js';
import { calculatePartialCodBreakdown } from '../utils/codUtils.js';
import GoogleCustomerReviewsOptIn from '../components/GoogleCustomerReviewsOptIn.jsx';

import { isSupabaseConfigured, supabase } from '../supabaseClient.js';
import { recordReferral } from '../utils/influencerHelpers.js';
import '../styles/checkout.css';

// Lazy-load Cashfree SDK on demand or prefetch during checkout interaction to reduce initial bundle
let cashfreeSdkPromise = null;
function getCashfreeSdk() {
  if (!cashfreeSdkPromise) {
    cashfreeSdkPromise = import('@cashfreepayments/cashfree-js');
  }
  return cashfreeSdkPromise;
}

const PAYPAL_SDK_LOAD_TIMEOUT_MS = 6000;
const PAYPAL_RETURN_CTX_STORAGE_KEY = 'w365_paypal_return_ctx';
const paypalSdkScriptPromises = {};

function getPayPalSdkCoreUrl(environment = 'SANDBOX') {
  const isProd = String(environment || process.env.NEXT_PUBLIC_PAYPAL_ENVIRONMENT || 'SANDBOX').trim().toUpperCase() === 'PRODUCTION';
  return isProd
    ? 'https://www.paypal.com/web-sdk/v6/core'
    : 'https://www.sandbox.paypal.com/web-sdk/v6/core';
}

function isInAppWebView() {
  if (typeof navigator === 'undefined') return false;
  return /FBAN|FBAV|Instagram|WhatsApp|Line|MicroMessenger/i.test(navigator.userAgent || '');
}

function loadPayPalSdkV6Script(environment = 'SANDBOX') {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('PayPal SDK requires a browser environment.'));
  }
  if (window.paypal && typeof window.paypal.createInstance === 'function') {
    return Promise.resolve(window.paypal);
  }

  const envKey = String(environment || process.env.NEXT_PUBLIC_PAYPAL_ENVIRONMENT || 'SANDBOX').trim().toUpperCase() === 'PRODUCTION'
    ? 'PRODUCTION'
    : 'SANDBOX';
  if (paypalSdkScriptPromises[envKey]) {
    return paypalSdkScriptPromises[envKey];
  }

  const scriptSrc = getPayPalSdkCoreUrl(envKey);
  paypalSdkScriptPromises[envKey] = new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      delete paypalSdkScriptPromises[envKey];
      reject(new Error('PayPal SDK load timed out.'));
    }, PAYPAL_SDK_LOAD_TIMEOUT_MS);

    const handleReady = () => {
      if (settled) return;
      clearTimeout(timeoutId);
      if (window.paypal && typeof window.paypal.createInstance === 'function') {
        settled = true;
        resolve(window.paypal);
      } else {
        settled = true;
        delete paypalSdkScriptPromises[envKey];
        reject(new Error('PayPal SDK loaded without createInstance API.'));
      }
    };

    const handleFail = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      delete paypalSdkScriptPromises[envKey];
      reject(new Error('Failed to load PayPal JS SDK v6 script.'));
    };

    const existing = Array.from(document.getElementsByTagName('script')).find(
      (el) => el.src === scriptSrc
    );
    if (existing) {
      if (window.paypal && typeof window.paypal.createInstance === 'function') {
        handleReady();
        return;
      }
      existing.addEventListener('load', handleReady, { once: true });
      existing.addEventListener('error', handleFail, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = scriptSrc;
    script.async = true;
    script.setAttribute('fetchpriority', 'high');
    script.onload = handleReady;
    script.onerror = handleFail;
    document.head.appendChild(script);
  });

  return paypalSdkScriptPromises[envKey];
}

// Gateway feature flags (set at build time once accounts/details are active)
const PHONEPE_ENABLED = process.env.NEXT_PUBLIC_PHONEPE_ENABLED === 'true';
const PAYPAL_ENABLED = process.env.NEXT_PUBLIC_PAYPAL_ENABLED === 'true';
const BANK_TRANSFER_ENABLED = process.env.NEXT_PUBLIC_BANK_TRANSFER_ENABLED === 'true';

const FIRST_ORDER_COUPON_CODE = 'WELCOME15';
const FIRST_ORDER_DISCOUNT_LABEL = '15% OFF';
const TERMINATED_ORDER_STATUSES = new Set([
  'cancelled',
  'canceled',
  'refunded',
  'expired',
  'failed',
]);
const NON_QUALIFYING_ORDER_STATUSES = new Set([
  ...TERMINATED_ORDER_STATUSES,
  'pending_payment',
  'payment_pending',
  'awaiting_shipping_quote',
  'new',
]);
const QUALIFYING_PAYMENT_STATUSES = new Set([
  'PAID',
  'COMPLETED',
  'SUCCESS',
  'CAPTURED',
  'PAYMENT_RECEIVED',
]);

export function CheckoutPage({
  items = [],
  priceAccess,
  user,
  buyerProfile,
  pincode,
  setPincode,
  codStatus,
  checkPincode,
  navigate,
  clearCart,
  isLoading = false,
}) {
  // Shipping Mode: 'standard' | 'dropship'
  const [shippingMode, setShippingMode] = useState('standard');
  // Shipping Speed: 'standard' (Free) | 'expedited' (₹150/kg)
  const [shippingSpeed, setShippingSpeed] = useState('standard');

  // Address & User contact state
  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [useCustomAddress, setUseCustomAddress] = useState(false);

  // Country and currency state
  const {
    currentCountry,
    countries,
    shippingPartners,
    setCountry,
    exchangeRates,
    isInitialized: isCountryInitialized,
    initCountryCurrency,
  } = useCountryCurrency();
  const [selectedShippingPartner, setSelectedShippingPartner] = useState('');

  useEffect(() => {
    initCountryCurrency?.(true);
  }, [initCountryCurrency]);

  const availableCountries = useMemo(() => {
    const list = Array.isArray(countries) && countries.length > 0 ? countries : ALL_EXISTING_COUNTRIES;
    return list.filter((c) => c && c.enabled === true);
  }, [countries]);

  const handleCountryChange = (countryCode) => {
    setCountry(countryCode, true);
  };

  // Standard Recipient form fields
  const [email, setEmail] = useState(user?.email || '');
  const [formName, setFormName] = useState(
    priceAccess?.fullName || user?.user_metadata?.full_name || ''
  );
  const [formPhone, setFormPhone] = useState(
    priceAccess?.buyerPhone || user?.user_metadata?.phone || ''
  );
  const [formAddr1, setFormAddr1] = useState('');
  const [formAddr2, setFormAddr2] = useState('');
  const [formCity, setFormCity] = useState('');
  const [formState, setFormState] = useState('');
  const [formPincode, setFormPincode] = useState(pincode || '');
  const [saveToAccount, setSaveToAccount] = useState(true);

  // Dropshipping Sender form fields
  const [senderName, setSenderName] = useState(
    priceAccess?.businessName || buyerProfile?.business_name || user?.user_metadata?.business_name || ''
  );
  const [senderPhone, setSenderPhone] = useState(
    priceAccess?.buyerPhone || user?.user_metadata?.phone || ''
  );
  const [senderAddress, setSenderAddress] = useState('');
  const [senderCity, setSenderCity] = useState('');
  const [senderState, setSenderState] = useState('');
  const [senderPincode, setSenderPincode] = useState('');
  const [senderCountry, setSenderCountry] = useState('India');
  const [packingPreference, setPackingPreference] = useState(
    'Blind Packaging (Zero Supplier Branding / No Price Tags)'
  );
  const [dropshipNotes, setDropshipNotes] = useState('');
  const [dropshipBilledPrice, setDropshipBilledPrice] = useState('');
  const [dropshipDiscount, setDropshipDiscount] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [createdOrder, setCreatedOrder] = useState(null);
  const [orderError, setOrderError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [preferredSettlementCurrency, setPreferredSettlementCurrency] = useState('LOCAL');
  const [paypalSdkReady, setPaypalSdkReady] = useState(false);
  const [paypalRecoveryState, setPayPalRecoveryState] = useState(null);

  const inFlightRef = useRef(false);
  const accessTokenRef = useRef('');
  const errorSummaryRef = useRef(null);
  const paypalSdkRef = useRef({
    status: 'idle',
    sdkInstance: null,
    eligible: true,
    environment: 'SANDBOX',
    settlementCurrency: '',
  });
  const pendingPayPalOrderRef = useRef(null);
  const paypalRetryCountRef = useRef(0);
  const prevPayPalDepsKeyRef = useRef(null);
  const prevItemsCountRef = useRef((items || []).length);
  const prevCountryInitializedRef = useRef(isCountryInitialized);

  const activeCountryCode = (currentCountry?.code || 'IN').toUpperCase();
  const activeCurrency = (currentCountry?.currency || 'INR').toUpperCase();
  const activeFractionDigits = PAYPAL_ZERO_DECIMAL_CURRENCIES.has(activeCurrency) ? 0 : 2;
  const isIndiaPayer =
    activeCountryCode === 'IN' ||
    activeCurrency === 'INR' ||
    (shippingMode === 'dropship' && String(senderCountry || '').trim().toLowerCase() === 'india');

  const hasInternationalGateway = PAYPAL_ENABLED || BANK_TRANSFER_ENABLED;
  const defaultIntlGateway = PAYPAL_ENABLED
    ? 'paypal'
    : BANK_TRANSFER_ENABLED
      ? 'bank_transfer'
      : '';

  // Payment gateway chosen by the customer:
  // - India / Indian dropshipper (INR): 'phonepe' | 'cashfree'
  // - International: 'paypal' | 'bank_transfer' (or '' while coming soon)
  const [paymentGateway, setPaymentGateway] = useState(
    isIndiaPayer ? (PHONEPE_ENABLED ? 'phonepe' : 'cashfree') : defaultIntlGateway
  );
  // Payment mode for Indian orders: 'prepaid' | 'partial_cod'
  const [paymentMode, setPaymentMode] = useState('prepaid');

  // Bank transfer wire proof state on confirmation screen
  const [wireReferenceInput, setWireReferenceInput] = useState('');
  const [wireSenderBankInput, setWireSenderBankInput] = useState('');
  const [wireProofStatus, setWireProofStatus] = useState({ state: 'idle', message: '' });
  const [copiedBankField, setCopiedBankField] = useState('');

  // Keep Supabase access token cached synchronously for user-gesture-sensitive SDK flows
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return undefined;
    let active = true;
    supabase.auth.getSession()
      .then(({ data }) => {
        if (active) accessTokenRef.current = data?.session?.access_token || '';
      })
      .catch(() => {});
    const { data: subscriptionWrap } = supabase.auth.onAuthStateChange((_event, session) => {
      accessTokenRef.current = session?.access_token || '';
    });
    return () => {
      active = false;
      subscriptionWrap?.subscription?.unsubscribe?.();
    };
  }, [user?.id]);

  // Sync late user / buyer profile hydration into checkout inputs without overwriting manual edits
  useEffect(() => {
    if (user?.email) {
      setEmail((prev) => prev || user.email);
    }
    const hydratedName = priceAccess?.fullName || user?.user_metadata?.full_name || '';
    const hydratedPhone = priceAccess?.buyerPhone || user?.user_metadata?.phone || '';
    const hydratedBiz = priceAccess?.businessName || buyerProfile?.business_name || user?.user_metadata?.business_name || '';
    if (hydratedName) setFormName((prev) => prev || hydratedName);
    if (hydratedPhone) setFormPhone((prev) => prev || hydratedPhone);
    if (hydratedBiz) setSenderName((prev) => prev || hydratedBiz);
    if (hydratedPhone) setSenderPhone((prev) => prev || hydratedPhone);
  }, [
    user?.email,
    user?.user_metadata?.full_name,
    user?.user_metadata?.phone,
    user?.user_metadata?.business_name,
    priceAccess?.fullName,
    priceAccess?.buyerPhone,
    priceAccess?.businessName,
    buyerProfile?.business_name,
  ]);

  // Reset BFCache stale locks if user navigates back with browser Back button
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handlePageShow = (event) => {
      if (event.persisted) {
        inFlightRef.current = false;
        setIsSubmitting(false);
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  // Automatically keep payment gateway aligned when payer switches between India/Indian Dropshipper and International
  useEffect(() => {
    if (isIndiaPayer) {
      if (paymentGateway !== 'phonepe' && paymentGateway !== 'cashfree') {
        setPaymentGateway(PHONEPE_ENABLED ? 'phonepe' : 'cashfree');
      }
    } else {
      if (paymentGateway === 'phonepe' || paymentGateway === 'cashfree' || !paymentGateway) {
        setPaymentGateway(defaultIntlGateway);
      } else if (paymentGateway === 'paypal' && !PAYPAL_ENABLED) {
        setPaymentGateway(defaultIntlGateway);
      } else if (paymentGateway === 'bank_transfer' && !BANK_TRANSFER_ENABLED) {
        setPaymentGateway(defaultIntlGateway);
      }
    }
  }, [isIndiaPayer, paymentGateway, defaultIntlGateway]);

  // Reset settlement preference to local when currency changes
  useEffect(() => {
    setPreferredSettlementCurrency(activeCurrency === 'USD' ? 'USD' : 'LOCAL');
  }, [activeCurrency]);

  // Preload & initialize PayPal JS SDK v6 on international checkout when PayPal is selected
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (!PAYPAL_ENABLED || isIndiaPayer || paymentGateway !== 'paypal' || orderSuccess) {
      return undefined;
    }

    const effectiveSettlement = PAYPAL_SUPPORTED_CURRENCIES.has(activeCurrency)
      ? (activeCurrency === 'USD' ? 'USD' : (preferredSettlementCurrency === 'USD' ? 'USD' : activeCurrency))
      : 'USD';

    if (
      paypalSdkRef.current.status === 'ready' &&
      paypalSdkRef.current.sdkInstance &&
      paypalSdkRef.current.settlementCurrency === effectiveSettlement
    ) {
      setPaypalSdkReady(true);
      return undefined;
    }

    let cancelled = false;
    const initPayPalSdk = async () => {
      try {
        const tokenRes = await fetch('/api/paypal/client-token');
        const tokenData = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenData?.client_token) {
          throw new Error(tokenData?.error || 'Unable to fetch PayPal client token.');
        }

        await loadPayPalSdkV6Script(tokenData.environment || 'SANDBOX');
        if (cancelled) return;

        const sdkInstance = await window.paypal.createInstance({
          clientToken: tokenData.client_token,
          components: ['paypal-payments'],
          pageType: 'checkout',
        });
        if (cancelled) return;

        let isEligible = true;
        if (typeof sdkInstance?.findEligibleMethods === 'function') {
          const eligibility = await sdkInstance.findEligibleMethods({
            currencyCode: effectiveSettlement,
          });
          if (typeof eligibility?.isEligible === 'function') {
            isEligible = Boolean(eligibility.isEligible('paypal'));
          } else if (Array.isArray(eligibility)) {
            isEligible = eligibility.includes('paypal');
          }
        }
        if (cancelled) return;

        if (isEligible) {
          paypalSdkRef.current = {
            status: 'ready',
            sdkInstance,
            eligible: true,
            environment: tokenData.environment || 'SANDBOX',
            settlementCurrency: effectiveSettlement,
          };
          setPaypalSdkReady(true);
        } else {
          paypalSdkRef.current = {
            status: 'fallback',
            sdkInstance: null,
            eligible: false,
            environment: tokenData.environment || 'SANDBOX',
            settlementCurrency: effectiveSettlement,
          };
          setPaypalSdkReady(false);
        }
      } catch (err) {
        if (cancelled) return;
        console.warn('[PayPal SDK v6] Falling back to hosted redirect:', err?.message || err);
        paypalSdkRef.current = {
          status: 'fallback',
          sdkInstance: null,
          eligible: true,
          environment: 'SANDBOX',
          settlementCurrency: effectiveSettlement,
        };
        setPaypalSdkReady(false);
      }
    };

    initPayPalSdk();
    return () => {
      cancelled = true;
    };
  }, [isIndiaPayer, paymentGateway, activeCurrency, preferredSettlementCurrency, orderSuccess]);

  // Warm up Cashfree payment gateway SDK in background for India checkouts
  useEffect(() => {
    if (typeof window !== 'undefined' && isIndiaPayer) {
      getCashfreeSdk().catch(() => {});
    }
  }, [isIndiaPayer]);

  // Private Coupon / Promo Code State
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [isCouponValidating, setIsCouponValidating] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [couponSuccessMessage, setCouponSuccessMessage] = useState('');
  const [isEligibleForFirstOrderPromo, setIsEligibleForFirstOrderPromo] = useState(true);
  const [isEligibleForNewYearPromo, setIsEligibleForNewYearPromo] = useState(true);

  // Clear any applied coupon if the user signs out, and hide promo pill for repeat buyers
  useEffect(() => {
    if (!user?.id) {
      setAppliedCoupon(null);
      setCouponDiscount(0);
      setCouponSuccessMessage('');
      setCouponError('');
      setIsEligibleForFirstOrderPromo(true);
      setIsEligibleForNewYearPromo(true);
      return undefined;
    }
    if (!isSupabaseConfigured || !supabase) {
      setIsEligibleForFirstOrderPromo(true);
      return undefined;
    }
    let active = true;
    supabase
      .from('orders')
      .select('id, status, payment_status')
      .eq('user_id', user.id)
      .limit(25)
      .then(({ data, error }) => {
        if (!active || error || !Array.isArray(data)) return;
        const hasPriorOrder = data.some((order) => {
          const status = String(order?.status || '').trim().toLowerCase();
          if (status && TERMINATED_ORDER_STATUSES.has(status)) return false;
          const paymentStatus = String(order?.payment_status || '').trim().toUpperCase();
          if (QUALIFYING_PAYMENT_STATUSES.has(paymentStatus)) return true;
          if (!status) return false;
          return !NON_QUALIFYING_ORDER_STATUSES.has(status);
        });
        setIsEligibleForFirstOrderPromo(!hasPriorOrder);
      })
      .catch(() => {
        // Fail open so server validation remains authoritative
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const getAuthHeadersSync = () => {
    const headers = { 'Content-Type': 'application/json' };
    if (accessTokenRef.current) {
      headers.Authorization = `Bearer ${accessTokenRef.current}`;
    }
    return headers;
  };

  const getAuthHeadersAsync = async () => {
    const headers = { 'Content-Type': 'application/json' };
    if (accessTokenRef.current) {
      headers.Authorization = `Bearer ${accessTokenRef.current}`;
      return headers;
    }
    if (isSupabaseConfigured && supabase) {
      try {
        const { data } = await supabase.auth.getSession();
        if (data?.session?.access_token) {
          accessTokenRef.current = data.session.access_token;
          headers.Authorization = `Bearer ${data.session.access_token}`;
        }
      } catch {
        // Guest fallback
      }
    }
    return headers;
  };

  const capturePayPalOrderRef = useRef(null);
  const triggerReferralRef = useRef(null);

  // Auto-verify if customer returned from a gateway redirect
  // (?token=&paypal_order= for PayPal, ?order_id= for Cashfree, ?pp_order_id= for PhonePe)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const previewGateway = urlParams.get('preview_confirmed');
    if (previewGateway && process.env.NODE_ENV === 'development') {
      const gw = previewGateway.toLowerCase();
      setCreatedOrder({
        id: 'preview-order-0001',
        orderNumber: 'W365-10482',
        total: gw === 'paypal' ? 420 : 24850,
        currency: gw === 'paypal' ? 'USD' : 'INR',
        currencySymbol: gw === 'paypal' ? '$' : '₹',
        paymentMethod: gw === 'phonepe' ? 'phonepe' : gw === 'paypal' ? 'paypal' : 'cashfree',
        paymentStatus: 'COMPLETED',
        createdAt: new Date().toISOString(),
        deliveryDetails: {
          full_name: 'Aarav Silk Emporium',
          phone_number: '+91 98765 43210',
          address_line1: '42 Zaveri Bazaar, Heritage Lane',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400002',
          country: gw === 'paypal' ? 'United States' : 'India',
        },
        cfOrderId: gw === 'paypal' ? '8XY91420KL583910P' : gw === 'phonepe' ? 'OM26121300481923' : 'order_cf_992847102',
        couponCode: 'WEAVE10',
        couponDiscount: gw === 'paypal' ? 42 : 2485,
      });
      setOrderSuccess(true);
      return;
    }
    const paypalCancelled = urlParams.get('paypal_cancelled');
    const paypalDbOrderId = urlParams.get('paypal_order');
    const paypalToken = urlParams.get('token');
    const phonePeReturnId = urlParams.get('pp_order_id');
    const returnOrderId = urlParams.get('order_id');

    if (!paypalCancelled && !paypalDbOrderId && !phonePeReturnId && !returnOrderId) {
      return;
    }

    const cleanReturnQueryUrl = () => {
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // Ignore history restriction
      }
    };

    let storedCtx = null;
    try {
      const rawCtx = window.sessionStorage.getItem(PAYPAL_RETURN_CTX_STORAGE_KEY);
      if (rawCtx) storedCtx = JSON.parse(rawCtx);
    } catch {
      storedCtx = null;
    }

    if (paypalCancelled && !orderSuccess) {
      setOrderError('PayPal payment was cancelled. You can retry whenever you are ready.');
      cleanReturnQueryUrl();
      if (paypalDbOrderId || paypalToken) {
        getAuthHeadersAsync().then((headers) =>
          fetch('/api/paypal/cancel-order', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              db_order_id: paypalDbOrderId || storedCtx?.db_order_id || undefined,
              paypal_order_id: paypalToken || storedCtx?.paypal_order_id || undefined,
            }),
            keepalive: true,
          })
        ).catch(() => {});
      }
      try {
        window.sessionStorage.removeItem(PAYPAL_RETURN_CTX_STORAGE_KEY);
      } catch {}
      return;
    }

    if ((paypalToken || paypalDbOrderId) && !orderSuccess) {
      setIsSubmitting(true);
      inFlightRef.current = true;
      const resolvedPayPalOrderId = paypalToken || storedCtx?.paypal_order_id;
      const resolvedDbOrderId = paypalDbOrderId || storedCtx?.db_order_id;

      if (resolvedPayPalOrderId) {
        pendingPayPalOrderRef.current = {
          db_order_id: resolvedDbOrderId || null,
          paypal_order_id: resolvedPayPalOrderId,
          approve_url: storedCtx?.approve_url || null,
          total: storedCtx?.fallbackSummary?.total,
          currency: storedCtx?.fallbackSummary?.currency,
          couponCode: storedCtx?.fallbackSummary?.couponCode,
          couponDiscount: storedCtx?.fallbackSummary?.couponDiscount,
          deliveryDetails: storedCtx?.deliveryDetails || {},
          itemsSnapshot: storedCtx?.itemsSnapshot || [],
        };
      }

      Promise.resolve(
        capturePayPalOrderRef.current?.({
          paypalOrderId: resolvedPayPalOrderId,
          dbOrderId: resolvedDbOrderId,
          deliveryDetails: storedCtx?.deliveryDetails || {},
          itemsSnapshot: storedCtx?.itemsSnapshot || [],
          fallbackSummary: storedCtx?.fallbackSummary || {},
        })
      )
        .catch((err) => {
          console.error('[PayPal] Return capture error:', err);
          setOrderError('We could not confirm your PayPal payment yet. Please check your order status or retry.');
        })
        .finally(() => {
          cleanReturnQueryUrl();
          inFlightRef.current = false;
          setIsSubmitting(false);
        });
      return;
    }

    if (phonePeReturnId && !orderSuccess) {
      setIsSubmitting(true);
      inFlightRef.current = true;
      getAuthHeadersAsync()
        .then((headers) =>
          fetch('/api/phonepe/verify-order', {
            method: 'POST',
            headers,
            body: JSON.stringify({ order_id: phonePeReturnId }),
          })
        )
        .then((r) => r.json())
        .then((data) => {
          cleanReturnQueryUrl();
          if (data.success && data.is_paid) {
            const resolvedId = data.db_order_id || phonePeReturnId;
            const isPartial = Boolean(data.is_partial_cod || storedCtx?.isPartialCod);
            const fullTotal = Number(data.total_amount || storedCtx?.fallbackSummary?.total || total);
            const advAmt = isPartial ? Number(data.cod_advance_amount || storedCtx?.codAdvanceAmount || data.order_amount || 0) : 0;
            const balDue = isPartial ? Number(data.cod_balance_due ?? storedCtx?.codBalanceDue ?? Math.max(0, fullTotal - advAmt)) : 0;
            setCreatedOrder({
              id: resolvedId,
              orderNumber: data.order_number || resolvedId.slice(0, 8).toUpperCase(),
              total: fullTotal,
              currency: 'INR',
              currencySymbol: '₹',
              paymentMethod: isPartial ? 'partial_cod' : 'phonepe',
              paymentGateway: 'phonepe',
              paymentStatus: isPartial ? 'PARTIALLY_PAID' : 'COMPLETED',
              codAdvanceAmount: advAmt,
              codBalanceDue: balDue,
              deliveryDetails: storedCtx?.deliveryDetails || {},
              cfOrderId: phonePeReturnId,
              couponCode: storedCtx?.fallbackSummary?.couponCode,
              couponDiscount: storedCtx?.fallbackSummary?.couponDiscount,
            });
            triggerReferralRef.current?.(
              resolvedId,
              storedCtx?.itemsSnapshot || [],
              storedCtx?.deliveryDetails || {},
              fullTotal
            );
            try {
              window.sessionStorage.removeItem(PAYPAL_RETURN_CTX_STORAGE_KEY);
            } catch {}
            if (clearCart) clearCart();
            setOrderSuccess(true);
          } else if (data.success && data.order_status === 'PENDING') {
            setOrderError('Your PhonePe payment is still being processed. If money was debited, your order will be confirmed automatically within a few minutes.');
          } else {
            setOrderError(data.error || 'PhonePe payment was not completed. You can retry whenever you are ready.');
          }
        })
        .catch((err) => {
          console.error('[PhonePe] Return verify error:', err);
          setOrderError('We could not confirm your PhonePe payment yet. If money was debited, your order will be confirmed automatically.');
        })
        .finally(() => {
          inFlightRef.current = false;
          setIsSubmitting(false);
        });
      return;
    }

    if (returnOrderId && !orderSuccess) {
      setIsSubmitting(true);
      inFlightRef.current = true;
      getAuthHeadersAsync()
        .then((headers) =>
          fetch('/api/cashfree/verify-order', {
            method: 'POST',
            headers,
            body: JSON.stringify({ order_id: returnOrderId }),
          })
        )
        .then((r) => r.json())
        .then((data) => {
          cleanReturnQueryUrl();
          if (data.success && (data.is_paid || data.order_status === 'PAID')) {
            const resolvedId = data.db_order_id || returnOrderId;
            const cfCurr = String(data.order_currency || 'INR').trim().toUpperCase();
            const isPartial = Boolean(data.is_partial_cod || storedCtx?.isPartialCod);
            const fullTotal = Number(data.total_amount || storedCtx?.fallbackSummary?.total || total);
            const advAmt = isPartial ? Number(data.cod_advance_amount || storedCtx?.codAdvanceAmount || data.order_amount || 0) : 0;
            const balDue = isPartial ? Number(data.cod_balance_due ?? storedCtx?.codBalanceDue ?? Math.max(0, fullTotal - advAmt)) : 0;
            setCreatedOrder({
              id: resolvedId,
              orderNumber: data.order_number || resolvedId.slice(0, 8).toUpperCase(),
              total: fullTotal,
              currency: cfCurr,
              currencySymbol: cfCurr === 'INR' ? '₹' : (currentCountry?.currencySymbol || cfCurr),
              paymentMethod: isPartial ? 'partial_cod' : 'cashfree',
              paymentGateway: 'cashfree',
              paymentStatus: isPartial ? 'PARTIALLY_PAID' : 'COMPLETED',
              codAdvanceAmount: advAmt,
              codBalanceDue: balDue,
              deliveryDetails: storedCtx?.deliveryDetails || {},
              cfOrderId: returnOrderId,
              couponCode: storedCtx?.fallbackSummary?.couponCode,
              couponDiscount: storedCtx?.fallbackSummary?.couponDiscount,
            });
            triggerReferralRef.current?.(
              resolvedId,
              storedCtx?.itemsSnapshot || [],
              storedCtx?.deliveryDetails || {},
              fullTotal
            );
            try {
              window.sessionStorage.removeItem(PAYPAL_RETURN_CTX_STORAGE_KEY);
            } catch {}
            if (clearCart) clearCart();
            setOrderSuccess(true);
          } else if (data?.error) {
            setOrderError(data.error);
          }
        })
        .catch((err) => console.error('[Cashfree] Return verify error:', err))
        .finally(() => {
          inFlightRef.current = false;
          setIsSubmitting(false);
        });
    }
  }, []);

  // Focus & viewport positioning ref for order success card
  const successCardRef = useRef(null);

  useEffect(() => {
    if (orderSuccess) {
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        if (document.documentElement) document.documentElement.scrollTop = 0;
        if (document.body) document.body.scrollTop = 0;
      }
      const timer = setTimeout(() => {
        if (successCardRef.current) {
          successCardRef.current.focus?.({ preventScroll: true });
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [orderSuccess]);

  // Scroll detection for product cards in order summary
  const itemsListRef = useRef(null);
  const [canScrollMore, setCanScrollMore] = useState(false);

  const checkScrollState = () => {
    const el = itemsListRef.current;
    if (el) {
      const hasScrollableContent = el.scrollHeight > el.clientHeight + 4;
      const isNotAtBottom = el.scrollTop + el.clientHeight < el.scrollHeight - 10;
      setCanScrollMore(hasScrollableContent && isNotAtBottom);
    }
  };

  useEffect(() => {
    checkScrollState();
    const timer = setTimeout(checkScrollState, 350);
    window.addEventListener('resize', checkScrollState);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', checkScrollState);
    };
  }, [items]);

  const handleScrollMore = () => {
    if (itemsListRef.current) {
      itemsListRef.current.scrollBy({ top: 140, behavior: 'smooth' });
    }
  };


  // Fetch saved addresses for logged-in user
  useEffect(() => {
    async function loadSavedAddresses() {
      if (!user?.id || !isSupabaseConfigured) return;
      try {
        const { data, error } = await supabase
          .from('addresses')
          .select('*')
          .eq('user_id', user.id)
          .order('is_default', { ascending: false });
        if (error) throw error;

        if (data && data.length > 0) {
          setAddresses(data);
          const defaultAddr = data.find((a) => a.is_default) || data[0];
          setSelectedAddressId(defaultAddr.id);
          applySavedAddress(defaultAddr);
        } else {
          setUseCustomAddress(true);
        }
      } catch (err) {
        console.error('Failed to load saved addresses:', err);
        setUseCustomAddress(true);
      }
    }
    loadSavedAddresses();
  }, [user?.id]);

  // Sync pincode changes
  useEffect(() => {
    if (pincode) {
      setFormPincode(pincode);
    }
  }, [pincode]);

  const applySavedAddress = (addr) => {
    if (!addr) return;
    setFormName(addr.full_name || '');
    setFormPhone(addr.phone_number || '');
    setFormAddr1(addr.address_line1 || '');
    setFormAddr2(addr.address_line2 || '');
    setFormCity(addr.city || '');
    setFormState(addr.state || '');
    setFormPincode(addr.pincode || '');
    if (addr.country) {
      const match = (availableCountries || []).find(
        (c) =>
          c.code?.toUpperCase() === addr.country?.toUpperCase() ||
          c.name?.toLowerCase() === addr.country?.toLowerCase()
      );
      if (match) {
        setCountry(match.code, true);
      }
    }
    if (setPincode && addr.pincode) {
      setPincode(addr.pincode);
    }
  };

  const handleSavedAddressSelect = (addrId) => {
    setSelectedAddressId(addrId);
    if (addrId === 'new') {
      setUseCustomAddress(true);
      setFormName('');
      setFormPhone('');
      setFormAddr1('');
      setFormAddr2('');
      setFormCity('');
      setFormState('');
      setFormPincode('');
    } else {
      setUseCustomAddress(false);
      const addr = addresses.find((a) => a.id === addrId);
      applySavedAddress(addr);
    }
  };

  // Financial calculations
  const canViewPrices = priceAccess?.canViewPrices !== false;
  const { subtotal, discount, baseTotal, productPricing } = useMemo(() => {
    if (!canViewPrices || !items.length) {
      return { subtotal: 0, discount: 0, baseTotal: 0, productPricing: {} };
    }
    const totals = calculateLocalizedHybridCartTotals(items, priceAccess, currentCountry, exchangeRates);
    const pricingMap = { ...(totals.productPricing || {}) };
    if (totals.groups) {
      totals.groups.forEach((g) => {
        if (g.pricing) {
          if (g.key) pricingMap[g.key] = g.pricing;
          if (g.product?.id) pricingMap[g.product.id] = g.pricing;
        }
      });
    }
    return {
      subtotal: totals.subtotal,
      discount: totals.discount,
      baseTotal: totals.total,
      productPricing: pricingMap,
    };
  }, [canViewPrices, items, priceAccess, currentCountry, exchangeRates]);

  const hasSets = Object.values(productPricing || {}).some((p) => p.completeSets > 0);

  // Weight & Shipping Fee calculation
  const isInternationalDestination = activeCountryCode !== 'IN';

  const { totalGrams, totalWeightKg, billedWeightKg } = useMemo(() => {
    let gramsSum = 0;
    (items || []).forEach((item) => {
      const qty = Number(item.quantity) || 1;
      const rawW = item.product?.weight ?? item.weight ?? item.variant?.weight;
      let grams = 1200; // default Banarasi saree/suit set packaged weight is 1.2 kg (1200g)
      if (rawW && !isNaN(Number(rawW)) && Number(rawW) > 0) {
        const num = Number(rawW);
        grams = num > 15 ? num : num * 1000;
      }
      gramsSum += Math.round(grams) * qty;
    });

    return {
      totalGrams: gramsSum,
      totalWeightKg: gramsSum / 1000,
      billedWeightKg: Math.max(1, Math.ceil(gramsSum / 1000)),
    };
  }, [items]);

  // International multi-partner shipping quotes (Option B + awaitingQuote fallback)
  const intlShippingResult = useMemo(() => {
    if (!isInternationalDestination) {
      return {
        isInternational: false,
        countryCode: 'IN',
        countryName: 'India',
        totalGrams,
        actualKg: totalWeightKg,
        billedSlabKg: 0,
        billedWeightKg: 0,
        quotes: [],
        cheapestQuote: null,
        selectedQuote: null,
        requestedPartner: null,
        requestedPartnerValid: true,
        awaitingQuote: false,
      };
    }

    return calculateInternationalShippingQuotes({
      countryCode: activeCountryCode,
      countryName: currentCountry?.name || '',
      totalGrams,
      partners: Array.isArray(shippingPartners) ? shippingPartners : null,
      shippingPartner: selectedShippingPartner || null,
    });
  }, [
    isInternationalDestination,
    activeCountryCode,
    currentCountry?.name,
    totalGrams,
    totalWeightKg,
    shippingPartners,
    selectedShippingPartner,
  ]);

  const activeIntlQuote = isInternationalDestination
    ? (intlShippingResult.selectedQuote || intlShippingResult.cheapestQuote || null)
    : null;

  // Auto-select cheapest active courier partner by default when international destination/weight changes
  useEffect(() => {
    if (!isInternationalDestination) {
      if (selectedShippingPartner) setSelectedShippingPartner('');
      return;
    }
    const quotes = intlShippingResult.quotes || [];
    if (quotes.length === 0) {
      if (selectedShippingPartner) setSelectedShippingPartner('');
      return;
    }
    const stillValid = quotes.some((q) => q.partnerSlug === selectedShippingPartner);
    if (!stillValid && intlShippingResult.cheapestQuote?.partnerSlug) {
      setSelectedShippingPartner(intlShippingResult.cheapestQuote.partnerSlug);
    }
  }, [isInternationalDestination, intlShippingResult, selectedShippingPartner]);

  const { baseShippingInr, standardShippingFee, expeditedShippingFee, shippingFee } = useMemo(() => {
    if (isInternationalDestination) {
      const quoteInr = activeIntlQuote ? activeIntlQuote.finalRateInr : 0;
      const quoteDisplay = quoteInr > 0
        ? convertShippingInrToCurrency(quoteInr, activeCurrency, exchangeRates)
        : 0;
      return {
        baseShippingInr: quoteInr,
        standardShippingFee: quoteDisplay,
        expeditedShippingFee: quoteDisplay,
        shippingFee: quoteDisplay,
      };
    }

    // Domestic India ('IN') — keep exact existing Standard (FREE / India rate) and Expedited (₹150/kg) logic
    const shippingRate = Number(currentCountry?.shippingRate ?? currentCountry?.shippingFee ?? currentCountry?.shipping_fee ?? 0);
    const shippingUnit = (currentCountry?.shippingUnit || 'kg').toLowerCase();

    let baseInr = 0;
    if (shippingRate > 0) {
      if (shippingUnit === 'g') {
        baseInr = Math.round(totalGrams * shippingRate);
      } else {
        baseInr = Math.round(totalWeightKg * shippingRate);
      }
    }

    const isForeignCurrency = activeCurrency !== 'INR';
    const shippingFxRate = isForeignCurrency
      ? (Number(exchangeRates?.[activeCurrency]) || Number(DEFAULT_BASELINE_RATES[activeCurrency]) || 0)
      : 1;

    let stdFee = 0;
    if (baseInr > 0) {
      if (isForeignCurrency) {
        stdFee = shippingFxRate > 0 ? roundCurrency(baseInr * shippingFxRate, activeCurrency) : 0;
      } else {
        stdFee = baseInr;
      }
    }

    const expExtraInr = billedWeightKg * 150;
    let expExtra = expExtraInr;
    if (isForeignCurrency) {
      expExtra = shippingFxRate > 0 ? roundCurrency(expExtraInr * shippingFxRate, activeCurrency) : 0;
    }
    const expFee = roundCurrency(stdFee + expExtra, activeCurrency);
    const actualFee = shippingSpeed === 'expedited' ? expFee : stdFee;

    return {
      baseShippingInr: baseInr,
      standardShippingFee: stdFee,
      expeditedShippingFee: expFee,
      shippingFee: actualFee,
    };
  }, [
    isInternationalDestination,
    activeIntlQuote,
    activeCurrency,
    exchangeRates,
    currentCountry,
    totalGrams,
    totalWeightKg,
    billedWeightKg,
    shippingSpeed,
  ]);


  const bulkDiscount = useMemo(() => {
    if (!items || !items.length) return 0;

    // A bulk discount ONLY applies when someone bought at least one complete set (completeSets > 0)
    // for multi-piece categories (setSize > 1 and not under 999).
    const groupPricings = Object.values(productPricing || {});
    if (!groupPricings.length) return 0;

    const uniquePricings = Array.from(new Set(groupPricings));

    let totalBulkDiscount = 0;
    uniquePricings.forEach((pricing) => {
      if (pricing && pricing.completeSets > 0 && pricing.setSize > 1) {
        const setDiscountPerPiece = Math.max(0, (pricing.resellerPrice || 0) - (pricing.wholesalePrice || 0));
        const piecesInSets = pricing.completeSets * pricing.setSize;
        totalBulkDiscount += setDiscountPerPiece * piecesInSets;
      }
    });

    return Math.max(0, roundCurrency(totalBulkDiscount, currentCountry?.currency || 'INR'));
  }, [items, productPricing, currentCountry]);

  // Dynamic coupon recalculation if cart items or country/currency change while a coupon is applied
  useEffect(() => {
    if (appliedCoupon) {
      const activeCurrency = (currentCountry?.currency || 'INR').toUpperCase();
      const fxRate = activeCurrency === 'INR'
        ? 1
        : (Number(exchangeRates?.[activeCurrency]) || Number(DEFAULT_BASELINE_RATES[activeCurrency]) || 0);
      if (activeCurrency !== 'INR' && fxRate <= 0) return;

      const toActive = (inrVal) =>
        activeCurrency === 'INR' ? Number(inrVal) : roundCurrency(Number(inrVal) * fxRate, activeCurrency);

      const cartItemsAmount = Math.max(0, (baseTotal || 0) - (discount || 0));
      const minOrderLocalized = appliedCoupon.min_order_amount > 0 ? toActive(appliedCoupon.min_order_amount) : 0;
      if (minOrderLocalized > 0 && cartItemsAmount < minOrderLocalized) {
        setCouponError(`Coupon removed: Cart total is now below the minimum order requirement of ${formatMoney(minOrderLocalized, { currency: activeCurrency })}.`);
        setAppliedCoupon(null);
        setCouponDiscount(0);
        return;
      }
      if (appliedCoupon.discount_type === 'percentage') {
        let disc = (cartItemsAmount * Number(appliedCoupon.discount_value)) / 100;
        const maxDiscLocalized = appliedCoupon.max_discount_amount > 0 ? toActive(appliedCoupon.max_discount_amount) : 0;
        if (maxDiscLocalized > 0) disc = Math.min(disc, maxDiscLocalized);
        setCouponDiscount(roundCurrency(disc, activeCurrency));
      } else {
        const fixedDiscLocalized = toActive(Number(appliedCoupon.discount_value) || 0);
        setCouponDiscount(roundCurrency(Math.min(cartItemsAmount, fixedDiscLocalized), activeCurrency));
      }
    }
  }, [baseTotal, discount, appliedCoupon, currentCountry, exchangeRates]);

  const grossItemsTotal = useMemo(() => {
    return roundCurrency((baseTotal || 0) + bulkDiscount, currentCountry?.currency || 'INR');
  }, [baseTotal, bulkDiscount, currentCountry]);

  const total = roundCurrency(
    Math.max(0, (baseTotal || 0) - (discount || 0) - (couponDiscount || 0)) + shippingFee,
    currentCountry?.currency || 'INR'
  );

  // Marked-up INR total preserving the selected country's custom markup for gateways/fallbacks
  const { markedUpInrTotal, couponDiscountInr, shippingAmountInr } = useMemo(() => {
    if (!items || !items.length) return { markedUpInrTotal: 0, couponDiscountInr: 0, shippingAmountInr: 0 };
    const countryMarkup = Number(currentCountry?.markupPercent || 0);
    const activeCurrency = (currentCountry?.currency || 'INR').toUpperCase();
    const fxRate = activeCurrency === 'INR'
      ? 1
      : (Number(exchangeRates?.[activeCurrency]) || Number(DEFAULT_BASELINE_RATES[activeCurrency]) || 0);
    const countryInrConfig = {
      code: currentCountry?.code || 'IN',
      name: currentCountry?.name || 'India',
      currency: 'INR',
      currencySymbol: '₹',
      markupPercent: countryMarkup,
    };
    const inrTotals = calculateLocalizedHybridCartTotals(items, priceAccess, countryInrConfig, exchangeRates);
    const inrShipping = isInternationalDestination
      ? (activeIntlQuote ? activeIntlQuote.finalRateInr : 0)
      : ((baseShippingInr || 0) + (shippingSpeed === 'expedited' ? (billedWeightKg * 150) : 0));
    const inrCoupon = activeCurrency === 'INR'
      ? (Number(couponDiscount) || 0)
      : (fxRate > 0 ? roundCurrency((Number(couponDiscount) || 0) / fxRate, 'INR') : 0);
    const inrTotal = roundCurrency(
      Math.max(0, (inrTotals.total || 0) - (inrTotals.discount || 0) - inrCoupon) + inrShipping,
      'INR'
    );
    return {
      markedUpInrTotal: inrTotal,
      couponDiscountInr: inrCoupon,
      shippingAmountInr: inrShipping,
    };
  }, [items, priceAccess, currentCountry, exchangeRates, isInternationalDestination, activeIntlQuote, shippingSpeed, billedWeightKg, baseShippingInr, couponDiscount]);

  // Partial COD eligibility & tiered advance calculation (India/INR only: < ₹1,000 => ₹300, >= ₹1,000 => ₹500)
  const codExcludedItems = useMemo(
    () => (items || []).filter((it) => it.product?.codEnabled === false || it.product?.cod_enabled === false),
    [items]
  );
  const codBreakdown = useMemo(
    () => calculatePartialCodBreakdown(markedUpInrTotal),
    [markedUpInrTotal]
  );
  const isCodEligible = isIndiaPayer && activeCountryCode === 'IN' && codBreakdown.eligible && codExcludedItems.length === 0;
  const isPartialCodActive = isCodEligible && paymentMode === 'partial_cod';

  useEffect(() => {
    if (!isCodEligible && paymentMode === 'partial_cod') {
      setPaymentMode('prepaid');
    }
  }, [isCodEligible, paymentMode]);

  const { baseAmount, gstAmount } = useMemo(() => {
    const activeCurrency = (currentCountry?.currency || 'INR').toUpperCase();
    const isIndiaOrder = (currentCountry?.code || 'IN').toUpperCase() === 'IN';
    const netItems = Math.max(0, (baseTotal || 0) - (discount || 0) - (couponDiscount || 0));
    if (!isIndiaOrder) {
      return { baseAmount: roundCurrency(netItems, activeCurrency), gstAmount: 0 };
    }
    const base = Number((netItems / 1.05).toFixed(2));
    const gst = Number((netItems - base).toFixed(2));
    return { baseAmount: base, gstAmount: gst };
  }, [baseTotal, discount, couponDiscount, currentCountry]);

  // GA4 conversion tracking refs (fire begin_checkout, add_shipping_info, add_payment_info, purchase)
  const beginCheckoutTrackedRef = useRef(false);
  const shippingInfoTrackedRef = useRef('');
  const paymentInfoTrackedRef = useRef(false);
  const purchaseTrackedRef = useRef(null);
  const lastCheckoutSnapshotRef = useRef({ inrValue: 0, items: [] });

  useEffect(() => {
    if (!items || items.length === 0) return;
    const gaItems = items.map((item) => {
      const unitPrice = Number(
        item.variant?.prices?.wholesale ||
          item.variant?.prices?.b2b ||
          item.variant?.prices?.b2r ||
          item.variant?.prices?.single ||
          item.variant?.prices?.reseller ||
          item.variant?.prices?.mrp ||
          item.variant?.prices?.offer ||
          item.product?.price ||
          0
      );
      return {
        item_id: String(item.variant?.code || item.product?.id || item.productGroupKey || ''),
        item_name: item.product?.title || '',
        item_category: item.product?.category || undefined,
        item_variant: item.selectedColorName || undefined,
        price: unitPrice,
        quantity: Number(item.quantity) || 1,
      };
    });
    const inrValue = Number(markedUpInrTotal || 0);
    lastCheckoutSnapshotRef.current = { inrValue, items: gaItems };

    if (!beginCheckoutTrackedRef.current) {
      beginCheckoutTrackedRef.current = true;
      trackBeginCheckout({
        currency: 'INR',
        value: inrValue,
        items: gaItems,
      });
    }
  }, [items, markedUpInrTotal]);

  useEffect(() => {
    if (!orderSuccess || !createdOrder) return;
    const txnId = String(createdOrder.orderNumber || createdOrder.id || '');
    if (!txnId || purchaseTrackedRef.current === txnId) return;
    purchaseTrackedRef.current = txnId;

    const snap = lastCheckoutSnapshotRef.current;
    const isOrderInr = String(createdOrder.currency || 'INR').toUpperCase() === 'INR';
    const valueInr =
      isOrderInr && Number.isFinite(Number(createdOrder.total))
        ? Number(createdOrder.total)
        : Number(snap.inrValue || 0);

    trackPurchase({
      transaction_id: txnId,
      currency: 'INR',
      value: valueInr,
      items: snap.items,
      coupon: createdOrder.couponCode || appliedCoupon?.code || undefined,
      shipping: Number.isFinite(Number(shippingAmountInr)) ? Number(shippingAmountInr) : undefined,
    });
  }, [orderSuccess, createdOrder, appliedCoupon, shippingAmountInr]);

  // Handle Buyer Applying Private Coupon Code (requires signed-in session; supports inline hint override)
  const handleApplyCoupon = async (e, overrideCode = null) => {
    e?.preventDefault();
    if (!user?.id) {
      setAppliedCoupon(null);
      setCouponDiscount(0);
      setCouponSuccessMessage('');
      setCouponError('Please sign in to apply a coupon code.');
      return;
    }

    const rawCode = overrideCode ?? couponCodeInput;
    if (appliedCoupon?.code) {
      setCouponError(`Only one coupon can be used per order. Remove ${appliedCoupon.code} first.`);
      return;
    }
    if (String(rawCode || '').includes(',')) {
      setCouponError('Only one coupon code can be applied per order.');
      return;
    }
    const cleanCode = String(rawCode).trim().toUpperCase();
    if (!cleanCode) {
      setCouponError('Please enter a coupon code.');
      return;
    }
    if (overrideCode !== null) {
      setCouponCodeInput(cleanCode);
    }

    setIsCouponValidating(true);
    setCouponError('');
    setCouponSuccessMessage('');

    try {
      const cartItemsAmount = Math.max(0, (baseTotal || 0) - (discount || 0));
      const headers = await getAuthHeadersAsync();
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          code: cleanCode,
          cart_total: cartItemsAmount,
          phone: formPhone || user?.user_metadata?.phone || '',
          currency: (currentCountry?.currency || 'INR').toUpperCase(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.valid) {
        if (res.status === 401 || data?.code === 'LOGIN_REQUIRED') {
          setAppliedCoupon(null);
          setCouponDiscount(0);
          setCouponError(data.error || 'Please sign in to apply a coupon code.');
          return;
        }
        if (data?.code === 'FIRST_ORDER_ONLY' && cleanCode === FIRST_ORDER_COUPON_CODE) {
          setIsEligibleForFirstOrderPromo(false);
        }
        if (data?.code === 'COUPON_USER_LIMIT_REACHED' && cleanCode === NEW_YEAR_OFFER.couponCode) {
          setIsEligibleForNewYearPromo(false);
        }
        throw new Error(data.error || 'Invalid coupon code.');
      }

      setAppliedCoupon(data.coupon);
      setCouponDiscount(Number(data.discount_amount) || 0);
      setCouponSuccessMessage(data.message || `Coupon "${data.coupon?.code}" applied successfully!`);
      setCouponError('');
    } catch (err) {
      setAppliedCoupon(null);
      setCouponDiscount(0);
      setCouponError(err.message || 'Failed to apply coupon.');
      setCouponSuccessMessage('');
    } finally {
      setIsCouponValidating(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponDiscount(0);
    setCouponCodeInput('');
    setCouponError('');
    setCouponSuccessMessage('');
  };



  const handlePincodeChange = (val) => {
    setFormPincode(val);
    if (setPincode) setPincode(val);
    if (val && val.length >= 3 && checkPincode) {
      checkPincode();
    }
  };

  const paypalDepsKey = useMemo(() => {
    const itemsSignature = (items || [])
      .map((item) => `${item.productGroupKey || item.product?.id || ''}:${item.variantCode || item.variant?.code || ''}:${item.quantity || 1}`)
      .join('|');
    return JSON.stringify([
      itemsSignature,
      activeCountryCode,
      activeCurrency,
      shippingMode,
      senderCountry,
      shippingSpeed,
      activeIntlQuote?.partnerSlug || selectedShippingPartner || '',
      activeIntlQuote?.finalRateInr || 0,
      intlShippingResult.awaitingQuote,
      appliedCoupon?.code || '',
      couponDiscount,
      preferredSettlementCurrency,
    ]);
  }, [
    items,
    activeCountryCode,
    activeCurrency,
    shippingMode,
    senderCountry,
    shippingSpeed,
    activeIntlQuote?.partnerSlug,
    activeIntlQuote?.finalRateInr,
    selectedShippingPartner,
    intlShippingResult.awaitingQuote,
    appliedCoupon?.code,
    couponDiscount,
    preferredSettlementCurrency,
  ]);

  // Invalidate any pending PayPal order or recovery state when cart, destination, shipping, coupon, or settlement currency changes.
  // Skip initial mount, in-flight capture hydration, and initial async cart/country hydration so URL return recovery state is preserved.
  useEffect(() => {
    const currentItemsCount = (items || []).length;
    if (isLoading) {
      return;
    }

    if (prevPayPalDepsKeyRef.current === null) {
      prevPayPalDepsKeyRef.current = paypalDepsKey;
      prevItemsCountRef.current = currentItemsCount;
      prevCountryInitializedRef.current = isCountryInitialized;
      return;
    }

    const didHydrateItems = prevItemsCountRef.current === 0 && currentItemsCount > 0;
    const didHydrateCountry = !prevCountryInitializedRef.current && isCountryInitialized;
    prevItemsCountRef.current = currentItemsCount;
    prevCountryInitializedRef.current = isCountryInitialized;

    if (didHydrateItems || didHydrateCountry || inFlightRef.current) {
      prevPayPalDepsKeyRef.current = paypalDepsKey;
      return;
    }

    if (prevPayPalDepsKeyRef.current !== paypalDepsKey) {
      prevPayPalDepsKeyRef.current = paypalDepsKey;
      pendingPayPalOrderRef.current = null;
      paypalRetryCountRef.current = 0;
      setPayPalRecoveryState(null);
    }
  }, [paypalDepsKey, isLoading, items, isCountryInitialized]);

  const clearFieldError = (fieldKey) => {
    setFieldErrors((prev) => {
      if (!prev[fieldKey]) return prev;
      const next = { ...prev };
      delete next[fieldKey];
      return next;
    });
  };

  const getValidatedDeliveryDetails = () => {
    const errors = {};
    const effectiveEmail = (email || user?.email || '').trim();
    if (!effectiveEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveEmail)) {
      errors.email = 'Enter a valid email address for order confirmation.';
    }

    if (!formName.trim()) errors.formName = 'Enter the recipient full name.';
    if (!formPhone.trim()) errors.formPhone = 'Enter a valid contact phone number.';
    if (!formAddr1.trim()) errors.formAddr1 = 'Enter the delivery street address.';
    if (!formCity.trim()) errors.formCity = 'Enter the delivery city.';
    if (!formState.trim()) errors.formState = 'Enter the delivery state or province.';
    if (!formPincode.trim()) {
      errors.formPincode = activeCountryCode === 'IN' ? 'Enter the postal / pincode.' : 'Enter the ZIP / postal code.';
    }
    if (!/^[A-Z]{2}$/.test(activeCountryCode)) {
      errors.country = 'Select a valid destination country.';
    }

    if (shippingMode === 'dropship') {
      if (!senderName.trim()) errors.senderName = 'Enter your boutique or business name.';
      if (!senderPhone.trim()) errors.senderPhone = 'Enter your reseller contact phone.';
      if (!senderAddress.trim()) errors.senderAddress = 'Enter your reseller return address.';
      if (!senderCity.trim()) errors.senderCity = 'Enter your reseller city.';
      if (!senderState.trim()) errors.senderState = 'Enter your reseller state.';
      if (!senderPincode.trim()) errors.senderPincode = 'Enter your reseller postal code.';
      if (!dropshipBilledPrice || Number(dropshipBilledPrice) <= 0) {
        errors.dropshipBilledPrice = 'Enter a retail price greater than 0 for the parcel slip.';
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setOrderError('Please review the highlighted checkout fields below.');

      // Ensure custom address inputs are visible when a saved address lacked fields
      if (
        shippingMode === 'standard' &&
        !useCustomAddress &&
        (errors.formName || errors.formPhone || errors.formAddr1 || errors.formCity || errors.formState || errors.formPincode)
      ) {
        setUseCustomAddress(true);
      }

      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => {
          if (errorSummaryRef.current) {
            errorSummaryRef.current.focus();
            errorSummaryRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        });
      }
      return null;
    }

    setFieldErrors({});
    return {
      full_name: formName.trim(),
      phone_number: formPhone.trim(),
      address_line1: formAddr1.trim(),
      address_line2: formAddr2.trim() || null,
      city: formCity.trim(),
      state: formState.trim(),
      pincode: formPincode.trim(),
      country: currentCountry?.name || 'India',
      country_code: activeCountryCode,
      is_dropship: shippingMode === 'dropship',
      dropship_sender_name: shippingMode === 'dropship' ? senderName.trim() : null,
      dropship_sender_phone: shippingMode === 'dropship' ? senderPhone.trim() : null,
      dropship_sender_address: shippingMode === 'dropship' ? senderAddress.trim() : null,
      dropship_sender_city: shippingMode === 'dropship' ? senderCity.trim() : null,
      dropship_sender_state: shippingMode === 'dropship' ? senderState.trim() : null,
      dropship_sender_pincode: shippingMode === 'dropship' ? senderPincode.trim() : null,
      dropship_sender_country: shippingMode === 'dropship' ? senderCountry : null,
      dropship_packing_preference: shippingMode === 'dropship' ? packingPreference : null,
      dropship_billed_price: shippingMode === 'dropship' && dropshipBilledPrice ? Number(dropshipBilledPrice) : null,
      dropship_discount: shippingMode === 'dropship' && dropshipDiscount ? Number(dropshipDiscount) : null,
    };
  };

  const getItemsSnapshot = (sourceItems = items) =>
    (sourceItems || []).map((item) => {
      const pricing = productPricing[item.productGroupKey] || productPricing[item.product?.id];
      const isCompleteSet = pricing && pricing.completeSets > 0 && pricing.extraPieces === 0;
      const baseSingle = Number(
        (isCompleteSet
          ? (item.variant?.prices?.wholesale || item.variant?.prices?.b2b || item.variant?.prices?.mrp || item.variant?.prices?.offer)
          : null) ||
        item.variant?.prices?.b2r ||
        item.variant?.prices?.single ||
        item.variant?.prices?.reseller ||
        item.variant?.prices?.mrp ||
        item.variant?.prices?.offer ||
        item.product?.resellerPrice ||
        item.product?.price ||
        0
      );
      return {
        product_id: item.productGroupKey || item.product_id,
        product_title: item.product?.title || item.product_title || '',
        variant_code: item.variant?.code || item.variant_code || '',
        color: item.selectedColorName || item.color || '',
        quantity: item.quantity,
        price: baseSingle,
      };
    });

  const triggerReferralRecording = (orderId, itemsSnapshot, deliveryDetails, saleAmountFallback = 0) => {
    if (!orderId) return;
    const computedSale = (items || []).reduce(
      (sum, it) => sum + (Number(customerPrice(it.variant?.prices, priceAccess)) || 0) * (Number(it.quantity) || 1),
      0
    );
    const snapshot = (itemsSnapshot && itemsSnapshot.length > 0) ? itemsSnapshot : getItemsSnapshot(items);
    if (!snapshot.length) return;
    void recordReferral({
      orderId,
      buyerId: priceAccess?.userId || user?.id || null,
      buyerName: priceAccess?.buyerName || deliveryDetails?.full_name || formName || 'Guest Buyer',
      items: snapshot,
      saleAmount: computedSale > 0 ? computedSale : (Number(saleAmountFallback) || total || 0),
    });
  };
  triggerReferralRef.current = triggerReferralRecording;

  const resolveEffectivePayPalSettlement = () => {
    if (!PAYPAL_SUPPORTED_CURRENCIES.has(activeCurrency)) return 'USD';
    if (activeCurrency === 'USD') return 'USD';
    return preferredSettlementCurrency === 'USD' ? 'USD' : 'LOCAL';
  };

  // Shared create-order request body used by every gateway
  const buildCreateOrderBody = (deliveryDetails) => {
    const customBilledPriceNum = shippingMode === 'dropship' && dropshipBilledPrice ? Number(dropshipBilledPrice) : null;
    const customDiscountNum = shippingMode === 'dropship' && dropshipDiscount ? Number(dropshipDiscount) : null;
    const billingCurrency = isIndiaPayer ? 'INR' : activeCurrency;
    const slipCurrency = activeCurrency || 'INR';

    let resolvedNotes = dropshipNotes || '';
    if (customBilledPriceNum) {
      const slipPrefix = slipCurrency === 'INR' ? '₹' : `${slipCurrency} `;
      const priceTag = `Billed Price on Parcel Slip: ${slipPrefix}${customBilledPriceNum.toLocaleString(slipCurrency === 'INR' ? 'en-IN' : 'en-US')}`;
      const discTag = customDiscountNum ? ` | Discount on Slip: ${slipPrefix}${customDiscountNum.toLocaleString(slipCurrency === 'INR' ? 'en-IN' : 'en-US')}` : '';
      resolvedNotes = resolvedNotes ? `${resolvedNotes} | ${priceTag}${discTag}` : `${priceTag}${discTag}`;
    }

    const mappedItems = (items || []).map((item) => {
      const pricing = productPricing[item.productGroupKey] || productPricing[item.product?.id];
      const isCompleteSet = pricing && pricing.completeSets > 0 && pricing.extraPieces === 0;
      const baseSingle = Number(
        (isCompleteSet
          ? (item.variant?.prices?.wholesale || item.variant?.prices?.b2b || item.variant?.prices?.mrp || item.variant?.prices?.offer)
          : null) ||
        item.variant?.prices?.b2r ||
        item.variant?.prices?.single ||
        item.variant?.prices?.reseller ||
        item.variant?.prices?.mrp ||
        item.variant?.prices?.offer ||
        item.product?.resellerPrice ||
        item.product?.price ||
        0
      );
      const locPrice = getLocalizedPrice(baseSingle, currentCountry, exchangeRates);
      return {
        product_id: item.productGroupKey,
        product_title: item.product?.title || '',
        variant_code: item.variant?.code || '',
        color: item.selectedColorName || 'Standard',
        quantity: item.quantity,
        price: isIndiaPayer ? (locPrice.markedUpBasePrice || baseSingle) : locPrice.finalPrice,
        base_inr_price: locPrice.markedUpBasePrice || baseSingle,
        original_inr_price: baseSingle,
        weight: Number(item.product?.weight ?? item.weight ?? 1.2),
        custom_billed_price: customBilledPriceNum,
        custom_discount: customDiscountNum,
      };
    });

    const body = {
      user_id: user?.id || null,
      email: (email || user?.email || '').trim(),
      shipping_mode: shippingMode,
      shipping_speed: shippingSpeed,
      shipping_partner: isInternationalDestination ? (activeIntlQuote?.partnerSlug || selectedShippingPartner || null) : null,
      shipping_partner_name: isInternationalDestination ? (activeIntlQuote?.partnerName || null) : null,
      shipping_zone: isInternationalDestination ? (activeIntlQuote?.zoneKey || null) : null,
      billed_weight_kg: isInternationalDestination
        ? (intlShippingResult.billedSlabKg || billedWeightKg)
        : billedWeightKg,
      shipping_amount: isIndiaPayer ? shippingAmountInr : shippingFee,
      shipping_amount_inr: shippingAmountInr,
      delivery_details: deliveryDetails,
      dropship_details: {
        sender_name: senderName,
        sender_phone: senderPhone,
        sender_address: senderAddress,
        sender_city: senderCity,
        sender_state: senderState,
        sender_pincode: senderPincode,
        sender_country: senderCountry,
        packing_preference: packingPreference,
        custom_billed_price: customBilledPriceNum,
        custom_discount: customDiscountNum,
        slip_currency: slipCurrency,
      },
      items: mappedItems,
      total_amount: isIndiaPayer ? markedUpInrTotal : total,
      currency: billingCurrency,
      currency_symbol: isIndiaPayer ? '₹' : (currentCountry?.currencySymbol || '$'),
      base_inr_total: markedUpInrTotal,
      country_code: activeCountryCode,
      country_name: currentCountry?.name || 'India',
      markup_percent: Number(currentCountry?.markupPercent || 0),
      coupon_code: appliedCoupon ? appliedCoupon.code : null,
      coupon_discount: isIndiaPayer ? (couponDiscountInr || 0) : (couponDiscount || 0),
      coupon_discount_inr: couponDiscountInr || 0,
      notes: resolvedNotes,
    };

    if (!isIndiaPayer && paymentGateway === 'paypal') {
      body.preferred_settlement_currency = resolveEffectivePayPalSettlement();
    }

    if (isPartialCodActive) {
      body.is_partial_cod = true;
      body.payment_mode = 'partial_cod';
    }

    return body;
  };

  // Shared capture & structured error recovery used by JS SDK v6 onApprove, return URL, and verification retry
  const capturePayPalOrder = async ({
    paypalOrderId,
    dbOrderId,
    deliveryDetails = {},
    itemsSnapshot = [],
    fallbackSummary = {},
  }) => {
    const headers = await getAuthHeadersAsync();
    const res = await fetch('/api/paypal/capture-order', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        paypal_order_id: paypalOrderId,
        token: paypalOrderId,
        db_order_id: dbOrderId || undefined,
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok && data.success && (data.is_paid || data.already_paid || data.is_pending)) {
      const resolvedId = data.db_order_id || data.order_id || dbOrderId;
      const resolvedCurrency = data.display_currency || fallbackSummary.currency || activeCurrency;
      const resolvedTotal = data.display_amount ?? fallbackSummary.total ?? total;
      const isPendingClearance = Boolean(data.is_pending && !data.is_paid && !data.already_paid);

      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {}
      try {
        window.sessionStorage.removeItem(PAYPAL_RETURN_CTX_STORAGE_KEY);
      } catch {}

      pendingPayPalOrderRef.current = null;
      paypalRetryCountRef.current = 0;
      setPayPalRecoveryState(null);
      setOrderError('');

      setCreatedOrder({
        id: resolvedId,
        orderNumber: data.order_number || (resolvedId ? String(resolvedId).slice(0, 8).toUpperCase() : 'ORD-PP'),
        total: resolvedTotal,
        currency: resolvedCurrency,
        currencySymbol: resolvedCurrency === 'USD' ? '$' : (currentCountry?.currencySymbol || ''),
        settlementCurrency: data.settlement_currency || null,
        settlementAmount: data.settlement_amount ?? null,
        paymentMethod: 'paypal',
        paymentStatus: isPendingClearance ? 'PENDING' : 'COMPLETED',
        paymentStatusReason: data.reason || data.capture_status || null,
        paypalOrderId: data.paypal_order_id || paypalOrderId,
        paypalCaptureId: data.paypal_capture_id || null,
        deliveryDetails,
        cfOrderId: data.paypal_order_id || paypalOrderId,
        couponCode: fallbackSummary.couponCode ?? appliedCoupon?.code,
        couponDiscount: fallbackSummary.couponDiscount ?? couponDiscount,
      });

      triggerReferralRecording(resolvedId, itemsSnapshot, deliveryDetails, resolvedTotal);
      if (clearCart) clearCart();
      setOrderSuccess(true);
      return { ok: true };
    }

    const code = String(data.code || data.issue || '').toUpperCase();
    const actionUrl =
      data.payer_action_url ||
      data.approve_url ||
      pendingPayPalOrderRef.current?.approve_url ||
      null;

    if (code === 'INSTRUMENT_DECLINED') {
      if (paypalRetryCountRef.current < 3 && pendingPayPalOrderRef.current?.paypal_order_id) {
        setPayPalRecoveryState({
          type: 'INSTRUMENT_DECLINED',
          message: data.error || 'Your card or payment method was declined by PayPal. Please retry with another funding source.',
          actionUrl,
          retryCount: paypalRetryCountRef.current,
          canRetry: true,
        });
      } else {
        pendingPayPalOrderRef.current = null;
        setPayPalRecoveryState({
          type: 'MAX_NUMBER_OF_PAYMENT_ATTEMPTS_EXCEEDED',
          message: 'Maximum retry attempts reached on this payment session. Start a fresh PayPal checkout or pay via Bank Wire.',
          actionUrl: null,
          retryCount: paypalRetryCountRef.current,
          canRetry: false,
        });
      }
    } else if (code === 'PAYER_ACTION_REQUIRED') {
      setPayPalRecoveryState({
        type: 'PAYER_ACTION_REQUIRED',
        message: data.error || 'PayPal requires additional verification (e.g. 3D Secure) before completing payment.',
        actionUrl,
        retryCount: paypalRetryCountRef.current,
        canRetry: Boolean(pendingPayPalOrderRef.current?.paypal_order_id),
      });
    } else if (code === 'MAX_NUMBER_OF_PAYMENT_ATTEMPTS_EXCEEDED') {
      pendingPayPalOrderRef.current = null;
      setPayPalRecoveryState({
        type: 'MAX_NUMBER_OF_PAYMENT_ATTEMPTS_EXCEEDED',
        message: data.error || 'Maximum payment attempts exceeded for this PayPal order. Start a new PayPal checkout.',
        actionUrl: null,
        retryCount: paypalRetryCountRef.current,
        canRetry: false,
      });
    } else if (code === 'PAYER_CANNOT_PAY') {
      pendingPayPalOrderRef.current = null;
      setPayPalRecoveryState({
        type: 'PAYER_CANNOT_PAY',
        message: data.error || 'This PayPal funding source cannot complete this transaction. Try a different card/PayPal account or SBI Bank Wire.',
        actionUrl: null,
        retryCount: paypalRetryCountRef.current,
        canRetry: false,
      });
    } else if (code === 'ORDER_NOT_APPROVED' && actionUrl) {
      setPayPalRecoveryState({
        type: 'ORDER_NOT_APPROVED',
        message: data.error || 'PayPal approval was not completed yet. Continue approval or retry.',
        actionUrl,
        retryCount: paypalRetryCountRef.current,
        canRetry: Boolean(pendingPayPalOrderRef.current?.paypal_order_id),
      });
    } else {
      setOrderError(data.error || 'PayPal payment could not be captured. You can retry whenever you are ready.');
    }

    return { ok: false, code };
  };
  capturePayPalOrderRef.current = capturePayPalOrder;

  // Persist the delivery address if the customer asked us to (shared by every gateway)
  const saveAddressIfRequested = async (deliveryDetails) => {
    if (saveToAccount && user?.id && isSupabaseConfigured && shippingMode === 'standard' && useCustomAddress) {
      try {
        await supabase.from('addresses').insert({
          user_id: user.id,
          full_name: deliveryDetails.full_name,
          phone_number: deliveryDetails.phone_number,
          address_line1: deliveryDetails.address_line1,
          address_line2: deliveryDetails.address_line2,
          city: deliveryDetails.city,
          state: deliveryDetails.state,
          pincode: deliveryDetails.pincode,
          country: deliveryDetails.country || currentCountry?.name || 'India',
        });
      } catch (err) {
        console.error('Error saving address:', err);
      }
    }
  };

  // PayPal JS SDK v6 primary flow with automatic hosted redirect fallback
  const handlePayPalCheckout = async (deliveryDetails, existingPendingOrder = null) => {
    setOrderError('');
    setPayPalRecoveryState(null);

    const requestBody = buildCreateOrderBody(deliveryDetails);
    const itemsSnapshot = existingPendingOrder?.itemsSnapshot?.length
      ? existingPendingOrder.itemsSnapshot
      : getItemsSnapshot(items);
    const fallbackSummary = {
      total: existingPendingOrder?.total ?? total,
      currency: existingPendingOrder?.currency || activeCurrency,
      couponCode: existingPendingOrder?.couponCode ?? appliedCoupon?.code,
      couponDiscount: existingPendingOrder?.couponDiscount ?? couponDiscount,
    };

    // Save non-sensitive return context in case browser executes a full-page redirect
    try {
      window.sessionStorage.setItem(
        PAYPAL_RETURN_CTX_STORAGE_KEY,
        JSON.stringify({
          db_order_id: existingPendingOrder?.db_order_id || null,
          paypal_order_id: existingPendingOrder?.paypal_order_id || null,
          approve_url: existingPendingOrder?.approve_url || null,
          deliveryDetails,
          itemsSnapshot,
          fallbackSummary,
        })
      );
    } catch {
      // Ignore private-browsing storage failure
    }

    const createOrderPromiseFn = async () => {
      if (existingPendingOrder?.paypal_order_id) {
        pendingPayPalOrderRef.current = existingPendingOrder;
        return { orderId: existingPendingOrder.paypal_order_id };
      }

      const res = await fetch('/api/paypal/create-order', {
        method: 'POST',
        headers: getAuthHeadersSync(),
        body: JSON.stringify(requestBody),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.paypal_order_id) {
        throw new Error(data.error || 'Failed to initialize PayPal checkout.');
      }

      const pendingObj = {
        paypal_order_id: data.paypal_order_id,
        db_order_id: data.db_order_id,
        order_number: data.order_number,
        approve_url: data.approve_url || null,
        total: data.display_amount ?? total,
        currency: data.display_currency || activeCurrency,
        settlement_currency: data.settlement_currency,
        settlement_amount: data.settlement_amount,
        deliveryDetails,
        itemsSnapshot,
      };
      pendingPayPalOrderRef.current = pendingObj;

      try {
        window.sessionStorage.setItem(
          PAYPAL_RETURN_CTX_STORAGE_KEY,
          JSON.stringify({
            db_order_id: data.db_order_id,
            paypal_order_id: data.paypal_order_id,
            approve_url: data.approve_url || null,
            deliveryDetails,
            itemsSnapshot,
            fallbackSummary,
          })
        );
      } catch {}

      return { orderId: data.paypal_order_id };
    };

    const shouldUseRedirectFallback =
      isInAppWebView() ||
      paypalSdkRef.current.status !== 'ready' ||
      !paypalSdkRef.current.sdkInstance ||
      typeof paypalSdkRef.current.sdkInstance.createPayPalOneTimePaymentSession !== 'function';

    try {
      if (shouldUseRedirectFallback) {
        await createOrderPromiseFn();
        const approveUrl = pendingPayPalOrderRef.current?.approve_url;
        if (!approveUrl) {
          throw new Error('PayPal checkout redirect URL was unavailable. Please refresh and try again.');
        }
        window.location.assign(approveUrl);
        return;
      }

      const sdkInstance = paypalSdkRef.current.sdkInstance;
      const paymentSession = sdkInstance.createPayPalOneTimePaymentSession({
        async onApprove(approveData) {
          const pending = pendingPayPalOrderRef.current || existingPendingOrder;
          const approvedOrderId = approveData?.orderId || pending?.paypal_order_id;
          try {
            await capturePayPalOrder({
              paypalOrderId: approvedOrderId,
              dbOrderId: pending?.db_order_id || null,
              deliveryDetails: pending?.deliveryDetails || deliveryDetails,
              itemsSnapshot: pending?.itemsSnapshot || itemsSnapshot,
              fallbackSummary,
            });
          } finally {
            inFlightRef.current = false;
            setIsSubmitting(false);
          }
        },
        onCancel() {
          const pending = pendingPayPalOrderRef.current;
          pendingPayPalOrderRef.current = null;
          setPayPalRecoveryState(null);
          setOrderError('PayPal payment was cancelled. You can retry whenever you are ready.');
          inFlightRef.current = false;
          setIsSubmitting(false);
          if (pending?.db_order_id || pending?.paypal_order_id) {
            fetch('/api/paypal/cancel-order', {
              method: 'POST',
              headers: getAuthHeadersSync(),
              body: JSON.stringify({
                db_order_id: pending.db_order_id,
                paypal_order_id: pending.paypal_order_id,
              }),
              keepalive: true,
            }).catch(() => {});
          }
        },
        onError(err) {
          console.error('[PayPal SDK v6] Session error:', err);
          const pending = pendingPayPalOrderRef.current;
          inFlightRef.current = false;
          setIsSubmitting(false);
          if (pending?.approve_url && err?.isRecoverable) {
            window.location.assign(pending.approve_url);
            return;
          }
          setOrderError(err?.message || 'PayPal checkout encountered an error. You can retry whenever you are ready.');
          if (pending?.approve_url) {
            setPayPalRecoveryState({
              type: 'SDK_FALLBACK',
              message: 'The PayPal popup could not complete here. Continue securely using PayPal hosted checkout.',
              actionUrl: pending.approve_url,
              retryCount: paypalRetryCountRef.current,
              canRetry: false,
            });
          }
        },
      });

      const createOrderPromise = createOrderPromiseFn();
      const modesToTry = ['auto', 'modal', 'popup'];
      let started = false;
      let lastStartError = null;

      for (const presentationMode of modesToTry) {
        try {
          await paymentSession.start({ presentationMode }, createOrderPromise);
          started = true;
          break;
        } catch (startErr) {
          lastStartError = startErr;
          if (startErr?.isRecoverable) continue;
          break;
        }
      }

      if (!started) {
        // Ensure any order creation rejection surfaces directly rather than redirecting
        await createOrderPromise;
        const approveUrl = pendingPayPalOrderRef.current?.approve_url;
        if (approveUrl) {
          window.location.assign(approveUrl);
          return;
        }
        throw lastStartError || new Error('Unable to launch PayPal checkout window.');
      }
    } catch (err) {
      console.error('[handlePayPalCheckout] Error:', err);
      setOrderError(err.message || 'PayPal payment initiation failed. Please try again.');
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleRetryPayPalSession = () => {
    const pending = pendingPayPalOrderRef.current;
    if (!pending?.paypal_order_id || inFlightRef.current || isSubmitting) return;
    if (paypalRetryCountRef.current >= 3) {
      pendingPayPalOrderRef.current = null;
      setPayPalRecoveryState({
        type: 'MAX_NUMBER_OF_PAYMENT_ATTEMPTS_EXCEEDED',
        message: 'Maximum retry attempts reached. Please start a fresh PayPal checkout or switch payment method.',
        actionUrl: null,
        retryCount: paypalRetryCountRef.current,
        canRetry: false,
      });
      return;
    }

    paypalRetryCountRef.current += 1;
    inFlightRef.current = true;
    setIsSubmitting(true);
    handlePayPalCheckout(pending.deliveryDetails, pending);
  };

  const handleVerifyPendingPayPalCapture = async () => {
    const pending = pendingPayPalOrderRef.current;
    if (!pending?.paypal_order_id || inFlightRef.current || isSubmitting) return;
    inFlightRef.current = true;
    setIsSubmitting(true);
    try {
      await capturePayPalOrder({
        paypalOrderId: pending.paypal_order_id,
        dbOrderId: pending.db_order_id,
        deliveryDetails: pending.deliveryDetails || {},
        itemsSnapshot: pending.itemsSnapshot || [],
        fallbackSummary: {
          total: pending.total ?? total,
          currency: pending.currency || activeCurrency,
          couponCode: appliedCoupon?.code,
          couponDiscount,
        },
      });
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  // SBI Direct Bank Transfer (International SWIFT / Wire)
  const handleBankTransferCheckout = async (deliveryDetails) => {
    setOrderError('');

    try {
      const headers = await getAuthHeadersAsync();
      const res = await fetch('/api/bank-transfer/create-order', {
        method: 'POST',
        headers,
        body: JSON.stringify(buildCreateOrderBody(deliveryDetails)),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to create bank transfer order.');
      }

      setCreatedOrder({
        id: data.db_order_id,
        orderNumber: data.order_number,
        total: data.order_amount || total,
        currency: data.order_currency || activeCurrency || 'USD',
        currencySymbol: currentCountry?.currencySymbol || '$',
        paymentMethod: 'bank_transfer',
        paymentStatus: 'PENDING',
        deliveryDetails,
        bankDetails: data.bank_details,
        purposeNote: data.purpose_note,
        couponCode: appliedCoupon?.code,
        couponDiscount: couponDiscount,
      });

      triggerReferralRecording(data.db_order_id, getItemsSnapshot(items), deliveryDetails, data.order_amount || total);
      if (clearCart) clearCart();
      setOrderSuccess(true);
    } catch (err) {
      console.error('[handleBankTransferCheckout] Error:', err);
      setOrderError(err.message || 'Failed to place bank transfer order. Please try again.');
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSubmitWireProof = async (e) => {
    e?.preventDefault();
    if (!wireReferenceInput.trim()) {
      setWireProofStatus({ state: 'error', message: 'Please enter your SWIFT / bank wire reference number.' });
      return;
    }
    setWireProofStatus({ state: 'submitting', message: '' });
    try {
      const res = await fetch('/api/bank-transfer/submit-proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          db_order_id: createdOrder?.id,
          order_number: createdOrder?.orderNumber,
          wire_reference: wireReferenceInput.trim(),
          sender_bank: wireSenderBankInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not save transfer reference.');
      }
      setWireProofStatus({ state: 'submitted', message: data.message || 'Transfer reference saved! Our team will verify with SBI.' });
    } catch (err) {
      setWireProofStatus({ state: 'error', message: err.message || 'Failed to submit transfer reference.' });
    }
  };

  const copyBankField = (label, value) => {
    if (!value || typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(String(value)).then(() => {
      setCopiedBankField(label);
      setTimeout(() => setCopiedBankField(''), 2000);
    }).catch(() => {});
  };

  // PhonePe: create order on the server, then redirect the customer to PhonePe's hosted checkout.
  const handlePhonePeCheckout = async (deliveryDetails) => {
    setOrderError('');

    const itemsSnapshot = getItemsSnapshot(items);
    try {
      window.sessionStorage.setItem(
        PAYPAL_RETURN_CTX_STORAGE_KEY,
        JSON.stringify({
          deliveryDetails,
          itemsSnapshot,
          isPartialCod: isPartialCodActive,
          codAdvanceAmount: isPartialCodActive ? codBreakdown.advanceInr : 0,
          codBalanceDue: isPartialCodActive ? codBreakdown.balanceDueInr : 0,
          fallbackSummary: {
            total: markedUpInrTotal,
            currency: 'INR',
            couponCode: appliedCoupon?.code,
            couponDiscount: couponDiscountInr,
          },
        })
      );
    } catch {}

    try {
      const headers = await getAuthHeadersAsync();
      const res = await fetch('/api/phonepe/create-order', {
        method: 'POST',
        headers,
        body: JSON.stringify(buildCreateOrderBody(deliveryDetails)),
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.redirect_url) {
        throw new Error(data.error || 'Failed to initialize PhonePe payment.');
      }

      window.location.assign(data.redirect_url);
    } catch (err) {
      console.error('[handlePhonePeCheckout] Error:', err);
      setOrderError(err.message || 'Payment initiation failed. Please try again.');
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleCashfreeCheckout = async (deliveryDetails) => {
    setOrderError('');

    const itemsSnapshot = getItemsSnapshot(items);
    try {
      const headers = await getAuthHeadersAsync();
      const res = await fetch('/api/cashfree/create-order', {
        method: 'POST',
        headers,
        body: JSON.stringify(buildCreateOrderBody(deliveryDetails)),
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.payment_session_id) {
        throw new Error(data.error || 'Failed to initialize payment gateway order.');
      }

      const envMode = (data.environment || process.env.NEXT_PUBLIC_CASHFREE_ENVIRONMENT || 'SANDBOX').toLowerCase() === 'production'
        ? 'production'
        : 'sandbox';

      const { load: loadCashfree } = await getCashfreeSdk();
      const cashfree = await loadCashfree({ mode: envMode });
      if (!cashfree) {
        throw new Error('Cashfree Payment Gateway SDK failed to initialize.');
      }

      const checkoutResult = await cashfree.checkout({
        paymentSessionId: data.payment_session_id,
        redirectTarget: '_modal',
        appearance: {
          width: '650px',
          height: '780px',
        },
      });

      if (checkoutResult?.error) {
        setOrderError('Payment was cancelled. You can retry whenever you are ready.');

        if (data.db_order_id || data.order_id) {
          fetch('/api/cashfree/cancel-order', {
            method: 'POST',
            headers: getAuthHeadersSync(),
            body: JSON.stringify({
              db_order_id: data.db_order_id,
              order_id: data.order_id,
            }),
            keepalive: true,
          }).catch((err) => console.warn('Failed to clean up cancelled pending order:', err));
        }
        return;
      }

      if (checkoutResult?.redirect) {
        return;
      }

      const verifyRes = await fetch('/api/cashfree/verify-order', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          order_id: data.order_id,
          db_order_id: data.db_order_id,
        }),
      });

      const verifyData = await verifyRes.json();
      if (verifyData.success && (verifyData.is_paid || verifyData.order_status === 'PAID')) {
        const isPartial = Boolean(verifyData.is_partial_cod || data.is_partial_cod || isPartialCodActive);
        const fullTotal = Number(verifyData.total_amount || data.total_amount || markedUpInrTotal);
        const advAmt = isPartial ? Number(verifyData.cod_advance_amount || data.cod_advance_amount || verifyData.order_amount || 0) : 0;
        const balDue = isPartial ? Number(verifyData.cod_balance_due ?? data.cod_balance_due ?? Math.max(0, fullTotal - advAmt)) : 0;
        setCreatedOrder({
          id: data.db_order_id,
          orderNumber: verifyData.order_number || data.order_number || (data.db_order_id || '').slice(0, 8).toUpperCase(),
          total: fullTotal,
          currency: verifyData.order_currency || data.order_currency || 'INR',
          currencySymbol: '₹',
          paymentMethod: isPartial ? 'partial_cod' : 'cashfree',
          paymentGateway: 'cashfree',
          paymentStatus: isPartial ? 'PARTIALLY_PAID' : 'COMPLETED',
          codAdvanceAmount: advAmt,
          codBalanceDue: balDue,
          deliveryDetails,
          cfOrderId: data.order_id,
          couponCode: appliedCoupon?.code,
          couponDiscount: couponDiscountInr,
        });

        const rawSaleAmount = items.reduce((sum, it) => sum + (Number(customerPrice(it.variant?.prices, priceAccess)) || 0) * (Number(it.quantity) || 1), 0);
        const netSaleAmount = rawSaleAmount > 0
          ? Math.max(0, rawSaleAmount - (Number(couponDiscountInr) || 0))
          : Math.max(0, (Number(total) || 0) - (Number(shippingFee) || 0));

        triggerReferralRecording(data.db_order_id, itemsSnapshot, deliveryDetails, netSaleAmount || fullTotal);
        if (clearCart) clearCart();
        setOrderSuccess(true);
      } else {
        setOrderError(`Payment status: ${verifyData.order_status || 'Unconfirmed'}. If funds were deducted, your order will automatically be confirmed via webhook.`);
      }
    } catch (err) {
      console.error('[handleCashfreeCheckout] Error:', err);
      setOrderError(err.message || 'Payment initiation failed. Please try again.');
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleRequestShippingQuote = async (deliveryDetails) => {
    setOrderError('');

    try {
      const headers = await getAuthHeadersAsync();
      const body = {
        action: 'request_shipping_quote',
        ...buildCreateOrderBody(deliveryDetails),
      };
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit shipping quote request.');
      }

      const resolvedOrderNum = data.orderNumber || data.order_number || (data.orderId ? String(data.orderId).slice(0, 8).toUpperCase() : 'ORD-QUOTE');
      setCreatedOrder({
        id: data.orderId || data.id,
        orderNumber: resolvedOrderNum,
        status: data.status || 'awaiting_shipping_quote',
        total: isIndiaPayer ? markedUpInrTotal : total,
        currency: isIndiaPayer ? 'INR' : activeCurrency,
        currencySymbol: isIndiaPayer ? '₹' : (currentCountry?.currencySymbol || '$'),
        paymentMethod: 'quote_request',
        paymentStatus: 'AWAITING_QUOTE',
        billedWeightKg: intlShippingResult.billedSlabKg || billedWeightKg,
        deliveryDetails,
        couponCode: appliedCoupon?.code,
        couponDiscount: isIndiaPayer ? couponDiscountInr : couponDiscount,
      });

      if (clearCart) clearCart();
      setOrderSuccess(true);
    } catch (err) {
      console.error('[handleRequestShippingQuote] Error:', err);
      setOrderError(err.message || 'Unable to submit shipping quote request. Please try again.');
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleProceedToPayment = (e) => {
    e?.preventDefault();
    if (!items.length || inFlightRef.current || isSubmitting) return;
    setOrderError('');

    // Validate form synchronously BEFORE acquiring mutex so validation never leaves lock held
    const deliveryDetails = getValidatedDeliveryDetails();
    if (!deliveryDetails) return;

    inFlightRef.current = true;
    setIsSubmitting(true);

    // Fire saved-address persistence non-blocking so popup user gestures stay intact
    void saveAddressIfRequested(deliveryDetails);

    const gaSnap = lastCheckoutSnapshotRef.current;
    const gaTier = isInternationalDestination
      ? (intlShippingResult.awaitingQuote ? 'quote_request' : (activeIntlQuote?.partnerName || 'international'))
      : (shippingSpeed === 'expedited' ? 'expedited' : 'standard');
    const gaCoupon = appliedCoupon?.code || undefined;
    const gaValue = Number(gaSnap.inrValue || markedUpInrTotal || 0);

    if (shippingInfoTrackedRef.current !== gaTier) {
      shippingInfoTrackedRef.current = gaTier;
      trackAddShippingInfo({
        currency: 'INR',
        value: gaValue,
        shipping_tier: gaTier,
        coupon: gaCoupon,
        items: gaSnap.items,
      });
    }

    const emitPaymentInfo = (paymentType) => {
      if (!paymentType || paymentInfoTrackedRef.current) return;
      paymentInfoTrackedRef.current = true;
      trackAddPaymentInfo({
        currency: 'INR',
        value: gaValue,
        payment_type: paymentType,
        coupon: gaCoupon,
        items: gaSnap.items,
      });
    };

    // Unmapped international destination -> create awaiting_shipping_quote order without instant payment
    if (isInternationalDestination && intlShippingResult.awaitingQuote) {
      emitPaymentInfo('quote_request');
      handleRequestShippingQuote(deliveryDetails);
      return;
    }

    if (!isIndiaPayer) {
      if (paymentGateway === 'paypal' && PAYPAL_ENABLED) {
        emitPaymentInfo('paypal');
        handlePayPalCheckout(deliveryDetails);
      } else if (paymentGateway === 'bank_transfer' && BANK_TRANSFER_ENABLED) {
        emitPaymentInfo('bank_transfer');
        handleBankTransferCheckout(deliveryDetails);
      } else {
        inFlightRef.current = false;
        setIsSubmitting(false);
        setOrderError('International online payments (PayPal & Bank Wire) are coming soon. Please contact our export desk on WhatsApp to complete this order.');
      }
      return;
    }

    if (paymentGateway === 'phonepe' && PHONEPE_ENABLED) {
      emitPaymentInfo('phonepe');
      handlePhonePeCheckout(deliveryDetails);
    } else {
      emitPaymentInfo('cashfree');
      handleCashfreeCheckout(deliveryDetails);
    }
  };

  const fieldInputAria = (fieldKey) => ({
    'aria-invalid': fieldErrors[fieldKey] ? 'true' : 'false',
    'aria-describedby': fieldErrors[fieldKey] ? `error-${fieldKey}` : undefined,
  });

  const renderFieldError = (fieldKey) =>
    fieldErrors[fieldKey] ? (
      <span id={`error-${fieldKey}`} className="checkout-field-error">
        {fieldErrors[fieldKey]}
      </span>
    ) : null;

  if ((isLoading || (isSubmitting && !items.length)) && !orderSuccess) {
    return (
      <div className="checkout-page-container" style={{ justifyContent: 'center', alignItems: 'center', minHeight: '60vh', padding: '60px 20px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', maxWidth: '440px', margin: '0 auto' }}>
          <div className="checkout-loading-spinner" />
          <p style={{ color: 'var(--muted)', fontSize: 'var(--text-base)', marginTop: '16px', fontWeight: '500' }}>
            {isSubmitting ? 'Confirming your payment with the gateway...' : 'Loading your order items...'}
          </p>
        </div>
      </div>
    );
  }

  if (!items.length && !orderSuccess) {
    return (
      <div className="checkout-page-container" style={{ justifyContent: 'center', alignItems: 'center', padding: '60px 20px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', maxWidth: '480px', margin: '0 auto' }}>
          <ShoppingBag size={56} style={{ color: 'var(--muted)', marginBottom: '16px' }} />
          {orderError || paypalRecoveryState ? (
            <>
              <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: '700', marginBottom: '10px', color: 'var(--red-800)' }}>
                Payment Was Not Completed
              </h2>
              <div className="paypal-retry-banner is-error" role="alert" style={{ textAlign: 'left', marginBottom: '20px', width: '100%' }}>
                <div>{paypalRecoveryState?.message || orderError}</div>
                {(paypalRecoveryState?.actionUrl || paypalRecoveryState?.canRetry) && (
                  <div className="paypal-retry-actions">
                    {paypalRecoveryState?.canRetry && paypalRecoveryState?.type === 'INSTRUMENT_DECLINED' && (
                      <button
                        type="button"
                        className="paypal-retry-btn"
                        disabled={isSubmitting}
                        onClick={handleRetryPayPalSession}
                      >
                        Retry Payment with Another Method
                      </button>
                    )}
                    {paypalRecoveryState?.actionUrl && (
                      <a
                        href={paypalRecoveryState.actionUrl}
                        className={paypalRecoveryState?.type === 'INSTRUMENT_DECLINED' && paypalRecoveryState?.canRetry ? 'paypal-secondary-btn' : 'paypal-retry-btn'}
                        rel="noopener noreferrer"
                      >
                        Complete Payment on PayPal
                      </a>
                    )}
                    {paypalRecoveryState?.canRetry && paypalRecoveryState?.type !== 'INSTRUMENT_DECLINED' && (
                      <button
                        type="button"
                        className={paypalRecoveryState?.actionUrl ? 'paypal-secondary-btn' : 'paypal-retry-btn'}
                        disabled={isSubmitting}
                        onClick={handleVerifyPendingPayPalCapture}
                      >
                        Check Payment Status
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: '700', marginBottom: '10px' }}>Your checkout cart is empty</h2>
              <p style={{ color: 'var(--muted)', fontSize: 'var(--text-base)', marginBottom: '24px' }}>
                Explore our curated luxury textile catalogue to add items to your cart.
              </p>
            </>
          )}
          <button
            type="button"
            className="checkout-submit-btn"
            onClick={() => navigate('catalogue')}
            style={{ width: 'auto', padding: '0 28px', margin: '0 auto' }}
          >
            <ArrowLeft size={18} /> Return to Catalogue
          </button>
        </div>
      </div>
    );
  }

  if (orderSuccess) {
    const recipient = createdOrder?.deliveryDetails || {};
    const orderRef = createdOrder?.orderNumber || (createdOrder?.id ? String(createdOrder.id).slice(0, 8).toUpperCase() : 'ORD-NEW');
    const orderTotal = createdOrder?.total ?? total;
    const orderCurr = String(createdOrder?.currency || currentCountry?.currency || 'INR').toUpperCase();
    const orderCurrFrac = PAYPAL_ZERO_DECIMAL_CURRENCIES.has(orderCurr) ? 0 : 2;
    const isQuoteRequestOrder = createdOrder?.paymentMethod === 'quote_request' || createdOrder?.status === 'awaiting_shipping_quote';
    const isBankTransferOrder = createdOrder?.paymentMethod === 'bank_transfer';
    const isPayPalOrder = createdOrder?.paymentMethod === 'paypal';
    const isPartialCodOrderSuccess = createdOrder?.paymentMethod === 'partial_cod' || Number(createdOrder?.codAdvanceAmount || 0) > 0;
    const codAdvancePaid = isPartialCodOrderSuccess ? Number(createdOrder?.codAdvanceAmount || 0) : 0;
    const codBalanceRemaining = isPartialCodOrderSuccess
      ? (createdOrder?.codBalanceDue != null ? Number(createdOrder.codBalanceDue) : Math.max(0, Number(orderTotal || 0) - codAdvancePaid))
      : 0;
    const isPendingClearance = createdOrder?.paymentStatus === 'PENDING' && !isBankTransferOrder && !isQuoteRequestOrder;
    const settlementCurr = String(createdOrder?.settlementCurrency || '').toUpperCase();
    const settlementAmt = Number(createdOrder?.settlementAmount || 0);
    const hasSeparateSettlement = isPayPalOrder && settlementCurr && settlementAmt > 0 && settlementCurr !== orderCurr;

    const underlyingGatewayLabel = String(createdOrder?.paymentGateway || '').toLowerCase() === 'phonepe'
      ? 'PhonePe'
      : 'Cashfree Payment Gateway';

    const gatewayLabel = isPartialCodOrderSuccess
      ? `Partial COD (${underlyingGatewayLabel} Advance)`
      : isPayPalOrder
        ? 'PayPal'
        : createdOrder?.paymentMethod === 'phonepe'
          ? 'PhonePe'
          : isBankTransferOrder
            ? 'SBI International Bank Wire (SWIFT)'
            : isQuoteRequestOrder
              ? 'Manual Export Shipping Quote'
              : 'Cashfree Payment Gateway';

    const trackingPath = `/order-tracking/${encodeURIComponent(orderRef || createdOrder?.id || '')}`;
    const confirmedDate = createdOrder?.createdAt ? new Date(createdOrder.createdAt) : new Date();
    const formattedDateTime = Number.isNaN(confirmedDate.getTime())
      ? ''
      : new Intl.DateTimeFormat('en-IN', {
          day: '2-digit',
          month: '2-digit',
          year: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(confirmedDate).replace(',', '');
    const recipientName = recipient.full_name || formName;
    const recipientPhone = recipient.phone_number || formPhone;
    const destinationParts = [
      recipient.address_line1 || formAddr1,
      recipient.city || formCity,
      recipient.state || formState,
    ].filter(Boolean).join(', ');
    const destinationPincode = recipient.pincode || formPincode;
    const destinationCountry = recipient.country || currentCountry?.name;
    const destinationText = [
      destinationParts ? `${destinationParts}${destinationPincode ? ` - ${destinationPincode}` : ''}` : destinationPincode,
      destinationCountry,
    ].filter(Boolean).join(', ');

    const handleViewOrderAction = () => {
      if (isQuoteRequestOrder && typeof window !== 'undefined') {
        window.location.assign(trackingPath);
        return;
      }
      if (user?.id) {
        navigate('account');
      } else if (typeof window !== 'undefined') {
        window.location.assign(`/order-tracking/${encodeURIComponent(createdOrder?.id || orderRef)}`);
      }
    };

    const destinationCountryCode = String(
      recipient.country_code || activeCountryCode || 'IN'
    ).toUpperCase().slice(0, 2);
    const gcrEmail = String(user?.email || email || recipient.email || '').trim();
    const estimatedDeliveryDays = destinationCountryCode === 'IN'
      ? (shippingSpeed === 'expedited' ? 3 : 8)
      : BUSINESS_FACTS.fulfillment.handlingDays.max + BUSINESS_FACTS.fulfillment.internationalTransitDays.max;
    const gcrBaseDate = Number.isNaN(confirmedDate.getTime()) ? new Date() : confirmedDate;
    const gcrEstimatedDate = new Date(gcrBaseDate.getTime() + estimatedDeliveryDays * 86400000)
      .toISOString()
      .slice(0, 10);
    const showGcrOptIn = !isQuoteRequestOrder && !isBankTransferOrder && !isPendingClearance && Boolean(gcrEmail);

    return (
      <div className="checkout-page-container checkout-success-page">
        {showGcrOptIn && (
          <GoogleCustomerReviewsOptIn
            orderId={orderRef}
            email={gcrEmail}
            deliveryCountry={destinationCountryCode}
            estimatedDeliveryDate={gcrEstimatedDate}
          />
        )}
        <article
          ref={successCardRef}
          tabIndex={-1}
          className="checkout-success-card"
        >
          {/* Status Icon & Indicator */}
          <div
            className={`checkout-success-icon${isBankTransferOrder ? ' is-neutral' : isPendingClearance ? ' is-pending' : ''}`}
            aria-hidden="true"
          >
            <Check size={24} strokeWidth={2.75} />
          </div>

          <h1 className="checkout-success-title">
            {isQuoteRequestOrder
              ? 'Order Placed — Shipping Quote Requested'
              : isBankTransferOrder
                ? 'Order Placed — Awaiting Bank Transfer'
                : isPendingClearance
                  ? 'Order Received — Payment Pending Clearance'
                  : isPartialCodOrderSuccess
                    ? 'COD Order Confirmed — Advance Paid!'
                    : 'Payment Confirmed & Order Placed!'}
          </h1>

          {/* Clean Divided Summary Rows */}
          <div className="checkout-success-rows">
            <div className="checkout-success-row">
              <span className="checkout-success-row-label">Order Reference</span>
              <span className="checkout-success-row-value is-strong">#{orderRef}</span>
            </div>

            <div className="checkout-success-row">
              <span className="checkout-success-row-label">Payment Method</span>
              <span className="checkout-success-row-value">{gatewayLabel}</span>
            </div>

            {formattedDateTime && (
              <div className="checkout-success-row">
                <span className="checkout-success-row-label">Date &amp; Time</span>
                <span className="checkout-success-row-value">{formattedDateTime}</span>
              </div>
            )}

            {createdOrder?.cfOrderId && (
              <div className="checkout-success-row">
                <span className="checkout-success-row-label">{isPayPalOrder ? 'PayPal Order ID' : 'PG Order ID'}</span>
                <span className="checkout-success-row-value">{createdOrder.cfOrderId}</span>
              </div>
            )}

            {recipientName && (
              <div className="checkout-success-row">
                <span className="checkout-success-row-label">Deliver To</span>
                <span className="checkout-success-row-value is-strong">
                  {recipientName}{recipientPhone ? ` (${recipientPhone})` : ''}
                </span>
              </div>
            )}

            {(recipient.address_line1 || formAddr1) && (
              <div className="checkout-success-row">
                <span className="checkout-success-row-label">Destination</span>
                <span className="checkout-success-row-value">{destinationText}</span>
              </div>
            )}

            <div className="checkout-success-row">
              <span className="checkout-success-row-label">Estimated Delivery</span>
              <span className="checkout-success-row-value">
                {isQuoteRequestOrder
                  ? 'Pending Manual Export Shipping Quote'
                  : (activeIntlQuote
                      ? `${activeIntlQuote.partnerName} · ${activeIntlQuote.transitEstimate}`
                      : (shippingSpeed === 'expedited' ? '2–3 Business Days' : '4–5 Days'))}
              </span>
            </div>

            {hasSeparateSettlement && (
              <div className="checkout-success-row">
                <span className="checkout-success-row-label">Settled in {settlementCurr} (PayPal)</span>
                <span className="checkout-success-row-value is-strong">
                  {formatMoney(settlementAmt, { currency: settlementCurr, fractionDigits: PAYPAL_ZERO_DECIMAL_CURRENCIES.has(settlementCurr) ? 0 : 2 })}
                </span>
              </div>
            )}

            {createdOrder?.couponCode && (
              <div className="checkout-success-row">
                <span className="checkout-success-row-label" style={{ color: 'var(--green-600)', fontWeight: 500 }}>Coupon Applied</span>
                <span className="checkout-success-row-value is-coupon">
                  {createdOrder.couponCode} (-{formatMoney(createdOrder.couponDiscount, { currency: orderCurr, fractionDigits: orderCurrFrac })})
                </span>
              </div>
            )}

            {isPartialCodOrderSuccess ? (
              <>
                <div className="checkout-success-row">
                  <span className="checkout-success-row-label">Order Total</span>
                  <span className="checkout-success-row-value is-strong">
                    {formatMoney(orderTotal, { currency: 'INR', fractionDigits: 2 })}
                  </span>
                </div>
                <div className="checkout-success-row">
                  <span className="checkout-success-row-label" style={{ color: 'var(--green-600)', fontWeight: 500 }}>
                    Advance Paid Online
                  </span>
                  <span className="checkout-success-row-value" style={{ color: 'var(--green-600)', fontWeight: 600 }}>
                    -{formatMoney(codAdvancePaid, { currency: 'INR', fractionDigits: 2 })}
                  </span>
                </div>
                <div className="checkout-success-total-row">
                  <span className="checkout-success-total-label">Due on Delivery (COD)</span>
                  <span className="checkout-success-total-value" style={{ color: 'var(--slate-900)' }}>
                    {formatMoney(codBalanceRemaining, { currency: 'INR', fractionDigits: 2 })}
                  </span>
                </div>
                <div style={{ fontSize: 'var(--text-sm)', color: 'var(--slate-600)', textAlign: 'left', paddingTop: '8px', lineHeight: 1.5 }}>
                  Please keep <strong>{formatMoney(codBalanceRemaining, { currency: 'INR', fractionDigits: 2 })}</strong> ready at delivery. Your advance is adjusted against the bill and is non-refundable on refusal or RTO.
                </div>
              </>
            ) : (
              <div className="checkout-success-total-row">
                <span className="checkout-success-total-label">
                  {isQuoteRequestOrder ? 'Items Subtotal' : isBankTransferOrder ? 'Amount Due' : isPendingClearance ? 'Amount Authorized' : 'Amount Paid'}
                </span>
                <span className={`checkout-success-total-value${isPendingClearance ? ' is-pending' : ''}`}>
                  {formatMoney(orderTotal, { currency: orderCurr, fractionDigits: orderCurrFrac })}
                  {isQuoteRequestOrder && (
                    <span className="checkout-success-total-note">(+ Shipping Quote TBD)</span>
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Minimal Flat Bank Wire Details (no nested cards) */}
          {isBankTransferOrder && createdOrder?.bankDetails && (
            <div style={{ textAlign: 'left', paddingTop: '14px', paddingBottom: '16px', marginBottom: '16px', borderTop: '1px solid var(--slate-150)', borderBottom: '1px solid var(--slate-150)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
              <div style={{ fontWeight: '600', color: 'var(--slate-900)', marginBottom: '10px', fontSize: 'var(--text-sm)' }}>
                {createdOrder.bankDetails.swiftCode ? 'Bank Transfer Details (IMPS / SWIFT)' : 'Bank Transfer Details (IMPS / NEFT)'}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[
                  ['Bank', createdOrder.bankDetails.bankName],
                  ['Branch', createdOrder.bankDetails.branchName],
                  ['Account Name', createdOrder.bankDetails.beneficiaryName],
                  ['Account Type', createdOrder.bankDetails.accountType],
                  ['Account No.', createdOrder.bankDetails.accountNumber],
                  ['IFSC', createdOrder.bankDetails.ifscCode],
                  ['SWIFT', createdOrder.bankDetails.swiftCode],
                  ['Address', createdOrder.bankDetails.bankAddress],
                  ['IEC', createdOrder.bankDetails.iecCode],
                  ['Reference Note', createdOrder.purposeNote],
                ].filter(([, val]) => Boolean(val)).map(([label, val]) => (
                  <div key={label} style={{ display: 'grid', gridTemplateColumns: '112px minmax(0, 1fr) auto', alignItems: 'baseline', gap: '12px' }}>
                    <span style={{ color: 'var(--slate-500)' }}>{label}</span>
                    <span
                      style={{
                        color: 'var(--slate-900)',
                        fontWeight: '500',
                        textAlign: 'left',
                        wordBreak: 'break-word',
                        whiteSpace: label === 'Reference Note' ? 'pre-line' : 'normal',
                        fontFamily: ['Account No.', 'SWIFT', 'IFSC'].includes(label) ? 'monospace' : 'inherit',
                      }}
                    >
                      {label === 'Reference Note' ? String(val).replace(' - Order #', '\nOrder #') : val}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyBankField(label, val)}
                      style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', padding: '2px 6px', borderRadius: 'var(--radius-btn)', border: '1px solid var(--slate-200)', background: 'transparent', cursor: 'pointer', color: 'var(--slate-600)' }}
                    >
                      {copiedBankField === label ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                ))}
              </div>

              {/* Submit Wire / SWIFT Reference Proof */}
              <form onSubmit={handleSubmitWireProof} style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid var(--slate-100)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label htmlFor="wire-reference-input" style={{ fontWeight: '500', color: 'var(--slate-900)', fontSize: 'var(--text-sm)' }}>
                  Submit transfer reference
                </label>
                <input
                  id="wire-reference-input"
                  name="wire_reference"
                  type="text"
                  required
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="IMPS / UTR / Transfer reference"
                  value={wireReferenceInput}
                  onChange={(e) => setWireReferenceInput(e.target.value)}
                  disabled={wireProofStatus.state === 'submitted'}
                  style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--slate-200)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--slate-900)' }}
                />
                <input
                  id="wire-sender-bank-input"
                  name="sender_bank"
                  type="text"
                  aria-label="Sender bank name (optional)"
                  placeholder="Sender bank (optional)"
                  value={wireSenderBankInput}
                  onChange={(e) => setWireSenderBankInput(e.target.value)}
                  disabled={wireProofStatus.state === 'submitted'}
                  style={{ padding: '8px 10px', borderRadius: 'var(--radius-btn)', border: '1px solid var(--slate-200)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--slate-900)' }}
                />
                <button
                  type="submit"
                  disabled={wireProofStatus.state === 'submitting' || wireProofStatus.state === 'submitted'}
                  style={{ padding: '9px 12px', borderRadius: 'var(--radius-btn)', border: 'none', background: 'var(--slate-900)', color: 'var(--neutral-0)', fontWeight: '600', fontSize: 'var(--text-sm)', cursor: 'pointer' }}
                >
                  {wireProofStatus.state === 'submitting' ? 'Submitting...' : wireProofStatus.state === 'submitted' ? 'Reference Submitted' : 'Submit Reference'}
                </button>
                {wireProofStatus.message && (
                  <div role="status" aria-live="polite" style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: wireProofStatus.state === 'error' ? 'var(--red-700)' : 'var(--slate-700)' }}>
                    {wireProofStatus.message}
                  </div>
                )}
              </form>
            </div>
          )}

          {/* Contextual Notice (only shown for pending quote or pending PayPal clearance) */}
          {(isQuoteRequestOrder || isPendingClearance) && (
            <div
              className="checkout-success-notice"
              style={{
                background: 'var(--amber-50)',
                border: '1px solid var(--amber-200)',
                color: 'var(--amber-800)',
              }}
            >
              <div className="checkout-success-notice-heading" style={{ color: 'var(--amber-800)' }}>
                {isQuoteRequestOrder ? 'Export Shipping Quote Pending' : 'Pending PayPal Clearance'}
              </div>
              {isQuoteRequestOrder
                ? `Your quote request #${orderRef} has been registered. Our export desk is confirming the best international courier rate for ${recipient.country || currentCountry?.name || 'your destination'} and will send your payment link shortly.`
                : `Your PayPal payment is pending clearance (${createdOrder?.paymentStatusReason || 'eCheck / bank review'}). Check Live Order Tracking for real-time confirmation once PayPal clears the funds.`}
            </div>
          )}

          {/* Primary & Secondary Actions */}
          <div className="checkout-success-actions">
            {isQuoteRequestOrder ? (
              <a
                href={trackingPath}
                className="checkout-success-primary-btn"
              >
                Track Quote &amp; Order
              </a>
            ) : (
              <button
                type="button"
                className="checkout-success-primary-btn"
                onClick={handleViewOrderAction}
              >
                {user?.id ? 'View My Orders' : 'Track Order'}
              </button>
            )}
            <button
              type="button"
              className="checkout-success-secondary-btn"
              onClick={() => navigate('catalogue')}
            >
              Continue Shopping
            </button>
          </div>
        </article>
      </div>
    );
  }



  return (
    <div className="checkout-page-container">
      <div className="checkout-grid">
        {/* Left Pane: Stripe-Style Order Summary */}
        <div className="checkout-summary-pane">
          <div>
            <div className="checkout-brand-header">
              <button
                type="button"
                className="checkout-back-link"
                onClick={() => navigate('catalogue')}
              >
                <ArrowLeft size={16} /> Store
              </button>
              <span style={{ color: 'var(--slate-300)' }}>|</span>
              <span style={{ fontWeight: '700', fontSize: 'var(--text-base)', letterSpacing: '-0.01em' }}>
                Weave 365
              </span>
            </div>

            <div className="checkout-pay-title">
              {isInternationalDestination && intlShippingResult.awaitingQuote ? 'Items Subtotal (Quote Pending)' : 'Pay Weave365'}
            </div>
            <div className="checkout-total-amount">
              {formatMoney(total, { currency: activeCurrency, fractionDigits: activeFractionDigits })}
              {isInternationalDestination && intlShippingResult.awaitingQuote && (
                <span style={{ display: 'block', fontSize: 'var(--text-sm)', fontWeight: '600', color: 'var(--orange-600)', marginTop: '4px' }}>
                  + International Shipping (Pending Quote)
                </span>
              )}
            </div>

            {/* Cart Items List */}
            <div className="checkout-items-wrapper">
              <div
                className="checkout-items-list"
                ref={itemsListRef}
                onScroll={checkScrollState}
              >
                {items.map((item, idx) => {
                  const baseSingle = Number(
                    item.variant?.prices?.b2r ||
                    item.variant?.prices?.single ||
                    item.variant?.prices?.reseller ||
                    item.variant?.prices?.mrp ||
                    item.variant?.prices?.offer ||
                    item.product?.resellerPrice ||
                    item.product?.price ||
                    0
                  );
                  const itemSinglePrice = getLocalizedPrice(baseSingle, currentCountry, exchangeRates).finalPrice;
                  const itemImg = item.selectedColorImage || item.variant?.image || item.product?.images?.[0] || fallbackProductImage;
                  const optimizedThumb = getOptimizedImageUrl(itemImg, 'thumbnail');

                  return (
                    <div className="checkout-item-row" key={`${item.productGroupKey}-${item.variantCode}-${idx}`}>
                      <img
                        src={optimizedThumb}
                        alt={item.product?.title || 'Product'}
                        className="checkout-item-thumb"
                        loading="lazy"
                        onError={(e) => {
                          const fallback = getOriginalImageUrl(itemImg);
                          if (e.currentTarget.src !== fallback && fallback) {
                            e.currentTarget.src = fallback;
                          } else {
                            e.currentTarget.src = fallbackProductImage;
                          }
                        }}
                      />
                      <div className="checkout-item-details">
                        <div className="checkout-item-name">{item.product?.title}</div>
                        <div className="checkout-item-variant">
                          Color: {item.selectedColorName || 'Standard'} {item.variant?.code ? `• SKU: ${item.variant.code}` : ''} • Qty: {item.quantity}
                        </div>
                      </div>
                      <div className="checkout-item-price">
                        {canViewPrices ? formatMoney(itemSinglePrice * item.quantity, { currency: currentCountry?.currency }) : priceNoticeForAccess(priceAccess)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {canScrollMore && (
                <button
                  type="button"
                  className="checkout-scroll-indicator"
                  onClick={handleScrollMore}
                  title="Scroll down for more cards"
                  aria-label="Scroll down for more cards"
                >
                  <ArrowDown size={16} />
                </button>
              )}
            </div>

            {/* Promo / Private Coupon Code Section */}
            <div className="checkout-coupon-box">
              {appliedCoupon ? (
                <div
                  className="checkout-coupon-applied-card"
                  role="status"
                  aria-live="polite"
                >
                  <div className="checkout-coupon-applied-info">
                    <Check size={14} className="checkout-coupon-applied-icon" aria-hidden="true" />
                    <div className="checkout-coupon-applied-text">
                      <span className="checkout-coupon-applied-code">
                        {appliedCoupon.code}
                      </span>
                      <span className="checkout-coupon-applied-savings">
                        {(() => {
                          const summaryLabel = appliedCoupon.discount_summary
                            ? String(appliedCoupon.discount_summary)
                                .replace(/\bFlat OFF\b/i, 'flat off')
                                .replace(/\bOFF\b/g, 'off')
                            : (appliedCoupon.discount_type === 'percentage' && appliedCoupon.discount_value
                                ? `${appliedCoupon.discount_value}% off`
                                : '');
                          const savedText = couponDiscount > 0
                            ? `Saved ${formatMoney(couponDiscount, { currency: activeCurrency, fractionDigits: activeFractionDigits })}`
                            : 'Applied';
                          return summaryLabel ? `${summaryLabel} \u00b7 ${savedText}` : savedText;
                        })()}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="checkout-coupon-remove-btn"
                    onClick={handleRemoveCoupon}
                    aria-label={`Remove coupon code ${appliedCoupon.code}`}
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div className={`checkout-coupon-card${(!user?.id || isEligibleForFirstOrderPromo || (NEW_YEAR_OFFER.enabled && !isOfferExpired() && isEligibleForNewYearPromo)) ? ' has-promo-bar' : ''}`}>
                  <form onSubmit={handleApplyCoupon} className="checkout-coupon-form">
                    <div className={`checkout-coupon-input-wrap${!user?.id ? ' is-locked' : ''}`}>
                      <Tag size={14} className="checkout-coupon-icon" aria-hidden="true" />
                      <label htmlFor="checkout-coupon-input" className="sr-only">Coupon or Promo Code</label>
                      <input
                        id="checkout-coupon-input"
                        name="couponCode"
                        type="text"
                        className="checkout-coupon-input"
                        placeholder={user?.id ? 'Add coupon code' : 'Sign in to use a coupon'}
                        value={couponCodeInput}
                        disabled={!user?.id}
                        onChange={(e) => {
                          setCouponCodeInput(e.target.value.toUpperCase());
                          if (couponError) setCouponError('');
                        }}
                        maxLength={30}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="characters"
                        spellCheck="false"
                        enterKeyHint="done"
                        aria-invalid={!!couponError}
                        aria-describedby={
                          couponError
                            ? 'checkout-coupon-error'
                            : couponSuccessMessage
                              ? 'checkout-coupon-success'
                              : (!user?.id || isEligibleForFirstOrderPromo)
                                ? 'checkout-coupon-promo-bar'
                                : undefined
                        }
                      />
                      {user?.id && couponCodeInput && (
                        <button
                          type="button"
                          className="checkout-coupon-clear-btn"
                          onClick={() => {
                            setCouponCodeInput('');
                            if (couponError) setCouponError('');
                          }}
                          title="Clear coupon input"
                          aria-label="Clear coupon code"
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="submit"
                        className="checkout-coupon-apply-btn"
                        disabled={!user?.id || isCouponValidating || !couponCodeInput.trim()}
                        aria-busy={isCouponValidating}
                      >
                        {isCouponValidating ? 'Checking...' : 'Apply'}
                      </button>
                    </div>
                  </form>

                  {!user?.id ? (
                    <div className="checkout-coupon-promo-bar" id="checkout-coupon-promo-bar">
                      <div className="checkout-coupon-promo-bar-left">
                        <Lock size={14} className="checkout-coupon-promo-icon" aria-hidden="true" />
                        <span className="checkout-coupon-promo-badge">{FIRST_ORDER_DISCOUNT_LABEL}</span>
                        <span className="checkout-coupon-promo-copy">
                          <strong>First order?</strong>{' '}
                          <span className="checkout-coupon-promo-sub">Sign in to unlock {FIRST_ORDER_COUPON_CODE}</span>
                        </span>
                      </div>
                      <a href="/signup?mode=login" className="checkout-coupon-promo-cta">
                        Sign in <ArrowRight size={14} aria-hidden="true" />
                      </a>
                    </div>
                  ) : isEligibleForFirstOrderPromo ? (
                    <div className="checkout-coupon-promo-bar" id="checkout-coupon-promo-bar">
                      <div className="checkout-coupon-promo-bar-left">
                        <Tag size={14} className="checkout-coupon-promo-icon" aria-hidden="true" />
                        <span className="checkout-coupon-promo-badge">{FIRST_ORDER_DISCOUNT_LABEL}</span>
                        <span className="checkout-coupon-promo-copy">
                          <strong>First order?</strong>{' '}
                          <span className="checkout-coupon-promo-sub">Use {FIRST_ORDER_COUPON_CODE}</span>
                        </span>
                      </div>
                      <button
                        type="button"
                        className="checkout-coupon-promo-cta"
                        disabled={isCouponValidating}
                        aria-busy={isCouponValidating && couponCodeInput === FIRST_ORDER_COUPON_CODE}
                        onClick={() => handleApplyCoupon(null, FIRST_ORDER_COUPON_CODE)}
                      >
                        {isCouponValidating && couponCodeInput === FIRST_ORDER_COUPON_CODE ? (
                          'Applying...'
                        ) : (
                          <>
                            Use code <ArrowRight size={14} aria-hidden="true" />
                          </>
                        )}
                      </button>
                    </div>
                  ) : null}

                  {NEW_YEAR_OFFER.enabled && !isOfferExpired() && isEligibleForNewYearPromo && (
                    !user?.id ? (
                      <div
                        className="checkout-coupon-promo-bar checkout-coupon-promo-bar--newyear"
                        id="checkout-coupon-newyear-bar"
                      >
                        <div className="checkout-coupon-promo-bar-left">
                          <Lock size={14} className="checkout-coupon-promo-icon" aria-hidden="true" />
                          <span className="checkout-coupon-promo-badge">{NEW_YEAR_OFFER.headline}</span>
                          <span className="checkout-coupon-promo-copy">
                            <strong>{NEW_YEAR_OFFER.event}</strong>{' '}
                            <span className="checkout-coupon-promo-sub">Sign in to unlock {NEW_YEAR_OFFER.couponCode}</span>
                          </span>
                        </div>
                        <a href="/signup?mode=login" className="checkout-coupon-promo-cta">
                          Sign in <ArrowRight size={14} aria-hidden="true" />
                        </a>
                      </div>
                    ) : (
                      <div
                        className="checkout-coupon-promo-bar checkout-coupon-promo-bar--newyear"
                        id="checkout-coupon-newyear-bar"
                      >
                        <div className="checkout-coupon-promo-bar-left">
                          <Tag size={14} className="checkout-coupon-promo-icon" aria-hidden="true" />
                          <span className="checkout-coupon-promo-badge">{NEW_YEAR_OFFER.headline}</span>
                          <span className="checkout-coupon-promo-copy">
                            <strong>{NEW_YEAR_OFFER.event}</strong>{' '}
                            <span className="checkout-coupon-promo-sub">Use {NEW_YEAR_OFFER.couponCode}</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          className="checkout-coupon-promo-cta"
                          disabled={isCouponValidating}
                          aria-busy={isCouponValidating && couponCodeInput === NEW_YEAR_OFFER.couponCode}
                          onClick={() => handleApplyCoupon(null, NEW_YEAR_OFFER.couponCode)}
                        >
                          {isCouponValidating && couponCodeInput === NEW_YEAR_OFFER.couponCode ? (
                            'Applying...'
                          ) : (
                            <>
                              Use code <ArrowRight size={14} aria-hidden="true" />
                            </>
                          )}
                        </button>
                      </div>
                    )
                  )}
                </div>
              )}

              {couponError && (
                <div className="checkout-coupon-alert-error" id="checkout-coupon-error" role="alert">
                  <AlertCircle size={14} style={{ flexShrink: 0 }} aria-hidden="true" />
                  <span>{couponError}</span>
                </div>
              )}

              {!appliedCoupon && couponSuccessMessage && !couponError && (
                <div className="checkout-coupon-alert-success" id="checkout-coupon-success" role="status">
                  <Check size={14} style={{ flexShrink: 0 }} aria-hidden="true" />
                  <span>{couponSuccessMessage}</span>
                </div>
              )}
            </div>

            {/* Financial Summary Table */}
            <div className="checkout-financial-table">
              {bulkDiscount > 0 && (
                <>
                  <div className="checkout-summary-row">
                    <span>Items Total</span>
                    <span>{formatMoney(grossItemsTotal, { currency: currentCountry?.currency })}</span>
                  </div>

                  <div className="checkout-summary-row" style={{ color: 'var(--green-600)', fontWeight: '600' }}>
                    <span>Bulk Buyer Discount</span>
                    <span>-{formatMoney(bulkDiscount, { currency: currentCountry?.currency })}</span>
                  </div>
                </>
              )}

              <div className="checkout-summary-row">
                <span>Taxable Amount</span>
                <span style={{ color: 'var(--slate-900)', fontWeight: '500' }}>{formatMoney(baseAmount, { currency: activeCurrency, fractionDigits: activeFractionDigits })}</span>
              </div>

              {(currentCountry?.code || 'IN').toUpperCase() === 'IN' && (
                <div className="checkout-summary-row">
                  <span>GST 5%</span>
                  <span style={{ color: 'var(--slate-900)', fontWeight: '500' }}>{formatMoney(gstAmount, { currency: activeCurrency, fractionDigits: activeFractionDigits })}</span>
                </div>
              )}

              {discount > 0 && (
                <div className="checkout-summary-row" style={{ color: 'var(--green-600)', fontWeight: '600' }}>
                  <span>Combo Discount</span>
                  <span>-{formatMoney(discount, { currency: activeCurrency, fractionDigits: activeFractionDigits })}</span>
                </div>
              )}

              {couponDiscount > 0 && (
                <div className="checkout-summary-row" style={{ color: 'var(--green-600)', fontWeight: '600' }}>
                  <span>Coupon Discount ({appliedCoupon?.code})</span>
                  <span>-{formatMoney(couponDiscount, { currency: activeCurrency, fractionDigits: activeFractionDigits })}</span>
                </div>
              )}

              <div className="checkout-summary-row">
                <span>
                  {isInternationalDestination
                    ? (intlShippingResult.awaitingQuote
                        ? `International Shipping (${currentCountry?.name || activeCountryCode})`
                        : `Shipping (${activeIntlQuote?.partnerName || 'Courier'})`)
                    : `Shipping (${shippingSpeed === 'expedited' ? 'Express' : 'Standard'})`}
                </span>
                <span style={{ color: isInternationalDestination && intlShippingResult.awaitingQuote ? 'var(--orange-600)' : 'var(--slate-900)', fontWeight: isInternationalDestination && intlShippingResult.awaitingQuote ? '600' : '500' }}>
                  {isInternationalDestination && intlShippingResult.awaitingQuote
                    ? 'Pending Quote'
                    : (shippingFee > 0
                        ? formatMoney(shippingFee, { currency: activeCurrency, fractionDigits: activeFractionDigits })
                        : (activeCountryCode === 'IN' ? 'FREE' : formatMoney(0, { currency: activeCurrency, fractionDigits: activeFractionDigits })))}
                </span>
              </div>

              <div className="checkout-summary-row total-row">
                <span>{isInternationalDestination && intlShippingResult.awaitingQuote ? `Items Total (${activeCurrency})` : `Total (${activeCurrency})`}</span>
                <span>{formatMoney(total, { currency: activeCurrency, fractionDigits: activeFractionDigits })}</span>
              </div>

              {isIndiaPayer && activeCurrency !== 'INR' && (
                <div className="checkout-summary-row" style={{ color: 'var(--blue-800)', fontWeight: '600', fontSize: 'var(--text-sm)' }}>
                  <span>{intlShippingResult.awaitingQuote ? 'Items Payable (INR, ex-shipping)' : 'Payable Today (INR Billing)'}</span>
                  <span>
                    {formatMoney(markedUpInrTotal, { currency: 'INR', fractionDigits: 2 })}
                    {intlShippingResult.awaitingQuote ? ' + Shipping TBD' : ''}
                  </span>
                </div>
              )}

              {isPartialCodActive && (
                <>
                  <div className="checkout-summary-row" style={{ color: 'var(--green-600)', fontWeight: '600', fontSize: 'var(--text-sm)' }}>
                    <span>Pay Now Online (COD Advance)</span>
                    <span>{formatMoney(codBreakdown.advanceInr, { currency: 'INR', fractionDigits: 2 })}</span>
                  </div>
                  <div className="checkout-summary-row" style={{ color: 'var(--slate-900)', fontWeight: '700', fontSize: 'var(--text-sm)' }}>
                    <span>Due on Delivery (COD Balance)</span>
                    <span>{formatMoney(codBreakdown.balanceDueInr, { currency: 'INR', fractionDigits: 2 })}</span>
                  </div>
                </>
              )}

              {!isIndiaPayer && paymentGateway === 'paypal' && (
                !PAYPAL_SUPPORTED_CURRENCIES.has(activeCurrency) ||
                (activeCurrency !== 'USD' && preferredSettlementCurrency === 'USD')
              ) && (
                <div className="checkout-summary-row" style={{ color: 'var(--slate-700)', fontWeight: '600', fontSize: 'var(--text-sm)' }}>
                  <span>PayPal Settlement (USD)</span>
                  <span>
                    {formatMoney(
                      roundCurrency(markedUpInrTotal * Number(exchangeRates?.USD || DEFAULT_BASELINE_RATES.USD || 0.0118), 'USD'),
                      { currency: 'USD', fractionDigits: 2 }
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="checkout-footer-notes">
            <span>Powered by <strong>Weave365</strong></span>
            <div className="checkout-footer-links">
              <a href="/terms-conditions" target="_blank" rel="noreferrer">Terms</a>
              <a href="/privacy-security" target="_blank" rel="noreferrer">Privacy</a>
            </div>
          </div>
        </div>

        {/* Right Pane: Stripe-Style Checkout Form */}
        <div className="checkout-form-pane">

              {/* Shipping Mode Segmented Control (Standard vs Dropshipping) */}
              <div className="shipping-mode-control">
                <div className="shipping-mode-label">Select Shipping Method</div>
                <div className="shipping-mode-toggle" data-mode={shippingMode}>
                  <button
                    type="button"
                    aria-pressed={shippingMode === 'standard'}
                    className={`shipping-mode-btn ${shippingMode === 'standard' ? 'active' : ''}`}
                    onClick={() => setShippingMode('standard')}
                  >
                    <Truck size={16} /> Ship to
                  </button>
                  <button
                    type="button"
                    aria-pressed={shippingMode === 'dropship'}
                    className={`shipping-mode-btn ${shippingMode === 'dropship' ? 'active' : ''}`}
                    onClick={() => setShippingMode('dropship')}
                  >
                    <Package size={16} /> Dropship to
                  </button>
                </div>
                <div className={`shipping-mode-info ${shippingMode}`}>
                  {shippingMode === 'dropship' ? (
                    <>
                      <ShieldCheck size={16} className="shipping-info-icon" />
                      <span>100% white label dispatch, no weave 365 branding or pricing included.</span>
                    </>
                  ) : (
                    <>
                      <Truck size={16} className="shipping-info-icon" />
                      <span>Direct dispatch to your business or home address with standard Weave365 invoice.</span>
                    </>
                  )}
                </div>
              </div>

              <form onSubmit={handleProceedToPayment} className="checkout-form-group" noValidate>
                {Object.keys(fieldErrors).length > 0 && (
                  <div
                    ref={errorSummaryRef}
                    tabIndex={-1}
                    role="alert"
                    className="checkout-error-summary"
                  >
                    <AlertCircle size={17} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
                    <div>
                      <strong>Please complete the required fields:</strong>
                      <ul>
                        {Object.entries(fieldErrors).map(([k, msg]) => (
                          <li key={k}>{msg}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* Standard Shipping Form */}
                {shippingMode === 'standard' ? (
                  <>
                    <div className="checkout-section-title">
                      <Truck size={18} /> Shipping Information
                    </div>

                    <div className="checkout-field">
                      <label htmlFor="checkout-email">Email Address *</label>
                      <input
                        id="checkout-email"
                        type="email"
                        className="checkout-input"
                        placeholder="name@business.com"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          clearFieldError('email');
                        }}
                        required
                        {...fieldInputAria('email')}
                      />
                      {renderFieldError('email')}
                    </div>

                    {/* Saved Address Picker if available */}
                    {addresses.length > 0 && (
                      <div className="checkout-field">
                        <label>Saved Delivery Addresses</label>
                        <div className="saved-address-cards">
                          {addresses.map((addr) => (
                            <label
                              key={addr.id}
                              className={`saved-address-option ${
                                selectedAddressId === addr.id && !useCustomAddress ? 'selected' : ''
                              }`}
                            >
                              <input
                                type="radio"
                                name="savedAddress"
                                checked={selectedAddressId === addr.id && !useCustomAddress}
                                onChange={() => handleSavedAddressSelect(addr.id)}
                              />
                              <div className="saved-address-text">
                                <strong>{addr.full_name}</strong> ({addr.phone_number})<br />
                                {addr.address_line1}, {addr.address_line2 ? addr.address_line2 + ', ' : ''}
                                {addr.city}, {addr.state} - {addr.pincode}{addr.country ? `, ${addr.country}` : ''}
                              </div>
                            </label>
                          ))}
                          <label
                            className={`saved-address-option ${useCustomAddress ? 'selected' : ''}`}
                          >
                            <input
                              type="radio"
                              name="savedAddress"
                              checked={useCustomAddress}
                              onChange={() => handleSavedAddressSelect('new')}
                            />
                            <div className="saved-address-text">
                              <strong>+ Enter New Delivery Address</strong>
                            </div>
                          </label>
                        </div>
                      </div>
                    )}

                    {(useCustomAddress || addresses.length === 0) && (
                      <>
                        <div className="checkout-input-row">
                          <div className="checkout-field">
                            <label htmlFor="checkout-name">Recipient Full Name *</label>
                            <input
                              id="checkout-name"
                              type="text"
                              className="checkout-input"
                              placeholder="Full Name"
                              value={formName}
                              onChange={(e) => {
                                setFormName(e.target.value);
                                clearFieldError('formName');
                              }}
                              required
                              {...fieldInputAria('formName')}
                            />
                            {renderFieldError('formName')}
                          </div>
                          <div className="checkout-field">
                            <label htmlFor="checkout-phone">Phone Number *</label>
                            <input
                              id="checkout-phone"
                              type="tel"
                              className="checkout-input"
                              placeholder="Mobile / phone number"
                              maxLength={15}
                              value={formPhone}
                              onChange={(e) => {
                                setFormPhone(e.target.value);
                                clearFieldError('formPhone');
                              }}
                              required
                              {...fieldInputAria('formPhone')}
                            />
                            {renderFieldError('formPhone')}
                          </div>
                        </div>

                        <div className="checkout-field">
                          <label htmlFor="checkout-addr1">Address Line 1 *</label>
                          <input
                            id="checkout-addr1"
                            type="text"
                            className="checkout-input"
                            placeholder="House / Shop No., Building, Street Name"
                            value={formAddr1}
                            onChange={(e) => {
                              setFormAddr1(e.target.value);
                              clearFieldError('formAddr1');
                            }}
                            required
                            {...fieldInputAria('formAddr1')}
                          />
                          {renderFieldError('formAddr1')}
                        </div>

                        <div className="checkout-field">
                          <label htmlFor="checkout-addr2">Address Line 2 (Optional)</label>
                          <input
                            id="checkout-addr2"
                            type="text"
                            className="checkout-input"
                            placeholder="Landmark, Area, Sector"
                            value={formAddr2}
                            onChange={(e) => setFormAddr2(e.target.value)}
                          />
                        </div>

                        <div className="checkout-input-row">
                          <div className="checkout-field">
                            <label htmlFor="checkout-city">City *</label>
                            <input
                              id="checkout-city"
                              type="text"
                              className="checkout-input"
                              placeholder="City"
                              value={formCity}
                              onChange={(e) => {
                                setFormCity(e.target.value);
                                clearFieldError('formCity');
                              }}
                              required
                              {...fieldInputAria('formCity')}
                            />
                            {renderFieldError('formCity')}
                          </div>
                          <div className="checkout-field">
                            <label htmlFor="checkout-state">State *</label>
                            <input
                              id="checkout-state"
                              type="text"
                              className="checkout-input"
                              placeholder="State"
                              value={formState}
                              onChange={(e) => {
                                setFormState(e.target.value);
                                clearFieldError('formState');
                              }}
                              required
                              {...fieldInputAria('formState')}
                            />
                            {renderFieldError('formState')}
                          </div>
                        </div>

                        <div className="checkout-input-row">
                          <div className="checkout-field">
                            <label htmlFor="checkout-pincode">
                              {activeCountryCode === 'IN' ? 'Postal / Pincode *' : 'ZIP / Postal Code *'}
                            </label>
                            <input
                              id="checkout-pincode"
                              type="text"
                              className="checkout-input"
                              placeholder={activeCountryCode === 'IN' ? 'Postal / Pincode' : 'ZIP / Postal Code'}
                              maxLength={12}
                              value={formPincode}
                              onChange={(e) => {
                                handlePincodeChange(e.target.value);
                                clearFieldError('formPincode');
                              }}
                              autoComplete="postal-code"
                              required
                              {...fieldInputAria('formPincode')}
                            />
                            {renderFieldError('formPincode')}
                          </div>
                          <div className="checkout-field">
                            <label htmlFor="checkout-country">Country *</label>
                            <select
                              id="checkout-country"
                              name="country"
                              className="checkout-select"
                              value={activeCountryCode}
                              onChange={(e) => {
                                handleCountryChange(e.target.value);
                                clearFieldError('country');
                              }}
                              autoComplete="country"
                              required
                              {...fieldInputAria('country')}
                            >
                              {availableCountries.map((c) => (
                                <option key={c.code} value={c.code}>
                                  {c.flag ? `${c.flag} ` : ''}{c.name} ({c.currency})
                                </option>
                              ))}
                            </select>
                            {renderFieldError('country')}
                          </div>
                        </div>

                        {user?.id && (
                          <div className="checkout-checkbox-row">
                            <input
                              type="checkbox"
                              id="save-address"
                              checked={saveToAccount}
                              onChange={(e) => setSaveToAccount(e.target.checked)}
                            />
                            <label htmlFor="save-address">Save this address to my Weave365 account</label>
                          </div>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    {/* Dropshipping Form */}
                    <div className="checkout-section-title">
                      <Package size={18} /> Reseller Sender Information (Printed on Courier Label)
                    </div>

                    <div className="checkout-field">
                      <label htmlFor="checkout-email">Reseller Contact Email *</label>
                      <input
                        id="checkout-email"
                        type="email"
                        className="checkout-input"
                        placeholder="reseller@business.com"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          clearFieldError('email');
                        }}
                        required
                        {...fieldInputAria('email')}
                      />
                      {renderFieldError('email')}
                    </div>

                    <div className="checkout-input-row">
                      <div className="checkout-field">
                        <label htmlFor="sender-name">Your Boutique / Business Name *</label>
                        <input
                          id="sender-name"
                          type="text"
                          className="checkout-input"
                          placeholder="Your brand / store name"
                          value={senderName}
                          onChange={(e) => {
                            setSenderName(e.target.value);
                            clearFieldError('senderName');
                          }}
                          required
                          {...fieldInputAria('senderName')}
                        />
                        {renderFieldError('senderName')}
                      </div>
                      <div className="checkout-field">
                        <label htmlFor="sender-phone">Your Contact Phone *</label>
                        <input
                          id="sender-phone"
                          type="tel"
                          className="checkout-input"
                          placeholder="Reseller contact phone"
                          value={senderPhone}
                          onChange={(e) => {
                            setSenderPhone(e.target.value);
                            clearFieldError('senderPhone');
                          }}
                          required
                          {...fieldInputAria('senderPhone')}
                        />
                        {renderFieldError('senderPhone')}
                      </div>
                    </div>

                    <div className="checkout-field">
                      <label htmlFor="sender-address">Address Line *</label>
                      <input
                        id="sender-address"
                        type="text"
                        className="checkout-input"
                        placeholder="Street / Area for shipping label"
                        value={senderAddress}
                        onChange={(e) => {
                          setSenderAddress(e.target.value);
                          clearFieldError('senderAddress');
                        }}
                        required
                        {...fieldInputAria('senderAddress')}
                      />
                      {renderFieldError('senderAddress')}
                    </div>

                    <div className="checkout-input-row">
                      <div className="checkout-field">
                        <label htmlFor="sender-city">City *</label>
                        <input
                          id="sender-city"
                          type="text"
                          className="checkout-input"
                          placeholder="City"
                          value={senderCity}
                          onChange={(e) => {
                            setSenderCity(e.target.value);
                            clearFieldError('senderCity');
                          }}
                          required
                          {...fieldInputAria('senderCity')}
                        />
                        {renderFieldError('senderCity')}
                      </div>
                      <div className="checkout-field">
                        <label htmlFor="sender-state">State *</label>
                        <input
                          id="sender-state"
                          type="text"
                          className="checkout-input"
                          placeholder="State"
                          value={senderState}
                          onChange={(e) => {
                            setSenderState(e.target.value);
                            clearFieldError('senderState');
                          }}
                          required
                          {...fieldInputAria('senderState')}
                        />
                        {renderFieldError('senderState')}
                      </div>
                    </div>

                    <div className="checkout-input-row">
                      <div className="checkout-field">
                        <label htmlFor="sender-pincode">Postal / Pincode *</label>
                        <input
                          id="sender-pincode"
                          type="text"
                          className="checkout-input"
                          placeholder="Postal / Pincode"
                          maxLength={12}
                          value={senderPincode}
                          onChange={(e) => {
                            setSenderPincode(e.target.value);
                            clearFieldError('senderPincode');
                          }}
                          autoComplete="postal-code"
                          required
                          {...fieldInputAria('senderPincode')}
                        />
                        {renderFieldError('senderPincode')}
                      </div>
                      <div className="checkout-field">
                        <label htmlFor="sender-country">Country *</label>
                        <select
                          id="sender-country"
                          name="sender_country"
                          className="checkout-select"
                          value={senderCountry}
                          onChange={(e) => setSenderCountry(e.target.value)}
                          autoComplete="country-name"
                          required
                        >
                          {availableCountries.map((c) => (
                            <option key={c.code} value={c.name}>
                              {c.flag ? `${c.flag} ` : ''}{c.name} ({c.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="checkout-section-title" style={{ marginTop: '16px' }}>
                      <Truck size={18} /> Customer Delivery Address (Recipient)
                    </div>

                    <div className="checkout-input-row">
                      <div className="checkout-field">
                        <label htmlFor="recipient-name">Full Name *</label>
                        <input
                          id="recipient-name"
                          type="text"
                          className="checkout-input"
                          placeholder="End customer name"
                          value={formName}
                          onChange={(e) => {
                            setFormName(e.target.value);
                            clearFieldError('formName');
                          }}
                          required
                          {...fieldInputAria('formName')}
                        />
                        {renderFieldError('formName')}
                      </div>
                      <div className="checkout-field">
                        <label htmlFor="recipient-phone">Mobile Number *</label>
                        <input
                          id="recipient-phone"
                          type="tel"
                          className="checkout-input"
                          placeholder="Customer phone"
                          value={formPhone}
                          onChange={(e) => {
                            setFormPhone(e.target.value);
                            clearFieldError('formPhone');
                          }}
                          required
                          {...fieldInputAria('formPhone')}
                        />
                        {renderFieldError('formPhone')}
                      </div>
                    </div>

                    <div className="checkout-field">
                      <label htmlFor="recipient-addr1">Street Address *</label>
                      <input
                        id="recipient-addr1"
                        type="text"
                        className="checkout-input"
                        placeholder="Full street address"
                        value={formAddr1}
                        onChange={(e) => {
                          setFormAddr1(e.target.value);
                          clearFieldError('formAddr1');
                        }}
                        required
                        {...fieldInputAria('formAddr1')}
                      />
                      {renderFieldError('formAddr1')}
                    </div>

                    <div className="checkout-input-row">
                      <div className="checkout-field">
                        <label htmlFor="recipient-city">City *</label>
                        <input
                          id="recipient-city"
                          type="text"
                          className="checkout-input"
                          placeholder="City"
                          value={formCity}
                          onChange={(e) => {
                            setFormCity(e.target.value);
                            clearFieldError('formCity');
                          }}
                          required
                          {...fieldInputAria('formCity')}
                        />
                        {renderFieldError('formCity')}
                      </div>
                      <div className="checkout-field">
                        <label htmlFor="recipient-state">State *</label>
                        <input
                          id="recipient-state"
                          type="text"
                          className="checkout-input"
                          placeholder="State"
                          value={formState}
                          onChange={(e) => {
                            setFormState(e.target.value);
                            clearFieldError('formState');
                          }}
                          required
                          {...fieldInputAria('formState')}
                        />
                        {renderFieldError('formState')}
                      </div>
                    </div>

                    <div className="checkout-input-row">
                      <div className="checkout-field">
                        <label htmlFor="recipient-pincode">
                          {activeCountryCode === 'IN' ? 'Postal / Pincode *' : 'ZIP / Postal Code *'}
                        </label>
                        <input
                          id="recipient-pincode"
                          type="text"
                          className="checkout-input"
                          placeholder={activeCountryCode === 'IN' ? 'Postal / Pincode' : 'ZIP / Postal Code'}
                          maxLength={12}
                          value={formPincode}
                          onChange={(e) => {
                            handlePincodeChange(e.target.value);
                            clearFieldError('formPincode');
                          }}
                          autoComplete="postal-code"
                          required
                          {...fieldInputAria('formPincode')}
                        />
                        {renderFieldError('formPincode')}
                      </div>
                      <div className="checkout-field">
                        <label htmlFor="recipient-country">Country *</label>
                        <select
                          id="recipient-country"
                          name="country"
                          className="checkout-select"
                          value={activeCountryCode}
                          onChange={(e) => {
                            handleCountryChange(e.target.value);
                            clearFieldError('country');
                          }}
                          autoComplete="country"
                          required
                          {...fieldInputAria('country')}
                        >
                          {availableCountries.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.flag ? `${c.flag} ` : ''}{c.name} ({c.currency})
                            </option>
                          ))}
                        </select>
                        {renderFieldError('country')}
                      </div>
                    </div>

                    {/* Parcel Slip Pricing */}
                    <div className="checkout-section-title" style={{ marginTop: '20px' }}>
                      <Tag size={18} /> Parcel Slip Pricing
                    </div>

                    <div className="checkout-input-row">
                      <div className="checkout-field">
                        <label htmlFor="dropship-billed-price">
                          Price on Slip ({activeCurrency === 'INR' ? '₹' : activeCurrency}) *
                        </label>
                        <input
                          id="dropship-billed-price"
                          type="number"
                          min="1"
                          step="1"
                          className="checkout-input"
                          placeholder={activeCurrency === 'INR' ? 'e.g. 4000' : 'e.g. 85'}
                          value={dropshipBilledPrice}
                          onChange={(e) => {
                            setDropshipBilledPrice(e.target.value);
                            clearFieldError('dropshipBilledPrice');
                          }}
                          required
                          {...fieldInputAria('dropshipBilledPrice')}
                        />
                        {renderFieldError('dropshipBilledPrice')}
                      </div>
                      <div className="checkout-field">
                        <label htmlFor="dropship-discount">
                          Discount on Slip ({activeCurrency === 'INR' ? '₹' : activeCurrency})
                        </label>
                        <input
                          id="dropship-discount"
                          type="number"
                          min="0"
                          step="1"
                          className="checkout-input"
                          placeholder={activeCurrency === 'INR' ? 'e.g. 200' : 'e.g. 10'}
                          value={dropshipDiscount}
                          onChange={(e) => setDropshipDiscount(e.target.value)}
                        />
                      </div>
                    </div>
                  </>
                )}

                {!isInternationalDestination ? (
                  <>
                    <div className="checkout-section-title" style={{ marginTop: '20px' }}>
                      <Truck size={18} /> Shipping Method
                    </div>

                    <div className="shipping-speed-group">
                      <label
                        className={`shipping-speed-card ${shippingSpeed === 'standard' ? 'selected' : ''}`}
                        onClick={() => setShippingSpeed('standard')}
                      >
                        <div className="shipping-speed-left">
                          <input
                            type="radio"
                            name="shipping_speed"
                            value="standard"
                            checked={shippingSpeed === 'standard'}
                            onChange={() => setShippingSpeed('standard')}
                          />
                          <div className="shipping-speed-text">
                            <div className="shipping-speed-title">
                              <strong>Standard Shipping:</strong>{' '}
                              <span style={{ color: standardShippingFee > 0 ? 'var(--slate-900)' : 'var(--green-700)', fontWeight: '600' }}>
                                {standardShippingFee > 0
                                  ? formatMoney(standardShippingFee, { currency: activeCurrency, fractionDigits: activeFractionDigits })
                                  : 'FREE'}
                              </span>
                            </div>
                            <div className="shipping-delivery-days">
                              Estimated Delivery: <strong>4–5 Days</strong>
                            </div>
                          </div>
                        </div>
                      </label>

                      <label
                        className={`shipping-speed-card ${shippingSpeed === 'expedited' ? 'selected' : ''}`}
                        onClick={() => setShippingSpeed('expedited')}
                      >
                        <div className="shipping-speed-left">
                          <input
                            type="radio"
                            name="shipping_speed"
                            value="expedited"
                            checked={shippingSpeed === 'expedited'}
                            onChange={() => setShippingSpeed('expedited')}
                          />
                          <div className="shipping-speed-text">
                            <div className="shipping-speed-title">
                              <strong>Expedited Shipping:</strong>{' '}
                              <span style={{ color: 'var(--slate-600)', fontWeight: '500' }}>
                                {expeditedShippingFee > 0
                                  ? `+${formatMoney(expeditedShippingFee, { currency: activeCurrency, fractionDigits: activeFractionDigits })}`
                                  : 'Charges Apply'}
                              </span>
                            </div>
                            <div className="shipping-delivery-days">
                              Estimated Delivery: <strong>2–3 Business Days</strong>
                            </div>
                          </div>
                        </div>
                      </label>
                    </div>
                  </>
                ) : intlShippingResult.awaitingQuote ? (
                  <div className="intl-quote-callout" role="status" style={{ marginTop: '20px' }}>
                    <div className="intl-quote-callout-header">
                      <AlertCircle size={18} style={{ color: 'var(--orange-600)', flexShrink: 0 }} aria-hidden="true" />
                      <strong>International Export Shipping Quote Required</strong>
                    </div>
                    <p className="intl-quote-callout-body">
                      Live automated courier rates are not configured for <strong>{currentCountry?.name || activeCountryCode}</strong> ({intlShippingResult.billedSlabKg} kg billed slab). International export shipping requires manual confirmation from our logistics desk before payment.
                    </p>
                    <p className="intl-quote-callout-sub">
                      Submit your order below without immediate payment — we will confirm the best courier rate and send your payment link.
                    </p>
                  </div>
                ) : (
                  <fieldset className="checkout-payment-fieldset" style={{ marginTop: '20px' }}>
                    <legend className="checkout-section-title checkout-fieldset-legend">
                      <Truck size={18} /> Select International Courier Partner
                    </legend>
                    <div className={`intl-partner-grid ${intlShippingResult.quotes.length === 1 ? 'single' : ''}`}>
                      {intlShippingResult.quotes.map((quote, idx) => {
                        const isSelected = (activeIntlQuote?.partnerSlug || '') === quote.partnerSlug;
                        const partnerDisplayCost = convertShippingInrToCurrency(quote.finalRateInr, activeCurrency, exchangeRates);
                        return (
                          <label
                            key={quote.partnerSlug}
                            className={`intl-partner-card ${isSelected ? 'selected' : ''}`}
                          >
                            <div className="intl-partner-card-top">
                              <input
                                type="radio"
                                name="shipping_partner"
                                value={quote.partnerSlug}
                                checked={isSelected}
                                onChange={() => setSelectedShippingPartner(quote.partnerSlug)}
                              />
                              <div className="intl-partner-card-title-wrap">
                                <span className="intl-partner-name">{quote.partnerName}</span>
                                {idx === 0 && intlShippingResult.quotes.length > 1 && (
                                  <span className="intl-partner-best-badge">Best Rate</span>
                                )}
                              </div>
                              <span className="intl-partner-price">
                                {formatMoney(partnerDisplayCost, { currency: activeCurrency, fractionDigits: activeFractionDigits })}
                              </span>
                            </div>
                            <div className="intl-partner-card-meta">
                              <span>Destination: <strong>{currentCountry?.name || activeCountryCode}</strong></span>
                              <span>Estimated Transit Time: <strong>{quote.transitEstimate}</strong></span>
                            </div>
                            {isIndiaPayer && activeCurrency !== 'INR' && (
                              <div className="intl-partner-inr-note">
                                Indian reseller settlement: {formatMoney(quote.finalRateInr, { currency: 'INR', fractionDigits: 0 })}
                              </div>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

                {/* Payment Method */}
                {(() => {
                  const isUsdPrimary = activeCurrency === 'USD';
                  const isSupportedLocal = PAYPAL_SUPPORTED_CURRENCIES.has(activeCurrency);
                  const isPayPalUsdFallback = !isIndiaPayer && !isSupportedLocal;
                  const usdRate = Number(exchangeRates?.USD || DEFAULT_BASELINE_RATES.USD || 0.0118);
                  const estimatedUsdTotal = isUsdPrimary
                    ? total
                    : roundCurrency(markedUpInrTotal * usdRate, 'USD');

                  const paypalChargeCurrency = isSupportedLocal && !isUsdPrimary && preferredSettlementCurrency !== 'USD'
                    ? activeCurrency
                    : 'USD';
                  const paypalChargeAmount = paypalChargeCurrency === activeCurrency ? total : estimatedUsdTotal;
                  const paypalChargeDigits = PAYPAL_ZERO_DECIMAL_CURRENCIES.has(paypalChargeCurrency) ? 0 : 2;

                  const paymentOptions = !isIndiaPayer
                    ? [
                        {
                          id: 'paypal',
                          title: isPayPalUsdFallback
                            ? `PayPal (Settled in USD · ${formatMoney(estimatedUsdTotal, { currency: 'USD', fractionDigits: 2 })})`
                            : 'PayPal (Cards & International)',
                          badge: (
                            <img
                              src="/assets/payment-methods/paypal.svg"
                              alt="PayPal"
                              width={32}
                              height={32}
                              style={{ width: '32px', height: '32px', objectFit: 'contain' }}
                              loading="lazy"
                            />
                          ),
                          disabled: !PAYPAL_ENABLED,
                        },
                        {
                          id: 'bank_transfer',
                          title: 'International Bank Wire (SWIFT)',
                          badge: (
                            <img
                              src="/assets/payment-methods/bank-transfer.svg"
                              alt="SBI Bank Transfer"
                              width={32}
                              height={32}
                              style={{ width: '32px', height: '32px', objectFit: 'contain' }}
                              loading="lazy"
                            />
                          ),
                          disabled: !BANK_TRANSFER_ENABLED,
                        },
                      ]
                    : [
                        ...(PHONEPE_ENABLED
                          ? [{
                              id: 'phonepe',
                              title: 'PhonePe',
                              badge: (
                                <img
                                  src="/assets/payment-methods/phonepe.svg"
                                  alt="PhonePe"
                                  width={32}
                                  height={32}
                                  style={{ width: '32px', height: '32px', objectFit: 'contain' }}
                                  loading="lazy"
                                />
                              ),
                            }]
                          : []),
                        {
                          id: 'cashfree',
                          title: 'Cashfree',
                          badge: (
                            <img
                              src="/assets/payment-methods/cashfree.svg"
                              alt="Cashfree"
                              width={32}
                              height={32}
                              style={{ width: '32px', height: '32px', objectFit: 'contain' }}
                              loading="lazy"
                            />
                          ),
                        },
                      ];
                  const selectable = paymentOptions.length > 1;

                  return (
                    <>
                      {!(isInternationalDestination && intlShippingResult.awaitingQuote) && (
                        <>
                          {isIndiaPayer && activeCountryCode === 'IN' && (
                            <fieldset className="checkout-payment-fieldset" style={{ marginTop: '20px' }}>
                              <legend className="checkout-section-title checkout-fieldset-legend">
                                <Package size={17} /> Payment Option
                              </legend>
                              <div className="payment-method-group">
                                <label
                                  id="payment-mode-prepaid"
                                  className={`payment-method-card ${paymentMode !== 'partial_cod' ? 'selected' : ''}`}
                                >
                                  <div className="payment-method-left">
                                    <input
                                      type="radio"
                                      name="payment_mode"
                                      value="prepaid"
                                      checked={paymentMode !== 'partial_cod'}
                                      onChange={() => setPaymentMode('prepaid')}
                                    />
                                    <div className="payment-method-info">
                                      <div className="payment-method-title-row">
                                        <span className="payment-method-title">Pay Full Online (Prepaid)</span>
                                      </div>
                                      <div className="payment-method-subtitle is-wrap">
                                        Pay {formatMoney(markedUpInrTotal, { currency: 'INR', fractionDigits: 2 })} now &middot; Nothing due on delivery
                                      </div>
                                    </div>
                                  </div>
                                </label>

                                <label
                                  id="payment-mode-partial-cod"
                                  className={`payment-method-card ${isPartialCodActive ? 'selected' : ''} ${!isCodEligible ? 'disabled' : ''}`}
                                >
                                  <div className="payment-method-left">
                                    <input
                                      type="radio"
                                      name="payment_mode"
                                      value="partial_cod"
                                      checked={isPartialCodActive}
                                      disabled={!isCodEligible}
                                      onChange={() => isCodEligible && setPaymentMode('partial_cod')}
                                    />
                                    <div className="payment-method-info">
                                      <div className="payment-method-title-row">
                                        <span className="payment-method-title">Cash on Delivery (Partial Advance)</span>
                                      </div>
                                      <div className="payment-method-subtitle is-wrap">
                                        {isCodEligible
                                          ? `Pay ${formatMoney(codBreakdown.advanceInr, { currency: 'INR', fractionDigits: 0 })} now, ${formatMoney(codBreakdown.balanceDueInr, { currency: 'INR', fractionDigits: 0 })} on delivery`
                                          : codExcludedItems.length > 0
                                            ? (codExcludedItems.length === 1
                                                ? `Not available for ${codExcludedItems[0].product?.title || 'this item'}`
                                                : `Not available for ${codExcludedItems.length} items in your cart`)
                                            : 'Available on orders above ₹300'}
                                      </div>
                                    </div>
                                  </div>
                                </label>
                              </div>

                              {isPartialCodActive && (
                                <div className="cod-breakdown-card" role="note" aria-label="Partial COD payment breakdown">
                                  <div className="cod-breakdown-split">
                                    <div className="cod-breakdown-cell">
                                      <span className="cod-breakdown-label">Pay Now Online</span>
                                      <span className="cod-breakdown-value">
                                        {formatMoney(codBreakdown.advanceInr, { currency: 'INR', fractionDigits: 2 })}
                                      </span>
                                    </div>
                                    <div className="cod-breakdown-cell">
                                      <span className="cod-breakdown-label">Due on Delivery (COD)</span>
                                      <span className="cod-breakdown-value">
                                        {formatMoney(codBreakdown.balanceDueInr, { currency: 'INR', fractionDigits: 2 })}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="cod-breakdown-note">
                                    Advance is adjusted against your bill (₹300 under ₹1,000 &middot; ₹500 at ₹1,000+) and is non-refundable on refusal or RTO.
                                  </div>
                                </div>
                              )}
                            </fieldset>
                          )}

                          <fieldset className="checkout-payment-fieldset" style={{ marginTop: '20px' }}>
                        <legend className="checkout-section-title checkout-fieldset-legend">
                          <CreditCard size={17} /> {isPartialCodActive ? `Pay ${formatMoney(codBreakdown.advanceInr, { currency: 'INR', fractionDigits: 0 })} Advance Via` : 'Payment Method'}
                        </legend>

                        {isIndiaPayer && activeCurrency !== 'INR' && (
                          <div className="checkout-billing-callout" style={{ marginBottom: '10px' }}>
                            <span>
                              Indian reseller dropship orders settle in <strong>INR ({formatMoney(markedUpInrTotal, { currency: 'INR', fractionDigits: 2 })})</strong> via PhonePe or Cashfree.
                            </span>
                          </div>
                        )}

                        <div className={`payment-method-group ${!selectable ? 'single' : ''}`}>
                          {paymentOptions.map((opt) => {
                            const selected = !opt.disabled && paymentGateway === opt.id;
                            return (
                              <label
                                key={opt.id}
                                id={`payment-option-${opt.id}`}
                                className={`payment-method-card ${selectable && selected ? 'selected' : ''} ${opt.disabled ? 'disabled' : ''}`}
                              >
                                <div className="payment-method-left">
                                  {selectable && (
                                    <input
                                      type="radio"
                                      name="payment_gateway"
                                      value={opt.id}
                                      checked={selected}
                                      disabled={opt.disabled}
                                      onChange={() => !opt.disabled && setPaymentGateway(opt.id)}
                                    />
                                  )}
                                  <div
                                    className="payment-method-badge"
                                    style={{ background: opt.badgeBg }}
                                  >
                                    {opt.badge}
                                  </div>
                                  <div className="payment-method-info">
                                    <div className="payment-method-title-row">
                                      <span className="payment-method-title">{opt.title}</span>
                                      {opt.disabled && (
                                        <span className="payment-method-coming-soon">
                                          Coming Soon
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      {/* PayPal Settlement Currency Picker / Notice */}
                      {!isIndiaPayer && PAYPAL_ENABLED && paymentGateway === 'paypal' && (
                        <>
                          {isSupportedLocal && !isUsdPrimary ? (
                            <fieldset className="paypal-currency-fieldset">
                              <legend className="paypal-currency-legend">PayPal Settlement Currency</legend>
                              <div className="paypal-currency-options">
                                <label className={`paypal-currency-option ${preferredSettlementCurrency !== 'USD' ? 'selected' : ''}`}>
                                  <input
                                    type="radio"
                                    name="paypal_settlement_currency"
                                    value="LOCAL"
                                    checked={preferredSettlementCurrency !== 'USD'}
                                    onChange={() => setPreferredSettlementCurrency('LOCAL')}
                                  />
                                  <div className="paypal-currency-option-text">
                                    <span className="paypal-currency-option-title">
                                      Pay in {activeCurrency} ({formatMoney(total, { currency: activeCurrency, fractionDigits: activeFractionDigits })})
                                    </span>
                                    <span className="paypal-currency-option-sub">
                                      Charge directly in your selected local currency
                                    </span>
                                  </div>
                                </label>

                                <label className={`paypal-currency-option ${preferredSettlementCurrency === 'USD' ? 'selected' : ''}`}>
                                  <input
                                    type="radio"
                                    name="paypal_settlement_currency"
                                    value="USD"
                                    checked={preferredSettlementCurrency === 'USD'}
                                    onChange={() => setPreferredSettlementCurrency('USD')}
                                  />
                                  <div className="paypal-currency-option-text">
                                    <span className="paypal-currency-option-title">
                                      Pay in USD ({formatMoney(estimatedUsdTotal, { currency: 'USD', fractionDigits: 2 })})
                                    </span>
                                    <span className="paypal-currency-option-sub">
                                      Settle in US Dollars via PayPal
                                    </span>
                                  </div>
                                </label>
                              </div>
                            </fieldset>
                          ) : isPayPalUsdFallback ? (
                            <div className="paypal-currency-note">
                              PayPal does not settle directly in <strong>{activeCurrency}</strong>; this order will settle in{' '}
                              <strong>USD ({formatMoney(estimatedUsdTotal, { currency: 'USD', fractionDigits: 2 })})</strong>.
                            </div>
                          ) : (
                            <div className="paypal-currency-note">
                              {paypalSdkReady
                                ? 'Express PayPal checkout window ready (PayPal wallet & international cards accepted).'
                                : 'PayPal wallet and international debit/credit cards accepted.'}
                            </div>
                          )}
                        </>
                      )}

                      {!isIndiaPayer && !hasInternationalGateway && (
                        <div style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--slate-600)', marginTop: '10px', lineHeight: '1.45', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                          <span>* International online checkout is launching shortly.</span>
                          <a
                            href={`https://wa.me/${(String(storeConfig?.whatsapp || '8948489484').replace(/\D/g, '').length === 10 ? '91' : '') + String(storeConfig?.whatsapp || '8948489484').replace(/\D/g, '')}?text=${encodeURIComponent(
                              `Hello ${storeConfig.name}, I would like to place an international order from ${currentCountry?.name || 'Overseas'} (${formatMoney(total, { currency: activeCurrency, fractionDigits: activeFractionDigits })}). Please share payment details.`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() =>
                              trackWhatsAppClick({
                                source: 'checkout_export_desk',
                                page_path: '/checkout',
                                label: 'Contact Export Desk on WhatsApp',
                              })
                            }
                            style={{ color: 'var(--green-650)', fontWeight: '600', textDecoration: 'none' }}
                          >
                            Contact Export Desk on WhatsApp &rarr;
                          </a>
                        </div>
                      )}

                      {!isIndiaPayer && paymentGateway === 'bank_transfer' && (
                        <div style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--slate-600)', marginTop: '8px', lineHeight: '1.45' }}>
                          * Place your order to receive our State Bank of India (SBI) International Wire (SWIFT) bank details. Orders dispatch once wire settlement is verified.
                        </div>
                      )}

                      {paypalRecoveryState && (
                        <div
                          className={`paypal-retry-banner ${
                            paypalRecoveryState.type === 'PAYER_CANNOT_PAY' ||
                            paypalRecoveryState.type === 'MAX_NUMBER_OF_PAYMENT_ATTEMPTS_EXCEEDED'
                              ? 'is-error'
                              : ''
                          }`}
                          role="alert"
                        >
                          <div>{paypalRecoveryState.message}</div>
                          <div className="paypal-retry-actions">
                            {paypalRecoveryState.canRetry && paypalRecoveryState.type === 'INSTRUMENT_DECLINED' && (
                              <button
                                type="button"
                                className="paypal-retry-btn"
                                disabled={isSubmitting}
                                onClick={handleRetryPayPalSession}
                              >
                                Retry Payment with Another Method
                              </button>
                            )}
                            {paypalRecoveryState.actionUrl && (
                              <a
                                href={paypalRecoveryState.actionUrl}
                                className={
                                  paypalRecoveryState.type === 'PAYER_ACTION_REQUIRED' || paypalRecoveryState.type === 'SDK_FALLBACK'
                                    ? 'paypal-retry-btn'
                                    : 'paypal-secondary-btn'
                                }
                                rel="noopener noreferrer"
                              >
                                {paypalRecoveryState.type === 'PAYER_ACTION_REQUIRED'
                                  ? 'Complete Verification in PayPal'
                                  : 'Continue on PayPal Hosted Page'}
                              </a>
                            )}
                            {paypalRecoveryState.canRetry && (paypalRecoveryState.type === 'PAYER_ACTION_REQUIRED' || paypalRecoveryState.type === 'ORDER_NOT_APPROVED') && (
                              <button
                                type="button"
                                className="paypal-secondary-btn"
                                disabled={isSubmitting}
                                onClick={handleVerifyPendingPayPalCapture}
                              >
                                Check Payment Status
                              </button>
                            )}
                            {BANK_TRANSFER_ENABLED && !isIndiaPayer && (
                              <button
                                type="button"
                                className="paypal-secondary-btn"
                                disabled={isSubmitting}
                                onClick={() => {
                                  setPayPalRecoveryState(null);
                                  setOrderError('');
                                  setPaymentGateway('bank_transfer');
                                }}
                              >
                                Switch to International Bank Wire (SWIFT)
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                        </>
                      )}

                      {orderError && (
                        <div
                          role="alert"
                          style={{
                            background: 'var(--orange-50)',
                            border: '1px solid var(--orange-100)',
                            borderRadius: '8px',
                            padding: '11px 14px',
                            marginTop: '14px',
                            color: 'var(--amber-800)',
                            fontSize: 'var(--text-sm)',
                            fontWeight: 'var(--fw-small)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                        >
                          <AlertCircle size={15} style={{ color: 'var(--orange-600)', flexShrink: 0 }} aria-hidden="true" />
                          <span>{orderError}</span>
                        </div>
                      )}

                      {/* International Export Buyer Protection & Dispatch Proof */}
                      {(() => {
                        const isExportTrustView = isInternationalDestination || !isIndiaPayer;
                        if (!isExportTrustView) return null;
                        return (
                          <section
                            className="checkout-prepaid-trust-card"
                            aria-labelledby="checkout-prepaid-trust-heading"
                          >
                            <div className="checkout-prepaid-trust-header">
                              <ShieldCheck size={16} className="checkout-prepaid-trust-icon" aria-hidden="true" />
                              <h3 id="checkout-prepaid-trust-heading" className="checkout-prepaid-trust-title">
                                Prepaid international dispatch
                              </h3>
                            </div>

                            <p className="checkout-prepaid-trust-subtitle">
                              Every international order includes:
                            </p>

                            <ul className="checkout-prepaid-trust-list">
                              <li>
                                {!isIndiaPayer
                                  ? 'Secure payment via PayPal (cards & wallet) or SBI International Wire (SWIFT).'
                                  : 'Secure INR payment via PhonePe or Cashfree.'}
                              </li>
                              <li>
                                Export invoice by {BUSINESS_FACTS.legalName} (IEC {BUSINESS_FACTS.iec} &middot; GSTIN {BUSINESS_FACTS.gstin} &middot; HSN {BUSINESS_FACTS.fulfillment.hsCodes.join(' / ')}).
                              </li>
                              <li>
                                {BUSINESS_FACTS.qualityControl.checkpoints}-point {BUSINESS_FACTS.address.addressLocality} QC &amp; tracked dispatch in ~{BUSINESS_FACTS.fulfillment.handlingDays.min} business days via DHL Express, FedEx, UPS, Aramex, or India Post.
                              </li>
                            </ul>

                            <div className="checkout-prepaid-trust-footer">
                              <a
                                href={`https://wa.me/${BUSINESS_FACTS.contact.whatsapp}?text=${encodeURIComponent(
                                  `Hello ${BUSINESS_FACTS.brandName}, I have a question about international prepaid checkout and export dispatch.`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="checkout-prepaid-trust-link"
                                onClick={() =>
                                  trackWhatsAppClick({
                                    source: 'checkout_export_trust',
                                    page_path: '/checkout',
                                    label: 'WhatsApp Export Support',
                                  })
                                }
                              >
                                WhatsApp {BUSINESS_FACTS.contact.phone}
                              </a>
                              <span aria-hidden="true">&middot;</span>
                              <a href="/payment-policy" target="_blank" rel="noreferrer">Payment Policy</a>
                              <span aria-hidden="true">&middot;</span>
                              <a href="/returns-cancellation" target="_blank" rel="noreferrer">Returns &amp; Cancellation</a>
                            </div>
                          </section>
                        );
                      })()}

                      {/* Main Submit Action Button */}
                      <button
                        type="submit"
                        className="checkout-submit-btn"
                        disabled={isSubmitting || (!(isInternationalDestination && intlShippingResult.awaitingQuote) && !isIndiaPayer && !hasInternationalGateway)}
                        style={{
                          marginTop: '18px',
                          ...(!(isInternationalDestination && intlShippingResult.awaitingQuote) && !isIndiaPayer && !hasInternationalGateway ? { opacity: 0.65, cursor: 'not-allowed' } : {}),
                        }}
                      >
                        {isSubmitting ? (
                          (isInternationalDestination && intlShippingResult.awaitingQuote ? 'Submitting Quote Request...' : 'Processing...')
                        ) : isInternationalDestination && intlShippingResult.awaitingQuote ? (
                          <>Request Shipping Quote &amp; Place Order <ArrowRight size={17} /></>
                        ) : !isIndiaPayer && !hasInternationalGateway ? (
                          'International Payments Coming Soon'
                        ) : !isIndiaPayer && paymentGateway === 'bank_transfer' ? (
                          <>Place Order (Bank Wire · {formatMoney(total, { currency: activeCurrency, fractionDigits: activeFractionDigits })}) <ArrowRight size={17} /></>
                        ) : !isIndiaPayer ? (
                          <>Pay {formatMoney(paypalChargeAmount, { currency: paypalChargeCurrency, fractionDigits: paypalChargeDigits })} via PayPal <ArrowRight size={17} /></>
                        ) : isPartialCodActive ? (
                          <>Pay {formatMoney(codBreakdown.advanceInr, { currency: 'INR', fractionDigits: 0 })} Advance &amp; Place COD Order <ArrowRight size={17} /></>
                        ) : (
                          <>Pay {formatMoney(markedUpInrTotal, { currency: 'INR', fractionDigits: 2 })} <ArrowRight size={17} /></>
                        )}
                      </button>
                    </>
                  );
                })()}
              </form>
        </div>
      </div>
    </div>
  );
}
