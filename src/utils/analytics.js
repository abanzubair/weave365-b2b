'use client';

/**
 * Safe GA4 event helpers (`G-4K369BHS5L`).
 * Restricts tracking strictly to production hostnames (`www.weave365.com`, `weave365.com`)
 * and suppresses /admin routes and logged-in admin sessions so internal activity
 * never pollutes production conversion reporting.
 */

export const GA_MEASUREMENT_ID = 'G-4K369BHS5L';
const GA_DISABLE_FLAG = `ga-disable-${GA_MEASUREMENT_ID}`;
const PROD_HOSTNAMES = new Set(['www.weave365.com', 'weave365.com']);

export function isProdAnalyticsHost(hostname) {
  return PROD_HOSTNAMES.has(String(hostname || '').toLowerCase());
}

/**
 * Dynamically toggles Google Analytics opt-out for the current session/route.
 * Always resets to `false` for non-admin customers on public production pages
 * so real customer data is never suppressed (even after an admin signs out).
 */
export function syncGaAdminOptOut({ isAdmin = false, isAdminRoute = false } = {}) {
  if (typeof window === 'undefined') return;
  const shouldDisable =
    !isProdAnalyticsHost(window.location.hostname) ||
    Boolean(isAdmin) ||
    Boolean(isAdminRoute) ||
    (typeof window.location.pathname === 'string' && window.location.pathname.startsWith('/admin'));
  window[GA_DISABLE_FLAG] = shouldDisable;
}

export function isAnalyticsEnabled() {
  if (typeof window === 'undefined') return false;
  const { hostname, pathname } = window.location;
  if (!isProdAnalyticsHost(hostname)) return false;
  if (typeof pathname === 'string' && pathname.startsWith('/admin')) return false;
  if (window[GA_DISABLE_FLAG] === true) return false;
  return typeof window.gtag === 'function';
}

export function trackEvent(eventName, params = {}) {
  if (!eventName || !isAnalyticsEnabled()) return;
  try {
    window.gtag('event', eventName, params);
  } catch {
    // Non-blocking: never break UX on analytics errors
  }
}

export function trackWhatsAppClick({
  source = 'unknown',
  page_path,
  label,
  sku,
  ...rest
} = {}) {
  const resolvedPath =
    page_path || (typeof window !== 'undefined' ? window.location.pathname : '/');
  trackEvent('whatsapp_click', {
    source,
    page_path: resolvedPath,
    ...(label ? { label } : {}),
    ...(sku ? { sku } : {}),
    ...rest,
  });
}

export function trackGenerateLead({
  form_name = 'inquiry',
  value,
  currency = 'INR',
  ...rest
} = {}) {
  const payload = {
    form_name,
    currency,
    ...rest,
  };
  if (Number.isFinite(Number(value)) && Number(value) > 0) {
    payload.value = Number(value);
  }
  trackEvent('generate_lead', payload);
}

export function trackSignUp({
  method = 'email',
  user_type,
  ...rest
} = {}) {
  trackEvent('sign_up', {
    method,
    ...(user_type ? { user_type } : {}),
    ...rest,
  });
}

export function trackViewItem({
  items = [],
  value,
  currency = 'INR',
  ...rest
} = {}) {
  const payload = {
    currency,
    items: Array.isArray(items) ? items : [],
    ...rest,
  };
  if (Number.isFinite(Number(value)) && Number(value) >= 0) {
    payload.value = Number(value);
  }
  trackEvent('view_item', payload);
}

export function trackAddToCart({
  items = [],
  value,
  currency = 'INR',
  ...rest
} = {}) {
  const payload = {
    currency,
    items: Array.isArray(items) ? items : [],
    ...rest,
  };
  if (Number.isFinite(Number(value)) && Number(value) >= 0) {
    payload.value = Number(value);
  }
  trackEvent('add_to_cart', payload);
}

export function trackBeginCheckout({
  items = [],
  value,
  currency = 'INR',
  ...rest
} = {}) {
  const payload = {
    currency,
    items: Array.isArray(items) ? items : [],
    ...rest,
  };
  if (Number.isFinite(Number(value)) && Number(value) >= 0) {
    payload.value = Number(value);
  }
  trackEvent('begin_checkout', payload);
}

export function trackAddShippingInfo({
  items = [],
  value,
  currency = 'INR',
  shipping_tier,
  coupon,
  ...rest
} = {}) {
  const payload = {
    currency,
    items: Array.isArray(items) ? items : [],
    ...(shipping_tier ? { shipping_tier: String(shipping_tier) } : {}),
    ...(coupon ? { coupon: String(coupon) } : {}),
    ...rest,
  };
  if (Number.isFinite(Number(value)) && Number(value) >= 0) {
    payload.value = Number(value);
  }
  trackEvent('add_shipping_info', payload);
}

export function trackAddPaymentInfo({
  items = [],
  value,
  currency = 'INR',
  payment_type,
  coupon,
  ...rest
} = {}) {
  const payload = {
    currency,
    items: Array.isArray(items) ? items : [],
    ...(payment_type ? { payment_type: String(payment_type) } : {}),
    ...(coupon ? { coupon: String(coupon) } : {}),
    ...rest,
  };
  if (Number.isFinite(Number(value)) && Number(value) >= 0) {
    payload.value = Number(value);
  }
  trackEvent('add_payment_info', payload);
}

export function trackPurchase({
  transaction_id,
  value,
  currency = 'INR',
  items = [],
  coupon,
  shipping,
  ...rest
} = {}) {
  if (!transaction_id) return;
  const payload = {
    transaction_id: String(transaction_id),
    currency,
    value: Number.isFinite(Number(value)) ? Number(value) : 0,
    items: Array.isArray(items) ? items : [],
    ...(coupon ? { coupon } : {}),
    ...(Number.isFinite(Number(shipping)) ? { shipping: Number(shipping) } : {}),
    ...rest,
  };
  trackEvent('purchase', payload);
}
