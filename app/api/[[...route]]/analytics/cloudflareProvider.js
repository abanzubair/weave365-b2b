/**
 * @file cloudflareProvider.js
 * @description Edge-compatible Cloudflare GraphQL Analytics provider.
 * Queries Web Analytics RUM (`rumPageloadEventsAdaptiveGroups`) and optional
 * Zone HTTP analytics (`httpRequests1dGroups`) using raw `fetch()` only.
 */

import { getEdgeEnvVar } from './analyticsCache.js';

const CF_GRAPHQL_ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';
const FETCH_TIMEOUT_MS = 8000;
const CF_RUM_MAX_DAYS = 30;

function toNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function normalizeLabel(val, fallback = 'Direct / None') {
  const s = String(val || '').trim();
  return s || fallback;
}

function rangeToWindow(range) {
  const requestedDays = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  const effectiveDays = Math.min(requestedDays, CF_RUM_MAX_DAYS);
  const clampedToDays = requestedDays > CF_RUM_MAX_DAYS ? CF_RUM_MAX_DAYS : null;

  const end = new Date();
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - (effectiveDays - 1));

  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);

  return {
    requestedDays,
    effectiveDays,
    clampedToDays,
    startIso: `${startDate}T00:00:00Z`,
    endIso: end.toISOString(),
    startDate,
    endDate,
  };
}

async function queryCloudflareGraphql(token, query, variables) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(CF_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const apiErr = Array.isArray(json?.errors) && json.errors.length > 0
        ? json.errors.map((e) => e?.message || 'GraphQL error').join('; ')
        : `Cloudflare GraphQL HTTP ${res.status}`;
      throw new Error(apiErr);
    }

    if (Array.isArray(json?.errors) && json.errors.length > 0) {
      throw new Error(json.errors.map((e) => e?.message || 'GraphQL error').join('; '));
    }

    return json?.data || null;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error(`Cloudflare GraphQL request timed out after ${FETCH_TIMEOUT_MS}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const RUM_QUERY = `
query RumAnalytics($accountTag: string!, $siteTag: string!, $start: Time!, $end: Time!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      daily: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0 }
        limit: 60
        orderBy: [date_ASC]
      ) {
        count
        sum { visits }
        avg { sampleInterval }
        dimensions { date }
      }
      referrers: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0 }
        limit: 20
        orderBy: [sum_visits_DESC]
      ) {
        count
        sum { visits }
        dimensions { refererHost }
      }
      paths: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0 }
        limit: 20
        orderBy: [sum_visits_DESC]
      ) {
        count
        sum { visits }
        dimensions { requestPath }
      }
      countries: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0 }
        limit: 20
        orderBy: [sum_visits_DESC]
      ) {
        count
        sum { visits }
        dimensions { countryName }
      }
      devices: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0 }
        limit: 10
        orderBy: [sum_visits_DESC]
      ) {
        count
        sum { visits }
        dimensions { deviceType }
      }
    }
  }
}
`;

const ZONE_HTTP_QUERY = `
query ZoneHttpAnalytics($zoneTag: string!, $startDate: Date!, $endDate: Date!) {
  viewer {
    zones(filter: { zoneTag: $zoneTag }) {
      httpRequests1dGroups(
        filter: { date_geq: $startDate, date_leq: $endDate }
        limit: 60
        orderBy: [date_ASC]
      ) {
        dimensions { date }
        sum {
          requests
          cachedRequests
          bytes
          responseStatusMap {
            edgeResponseStatus
            requests
          }
        }
      }
    }
  }
}
`;

function parseRumResult(data) {
  const account = data?.viewer?.accounts?.[0] || {};
  const dailyRows = Array.isArray(account.daily) ? account.daily : [];
  const refRows = Array.isArray(account.referrers) ? account.referrers : [];
  const pathRows = Array.isArray(account.paths) ? account.paths : [];
  const countryRows = Array.isArray(account.countries) ? account.countries : [];
  const deviceRows = Array.isArray(account.devices) ? account.devices : [];

  let maxSampleInterval = 1;
  let totalVisits = 0;
  let totalPageLoads = 0;

  const daily = dailyRows.map((row) => {
    const visits = toNum(row?.sum?.visits);
    const pageLoads = toNum(row?.count);
    const sampleInterval = Math.max(1, toNum(row?.avg?.sampleInterval || 1));
    if (sampleInterval > maxSampleInterval) {
      maxSampleInterval = sampleInterval;
    }
    totalVisits += visits;
    totalPageLoads += pageLoads;

    return {
      date: String(row?.dimensions?.date || ''),
      visits,
      pageLoads,
      sampleInterval,
    };
  });

  const referrers = refRows.map((row) => ({
    host: normalizeLabel(row?.dimensions?.refererHost, 'Direct / None'),
    visits: toNum(row?.sum?.visits),
    pageLoads: toNum(row?.count),
  }));

  const paths = pathRows.map((row) => ({
    path: normalizeLabel(row?.dimensions?.requestPath, '/'),
    visits: toNum(row?.sum?.visits),
    pageLoads: toNum(row?.count),
  }));

  const countries = countryRows.map((row) => ({
    country: normalizeLabel(row?.dimensions?.countryName, 'Unknown'),
    visits: toNum(row?.sum?.visits),
    pageLoads: toNum(row?.count),
  }));

  const devices = deviceRows.map((row) => ({
    device: normalizeLabel(row?.dimensions?.deviceType, 'Unknown'),
    visits: toNum(row?.sum?.visits),
    pageLoads: toNum(row?.count),
  }));

  return {
    rum: {
      totalVisits,
      totalPageLoads,
      daily,
      referrers,
      paths,
      countries,
      devices,
    },
    maxSampleInterval,
    isSampled: maxSampleInterval > 1,
  };
}

function parseZoneResult(data, effectiveDays) {
  const groups = data?.viewer?.zones?.[0]?.httpRequests1dGroups;
  const rows = Array.isArray(groups) ? groups : [];

  let requests = 0;
  let cachedRequests = 0;
  let bytes = 0;
  let status4xx = 0;
  let status5xx = 0;

  for (const row of rows) {
    const sum = row?.sum || {};
    requests += toNum(sum.requests);
    cachedRequests += toNum(sum.cachedRequests);
    bytes += toNum(sum.bytes);

    const statusMap = Array.isArray(sum.responseStatusMap) ? sum.responseStatusMap : [];
    for (const entry of statusMap) {
      const code = toNum(entry?.edgeResponseStatus);
      const count = toNum(entry?.requests);
      if (code >= 400 && code < 500) {
        status4xx += count;
      } else if (code >= 500 && code < 600) {
        status5xx += count;
      }
    }
  }

  return {
    requests,
    cachedRequests,
    cacheHitRatio: requests > 0 ? cachedRequests / requests : 0,
    bytes,
    status4xx,
    status5xx,
    windowDays: effectiveDays,
  };
}

/**
 * Fetches Cloudflare Web Analytics RUM and optional Zone HTTP analytics.
 *
 * @param {'7d'|'30d'|'90d'} range
 * @param {Record<string, any>} [env]
 * @returns {Promise<{ status: 'ok'|'unconfigured'|'error', data: any|null, meta: any|null, error: string|null }>}
 */
export async function fetchCloudflareAnalytics(range = '30d', env = null) {
  const token = getEdgeEnvVar('CLOUDFLARE_API_TOKEN', env)?.trim();
  const accountId = getEdgeEnvVar('CLOUDFLARE_ACCOUNT_ID', env)?.trim();
  const siteTag = getEdgeEnvVar('CLOUDFLARE_RUM_SITE_TAG', env)?.trim();
  const zoneId = getEdgeEnvVar('CLOUDFLARE_ZONE_ID', env)?.trim();

  const missing = [];
  if (!token) missing.push('CLOUDFLARE_API_TOKEN');
  if (!accountId) missing.push('CLOUDFLARE_ACCOUNT_ID');
  if (!siteTag) missing.push('CLOUDFLARE_RUM_SITE_TAG');

  if (missing.length > 0) {
    return {
      status: 'unconfigured',
      data: null,
      meta: null,
      error: `Missing ${missing.join(', ')}`,
    };
  }

  const windowInfo = rangeToWindow(range);

  const tasks = [
    queryCloudflareGraphql(token, RUM_QUERY, {
      accountTag: accountId,
      siteTag,
      start: windowInfo.startIso,
      end: windowInfo.endIso,
    }),
  ];

  if (zoneId) {
    tasks.push(
      queryCloudflareGraphql(token, ZONE_HTTP_QUERY, {
        zoneTag: zoneId,
        startDate: windowInfo.startDate,
        endDate: windowInfo.endDate,
      })
    );
  }

  const [rumSettled, zoneSettled] = await Promise.allSettled(tasks);

  if (rumSettled.status !== 'fulfilled') {
    return {
      status: 'error',
      data: null,
      meta: {
        clampedToDays: windowInfo.clampedToDays,
        requestedDays: windowInfo.requestedDays,
        effectiveDays: windowInfo.effectiveDays,
        isSampled: false,
        maxSampleInterval: 1,
      },
      error: rumSettled.reason?.message || 'Cloudflare RUM GraphQL query failed.',
    };
  }

  const { rum, maxSampleInterval, isSampled } = parseRumResult(rumSettled.value);

  let zone = null;
  let zoneError = null;
  if (zoneId && zoneSettled) {
    if (zoneSettled.status === 'fulfilled') {
      zone = parseZoneResult(zoneSettled.value, windowInfo.effectiveDays);
    } else {
      zoneError = zoneSettled.reason?.message || 'Cloudflare Zone HTTP query failed.';
    }
  }

  return {
    status: 'ok',
    data: {
      ...rum,
      zone,
      zoneError,
    },
    meta: {
      clampedToDays: windowInfo.clampedToDays,
      requestedDays: windowInfo.requestedDays,
      effectiveDays: windowInfo.effectiveDays,
      isSampled,
      maxSampleInterval,
    },
    error: null,
  };
}
