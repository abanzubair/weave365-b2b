/**
 * New Year 2027 Offer — Single source of truth.
 *
 * To disable without deleting files: set `enabled: false`.
 * To remove completely later:
 *   1. Delete `src/features/new-year-offer/`
 *   2. Remove the 2 NewYearOfferModal lines from `src/components/AppShell.jsx`
 *   3. Remove the `NEW_YEAR_OFFER` promo bar from `src/views/CheckoutPage.jsx`
 *      and `.checkout-coupon-promo-bar--newyear` rules from `src/styles/checkout.css`
 *   4. Deactivate or delete coupon `NEWYEAR27` in Supabase `public.coupons`
 */

import { seoCategoryRoutes } from '../../config.js';

export const NEW_YEAR_OFFER = {
  enabled: true,
  couponCode: 'NEWYEAR27',
  headline: '10% OFF',
  subline: 'Happy New Year · Direct from Varanasi looms',
  codLine: 'COD available',
  presenter: 'Weave 365',
  event: 'New Year 2027',
  stubText: 'Admit One',
  watermark: '2027',
  termsLine: 'Once per account · Valid till 31 Jan 2027',
  expiresAtIso: '2027-01-31T23:59:59+05:30',

  // Popup entrance delay (in-memory dismiss only; shows on every fresh visit/reload)
  openDelayMs: 450,
};

const CATALOG_ROUTES = new Set([
  '/',
  '/catalogue',
  '/new-arrivals',
  // SEO category collection routes
  ...Object.keys(seoCategoryRoutes).map((slug) => `/${slug}`),
  // Product-focused SEO landing pages
  '/katan-silk-sarees',
  '/organza-banarasi-sarees',
  '/bridal-banarasi-sarees',
  '/meenakari-sarees',
  '/soft-silk-sarees',
]);

const PRODUCT_EXCLUDED_PREFIXES = new Set([
  'admin',
  'api',
  'blog',
  'hi',
  'wholesale',
  'partner',
  'order-tracking',
  'checkout',
  'cart',
  'account',
  'login',
  'signup',
  'register',
  'reseller-dashboard',
  'developer-api',
]);

/**
 * Returns true on Homepage, Catalogue / Category pages, and Product Detail pages.
 */
export function isOfferEligibleRoute(pathname) {
  if (!pathname) return false;
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';

  if (CATALOG_ROUTES.has(clean)) {
    return true;
  }

  // Product detail pages: /:slug/:productId (exactly 2 path segments)
  const segments = clean.split('/').filter(Boolean);
  if (segments.length === 2 && !PRODUCT_EXCLUDED_PREFIXES.has(segments[0])) {
    return true;
  }

  return false;
}

export function isOfferExpired(now = Date.now()) {
  const expiryMs = Date.parse(NEW_YEAR_OFFER.expiresAtIso);
  if (Number.isNaN(expiryMs)) return false;
  return now > expiryMs;
}
