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
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0, requestPath_notlike: "/admin%" }
        limit: 60
        orderBy: [date_ASC]
      ) {
        count
        sum { visits }
        avg { sampleInterval }
        dimensions { date }
      }
      referrers: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0, requestPath_notlike: "/admin%" }
        limit: 20
        orderBy: [sum_visits_DESC]
      ) {
        count
        sum { visits }
        avg { sampleInterval }
        dimensions { refererHost }
      }
      paths: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0, requestPath_notlike: "/admin%" }
        limit: 20
        orderBy: [sum_visits_DESC]
      ) {
        count
        sum { visits }
        avg { sampleInterval }
        dimensions { requestPath }
      }
      countries: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0, requestPath_notlike: "/admin%" }
        limit: 20
        orderBy: [sum_visits_DESC]
      ) {
        count
        sum { visits }
        avg { sampleInterval }
        dimensions { countryName }
      }
      devices: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0, requestPath_notlike: "/admin%" }
        limit: 10
        orderBy: [count_DESC]
      ) {
        count
        sum { visits }
        avg { sampleInterval }
        dimensions { deviceType }
      }
      browsers: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0, requestPath_notlike: "/admin%" }
        limit: 10
        orderBy: [count_DESC]
      ) {
        count
        sum { visits }
        avg { sampleInterval }
        dimensions { userAgentBrowser }
      }
      os: rumPageloadEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0, requestPath_notlike: "/admin%" }
        limit: 10
        orderBy: [count_DESC]
      ) {
        count
        sum { visits }
        avg { sampleInterval }
        dimensions { userAgentOs }
      }
      vitals: rumWebVitalsEventsAdaptiveGroups(
        filter: { siteTag: $siteTag, datetime_geq: $start, datetime_leq: $end, bot: 0, requestPath_notlike: "/admin%" }
        limit: 5
      ) {
        count
        quantiles {
          largestContentfulPaintP75
          firstContentfulPaintP75
          cumulativeLayoutShiftP75
          interactionToNextPaintP75
          timeToFirstByteP75
        }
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
          cachedBytes
          encryptedRequests
          threats
          pageViews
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

function parseMicrosToMs(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n / 1000);
}

function parseCls(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return Number(n.toFixed(3));
}

function parseRumResult(data) {
  const account = data?.viewer?.accounts?.[0] || {};
  const dailyRows = Array.isArray(account.daily) ? account.daily : [];
  const refRows = Array.isArray(account.referrers) ? account.referrers : [];
  const pathRows = Array.isArray(account.paths) ? account.paths : [];
  const countryRows = Array.isArray(account.countries) ? account.countries : [];
  const deviceRows = Array.isArray(account.devices) ? account.devices : [];
  const browserRows = Array.isArray(account.browsers) ? account.browsers : [];
  const osRows = Array.isArray(account.os) ? account.os : [];
  const vitalsRow = Array.isArray(account.vitals) ? account.vitals[0] : null;

  let maxSampleInterval = 1;
  let totalVisits = 0;
  let totalPageLoads = 0;

  const trackSample = (rows) => {
    for (const row of rows) {
      const si = Math.max(1, toNum(row?.avg?.sampleInterval || 1));
      if (si > maxSampleInterval) maxSampleInterval = si;
    }
  };
  trackSample(refRows);
  trackSample(pathRows);
  trackSample(countryRows);
  trackSample(deviceRows);
  trackSample(browserRows);
  trackSample(osRows);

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

  const browsers = browserRows.map((row) => ({
    browser: normalizeLabel(row?.dimensions?.userAgentBrowser, 'Unknown'),
    visits: toNum(row?.sum?.visits),
    pageLoads: toNum(row?.count),
  }));

  const operatingSystems = osRows.map((row) => ({
    os: normalizeLabel(row?.dimensions?.userAgentOs, 'Unknown'),
    visits: toNum(row?.sum?.visits),
    pageLoads: toNum(row?.count),
  }));

  const q = vitalsRow?.quantiles || null;
  const webVitals = q
    ? {
        samples: toNum(vitalsRow?.count),
        lcpMs: parseMicrosToMs(q.largestContentfulPaintP75),
        fcpMs: parseMicrosToMs(q.firstContentfulPaintP75),
        inpMs: parseMicrosToMs(q.interactionToNextPaintP75),
        ttfbMs: parseMicrosToMs(q.timeToFirstByteP75),
        cls: parseCls(q.cumulativeLayoutShiftP75),
      }
    : null;

  const roundedMaxSample = Math.round(maxSampleInterval * 10) / 10;

  return {
    rum: {
      totalVisits,
      totalPageLoads,
      daily,
      referrers,
      paths,
      countries,
      devices,
      browsers,
      operatingSystems,
      webVitals,
    },
    maxSampleInterval: roundedMaxSample,
    isSampled: roundedMaxSample > 1,
    isHeavilySampled: roundedMaxSample >= 100,
  };
}

function parseZoneResult(data, effectiveDays) {
  const groups = data?.viewer?.zones?.[0]?.httpRequests1dGroups;
  const rows = Array.isArray(groups) ? groups : [];

  let requests = 0;
  let cachedRequests = 0;
  let bytes = 0;
  let cachedBytes = 0;
  let encryptedRequests = 0;
  let threats = 0;
  let pageViews = 0;
  let status4xx = 0;
  let status5xx = 0;
  const statusMapAgg = new Map();
  const daily = [];

  for (const row of rows) {
    const sum = row?.sum || {};
    const dayReq = toNum(sum.requests);
    const dayCached = toNum(sum.cachedRequests);
    const dayBytes = toNum(sum.bytes);
    const dayThreats = toNum(sum.threats);
    let day4xx = 0;
    let day5xx = 0;

    requests += dayReq;
    cachedRequests += dayCached;
    bytes += dayBytes;
    cachedBytes += toNum(sum.cachedBytes);
    encryptedRequests += toNum(sum.encryptedRequests);
    threats += dayThreats;
    pageViews += toNum(sum.pageViews);

    const statusMap = Array.isArray(sum.responseStatusMap) ? sum.responseStatusMap : [];
    for (const entry of statusMap) {
      const code = toNum(entry?.edgeResponseStatus);
      const count = toNum(entry?.requests);
      if (code > 0) {
        statusMapAgg.set(code, (statusMapAgg.get(code) || 0) + count);
      }
      if (code >= 400 && code < 500) {
        status4xx += count;
        day4xx += count;
      } else if (code >= 500 && code < 600) {
        status5xx += count;
        day5xx += count;
      }
    }

    daily.push({
      date: String(row?.dimensions?.date || ''),
      requests: dayReq,
      cachedRequests: dayCached,
      cacheHitRatio: dayReq > 0 ? dayCached / dayReq : 0,
      bytes: dayBytes,
      status4xx: day4xx,
      status5xx: day5xx,
      threats: dayThreats,
    });
  }

  const statusCodes = Array.from(statusMapAgg.entries())
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return {
    requests,
    cachedRequests,
    cacheHitRatio: requests > 0 ? cachedRequests / requests : 0,
    bytes,
    cachedBytes,
    encryptedRequests,
    httpsRatio: requests > 0 ? encryptedRequests / requests : 0,
    threats,
    pageViews,
    status4xx,
    status5xx,
    statusCodes,
    daily,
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
  const token = (
    getEdgeEnvVar('CF_ANALYTICS_API_TOKEN', env) ||
    getEdgeEnvVar('CLOUDFLARE_API_TOKEN', env)
  )?.trim();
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
        isHeavilySampled: false,
        maxSampleInterval: 1,
      },
      error: rumSettled.reason?.message || 'Cloudflare RUM GraphQL query failed.',
    };
  }

  const { rum, maxSampleInterval, isSampled, isHeavilySampled } = parseRumResult(rumSettled.value);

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
      isHeavilySampled,
      maxSampleInterval,
    },
    error: null,
  };
}
