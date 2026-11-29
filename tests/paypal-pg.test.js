/**
 * @file tests/paypal-pg.test.js
 * @description Automated Verification Suite for Weave365 Hardened PayPal PG + Domestic Dropshipper Flows.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PAYPAL_SUPPORTED_CURRENCIES,
  PAYPAL_ZERO_DECIMAL_CURRENCIES,
  isPayPalCurrencySupported,
  isPayPalZeroDecimalCurrency,
  toPayPalMinorUnits,
  fromPayPalMinorUnits,
  formatPayPalAmount,
} from '../src/constants/paypal.js';
import { formatCurrency, roundCurrency } from '../src/services/pricingService.js';
import * as paypalHandler from '../app/api/[[...route]]/paypalHandler.js';
import * as cashfreeHandler from '../app/api/[[...route]]/cashfreeHandler.js';
import * as phonepeHandler from '../app/api/[[...route]]/phonepeHandler.js';
import * as bankTransferHandler from '../app/api/[[...route]]/bankTransferHandler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const COUPON_ID = '33333333-3333-4333-8333-333333333333';

const SAMPLE_CATALOG = [
  {
    id: 'prod-silk-01',
    title: 'Katan Banarasi Silk Saree',
    retail_price: 5000,
    reseller_price: 4500,
    wholesale_price: 4000,
    min_wholesale_qty: 3,
    weight_grams: 800,
    variants: [
      { code: 'KAT-RED-01', color: 'Crimson Red', stock: 25, weight_grams: 800 },
    ],
  },
];

const SAMPLE_COUNTRIES = [
  { code: 'IN', name: 'India', currency: 'INR', currency_symbol: '₹', markup_percent: 0, shipping_rate: 80, shipping_unit: 'kg', enabled: true },
  { code: 'US', name: 'United States', currency: 'USD', currency_symbol: '$', markup_percent: 20, shipping_rate: 1200, shipping_unit: 'kg', enabled: true },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP', currency_symbol: '£', markup_percent: 25, shipping_rate: 1400, shipping_unit: 'kg', enabled: true },
  { code: 'AE', name: 'United Arab Emirates', currency: 'AED', currency_symbol: 'AED ', markup_percent: 15, shipping_rate: 900, shipping_unit: 'kg', enabled: true },
  { code: 'HU', name: 'Hungary', currency: 'HUF', currency_symbol: 'Ft', markup_percent: 10, shipping_rate: 1100, shipping_unit: 'kg', enabled: true },
  { code: 'DISABLED_XX'.slice(0, 2), name: 'Disabled Land', currency: 'EUR', currency_symbol: '€', markup_percent: 10, shipping_rate: 1000, shipping_unit: 'kg', enabled: false },
];

const SAMPLE_RATES = {
  INR: 1,
  USD: 0.012,
  GBP: 0.0095,
  EUR: 0.011,
  AED: 0.044,
  HUF: 4.5,
  TWD: 0.39,
  JPY: 1.85,
};

function createMockSupabase({ withConfirmRpc = true } = {}) {
  const db = {
    orders: [],
    coupons: [
      {
        id: COUPON_ID,
        code: 'WELCOME10',
        is_active: true,
        discount_type: 'percentage',
        discount_value: 10,
        max_discount_amount: 5000,
        min_order_amount: 1000,
        times_used: 0,
        usage_limit: 5,
        per_user_limit: 1,
        expires_at: new Date(Date.now() + 86400_000).toISOString(),
      },
      {
        id: '44444444-4444-4444-8444-444444444444',
        code: 'EXPIRED50',
        is_active: true,
        discount_type: 'percentage',
        discount_value: 50,
        times_used: 0,
        usage_limit: 10,
        per_user_limit: 1,
        expires_at: '2020-01-01T00:00:00.000Z',
      },
    ],
    coupon_usages: [],
    country_pricing_configs: [...SAMPLE_COUNTRIES],
    sheet_data: [],
    paypal_webhook_events: [],
    payment_transactions: [],
    vendor_product_stock: [],
    seller_products: [],
    buyer_profiles: [],
    reseller_stores: [],
  };

  let idSeq = 1;
  const nextUuid = () => {
    const suffix = String(idSeq++).padStart(12, '0');
    return `aaaaaaaa-aaaa-4aaa-8aaa-${suffix}`;
  };

  function matchFilters(row, filters) {
    return filters.every((f) => {
      const val = row[f.col];
      if (f.op === 'eq') return val === f.val;
      if (f.op === 'neq') return val !== f.val;
      if (f.op === 'in') return Array.isArray(f.val) && f.val.includes(val);
      if (f.op === 'ilike') return String(val || '').toLowerCase() === String(f.val || '').replace(/%/g, '').toLowerCase();
      if (f.op === 'gt') return String(val || '') > String(f.val || '');
      if (f.op === 'lt') return String(val || '') < String(f.val || '');
      if (f.op === 'or') {
        const parts = String(f.val || '').split(',');
        return parts.some((expr) => {
          const [col, op, ...rest] = expr.split('.');
          const target = rest.join('.');
          if (op === 'eq') return String(row[col] || '') === target;
          if (op === 'ilike') return String(row[col] || '').toLowerCase().includes(target.replace(/%/g, '').toLowerCase());
          return false;
        });
      }
      return true;
    });
  }

  function makeQuery(table) {
    const state = {
      table,
      op: 'select',
      payload: null,
      filters: [],
      orderBy: null,
      limitCount: null,
      countExact: false,
    };

    const execute = async () => {
      const rows = db[state.table] || [];
      if (state.op === 'insert') {
        const items = Array.isArray(state.payload) ? state.payload : [state.payload];
        const inserted = [];
        for (const item of items) {
          if (state.table === 'paypal_webhook_events') {
            if (rows.some((r) => r.paypal_event_id === item.paypal_event_id)) {
              return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
            }
          }
          if (state.table === 'coupon_usages' && item.coupon_id && item.order_id) {
            if (rows.some((r) => r.coupon_id === item.coupon_id && r.order_id === item.order_id)) {
              return { data: null, error: { code: '23505', message: 'duplicate key coupon_usages_coupon_order_uq' } };
            }
          }
          const copy = {
            id: item.id || nextUuid(),
            created_at: item.created_at || new Date().toISOString(),
            ...structuredClone(item),
          };
          rows.push(copy);
          inserted.push(structuredClone(copy));
        }
        return { data: inserted, error: null };
      }

      const matching = rows.filter((r) => matchFilters(r, state.filters));

      if (state.op === 'update') {
        const updated = [];
        for (const row of matching) {
          Object.assign(row, structuredClone(state.payload));
          updated.push(structuredClone(row));
        }
        return { data: updated, error: null };
      }

      if (state.op === 'delete') {
        const remaining = rows.filter((r) => !matching.includes(r));
        db[state.table] = remaining;
        return { data: matching.map((r) => structuredClone(r)), error: null };
      }

      let out = matching.map((r) => structuredClone(r));
      if (state.orderBy) {
        out.sort((a, b) => {
          const av = String(a[state.orderBy.col] || '');
          const bv = String(b[state.orderBy.col] || '');
          return state.orderBy.ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (typeof state.limitCount === 'number') {
        out = out.slice(0, state.limitCount);
      }
      return { data: out, error: null, ...(state.countExact ? { count: matching.length } : {}) };
    };

    const builder = {
      select(_cols = '*', opts = {}) {
        if (state.op === 'select') state.op = 'select';
        if (opts?.count === 'exact') state.countExact = true;
        return builder;
      },
      insert(payload) {
        state.op = 'insert';
        state.payload = payload;
        return builder;
      },
      update(payload) {
        state.op = 'update';
        state.payload = payload;
        return builder;
      },
      delete() {
        state.op = 'delete';
        return builder;
      },
      eq(col, val) {
        state.filters.push({ op: 'eq', col, val });
        return builder;
      },
      neq(col, val) {
        state.filters.push({ op: 'neq', col, val });
        return builder;
      },
      in(col, val) {
        state.filters.push({ op: 'in', col, val });
        return builder;
      },
      ilike(col, val) {
        state.filters.push({ op: 'ilike', col, val });
        return builder;
      },
      gt(col, val) {
        state.filters.push({ op: 'gt', col, val });
        return builder;
      },
      lt(col, val) {
        state.filters.push({ op: 'lt', col, val });
        return builder;
      },
      or(expr) {
        state.filters.push({ op: 'or', col: '_or', val: expr });
        return builder;
      },
      order(col, opts = {}) {
        state.orderBy = { col, ascending: opts.ascending !== false };
        return builder;
      },
      limit(n) {
        state.limitCount = n;
        return builder;
      },
      async single() {
        const res = await execute();
        if (res.error) return res;
        if (!res.data || res.data.length === 0) {
          return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
        }
        return { data: res.data[0], error: null };
      },
      async maybeSingle() {
        const res = await execute();
        if (res.error) return res;
        return { data: res.data?.[0] || null, error: null };
      },
      then(resolve, reject) {
        return execute().then(resolve, reject);
      },
    };
    return builder;
  }

  const client = {
    _db: db,
    auth: {
      async getUser(token) {
        if (token === 'valid-buyer-token') {
          return { data: { user: { id: USER_A, email: 'buyer@example.com' } }, error: null };
        }
        if (token === 'other-user-token') {
          return { data: { user: { id: USER_B, email: 'other@example.com' } }, error: null };
        }
        return { data: { user: null }, error: { message: 'Invalid JWT' } };
      },
    },
    from(table) {
      return makeQuery(table);
    },
    async rpc(fnName, params) {
      if (!withConfirmRpc) {
        return { data: null, error: { code: 'PGRST202', message: 'Could not find the function in schema cache' } };
      }
      if (fnName !== 'confirm_paypal_order_payment') {
        return { data: null, error: { code: 'PGRST202', message: `Unknown RPC ${fnName}` } };
      }

      const order = db.orders.find(
        (o) => o.paypal_order_id === params.p_paypal_order_id || o.cf_order_id === `PAYPAL_${params.p_paypal_order_id}`
      );
      if (!order) return { data: { ok: false, reason: 'order_not_found' }, error: null };

      if (order.pg_environment && String(order.pg_environment).toUpperCase() !== String(params.p_pg_environment).toUpperCase()) {
        return { data: { ok: false, reason: 'environment_mismatch' }, error: null };
      }

      const expectedCurr = order.settlement_currency || order.display_currency || order.currency;
      if (expectedCurr && String(expectedCurr).toUpperCase() !== String(params.p_captured_currency).toUpperCase()) {
        return { data: { ok: false, reason: 'currency_mismatch' }, error: null };
      }

      const expectedAmt = Number(order.settlement_amount ?? order.display_amount ?? order.total_amount);
      if (Math.abs(expectedAmt - Number(params.p_captured_amount)) > 0.01) {
        return { data: { ok: false, reason: 'amount_mismatch' }, error: null };
      }

      if (order.status === 'paid') {
        return {
          data: {
            ok: true,
            already_paid: true,
            should_send_email: false,
            order_id: order.id,
            order_number: order.order_number,
            status: 'paid',
            payment_status: 'COMPLETED',
            paypal_order_id: params.p_paypal_order_id,
            paypal_capture_id: order.paypal_capture_id || params.p_paypal_capture_id,
            settlement_currency: expectedCurr,
            settlement_amount: expectedAmt,
            display_currency: order.display_currency,
            display_amount: order.display_amount,
          },
          error: null,
        };
      }

      if (order.status !== 'pending_payment' && order.status !== 'payment_pending') {
        return { data: { ok: false, reason: 'invalid_order_status' }, error: null };
      }

      const nowIso = new Date().toISOString();
      const shouldEmail = !order.confirmation_email_sent_at;
      Object.assign(order, {
        status: 'paid',
        payment_method: 'paypal',
        payment_gateway: 'paypal',
        payment_status: 'COMPLETED',
        paypal_order_id: params.p_paypal_order_id,
        paypal_capture_id: params.p_paypal_capture_id,
        paypal_payer_id: params.p_paypal_payer_id,
        paypal_payer_email: params.p_paypal_payer_email,
        cf_payment_id: params.p_paypal_capture_id,
        captured_amount: params.p_captured_amount,
        captured_currency: params.p_captured_currency,
        paypal_fee_amount: params.p_fee_amount,
        paypal_net_amount: params.p_net_amount,
        paid_at: order.paid_at || nowIso,
        confirmation_email_sent_at: order.confirmation_email_sent_at || nowIso,
        updated_at: nowIso,
      });

      if (order.coupon_code) {
        const c = db.coupons.find((cp) => cp.code.toUpperCase() === order.coupon_code.toUpperCase());
        if (c && !db.coupon_usages.some((u) => u.coupon_id === c.id && u.order_id === order.id)) {
          db.coupon_usages.push({
            id: nextUuid(),
            coupon_id: c.id,
            order_id: order.id,
            order_number: order.order_number,
            currency: order.display_currency || 'INR',
          });
          c.times_used += 1;
        }
      }

      db.payment_transactions.push({
        id: nextUuid(),
        order_id: order.id,
        gateway: 'paypal',
        environment: params.p_pg_environment,
        transaction_type: 'capture',
        paypal_order_id: params.p_paypal_order_id,
        paypal_capture_id: params.p_paypal_capture_id,
        amount: params.p_captured_amount,
        currency: params.p_captured_currency,
        status: 'COMPLETED',
      });

      return {
        data: {
          ok: true,
          already_paid: false,
          should_send_email: shouldEmail,
          order_id: order.id,
          order_number: order.order_number,
          status: 'paid',
          payment_status: 'COMPLETED',
          paypal_order_id: params.p_paypal_order_id,
          paypal_capture_id: params.p_paypal_capture_id,
          settlement_currency: expectedCurr,
          settlement_amount: params.p_captured_amount,
          display_currency: order.display_currency,
          display_amount: order.display_amount,
        },
        error: null,
      };
    },
  };

  return client;
}

function buildValidInternationalPayload(overrides = {}) {
  return {
    email: 'buyer@example.com',
    delivery_details: {
      full_name: 'Alice Vance',
      phone_number: '+447911123456',
      address_line1: '221B Baker Street',
      city: 'London',
      state: 'Greater London',
      pincode: 'NW1 6XE',
      country_code: 'GB',
      country: 'United Kingdom',
      ...(overrides.delivery_details || {}),
    },
    items: overrides.items || [
      {
        product_id: 'prod-silk-01',
        variant_code: 'KAT-RED-01',
        quantity: 2,
        price: 1, // Deliberately tampered low price; server must ignore
      },
    ],
    total_amount: overrides.total_amount ?? 0.01, // Tampered total; server must recompute
    currency: overrides.currency ?? 'GBP',
    shipping_mode: overrides.shipping_mode || 'standard',
    shipping_speed: overrides.shipping_speed || 'standard',
    preferred_settlement_currency: overrides.preferred_settlement_currency || '',
    coupon_code: overrides.coupon_code || null,
    coupon_discount: overrides.coupon_discount ?? 9999,
    shipping_amount: overrides.shipping_amount ?? 0,
    ...(overrides.dropship_details ? { dropship_details: overrides.dropship_details } : {}),
    ...(overrides.user_id ? { user_id: overrides.user_id } : {}),
  };
}

function makeJsonReq(url, method, body, headers = {}) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}

describe('PayPal PG & Storefront Checkout Verification Suite', () => {
  const originalFetch = globalThis.fetch;
  const savedEnv = { ...process.env };
  let mockDb;
  let fetchCalls;

  beforeEach(() => {
    paypalHandler._clearPayPalCachesForTesting();
    mockDb = createMockSupabase();
    paypalHandler._setSupabaseAdminForTesting(mockDb);
    paypalHandler._setCatalogForTesting(SAMPLE_CATALOG);
    paypalHandler._setExchangeRatesForTesting(SAMPLE_RATES);
    cashfreeHandler._setSupabaseAdminForTesting(mockDb);
    cashfreeHandler._setCatalogForTesting(SAMPLE_CATALOG);
    cashfreeHandler._setExchangeRatesForTesting(SAMPLE_RATES);
    phonepeHandler._setSupabaseAdminForTesting(mockDb);
    phonepeHandler._setCatalogForTesting(SAMPLE_CATALOG);
    phonepeHandler._setExchangeRatesForTesting(SAMPLE_RATES);

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-secret';
    process.env.PAYPAL_ENVIRONMENT = 'SANDBOX';
    process.env.PAYPAL_CLIENT_ID = 'pp-client-id';
    process.env.PAYPAL_CLIENT_SECRET = 'pp-client-secret';
    process.env.PAYPAL_WEBHOOK_ID = 'WH-123456';
    process.env.PAYPAL_BN_CODE = 'Weave365_BN';
    process.env.CASHFREE_APP_ID = 'cf-app-id';
    process.env.CASHFREE_SECRET_KEY = 'cf-secret';
    process.env.PHONEPE_CLIENT_ID = 'pe-client-id';
    process.env.PHONEPE_CLIENT_SECRET = 'pe-client-secret';
    process.env.NEXT_PUBLIC_SITE_URL = 'https://www.weave365.com';

    fetchCalls = [];
    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      fetchCalls.push({ url: target, init });

      if (target.includes('/v1/oauth2/token')) {
        const bodyStr = String(init.body || '');
        if (bodyStr.includes('response_type=client_token')) {
          return Response.json({ access_token: 'browser-client-token-xyz', expires_in: 900 });
        }
        return Response.json({ access_token: 'oauth-token-1', expires_in: 3600 });
      }
      if (target.endsWith('/v2/checkout/orders') && init.method === 'POST') {
        const parsed = JSON.parse(init.body);
        const unit = parsed.purchase_units[0];
        return Response.json({
          id: 'PPORD12345678',
          status: 'CREATED',
          _echo_unit: unit,
          links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORD12345678' }],
        });
      }
      return Response.json({ ok: true });
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    paypalHandler._clearPayPalCachesForTesting();
    Object.keys(process.env).forEach((k) => {
      if (!(k in savedEnv)) delete process.env[k];
    });
    Object.assign(process.env, savedEnv);
  });

  it('validates 21 non-INR PayPal currencies and zero-decimal formatting (HUF, JPY, TWD)', () => {
    assert.equal(PAYPAL_SUPPORTED_CURRENCIES.size, 21);
    assert.equal(isPayPalCurrencySupported('INR'), false);
    assert.equal(isPayPalCurrencySupported('AED'), false);
    assert.equal(isPayPalCurrencySupported('USD'), true);
    assert.equal(isPayPalCurrencySupported('GBP'), true);
    assert.equal(isPayPalZeroDecimalCurrency('HUF'), true);
    assert.equal(isPayPalZeroDecimalCurrency('TWD'), true);
    assert.equal(isPayPalZeroDecimalCurrency('JPY'), true);
    assert.equal(isPayPalZeroDecimalCurrency('USD'), false);
    assert.equal(formatPayPalAmount(1234.6, 'HUF'), '1235');
    assert.equal(formatPayPalAmount(99.9, 'TWD'), '100');
    assert.equal(formatPayPalAmount(45.5, 'USD'), '45.50');
    assert.equal(toPayPalMinorUnits(45.5, 'USD'), 4550);
    assert.equal(fromPayPalMinorUnits(4550, 'USD'), 45.5);
    assert.equal(toPayPalMinorUnits(1235, 'HUF'), 1235);
    assert.equal(roundCurrency(4500.7, 'HUF'), 4501);
    assert.equal(roundCurrency(1200.4, 'TWD'), 1200);
    assert.equal(formatCurrency(4500.7, 'HUF').includes('.'), false);
    assert.equal(formatCurrency(1200.4, 'TWD').includes('.'), false);
  });

  it('rejects India, INR, Indian dropshippers, missing country_code, and disabled countries on PayPal', async () => {
    const resIn = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({ delivery_details: { country_code: 'IN', country: 'India' }, currency: 'INR' })
    ));
    assert.equal(resIn.status, 400);
    assert.equal((await resIn.json()).code, 'PAYPAL_DOMESTIC_NOT_SUPPORTED');

    const resInrCurr = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({ currency: 'INR' })
    ));
    assert.equal(resInrCurr.status, 400);
    assert.equal((await resInrCurr.json()).code, 'PAYPAL_DOMESTIC_NOT_SUPPORTED');

    const resInDropship = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({
        delivery_details: { country_code: 'US', country: 'United States' },
        currency: 'USD',
        shipping_mode: 'dropship',
        dropship_details: { sender_country: 'India', sender_name: 'Jaipur Reseller', sender_phone: '9876543210' },
      })
    ));
    assert.equal(resInDropship.status, 400);
    assert.equal((await resInDropship.json()).code, 'PAYPAL_DOMESTIC_NOT_SUPPORTED');

    const resMissingCountry = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      {
        email: 'x@example.com',
        delivery_details: { full_name: 'No Country', phone_number: '+14155551234', address_line1: '1 Main', city: 'NY', state: 'NY', pincode: '10001' },
        items: [{ product_id: 'prod-silk-01', variant_code: 'KAT-RED-01', quantity: 1 }],
      }
    ));
    assert.equal(resMissingCountry.status, 400);
    assert.equal((await resMissingCountry.json()).code, 'INVALID_COUNTRY_CODE');

    const resDisabled = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({ delivery_details: { country_code: 'DI' }, currency: 'EUR' })
    ));
    assert.equal(resDisabled.status, 400);
    assert.equal((await resDisabled.json()).code, 'COUNTRY_DISABLED');
  });

  it('recomputes server-authoritative pricing (catalog, markup, weight/expedited shipping, coupon), supports Local vs USD & fallback', async () => {
    // Expected GB calculation for 2 x prod-silk-01 (reseller_price=4500, 25% markup -> 5625 INR/pc, 1600g => 1.6kg * 1400 = 2240 INR std shipping; expedited adds ceil(1.6)*150 = 300 INR)
    // Subtotal INR = 11250 -> GBP (0.0095): round(4500*1.25*0.0095)=53.44 per piece? calculateLocalizedHybridCartTotals converts markedUp unit: 5625 * 0.0095 = 53.44 -> 106.88
    // Shipping: 2240 INR * 0.0095 = 21.28 + 300 * 0.0095 = 2.85 -> 24.13
    // Coupon WELCOME10 (10% of 106.88) = 10.69 -> Total GBP = 106.88 - 10.69 + 24.13 = 120.32
    const resLocal = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({
        coupon_code: 'WELCOME10',
        shipping_speed: 'expedited',
        preferred_settlement_currency: 'LOCAL',
        user_id: USER_B, // Must be ignored in favor of Bearer token USER_A
      }),
      { Authorization: 'Bearer valid-buyer-token' }
    ));

    assert.equal(resLocal.status, 200);
    const localData = await resLocal.json();
    assert.equal(localData.success, true);
    assert.equal(localData.settlement_currency, 'GBP');
    assert.equal(localData.converted_to_usd, false);
    assert.ok(localData.settlement_amount > 100, 'Tampered $0.01 must be ignored by server pricing');
    assert.deepEqual(localData.available_settlement_currencies, ['GBP', 'USD']);

    const orderCall = fetchCalls.find((c) => c.url.endsWith('/v2/checkout/orders'));
    assert.equal(orderCall.init.headers['PayPal-Partner-Attribution-Id'], 'Weave365_BN');
    assert.match(orderCall.init.headers['PayPal-Request-Id'], /^[0-9a-f-]{36}$/i);
    const sentBody = JSON.parse(orderCall.init.body);
    assert.equal(sentBody.intent, 'CAPTURE');
    assert.equal(sentBody.payment_source.paypal.experience_context.shipping_preference, 'NO_SHIPPING');
    assert.equal(sentBody.purchase_units[0].amount.currency_code, 'GBP');
    assert.equal(Number(sentBody.purchase_units[0].amount.value), localData.settlement_amount);
    assert.equal(sentBody.purchase_units[0].invoice_id, localData.order_number);
    assert.equal(sentBody.purchase_units[0].custom_id, localData.db_order_id);

    const savedOrder = mockDb._db.orders[0];
    assert.equal(savedOrder.user_id, USER_A); // Forged USER_B rejected
    assert.equal(savedOrder.dropship_recipient_phone, '+447911123456'); // Untruncated international phone

    // Same GB cart with explicit USD opt-in
    const resUsdOpt = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({
        preferred_settlement_currency: 'USD',
      })
    ));
    assert.equal(resUsdOpt.status, 200);
    const usdOptData = await resUsdOpt.json();
    assert.equal(usdOptData.settlement_currency, 'USD');
    assert.equal(usdOptData.converted_to_usd, true);
    assert.equal(usdOptData.display_currency, 'GBP');

    // Unsupported currency AE (AED) -> automatic USD fallback
    const resAed = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({
        delivery_details: { country_code: 'AE', country: 'United Arab Emirates' },
        currency: 'AED',
      })
    ));
    assert.equal(resAed.status, 200);
    const aedData = await resAed.json();
    assert.equal(aedData.display_currency, 'AED');
    assert.equal(aedData.settlement_currency, 'USD');
    assert.equal(aedData.converted_to_usd, true);
    assert.deepEqual(aedData.available_settlement_currencies, ['USD']);

    // Zero-decimal HUF -> integer PayPal amount without decimals
    const resHuf = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({
        delivery_details: { country_code: 'HU', country: 'Hungary' },
        currency: 'HUF',
        preferred_settlement_currency: 'LOCAL',
      })
    ));
    assert.equal(resHuf.status, 200);
    const hufData = await resHuf.json();
    assert.equal(hufData.settlement_currency, 'HUF');
    assert.match(hufData.formatted_settlement_amount, /^\d+$/);
  });

  it('rejects missing SUPABASE_SERVICE_ROLE_KEY without falling back to anon key and validates expired coupons/stock', async () => {
    // Expired coupon
    const resExpiredCoupon = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({ coupon_code: 'EXPIRED50' })
    ));
    assert.equal(resExpiredCoupon.status, 400);
    assert.equal((await resExpiredCoupon.json()).code, 'EXPIRED_COUPON');

    // Over-stock quantity
    const resOverStock = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({
        items: [{ product_id: 'prod-silk-01', variant_code: 'KAT-RED-01', quantity: 99 }],
      })
    ));
    assert.equal(resOverStock.status, 400);
    assert.equal((await resOverStock.json()).code, 'INSUFFICIENT_STOCK');

    // Missing service role key fail-closed check
    paypalHandler._setSupabaseAdminForTesting(null);
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-should-never-be-used';
    const resNoKey = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload()
    ));
    assert.equal(resNoKey.status, 503);
    assert.equal((await resNoKey.json()).code, 'SERVER_MISCONFIGURED');
  });

  it('generates browser client-token via route GET/POST and respects domain allowlist, OAuth 401 refresh, and 5xx retries', async () => {
    let oauthCount = 0;
    let createAttempts = 0;

    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      fetchCalls.push({ url: target, init });

      if (target.includes('/v1/oauth2/token')) {
        const bodyStr = String(init.body || '');
        if (bodyStr.includes('response_type=client_token')) {
          return Response.json({ access_token: 'ct-sdk-token', expires_in: 900 });
        }
        oauthCount += 1;
        return Response.json({ access_token: `oauth-tok-${oauthCount}`, expires_in: 3600 });
      }
      if (target.endsWith('/v2/checkout/orders') && init.method === 'POST') {
        createAttempts += 1;
        if (createAttempts === 1) {
          return new Response(JSON.stringify({ message: 'Expired token' }), { status: 401 });
        }
        if (createAttempts === 2) {
          return new Response(JSON.stringify({ message: 'Temporary error' }), { status: 503 });
        }
        // Simulate SDK response WITHOUT approve link
        return Response.json({ id: 'PPSDK00012345', status: 'CREATED', links: [] });
      }
      return Response.json({ ok: true });
    };

    const routeSrc = await fs.readFile(path.join(__dirname, '..', 'app', 'api', '[[...route]]', 'route.js'), 'utf8');
    assert.ok(routeSrc.includes("routeKey === 'paypal/client-token'"), 'route.js must expose paypal/client-token');
    assert.ok(routeSrc.includes("routeKey === 'paypal/order-status'"), 'route.js must expose paypal/order-status');
    assert.ok(routeSrc.includes("routeKey === 'paypal/create-order'"), 'route.js must expose paypal/create-order');
    assert.ok(routeSrc.includes("routeKey === 'paypal/capture-order'"), 'route.js must expose paypal/capture-order');
    assert.ok(routeSrc.includes("routeKey === 'paypal/cancel-order'"), 'route.js must expose paypal/cancel-order');
    assert.ok(routeSrc.includes("routeKey === 'paypal/webhook'"), 'route.js must expose paypal/webhook');

    const ctRes = await paypalHandler.handleClientToken(
      new Request('https://www.weave365.com/api/paypal/client-token?domain=evil.attacker.com', {
        headers: { Origin: 'https://www.weave365.com' },
      })
    );
    assert.equal(ctRes.status, 200);
    const ctJson = await ctRes.json();
    assert.equal(ctJson.success, true);
    assert.equal(ctJson.client_token, 'ct-sdk-token');
    const ctFetch = fetchCalls.find((c) => String(c.init.body || '').includes('response_type=client_token'));
    assert.ok(!String(ctFetch.init.body).includes('evil.attacker.com'), 'Untrusted domain must never reach PayPal');
    assert.ok(String(ctFetch.init.body).includes('www.weave365.com'));

    // Localhost dev origin must omit domains[] (PayPal rejects domains[]=localhost with 401 invalid_domain)
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      const localCtRes = await paypalHandler.handleClientToken(
        new Request('http://localhost:3000/api/paypal/client-token?domain=localhost', {
          headers: { Origin: 'http://localhost:3000' },
        })
      );
      assert.equal(localCtRes.status, 200);
      const localCtFetch = fetchCalls.filter((c) => String(c.init.body || '').includes('response_type=client_token')).pop();
      assert.ok(!String(localCtFetch.init.body).includes('domains'), 'localhost must not send domains[] to PayPal');
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }

    const orderRes = await paypalHandler.handleCreateOrder(
      makeJsonReq('https://www.weave365.com/api/paypal/create-order', 'POST', buildValidInternationalPayload())
    );
    assert.equal(orderRes.status, 200);
    const orderData = await orderRes.json();
    assert.equal(orderData.paypal_order_id, 'PPSDK00012345');
    assert.equal(orderData.approve_url, null);
    assert.equal(createAttempts, 3);
    assert.equal(oauthCount, 2); // Refreshed once after 401

    const orderPosts = fetchCalls.filter((c) => c.url.endsWith('/v2/checkout/orders'));
    assert.equal(
      orderPosts[1].init.headers['PayPal-Request-Id'],
      orderPosts[2].init.headers['PayPal-Request-Id'],
      'Retries must preserve identical PayPal-Request-Id'
    );
  });

  it('captures COMPLETED payments idempotently, rejects mismatched amount, handles PENDING and structured 422 issues', async () => {
    const createRes = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({ coupon_code: 'WELCOME10' })
    ));
    const created = await createRes.json();

    // 1. Structured 422 INSTRUMENT_DECLINED + distinct PayPal-Request-Id across separate retries (while 5xx retries within one attempt reuse the same ID)
    const firstAttemptReqIds = [];
    let firstAttemptTries = 0;
    globalThis.fetch = async (url, init = {}) => {
      if (String(url).includes('/v1/oauth2/token')) return Response.json({ access_token: 'tok', expires_in: 3600 });
      firstAttemptReqIds.push(init.headers['PayPal-Request-Id']);
      firstAttemptTries += 1;
      if (firstAttemptTries === 1) {
        return new Response(JSON.stringify({ message: 'Transient 503' }), { status: 503 });
      }
      return new Response(
        JSON.stringify({ details: [{ issue: 'INSTRUMENT_DECLINED', description: 'Card declined' }] }),
        { status: 422 }
      );
    };
    const decRes = await paypalHandler.handleCaptureOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/capture-order',
      'POST',
      { paypal_order_id: created.paypal_order_id, db_order_id: created.db_order_id }
    ));
    assert.equal(decRes.status, 422);
    const decJson = await decRes.json();
    assert.equal(decJson.issue, 'INSTRUMENT_DECLINED');
    assert.equal(decJson.retryable, true);
    assert.equal(firstAttemptReqIds.length, 2);
    assert.match(firstAttemptReqIds[0], /^[0-9a-f-]{36}$/i);
    assert.equal(
      firstAttemptReqIds[0],
      firstAttemptReqIds[1],
      'Internal 5xx retry within one handleCaptureOrder call must reuse PayPal-Request-Id'
    );

    // 2. Structured 422 PAYER_ACTION_REQUIRED with payer_action_url (must send a NEW PayPal-Request-Id)
    let secondAttemptReqId = '';
    globalThis.fetch = async (url, init = {}) => {
      if (String(url).includes('/v1/oauth2/token')) return Response.json({ access_token: 'tok', expires_in: 3600 });
      secondAttemptReqId = init.headers['PayPal-Request-Id'];
      return new Response(
        JSON.stringify({
          details: [{ issue: 'PAYER_ACTION_REQUIRED' }],
          links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/3ds-challenge' }],
        }),
        { status: 422 }
      );
    };
    const actionRes = await paypalHandler.handleCaptureOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/capture-order',
      'POST',
      { paypal_order_id: created.paypal_order_id }
    ));
    assert.equal(actionRes.status, 422);
    assert.equal((await actionRes.json()).payer_action_url, 'https://www.sandbox.paypal.com/3ds-challenge');
    assert.match(secondAttemptReqId, /^[0-9a-f-]{36}$/i);
    assert.notEqual(
      secondAttemptReqId,
      firstAttemptReqIds[0],
      'Consecutive handleCaptureOrder retry after 422 must generate a fresh PayPal-Request-Id'
    );

    // 3. PENDING capture -> order becomes payment_pending (is_paid: false, is_pending: true)
    globalThis.fetch = async (url) => {
      if (String(url).includes('/v1/oauth2/token')) return Response.json({ access_token: 'tok', expires_in: 3600 });
      return Response.json({
        id: created.paypal_order_id,
        status: 'COMPLETED',
        purchase_units: [{
          payments: {
            captures: [{
              id: 'CAP-PEND-1',
              status: 'PENDING',
              status_details: { reason: 'ECHECK' },
              amount: { currency_code: created.settlement_currency, value: created.formatted_settlement_amount },
            }],
          },
        }],
      });
    };
    const pendRes = await paypalHandler.handleCaptureOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/capture-order',
      'POST',
      { paypal_order_id: created.paypal_order_id }
    ));
    assert.equal(pendRes.status, 200);
    const pendJson = await pendRes.json();
    assert.equal(pendJson.is_paid, false);
    assert.equal(pendJson.is_pending, true);
    assert.equal(mockDb._db.orders[0].status, 'payment_pending');

    // 4. Amount mismatch -> 409 rejection, never marks paid
    globalThis.fetch = async (url) => {
      if (String(url).includes('/v1/oauth2/token')) return Response.json({ access_token: 'tok', expires_in: 3600 });
      return Response.json({
        id: created.paypal_order_id,
        status: 'COMPLETED',
        purchase_units: [{
          payments: {
            captures: [{
              id: 'CAP-BAD-1',
              status: 'COMPLETED',
              amount: { currency_code: created.settlement_currency, value: '1.00' },
            }],
          },
        }],
      });
    };
    const badAmtRes = await paypalHandler.handleCaptureOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/capture-order',
      'POST',
      { paypal_order_id: created.paypal_order_id }
    ));
    assert.equal(badAmtRes.status, 409);
    assert.equal(mockDb._db.orders[0].status, 'payment_pending');

    // 5. Valid COMPLETED capture -> marks paid & increments coupon ONCE even if called twice
    globalThis.fetch = async (url) => {
      if (String(url).includes('/v1/oauth2/token')) return Response.json({ access_token: 'tok', expires_in: 3600 });
      return Response.json({
        id: created.paypal_order_id,
        status: 'COMPLETED',
        payer: { payer_id: 'PAYER1', email_address: 'payer@paypal.test' },
        purchase_units: [{
          payments: {
            captures: [{
              id: 'CAP-OK-1',
              status: 'COMPLETED',
              amount: { currency_code: created.settlement_currency, value: created.formatted_settlement_amount },
              seller_receivable_breakdown: {
                paypal_fee: { value: '3.50' },
                net_amount: { value: '100.00' },
              },
            }],
          },
        }],
      });
    };
    const okRes = await paypalHandler.handleCaptureOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/capture-order',
      'POST',
      { paypal_order_id: created.paypal_order_id }
    ));
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.is_paid, true);
    assert.equal(okJson.already_paid, false);
    assert.equal(mockDb._db.coupons[0].times_used, 1);

    const repeatRes = await paypalHandler.handleCaptureOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/capture-order',
      'POST',
      { paypal_order_id: created.paypal_order_id }
    ));
    assert.equal(repeatRes.status, 200);
    assert.equal((await repeatRes.json()).already_paid, true);
    assert.equal(mockDb._db.coupons[0].times_used, 1);
  });

  it('enforces fallback capture path cleanly when confirm_paypal_order_payment RPC is unavailable and sanitizes order-status', async () => {
    const fallbackDb = createMockSupabase({ withConfirmRpc: false });
    paypalHandler._setSupabaseAdminForTesting(fallbackDb);

    const createRes = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({ coupon_code: 'WELCOME10' }),
      { Authorization: 'Bearer valid-buyer-token' }
    ));
    const created = await createRes.json();

    // Order status rejects wrong authenticated user
    const forbiddenStatus = await paypalHandler.handleOrderStatus(
      new Request(`https://www.weave365.com/api/paypal/order-status?paypal_order_id=${created.paypal_order_id}`, {
        headers: { Authorization: 'Bearer other-user-token' },
      })
    );
    assert.equal(forbiddenStatus.status, 403);

    // Status reconciliation auto-finalizes ORDER_ALREADY_CAPTURED / COMPLETED from PayPal via fallback DB update
    globalThis.fetch = async (url, init = {}) => {
      if (String(url).includes('/v1/oauth2/token')) return Response.json({ access_token: 'tok', expires_in: 3600 });
      if (init.method === 'POST' && String(url).includes('/capture')) {
        return new Response(JSON.stringify({ details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] }), { status: 422 });
      }
      return Response.json({
        id: created.paypal_order_id,
        status: 'COMPLETED',
        purchase_units: [{
          payments: {
            captures: [{
              id: 'CAP-FB-1',
              status: 'COMPLETED',
              amount: { currency_code: created.settlement_currency, value: created.formatted_settlement_amount },
            }],
          },
        }],
      });
    };

    const statusRes = await paypalHandler.handleOrderStatus(
      new Request(`https://www.weave365.com/api/paypal/order-status?paypal_order_id=${created.paypal_order_id}`, {
        headers: { Authorization: 'Bearer valid-buyer-token' },
      })
    );
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.is_paid, true);
    assert.equal(statusJson.email, undefined); // Must never expose buyer email
    assert.equal(statusJson.phone, undefined);
    assert.equal(fallbackDb._db.coupons[0].times_used, 1);
  });

  it('enforces cancellation ownership and preserves order row instead of deleting', async () => {
    const createRes = await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload(),
      { Authorization: 'Bearer valid-buyer-token' }
    ));
    const created = await createRes.json();

    // Unauthenticated or wrong user cannot cancel owned order
    const unauthCancel = await paypalHandler.handleCancelOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/cancel-order',
      'POST',
      { db_order_id: created.db_order_id, paypal_order_id: created.paypal_order_id },
      { Authorization: 'Bearer other-user-token' }
    ));
    assert.equal(unauthCancel.status, 403);

    // Owner cancels cleanly -> status becomes 'cancelled', record NOT deleted
    globalThis.fetch = async (url) => {
      if (String(url).includes('/v1/oauth2/token')) return Response.json({ access_token: 'tok', expires_in: 3600 });
      return Response.json({ id: created.paypal_order_id, status: 'CREATED' });
    };
    const okCancel = await paypalHandler.handleCancelOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/cancel-order',
      'POST',
      { db_order_id: created.db_order_id, paypal_order_id: created.paypal_order_id },
      { Authorization: 'Bearer valid-buyer-token' }
    ));
    assert.equal(okCancel.status, 200);
    assert.equal(mockDb._db.orders.length, 1);
    assert.equal(mockDb._db.orders[0].status, 'cancelled');
  });

  it('fails closed on webhook headers/cert URL/raw body verification, deduplicates events, auto-captures APPROVED, and passively syncs refunds & disputes', async () => {
    // 1. Missing PAYPAL_WEBHOOK_ID fails closed 503
    delete process.env.PAYPAL_WEBHOOK_ID;
    const noWhRes = await paypalHandler.handleWebhook(makeJsonReq('https://www.weave365.com/api/paypal/webhook', 'POST', '{}'));
    assert.equal(noWhRes.status, 503);
    process.env.PAYPAL_WEBHOOK_ID = 'WH-123456';

    // 2. Spoofed or cross-environment cert_url rejected 401
    const badCertRes = await paypalHandler.handleWebhook(makeJsonReq(
      'https://www.weave365.com/api/paypal/webhook',
      'POST',
      { id: 'EVT-1', event_type: 'CHECKOUT.ORDER.APPROVED' },
      {
        'paypal-auth-algo': 'SHA256withRSA',
        'paypal-cert-url': 'https://evil.example.com/cert.pem',
        'paypal-transmission-id': 'tx-1',
        'paypal-transmission-sig': 'sig-1',
        'paypal-transmission-time': '2026-11-29T00:00:00Z',
      }
    ));
    assert.equal(badCertRes.status, 401);

    // Live cert in SANDBOX rejected 401
    const crossEnvRes = await paypalHandler.handleWebhook(makeJsonReq(
      'https://www.weave365.com/api/paypal/webhook',
      'POST',
      { id: 'EVT-1', event_type: 'CHECKOUT.ORDER.APPROVED' },
      {
        'paypal-auth-algo': 'SHA256withRSA',
        'paypal-cert-url': 'https://api.paypal.com/v1/notifications/certs/CERT-LIVE',
        'paypal-transmission-id': 'tx-1',
        'paypal-transmission-sig': 'sig-1',
        'paypal-transmission-time': '2026-11-29T00:00:00Z',
      }
    ));
    assert.equal(crossEnvRes.status, 401);

    // Create draft order first
    const created = await (await paypalHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/paypal/create-order',
      'POST',
      buildValidInternationalPayload({ coupon_code: 'WELCOME10' })
    ))).json();

    let verifyRawSeen = '';
    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      if (target.includes('/v1/oauth2/token')) return Response.json({ access_token: 'tok', expires_in: 3600 });
      if (target.includes('/verify-webhook-signature')) {
        verifyRawSeen = String(init.body || '');
        return Response.json({ verification_status: 'SUCCESS' });
      }
      if (target.includes('/capture')) {
        return Response.json({
          id: created.paypal_order_id,
          status: 'COMPLETED',
          purchase_units: [{
            payments: {
              captures: [{
                id: 'CAP-WH-1',
                status: 'COMPLETED',
                amount: { currency_code: created.settlement_currency, value: created.formatted_settlement_amount },
              }],
            },
          }],
        });
      }
      return Response.json({ ok: true });
    };

    const validHeaders = {
      'paypal-auth-algo': 'SHA256withRSA',
      'paypal-cert-url': 'https://api.sandbox.paypal.com/v1/notifications/certs/CERT-SB',
      'paypal-transmission-id': 'tx-100',
      'paypal-transmission-sig': 'sig-100',
      'paypal-transmission-time': '2026-11-29T00:00:00Z',
    };

    // Send raw JSON with deliberate whitespace formatting (10.00 / spacing) to prove verbatim raw forwarding
    const rawApprovedBody = `{"id":  "EVT-APPROVED-1", "event_type": "CHECKOUT.ORDER.APPROVED", "resource": {"id": "${created.paypal_order_id}", "amount": 10.00}}`;
    const whApproved = await paypalHandler.handleWebhook(new Request('https://www.weave365.com/api/paypal/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...validHeaders },
      body: rawApprovedBody,
    }));
    assert.equal(whApproved.status, 200);
    assert.ok(verifyRawSeen.includes(`"webhook_event":${rawApprovedBody}`), 'Raw unparsed webhook body must be forwarded verbatim');
    assert.equal(mockDb._db.orders[0].status, 'paid');
    assert.equal(mockDb._db.coupons[0].times_used, 1);

    // Duplicate delivery of same event.id returns duplicate:true without double execution
    const whDup = await paypalHandler.handleWebhook(new Request('https://www.weave365.com/api/paypal/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...validHeaders },
      body: rawApprovedBody,
    }));
    assert.equal(whDup.status, 200);
    assert.equal((await whDup.json()).duplicate, true);
    assert.equal(mockDb._db.coupons[0].times_used, 1);

    // Passive full refund webhook marks order refunded cleanly without calling any outbound refund API
    const refundBody = JSON.stringify({
      id: 'EVT-REF-1',
      event_type: 'PAYMENT.CAPTURE.REFUNDED',
      resource: {
        id: 'REF-1',
        status: 'COMPLETED',
        amount: { currency_code: created.settlement_currency, value: created.formatted_settlement_amount },
        supplementary_data: { related_ids: { order_id: created.paypal_order_id, capture_id: 'CAP-WH-1' } },
      },
    });
    const whRefund = await paypalHandler.handleWebhook(new Request('https://www.weave365.com/api/paypal/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...validHeaders },
      body: refundBody,
    }));
    assert.equal(whRefund.status, 200);
    assert.equal(mockDb._db.orders[0].status, 'refunded');
    assert.equal(mockDb._db.orders[0].payment_status, 'REFUNDED');
    assert.ok(mockDb._db.payment_transactions.some((t) => t.transaction_type === 'refund' && t.paypal_refund_id === 'REF-1'));

    // Passive dispute webhook
    const disputeBody = JSON.stringify({
      id: 'EVT-DSP-1',
      event_type: 'CUSTOMER.DISPUTE.CREATED',
      resource: {
        dispute_id: 'PP-D-999',
        reason: 'MERCHANDISE_OR_SERVICE_NOT_RECEIVED',
        status: 'OPEN',
        disputed_transactions: [{ seller_transaction_id: 'CAP-WH-1' }],
      },
    });
    const whDispute = await paypalHandler.handleWebhook(new Request('https://www.weave365.com/api/paypal/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...validHeaders },
      body: disputeBody,
    }));
    assert.equal(whDispute.status, 200);
    assert.equal(mockDb._db.orders[0].payment_status, 'DISPUTED');
    assert.ok(mockDb._db.payment_transactions.some((t) => t.transaction_type === 'dispute' && t.paypal_dispute_id === 'PP-D-999'));
  });

  it('allows Indian dropshippers shipping abroad in INR on Cashfree & PhonePe while rejecting standard non-Indian international orders', async () => {
    let cfSentBody = null;
    let ppSentBody = null;

    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      if (target.includes('sandbox.cashfree.com/pg/orders')) {
        cfSentBody = JSON.parse(init.body);
        return Response.json({
          order_id: cfSentBody.order_id,
          payment_session_id: 'session_cf_123',
          order_currency: 'INR',
          order_amount: cfSentBody.order_amount,
        });
      }
      if (target.includes('oauth/token')) {
        return Response.json({ access_token: 'pe-tok', token_type: 'O-Bearer', expires_at: Math.floor(Date.now() / 1000) + 3600 });
      }
      if (target.includes('/checkout/v2/pay')) {
        ppSentBody = JSON.parse(init.body);
        return Response.json({ redirectUrl: 'https://mercury-stg.phonepe.com/pay/123', orderId: 'PE-REF-1' });
      }
      return Response.json({ ok: true });
    };

    // Standard US order must fail on Cashfree & PhonePe
    const cfReject = await cashfreeHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/cashfree/create-order',
      'POST',
      buildValidInternationalPayload({ delivery_details: { country_code: 'US', country: 'United States' }, currency: 'USD' })
    ));
    assert.equal(cfReject.status, 400);
    assert.equal((await cfReject.json()).code, 'GATEWAY_INR_ONLY');

    const ppReject = await phonepeHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/phonepe/create-order',
      'POST',
      buildValidInternationalPayload({ delivery_details: { country_code: 'US', country: 'United States' }, currency: 'USD' })
    ));
    assert.equal(ppReject.status, 400);
    assert.equal((await ppReject.json()).code, 'GATEWAY_INR_ONLY');

    // Seed an older PayPal pending order -> Cashfree/PhonePe stale draft expiry MUST NOT touch PayPal drafts
    mockDb._db.orders.push({
      id: '99999999-9999-4999-8999-999999999999',
      status: 'pending_payment',
      payment_method: 'paypal',
      created_at: '2020-01-01T00:00:00.000Z',
    });

    // Indian dropshipper shipping to US pays in INR cleanly on Cashfree
    const inDropshipPayload = buildValidInternationalPayload({
      delivery_details: { country_code: 'US', country: 'United States', phone_number: '+14155550199' },
      currency: 'INR',
      shipping_mode: 'dropship',
      dropship_details: {
        sender_country: 'India',
        sender_name: 'Banaras Export House',
        sender_phone: '+919876543210',
      },
    });

    const cfOk = await cashfreeHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/cashfree/create-order',
      'POST',
      inDropshipPayload
    ));
    assert.equal(cfOk.status, 200);
    const cfData = await cfOk.json();
    assert.equal(cfData.order_currency, 'INR');
    assert.ok(cfData.order_amount > 5000);
    assert.equal(cfSentBody.customer_details.customer_phone, '9876543210');

    // Verify foreign recipient phone preserved on DB order and PayPal draft NOT deleted
    const cfOrder = mockDb._db.orders.find((o) => o.id === cfData.db_order_id);
    assert.equal(cfOrder.dropship_recipient_phone, '+14155550199');
    assert.equal(cfOrder.country_code, 'US');
    const stalePpOrder = mockDb._db.orders.find((o) => o.id === '99999999-9999-4999-8999-999999999999');
    assert.equal(stalePpOrder.status, 'pending_payment');

    // Indian dropshipper shipping to US pays in INR cleanly on PhonePe (paise)
    const ppOk = await phonepeHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/phonepe/create-order',
      'POST',
      inDropshipPayload
    ));
    assert.equal(ppOk.status, 200);
    const ppData = await ppOk.json();
    assert.equal(ppData.order_currency, 'INR');
    assert.equal(ppSentBody.amount, Math.round(ppData.order_amount * 100));
  });

  describe('Bank Transfer / Wire (SBI Current Account)', () => {
  let mockDb;
  let originalEnv;

  beforeEach(() => {
    originalEnv = {
      SBI_BANK_NAME: process.env.SBI_BANK_NAME,
      SBI_BRANCH_NAME: process.env.SBI_BRANCH_NAME,
      SBI_BENEFICIARY_NAME: process.env.SBI_BENEFICIARY_NAME,
      SBI_ACCOUNT_TYPE: process.env.SBI_ACCOUNT_TYPE,
      SBI_ACCOUNT_NUMBER: process.env.SBI_ACCOUNT_NUMBER,
      SBI_IFSC_CODE: process.env.SBI_IFSC_CODE,
      SBI_SWIFT_CODE: process.env.SBI_SWIFT_CODE,
    };
    process.env.SBI_BANK_NAME = 'State Bank of India';
    process.env.SBI_BRANCH_NAME = 'Kashi Vishwanath Temple';
    process.env.SBI_BENEFICIARY_NAME = 'Nexrize Ventures';
    process.env.SBI_ACCOUNT_TYPE = 'Current Account';
    process.env.SBI_ACCOUNT_NUMBER = '42867841208';
    process.env.SBI_IFSC_CODE = 'SBIN0009017';
    process.env.SBI_SWIFT_CODE = '';

    mockDb = createMockSupabase();
    bankTransferHandler._setSupabaseAdminForTesting(mockDb);
    bankTransferHandler._setCatalogForTesting(SAMPLE_CATALOG);
    bankTransferHandler._setExchangeRatesForTesting(SAMPLE_RATES);
  });

  afterEach(() => {
    bankTransferHandler._setSupabaseAdminForTesting(null);
    bankTransferHandler._setCatalogForTesting(null);
    bankTransferHandler._setExchangeRatesForTesting(null);
    for (const [k, v] of Object.entries(originalEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('creates international bank wire order with SBI Current Account & server-authoritative pricing, rejects IN/INR, and accepts wire proof', async () => {
    // Reject Indian / INR order on bank wire
    const inRes = await bankTransferHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/bank-transfer/create-order',
      'POST',
      buildValidInternationalPayload({
        delivery_details: { country_code: 'IN', country: 'India' },
        currency: 'INR',
      })
    ));
    assert.equal(inRes.status, 400);

    // Reject Indian dropshipper shipping to US
    const inDropshipRes = await bankTransferHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/bank-transfer/create-order',
      'POST',
      buildValidInternationalPayload({
        delivery_details: { country_code: 'US', country: 'United States' },
        currency: 'USD',
        shipping_mode: 'dropship',
        dropship_details: { sender_country: 'India', sender_name: 'Jaipur Reseller', sender_phone: '9876543210' },
      })
    ));
    assert.equal(inDropshipRes.status, 400);

    // Create valid international bank wire order (even with tampered client totals)
    const createRes = await bankTransferHandler.handleCreateOrder(makeJsonReq(
      'https://www.weave365.com/api/bank-transfer/create-order',
      'POST',
      buildValidInternationalPayload({
        total_amount: 1,
        display_amount: 1,
        shipping_amount: 0,
      })
    ));
    assert.equal(createRes.status, 200);
    const created = await createRes.json();
    assert.equal(created.success, true);
    assert.equal(created.bank_details.bankName, 'State Bank of India');
    assert.equal(created.bank_details.branchName, 'Kashi Vishwanath Temple');
    assert.equal(created.bank_details.beneficiaryName, 'Nexrize Ventures');
    assert.equal(created.bank_details.accountType, 'Current Account');
    assert.equal(created.bank_details.accountNumber, '42867841208');
    assert.equal(created.bank_details.ifscCode, 'SBIN0009017');
    assert.ok(created.order_amount > 10, 'Server pricing must override tampered client total');

    const storedOrder = mockDb._db.orders.find((o) => o.id === created.db_order_id);
    assert.ok(storedOrder);
    assert.equal(storedOrder.payment_gateway, 'bank_transfer');
    assert.equal(storedOrder.status, 'awaiting_bank_transfer');

    // Submit wire proof
    const proofRes = await bankTransferHandler.handleSubmitProof(makeJsonReq(
      'https://www.weave365.com/api/bank-transfer/submit-proof',
      'POST',
      {
        db_order_id: created.db_order_id,
        order_number: created.order_number,
        wire_reference: 'UTR1234567890',
        sender_bank: 'Chase Bank US',
      }
    ));
    assert.equal(proofRes.status, 200);
    const proofData = await proofRes.json();
    assert.equal(proofData.success, true);
    assert.equal(storedOrder.status, 'payment_proof_submitted');
  });
});
});
