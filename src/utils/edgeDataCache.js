/**
 * @file edgeDataCache.js
 * @description Multi-tier Edge Cache utility (L1 Isolate Memory -> L2 Cloudflare Edge Cache API
 * -> L3 optional Cloudflare KV) for caching heavy Supabase PostgREST payloads such as
 * `sheet_data` (`config_json`, `hero_json`, etc.) and SSR tables.
 *
 * Designed to be 100% safe in:
 * - Cloudflare Pages / Workers Edge Runtime (`caches.default` + optional `SHEET_CACHE_KV`)
 * - Browser bundles (no server/Workers-only static imports; no-ops cleanly when `window` is defined)
 * - Node.js test suites (bypasses shared cache for mock Supabase clients without `supabaseUrl`)
 *
 * @module utils/edgeDataCache
 */

const EDGE_CACHE_ORIGIN = 'https://www.weave365.com/__edge_cache/v1/';
const MAX_MEMORY_ENTRIES = 200;
const CATALOG_EPOCH_R2_KEY = 'edge_cache/v1/catalog__epoch.txt';
const CATALOG_EPOCH_MEMORY_TTL_MS = 15_000;

const memoryCache = new Map();
const inFlightReads = new Map();

let registeredKvResolver = null;
let registeredR2Resolver = null;
const registeredCatalogInvalidators = new Set();

let cachedCatalogEpoch = null;
let cachedCatalogEpochAt = 0;

/**
 * Returns the global catalog epoch token backed by `CACHE_R2_BUCKET`
 * (`edge_cache/v1/catalog__epoch.txt`) with a 15s isolate memory TTL.
 *
 * @param {{ r2?: any }} [options]
 * @returns {Promise<string>}
 */
export async function getCatalogEpoch(options = {}) {
  if (isBrowser()) return '1';
  const now = Date.now();
  if (cachedCatalogEpoch !== null && (now - cachedCatalogEpochAt < CATALOG_EPOCH_MEMORY_TTL_MS)) {
    return cachedCatalogEpoch;
  }

  const r2Bucket = resolveR2Bucket(options.r2);
  if (r2Bucket) {
    try {
      const obj = await r2Bucket.get(CATALOG_EPOCH_R2_KEY);
      if (obj) {
        const text = String(await obj.text()).trim();
        if (text) {
          cachedCatalogEpoch = text;
          cachedCatalogEpochAt = Date.now();
          return cachedCatalogEpoch;
        }
      }
    } catch {
      // Fall through to local default
    }
  }

  if (cachedCatalogEpoch === null) {
    cachedCatalogEpoch = '1';
  }
  cachedCatalogEpochAt = Date.now();
  return cachedCatalogEpoch;
}

/**
 * Bumps the global catalog epoch token in isolate memory immediately and persists
 * it to `CACHE_R2_BUCKET` so all other isolates pick it up within <= 15s.
 *
 * @param {{ r2?: any }} [options]
 * @returns {Promise<string>}
 */
export async function bumpCatalogEpoch(options = {}) {
  if (isBrowser()) return '1';
  const nowStr = String(Date.now());
  const nextEpoch = nowStr === cachedCatalogEpoch
    ? String(Number(nowStr) + 1)
    : nowStr;

  cachedCatalogEpoch = nextEpoch;
  cachedCatalogEpochAt = Date.now();

  const r2Bucket = resolveR2Bucket(options.r2);
  if (r2Bucket) {
    try {
      await r2Bucket.put(CATALOG_EPOCH_R2_KEY, nextEpoch, {
        httpMetadata: { contentType: 'text/plain' },
      });
    } catch {
      // Non-fatal: isolate memory epoch is still bumped
    }
  }

  return nextEpoch;
}

/**
 * Registers an isolate-local memory cache clear callback (e.g. from catalogHandler.js or productData.js)
 * so `invalidateCatalogCaches()` purges all in-memory caches without circular imports.
 *
 * @param {() => void} fn
 */
export function registerCatalogMemoryInvalidator(fn) {
  if (typeof fn === 'function') {
    registeredCatalogInvalidators.add(fn);
  }
}

/**
 * Registers an optional server-side resolver that returns a Cloudflare KV namespace
 * binding (e.g., `env.SHEET_CACHE_KV`) when running inside Cloudflare Pages/Workers.
 * Keeping this as a registration hook avoids importing `@cloudflare/next-on-pages`
 * into shared `src/` files that are also bundled for the browser.
 *
 * @param {(() => any)|null} resolver
 */
export function registerEdgeKvResolver(resolver) {
  registeredKvResolver = typeof resolver === 'function' ? resolver : null;
}

/**
 * Registers an optional server-side resolver that returns a private Cloudflare R2 bucket
 * binding (e.g., `env.CACHE_R2_BUCKET`) for zero-egress, cross-PoP global caching.
 *
 * @param {(() => any)|null} resolver
 */
export function registerEdgeR2Resolver(resolver) {
  registeredR2Resolver = typeof resolver === 'function' ? resolver : null;
}

/**
 * Distinguishes a real `@supabase/supabase-js` client (which exposes `supabaseUrl`)
 * from plain test mock objects so unit tests stay isolated across fixtures.
 *
 * @param {any} client
 * @returns {boolean}
 */
export function isRealSupabaseClient(client) {
  return Boolean(
    client &&
    typeof client.from === 'function' &&
    typeof client.supabaseUrl === 'string' &&
    client.supabaseUrl.length > 0
  );
}

function isBrowser() {
  return typeof window !== 'undefined';
}

function getDefaultEdgeCache() {
  if (isBrowser()) return null;
  try {
    if (typeof caches !== 'undefined' && caches?.default) {
      return caches.default;
    }
  } catch {
    // Cache API unavailable in this runtime
  }
  return null;
}

function resolveKvNamespace(explicitKv) {
  if (isBrowser()) return null;
  if (explicitKv && typeof explicitKv.get === 'function') return explicitKv;
  if (registeredKvResolver) {
    try {
      const kv = registeredKvResolver();
      if (kv && typeof kv.get === 'function') return kv;
    } catch {
      // Ignore outside request context
    }
  }
  return null;
}

function resolveR2Bucket(explicitR2) {
  if (isBrowser()) return null;
  if (explicitR2 && typeof explicitR2.get === 'function' && typeof explicitR2.put === 'function') return explicitR2;
  if (registeredR2Resolver) {
    try {
      const r2 = registeredR2Resolver();
      if (r2 && typeof r2.get === 'function' && typeof r2.put === 'function') return r2;
    } catch {
      // Ignore outside request context
    }
  }
  return null;
}

function r2ObjectKey(key) {
  return `edge_cache/v1/${encodeURIComponent(String(key))}.json`;
}

function buildCacheRequest(key) {
  return new Request(`${EDGE_CACHE_ORIGIN}${encodeURIComponent(String(key))}`, {
    method: 'GET',
  });
}

function setMemoryEntry(key, value, ttlMs) {
  if (memoryCache.size >= MAX_MEMORY_ENTRIES && !memoryCache.has(key)) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      memoryCache.delete(oldestKey);
    }
  }
  memoryCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

function getMemoryEntry(key) {
  const entry = memoryCache.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    memoryCache.delete(key);
    return undefined;
  }
  return entry.value;
}

async function readFromEdgeLayers(key, { kv, r2, skipR2 = false, ttlSeconds = 300 } = {}) {
  // L1: Isolate memory cache
  const memValue = getMemoryEntry(key);
  if (memValue !== undefined) {
    return memValue;
  }

  // L2: Cloudflare Edge Cache API (shared across all isolates in the PoP)
  const edgeCache = getDefaultEdgeCache();
  if (edgeCache) {
    try {
      const match = await edgeCache.match(buildCacheRequest(key));
      if (match) {
        const envelope = await match.json();
        if (envelope && Object.prototype.hasOwnProperty.call(envelope, 'data')) {
          const remainingMs =
            (Number(envelope.cachedAt) || Date.now()) + (Number(envelope.ttlMs) || 300000) - Date.now();
          if (remainingMs > 0) {
            setMemoryEntry(key, envelope.data, remainingMs);
            return envelope.data;
          }
        }
      }
    } catch {
      // Ignore Edge Cache read error and continue to R2 / KV / origin
    }
  }

  // L3a: Private Cloudflare R2 Bucket (global across all PoPs, zero egress cost)
  const r2Bucket = skipR2 ? null : resolveR2Bucket(r2);
  if (r2Bucket) {
    try {
      const obj = await r2Bucket.get(r2ObjectKey(key));
      if (obj) {
        const raw = typeof obj.json === 'function' ? await obj.json() : JSON.parse(await obj.text());
        if (raw && Object.prototype.hasOwnProperty.call(raw, 'data')) {
          const globalTtlMs = Number(raw.r2TtlMs || raw.ttlMs) || 21600000;
          const remainingGlobalMs = (Number(raw.cachedAt) || Date.now()) + globalTtlMs - Date.now();
          if (remainingGlobalMs > 0) {
            const localTtlMs = Math.min(remainingGlobalMs, Math.max(1, ttlSeconds) * 1000);
            setMemoryEntry(key, raw.data, localTtlMs);
            await writeToEdgeCacheApi(key, raw.data, Math.max(1, Math.floor(localTtlMs / 1000)), Date.now());
            return raw.data;
          }
        }
      }
    } catch {
      // Ignore R2 read error and continue to KV / origin
    }
  }

  // L3b: Optional Cloudflare KV (global across PoPs if bound)
  const kvNs = resolveKvNamespace(kv);
  if (kvNs) {
    try {
      const raw = await kvNs.get(`edge_cache:${key}`, 'json');
      if (raw && Object.prototype.hasOwnProperty.call(raw, 'data')) {
        const remainingMs = (Number(raw.cachedAt) || Date.now()) + (Number(raw.ttlMs) || 300000) - Date.now();
        if (remainingMs > 0) {
          setMemoryEntry(key, raw.data, remainingMs);
          await writeToEdgeCacheApi(key, raw.data, Math.max(1, Math.floor(remainingMs / 1000)), raw.cachedAt);
          return raw.data;
        }
      }
    } catch {
      // Ignore KV read error
    }
  }

  return undefined;
}

async function writeToEdgeCacheApi(key, value, ttlSeconds, cachedAt = Date.now()) {
  const edgeCache = getDefaultEdgeCache();
  if (!edgeCache) return;
  try {
    const ttlMs = Math.max(1, ttlSeconds) * 1000;
    const body = JSON.stringify({ data: value, cachedAt, ttlMs });
    const response = new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${Math.max(1, Math.floor(ttlSeconds))}`,
      },
    });
    await edgeCache.put(buildCacheRequest(key), response);
  } catch {
    // Non-fatal: cache API may reject oversized/local items
  }
}

async function writeToAllEdgeLayers(key, value, { ttlSeconds = 300, r2TtlSeconds, kv, r2, skipR2 = false } = {}) {
  if (value === undefined || value === null) return;
  const cachedAt = Date.now();
  const ttlMs = Math.max(1, ttlSeconds) * 1000;
  const effectiveR2TtlSeconds =
    typeof r2TtlSeconds === 'number' && r2TtlSeconds > 0
      ? r2TtlSeconds
      : Math.max(ttlSeconds, 3600);
  const r2TtlMs = Math.max(1, effectiveR2TtlSeconds) * 1000;
  setMemoryEntry(key, value, ttlMs);

  const tasks = [writeToEdgeCacheApi(key, value, ttlSeconds, cachedAt)];

  const r2Bucket = skipR2 ? null : resolveR2Bucket(r2);
  if (r2Bucket) {
    tasks.push(
      Promise.resolve()
        .then(() =>
          r2Bucket.put(
            r2ObjectKey(key),
            JSON.stringify({ data: value, cachedAt, ttlMs: r2TtlMs, r2TtlMs }),
            { httpMetadata: { contentType: 'application/json' } }
          )
        )
        .catch(() => {})
    );
  }

  const kvNs = resolveKvNamespace(kv);
  if (kvNs) {
    const kvTtl = Math.max(60, Math.floor(ttlSeconds));
    tasks.push(
      Promise.resolve()
        .then(() =>
          kvNs.put(
            `edge_cache:${key}`,
            JSON.stringify({ data: value, cachedAt, ttlMs }),
            { expirationTtl: kvTtl }
          )
        )
        .catch(() => {})
    );
  }

  await Promise.all(tasks);
}

/**
 * Retrieves a value from L1/L2/L3 cache, or executes `fetcher()` with in-flight
 * deduplication and caches any non-nullish result.
 *
 * @template T
 * @param {string} key
 * @param {() => Promise<T>} fetcher
 * @param {{ ttlSeconds?: number, r2TtlSeconds?: number, bypass?: boolean, kv?: any, r2?: any, skipR2?: boolean, forceCache?: boolean }} [options]
 * @returns {Promise<T>}
 */
export async function getOrFetchEdgeCached(key, fetcher, options = {}) {
  const {
    ttlSeconds = 300,
    r2TtlSeconds,
    bypass = false,
    kv = null,
    r2 = null,
    skipR2 = false,
    forceCache = false,
  } = options;

  if (bypass || (isBrowser() && !forceCache)) {
    return fetcher();
  }

  const cached = await readFromEdgeLayers(key, { kv, r2, skipR2, ttlSeconds });
  if (cached !== undefined) {
    return cached;
  }

  if (inFlightReads.has(key)) {
    return inFlightReads.get(key);
  }

  const promise = (async () => {
    try {
      const value = await fetcher();
      if (value !== undefined && value !== null) {
        await writeToAllEdgeLayers(key, value, { ttlSeconds, r2TtlSeconds, kv, r2, skipR2 });
      }
      return value;
    } finally {
      inFlightReads.delete(key);
    }
  })();

  inFlightReads.set(key, promise);
  return promise;
}

/**
 * Invalidates one or more cache keys across L1 memory, L2 Edge Cache, L3 R2, and L3 KV.
 *
 * @param {string|string[]} keys
 * @param {{ kv?: any, r2?: any }} [options]
 * @returns {Promise<void>}
 */
export async function invalidateEdgeDataCache(keys, options = {}) {
  const keyList = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (!keyList.length) return;

  const edgeCache = getDefaultEdgeCache();
  const r2Bucket = resolveR2Bucket(options.r2);
  const kvNs = resolveKvNamespace(options.kv);
  const ops = [];

  for (const key of keyList) {
    memoryCache.delete(key);
    inFlightReads.delete(key);
    if (edgeCache) {
      ops.push(edgeCache.delete(buildCacheRequest(key)).catch(() => false));
    }
    if (r2Bucket) {
      ops.push(
        Promise.resolve()
          .then(() => r2Bucket.delete(r2ObjectKey(key)))
          .catch(() => {})
      );
    }
    if (kvNs) {
      ops.push(
        Promise.resolve()
          .then(() => kvNs.delete(`edge_cache:${key}`))
          .catch(() => {})
      );
    }
  }

  if (ops.length > 0) {
    await Promise.all(ops);
  }
}

/**
 * Clears the entire L1 in-memory cache (primarily for testing).
 */
export function clearEdgeMemoryCache() {
  memoryCache.clear();
  inFlightReads.clear();
  cachedCatalogEpoch = null;
  cachedCatalogEpochAt = 0;
}

const DEFAULT_SHEET_DATA_TTLS = {
  config_json: 1800,
  hero_json: 1800,
  country_pricing_config: 1800,
  international_shipping_rates: 1800,
  exchange_rates_cache: 1800,
  google_shopping_xml: 3600,
  sitemap_xml: 3600,
};

const DEFAULT_SHEET_DATA_R2_TTLS = {
  config_json: 21600,
  hero_json: 21600,
  country_pricing_config: 21600,
  international_shipping_rates: 21600,
  exchange_rates_cache: 21600,
  google_shopping_xml: 43200,
  sitemap_xml: 43200,
};

function getSheetDataKey(id) {
  return `sheet_data:${id}`;
}

function getSheetDataTtl(id, explicitTtl) {
  if (typeof explicitTtl === 'number' && explicitTtl > 0) return explicitTtl;
  return DEFAULT_SHEET_DATA_TTLS[id] || 1800;
}

function getSheetDataR2Ttl(id, explicitR2Ttl) {
  if (typeof explicitR2Ttl === 'number' && explicitR2Ttl > 0) return explicitR2Ttl;
  return DEFAULT_SHEET_DATA_R2_TTLS[id] || 21600;
}

/**
 * Fetches a single `sheet_data` row (`{ id, csv_data, updated_at }`) via Edge Cache.
 * Bypasses shared cache when passed a mock Supabase client (no `supabaseUrl`).
 *
 * @param {any} supabase
 * @param {string} id
 * @param {{ ttlSeconds?: number, bypass?: boolean, kv?: any }} [options]
 * @returns {Promise<{ id: string, csv_data: any, updated_at?: string }|null>}
 */
export async function getCachedSheetDataRow(supabase, id, options = {}) {
  if (!supabase?.from || !id) return null;

  const fetchFromSupabase = async () => {
    const query = supabase
      .from('sheet_data')
      .select('id, csv_data, updated_at')
      .eq('id', id);
    const res = typeof query.maybeSingle === 'function'
      ? await query.maybeSingle()
      : await query.single();
    if (res?.error) {
      throw res.error;
    }
    return res?.data || null;
  };

  if (options.bypass || !isRealSupabaseClient(supabase)) {
    return fetchFromSupabase();
  }

  const ttlSeconds = getSheetDataTtl(id, options.ttlSeconds);
  const r2TtlSeconds = getSheetDataR2Ttl(id, options.r2TtlSeconds);
  return getOrFetchEdgeCached(getSheetDataKey(id), fetchFromSupabase, {
    ttlSeconds,
    r2TtlSeconds,
    kv: options.kv,
    r2: options.r2,
    skipR2: options.skipR2,
    forceCache: options.forceCache,
  });
}

/**
 * Fetches multiple `sheet_data` rows by ID, hitting Supabase `.in('id', missingIds)`
 * only for keys not already cached in L1/L2/L3.
 *
 * @param {any} supabase
 * @param {string[]} ids
 * @param {{ ttlSeconds?: number, bypass?: boolean, kv?: any }} [options]
 * @returns {Promise<Array<{ id: string, csv_data: any, updated_at?: string }>>}
 */
export async function getCachedSheetDataBatch(supabase, ids = [], options = {}) {
  const uniqueIds = Array.from(new Set((Array.isArray(ids) ? ids : []).filter(Boolean)));
  if (!supabase?.from || uniqueIds.length === 0) return [];

  if (options.bypass || !isRealSupabaseClient(supabase) || (isBrowser() && !options.forceCache)) {
    const { data, error } = await supabase
      .from('sheet_data')
      .select('id, csv_data, updated_at')
      .in('id', uniqueIds);
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  }

  const resolved = new Map();
  const missingIds = [];

  await Promise.all(
    uniqueIds.map(async (id) => {
      const cached = await readFromEdgeLayers(getSheetDataKey(id), {
        kv: options.kv,
        r2: options.r2,
        skipR2: options.skipR2,
        ttlSeconds: getSheetDataTtl(id, options.ttlSeconds),
      });
      if (cached !== undefined && cached !== null) {
        resolved.set(id, cached);
      } else {
        missingIds.push(id);
      }
    })
  );

  if (missingIds.length > 0) {
    const { data, error } = await supabase
      .from('sheet_data')
      .select('id, csv_data, updated_at')
      .in('id', missingIds);
    if (error) throw error;

    const writeTasks = [];
    for (const row of Array.isArray(data) ? data : []) {
      if (row?.id) {
        resolved.set(row.id, row);
        writeTasks.push(
          writeToAllEdgeLayers(getSheetDataKey(row.id), row, {
            ttlSeconds: getSheetDataTtl(row.id, options.ttlSeconds),
            r2TtlSeconds: getSheetDataR2Ttl(row.id, options.r2TtlSeconds),
            kv: options.kv,
            r2: options.r2,
            skipR2: options.skipR2,
          })
        );
      }
    }
    if (writeTasks.length > 0) {
      await Promise.all(writeTasks);
    }
  }

  return uniqueIds.map((id) => resolved.get(id)).filter(Boolean);
}

/**
 * Invalidates cached `sheet_data` entries by row ID(s).
 *
 * @param {string|string[]} ids
 * @param {{ kv?: any }} [options]
 * @returns {Promise<void>}
 */
export async function invalidateSheetDataCache(ids, options = {}) {
  const idList = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
  if (!idList.length) return;
  await invalidateEdgeDataCache(idList.map(getSheetDataKey), options);
}

/**
 * Purges all catalog-related caches across L1 memory (`edgeDataCache`, `catalogMemoryCache`,
 * `productData.js` memoryCache), L2 Cloudflare Edge Cache (`caches.default`), L3 R2/KV,
 * bumps the global catalog epoch, and optionally purges Cloudflare Zone Cache if configured.
 *
 * @param {any} [supabase=null]
 * @param {{ kv?: any, r2?: any, paths?: string[] }} [options]
 * @returns {Promise<void>}
 */
export async function invalidateCatalogCaches(supabase = null, options = {}) {
  // 1. Bump global catalog epoch so all isolates bypass stale L2/L3 within <= 15s (immediately in this isolate)
  await bumpCatalogEpoch(options);

  // 2. Purge isolate-local registered memory caches (catalogHandler, productData, sitemap, shopping, developerApi, etc.)
  for (const fn of registeredCatalogInvalidators) {
    try {
      fn();
    } catch {
      // Ignore individual invalidator errors
    }
  }

  // Clear any epoch-prefixed catalog keys in L1 memoryCache
  for (const key of memoryCache.keys()) {
    if (String(key).startsWith('catalog:supabase:')) {
      memoryCache.delete(key);
    }
  }

  // 3. Purge edgeDataCache keys (L1 + L2 + L3 R2 + L3 KV)
  await invalidateEdgeDataCache(
    [
      'catalog:supabase:active',
      'catalog:supabase:all',
      'catalog:supabase:active:internal',
      'catalog:supabase:all:internal',
      'sheet_data:config_json',
      'sheet_data:hero_json',
      'sheet_data:sitemap_xml',
      'sheet_data:google_shopping_xml',
      'table:seller_products_approved',
    ],
    options
  );

  // 4. Purge Cloudflare Edge Cache API entries for public catalog, storefront & feed URLs
  const edgeCache = getDefaultEdgeCache();
  if (edgeCache) {
    const urlsToPurge = [
      'https://www.weave365.com/sitemap.xml',
      'https://www.weave365.com/api/sitemap.xml',
      'https://www.weave365.com/api/feed/google-shopping',
      'https://www.weave365.com/api/catalog',
      'https://www.weave365.com/api/catalog?type=products',
      'https://www.weave365.com/api/catalog?type=all',
      'https://www.weave365.com/api/storefront',
    ];
    await Promise.allSettled(
      urlsToPurge.map((u) => edgeCache.delete(new Request(u, { method: 'GET' })))
    );
  }

  // 5. Optional Cloudflare Zone Purge API for ISR / SSR pages & public APIs
  const zoneId = !isBrowser() ? process.env?.CF_ZONE_ID : null;
  const apiToken = !isBrowser() ? process.env?.CF_API_TOKEN : null;
  if (zoneId && apiToken) {
    try {
      const siteOrigin = (process.env?.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com').replace(/\/$/, '');
      const basePaths = [
        '/catalogue',
        '/new-arrivals',
        '/sitemap.xml',
        '/api/feed/google-shopping',
        '/api/catalog',
        '/api/storefront',
      ];
      const extraPaths = Array.isArray(options?.paths) ? options.paths : [];
      const allPaths = Array.from(
        new Set(
          [...basePaths, ...extraPaths]
            .filter(Boolean)
            .map((p) => (String(p).startsWith('http') ? String(p) : `${siteOrigin}${String(p).startsWith('/') ? '' : '/'}${p}`))
        )
      );

      // Cloudflare purge_cache allows up to 30 files per call
      const chunks = [];
      for (let i = 0; i < allPaths.length; i += 30) {
        chunks.push(allPaths.slice(i, i + 30));
      }
      await Promise.allSettled(
        chunks.map((files) =>
          fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ files }),
          })
        )
      );
    } catch {
      // Non-fatal: ignore Zone Purge API errors
    }
  }
}
