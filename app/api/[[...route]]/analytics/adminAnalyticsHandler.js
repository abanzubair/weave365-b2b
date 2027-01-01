/**
 * @file adminAnalyticsHandler.js
 * @description Authenticated admin analytics endpoint combining GA4 Data API v1beta
 * and Cloudflare GraphQL Web Analytics RUM / Zone HTTP metrics.
 * Edge runtime compatible (`fetch` + `crypto.subtle` only).
 */

import {
  ANALYTICS_CACHE_KEYS,
  ANALYTICS_CACHE_TTLS,
  getCachedJson,
  getEdgeEnvVar,
  setCachedJson,
} from './analyticsCache.js';
import { fetchGa4Realtime, fetchGa4Report } from './ga4Provider.js';
import { fetchCloudflareAnalytics } from './cloudflareProvider.js';

const ALLOWED_ADMIN_ORIGINS = [
  'https://www.weave365.com',
  'https://weave365.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const ALLOWED_RANGES = new Set(['7d', '30d', '90d']);

function getCorsHeaders(request) {
  const origin = request?.headers?.get('origin');
  const isAllowed = origin && (ALLOWED_ADMIN_ORIGINS.includes(origin) || origin.endsWith('.weave365.com'));

  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : 'https://www.weave365.com',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

function jsonResponse(payload, status, corsHeaders) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'private, no-store',
      ...corsHeaders,
    },
  });
}

function normalizeGa4Settled(settled) {
  if (settled?.status === 'fulfilled' && settled.value) {
    return settled.value;
  }
  return {
    status: 'error',
    data: null,
    error: settled?.reason?.message || 'GA4 provider failed unexpectedly.',
  };
}

function normalizeCloudflareSettled(settled) {
  if (settled?.status === 'fulfilled' && settled.value) {
    return settled.value;
  }
  return {
    status: 'error',
    data: null,
    meta: null,
    error: settled?.reason?.message || 'Cloudflare provider failed unexpectedly.',
  };
}

async function authorizeAdmin(request) {
  const supabaseUrl = getEdgeEnvVar('NEXT_PUBLIC_SUPABASE_URL');
  const supabaseKey = getEdgeEnvVar('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseKey) {
    return {
      ok: false,
      status: 500,
      error: 'Supabase server configuration is missing.',
    };
  }

  const authHeader = request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';

  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Missing authentication token.',
    };
  }

  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(supabaseUrl, supabaseKey);

  const {
    data: { user: authUser },
    error: userError,
  } = await supabase.auth.getUser(token);

  if (userError || !authUser?.email) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or expired session token.',
    };
  }

  const adminEmailsList = String(getEdgeEnvVar('NEXT_PUBLIC_ADMIN_EMAILS') || '')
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
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: Admin privileges required.',
    };
  }

  return { ok: true, user: authUser };
}

async function resolveAggregate(range, refresh) {
  const cacheKey = ANALYTICS_CACHE_KEYS.aggregate(range);

  if (!refresh) {
    const cachedEnvelope = await getCachedJson(cacheKey);
    if (cachedEnvelope && cachedEnvelope.providers) {
      return {
        generatedAt: cachedEnvelope.generatedAt,
        cached: true,
        ga4: cachedEnvelope.providers.ga4,
        cloudflare: cachedEnvelope.providers.cloudflare,
      };
    }
  }

  const [ga4Settled, cfSettled] = await Promise.allSettled([
    fetchGa4Report(range),
    fetchCloudflareAnalytics(range),
  ]);

  const ga4 = normalizeGa4Settled(ga4Settled);
  const cloudflare = normalizeCloudflareSettled(cfSettled);
  const generatedAt = new Date().toISOString();

  const hasOk = ga4.status === 'ok' || cloudflare.status === 'ok';
  const hasError = ga4.status === 'error' || cloudflare.status === 'error';
  const cfHeavilySampled = Boolean(cloudflare.meta?.isHeavilySampled);

  // Never poison the 10-minute cache when Cloudflare spikes to extreme adaptive sampling (>=100x)
  let ttlSeconds = 0;
  if (hasOk && !cfHeavilySampled) {
    ttlSeconds = ANALYTICS_CACHE_TTLS.aggregateOk;
  } else if (hasError || cfHeavilySampled) {
    ttlSeconds = ANALYTICS_CACHE_TTLS.aggregateError;
  }

  if (ttlSeconds > 0) {
    await setCachedJson(
      cacheKey,
      {
        generatedAt,
        providers: { ga4, cloudflare },
      },
      ttlSeconds
    );
  }

  return {
    generatedAt,
    cached: false,
    ga4,
    cloudflare,
  };
}

async function resolveRealtime(refresh) {
  const cacheKey = ANALYTICS_CACHE_KEYS.realtime;

  if (!refresh) {
    const cachedRealtime = await getCachedJson(cacheKey);
    if (cachedRealtime && typeof cachedRealtime === 'object') {
      return cachedRealtime;
    }
  }

  const realtimeResult = await fetchGa4Realtime();
  if (realtimeResult.status === 'ok') {
    await setCachedJson(cacheKey, realtimeResult, ANALYTICS_CACHE_TTLS.realtimeOk);
  } else if (realtimeResult.status === 'error') {
    await setCachedJson(cacheKey, realtimeResult, ANALYTICS_CACHE_TTLS.realtimeError);
  }

  return realtimeResult;
}

export async function GET(request) {
  const corsHeaders = getCorsHeaders(request);

  try {
    const auth = await authorizeAdmin(request);
    if (!auth.ok) {
      return jsonResponse({ error: auth.error }, auth.status, corsHeaders);
    }

    const { searchParams } = new URL(request.url);
    const rawRange = searchParams.get('range');
    const range = rawRange === null ? '30d' : rawRange.trim();

    if (!ALLOWED_RANGES.has(range)) {
      return jsonResponse(
        { error: "Invalid 'range' parameter. Allowed values are '7d', '30d', or '90d'." },
        400,
        corsHeaders
      );
    }

    const refresh = searchParams.get('refresh') === '1';
    const includeRealtime = searchParams.get('realtime') === '1';

    // Run aggregate before realtime so cold requests reuse the cached OAuth token
    // and avoid bursting GA4 with simultaneous calls.
    const aggregate = await resolveAggregate(range, refresh);
    const realtime = includeRealtime
      ? await resolveRealtime(refresh)
      : { status: 'skipped', data: null, error: null };

    return jsonResponse(
      {
        range,
        generatedAt: aggregate.generatedAt,
        cached: aggregate.cached,
        providers: {
          ga4: aggregate.ga4,
          realtime,
          cloudflare: aggregate.cloudflare,
        },
      },
      200,
      corsHeaders
    );
  } catch (err) {
    console.error('[adminAnalyticsHandler GET] Error:', err);
    return jsonResponse(
      { error: err?.message || 'Internal server error.' },
      500,
      corsHeaders
    );
  }
}
