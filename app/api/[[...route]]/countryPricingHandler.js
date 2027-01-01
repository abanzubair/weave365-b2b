/**
 * @file countryPricingHandler.js
 * @description Edge API handler for country detection, country-specific pricing configurations,
 * and centralized dynamic exchange rates fetched directly from Supabase.
 */

import { getCloudflareContext } from '@opennextjs/cloudflare';
import { getExchangeRates, refreshExchangeRates, DEFAULT_BASELINE_RATES } from '../../../src/services/exchangeRateService.js';
import { INITIAL_COUNTRIES } from '../../../src/store/useCountryCurrency.js';
import {
  getDefaultShippingPartners,
  loadShippingPartnersFromSupabase,
} from '../../../src/services/internationalShippingService.js';
import {
  getCachedSheetDataRow,
  getOrFetchEdgeCached,
  invalidateEdgeDataCache,
  invalidateSheetDataCache,
  isRealSupabaseClient,
} from '../../../src/utils/edgeDataCache.js';

function normalizeCountryEntry(raw = {}, sheetMatch = null, index = 0) {
  const shippingFeeVal = Number(
    raw.shipping_fee ??
    raw.shipping_rate ??
    raw.shippingRate ??
    raw.shippingFee ??
    sheetMatch?.shippingRate ??
    sheetMatch?.shippingFee ??
    sheetMatch?.shipping_fee ??
    0
  );
  const cleanShipping = Number.isFinite(shippingFeeVal) && shippingFeeVal >= 0 ? shippingFeeVal : 0;
  const rawUnit = String(raw.shipping_unit || raw.shippingUnit || sheetMatch?.shippingUnit || 'kg').toLowerCase();
  const shippingUnit = rawUnit === 'g' ? 'g' : 'kg';
  const code = String(raw.code || sheetMatch?.code || '').trim().toUpperCase();
  const currency = String(raw.currency || sheetMatch?.currency || 'INR').trim().toUpperCase();

  return {
    code,
    name: String(raw.name || sheetMatch?.name || code).trim(),
    currency,
    currencySymbol: String(raw.currency_symbol || raw.currencySymbol || sheetMatch?.currencySymbol || currency).trim(),
    markupPercent: Number(raw.markup_percent ?? raw.markupPercent ?? sheetMatch?.markupPercent ?? 0) || 0,
    shippingFee: cleanShipping,
    shippingRate: cleanShipping,
    shippingUnit,
    flag: raw.flag || sheetMatch?.flag || '🌐',
    enabled: raw.enabled !== false,
    isBase: Boolean(raw.is_base ?? raw.isBase),
    sortOrder: raw.sort_order ?? raw.sortOrder ?? index + 1,
  };
}

const ALLOWED_ADMIN_ORIGINS = [
  'https://www.weave365.com',
  'https://weave365.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

function getCorsHeaders(request) {
  const origin = request?.headers?.get('origin');
  const isAllowed = origin && (ALLOWED_ADMIN_ORIGINS.includes(origin) || origin.endsWith('.weave365.com'));

  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

let supabaseInstance = null;
async function getSupabase(token = null) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const { createClient } = await import('@supabase/supabase-js');

  if (token) {
    return createClient(url, key, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
  }

  if (!supabaseInstance) {
    supabaseInstance = createClient(url, key);
  }
  return supabaseInstance;
}

function getCloudflareCountry() {
  try {
    return getCloudflareContext()?.cf?.country || null;
  } catch {
    return null;
  }
}

/**
 * Detects visitor country from reverse proxy / CDN headers
 */
function detectCountryFromHeaders(request) {
  const headers = request.headers;
  const cfCountry =
    headers.get('cf-ipcountry') ||
    getCloudflareCountry() ||
    request.cf?.country;
  const vercelCountry = headers.get('x-vercel-ip-country');
  const geoCountry = headers.get('x-country-code') || headers.get('geoip-country-code');

  const detected = cfCountry || vercelCountry || geoCountry;
  if (detected && detected !== 'XX' && detected !== 'T1') {
    return String(detected).trim().toUpperCase();
  }
  return 'IN';
}

/**
 * Verifies that a Bearer token belongs to an authorized admin user.
 * @param {string} token
 * @param {any} supabase
 * @returns {Promise<{ ok: boolean, status?: number, error?: string, authUser?: any }>}
 */
async function verifyAdminToken(token, supabase) {
  if (!token) {
    return { ok: false, status: 401, error: 'Missing authentication token.' };
  }

  const { data: { user: authUser }, error: userError } = await supabase.auth.getUser(token);
  if (userError || !authUser?.email) {
    return { ok: false, status: 401, error: 'Invalid or expired session token.' };
  }

  const adminEmailsList = String(process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const userEmail = authUser.email.trim().toLowerCase();
  let isAuthorized = adminEmailsList.includes(userEmail);

  if (!isAuthorized) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', authUser.id)
      .maybeSingle();

    if (profile?.role === 'admin') {
      isAuthorized = true;
    }
  }

  if (!isAuthorized) {
    return { ok: false, status: 403, error: 'Forbidden: Admin privileges required.' };
  }

  return { ok: true, authUser };
}

const COUNTRY_PRICING_MEMORY_TTL_MS = 5 * 60 * 1000;
let sharedPayloadCache = null;

function invalidateSharedPayloadCache() {
  sharedPayloadCache = null;
}

/**
 * GET /api/country-pricing
 * Fetches country configurations and current exchange rates directly from Supabase
 */
export async function GET(request) {
  const corsHeaders = getCorsHeaders(request);

  try {
    const url = new URL(request.url);
    const wantsFresh = url.searchParams.get('fresh') === '1';
    const authHeader = request.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();

    const detectedCountry = detectCountryFromHeaders(request);
    let isAuthorizedFresh = false;
    let supabase = null;

    if (wantsFresh && token) {
      supabase = await getSupabase(token);
      if (supabase) {
        const adminCheck = await verifyAdminToken(token, supabase).catch(() => ({ ok: false }));
        if (adminCheck.ok) {
          isAuthorizedFresh = true;
          invalidateSharedPayloadCache();
          await Promise.all([
            invalidateSheetDataCache(['country_pricing_config']),
            invalidateEdgeDataCache(['table:country_pricing_configs_ordered']),
          ]);
        }
      }
    }

    // Fast L1 isolate cache for country/rates/shipping data (only detectedCountry varies per visitor)
    if (!isAuthorizedFresh && sharedPayloadCache && (Date.now() - sharedPayloadCache.timestamp < COUNTRY_PRICING_MEMORY_TTL_MS)) {
      const body = `{"success":true,"detectedCountry":${JSON.stringify(detectedCountry)},${sharedPayloadCache.tailJson}`;
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store, max-age=0',
          'Vary': 'CF-IPCountry, X-Vercel-IP-Country',
          ...corsHeaders,
        },
      });
    }

    if (!supabase) {
      supabase = await getSupabase(null);
    }

    let countries = [];

    if (supabase) {
      try {
        // 1. Fetch sheet_data table via Edge Cache
        let sheetCountries = [];
        try {
          const sheetData = await getCachedSheetDataRow(supabase, 'country_pricing_config');

          if (sheetData?.csv_data) {
            const parsed = typeof sheetData.csv_data === 'string'
              ? JSON.parse(sheetData.csv_data)
              : sheetData.csv_data;
            if (Array.isArray(parsed) && parsed.length > 0) {
              sheetCountries = parsed;
            }
          }
        } catch (e) {
          console.warn('[CountryPricingHandler] sheet_data fetch note:', e.message);
        }

        // 2. Fetch from country_pricing_configs table via Edge Cache
        const useEdgeCache = isRealSupabaseClient(supabase);
        const dbRows = await getOrFetchEdgeCached(
          'table:country_pricing_configs_ordered',
          async () => {
            const { data, error: dbError } = await supabase
              .from('country_pricing_configs')
              .select('*')
              .order('sort_order', { ascending: true })
              .order('created_at', { ascending: true });
            if (dbError) return null;
            return Array.isArray(data) ? data : [];
          },
          { ttlSeconds: 1800, r2TtlSeconds: 21600, bypass: !useEdgeCache }
        );

        if (Array.isArray(dbRows) && dbRows.length > 0) {
          countries = dbRows.map((r, idx) => {
            const sheetMatch = sheetCountries.find((sc) => sc.code?.toUpperCase() === r.code?.toUpperCase());
            return normalizeCountryEntry(r, sheetMatch, idx);
          });
        } else if (sheetCountries.length > 0) {
          countries = sheetCountries.map((sc, idx) => normalizeCountryEntry(sc, null, idx));
        }
      } catch (err) {
        console.warn('[CountryPricingHandler] Supabase query error:', err.message);
      }
    }

    // Safety fallback only if Supabase returned zero records
    if (!countries || countries.length === 0) {
      countries = INITIAL_COUNTRIES.map((c, idx) => normalizeCountryEntry(c, null, idx));
    }

    const [exchangeRes, shippingRes] = await Promise.all([
      getExchangeRates().catch((err) => {
        console.warn('[CountryPricingHandler] Exchange rate fallback:', err?.message || err);
        return {
          rates: DEFAULT_BASELINE_RATES,
          provider: 'Baseline Fallback',
          lastUpdated: new Date().toISOString(),
          nextRefresh: null,
          cacheStatus: 'Fallback',
        };
      }),
      loadShippingPartnersFromSupabase(supabase, { fallbackToSeed: true, activeOnly: true }).catch(() => ({
        partners: getDefaultShippingPartners(),
        source: 'seed',
        hasConfiguredPartners: false,
      })),
    ]);

    const { rates, provider, lastUpdated, nextRefresh, cacheStatus } = exchangeRes;
    const tailJson =
      `"defaultCountry":"IN","countries":${JSON.stringify(countries)},"exchangeRates":${JSON.stringify(rates)},"exchangeRateMeta":${JSON.stringify({
        provider,
        lastUpdated,
        nextRefresh,
        cacheStatus,
      })},"shippingPartners":${JSON.stringify(shippingRes?.partners || getDefaultShippingPartners())},"shippingPartnersMeta":${JSON.stringify({
        source: shippingRes?.source || 'seed',
        hasConfiguredPartners: Boolean(shippingRes?.hasConfiguredPartners),
      })}}`;

    if (supabase && isRealSupabaseClient(supabase)) {
      sharedPayloadCache = { tailJson, timestamp: Date.now() };
    }

    return new Response(
      `{"success":true,"detectedCountry":${JSON.stringify(detectedCountry)},${tailJson}`,
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store, max-age=0',
          'Vary': 'CF-IPCountry, X-Vercel-IP-Country',
          ...corsHeaders,
        },
      }
    );
  } catch (err) {
    console.error('[CountryPricingHandler] GET error:', err);
    return new Response(
      JSON.stringify({
        error: err.message || 'Internal server error',
        countries: INITIAL_COUNTRIES,
        detectedCountry: 'IN',
        exchangeRates: DEFAULT_BASELINE_RATES,
        shippingPartners: getDefaultShippingPartners(),
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }
    );
  }
}

/**
 * POST /api/admin/country-pricing
 * Admin management endpoint (save configs to Supabase, refresh rates)
 */
export async function POST(request) {
  const corsHeaders = getCorsHeaders(request);

  try {
    const authHeader = request.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();

    const supabase = await getSupabase(token);
    if (!supabase) {
      return new Response(JSON.stringify({ error: 'Database unconfigured' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    // 1. Authorize Admin
    const adminCheck = await verifyAdminToken(token, supabase);
    if (!adminCheck.ok) {
      return new Response(JSON.stringify({ error: adminCheck.error }), {
        status: adminCheck.status,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    // 2. Handle Actions
    const body = await request.json();
    const { action } = body;

    if (action === 'refresh_exchange_rates') {
      const refreshed = await refreshExchangeRates();
      invalidateSharedPayloadCache();
      return new Response(
        JSON.stringify({
          success: true,
          exchangeRates: refreshed.rates,
          exchangeRateMeta: {
            provider: refreshed.provider,
            lastUpdated: refreshed.lastUpdated,
            nextRefresh: refreshed.nextRefresh,
            cacheStatus: refreshed.cacheStatus,
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...corsHeaders },
        }
      );
    }

    if (action === 'save_country_pricing') {
      const { countries } = body;
      if (!Array.isArray(countries) || countries.length === 0) {
        return new Response(JSON.stringify({ error: 'Invalid countries configuration.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...corsHeaders },
        });
      }

      // Validate countries structure & numeric markups and shipping fees
      const seenCodes = new Set();
      const validatedCountries = [];
      for (let index = 0; index < countries.length; index++) {
        const c = countries[index];
        const code = String(c?.code || '').trim().toUpperCase();
        const name = String(c?.name || '').trim();
        if (!/^[A-Z]{2}$/.test(code) || !name) {
          return new Response(
            JSON.stringify({ error: `Invalid country entry at index ${index}: 2-letter code and name are required.` }),
            { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
          );
        }
        if (seenCodes.has(code)) {
          return new Response(
            JSON.stringify({ error: `Duplicate country code: ${code}` }),
            { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
          );
        }
        seenCodes.add(code);

        const markup = Number(c.markupPercent);
        const shipping = Number(c.shippingRate ?? c.shippingFee ?? 0);
        const unit = (c.shippingUnit || 'kg').toLowerCase() === 'g' ? 'g' : 'kg';
        validatedCountries.push({
          code,
          name,
          currency: String(c.currency || 'INR').trim().toUpperCase(),
          currencySymbol: String(c.currencySymbol || c.currency || '').trim(),
          markupPercent: isNaN(markup) ? 0 : markup,
          shippingFee: isNaN(shipping) ? 0 : Math.max(0, shipping),
          shippingRate: isNaN(shipping) ? 0 : Math.max(0, shipping),
          shippingUnit: unit,
          flag: c.flag || '🌐',
          enabled: c.enabled !== false,
          isBase: Boolean(c.isBase),
          sortOrder: index + 1,
        });
      }

      const timestamp = new Date().toISOString();

      // 1. Save directly into Supabase country_pricing_configs table
      const rowsWithShipping = validatedCountries.map((c) => ({
        code: c.code,
        name: c.name,
        currency: c.currency,
        currency_symbol: c.currencySymbol,
        markup_percent: c.markupPercent,
        shipping_fee: c.shippingFee,
        shipping_rate: c.shippingRate,
        shipping_unit: c.shippingUnit,
        flag: c.flag,
        enabled: c.enabled,
        is_base: c.isBase,
        sort_order: c.sortOrder,
        updated_at: timestamp,
      }));

      let { error: upsertError } = await supabase
        .from('country_pricing_configs')
        .upsert(rowsWithShipping, { onConflict: 'code' });

      // If the table doesn't have shipping columns yet, fallback to saving without them
      if (upsertError && (upsertError.code === '42703' || upsertError.message?.includes('shipping'))) {
        const rowsWithoutShipping = validatedCountries.map((c) => ({
          code: c.code,
          name: c.name,
          currency: c.currency,
          currency_symbol: c.currencySymbol,
          markup_percent: c.markupPercent,
          flag: c.flag,
          enabled: c.enabled,
          is_base: c.isBase,
          sort_order: c.sortOrder,
          updated_at: timestamp,
        }));
        const retryResult = await supabase
          .from('country_pricing_configs')
          .upsert(rowsWithoutShipping, { onConflict: 'code' });
        upsertError = retryResult.error;
      }

      if (upsertError) {
        console.error('[CountryPricingHandler] country_pricing_configs upsert error:', upsertError);
        throw new Error(`Supabase table error: ${upsertError.message || JSON.stringify(upsertError)}`);
      }

      // 2. Remove deleted countries from database (except base country)
      const currentCodes = validatedCountries.map((c) => c.code);
      const { data: existingRows } = await supabase
        .from('country_pricing_configs')
        .select('code, is_base');

      if (Array.isArray(existingRows)) {
        const toDelete = existingRows
          .filter((r) => !r.is_base && !currentCodes.includes(r.code))
          .map((r) => r.code);

        if (toDelete.length > 0) {
          await supabase
            .from('country_pricing_configs')
            .delete()
            .in('code', toDelete);
        }
      }

      // 3. Also keep sheet_data updated as a secondary backup
      try {
        await supabase.from('sheet_data').upsert({
          id: 'country_pricing_config',
          csv_data: JSON.stringify(validatedCountries),
          updated_at: timestamp,
        });
      } catch (sheetErr) {
        console.warn('[CountryPricingHandler] sheet_data sync note:', sheetErr.message);
      }

      invalidateSharedPayloadCache();
      await Promise.all([
        invalidateSheetDataCache('country_pricing_config'),
        invalidateEdgeDataCache([
          'table:country_pricing_configs',
          'table:country_pricing_configs_ordered',
        ]),
      ]);

      return new Response(
        JSON.stringify({
          success: true,
          countries: validatedCountries,
          timestamp,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...corsHeaders },
        }
      );
    }

    return new Response(JSON.stringify({ error: `Unknown action: ${action}` }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  } catch (err) {
    console.error('[CountryPricingHandler] POST error:', err);
    return new Response(
      JSON.stringify({ error: err.message || 'Internal server error' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }
    );
  }
}

