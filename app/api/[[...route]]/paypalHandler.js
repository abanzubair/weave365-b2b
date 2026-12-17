/**
 * @file app/api/[[...route]]/paypalHandler.js
 * @description Hardened PayPal Payment Gateway (Orders v2 + JS SDK v6 Client Tokens + Verified Webhooks)
 *
 * Scope & Architectural Guarantees:
 * - International non-Indian orders ONLY (India / INR / Indian dropshippers are rejected 400).
 * - Server-authoritative cart, catalog, coupon, FX, and weight/expedited shipping verification
 *   via `orderPricingVerifier.js` (never trusts client totals, prices, discounts, or user_id).
 * - Dual settlement currency support: PayPal-supported local currencies OR USD fallback / opt-in.
 * - Strictly requires `SUPABASE_SERVICE_ROLE_KEY` (no anon key fallback).
 * - Single-flight OAuth 2.0 token caching with 401 eviction + bounded 5xx retry under `PayPal-Request-Id`.
 * - Fail-closed webhook verification using raw unparsed body + environment-matched PayPal cert URL + event ID dedupe.
 * - Atomic `confirm_paypal_order_payment` RPC confirmation + passive refund/reversal/dispute sync (no outbound refunds).
 */

import { createClient } from '@supabase/supabase-js';
import { sendBuyerOrderConfirmationEmail } from './buyerEmailService.js';
import { recordCouponUsage } from './couponsHandler.js';
import { DEFAULT_BASELINE_RATES, getExchangeRates } from '../../../src/services/exchangeRateService.js';
import { roundCurrency } from '../../../src/services/pricingService.js';
import { adjustOrderVariantStock } from '../../../src/services/catalogRepository.js';
import {
  PAYPAL_SUPPORTED_CURRENCIES,
  PAYPAL_ZERO_DECIMAL_CURRENCIES,
  formatPayPalAmount,
  isPayPalCurrencySupported,
  isPayPalZeroDecimalCurrency,
  normalizePayPalCurrency,
  toPayPalMinorUnits,
} from '../../../src/constants/paypal.js';
import {
  buildPayPalBreakdownAndItems,
  insertOrderWithSchemaFallback,
  verifyOrderPricing,
  verifyRequestUser,
} from '../../../src/services/orderPricingVerifier.js';

export const runtime = 'edge';

export { PAYPAL_SUPPORTED_CURRENCIES, PAYPAL_ZERO_DECIMAL_CURRENCIES, formatPayPalAmount };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAYPAL_ID_REGEX = /^[A-Za-z0-9_-]{6,64}$/;
const PAYPAL_HTTP_TIMEOUT_MS = 10000;
const STALE_DRAFT_MAX_AGE_MS = 4 * 60 * 60 * 1000; // 4 hours (same-gateway expiry only)

const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.weave365.com',
  'https://weave365.com',
];

// Isolate-level OAuth token & webhook dedupe state (cleared in tests via _clearPayPalCachesForTesting)
const tokenCache = new Map();
const inFlightTokens = new Map();
const clientTokenCache = new Map();
const inFlightClientTokens = new Map();
const recentWebhookEventIds = new Set();

let _mockSupabaseAdmin = null;
let _mockCatalogOverride = null;
let _mockExchangeRatesOverride = null;

export function _setSupabaseAdminForTesting(mockClient) {
  _mockSupabaseAdmin = mockClient || null;
}

export function _setCatalogForTesting(catalog) {
  _mockCatalogOverride = Array.isArray(catalog) ? catalog : null;
}

export function _setExchangeRatesForTesting(rates) {
  _mockExchangeRatesOverride = rates || null;
}

export function _clearPayPalCachesForTesting() {
  tokenCache.clear();
  inFlightTokens.clear();
  clientTokenCache.clear();
  inFlightClientTokens.clear();
  recentWebhookEventIds.clear();
  _mockSupabaseAdmin = null;
  _mockCatalogOverride = null;
  _mockExchangeRatesOverride = null;
}

function isValidUuid(val) {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

function isValidPayPalId(val) {
  return typeof val === 'string' && PAYPAL_ID_REGEX.test(val.trim());
}

function toBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function getAllowedOriginsList() {
  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || '').trim().replace(/\/$/, '');
  const list = [...DEFAULT_ALLOWED_ORIGINS, ...configured];
  if (siteUrl) list.push(siteUrl);
  return Array.from(new Set(list));
}

function getCorsHeaders(request) {
  const origin = (request?.headers?.get('origin') || '').trim().replace(/\/$/, '');
  const allowedOrigins = getAllowedOriginsList();
  const isLocal = process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  const allowedOrigin = (origin && (allowedOrigins.includes(origin) || isLocal))
    ? origin
    : (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_ALLOWED_ORIGINS[0]).replace(/\/$/, '');

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
  };
}

function resolveSiteUrl(request) {
  const envSite = (process.env.NEXT_PUBLIC_SITE_URL || '').trim().replace(/\/$/, '');
  if (envSite) return envSite;
  const origin = (request?.headers?.get('origin') || '').trim().replace(/\/$/, '');
  if (origin && getAllowedOriginsList().includes(origin)) return origin;
  return DEFAULT_ALLOWED_ORIGINS[0];
}

function isBindablePublicDomain(host) {
  const clean = String(host || '').trim().toLowerCase();
  if (!clean || clean === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(clean) || clean.includes(':')) {
    return false;
  }
  return clean.includes('.');
}

function resolveAllowedSdkDomain(request, requestedDomain = '') {
  const allowedHosts = new Set(
    getAllowedOriginsList()
      .map((u) => {
        try {
          return new URL(u).hostname.toLowerCase();
        } catch {
          return null;
        }
      })
      .filter(Boolean)
  );
  if (process.env.NODE_ENV !== 'production') {
    allowedHosts.add('localhost');
    allowedHosts.add('127.0.0.1');
  }

  const candidate = String(requestedDomain || '').trim().toLowerCase();
  if (candidate && allowedHosts.has(candidate)) {
    return isBindablePublicDomain(candidate) ? candidate : '';
  }

  const origin = request?.headers?.get('origin') || request?.headers?.get('referer') || '';
  if (origin) {
    try {
      const host = new URL(origin).hostname.toLowerCase();
      if (allowedHosts.has(host)) {
        return isBindablePublicDomain(host) ? host : '';
      }
    } catch {
      // Ignore invalid origin URL
    }
  }

  try {
    const defaultHost = new URL(DEFAULT_ALLOWED_ORIGINS[0]).hostname.toLowerCase();
    return isBindablePublicDomain(defaultHost) ? defaultHost : '';
  } catch {
    return 'www.weave365.com';
  }
}

export function getPayPalConfig() {
  const rawEnv = (process.env.PAYPAL_ENVIRONMENT || 'SANDBOX').trim().toUpperCase();
  const isProd = rawEnv === 'PRODUCTION' || rawEnv === 'LIVE';
  return {
    isProd,
    env: isProd ? 'PRODUCTION' : 'SANDBOX',
    baseUrl: isProd ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com',
    clientId: (process.env.PAYPAL_CLIENT_ID || '').trim(),
    clientSecret: (process.env.PAYPAL_CLIENT_SECRET || '').trim(),
    webhookId: (process.env.PAYPAL_WEBHOOK_ID || '').trim(),
    bnCode: (process.env.PAYPAL_BN_CODE || '').trim(),
  };
}

function getSupabaseAdmin() {
  if (_mockSupabaseAdmin) return _mockSupabaseAdmin;
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !supabaseServiceKey) return null;
  return createClient(supabaseUrl, supabaseServiceKey);
}

function withTimeoutSignal(ms = PAYPAL_HTTP_TIMEOUT_MS) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  if (typeof timer?.unref === 'function') timer.unref();
  return controller.signal;
}

/**
 * Resolve PayPal charge amount & currency from display currency or USD fallback/override.
 * Backwards-compatible helper preserved for unit checks & pricing consumers.
 */
export function resolvePayPalSettlement({
  displayCurrency = 'USD',
  displayTotal = 0,
  baseInrTotal = 0,
  exchangeRates = null,
  usdRateOverride = null,
  preferredCurrency = '',
}) {
  const curr = normalizePayPalCurrency(displayCurrency || 'USD');
  const rates = exchangeRates || DEFAULT_BASELINE_RATES;
  const localSupported = isPayPalCurrencySupported(curr);
  const pref = String(preferredCurrency || '').trim().toUpperCase();
  const forceUsd = !localSupported || curr === 'USD' || pref === 'USD';

  if (!forceUsd) {
    const settledAmount = isPayPalZeroDecimalCurrency(curr)
      ? Math.round(Number(displayTotal) || 0)
      : roundCurrency(Number(displayTotal) || 0, curr);
    return {
      settlementCurrency: curr,
      settlementAmount: settledAmount,
      formattedValue: formatPayPalAmount(settledAmount, curr),
      convertedToUsd: false,
      displayCurrency: curr,
      displayAmount: Number(displayTotal) || 0,
    };
  }

  let usdRate = Number(usdRateOverride || rates?.USD || DEFAULT_BASELINE_RATES.USD || 0.0118);
  if (!Number.isFinite(usdRate) || usdRate <= 0) {
    usdRate = DEFAULT_BASELINE_RATES.USD;
  }

  let inrValue = Number(baseInrTotal) || 0;
  if (inrValue <= 0 && curr !== 'USD') {
    const displayRateFromInr = Number(rates?.[curr] || DEFAULT_BASELINE_RATES[curr] || 0);
    if (displayRateFromInr > 0) {
      inrValue = (Number(displayTotal) || 0) / displayRateFromInr;
    }
  }

  const usdAmount = curr === 'USD'
    ? roundCurrency(Number(displayTotal) || 0, 'USD')
    : roundCurrency(inrValue * usdRate, 'USD');

  return {
    settlementCurrency: 'USD',
    settlementAmount: usdAmount,
    formattedValue: formatPayPalAmount(usdAmount, 'USD'),
    convertedToUsd: curr !== 'USD',
    displayCurrency: curr,
    displayAmount: Number(displayTotal) || 0,
  };
}

function getTokenCacheKey(pp) {
  return `${pp.env}:${pp.clientId}`;
}

async function fetchOAuthToken(pp, extraParams = {}) {
  if (!pp.clientId || !pp.clientSecret) {
    throw new Error('PayPal credentials (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET) are not configured on the server.');
  }

  const params = new URLSearchParams({ grant_type: 'client_credentials', ...extraParams });
  const authHeader = `Basic ${toBase64Utf8(`${pp.clientId}:${pp.clientSecret}`)}`;

  const res = await fetch(`${pp.baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
      'Accept-Language': 'en_US',
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(pp.bnCode ? { 'PayPal-Partner-Attribution-Id': pp.bnCode } : {}),
    },
    body: params.toString(),
    signal: withTimeoutSignal(PAYPAL_HTTP_TIMEOUT_MS),
  });

  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }

  if (!res.ok || !data?.access_token) {
    const errMsg = data?.error_description || data?.message || `PayPal OAuth failed (${res.status}).`;
    const err = new Error(errMsg);
    err.status = res.status;
    throw err;
  }

  return data;
}

export async function getPayPalAccessToken(pp, { forceRefresh = false } = {}) {
  const key = getTokenCacheKey(pp);
  const now = Date.now();
  const cached = !forceRefresh ? tokenCache.get(key) : null;
  if (cached && cached.expiresAt > now) {
    return cached.token;
  }

  if (!forceRefresh && inFlightTokens.has(key)) {
    return inFlightTokens.get(key);
  }

  const promise = (async () => {
    try {
      const data = await fetchOAuthToken(pp);
      const ttlMs = Math.max(30_000, ((Number(data.expires_in) || 32000) - 60) * 1000);
      tokenCache.set(key, {
        token: data.access_token,
        expiresAt: Date.now() + ttlMs,
      });
      return data.access_token;
    } finally {
      inFlightTokens.delete(key);
    }
  })();

  inFlightTokens.set(key, promise);
  return promise;
}

async function getPayPalBrowserClientToken(pp, domain = '') {
  const cacheKey = `${pp.env}:${pp.clientId}:${domain || 'default'}`;
  const now = Date.now();
  const cached = clientTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return {
      client_token: cached.token,
      expires_in: Math.max(30, Math.floor((cached.expiresAt - now) / 1000)),
    };
  }

  if (inFlightClientTokens.has(cacheKey)) {
    return inFlightClientTokens.get(cacheKey);
  }

  const promise = (async () => {
    try {
      const extra = { response_type: 'client_token' };
      if (domain) {
        extra['domains[]'] = domain;
      }
      const data = await fetchOAuthToken(pp, extra);
      const rawExpires = Number(data.expires_in) || 900;
      const ttlMs = Math.max(30_000, Math.min(rawExpires - 60, 600) * 1000);
      clientTokenCache.set(cacheKey, {
        token: data.access_token,
        expiresAt: Date.now() + ttlMs,
      });
      return {
        client_token: data.access_token,
        expires_in: Math.max(30, rawExpires),
      };
    } finally {
      inFlightClientTokens.delete(cacheKey);
    }
  })();

  inFlightClientTokens.set(cacheKey, promise);
  return promise;
}

/**
 * PayPal REST API wrapper with OAuth caching, 401 refresh, and safe idempotent 5xx retries.
 */
async function paypalFetch(pp, path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const requestId = options.requestId || '';
  const extraHeaders = options.headers || {};
  const canRetry5xx = method === 'GET' || Boolean(requestId);
  const maxAttempts = canRetry5xx ? 3 : 1;

  let refreshedAuth = false;
  let forceTokenRefresh = false;
  let lastError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const token = await getPayPalAccessToken(pp, { forceRefresh: forceTokenRefresh });
    forceTokenRefresh = false;
    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(requestId ? { 'PayPal-Request-Id': requestId } : {}),
      ...(pp.bnCode ? { 'PayPal-Partner-Attribution-Id': pp.bnCode } : {}),
      ...extraHeaders,
    };

    try {
      const res = await fetch(`${pp.baseUrl}${path}`, {
        method,
        headers,
        body: options.body,
        signal: withTimeoutSignal(PAYPAL_HTTP_TIMEOUT_MS),
      });

      if (res.status === 401 && !refreshedAuth) {
        tokenCache.delete(getTokenCacheKey(pp));
        refreshedAuth = true;
        forceTokenRefresh = true;
        attempt -= 1; // Do not consume a 5xx retry slot on OAuth token refresh
        continue;
      }

      if (res.status >= 500 && canRetry5xx && attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
        continue;
      }

      return res;
    } catch (err) {
      lastError = err;
      if (!canRetry5xx || attempt >= maxAttempts - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
    }
  }

  throw lastError || new Error('PayPal request failed.');
}

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function findOrderByPayPalOrderId(supabase, paypalOrderId) {
  if (!paypalOrderId) return null;
  const { data: byCol } = await supabase
    .from('orders')
    .select('*')
    .eq('paypal_order_id', paypalOrderId)
    .maybeSingle();
  if (byCol) return byCol;

  const { data: byLegacy } = await supabase
    .from('orders')
    .select('*')
    .eq('cf_order_id', `PAYPAL_${paypalOrderId}`)
    .maybeSingle();
  return byLegacy || null;
}

async function findOrderByCaptureOrTxId(supabase, captureId) {
  if (!captureId) return null;
  const { data: byCol } = await supabase
    .from('orders')
    .select('*')
    .eq('paypal_capture_id', captureId)
    .maybeSingle();
  if (byCol) return byCol;

  const { data: byLegacy } = await supabase
    .from('orders')
    .select('*')
    .eq('cf_payment_id', captureId)
    .maybeSingle();
  return byLegacy || null;
}

async function safeRecordPaymentTransaction(supabase, row) {
  if (!supabase || !row) return;
  try {
    await supabase.from('payment_transactions').insert({
      created_at: new Date().toISOString(),
      ...row,
    });
  } catch {
    // Non-fatal audit logging if table or constraint already recorded
  }
}

async function expireStalePayPalDrafts(supabase, userId = null) {
  try {
    const cutoffIso = new Date(Date.now() - STALE_DRAFT_MAX_AGE_MS).toISOString();
    let query = supabase
      .from('orders')
      .update({
        status: 'expired',
        payment_status: 'EXPIRED',
        payment_status_reason: 'DRAFT_EXPIRED_4H',
        updated_at: new Date().toISOString(),
      })
      .eq('status', 'pending_payment')
      .eq('payment_method', 'paypal')
      .lt('created_at', cutoffIso);
    if (userId) {
      query = query.eq('user_id', userId);
    }
    await query;
  } catch {
    // Non-fatal draft expiry
  }
}

function mapPayPalApiError(ppResStatus, ppData, fallbackMessage) {
  const details = Array.isArray(ppData?.details) ? ppData.details : [];
  const issue = String(details[0]?.issue || ppData?.name || '').trim().toUpperCase();
  const description = details[0]?.description || ppData?.message || fallbackMessage || 'PayPal request failed.';

  if (issue === 'INSTRUMENT_DECLINED') {
    return {
      httpStatus: 422,
      issue,
      retryable: true,
      error: 'Your card or funding source was declined. Please select another payment method and try again.',
    };
  }
  if (issue === 'PAYER_ACTION_REQUIRED') {
    const payerActionUrl = (ppData?.links || []).find((l) => l.rel === 'payer-action')?.href || null;
    return {
      httpStatus: 422,
      issue,
      retryable: true,
      payer_action_url: payerActionUrl,
      error: 'Additional authentication (3D Secure / bank challenge) is required before capture.',
    };
  }
  if (issue === 'ORDER_NOT_APPROVED') {
    const approveUrl = (ppData?.links || []).find((l) => l.rel === 'approve' || l.rel === 'payer-action')?.href || null;
    return {
      httpStatus: 422,
      issue,
      retryable: true,
      approve_url: approveUrl,
      error: 'PayPal order has not been approved by the payer yet.',
    };
  }
  if (issue === 'MAX_NUMBER_OF_PAYMENT_ATTEMPTS_EXCEEDED') {
    return {
      httpStatus: 422,
      issue,
      retryable: false,
      error: 'Maximum PayPal payment retry attempts exceeded. Please create a new order.',
    };
  }
  if (issue === 'PAYER_CANNOT_PAY' || issue === 'COMPLIANCE_VIOLATION') {
    return {
      httpStatus: 422,
      issue,
      retryable: false,
      error: 'PayPal cannot complete this payment account (note: domestic Indian PayPal accounts cannot pay Indian merchants). Please choose Cashfree, PhonePe, or Bank Transfer.',
    };
  }

  return {
    httpStatus: ppResStatus >= 400 ? ppResStatus : 500,
    issue: issue || 'PAYPAL_API_ERROR',
    retryable: ppResStatus >= 500,
    error: description,
  };
}

function extractCaptureDetails(ppData, fallbackOrderId = '') {
  const orderStatus = String(ppData?.status || '').toUpperCase();
  const capture = ppData?.purchase_units?.[0]?.payments?.captures?.[0] || null;
  const captureStatus = String(capture?.status || '').toUpperCase();
  const captureId = capture?.id || null;
  const capturedCurrency = normalizePayPalCurrency(capture?.amount?.currency_code || '');
  const capturedAmount = capture?.amount?.value != null ? Number(capture.amount.value) : NaN;
  const payerId = ppData?.payer?.payer_id || null;
  const payerEmail = ppData?.payer?.email_address || null;
  const breakdown = capture?.seller_receivable_breakdown || {};
  const feeAmount = breakdown?.paypal_fee?.value != null ? Number(breakdown.paypal_fee.value) : null;
  const netAmount = breakdown?.net_amount?.value != null ? Number(breakdown.net_amount.value) : null;

  return {
    paypalOrderId: ppData?.id || fallbackOrderId,
    orderStatus,
    capture,
    captureStatus,
    captureId,
    capturedCurrency,
    capturedAmount,
    payerId,
    payerEmail,
    feeAmount: Number.isFinite(feeAmount) ? feeAmount : null,
    netAmount: Number.isFinite(netAmount) ? netAmount : null,
  };
}

function isRpcMissingError(rpcErr) {
  if (!rpcErr) return false;
  const code = String(rpcErr.code || '');
  const msg = String(rpcErr.message || '').toLowerCase();
  return code === 'PGRST202' || code === '42883' || msg.includes('could not find the function') || msg.includes('does not exist');
}

async function confirmCapturedOrderFallback({
  supabase,
  pp,
  paypalOrderId,
  details,
  source,
  rawPayload,
}) {
  const order = await findOrderByPayPalOrderId(supabase, paypalOrderId);
  if (!order) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', reason: 'order_not_found', error: 'Order record not found for PayPal order.' };
  }

  if (order.pg_environment && String(order.pg_environment).toUpperCase() !== pp.env) {
    return {
      ok: false,
      status: 409,
      code: 'ENVIRONMENT_MISMATCH',
      reason: 'environment_mismatch',
      error: `Order belongs to ${order.pg_environment} but gateway is ${pp.env}.`,
    };
  }

  const expectedCurrency = normalizePayPalCurrency(order.settlement_currency || order.display_currency || order.currency || '');
  if (expectedCurrency && expectedCurrency !== details.capturedCurrency) {
    return {
      ok: false,
      status: 409,
      code: 'CURRENCY_MISMATCH',
      reason: 'currency_mismatch',
      error: `Captured currency (${details.capturedCurrency}) does not match expected settlement currency (${expectedCurrency}).`,
    };
  }

  const expectedAmount = Number(order.settlement_amount ?? order.display_amount ?? order.total_amount ?? 0);
  if (
    !Number.isFinite(expectedAmount) ||
    expectedAmount <= 0 ||
    toPayPalMinorUnits(details.capturedAmount, details.capturedCurrency) !== toPayPalMinorUnits(expectedAmount, expectedCurrency || details.capturedCurrency)
  ) {
    return {
      ok: false,
      status: 409,
      code: 'AMOUNT_MISMATCH',
      reason: 'amount_mismatch',
      error: `Captured amount (${details.capturedAmount} ${details.capturedCurrency}) does not match expected order total (${expectedAmount} ${expectedCurrency}).`,
    };
  }

  const orderStatusLower = String(order.status || '').toLowerCase();
  if (orderStatusLower === 'paid') {
    await safeRecordPaymentTransaction(supabase, {
      order_id: order.id,
      gateway: 'paypal',
      environment: pp.env,
      transaction_type: 'capture',
      paypal_order_id: paypalOrderId,
      paypal_capture_id: details.captureId,
      amount: details.capturedAmount,
      currency: details.capturedCurrency,
      fee_amount: details.feeAmount,
      net_amount: details.netAmount,
      status: 'COMPLETED',
      raw_payload: rawPayload,
    });
    return {
      ok: true,
      already_paid: true,
      should_send_email: false,
      order_id: order.id,
      order_number: order.order_number,
      status: order.status,
      payment_status: 'COMPLETED',
      paypal_order_id: paypalOrderId,
      paypal_capture_id: details.captureId || order.paypal_capture_id,
      settlement_currency: expectedCurrency || details.capturedCurrency,
      settlement_amount: details.capturedAmount,
      display_currency: order.display_currency || order.currency || expectedCurrency,
      display_amount: Number(order.display_amount ?? order.total_amount ?? details.capturedAmount),
      order,
    };
  }

  if (orderStatusLower !== 'pending_payment' && orderStatusLower !== 'payment_pending') {
    return {
      ok: false,
      status: 409,
      code: 'INVALID_ORDER_STATUS',
      reason: 'invalid_order_status',
      error: `Order cannot transition to paid from status "${order.status}".`,
    };
  }

  const nowIso = new Date().toISOString();
  const auditNote = `\n\n[PayPal ${source} Confirmed] Capture: ${details.captureId || paypalOrderId} (${details.capturedCurrency} ${formatPayPalAmount(details.capturedAmount, details.capturedCurrency)}) at ${nowIso}`;
  const { data: updatedRows, error: updateErr } = await supabase
    .from('orders')
    .update({
      status: 'paid',
      payment_method: 'paypal',
      payment_gateway: 'paypal',
      payment_status: 'COMPLETED',
      payment_status_reason: null,
      paypal_order_id: paypalOrderId,
      paypal_capture_id: details.captureId,
      paypal_payer_id: details.payerId,
      paypal_payer_email: details.payerEmail,
      cf_payment_id: details.captureId || paypalOrderId,
      captured_amount: details.capturedAmount,
      captured_currency: details.capturedCurrency,
      paypal_fee_amount: details.feeAmount,
      paypal_net_amount: details.netAmount,
      paid_at: order.paid_at || nowIso,
      message: `${order.message || ''}${auditNote}`,
      updated_at: nowIso,
    })
    .eq('id', order.id)
    .in('status', ['pending_payment', 'payment_pending'])
    .select('*');

  if (updateErr) {
    return { ok: false, status: 500, code: 'DB_UPDATE_FAILED', error: updateErr.message };
  }

  const claimed = Array.isArray(updatedRows) && updatedRows.length > 0;
  const freshOrder = claimed ? updatedRows[0] : (await findOrderByPayPalOrderId(supabase, paypalOrderId)) || order;

  if (claimed) {
    await adjustOrderVariantStock(supabase, freshOrder.id, 'decrement');
  }

  await safeRecordPaymentTransaction(supabase, {
    order_id: freshOrder.id,
    gateway: 'paypal',
    environment: pp.env,
    transaction_type: 'capture',
    paypal_order_id: paypalOrderId,
    paypal_capture_id: details.captureId,
    amount: details.capturedAmount,
    currency: details.capturedCurrency,
    fee_amount: details.feeAmount,
    net_amount: details.netAmount,
    status: 'COMPLETED',
    raw_payload: rawPayload,
  });

  if (claimed && freshOrder.coupon_code) {
    try {
      await recordCouponUsage(supabase, {
        couponCode: freshOrder.coupon_code,
        orderId: freshOrder.id,
        orderNumber: freshOrder.order_number,
        userId: freshOrder.user_id,
        email: freshOrder.email,
        phone: freshOrder.phone,
        discountAmount: freshOrder.coupon_discount || 0,
        orderTotal: freshOrder.display_amount ?? freshOrder.total_amount ?? 0,
        currency: freshOrder.display_currency || freshOrder.currency || 'INR',
      });
    } catch {
      // Non-fatal coupon record error
    }
  }

  return {
    ok: true,
    already_paid: !claimed,
    should_send_email: claimed && !freshOrder.confirmation_email_sent_at,
    claimed_by_rpc: false,
    order_id: freshOrder.id,
    order_number: freshOrder.order_number,
    status: freshOrder.status,
    payment_status: 'COMPLETED',
    paypal_order_id: paypalOrderId,
    paypal_capture_id: details.captureId,
    settlement_currency: freshOrder.settlement_currency || details.capturedCurrency,
    settlement_amount: Number(freshOrder.settlement_amount ?? details.capturedAmount),
    display_currency: freshOrder.display_currency || freshOrder.currency || details.capturedCurrency,
    display_amount: Number(freshOrder.display_amount ?? freshOrder.total_amount ?? details.capturedAmount),
    order: freshOrder,
  };
}

/**
 * Reconciles a captured or pending PayPal Orders v2 payload with Postgres & sends idempotent confirmation email.
 */
async function finalizeCapturedOrder({ supabase, pp, paypalOrderId, ppData, source, rawPayload = null }) {
  const details = extractCaptureDetails(ppData, paypalOrderId);

  // 1. Handle PENDING captures (e.g., eCheck, payment review) without marking order paid
  if (details.captureStatus === 'PENDING' || (details.orderStatus === 'PENDING' && details.captureStatus !== 'COMPLETED')) {
    const order = await findOrderByPayPalOrderId(supabase, paypalOrderId);
    if (!order) {
      return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Order record not found.' };
    }
    const reason = details.capture?.status_details?.reason || 'PENDING_REVIEW';
    if (String(order.status || '').toLowerCase() === 'pending_payment' || String(order.status || '').toLowerCase() === 'payment_pending') {
      await supabase
        .from('orders')
        .update({
          status: 'payment_pending',
          payment_gateway: 'paypal',
          payment_status: 'PENDING',
          payment_status_reason: reason,
          paypal_order_id: paypalOrderId,
          paypal_capture_id: details.captureId || order.paypal_capture_id,
          cf_payment_id: details.captureId || order.cf_payment_id || paypalOrderId,
          updated_at: new Date().toISOString(),
        })
        .eq('id', order.id)
        .in('status', ['pending_payment', 'payment_pending']);
    }

    await safeRecordPaymentTransaction(supabase, {
      order_id: order.id,
      gateway: 'paypal',
      environment: pp.env,
      transaction_type: 'capture',
      paypal_order_id: paypalOrderId,
      paypal_capture_id: details.captureId,
      amount: Number.isFinite(details.capturedAmount) ? details.capturedAmount : order.settlement_amount,
      currency: details.capturedCurrency || order.settlement_currency,
      status: 'PENDING',
      reason_code: reason,
      raw_payload: rawPayload || ppData,
    });

    return {
      ok: true,
      is_paid: false,
      is_pending: true,
      already_paid: false,
      order_id: order.id,
      order_number: order.order_number,
      paypal_order_id: paypalOrderId,
      paypal_capture_id: details.captureId,
      order_status: details.orderStatus || 'PENDING',
      capture_status: details.captureStatus || 'PENDING',
      reason,
      settlement_currency: order.settlement_currency || details.capturedCurrency,
      settlement_amount: Number(order.settlement_amount ?? details.capturedAmount),
      display_currency: order.display_currency || order.currency,
      display_amount: Number(order.display_amount ?? order.total_amount),
    };
  }

  // 2. Reject non-COMPLETED captures (DECLINED, FAILED, VOIDED, missing amount)
  if (
    details.captureStatus !== 'COMPLETED' ||
    !details.captureId ||
    !details.capturedCurrency ||
    !Number.isFinite(details.capturedAmount) ||
    details.capturedAmount <= 0
  ) {
    const order = await findOrderByPayPalOrderId(supabase, paypalOrderId);
    const reason = details.capture?.status_details?.reason || details.captureStatus || details.orderStatus || 'CAPTURE_NOT_COMPLETED';
    if (order && ['pending_payment', 'payment_pending'].includes(String(order.status || '').toLowerCase())) {
      await supabase
        .from('orders')
        .update({
          payment_status: details.captureStatus || 'FAILED',
          payment_status_reason: reason,
          updated_at: new Date().toISOString(),
        })
        .eq('id', order.id)
        .in('status', ['pending_payment', 'payment_pending']);
    }

    if (order) {
      await safeRecordPaymentTransaction(supabase, {
        order_id: order.id,
        gateway: 'paypal',
        environment: pp.env,
        transaction_type: 'capture',
        paypal_order_id: paypalOrderId,
        paypal_capture_id: details.captureId,
        amount: Number.isFinite(details.capturedAmount) ? details.capturedAmount : null,
        currency: details.capturedCurrency || null,
        status: details.captureStatus || 'FAILED',
        reason_code: reason,
        raw_payload: rawPayload || ppData,
      });
    }

    return {
      ok: false,
      status: 422,
      code: details.captureStatus === 'DECLINED' ? 'CAPTURE_DECLINED' : 'CAPTURE_NOT_COMPLETED',
      issue: details.captureStatus || details.orderStatus || 'CAPTURE_NOT_COMPLETED',
      retryable: details.captureStatus === 'DECLINED',
      error: `PayPal capture status is ${details.captureStatus || details.orderStatus || 'unknown'} (${reason}).`,
    };
  }

  // 3. COMPLETED capture -> Call atomic RPC confirm_paypal_order_payment (with safe fallback)
  let result = null;
  let claimedByRpc = false;

  if (typeof supabase.rpc === 'function') {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('confirm_paypal_order_payment', {
      p_paypal_order_id: paypalOrderId,
      p_paypal_capture_id: details.captureId,
      p_captured_amount: details.capturedAmount,
      p_captured_currency: details.capturedCurrency,
      p_paypal_payer_id: details.payerId,
      p_paypal_payer_email: details.payerEmail,
      p_fee_amount: details.feeAmount,
      p_net_amount: details.netAmount,
      p_source: source,
      p_pg_environment: pp.env,
      p_raw_payload: rawPayload || ppData,
    });

    if (!rpcErr && rpcData) {
      if (!rpcData.ok) {
        const reason = String(rpcData.reason || 'confirmation_rejected');
        const statusCode = reason === 'order_not_found' ? 404 : 409;
        return {
          ok: false,
          status: statusCode,
          code: reason.toUpperCase(),
          reason,
          error: `Payment verification failed: ${reason}`,
        };
      }
      result = rpcData;
      claimedByRpc = true;
    } else if (!isRpcMissingError(rpcErr)) {
      return {
        ok: false,
        status: 500,
        code: 'CONFIRMATION_RPC_ERROR',
        error: rpcErr?.message || 'Failed to confirm PayPal payment in database.',
      };
    }
  }

  if (!result) {
    const fb = await confirmCapturedOrderFallback({
      supabase,
      pp,
      paypalOrderId,
      details,
      source,
      rawPayload: rawPayload || ppData,
    });
    if (!fb.ok) return fb;
    result = fb;
  }

  if (result.should_send_email) {
    try {
      const orderRow = result.order || (await findOrderByPayPalOrderId(supabase, paypalOrderId));
      if (orderRow) {
        await sendBuyerOrderConfirmationEmail({
          orderId: orderRow.id || result.order_id,
          order: orderRow,
          supabase,
          ...(claimedByRpc ? { claimedByCaller: true } : {}),
        });
      }
    } catch (emailErr) {
      console.error(`[PayPal ${source}] Confirmation email dispatch error (non-fatal):`, emailErr);
    }
  }

  return {
    ok: true,
    is_paid: true,
    is_pending: false,
    already_paid: Boolean(result.already_paid),
    order_id: result.order_id,
    order_number: result.order_number,
    paypal_order_id: result.paypal_order_id || paypalOrderId,
    paypal_capture_id: result.paypal_capture_id || details.captureId,
    settlement_currency: result.settlement_currency || details.capturedCurrency,
    settlement_amount: Number(result.settlement_amount ?? details.capturedAmount),
    display_currency: result.display_currency || details.capturedCurrency,
    display_amount: Number(result.display_amount ?? details.capturedAmount),
    order_status: details.orderStatus || 'COMPLETED',
    capture_status: 'COMPLETED',
  };
}

/**
 * GET / POST /api/paypal/client-token
 * Generates a short-lived PayPal browser client token for JS SDK v6 (`response_type=client_token`).
 */
export async function handleClientToken(request) {
  const corsHeaders = getCorsHeaders(request);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const pp = getPayPalConfig();
  if (!pp.clientId || !pp.clientSecret) {
    return Response.json(
      { success: false, code: 'PAYPAL_NOT_CONFIGURED', error: 'PayPal gateway credentials are not configured.' },
      { status: 503, headers: corsHeaders }
    );
  }

  try {
    let requestedDomain = '';
    if (request.method === 'POST') {
      try {
        const body = await request.json();
        requestedDomain = body?.domain || '';
      } catch {
        requestedDomain = '';
      }
    } else {
      try {
        requestedDomain = new URL(request.url).searchParams.get('domain') || '';
      } catch {
        requestedDomain = '';
      }
    }

    const domain = resolveAllowedSdkDomain(request, requestedDomain);
    const tokenInfo = await getPayPalBrowserClientToken(pp, domain);

    return Response.json(
      {
        success: true,
        client_token: tokenInfo.client_token,
        expires_in: tokenInfo.expires_in,
        environment: pp.env,
      },
      {
        status: 200,
        headers: {
          ...corsHeaders,
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    console.error('[PayPal clientToken] Error:', err);
    return Response.json(
      { success: false, code: 'CLIENT_TOKEN_FAILED', error: err.message || 'Unable to generate PayPal client token.' },
      { status: 502, headers: corsHeaders }
    );
  }
}

/**
 * POST /api/paypal/create-order
 * Verifies cart pricing server-side, creates pending DB order, and creates PayPal Orders v2 checkout order.
 */
export async function handleCreateOrder(request) {
  const corsHeaders = getCorsHeaders(request);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const pp = getPayPalConfig();
  if (!pp.clientId || !pp.clientSecret) {
    return Response.json(
      { success: false, code: 'PAYPAL_NOT_CONFIGURED', error: 'PayPal gateway credentials are not configured.' },
      { status: 503, headers: corsHeaders }
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return Response.json(
      { success: false, code: 'SERVER_MISCONFIGURED', error: 'Server database configuration error (missing service role key).' },
      { status: 503, headers: corsHeaders }
    );
  }

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json(
        { success: false, code: 'INVALID_JSON', error: 'Request body must be valid JSON.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const existingOrderId = body?.existing_order_id ? String(body.existing_order_id).trim() : '';
    const siteUrl = resolveSiteUrl(request);

    const resolveSafeRedirectUrl = (candidate, fallback) => {
      if (!candidate) return fallback;
      try {
        const parsed = new URL(String(candidate));
        const allowedHosts = new Set(
          getAllowedOriginsList()
            .map((u) => {
              try {
                return new URL(u).hostname.toLowerCase();
              } catch {
                return null;
              }
            })
            .filter(Boolean)
        );
        if (process.env.NODE_ENV !== 'production') {
          allowedHosts.add('localhost');
          allowedHosts.add('127.0.0.1');
        }
        if (allowedHosts.has(parsed.hostname.toLowerCase())) {
          return parsed.toString();
        }
      } catch {}
      return fallback;
    };

    if (existingOrderId) {
      if (!isValidUuid(existingOrderId)) {
        return Response.json(
          { success: false, code: 'INVALID_DB_ORDER_ID', error: 'Invalid existing_order_id format.' },
          { status: 400, headers: corsHeaders }
        );
      }

      const { data: quotedOrder, error: fetchErr } = await supabase
        .from('orders')
        .select('*')
        .eq('id', existingOrderId)
        .maybeSingle();

      if (fetchErr || !quotedOrder) {
        return Response.json(
          { success: false, code: 'ORDER_NOT_FOUND', error: 'Quoted order not found.' },
          { status: 404, headers: corsHeaders }
        );
      }

      const quotedStatus = String(quotedOrder.status || '').toLowerCase();
      if (quotedStatus !== 'payment_pending' && quotedStatus !== 'pending_payment') {
        return Response.json(
          { success: false, code: 'INVALID_ORDER_STATUS', error: `Order cannot be paid via PayPal in status "${quotedOrder.status}".` },
          { status: 409, headers: corsHeaders }
        );
      }

      if (String(quotedOrder.country_code || 'IN').toUpperCase() === 'IN') {
        return Response.json(
          { success: false, code: 'PAYPAL_DOMESTIC_NOT_SUPPORTED', error: 'PayPal is only available for international non-Indian orders.' },
          { status: 400, headers: corsHeaders }
        );
      }

      const quotedShipping = Number(quotedOrder.shipping_amount || 0);
      if (!(quotedShipping > 0)) {
        return Response.json(
          { success: false, code: 'AWAITING_SHIPPING_QUOTE', error: 'International shipping quote has not been finalized yet.' },
          { status: 400, headers: corsHeaders }
        );
      }

      let rates = DEFAULT_BASELINE_RATES;
      if (_mockExchangeRatesOverride && typeof _mockExchangeRatesOverride === 'object') {
        rates = { ...DEFAULT_BASELINE_RATES, ..._mockExchangeRatesOverride, INR: 1 };
      } else {
        try {
          const rateRes = await getExchangeRates();
          if (rateRes?.rates) rates = { ...DEFAULT_BASELINE_RATES, ...rateRes.rates, INR: 1 };
        } catch {}
      }

      const displayCurrency = normalizePayPalCurrency(quotedOrder.display_currency || quotedOrder.currency || 'USD');
      const displayAmount = Number(quotedOrder.display_amount ?? quotedOrder.total_amount ?? 0);
      const baseInrTotal = Number(quotedOrder.base_inr_total || 0);
      const prefCurr = String(body?.preferred_settlement_currency || '').trim().toUpperCase();
      const settlement = resolvePayPalSettlement({
        displayCurrency,
        displayTotal: displayAmount,
        baseInrTotal,
        exchangeRates: rates,
        preferredCurrency: prefCurr,
      });

      const paypalRequestId = crypto.randomUUID();
      const resolvedOrderNumber = quotedOrder.order_number || `ORD-${quotedOrder.id.slice(0, 8).toUpperCase()}`;
      const returnUrl = resolveSafeRedirectUrl(
        body?.return_url,
        `${siteUrl}/order-tracking/${encodeURIComponent(resolvedOrderNumber)}?paypal_order=${encodeURIComponent(quotedOrder.id)}`
      );
      const cancelUrl = resolveSafeRedirectUrl(
        body?.cancel_url,
        `${siteUrl}/order-tracking/${encodeURIComponent(resolvedOrderNumber)}?paypal_cancelled=1&paypal_order=${encodeURIComponent(quotedOrder.id)}`
      );

      const ppPayload = {
        intent: 'CAPTURE',
        purchase_units: [{
          reference_id: 'default',
          invoice_id: resolvedOrderNumber,
          custom_id: quotedOrder.id,
          description: `Weave365 Order ${resolvedOrderNumber}`.slice(0, 127),
          amount: {
            currency_code: settlement.settlementCurrency,
            value: settlement.formattedValue,
          },
        }],
        payment_source: {
          paypal: {
            experience_context: {
              payment_method_preference: 'IMMEDIATE_PAYMENT_REQUIRED',
              brand_name: 'Weave365',
              locale: 'en-US',
              landing_page: 'LOGIN',
              shipping_preference: 'NO_SHIPPING',
              user_action: 'PAY_NOW',
              return_url: returnUrl,
              cancel_url: cancelUrl,
            },
          },
        },
      };

      const ppRes = await paypalFetch(pp, '/v2/checkout/orders', {
        method: 'POST',
        requestId: paypalRequestId,
        body: JSON.stringify(ppPayload),
      });
      const ppData = await parseJsonSafe(ppRes);
      if (!ppRes.ok || !ppData?.id) {
        const mapped = mapPayPalApiError(ppRes.status, ppData, 'PayPal rejected order creation.');
        return Response.json(
          { success: false, code: mapped.issue, error: mapped.error, db_order_id: quotedOrder.id },
          { status: mapped.httpStatus, headers: corsHeaders }
        );
      }

      await supabase
        .from('orders')
        .update({
          payment_method: 'paypal',
          payment_gateway: 'paypal',
          pg_environment: pp.env,
          paypal_order_id: ppData.id,
          paypal_request_id: paypalRequestId,
          cf_order_id: `PAYPAL_${ppData.id}`,
          settlement_currency: settlement.settlementCurrency,
          settlement_amount: settlement.settlementAmount,
          payment_status: ppData.status || 'CREATED',
          updated_at: new Date().toISOString(),
        })
        .eq('id', quotedOrder.id);

      const approveLink =
        (ppData.links || []).find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href || null;

      return Response.json(
        {
          success: true,
          paypal_order_id: ppData.id,
          db_order_id: quotedOrder.id,
          order_number: resolvedOrderNumber,
          approve_url: approveLink,
          settlement_currency: settlement.settlementCurrency,
          settlement_amount: settlement.settlementAmount,
          formatted_settlement_amount: settlement.formattedValue,
          converted_to_usd: settlement.convertedToUsd,
          display_currency: displayCurrency,
          display_amount: displayAmount,
          environment: pp.env,
        },
        { status: 200, headers: corsHeaders }
      );
    }

    const verified = await verifyOrderPricing({
      request,
      supabase,
      body,
      gateway: 'paypal',
      catalogOverride: _mockCatalogOverride,
      exchangeRatesOverride: _mockExchangeRatesOverride,
    });

    if (!verified.ok) {
      return Response.json(
        { success: false, code: verified.code || 'VALIDATION_FAILED', error: verified.error },
        { status: verified.status || 400, headers: corsHeaders }
      );
    }

    // Best-effort expire stale drafts belonging to PayPal only (never hard-delete, never touch other gateways)
    await expireStalePayPalDrafts(supabase, verified.verifiedUserId);

    const paypalRequestId = crypto.randomUUID();
    const generatedOrderNumber = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const d = verified.deliveryDetails;
    const ds = verified.dropshipDetails || {};
    const sym = verified.displaySymbol || `${verified.displayCurrency} `;
    const fmtDisplayTotal = formatPayPalAmount(verified.displayAmount, verified.displayCurrency);
    const fmtDisplayShipping = formatPayPalAmount(verified.displayShipping, verified.displayCurrency);
    const fmtDisplayDiscount = formatPayPalAmount(verified.displayDiscount, verified.displayCurrency);

    const conversionNote = verified.convertedToUsd
      ? `\nPayPal Settlement: $${verified.formattedSettlementValue} USD (converted from ${sym}${fmtDisplayTotal} ${verified.displayCurrency})`
      : '';
    const partnerLine = verified.shippingPartner
      ? `\nShipping Partner: ${verified.shippingPartner}${verified.shippingZone ? ` (${verified.shippingZone})` : ''}${verified.billedSlabKg ? ` · ${verified.billedSlabKg} kg` : ''}`
      : '';

    const orderPayload = {
      order_number: generatedOrderNumber,
      user_id: verified.verifiedUserId,
      email: verified.email,
      buyer_name: verified.isDropship ? (ds.sender_name || d.fullName) : d.fullName,
      business_name: verified.isDropship ? (ds.sender_name || null) : d.businessName,
      phone: verified.isDropship ? (ds.sender_phone || d.phone) : d.phone,
      pincode: d.pincode,
      status: 'pending_payment',
      payment_method: 'paypal',
      payment_gateway: 'paypal',
      payment_status: 'CREATED',
      pg_environment: pp.env,
      paypal_request_id: paypalRequestId,
      total_amount: verified.displayAmount,
      currency: verified.displayCurrency,
      display_currency: verified.displayCurrency,
      display_amount: verified.displayAmount,
      settlement_currency: verified.settlementCurrency,
      settlement_amount: verified.settlementAmount,
      base_inr_total: verified.baseInrTotal,
      fx_rate_inr_to_settlement: verified.fxRateInrToSettlement,
      country_code: d.countryCode,
      country_name: d.countryName,
      shipping_speed: verified.shippingSpeed,
      shipping_amount: verified.displayShipping,
      shipping_partner: verified.shippingPartner || null,
      shipping_zone: verified.shippingZone || null,
      billed_weight_kg: verified.billedSlabKg || verified.billedWeightKg || 0,
      coupon_code: verified.couponCode,
      coupon_discount: verified.displayDiscount,
      items: verified.verifiedItems,
      message: `PAYPAL INTERNATIONAL ORDER\nTotal: ${sym}${fmtDisplayTotal} (${verified.displayCurrency})${conversionNote}\nCurrency: ${verified.displayCurrency}\nCountry: ${d.countryName} (${d.countryCode})${partnerLine}\nShipping: ${verified.shippingPartner ? `${verified.shippingPartner} (+${sym}${fmtDisplayShipping})` : (verified.shippingSpeed === 'expedited' ? `Expedited (2-3 Days)${verified.displayShipping > 0 ? ` (+${sym}${fmtDisplayShipping})` : ''}` : (verified.displayShipping > 0 ? `Standard (+${sym}${fmtDisplayShipping})` : 'Standard'))}${verified.couponCode ? `\nCoupon: ${verified.couponCode} (-${sym}${fmtDisplayDiscount})` : ''}\nDelivery Address: ${d.addr1}${d.addr2 ? `, ${d.addr2}` : ''}, ${d.city}, ${d.state} - ${d.pincode}, ${d.countryName}\nStatus: Pending PayPal Payment\nNotes: ${verified.notes || 'None'}`,
      is_dropship: verified.isDropship,
      dropship_sender_name: verified.isDropship ? (ds.sender_name || null) : null,
      dropship_sender_phone: verified.isDropship ? (ds.sender_phone || null) : null,
      dropship_sender_address: verified.isDropship ? (ds.sender_address || null) : null,
      dropship_sender_city: verified.isDropship ? (ds.sender_city || null) : null,
      dropship_sender_state: verified.isDropship ? (ds.sender_state || null) : null,
      dropship_sender_pincode: verified.isDropship ? (ds.sender_pincode || null) : null,
      dropship_recipient_name: d.fullName,
      dropship_recipient_phone: d.phone,
      dropship_recipient_address: `${d.addr1}${d.addr2 ? `, ${d.addr2}` : ''}`,
      dropship_recipient_city: d.city,
      dropship_recipient_state: d.state,
      dropship_recipient_pincode: d.pincode,
      dropship_packing_preference: verified.isDropship ? (ds.packing_preference || 'standard_blind') : 'standard',
    };

    const { data: dbOrder, error: dbError } = await insertOrderWithSchemaFallback(
      supabase,
      orderPayload,
      'id, order_number'
    );

    if (dbError || !dbOrder?.id) {
      console.error('[PayPal createOrder] DB insert error:', dbError);
      return Response.json(
        { success: false, code: 'ORDER_INIT_FAILED', error: `Failed to initialize order record: ${dbError?.message || 'unknown error'}` },
        { status: 500, headers: corsHeaders }
      );
    }

    const dbOrderId = dbOrder.id;
    const resolvedOrderNumber = dbOrder.order_number || generatedOrderNumber;

    const purchaseUnit = {
      reference_id: 'default',
      invoice_id: resolvedOrderNumber,
      custom_id: dbOrderId,
      description: `Weave365 Order ${resolvedOrderNumber}`.slice(0, 127),
      amount: {
        currency_code: verified.settlementCurrency,
        value: verified.formattedSettlementValue,
        ...(verified.paypalAmountBreakdown ? { breakdown: verified.paypalAmountBreakdown } : {}),
      },
      ...(Array.isArray(verified.paypalItems) && verified.paypalItems.length > 0 ? { items: verified.paypalItems } : {}),
    };

    const ppPayload = {
      intent: 'CAPTURE',
      purchase_units: [purchaseUnit],
      payment_source: {
        paypal: {
          experience_context: {
            payment_method_preference: 'IMMEDIATE_PAYMENT_REQUIRED',
            brand_name: 'Weave365',
            locale: 'en-US',
            landing_page: 'LOGIN',
            shipping_preference: 'NO_SHIPPING',
            user_action: 'PAY_NOW',
            return_url: `${siteUrl}/checkout?paypal_order=${encodeURIComponent(dbOrderId)}`,
            cancel_url: `${siteUrl}/checkout?paypal_cancelled=1&paypal_order=${encodeURIComponent(dbOrderId)}`,
          },
        },
      },
    };

    const ppRes = await paypalFetch(pp, '/v2/checkout/orders', {
      method: 'POST',
      requestId: paypalRequestId,
      body: JSON.stringify(ppPayload),
    });

    const ppData = await parseJsonSafe(ppRes);

    if (!ppRes.ok || !ppData?.id) {
      const mapped = mapPayPalApiError(ppRes.status, ppData, 'PayPal rejected order creation.');
      await supabase
        .from('orders')
        .update({
          status: 'payment_failed',
          payment_status: 'CREATE_FAILED',
          payment_status_reason: mapped.issue,
          updated_at: new Date().toISOString(),
        })
        .eq('id', dbOrderId);

      await safeRecordPaymentTransaction(supabase, {
        order_id: dbOrderId,
        gateway: 'paypal',
        environment: pp.env,
        transaction_type: 'order_create',
        paypal_request_id: paypalRequestId,
        amount: verified.settlementAmount,
        currency: verified.settlementCurrency,
        status: 'FAILED',
        reason_code: mapped.issue,
        raw_payload: ppData,
      });

      return Response.json(
        { success: false, code: mapped.issue, error: mapped.error, db_order_id: dbOrderId },
        { status: mapped.httpStatus, headers: corsHeaders }
      );
    }

    await supabase
      .from('orders')
      .update({
        paypal_order_id: ppData.id,
        cf_order_id: `PAYPAL_${ppData.id}`,
        payment_status: ppData.status || 'CREATED',
        updated_at: new Date().toISOString(),
      })
      .eq('id', dbOrderId);

    await safeRecordPaymentTransaction(supabase, {
      order_id: dbOrderId,
      gateway: 'paypal',
      environment: pp.env,
      transaction_type: 'order_create',
      paypal_order_id: ppData.id,
      paypal_request_id: paypalRequestId,
      amount: verified.settlementAmount,
      currency: verified.settlementCurrency,
      status: ppData.status || 'CREATED',
      raw_payload: ppData,
    });

    const approveLink =
      (ppData.links || []).find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href || null;

    return Response.json(
      {
        success: true,
        paypal_order_id: ppData.id,
        db_order_id: dbOrderId,
        order_number: resolvedOrderNumber,
        approve_url: approveLink,
        settlement_currency: verified.settlementCurrency,
        settlement_amount: verified.settlementAmount,
        formatted_settlement_amount: verified.formattedSettlementValue,
        converted_to_usd: verified.convertedToUsd,
        display_currency: verified.displayCurrency,
        display_amount: verified.displayAmount,
        shipping_partner: verified.shippingPartner || null,
        shipping_zone: verified.shippingZone || null,
        billed_weight_kg: verified.billedSlabKg || verified.billedWeightKg || 0,
        available_settlement_currencies: verified.availableSettlementCurrencies,
        environment: pp.env,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[PayPal createOrder] Exception:', err);
    return Response.json(
      { success: false, code: 'INTERNAL_ERROR', error: err.message || 'Internal server error during PayPal checkout.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * POST /api/paypal/capture-order
 * Captures an approved PayPal order with PayPal-Request-Id idempotency & verifies amount/currency.
 */
export async function handleCaptureOrder(request) {
  const corsHeaders = getCorsHeaders(request);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const pp = getPayPalConfig();
  if (!pp.clientId || !pp.clientSecret) {
    return Response.json(
      { success: false, code: 'PAYPAL_NOT_CONFIGURED', error: 'PayPal gateway credentials are not configured.' },
      { status: 503, headers: corsHeaders }
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return Response.json(
      { success: false, code: 'SERVER_MISCONFIGURED', error: 'Server database configuration error.' },
      { status: 503, headers: corsHeaders }
    );
  }

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json(
        { success: false, code: 'INVALID_JSON', error: 'Request body must be valid JSON.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const paypalOrderId = String(body?.paypal_order_id || body?.token || '').trim();
    const dbOrderId = body?.db_order_id ? String(body.db_order_id).trim() : '';

    if (!isValidPayPalId(paypalOrderId)) {
      return Response.json(
        { success: false, code: 'INVALID_PAYPAL_ORDER_ID', error: 'Missing or invalid paypal_order_id.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const existingOrder = await findOrderByPayPalOrderId(supabase, paypalOrderId);
    if (dbOrderId) {
      if (!isValidUuid(dbOrderId)) {
        return Response.json(
          { success: false, code: 'INVALID_DB_ORDER_ID', error: 'Invalid db_order_id format.' },
          { status: 400, headers: corsHeaders }
        );
      }
      if (existingOrder && existingOrder.id !== dbOrderId) {
        return Response.json(
          { success: false, code: 'ORDER_ID_MISMATCH', error: 'db_order_id does not match paypal_order_id.' },
          { status: 409, headers: corsHeaders }
        );
      }
    }

    if (existingOrder) {
      if (existingOrder.pg_environment && String(existingOrder.pg_environment).toUpperCase() !== pp.env) {
        return Response.json(
          { success: false, code: 'ENVIRONMENT_MISMATCH', error: `Order belongs to ${existingOrder.pg_environment} environment.` },
          { status: 409, headers: corsHeaders }
        );
      }
      if (String(existingOrder.status || '').toLowerCase() === 'paid') {
        return Response.json(
          {
            success: true,
            is_paid: true,
            is_pending: false,
            already_paid: true,
            order_status: 'COMPLETED',
            capture_status: 'COMPLETED',
            paypal_order_id: paypalOrderId,
            paypal_capture_id: existingOrder.paypal_capture_id || existingOrder.cf_payment_id || null,
            order_id: existingOrder.id,
            db_order_id: existingOrder.id,
            order_number: existingOrder.order_number,
            settlement_currency: existingOrder.settlement_currency || existingOrder.display_currency || existingOrder.currency,
            settlement_amount: Number(existingOrder.settlement_amount ?? existingOrder.display_amount ?? existingOrder.total_amount),
            display_currency: existingOrder.display_currency || existingOrder.currency,
            display_amount: Number(existingOrder.display_amount ?? existingOrder.total_amount),
          },
          { status: 200, headers: corsHeaders }
        );
      }
    }

    const captureRequestId = crypto.randomUUID();
    let ppRes = await paypalFetch(pp, `/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
      method: 'POST',
      requestId: captureRequestId,
      body: JSON.stringify({}),
    });
    let ppData = await parseJsonSafe(ppRes);

    if (!ppRes.ok) {
      const issue = String(ppData?.details?.[0]?.issue || ppData?.name || '').toUpperCase();
      if (issue === 'ORDER_ALREADY_CAPTURED') {
        ppRes = await paypalFetch(pp, `/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`, {
          method: 'GET',
        });
        ppData = await parseJsonSafe(ppRes);
      } else {
        const mapped = mapPayPalApiError(ppRes.status, ppData, 'PayPal capture failed.');
        if (existingOrder && ['pending_payment', 'payment_pending'].includes(String(existingOrder.status || '').toLowerCase())) {
          await supabase
            .from('orders')
            .update({
              payment_status: mapped.issue,
              payment_status_reason: mapped.error,
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingOrder.id)
            .in('status', ['pending_payment', 'payment_pending']);
        }
        return Response.json(
          {
            success: false,
            code: mapped.issue,
            issue: mapped.issue,
            retryable: mapped.retryable,
            ...(mapped.payer_action_url ? { payer_action_url: mapped.payer_action_url } : {}),
            ...(mapped.approve_url ? { approve_url: mapped.approve_url } : {}),
            error: mapped.error,
          },
          { status: mapped.httpStatus, headers: corsHeaders }
        );
      }
    }

    if (!ppRes.ok) {
      return Response.json(
        { success: false, code: 'PAYPAL_FETCH_FAILED', error: ppData?.message || 'Unable to fetch captured PayPal order.' },
        { status: ppRes.status || 502, headers: corsHeaders }
      );
    }

    const result = await finalizeCapturedOrder({
      supabase,
      pp,
      paypalOrderId,
      ppData,
      source: 'Capture',
      rawPayload: ppData,
    });

    if (!result.ok) {
      return Response.json(
        {
          success: false,
          code: result.code || 'CAPTURE_VERIFICATION_FAILED',
          ...(result.issue ? { issue: result.issue } : {}),
          ...(result.retryable !== undefined ? { retryable: result.retryable } : {}),
          error: result.error,
        },
        { status: result.status || 422, headers: corsHeaders }
      );
    }

    return Response.json(
      {
        success: true,
        is_paid: result.is_paid,
        is_pending: Boolean(result.is_pending),
        already_paid: Boolean(result.already_paid),
        order_status: result.order_status,
        capture_status: result.capture_status,
        paypal_order_id: result.paypal_order_id,
        paypal_capture_id: result.paypal_capture_id,
        order_id: result.order_id,
        db_order_id: result.order_id,
        order_number: result.order_number,
        settlement_currency: result.settlement_currency,
        settlement_amount: result.settlement_amount,
        display_currency: result.display_currency,
        display_amount: result.display_amount,
        ...(result.reason ? { reason: result.reason } : {}),
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[PayPal captureOrder] Error:', err);
    return Response.json(
      { success: false, code: 'INTERNAL_ERROR', error: err.message || 'Internal error capturing PayPal order.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * GET /api/paypal/order-status?paypal_order_id=...&order_id=...
 * Returns sanitized status of a PayPal order (reconciling completed PayPal state if DB was still pending).
 */
export async function handleOrderStatus(request) {
  const corsHeaders = getCorsHeaders(request);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return Response.json(
      { success: false, code: 'SERVER_MISCONFIGURED', error: 'Server database configuration error.' },
      { status: 503, headers: corsHeaders }
    );
  }

  try {
    const url = new URL(request.url);
    const paypalOrderId = String(url.searchParams.get('paypal_order_id') || url.searchParams.get('token') || '').trim();
    const dbOrderId = String(url.searchParams.get('order_id') || url.searchParams.get('db_order_id') || '').trim();

    if (!paypalOrderId && !dbOrderId) {
      return Response.json(
        { success: false, code: 'MISSING_IDENTIFIER', error: 'Provide paypal_order_id or order_id.' },
        { status: 400, headers: corsHeaders }
      );
    }

    if (paypalOrderId && !isValidPayPalId(paypalOrderId)) {
      return Response.json(
        { success: false, code: 'INVALID_PAYPAL_ORDER_ID', error: 'Invalid paypal_order_id format.' },
        { status: 400, headers: corsHeaders }
      );
    }
    if (dbOrderId && !isValidUuid(dbOrderId)) {
      return Response.json(
        { success: false, code: 'INVALID_DB_ORDER_ID', error: 'Invalid order_id format.' },
        { status: 400, headers: corsHeaders }
      );
    }

    let order = paypalOrderId ? await findOrderByPayPalOrderId(supabase, paypalOrderId) : null;
    if (!order && dbOrderId) {
      const { data } = await supabase.from('orders').select('*').eq('id', dbOrderId).maybeSingle();
      order = data || null;
    }

    if (!order || (dbOrderId && order.id !== dbOrderId)) {
      return Response.json(
        { success: false, code: 'ORDER_NOT_FOUND', error: 'Order not found.' },
        { status: 404, headers: corsHeaders }
      );
    }

    // Authenticated orders verify owner JWT when token is provided; guest orders require matching PayPal ID if only order_id was passed
    const { userId: verifiedUserId } = await verifyRequestUser(request, supabase);
    if (order.user_id) {
      if (!verifiedUserId || verifiedUserId !== order.user_id) {
        return Response.json(
          { success: false, code: 'FORBIDDEN', error: 'Authentication required to view this order status.' },
          { status: 403, headers: corsHeaders }
        );
      }
    } else if (!paypalOrderId && order.paypal_order_id) {
      return Response.json(
        { success: false, code: 'PAYPAL_ORDER_ID_REQUIRED', error: 'paypal_order_id is required to verify guest order status.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const resolvedPpOrderId = order.paypal_order_id || (order.cf_order_id?.startsWith('PAYPAL_') ? order.cf_order_id.slice(7) : paypalOrderId);
    const pp = getPayPalConfig();
    let orderStatus = order.payment_status || order.status;
    let captureStatus = order.status === 'paid' ? 'COMPLETED' : (order.payment_status || null);
    let reconcileResult = null;

    if (
      ['pending_payment', 'payment_pending'].includes(String(order.status || '').toLowerCase()) &&
      resolvedPpOrderId &&
      pp.clientId &&
      pp.clientSecret
    ) {
      try {
        const ppRes = await paypalFetch(pp, `/v2/checkout/orders/${encodeURIComponent(resolvedPpOrderId)}`, {
          method: 'GET',
        });
        if (ppRes.ok) {
          const ppData = await parseJsonSafe(ppRes);
          const details = extractCaptureDetails(ppData, resolvedPpOrderId);
          orderStatus = details.orderStatus || orderStatus;
          captureStatus = details.captureStatus || captureStatus;

          if (details.captureStatus === 'COMPLETED' || details.captureStatus === 'PENDING') {
            reconcileResult = await finalizeCapturedOrder({
              supabase,
              pp,
              paypalOrderId: resolvedPpOrderId,
              ppData,
              source: 'StatusReconcile',
              rawPayload: ppData,
            });
            if (reconcileResult?.ok) {
              const refreshed = await findOrderByPayPalOrderId(supabase, resolvedPpOrderId);
              if (refreshed) order = refreshed;
            }
          }
        }
      } catch {
        // Non-fatal fallback to DB state
      }
    }

    const dbStatusLower = String(order.status || '').toLowerCase();
    const isPaid = dbStatusLower === 'paid';
    const isPending = dbStatusLower === 'payment_pending';

    return Response.json(
      {
        success: true,
        db_order_id: order.id,
        order_id: order.id,
        order_number: order.order_number,
        paypal_order_id: resolvedPpOrderId || null,
        paypal_capture_id: order.paypal_capture_id || order.cf_payment_id || null,
        status: order.status,
        payment_status: order.payment_status || (isPaid ? 'COMPLETED' : order.status),
        order_status: orderStatus,
        capture_status: captureStatus,
        is_paid: isPaid,
        is_pending: isPending,
        needs_capture: !isPaid && !isPending && String(orderStatus).toUpperCase() === 'APPROVED',
        settlement_currency: order.settlement_currency || order.display_currency || order.currency,
        settlement_amount: Number(order.settlement_amount ?? order.display_amount ?? order.total_amount),
        display_currency: order.display_currency || order.currency,
        display_amount: Number(order.display_amount ?? order.total_amount),
        environment: order.pg_environment || pp.env,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[PayPal orderStatus] Error:', err);
    return Response.json(
      { success: false, code: 'INTERNAL_ERROR', error: err.message || 'Failed to fetch order status.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * POST /api/paypal/cancel-order
 * Ownership-verified cancellation: transitions `pending_payment` -> `cancelled` (never hard-deletes).
 */
export async function handleCancelOrder(request) {
  const corsHeaders = getCorsHeaders(request);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return Response.json(
      { success: false, code: 'SERVER_MISCONFIGURED', error: 'Server database configuration error.' },
      { status: 503, headers: corsHeaders }
    );
  }

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json(
        { success: false, code: 'INVALID_JSON', error: 'Request body must be valid JSON.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const dbOrderId = body?.db_order_id ? String(body.db_order_id).trim() : '';
    const paypalOrderId = body?.paypal_order_id ? String(body.paypal_order_id).trim() : '';
    const reason = String(body?.reason || 'BUYER_CANCELLED').trim().slice(0, 120);

    if (!dbOrderId && !paypalOrderId) {
      return Response.json(
        { success: false, code: 'MISSING_IDENTIFIER', error: 'Provide db_order_id and/or paypal_order_id.' },
        { status: 400, headers: corsHeaders }
      );
    }
    if (dbOrderId && !isValidUuid(dbOrderId)) {
      return Response.json(
        { success: false, code: 'INVALID_DB_ORDER_ID', error: 'Invalid db_order_id format.' },
        { status: 400, headers: corsHeaders }
      );
    }
    if (paypalOrderId && !isValidPayPalId(paypalOrderId)) {
      return Response.json(
        { success: false, code: 'INVALID_PAYPAL_ORDER_ID', error: 'Invalid paypal_order_id format.' },
        { status: 400, headers: corsHeaders }
      );
    }

    let order = null;
    if (dbOrderId) {
      const { data } = await supabase.from('orders').select('*').eq('id', dbOrderId).maybeSingle();
      order = data || null;
    } else if (paypalOrderId) {
      order = await findOrderByPayPalOrderId(supabase, paypalOrderId);
    }

    if (!order) {
      return Response.json(
        { success: false, code: 'ORDER_NOT_FOUND', error: 'Order not found.' },
        { status: 404, headers: corsHeaders }
      );
    }

    const orderPpId = order.paypal_order_id || (order.cf_order_id?.startsWith('PAYPAL_') ? order.cf_order_id.slice(7) : '');
    if (paypalOrderId && orderPpId && orderPpId !== paypalOrderId) {
      return Response.json(
        { success: false, code: 'ORDER_ID_MISMATCH', error: 'paypal_order_id does not match db_order_id.' },
        { status: 409, headers: corsHeaders }
      );
    }

    // Strict ownership verification:
    // - Authenticated order requires matching verified JWT user_id
    // - Guest order requires BOTH matching db_order_id and paypal_order_id (prevents unauthenticated enumeration)
    if (order.user_id) {
      const { userId: verifiedUserId } = await verifyRequestUser(request, supabase);
      if (!verifiedUserId || verifiedUserId !== order.user_id) {
        return Response.json(
          { success: false, code: 'FORBIDDEN', error: 'Not authorized to cancel this order.' },
          { status: 403, headers: corsHeaders }
        );
      }
    } else {
      if (!dbOrderId || !paypalOrderId || !orderPpId || orderPpId !== paypalOrderId) {
        return Response.json(
          { success: false, code: 'FORBIDDEN', error: 'Both db_order_id and paypal_order_id are required to cancel a guest order.' },
          { status: 403, headers: corsHeaders }
        );
      }
    }

    if (String(order.status || '').toLowerCase() !== 'pending_payment') {
      return Response.json(
        { success: false, code: 'ORDER_NOT_CANCELLABLE', error: `Order cannot be cancelled in status "${order.status}".` },
        { status: 409, headers: corsHeaders }
      );
    }

    // Check PayPal state first so we never mark an already-paid PayPal order as cancelled
    const pp = getPayPalConfig();
    if (orderPpId && pp.clientId && pp.clientSecret) {
      try {
        const ppRes = await paypalFetch(pp, `/v2/checkout/orders/${encodeURIComponent(orderPpId)}`, { method: 'GET' });
        if (ppRes.ok) {
          const ppData = await parseJsonSafe(ppRes);
          const details = extractCaptureDetails(ppData, orderPpId);
          if (details.captureStatus === 'COMPLETED' || details.orderStatus === 'COMPLETED') {
            await finalizeCapturedOrder({
              supabase,
              pp,
              paypalOrderId: orderPpId,
              ppData,
              source: 'CancelGuard',
              rawPayload: ppData,
            });
            return Response.json(
              { success: false, code: 'ALREADY_PAID', already_paid: true, error: 'Payment was already completed on PayPal.' },
              { status: 409, headers: corsHeaders }
            );
          }
        }
      } catch {
        // Proceed with local cancellation if PayPal lookup fails transiently
      }
    }

    const { data: updatedRows, error: updateErr } = await supabase
      .from('orders')
      .update({
        status: 'cancelled',
        payment_status: 'CANCELLED',
        payment_status_reason: reason,
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id)
      .eq('status', 'pending_payment')
      .select('id, order_number, status');

    if (updateErr) {
      return Response.json(
        { success: false, code: 'CANCEL_FAILED', error: updateErr.message },
        { status: 500, headers: corsHeaders }
      );
    }

    if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
      return Response.json(
        { success: false, code: 'ORDER_NOT_CANCELLABLE', error: 'Order state changed concurrently before cancellation.' },
        { status: 409, headers: corsHeaders }
      );
    }

    return Response.json(
      {
        success: true,
        db_order_id: updatedRows[0].id,
        order_number: updatedRows[0].order_number,
        status: updatedRows[0].status,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[PayPal cancelOrder] Error:', err);
    return Response.json(
      { success: false, code: 'INTERNAL_ERROR', error: err.message || 'Error cancelling order.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

function validatePayPalCertUrl(certUrl, isProd) {
  if (!certUrl) return false;
  try {
    const parsed = new URL(certUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const isPayPalHost = host === 'api.paypal.com' || host.endsWith('.paypal.com');
    if (!isPayPalHost) return false;
    const isSandboxHost = host.includes('sandbox');
    if (isProd && isSandboxHost) return false;
    if (!isProd && !isSandboxHost) return false;
    return true;
  } catch {
    return false;
  }
}

async function resolveWebhookOrder(supabase, relatedOrderId, captureId) {
  if (relatedOrderId) {
    const byOrder = await findOrderByPayPalOrderId(supabase, relatedOrderId);
    if (byOrder) return byOrder;
  }
  if (captureId) {
    return findOrderByCaptureOrTxId(supabase, captureId);
  }
  return null;
}

async function handlePassiveRefundOrReversal({ supabase, pp, event, eventType, resource }) {
  const captureId =
    resource?.supplementary_data?.related_ids?.capture_id ||
    (eventType === 'PAYMENT.CAPTURE.REVERSED' ? resource?.id : null) ||
    ((resource?.links || []).find((l) => l.rel === 'up')?.href?.split('/captures/')?.[1]?.split('/')?.[0]) ||
    null;
  const relatedOrderId = resource?.supplementary_data?.related_ids?.order_id || null;
  const refundId = eventType === 'PAYMENT.CAPTURE.REFUNDED' ? (resource?.id || null) : null;

  const order = await resolveWebhookOrder(supabase, relatedOrderId, captureId);
  const amountVal = Number(resource?.amount?.value || 0);
  const curr = normalizePayPalCurrency(resource?.amount?.currency_code || '');
  const isReversal = eventType === 'PAYMENT.CAPTURE.REVERSED';

  if (order) {
    const prevRefunded = Number(order.refunded_amount) || 0;
    const settlementCap = Number(order.settlement_amount ?? order.captured_amount ?? order.display_amount ?? amountVal) || amountVal;
    const nextRefunded = Math.min(settlementCap, Number((prevRefunded + (Number.isFinite(amountVal) ? amountVal : 0)).toFixed(2)));
    const isFullRefund = settlementCap > 0 && nextRefunded >= settlementCap - 0.01;
    const nextPaymentStatus = isReversal ? 'REVERSED' : (isFullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED');
    const nextStatus = (isFullRefund || isReversal) ? 'refunded' : order.status;
    const nowIso = new Date().toISOString();

    await supabase
      .from('orders')
      .update({
        status: nextStatus,
        payment_status: nextPaymentStatus,
        payment_status_reason: resource?.status_details?.reason || eventType,
        refunded_amount: nextRefunded,
        refunded_at: nowIso,
        message: `${order.message || ''}\n[PayPal ${eventType}] ${curr} ${amountVal.toFixed(2)} (${refundId || captureId || event.id}) at ${nowIso}`,
        updated_at: nowIso,
      })
      .eq('id', order.id);
  }

  await safeRecordPaymentTransaction(supabase, {
    order_id: order?.id || null,
    gateway: 'paypal',
    environment: pp.env,
    transaction_type: isReversal ? 'reversal' : 'refund',
    paypal_order_id: relatedOrderId,
    paypal_capture_id: captureId,
    paypal_refund_id: refundId,
    amount: Number.isFinite(amountVal) ? amountVal : null,
    currency: curr || null,
    status: String(resource?.status || (isReversal ? 'REVERSED' : 'COMPLETED')).toUpperCase(),
    reason_code: eventType,
    raw_payload: event,
  });

  return order;
}

async function handlePassiveDispute({ supabase, pp, event, eventType, resource }) {
  const disputeId = resource?.dispute_id || resource?.id || null;
  const disputedTxns = Array.isArray(resource?.disputed_transactions) ? resource.disputed_transactions : [];
  const captureId = disputedTxns[0]?.seller_transaction_id || disputedTxns[0]?.buyer_transaction_id || null;
  const relatedOrderId = resource?.supplementary_data?.related_ids?.order_id || null;

  const order = await resolveWebhookOrder(supabase, relatedOrderId, captureId);
  const amountVal = Number(resource?.dispute_amount?.value || disputedTxns[0]?.gross_amount?.value || 0);
  const curr = normalizePayPalCurrency(resource?.dispute_amount?.currency_code || disputedTxns[0]?.gross_amount?.currency_code || '');
  const isResolved = eventType === 'CUSTOMER.DISPUTE.RESOLVED';
  const nextPaymentStatus = isResolved ? 'DISPUTE_RESOLVED' : 'DISPUTED';
  const reason = resource?.dispute_outcome?.outcome_code || resource?.reason || eventType;

  if (order) {
    const nowIso = new Date().toISOString();
    await supabase
      .from('orders')
      .update({
        payment_status: nextPaymentStatus,
        payment_status_reason: reason,
        message: `${order.message || ''}\n[PayPal ${eventType}] Dispute ${disputeId || 'N/A'} (${reason}) at ${nowIso}`,
        updated_at: nowIso,
      })
      .eq('id', order.id);
  }

  await safeRecordPaymentTransaction(supabase, {
    order_id: order?.id || null,
    gateway: 'paypal',
    environment: pp.env,
    transaction_type: 'dispute',
    paypal_order_id: relatedOrderId,
    paypal_capture_id: captureId,
    paypal_dispute_id: disputeId,
    amount: Number.isFinite(amountVal) && amountVal > 0 ? amountVal : null,
    currency: curr || null,
    status: String(resource?.status || nextPaymentStatus).toUpperCase(),
    reason_code: reason,
    raw_payload: event,
  });

  return order;
}

/**
 * POST /api/paypal/webhook
 * Fail-closed PayPal webhook receiver: validates headers/cert URL, verifies signature using raw JSON text,
 * deduplicates events by `event.id`, auto-captures `CHECKOUT.ORDER.APPROVED`, reconciles captures, and
 * passively syncs external refunds/reversals/disputes.
 */
export async function handleWebhook(request) {
  const pp = getPayPalConfig();

  // Fail closed when webhook secret/credentials are not configured
  if (!pp.webhookId || !pp.clientId || !pp.clientSecret) {
    return Response.json(
      { error: 'PayPal webhook verification is not configured on this server.' },
      { status: 503 }
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return Response.json({ error: 'Database service role is not configured.' }, { status: 503 });
  }

  const authAlgo = (request.headers.get('paypal-auth-algo') || '').trim();
  const certUrl = (request.headers.get('paypal-cert-url') || '').trim();
  const transmissionId = (request.headers.get('paypal-transmission-id') || '').trim();
  const transmissionSig = (request.headers.get('paypal-transmission-sig') || '').trim();
  const transmissionTime = (request.headers.get('paypal-transmission-time') || '').trim();

  if (!authAlgo || !certUrl || !transmissionId || !transmissionSig || !transmissionTime) {
    return Response.json(
      { error: 'Missing required PayPal webhook signature headers.' },
      { status: 401 }
    );
  }

  if (!validatePayPalCertUrl(certUrl, pp.isProd)) {
    return Response.json(
      { error: 'Invalid or cross-environment PayPal webhook cert URL.' },
      { status: 401 }
    );
  }

  const rawBody = (await request.text()).trim();
  if (!rawBody) {
    return Response.json({ error: 'Empty webhook payload.' }, { status: 400 });
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: 'Invalid webhook JSON payload.' }, { status: 400 });
  }

  if (!event || typeof event !== 'object' || !event.id || !event.event_type) {
    return Response.json({ error: 'Malformed PayPal webhook event.' }, { status: 400 });
  }

  // Embed exact rawBody text verbatim inside verify-webhook-signature so PayPal signature check matches bytes/key-order
  const verifyPayloadText = `{"auth_algo":${JSON.stringify(authAlgo)},"cert_url":${JSON.stringify(certUrl)},"transmission_id":${JSON.stringify(transmissionId)},"transmission_sig":${JSON.stringify(transmissionSig)},"transmission_time":${JSON.stringify(transmissionTime)},"webhook_id":${JSON.stringify(pp.webhookId)},"webhook_event":${rawBody}}`;

  try {
    const verifyRes = await paypalFetch(pp, '/v1/notifications/verify-webhook-signature', {
      method: 'POST',
      body: verifyPayloadText,
    });
    const verifyData = await parseJsonSafe(verifyRes);

    if (!verifyRes.ok || verifyData?.verification_status !== 'SUCCESS') {
      console.warn('[PayPal Webhook] Invalid signature:', verifyData?.verification_status || verifyRes.status);
      return Response.json({ error: 'Invalid PayPal webhook signature.' }, { status: 401 });
    }
  } catch (err) {
    console.error('[PayPal Webhook] Signature verification failure:', err);
    return Response.json({ error: 'Failed to verify PayPal webhook signature.' }, { status: 500 });
  }

  const eventId = String(event.id).trim();
  const eventType = String(event.event_type).trim().toUpperCase();
  const resource = event.resource || {};
  const relatedOrderId =
    resource?.supplementary_data?.related_ids?.order_id ||
    (eventType.startsWith('CHECKOUT.ORDER.') ? resource?.id : null) ||
    null;
  const captureId =
    (eventType.startsWith('PAYMENT.CAPTURE.') ? resource?.id : null) ||
    resource?.purchase_units?.[0]?.payments?.captures?.[0]?.id ||
    null;

  // Dedupe via isolate Set + persisted `paypal_webhook_events` table
  if (recentWebhookEventIds.has(eventId)) {
    return Response.json({ received: true, duplicate: true }, { status: 200 });
  }

  let webhookLogInserted = false;
  try {
    const { error: logErr } = await supabase.from('paypal_webhook_events').insert({
      paypal_event_id: eventId,
      event_type: eventType,
      resource_type: event.resource_type || null,
      resource_id: resource?.id || resource?.dispute_id || null,
      paypal_order_id: relatedOrderId,
      paypal_capture_id: captureId,
      environment: pp.env,
      transmission_id: transmissionId,
      transmission_time: transmissionTime,
      verification_status: 'SUCCESS',
      processing_status: 'processing',
      payload: event,
    });

    if (logErr) {
      const msg = String(logErr.message || '').toLowerCase();
      if (logErr.code === '23505' || msg.includes('duplicate') || msg.includes('unique')) {
        recentWebhookEventIds.add(eventId);
        return Response.json({ received: true, duplicate: true }, { status: 200 });
      }
      // If table doesn't exist in partial/mock DB, continue using isolate dedupe
    } else {
      webhookLogInserted = true;
    }
  } catch {
    // Non-fatal webhook audit insert failure
  }

  const markWebhookStatus = async (processingStatus, processingError = null, linkedOrderId = null) => {
    recentWebhookEventIds.add(eventId);
    if (recentWebhookEventIds.size > 1000) {
      const oldest = recentWebhookEventIds.values().next().value;
      recentWebhookEventIds.delete(oldest);
    }
    if (!webhookLogInserted) return;
    try {
      await supabase
        .from('paypal_webhook_events')
        .update({
          processing_status: processingStatus,
          processing_error: processingError,
          ...(linkedOrderId ? { order_id: linkedOrderId } : {}),
          processed_at: new Date().toISOString(),
        })
        .eq('paypal_event_id', eventId);
    } catch {
      // Non-fatal
    }
  };

  try {
    if (eventType === 'CHECKOUT.ORDER.APPROVED') {
      if (!isValidPayPalId(relatedOrderId)) {
        await markWebhookStatus('ignored', 'missing_order_id');
        return Response.json({ received: true, ignored: true }, { status: 200 });
      }
      const order = await findOrderByPayPalOrderId(supabase, relatedOrderId);
      if (order && String(order.status || '').toLowerCase() === 'paid') {
        await markWebhookStatus('processed', null, order.id);
        return Response.json({ received: true, already_paid: true }, { status: 200 });
      }

      const capReqId = crypto.randomUUID();
      let ppRes = await paypalFetch(pp, `/v2/checkout/orders/${encodeURIComponent(relatedOrderId)}/capture`, {
        method: 'POST',
        requestId: capReqId,
        body: JSON.stringify({}),
      });
      let ppData = await parseJsonSafe(ppRes);
      if (!ppRes.ok) {
        const issue = String(ppData?.details?.[0]?.issue || ppData?.name || '').toUpperCase();
        if (issue === 'ORDER_ALREADY_CAPTURED') {
          ppRes = await paypalFetch(pp, `/v2/checkout/orders/${encodeURIComponent(relatedOrderId)}`, { method: 'GET' });
          ppData = await parseJsonSafe(ppRes);
        } else {
          await markWebhookStatus('failed', issue || 'AUTO_CAPTURE_FAILED', order?.id || null);
          return Response.json({ received: true, capture_error: issue || 'failed' }, { status: 200 });
        }
      }

      const res = await finalizeCapturedOrder({
        supabase,
        pp,
        paypalOrderId: relatedOrderId,
        ppData,
        source: 'WebhookApprovedCapture',
        rawPayload: event,
      });
      await markWebhookStatus(res.ok ? 'processed' : 'failed', res.ok ? null : res.error, res.order_id || order?.id || null);
      return Response.json({ received: true, processed: res.ok }, { status: 200 });
    }

    if (eventType === 'PAYMENT.CAPTURE.COMPLETED') {
      if (!relatedOrderId) {
        await markWebhookStatus('ignored', 'missing_related_order_id');
        return Response.json({ received: true, ignored: true }, { status: 200 });
      }

      let orderPayload = null;
      try {
        const ppRes = await paypalFetch(pp, `/v2/checkout/orders/${encodeURIComponent(relatedOrderId)}`, { method: 'GET' });
        if (ppRes.ok) {
          orderPayload = await parseJsonSafe(ppRes);
        }
      } catch {
        // Fallback to normalized capture payload below
      }

      if (!orderPayload?.purchase_units?.[0]?.payments?.captures?.[0]) {
        orderPayload = {
          id: relatedOrderId,
          status: 'COMPLETED',
          purchase_units: [{ payments: { captures: [resource] } }],
        };
      }

      const res = await finalizeCapturedOrder({
        supabase,
        pp,
        paypalOrderId: relatedOrderId,
        ppData: orderPayload,
        source: 'WebhookCapture',
        rawPayload: event,
      });
      await markWebhookStatus(res.ok ? 'processed' : 'failed', res.ok ? null : res.error, res.order_id || null);
      return Response.json({ received: true, processed: res.ok }, { status: 200 });
    }

    if (eventType === 'PAYMENT.CAPTURE.PENDING') {
      if (relatedOrderId) {
        const res = await finalizeCapturedOrder({
          supabase,
          pp,
          paypalOrderId: relatedOrderId,
          ppData: { id: relatedOrderId, status: 'PENDING', purchase_units: [{ payments: { captures: [resource] } }] },
          source: 'WebhookPending',
          rawPayload: event,
        });
        await markWebhookStatus('processed', null, res.order_id || null);
      } else {
        await markWebhookStatus('ignored', 'missing_related_order_id');
      }
      return Response.json({ received: true }, { status: 200 });
    }

    if (eventType === 'PAYMENT.CAPTURE.DENIED' || eventType === 'PAYMENT.CAPTURE.DECLINED') {
      const order = await resolveWebhookOrder(supabase, relatedOrderId, captureId);
      const statusLabel = eventType.endsWith('DENIED') ? 'DENIED' : 'DECLINED';
      if (order && ['pending_payment', 'payment_pending'].includes(String(order.status || '').toLowerCase())) {
        await supabase
          .from('orders')
          .update({
            status: 'payment_failed',
            payment_status: statusLabel,
            payment_status_reason: resource?.status_details?.reason || statusLabel,
            updated_at: new Date().toISOString(),
          })
          .eq('id', order.id)
          .in('status', ['pending_payment', 'payment_pending']);
      }
      if (order) {
        await safeRecordPaymentTransaction(supabase, {
          order_id: order.id,
          gateway: 'paypal',
          environment: pp.env,
          transaction_type: 'capture',
          paypal_order_id: relatedOrderId,
          paypal_capture_id: captureId,
          amount: resource?.amount?.value != null ? Number(resource.amount.value) : null,
          currency: normalizePayPalCurrency(resource?.amount?.currency_code || ''),
          status: statusLabel,
          reason_code: resource?.status_details?.reason || statusLabel,
          raw_payload: event,
        });
      }
      await markWebhookStatus('processed', null, order?.id || null);
      return Response.json({ received: true }, { status: 200 });
    }

    if (eventType === 'PAYMENT.CAPTURE.REFUNDED' || eventType === 'PAYMENT.CAPTURE.REVERSED') {
      const order = await handlePassiveRefundOrReversal({ supabase, pp, event, eventType, resource });
      await markWebhookStatus('processed', null, order?.id || null);
      return Response.json({ received: true }, { status: 200 });
    }

    if (eventType === 'CUSTOMER.DISPUTE.CREATED' || eventType === 'CUSTOMER.DISPUTE.RESOLVED') {
      const order = await handlePassiveDispute({ supabase, pp, event, eventType, resource });
      await markWebhookStatus('processed', null, order?.id || null);
      return Response.json({ received: true }, { status: 200 });
    }

    await markWebhookStatus('ignored');
    return Response.json({ received: true, ignored: true }, { status: 200 });
  } catch (err) {
    console.error('[PayPal Webhook] Processing error:', err);
    await markWebhookStatus('failed', err.message || 'Unhandled webhook error');
    return Response.json({ error: err.message || 'Webhook processing error' }, { status: 500 });
  }
}
