/**
 * @file useCountryCurrency.js
 * @description Centralized Zustand store for country selection, dynamic exchange rates,
 * and user persistence (Cookie + localStorage).
 * 
 * Ensures manual country selection ALWAYS overrides automatic IP detection.
 */

import { create } from 'zustand';
import { DEFAULT_BASELINE_RATES } from '../constants/currencyRates.js';
import { ALL_EXISTING_COUNTRIES } from '../constants/allCountries.js';
import { getLocalizedPrice, calculateLocalizedHybridProductPrice, calculateLocalizedHybridCartTotals, formatCurrency } from '../services/pricingService.js';
import { getDefaultShippingPartners, normalizeShippingPartners } from '../services/internationalShippingService.js';

function normalizeCountryEntry(sc, base = null) {
  const shippingVal = Number(
    sc?.shippingRate ?? sc?.shippingFee ?? sc?.shipping_fee ?? base?.shippingRate ?? base?.shippingFee ?? 0
  );
  const safeShipping = Number.isFinite(shippingVal) ? Math.max(0, shippingVal) : 0;
  const rawUnit = String(sc?.shippingUnit ?? sc?.shipping_unit ?? base?.shippingUnit ?? 'kg').toLowerCase();
  const code = String(sc?.code || base?.code || '').trim().toUpperCase();
  const currency = String(sc?.currency || base?.currency || 'INR').trim().toUpperCase();

  return {
    ...base,
    ...sc,
    code,
    name: String(sc?.name || base?.name || code).trim(),
    currency,
    currencySymbol: String(sc?.currencySymbol || sc?.currency_symbol || base?.currencySymbol || currency).trim(),
    markupPercent: Number(sc?.markupPercent ?? sc?.markup_percent ?? base?.markupPercent ?? 0) || 0,
    flag: sc?.flag && sc.flag !== '🌐' ? sc.flag : (base?.flag || sc?.flag || '🌐'),
    shippingFee: safeShipping,
    shippingRate: safeShipping,
    shippingUnit: rawUnit === 'g' ? 'g' : 'kg',
    enabled: sc?.enabled !== false,
  };
}

export const INITIAL_COUNTRIES = ALL_EXISTING_COUNTRIES.map((c) => normalizeCountryEntry(c));

export const PRESET_ADDITIONAL_COUNTRIES = [
  { code: 'AU', name: 'Australia', currency: 'AUD', currencySymbol: 'A$', markupPercent: 12, flag: '🇦🇺' },
  { code: 'BH', name: 'Bahrain', currency: 'BHD', currencySymbol: 'BHD', markupPercent: 15, flag: '🇧🇭' },
  { code: 'CA', name: 'Canada', currency: 'CAD', currencySymbol: 'CA$', markupPercent: 12, flag: '🇨🇦' },
  { code: 'EU', name: 'Eurozone', currency: 'EUR', currencySymbol: '€', markupPercent: 12, flag: '🇪🇺' },
  { code: 'KW', name: 'Kuwait', currency: 'KWD', currencySymbol: 'KWD', markupPercent: 15, flag: '🇰🇼' },
  { code: 'OM', name: 'Oman', currency: 'OMR', currencySymbol: 'OMR', markupPercent: 15, flag: '🇴🇲' },
  { code: 'SA', name: 'Saudi Arabia', currency: 'SAR', currencySymbol: 'SAR', markupPercent: 15, flag: '🇸🇦' },
  { code: 'SG', name: 'Singapore', currency: 'SGD', currencySymbol: 'S$', markupPercent: 10, flag: '🇸🇬' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP', currencySymbol: '£', markupPercent: 12, flag: '🇬🇧' },
];

const STORAGE_KEY_COUNTRY = 'weave365_country';
const STORAGE_KEY_MANUAL = 'weave365_country_manual';
const COOKIE_KEY_COUNTRY = 'weave365_country';
const COOKIE_KEY_DETECTED = 'weave365_detected_country';
const SESSION_CACHE_KEY_PRICING = 'weave365_country_pricing_cache_v1';
const PRICING_SESSION_TTL_MS = 3 * 60 * 1000; // 3 minutes client session cache

const globalScope = typeof globalThis !== 'undefined' ? globalThis : {};
let countryPricingRequestSeq = 0;

function readSessionPricingCache() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SESSION_CACHE_KEY_PRICING);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.ts || !parsed.data) return null;
    if (Date.now() - parsed.ts > PRICING_SESSION_TTL_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeSessionPricingCache(data) {
  if (typeof window === 'undefined' || !data) return;
  try {
    sessionStorage.setItem(SESSION_CACHE_KEY_PRICING, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // Ignore storage errors
  }
}

function getCookie(name) {
  if (typeof document === 'undefined') return null;
  const matches = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/([.$?*|{}()[\]\\/+^])/g, '\\$1')}=([^;]*)`));
  return matches ? decodeURIComponent(matches[1]) : null;
}

function setCookie(name, value, days = 365) {
  if (typeof document === 'undefined') return;
  const date = new Date();
  date.setTime(date.getTime() + days * 24 * 60 * 60 * 1000);
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; expires=${date.toUTCString()}; SameSite=Lax`;
}

export const useCountryCurrency = create((set, get) => ({
  // State: always initialize identically on server SSR and initial client hydration
  // to prevent hydration mismatch. Client storage (localStorage/cookie) is hydrated
  // immediately upon mount in initCountryCurrency().
  currentCountry: INITIAL_COUNTRIES[0],
  countries: INITIAL_COUNTRIES,
  shippingPartners: getDefaultShippingPartners(),
  shippingPartnersMeta: {
    source: 'seed',
    hasConfiguredPartners: false,
  },
  exchangeRates: DEFAULT_BASELINE_RATES,
  exchangeRateMeta: {
    provider: 'ExchangeRate-API (open.er-api.com)',
    lastUpdated: null,
    nextRefresh: null,
    cacheStatus: 'Active',
  },
  isManualSelection: false,
  isInitialized: false,

  // Actions
  setCountry: (countryOrCode, isManual = true) => {
    const { countries } = get();
    const code = typeof countryOrCode === 'string' ? countryOrCode.toUpperCase() : countryOrCode?.code?.toUpperCase();
    const matched = countries.find((c) => c.code.toUpperCase() === code && c.enabled !== false) || countries[0];

    set({
      currentCountry: matched,
      isManualSelection: isManual,
    });

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY_COUNTRY, matched.code);
        if (isManual) {
          localStorage.setItem(STORAGE_KEY_MANUAL, 'true');
        }
        setCookie(COOKIE_KEY_COUNTRY, matched.code);
      } catch (e) {
        // Ignore storage errors
      }
    }
  },

  setCountries: (countries) => {
    const current = get().currentCountry;
    const resolvedCountries = Array.isArray(countries) && countries.length > 0
      ? countries.map((sc) => {
          const base = INITIAL_COUNTRIES.find((b) => b.code === String(sc?.code || '').trim().toUpperCase());
          return normalizeCountryEntry(sc, base);
        })
      : INITIAL_COUNTRIES;
    const currentStillValid = resolvedCountries.find((c) => c.code === current.code && c.enabled !== false);
    set({
      countries: resolvedCountries,
      currentCountry: currentStillValid || resolvedCountries[0] || INITIAL_COUNTRIES[0],
    });
  },

  setShippingPartners: (shippingPartners, meta = null) => {
    const normalized = Array.isArray(shippingPartners)
      ? normalizeShippingPartners(shippingPartners)
      : getDefaultShippingPartners();
    set({
      shippingPartners: normalized,
      ...(meta ? { shippingPartnersMeta: { ...get().shippingPartnersMeta, ...meta } } : {}),
    });
  },

  setExchangeRates: (exchangeRates, meta = null) => {
    set({
      exchangeRates: {
        ...DEFAULT_BASELINE_RATES,
        ...(exchangeRates || {}),
        INR: 1,
      },
      ...(meta ? { exchangeRateMeta: { ...get().exchangeRateMeta, ...meta } } : {}),
    });
  },

  // Initialize and hydrate country selection & rates
  initCountryCurrency: async (forceRefresh = false) => {
    if (!forceRefresh) {
      if (get().isInitialized) return;
      if (globalScope.__w365CountryPricingInFlight) return globalScope.__w365CountryPricingInFlight;
    }

    const requestId = ++countryPricingRequestSeq;
    let runPromise;
    runPromise = (async () => {
      let savedCode = null;
      let isManual = false;

      if (typeof window !== 'undefined') {
        try {
          isManual = localStorage.getItem(STORAGE_KEY_MANUAL) === 'true';
          const manualCode = isManual ? (localStorage.getItem(STORAGE_KEY_COUNTRY) || getCookie(COOKIE_KEY_COUNTRY)) : null;
          const middlewareDetected = getCookie(COOKIE_KEY_DETECTED);
          const candidateCode = (manualCode || middlewareDetected || '').trim().toUpperCase();
          if (candidateCode) {
            const match = get().countries.find((c) => c.code.toUpperCase() === candidateCode && c.enabled !== false);
            if (match && match.code !== get().currentCountry?.code) {
              set({ currentCountry: match, isManualSelection: isManual });
            }
          }
          savedCode = localStorage.getItem(STORAGE_KEY_COUNTRY) || getCookie(COOKIE_KEY_COUNTRY);
        } catch (e) {
          // Ignore
        }
      }

      const applyServerPayload = (data) => {
        const serverCountries = Array.isArray(data.countries) && data.countries.length > 0
          ? data.countries
          : [];

        // When admin has configured countries in database, use ONLY the admin-configured list.
        // Fallback to INITIAL_COUNTRIES only if database has zero configured countries.
        let resolvedCountries = [];
        if (serverCountries.length > 0) {
          resolvedCountries = serverCountries.map((sc) => {
            const base = INITIAL_COUNTRIES.find((b) => b.code?.toUpperCase() === sc.code?.toUpperCase());
            return normalizeCountryEntry(sc, base);
          });
        } else {
          resolvedCountries = INITIAL_COUNTRIES;
        }

        const serverRates = data.exchangeRates || DEFAULT_BASELINE_RATES;
        const serverMeta = data.exchangeRateMeta || {};
        const detectedCode = (data.detectedCountry || 'IN').toUpperCase();
        const serverPartners = Array.isArray(data.shippingPartners)
          ? normalizeShippingPartners(data.shippingPartners)
          : get().shippingPartners;
        const serverPartnersMeta = data.shippingPartnersMeta || get().shippingPartnersMeta;

        // MANUAL SELECTION ALWAYS TAKES PRIORITY OVER AUTOMATIC DETECTION.
        // Non-manual saved codes must NEVER block live IP detection (e.g. when traveling or after cache fixes).
        let targetCode = 'IN';
        if (isManual && savedCode) {
          targetCode = savedCode.toUpperCase();
        } else if (detectedCode) {
          targetCode = detectedCode;
        } else if (savedCode) {
          targetCode = savedCode.toUpperCase();
        }

        const selectedCountry = resolvedCountries.find((c) => c.code.toUpperCase() === targetCode && c.enabled !== false)
          || resolvedCountries.find((c) => c.code === 'IN' && c.enabled !== false)
          || resolvedCountries.find((c) => c.enabled !== false)
          || resolvedCountries[0];

        set({
          countries: resolvedCountries,
          currentCountry: selectedCountry,
          shippingPartners: serverPartners,
          shippingPartnersMeta: serverPartnersMeta,
          exchangeRates: serverRates,
          exchangeRateMeta: serverMeta,
          isManualSelection: isManual,
          isInitialized: true,
        });

        // Keep storage synced with current country without marking auto-detection as manual
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(STORAGE_KEY_COUNTRY, selectedCountry.code);
            setCookie(COOKIE_KEY_COUNTRY, selectedCountry.code);
          } catch (e) {}
        }
      };

      if (!forceRefresh) {
        const cachedPayload = readSessionPricingCache();
        if (cachedPayload) {
          applyServerPayload(cachedPayload);
          return;
        }
      }

      try {
        const res = await fetch('/api/country-pricing', { cache: 'no-store' });
        if (requestId !== countryPricingRequestSeq) return;
        if (res.ok) {
          const data = await res.json();
          if (requestId !== countryPricingRequestSeq) return;
          writeSessionPricingCache(data);
          applyServerPayload(data);
          return;
        }
      } catch (err) {
        console.warn('[useCountryCurrency] Failed to fetch country pricing:', err.message);
      }

      if (requestId !== countryPricingRequestSeq) return;

      // Fallback if API fails: respect manual selection, then middleware geo cookie, then savedCode
      const initialCountries = get().countries;
      const middlewareCode = typeof window !== 'undefined' ? getCookie(COOKIE_KEY_DETECTED) : null;
      const fallbackCode = (isManual && savedCode)
        ? savedCode.toUpperCase()
        : (middlewareCode || savedCode || 'IN').toUpperCase();
      const selected = initialCountries.find((c) => c.code.toUpperCase() === fallbackCode && c.enabled !== false) || initialCountries[0];
      set({
        countries: initialCountries,
        currentCountry: selected,
        isManualSelection: isManual,
        isInitialized: true,
      });
    })().finally(() => {
      if (globalScope.__w365CountryPricingInFlight === runPromise) {
        globalScope.__w365CountryPricingInFlight = null;
      }
    });

    globalScope.__w365CountryPricingInFlight = runPromise;
    return runPromise;
  },

  // Helper getters for convenience
  getPrice: (basePrice) => {
    const { currentCountry, exchangeRates } = get();
    return getLocalizedPrice(basePrice, currentCountry, exchangeRates);
  },

  formatPrice: (basePrice) => {
    const { currentCountry, exchangeRates } = get();
    const localized = getLocalizedPrice(basePrice, currentCountry, exchangeRates);
    return localized.formatted;
  },

  getHybridPrice: (product, qty, customVariant) => {
    const { currentCountry, exchangeRates } = get();
    return calculateLocalizedHybridProductPrice(product, qty, customVariant, currentCountry, exchangeRates);
  },

  getCartTotals: (items, priceAccess) => {
    const { currentCountry, exchangeRates } = get();
    return calculateLocalizedHybridCartTotals(items, priceAccess, currentCountry, exchangeRates);
  },
}));
