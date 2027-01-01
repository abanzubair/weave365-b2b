/**
 * @file registerEdgeBindings.js
 * @description Server-only helper that registers Cloudflare R2 (`CACHE_R2_BUCKET`)
 * and optional KV (`SHEET_CACHE_KV` / `CACHE_KV`) resolvers from `@opennextjs/cloudflare`
 * request context. Imported only by server entrypoints (`app/layout.jsx` and
 * `app/api/[[...route]]/route.js`) so client bundles never import `@opennextjs/cloudflare`.
 */

import { getCloudflareContext } from '@opennextjs/cloudflare';
import { registerEdgeKvResolver, registerEdgeR2Resolver } from './edgeDataCache.js';

let initialized = false;

export function registerEdgeBindings() {
  if (initialized) return;
  initialized = true;

  registerEdgeR2Resolver(() => {
    try {
      const ctx = getCloudflareContext();
      return ctx?.env?.CACHE_R2_BUCKET || null;
    } catch {
      return null;
    }
  });

  registerEdgeKvResolver(() => {
    try {
      const ctx = getCloudflareContext();
      return ctx?.env?.SHEET_CACHE_KV || ctx?.env?.CACHE_KV || null;
    } catch {
      return null;
    }
  });
}
