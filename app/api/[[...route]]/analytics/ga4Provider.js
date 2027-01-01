/**
 * @file ga4Provider.js
 * @description Edge-compatible Google Analytics 4 Data API v1beta provider.
 * Uses raw `fetch()` and Web Crypto (`crypto.subtle`) RS256 JWT service account auth.
 * Zero Node-only dependencies.
 */

import {
  ANALYTICS_CACHE_KEYS,
  ANALYTICS_CACHE_TTLS,
  getCachedJson,
  getEdgeEnvVar,
  setCachedJson,
} from './analyticsCache.js';

const GA4_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GA4_API_BASE = 'https://analyticsdata.googleapis.com/v1beta/properties';
const FETCH_TIMEOUT_MS = 8000;
const GA4_429_MAX_RETRIES = 2;

// Production-only filter: keeps 100% of real customer traffic on www.weave365.com / weave365.com
// while excluding historical /admin pageviews, preview deploys (*.pages.dev), and tunnels.
const PROD_DIMENSION_FILTER = {
  andGroup: {
    expressions: [
      {
        filter: {
          fieldName: 'hostName',
          inListFilter: {
            values: ['www.weave365.com', 'weave365.com'],
          },
        },
      },
      {
        notExpression: {
          filter: {
            fieldName: 'pagePath',
            stringFilter: {
              matchType: 'BEGINS_WITH',
              value: '/admin',
            },
          },
        },
      },
    ],
  },
};

let inFlightTokenPromise = null;

const CONVERSION_EVENTS = [
  'whatsapp_click',
  'generate_lead',
  'sign_up',
  'view_item',
  'add_to_cart',
  'begin_checkout',
  'add_shipping_info',
  'add_payment_info',
  'purchase',
];

const AI_DOMAINS = [
  'chatgpt.com',
  'chat.openai.com',
  'openai.com',
  'perplexity.ai',
  'claude.ai',
  'anthropic.com',
  'gemini.google.com',
  'copilot.microsoft.com',
  'deepseek.com',
  'grok.com',
  'x.ai',
  'meta.ai',
];

function rangeToDays(range) {
  if (range === '7d') return 7;
  if (range === '90d') return 90;
  return 30;
}

function normalizeLabel(value) {
  const str = String(value || '').trim();
  if (!str || str.toLowerCase() === '(not set)' || str.toLowerCase() === '(none)') {
    return 'Unknown';
  }
  return str;
}

function formatGa4Date(yyyymmdd) {
  const s = String(yyyymmdd || '').trim();
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return s;
}

function toNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function matchAiDomain(source) {
  const cleaned = String(source || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/^www\./, '')
    .replace(/\.$/, '');

  if (!cleaned) return null;

  for (const domain of AI_DOMAINS) {
    if (cleaned === domain || cleaned.endsWith(`.${domain}`)) {
      return domain;
    }
  }
  return null;
}

function resolveGa4Config(env = null) {
  const propertyId = getEdgeEnvVar('GA4_PROPERTY_ID', env)?.trim();
  const clientEmail = getEdgeEnvVar('GA_CLIENT_EMAIL', env)?.trim();
  const privateKey = getEdgeEnvVar('GA_PRIVATE_KEY', env);

  const missing = [];
  if (!propertyId) missing.push('GA4_PROPERTY_ID');
  if (!clientEmail) missing.push('GA_CLIENT_EMAIL');
  if (!privateKey) missing.push('GA_PRIVATE_KEY');

  if (missing.length > 0) {
    return {
      ok: false,
      status: 'unconfigured',
      error: `Missing ${missing.join(', ')}`,
    };
  }

  if (!/^\d+$/.test(propertyId)) {
    return {
      ok: false,
      status: 'error',
      error: 'GA4_PROPERTY_ID must be the numeric Property ID (not a G-... Measurement ID).',
    };
  }

  return {
    ok: true,
    propertyId,
    clientEmail,
    privateKey,
  };
}

function base64UrlEncodeBytes(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlEncodeJson(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  return base64UrlEncodeBytes(bytes);
}

function parsePkcs8PemToBytes(rawPem) {
  let pem = String(rawPem || '').trim();

  // Strip surrounding single or double quotes if present
  while (
    (pem.startsWith('"') && pem.endsWith('"')) ||
    (pem.startsWith("'") && pem.endsWith("'"))
  ) {
    pem = pem.slice(1, -1).trim();
  }

  // Normalize escaped newlines from env storage
  pem = pem.replace(/\\n/g, '\n').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  if (/BEGIN RSA PRIVATE KEY/i.test(pem)) {
    throw new Error('GA_PRIVATE_KEY must be in PKCS#8 format (-----BEGIN PRIVATE KEY-----).');
  }

  const base64Body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');

  if (!base64Body) {
    throw new Error('GA_PRIVATE_KEY is empty or invalid PEM.');
  }

  const binary = atob(base64Body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error(`Request timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function formatGa4Error(label, res, json, rawText) {
  const parts = [];
  const status = res?.status;
  if (json?.error?.status) parts.push(String(json.error.status));
  if (json?.error?.message) {
    parts.push(String(json.error.message));
  } else if (rawText) {
    const clean = String(rawText)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    if (clean) parts.push(clean);
  }
  const retryAfter = res?.headers?.get?.('retry-after');
  const retryNote = retryAfter ? ` [retry-after: ${retryAfter}]` : '';
  const detail = parts.length > 0 ? `: ${parts.join(' - ')}` : '';
  return `GA4 ${label} HTTP ${status}${retryNote}${detail}`;
}

async function fetchGa4JsonWith429Retry(label, url, options = {}) {
  let attempt = 0;
  while (true) {
    const res = await fetchWithTimeout(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Weave365-Admin-Analytics/1.0',
        ...(options.headers || {}),
      },
    });

    const rawText = await res.text().catch(() => '');
    let json = null;
    if (rawText) {
      try {
        json = JSON.parse(rawText);
      } catch {
        json = null;
      }
    }

    if (res.ok) {
      return json;
    }

    // Retry ONLY HTTP 429 (never 500/503/504, to avoid GA4's 10 server-errors/hour lockout)
    if (res.status === 429 && attempt < GA4_429_MAX_RETRIES) {
      const retryAfterSec = Number(res.headers.get('retry-after'));
      const baseMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? Math.min(retryAfterSec * 1000, 3000)
        : 450 * Math.pow(2, attempt);
      const jitterMs = Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, baseMs + jitterMs));
      attempt += 1;
      continue;
    }

    throw new Error(formatGa4Error(label, res, json, rawText));
  }
}

async function getGa4AccessToken(clientEmail, privateKeyPem, env = null) {
  const cached = await getCachedJson(ANALYTICS_CACHE_KEYS.ga4Token, { env });
  if (cached && typeof cached.accessToken === 'string' && cached.accessToken.length > 0) {
    return cached.accessToken;
  }

  if (inFlightTokenPromise) {
    return inFlightTokenPromise;
  }

  inFlightTokenPromise = (async () => {
    const keyBytes = parsePkcs8PemToBytes(privateKeyPem);
    const cryptoKey = await crypto.subtle.importKey(
      'pkcs8',
      keyBytes.buffer,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const iat = Math.floor(Date.now() / 1000);
    const headerSegment = base64UrlEncodeJson({ alg: 'RS256', typ: 'JWT' });
    const claimSegment = base64UrlEncodeJson({
      iss: clientEmail,
      scope: GA4_SCOPE,
      aud: OAUTH_TOKEN_URL,
      iat,
      exp: iat + 3600,
    });

    const signingInput = `${headerSegment}.${claimSegment}`;
    const signatureBuffer = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      new TextEncoder().encode(signingInput)
    );
    const jwt = `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(signatureBuffer))}`;

    const body = `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(jwt)}`;
    const res = await fetchWithTimeout(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': 'Weave365-Admin-Analytics/1.0',
      },
      body,
    });

    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.access_token) {
      const errDetail = json?.error_description || json?.error || `HTTP ${res.status}`;
      throw new Error(`GA4 OAuth token exchange failed: ${errDetail}`);
    }

    const ttlSeconds = Math.min(
      ANALYTICS_CACHE_TTLS.ga4Token,
      Math.max(60, toNum(json.expires_in || 3600) - 600)
    );
    await setCachedJson(
      ANALYTICS_CACHE_KEYS.ga4Token,
      { accessToken: json.access_token },
      ttlSeconds,
      { env }
    );

    return json.access_token;
  })();

  try {
    return await inFlightTokenPromise;
  } finally {
    inFlightTokenPromise = null;
  }
}

/**
 * Executes a single GA4 `:batchRunReports` request.
 * Retries HTTP 429 only; never retries 500/503/504 to avoid GA4's hourly server-error lockout.
 */
async function runGa4Batch(propertyId, accessToken, requests) {
  const url = `${GA4_API_BASE}/${propertyId}:batchRunReports`;
  const json = await fetchGa4JsonWith429Retry('batchRunReports', url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ requests }),
  });

  return Array.isArray(json?.reports) ? json.reports : [];
}

function emptyOverviewMetrics() {
  return {
    activeUsers: 0,
    sessions: 0,
    engagedSessions: 0,
    engagementRate: 0,
    screenPageViews: 0,
    averageSessionDuration: 0,
    newUsers: 0,
    bounceRate: 0,
    sessionsPerUser: 0,
    screenPageViewsPerSession: 0,
  };
}

function parseOverviewRow(row) {
  const values = row?.metricValues || [];
  return {
    activeUsers: toNum(values[0]?.value),
    sessions: toNum(values[1]?.value),
    engagedSessions: toNum(values[2]?.value),
    engagementRate: toNum(values[3]?.value),
    screenPageViews: toNum(values[4]?.value),
    averageSessionDuration: toNum(values[5]?.value),
    newUsers: toNum(values[6]?.value),
    bounceRate: toNum(values[7]?.value),
    sessionsPerUser: toNum(values[8]?.value),
    screenPageViewsPerSession: toNum(values[9]?.value),
  };
}

function parseOverviewReport(report) {
  const current = emptyOverviewMetrics();
  const previous = emptyOverviewMetrics();
  const rows = Array.isArray(report?.rows) ? report.rows : [];

  if (rows.length === 1 && !rows[0]?.dimensionValues?.length) {
    return { ...parseOverviewRow(rows[0]), previous };
  }

  for (const row of rows) {
    const rangeLabel = String(row?.dimensionValues?.[0]?.value || '').trim();
    const parsed = parseOverviewRow(row);
    if (rangeLabel === 'date_range_1') {
      Object.assign(previous, parsed);
    } else {
      Object.assign(current, parsed);
    }
  }

  return { ...current, previous };
}

function parseDailyReport(report) {
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  return rows
    .map((row) => ({
      date: formatGa4Date(row?.dimensionValues?.[0]?.value),
      activeUsers: toNum(row?.metricValues?.[0]?.value),
      sessions: toNum(row?.metricValues?.[1]?.value),
      pageViews: toNum(row?.metricValues?.[2]?.value),
      engagedSessions: toNum(row?.metricValues?.[3]?.value),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function parseTrafficSourcesReport(report) {
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  const channelMap = new Map();
  const aiMap = new Map();
  const topSources = [];

  for (const row of rows) {
    const rawSource = String(row?.dimensionValues?.[0]?.value || '').trim();
    const source = normalizeLabel(rawSource);
    const medium = normalizeLabel(row?.dimensionValues?.[1]?.value);
    const rawChannel = normalizeLabel(row?.dimensionValues?.[2]?.value);
    const sessions = toNum(row?.metricValues?.[0]?.value);
    const users = toNum(row?.metricValues?.[1]?.value);

    const matchedAi = matchAiDomain(rawSource);
    const channel = matchedAi ? 'AI Assistants' : rawChannel;

    // Isolate AI referrers into AI Assistants without double-counting into original channel
    const chEntry = channelMap.get(channel) || { name: channel, sessions: 0, users: 0 };
    chEntry.sessions += sessions;
    chEntry.users += users;
    channelMap.set(channel, chEntry);

    if (matchedAi) {
      const aiEntry = aiMap.get(matchedAi) || { source: matchedAi, sessions: 0, users: 0 };
      aiEntry.sessions += sessions;
      aiEntry.users += users;
      aiMap.set(matchedAi, aiEntry);
    }

    topSources.push({
      source,
      medium,
      channel,
      sessions,
      users,
    });
  }

  const channels = Array.from(channelMap.values()).sort((a, b) => b.sessions - a.sessions);
  const aiReferrals = Array.from(aiMap.values()).sort((a, b) => b.sessions - a.sessions);
  topSources.sort((a, b) => b.sessions - a.sessions);

  return { channels, aiReferrals, topSources };
}

function parseTopPagesReport(report) {
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  return rows
    .map((row) => ({
      path: normalizeLabel(row?.dimensionValues?.[0]?.value),
      pageViews: toNum(row?.metricValues?.[0]?.value),
      users: toNum(row?.metricValues?.[1]?.value),
      avgDuration: toNum(row?.metricValues?.[2]?.value),
      engagementRate: toNum(row?.metricValues?.[3]?.value),
    }))
    .sort((a, b) => b.pageViews - a.pageViews);
}

function parseGeographyReport(report) {
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  const countryMap = new Map();
  const cities = [];

  for (const row of rows) {
    const country = normalizeLabel(row?.dimensionValues?.[0]?.value);
    const city = normalizeLabel(row?.dimensionValues?.[1]?.value);
    const users = toNum(row?.metricValues?.[0]?.value);
    const sessions = toNum(row?.metricValues?.[1]?.value);

    const countryEntry = countryMap.get(country) || { country, sessions: 0, users: 0 };
    countryEntry.sessions += sessions;
    countryEntry.users += users;
    countryMap.set(country, countryEntry);

    cities.push({ city, country, sessions, users });
  }

  const countries = Array.from(countryMap.values()).sort((a, b) => b.sessions - a.sessions);
  cities.sort((a, b) => b.sessions - a.sessions);

  return { countries, cities };
}

function parseEventsReport(report) {
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  return rows
    .map((row) => ({
      name: normalizeLabel(row?.dimensionValues?.[0]?.value),
      count: toNum(row?.metricValues?.[0]?.value),
      users: toNum(row?.metricValues?.[1]?.value),
    }))
    .sort((a, b) => b.count - a.count);
}

function parseTechReport(report) {
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  const deviceMap = new Map();
  const browserMap = new Map();
  const osMap = new Map();

  for (const row of rows) {
    const device = normalizeLabel(row?.dimensionValues?.[0]?.value);
    const browser = normalizeLabel(row?.dimensionValues?.[1]?.value);
    const os = normalizeLabel(row?.dimensionValues?.[2]?.value);
    const sessions = toNum(row?.metricValues?.[0]?.value);
    const users = toNum(row?.metricValues?.[1]?.value);
    const engRate = toNum(row?.metricValues?.[2]?.value);

    const addEntry = (map, key, labelField) => {
      const entry = map.get(key) || { [labelField]: key, sessions: 0, users: 0, weightedEng: 0 };
      entry.sessions += sessions;
      entry.users += users;
      entry.weightedEng += engRate * sessions;
      map.set(key, entry);
    };

    addEntry(deviceMap, device, 'device');
    addEntry(browserMap, browser, 'browser');
    addEntry(osMap, os, 'os');
  }

  const finalize = (map) =>
    Array.from(map.values())
      .map(({ weightedEng, ...rest }) => ({
        ...rest,
        engagementRate: rest.sessions > 0 ? weightedEng / rest.sessions : 0,
      }))
      .sort((a, b) => b.sessions - a.sessions);

  return {
    devices: finalize(deviceMap),
    browsers: finalize(browserMap),
    operatingSystems: finalize(osMap),
  };
}

function parseLandingPagesReport(report) {
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  return rows
    .map((row) => ({
      path: normalizeLabel(row?.dimensionValues?.[0]?.value, '/'),
      sessions: toNum(row?.metricValues?.[0]?.value),
      users: toNum(row?.metricValues?.[1]?.value),
      engagementRate: toNum(row?.metricValues?.[2]?.value),
      avgDuration: toNum(row?.metricValues?.[3]?.value),
      bounceRate: toNum(row?.metricValues?.[4]?.value),
    }))
    .sort((a, b) => b.sessions - a.sessions);
}

function parseNewVsReturningReport(report) {
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  return rows
    .map((row) => ({
      segment: normalizeLabel(row?.dimensionValues?.[0]?.value),
      users: toNum(row?.metricValues?.[0]?.value),
      sessions: toNum(row?.metricValues?.[1]?.value),
      engagementRate: toNum(row?.metricValues?.[2]?.value),
      pageViews: toNum(row?.metricValues?.[3]?.value),
      avgDuration: toNum(row?.metricValues?.[4]?.value),
    }))
    .sort((a, b) => b.sessions - a.sessions);
}

function parseCampaignsReport(report) {
  const rows = Array.isArray(report?.rows) ? report.rows : [];
  return rows
    .map((row) => ({
      campaign: normalizeLabel(row?.dimensionValues?.[0]?.value),
      sourceMedium: normalizeLabel(row?.dimensionValues?.[1]?.value),
      sessions: toNum(row?.metricValues?.[0]?.value),
      users: toNum(row?.metricValues?.[1]?.value),
      engagedSessions: toNum(row?.metricValues?.[2]?.value),
    }))
    .filter((c) => c.campaign !== 'Unknown' && c.campaign !== '(direct)' && c.campaign !== '(organic)' && c.campaign !== '(referral)')
    .sort((a, b) => b.sessions - a.sessions);
}

/**
 * Fetches aggregate GA4 Data API analytics for `7d`, `30d`, or `90d`.
 *
 * @param {'7d'|'30d'|'90d'} range
 * @param {Record<string, any>} [env]
 * @returns {Promise<{ status: 'ok'|'unconfigured'|'error', data: any|null, error: string|null }>}
 */
export async function fetchGa4Report(range = '30d', env = null) {
  const config = resolveGa4Config(env);
  if (!config.ok) {
    return { status: config.status, data: null, error: config.error };
  }

  try {
    const days = rangeToDays(range);
    const currentRange = { startDate: `${days - 1}daysAgo`, endDate: 'today' };
    const previousRange = { startDate: `${days * 2 - 1}daysAgo`, endDate: `${days}daysAgo` };

    const accessToken = await getGa4AccessToken(config.clientEmail, config.privateKey, env);

    const batch1Requests = [
      {
        dateRanges: [currentRange, previousRange],
        dimensionFilter: PROD_DIMENSION_FILTER,
        metrics: [
          { name: 'activeUsers' },
          { name: 'sessions' },
          { name: 'engagedSessions' },
          { name: 'engagementRate' },
          { name: 'screenPageViews' },
          { name: 'averageSessionDuration' },
          { name: 'newUsers' },
          { name: 'bounceRate' },
          { name: 'sessionsPerUser' },
          { name: 'screenPageViewsPerSession' },
        ],
      },
      {
        dateRanges: [currentRange],
        dimensionFilter: PROD_DIMENSION_FILTER,
        dimensions: [{ name: 'date' }],
        metrics: [
          { name: 'activeUsers' },
          { name: 'sessions' },
          { name: 'screenPageViews' },
          { name: 'engagedSessions' },
        ],
        orderBys: [{ dimension: { dimensionName: 'date' } }],
        limit: 100,
      },
      {
        dateRanges: [currentRange],
        dimensionFilter: PROD_DIMENSION_FILTER,
        dimensions: [
          { name: 'sessionSource' },
          { name: 'sessionMedium' },
          { name: 'sessionDefaultChannelGroup' },
        ],
        metrics: [
          { name: 'sessions' },
          { name: 'activeUsers' },
          { name: 'engagedSessions' },
        ],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 100,
      },
      {
        dateRanges: [currentRange],
        dimensionFilter: PROD_DIMENSION_FILTER,
        dimensions: [{ name: 'pagePath' }],
        metrics: [
          { name: 'screenPageViews' },
          { name: 'activeUsers' },
          { name: 'averageSessionDuration' },
          { name: 'engagementRate' },
        ],
        orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
        limit: 25,
      },
      {
        dateRanges: [currentRange],
        dimensionFilter: PROD_DIMENSION_FILTER,
        dimensions: [{ name: 'country' }, { name: 'city' }],
        metrics: [
          { name: 'activeUsers' },
          { name: 'sessions' },
        ],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 50,
      },
    ];

    const batch2Requests = [
      {
        dateRanges: [currentRange],
        dimensions: [{ name: 'eventName' }],
        metrics: [
          { name: 'eventCount' },
          { name: 'activeUsers' },
        ],
        dimensionFilter: {
          andGroup: {
            expressions: [
              PROD_DIMENSION_FILTER,
              {
                filter: {
                  fieldName: 'eventName',
                  inListFilter: {
                    values: CONVERSION_EVENTS,
                  },
                },
              },
            ],
          },
        },
        orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
        limit: 20,
      },
      {
        dateRanges: [currentRange],
        dimensionFilter: PROD_DIMENSION_FILTER,
        dimensions: [
          { name: 'deviceCategory' },
          { name: 'browser' },
          { name: 'operatingSystem' },
        ],
        metrics: [
          { name: 'sessions' },
          { name: 'activeUsers' },
          { name: 'engagementRate' },
        ],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 100,
      },
      {
        dateRanges: [currentRange],
        dimensionFilter: {
          andGroup: {
            expressions: [
              PROD_DIMENSION_FILTER,
              {
                notExpression: {
                  filter: {
                    fieldName: 'landingPage',
                    stringFilter: {
                      matchType: 'BEGINS_WITH',
                      value: '/admin',
                    },
                  },
                },
              },
            ],
          },
        },
        dimensions: [{ name: 'landingPage' }],
        metrics: [
          { name: 'sessions' },
          { name: 'activeUsers' },
          { name: 'engagementRate' },
          { name: 'averageSessionDuration' },
          { name: 'bounceRate' },
        ],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 25,
      },
      {
        dateRanges: [currentRange],
        dimensionFilter: PROD_DIMENSION_FILTER,
        dimensions: [{ name: 'newVsReturning' }],
        metrics: [
          { name: 'activeUsers' },
          { name: 'sessions' },
          { name: 'engagementRate' },
          { name: 'screenPageViews' },
          { name: 'averageSessionDuration' },
        ],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 10,
      },
      {
        dateRanges: [currentRange],
        dimensionFilter: PROD_DIMENSION_FILTER,
        dimensions: [{ name: 'sessionCampaignName' }, { name: 'sessionSourceMedium' }],
        metrics: [
          { name: 'sessions' },
          { name: 'activeUsers' },
          { name: 'engagedSessions' },
        ],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 25,
      },
    ];

    // Run batches sequentially so a 500/503/504 on batch 1 aborts before firing batch 2
    const batch1Reports = await runGa4Batch(config.propertyId, accessToken, batch1Requests);
    const batch2Reports = await runGa4Batch(config.propertyId, accessToken, batch2Requests);

    const overview = parseOverviewReport(batch1Reports[0]);
    const daily = parseDailyReport(batch1Reports[1]);
    const { channels, aiReferrals, topSources } = parseTrafficSourcesReport(batch1Reports[2]);
    const topPages = parseTopPagesReport(batch1Reports[3]);
    const { countries, cities } = parseGeographyReport(batch1Reports[4]);
    const events = parseEventsReport(batch2Reports[0]);
    const { devices, browsers, operatingSystems } = parseTechReport(batch2Reports[1]);
    const landingPages = parseLandingPagesReport(batch2Reports[2]);
    const newVsReturning = parseNewVsReturningReport(batch2Reports[3]);
    const campaigns = parseCampaignsReport(batch2Reports[4]);

    return {
      status: 'ok',
      data: {
        overview,
        daily,
        channels,
        aiReferrals,
        topSources,
        topPages,
        landingPages,
        newVsReturning,
        campaigns,
        countries,
        cities,
        devices,
        browsers,
        operatingSystems,
        events,
      },
      error: null,
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      error: err?.message || 'GA4 Data API request failed.',
    };
  }
}

async function runGa4RealtimeQuery(propertyId, accessToken, payload) {
  const url = `${GA4_API_BASE}/${propertyId}:runRealtimeReport`;
  return fetchGa4JsonWith429Retry('runRealtimeReport', url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

/**
 * Fetches GA4 realtime active users by country and unified screen name.
 * Retries HTTP 429 only; never retries 500/503/504 responses.
 *
 * @param {Record<string, any>} [env]
 * @returns {Promise<{ status: 'ok'|'unconfigured'|'error', data: any|null, error: string|null }>}
 */
export async function fetchGa4Realtime(env = null) {
  const config = resolveGa4Config(env);
  if (!config.ok) {
    return { status: config.status, data: null, error: config.error };
  }

  try {
    const accessToken = await getGa4AccessToken(config.clientEmail, config.privateKey, env);

    const countryReport = await runGa4RealtimeQuery(config.propertyId, accessToken, {
      dimensions: [{ name: 'country' }],
      metrics: [{ name: 'activeUsers' }],
      metricAggregations: ['TOTAL'],
      orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }],
      limit: 20,
    });
    const screenReport = await runGa4RealtimeQuery(config.propertyId, accessToken, {
      dimensions: [{ name: 'unifiedScreenName' }],
      metrics: [{ name: 'activeUsers' }],
      orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }],
      limit: 15,
    });

    const countries = (Array.isArray(countryReport?.rows) ? countryReport.rows : []).map((row) => ({
      country: normalizeLabel(row?.dimensionValues?.[0]?.value),
      activeUsers: toNum(row?.metricValues?.[0]?.value),
    }));

    const screens = (Array.isArray(screenReport?.rows) ? screenReport.rows : []).map((row) => ({
      screen: normalizeLabel(row?.dimensionValues?.[0]?.value),
      activeUsers: toNum(row?.metricValues?.[0]?.value),
    }));

    const totalFromAgg = countryReport?.totals?.[0]?.metricValues?.[0]?.value;
    const activeUsers =
      totalFromAgg !== undefined && totalFromAgg !== null
        ? toNum(totalFromAgg)
        : countries.reduce((sum, item) => sum + item.activeUsers, 0);

    return {
      status: 'ok',
      data: {
        activeUsers,
        countries,
        screens,
      },
      error: null,
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      error: err?.message || 'GA4 realtime request failed.',
    };
  }
}
