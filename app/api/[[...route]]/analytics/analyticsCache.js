/**
 * @file analyticsCache.js
 * @description Edge-compatible cache and env helpers for the admin analytics API.
 * Uses Cloudflare R2 (`CACHE_R2_BUCKET`) when available with an isolate in-memory
 * Map fallback for local development.
 */

import { getCloudflareContext } from '@opennextjs/cloudflare';

const MAX_MEMORY_ENTRIES = 100;
const R2_KEY_PREFIX = 'analytics_cache/v1/';

const memoryCache = new Map();

export const ANALYTICS_CACHE_KEYS = {
  aggregate: (range) => `analytics:v4:agg:${range}`,
  realtime: 'analytics:v4:rt',
  ga4Token: 'analytics:token:ga4',
};

export const ANALYTICS_CACHE_TTLS = {
  aggregateOk: 600,
  aggregateError: 60,
  realtimeOk: 45,
  realtimeError: 15,
  ga4Token: 3000,
};

function getRequestEnv() {
  try {
    return getCloudflareContext()?.env || null;
  } catch {
    return null;
  }
}

/**
 * Safely resolves an environment variable from an explicit env object,
 * Cloudflare Workers `getCloudflareContext().env`, or `process.env`.
 *
 * @param {string} key
 * @param {Record<string, any>} [explicitEnv]
 * @returns {string|undefined}
 */
export function getEdgeEnvVar(key, explicitEnv = null) {
  if (explicitEnv && explicitEnv[key] !== undefined && explicitEnv[key] !== null && explicitEnv[key] !== '') {
    return String(explicitEnv[key]);
  }

  const cfEnv = getRequestEnv();
  if (cfEnv && cfEnv[key] !== undefined && cfEnv[key] !== null && cfEnv[key] !== '') {
    return String(cfEnv[key]);
  }

  if (typeof process !== 'undefined' && process?.env && process.env[key] !== undefined && process.env[key] !== '') {
    return String(process.env[key]);
  }

  return undefined;
}

/**
 * Safely resolves the Cloudflare R2 bucket binding (`CACHE_R2_BUCKET`).
 *
 * @param {Record<string, any>} [explicitEnv]
 * @returns {any|null}
 */
export function getCacheR2Bucket(explicitEnv = null) {
  const candidates = [explicitEnv?.CACHE_R2_BUCKET, getRequestEnv()?.CACHE_R2_BUCKET];
  for (const bucket of candidates) {
    if (bucket && typeof bucket.get === 'function' && typeof bucket.put === 'function') {
      return bucket;
    }
  }
  return null;
}

function toR2ObjectKey(key) {
  return `${R2_KEY_PREFIX}${encodeURIComponent(String(key))}.json`;
}

function setMemoryEntry(key, value, expiresAt) {
  if (memoryCache.size >= MAX_MEMORY_ENTRIES && !memoryCache.has(key)) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      memoryCache.delete(oldestKey);
    }
  }
  memoryCache.set(key, { value, expiresAt });
}

/**
 * Reads a cached JSON envelope (`{ value, expiresAt }`) from isolate memory or R2.
 * Returns `null` on miss, expiration, or error.
 *
 * @param {string} key
 * @param {{ env?: Record<string, any> }} [options]
 * @returns {Promise<any|null>}
 */
export async function getCachedJson(key, options = {}) {
  if (!key) return null;
  const now = Date.now();

  const memEntry = memoryCache.get(key);
  if (memEntry) {
    if (now < memEntry.expiresAt) {
      return memEntry.value;
    }
    memoryCache.delete(key);
  }

  const bucket = getCacheR2Bucket(options.env);
  if (!bucket) return null;

  try {
    const obj = await bucket.get(toR2ObjectKey(key));
    if (!obj) return null;

    const envelope = typeof obj.json === 'function' ? await obj.json() : JSON.parse(await obj.text());
    if (
      envelope &&
      typeof envelope === 'object' &&
      Object.prototype.hasOwnProperty.call(envelope, 'value') &&
      Number.isFinite(Number(envelope.expiresAt))
    ) {
      const expiresAt = Number(envelope.expiresAt);
      if (now < expiresAt) {
        setMemoryEntry(key, envelope.value, expiresAt);
        return envelope.value;
      }
    }
  } catch {
    // Non-fatal: fall through as cache miss
  }

  return null;
}

/**
 * Writes a JSON envelope (`{ value, expiresAt }`) to isolate memory and R2.
 *
 * @param {string} key
 * @param {any} value
 * @param {number} ttlSeconds
 * @param {{ env?: Record<string, any> }} [options]
 * @returns {Promise<void>}
 */
export async function setCachedJson(key, value, ttlSeconds, options = {}) {
  const ttl = Number(ttlSeconds);
  if (!key || !Number.isFinite(ttl) || ttl <= 0) return;

  const expiresAt = Date.now() + Math.floor(ttl * 1000);
  setMemoryEntry(key, value, expiresAt);

  const bucket = getCacheR2Bucket(options.env);
  if (!bucket) return;

  try {
    await bucket.put(toR2ObjectKey(key), JSON.stringify({ value, expiresAt }), {
      httpMetadata: { contentType: 'application/json' },
    });
  } catch {
    // Non-fatal: memory entry remains available in this isolate
  }
}

/**
 * Deletes a key from isolate memory and R2 cache.
 *
 * @param {string} key
 * @param {{ env?: Record<string, any> }} [options]
 * @returns {Promise<void>}
 */
export async function deleteCachedJson(key, options = {}) {
  if (!key) return;
  memoryCache.delete(key);

  const bucket = getCacheR2Bucket(options.env);
  if (!bucket) return;

  try {
    if (typeof bucket.delete === 'function') {
      await bucket.delete(toR2ObjectKey(key));
    }
  } catch {
    // Non-fatal
  }
}
