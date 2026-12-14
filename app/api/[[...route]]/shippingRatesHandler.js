/**
 * @file app/api/[[...route]]/shippingRatesHandler.js
 * @description Edge API handler for reading and managing multi-partner international
 * shipping rate matrices (zones, country mappings, weight slabs, overage rates, and markup %).
 */

export const runtime = 'edge';

import { invalidateEdgeDataCache, invalidateSheetDataCache } from '../../../src/utils/edgeDataCache.js';

import {
  DEFAULT_WEIGHT_SLABS,
  getDefaultShippingPartners,
  loadShippingPartnersFromSupabase,
  validateShippingPartnersPayload,
} from '../../../src/services/internationalShippingService.js';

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
    ...(isAllowed ? { Vary: 'Origin' } : {}),
  };
}

let testSupabaseClient = null;
export function _setSupabaseClientForTesting(client) {
  testSupabaseClient = client;
}

let supabaseReadInstance = null;
let supabaseServiceInstance = null;

async function getSupabaseClient({ token = null, preferServiceRole = false } = {}) {
  if (testSupabaseClient) return testSupabaseClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const key = preferServiceRole ? (serviceKey || anonKey) : (anonKey || serviceKey);
  if (!url || !key) return null;

  const { createClient } = await import('@supabase/supabase-js');

  if (token) {
    return createClient(url, key, {
      auth: { persistSession: false },
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
  }

  if (preferServiceRole && serviceKey) {
    if (!supabaseServiceInstance) {
      supabaseServiceInstance = createClient(url, serviceKey, { auth: { persistSession: false } });
    }
    return supabaseServiceInstance;
  }

  if (!supabaseReadInstance) {
    supabaseReadInstance = createClient(url, key, { auth: { persistSession: false } });
  }
  return supabaseReadInstance;
}

function isMissingRelationError(err) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function isMissingFunctionError(err) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('could not find the function') ||
    (msg.includes('function') && msg.includes('does not exist'))
  );
}

async function authorizeAdmin(request, corsHeaders) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!token) {
    return {
      ok: false,
      response: new Response(JSON.stringify({ success: false, error: 'Missing authentication token.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }),
    };
  }

  const authClient = await getSupabaseClient({ token, preferServiceRole: true });
  if (!authClient) {
    return {
      ok: false,
      response: new Response(JSON.stringify({ success: false, error: 'Database unconfigured.' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }),
    };
  }

  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  const authUser = userData?.user;
  if (userError || !authUser?.email) {
    return {
      ok: false,
      response: new Response(JSON.stringify({ success: false, error: 'Invalid or expired session token.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }),
    };
  }

  const adminEmailsList = String(process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const userEmail = authUser.email.trim().toLowerCase();
  let isAuthorized = adminEmailsList.includes(userEmail);

  const writeClient = (await getSupabaseClient({ preferServiceRole: true })) || authClient;

  if (!isAuthorized) {
    try {
      const { data: profile } = await writeClient
        .from('profiles')
        .select('role')
        .eq('id', authUser.id)
        .maybeSingle();
      if (profile?.role === 'admin') {
        isAuthorized = true;
      }
    } catch {
      // Check via authClient fallback if needed
    }
  }

  if (!isAuthorized) {
    return {
      ok: false,
      response: new Response(JSON.stringify({ success: false, error: 'Forbidden: Admin privileges required.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }),
    };
  }

  return { ok: true, authUser, writeClient };
}

async function persistToNormalizedTablesFallback(writeClient, partners, timestamp) {
  const { data: existingPartners, error: fetchErr } = await writeClient
    .from('shipping_partners')
    .select('id, slug');

  if (fetchErr) {
    if (isMissingRelationError(fetchErr)) {
      return { ok: false, normalizedTablesReady: false };
    }
    throw new Error(`shipping_partners read error: ${fetchErr.message}`);
  }

  const incomingSlugs = new Set(partners.map((p) => p.slug));
  const partnersToDelete = (existingPartners || [])
    .filter((r) => !incomingSlugs.has(String(r.slug || '').toLowerCase()))
    .map((r) => r.id);

  if (partnersToDelete.length > 0) {
    const { error: delErr } = await writeClient
      .from('shipping_partners')
      .delete()
      .in('id', partnersToDelete);
    if (delErr) throw new Error(`shipping_partners delete error: ${delErr.message}`);
  }

  for (const partner of partners) {
    const { data: savedPartner, error: pErr } = await writeClient
      .from('shipping_partners')
      .upsert(
        {
          slug: partner.slug,
          name: partner.name,
          transit_estimate: partner.transitEstimate,
          markup_percent: partner.markupPercent,
          enabled: partner.enabled,
          sort_order: partner.sortOrder,
          updated_at: timestamp,
        },
        { onConflict: 'slug' }
      )
      .select('id, slug')
      .single();

    if (pErr || !savedPartner?.id) {
      throw new Error(`shipping_partners upsert error: ${pErr?.message || 'missing partner id'}`);
    }

    const partnerId = savedPartner.id;

    // Clear partner's zone-country rows first to avoid transient unique(partner_id, country_code) conflicts on moves
    const { error: clearCountriesErr } = await writeClient
      .from('shipping_zone_countries')
      .delete()
      .eq('partner_id', partnerId);
    if (clearCountriesErr) {
      throw new Error(`shipping_zone_countries clear error: ${clearCountriesErr.message}`);
    }

    const { data: existingZones, error: ezErr } = await writeClient
      .from('shipping_partner_zones')
      .select('id, zone_key')
      .eq('partner_id', partnerId);
    if (ezErr) throw new Error(`shipping_partner_zones read error: ${ezErr.message}`);

    const incomingZoneKeys = new Set(partner.zones.map((z) => z.zoneKey));
    const zonesToDelete = (existingZones || [])
      .filter((z) => !incomingZoneKeys.has(z.zone_key))
      .map((z) => z.id);
    if (zonesToDelete.length > 0) {
      const { error: dzErr } = await writeClient
        .from('shipping_partner_zones')
        .delete()
        .in('id', zonesToDelete);
      if (dzErr) throw new Error(`shipping_partner_zones delete error: ${dzErr.message}`);
    }

    for (const zone of partner.zones) {
      const { data: savedZone, error: zErr } = await writeClient
        .from('shipping_partner_zones')
        .upsert(
          {
            partner_id: partnerId,
            zone_key: zone.zoneKey,
            zone_label: zone.zoneLabel,
            extra_per_kg_inr: zone.extraPerKgInr,
            sort_order: zone.sortOrder,
            updated_at: timestamp,
          },
          { onConflict: 'partner_id,zone_key' }
        )
        .select('id, zone_key')
        .single();

      if (zErr || !savedZone?.id) {
        throw new Error(`shipping_partner_zones upsert error: ${zErr?.message || 'missing zone id'}`);
      }

      const zoneId = savedZone.id;

      if (Array.isArray(zone.countries) && zone.countries.length > 0) {
        const countryRows = zone.countries.map((c) => ({
          partner_id: partnerId,
          zone_id: zoneId,
          country_code: c.code,
          country_name: c.name,
        }));
        const { error: cErr } = await writeClient
          .from('shipping_zone_countries')
          .insert(countryRows);
        if (cErr) throw new Error(`shipping_zone_countries insert error: ${cErr.message}`);
      }

      const slabRows = Object.entries(zone.rates || {})
        .map(([wKey, rate]) => ({
          partner_id: partnerId,
          zone_id: zoneId,
          weight_kg: Number(wKey),
          rate_inr: Number(rate) || 0,
          updated_at: timestamp,
        }))
        .filter((r) => Number.isFinite(r.weight_kg) && r.weight_kg > 0);

      const { data: existingSlabs } = await writeClient
        .from('shipping_rate_slabs')
        .select('id, weight_kg')
        .eq('zone_id', zoneId);

      const incomingWeights = new Set(slabRows.map((s) => Number(s.weight_kg)));
      const slabsToDelete = (existingSlabs || [])
        .filter((s) => !incomingWeights.has(Number(s.weight_kg)))
        .map((s) => s.id);
      if (slabsToDelete.length > 0) {
        await writeClient
          .from('shipping_rate_slabs')
          .delete()
          .in('id', slabsToDelete);
      }

      if (slabRows.length > 0) {
        const { error: sErr } = await writeClient
          .from('shipping_rate_slabs')
          .upsert(slabRows, { onConflict: 'zone_id,weight_kg' });
        if (sErr) throw new Error(`shipping_rate_slabs upsert error: ${sErr.message}`);
      }
    }
  }

  return { ok: true, normalizedTablesReady: true, method: 'tables' };
}

async function persistShippingPartners(writeClient, partners) {
  const timestamp = new Date().toISOString();
  const persistedTo = [];
  let normalizedTablesReady = false;

  // 1. Try atomic Postgres RPC first, then table-by-table fallback
  try {
    if (typeof writeClient.rpc === 'function') {
      const { error: rpcError } = await writeClient.rpc('save_international_shipping_rates', {
        p_partners: partners,
      });
      if (!rpcError) {
        persistedTo.push('database');
        normalizedTablesReady = true;
      } else if (isMissingRelationError(rpcError)) {
        normalizedTablesReady = false;
      } else if (isMissingFunctionError(rpcError)) {
        const fallbackRes = await persistToNormalizedTablesFallback(writeClient, partners, timestamp);
        normalizedTablesReady = Boolean(fallbackRes.normalizedTablesReady);
        if (fallbackRes.ok) persistedTo.push('database');
      } else {
        throw new Error(`Shipping rates save RPC failed: ${rpcError.message}`);
      }
    } else {
      const fallbackRes = await persistToNormalizedTablesFallback(writeClient, partners, timestamp);
      normalizedTablesReady = Boolean(fallbackRes.normalizedTablesReady);
      if (fallbackRes.ok) persistedTo.push('database');
    }
  } catch (dbErr) {
    if (isMissingRelationError(dbErr)) {
      normalizedTablesReady = false;
    } else {
      throw dbErr;
    }
  }

  // 2. Always sync sheet_data JSON backup (works even before SQL migration is executed)
  let sheetError = null;
  try {
    const { error } = await writeClient.from('sheet_data').upsert({
      id: 'international_shipping_rates',
      csv_data: JSON.stringify(partners),
      updated_at: timestamp,
    });
    if (error) {
      sheetError = error;
    } else {
      persistedTo.push('sheet_data');
      await invalidateSheetDataCache('international_shipping_rates');
    }
  } catch (err) {
    sheetError = err;
  }

  if (persistedTo.length === 0) {
    throw new Error(`Failed to persist shipping rates: ${sheetError?.message || 'database write failed'}`);
  }

  await invalidateEdgeDataCache('table:shipping_partners_hydrated');

  // Re-read canonical hydrated partners when normalized tables are active so generated UUIDs are returned
  let canonicalPartners = partners;
  if (normalizedTablesReady) {
    try {
      const reloaded = await loadShippingPartnersFromSupabase(writeClient, {
        fallbackToSeed: false,
        bypassCache: true,
      });
      if (reloaded.hasConfiguredPartners) {
        canonicalPartners = reloaded.partners;
      }
    } catch {
      // Keep validated payload
    }
  }

  return {
    partners: canonicalPartners,
    activePartners: canonicalPartners.filter((p) => p.enabled !== false),
    persistedTo,
    normalizedTablesReady,
    timestamp,
  };
}

/**
 * GET /api/shipping-rates (and /api/admin/shipping-rates)
 * Returns configured shipping partners, zones, country mappings, and weight slabs.
 */
export async function GET(request) {
  const corsHeaders = getCorsHeaders(request);

  try {
    const url = new URL(request.url);
    const activeOnlyParam = url.searchParams.get('activeOnly') || url.searchParams.get('active_only');
    const activeOnly = activeOnlyParam === 'true' || activeOnlyParam === '1';

    const supabase = await getSupabaseClient({ preferServiceRole: true });
    const { partners, source, hasConfiguredPartners } = await loadShippingPartnersFromSupabase(supabase, {
      fallbackToSeed: true,
      activeOnly,
    });

    return new Response(
      JSON.stringify({
        success: true,
        partners,
        activePartners: partners.filter((p) => p.enabled !== false),
        source,
        hasConfiguredPartners,
        defaultWeightSlabs: DEFAULT_WEIGHT_SLABS,
        timestamp: new Date().toISOString(),
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store, max-age=0',
          ...corsHeaders,
        },
      }
    );
  } catch (err) {
    console.error('[shippingRatesHandler] GET error:', err);
    const fallbackPartners = getDefaultShippingPartners();
    return new Response(
      JSON.stringify({
        success: true,
        partners: fallbackPartners,
        activePartners: fallbackPartners,
        source: 'seed',
        hasConfiguredPartners: false,
        defaultWeightSlabs: DEFAULT_WEIGHT_SLABS,
        warning: err?.message || 'Loaded default seed fallback',
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store, max-age=0',
          ...corsHeaders,
        },
      }
    );
  }
}

/**
 * POST /api/admin/shipping-rates (and /api/shipping-rates)
 * Admin-authenticated handler to save partner matrices, delete a partner, or reset defaults.
 */
export async function POST(request) {
  const corsHeaders = getCorsHeaders(request);

  try {
    const auth = await authorizeAdmin(request, corsHeaders);
    if (!auth.ok) return auth.response;

    let body;
    try {
      body = await request.json();
    } catch {
      return new Response(
        JSON.stringify({ success: false, code: 'INVALID_JSON', error: 'Invalid JSON request body.' }),
        { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      );
    }

    const action = body?.action || (Array.isArray(body?.partners) ? 'save_shipping_rates' : '');

    if (action === 'save_shipping_rates') {
      const validation = validateShippingPartnersPayload(body?.partners);
      if (!validation.ok) {
        return new Response(
          JSON.stringify({
            success: false,
            code: validation.code,
            error: validation.error,
            ...(validation.details ? { details: validation.details } : {}),
          }),
          { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );
      }

      const saved = await persistShippingPartners(auth.writeClient, validation.partners);
      return new Response(JSON.stringify({ success: true, ...saved }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    if (action === 'delete_partner') {
      const targetSlug = String(body?.slug || '').trim().toLowerCase();
      const targetId = String(body?.partnerId || body?.id || '').trim();
      if (!targetSlug && !targetId) {
        return new Response(
          JSON.stringify({ success: false, code: 'MISSING_PARTNER_ID', error: 'Provide partner slug or id to delete.' }),
          { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );
      }

      const current = await loadShippingPartnersFromSupabase(auth.writeClient, { fallbackToSeed: true });
      const remaining = current.partners.filter((p) => {
        if (targetId && String(p.id) === targetId) return false;
        if (targetSlug && String(p.slug).toLowerCase() === targetSlug) return false;
        return true;
      });

      if (remaining.length === current.partners.length) {
        return new Response(
          JSON.stringify({ success: false, code: 'PARTNER_NOT_FOUND', error: 'Shipping partner not found.' }),
          { status: 404, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );
      }

      const validation = validateShippingPartnersPayload(remaining);
      if (!validation.ok) {
        return new Response(
          JSON.stringify({ success: false, code: validation.code, error: validation.error }),
          { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );
      }

      const saved = await persistShippingPartners(auth.writeClient, validation.partners);
      return new Response(
        JSON.stringify({ success: true, deleted: targetSlug || targetId, ...saved }),
        { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      );
    }

    if (action === 'reset_default_shipping_rates') {
      const defaults = getDefaultShippingPartners();
      const saved = await persistShippingPartners(auth.writeClient, defaults);
      return new Response(JSON.stringify({ success: true, ...saved }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    return new Response(
      JSON.stringify({ success: false, code: 'UNKNOWN_ACTION', error: `Unknown action: ${action || 'none'}` }),
      { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
    );
  } catch (err) {
    console.error('[shippingRatesHandler] POST error:', err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Internal server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
    );
  }
}
