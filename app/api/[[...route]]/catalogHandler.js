/**
 * @file Edge API handler for serving CDN-cached catalog data.
 * Uses SQL-level pagination & targeted identifier lookups against Supabase
 * (`public.products` + `public.product_variants`), with aggressive Cloudflare
 * Edge & Browser cache headers.
 */

export const runtime = 'edge';

import {
  getCachedSheetDataBatch,
  getCachedSheetDataRow,
  getCatalogEpoch,
  registerCatalogMemoryInvalidator,
} from '../../../src/utils/edgeDataCache.js';
import {
  fetchProductsByIdentifiers,
  getUnifiedCatalog,
  queryCatalogProducts,
} from '../../../src/services/catalogRepository.js';
import { stripCostFromCatalog } from '../../../src/utils/catalogSanitizer.js';
import { isWholesaleProduct } from '../../../src/utils/categoryHelpers.js';

let supabaseInstance = null;
async function getSupabase() {
  if (!supabaseInstance) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    const { createClient } = await import('@supabase/supabase-js');
    supabaseInstance = createClient(url, key);
  }
  return supabaseInstance;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const cdnCacheHeaders = {
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=120',
  'CDN-Cache-Control': 'max-age=60',
  'Cloudflare-CDN-Cache-Control': 'max-age=60',
  ...corsHeaders,
};

const catalogMemoryCache = new Map();
const CATALOG_MEMORY_TTL_MS = 5 * 60 * 1000; // 5 minutes
registerCatalogMemoryInvalidator(() => catalogMemoryCache.clear());

export async function GET(request) {
  try {
    const urlObj = new URL(request.url);
    const { searchParams } = urlObj;
    const type = searchParams.get('type') || 'products';
    const idsParam = searchParams.get('ids');
    const epoch = await getCatalogEpoch();
    const cacheKeyStr = `${epoch}:${request.url}`;

    // 1. In-memory cache check (< 0.05ms CPU)
    const memCached = catalogMemoryCache.get(cacheKeyStr);
    if (memCached && (Date.now() - memCached.timestamp < CATALOG_MEMORY_TTL_MS)) {
      return new Response(memCached.body, {
        status: 200,
        headers: cdnCacheHeaders,
      });
    }

    // 2. Cloudflare Edge Cache check (shared across isolates in edge PoP, keyed by catalog epoch)
    const cache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
    const epochCacheUrl = `https://www.weave365.com/__catalog_api/v${epoch}${urlObj.pathname}${urlObj.search}`;
    const cacheKey = new Request(epochCacheUrl, { method: 'GET' });
    if (cache) {
      try {
        const match = await cache.match(cacheKey);
        if (match) return match;
      } catch {
        // Ignore cache match error
      }
    }

    const supabase = await getSupabase();
    if (!supabase) {
      return new Response(JSON.stringify({ error: 'Database unconfigured' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const respondAndCache = async (bodyString) => {
      catalogMemoryCache.set(cacheKeyStr, { body: bodyString, timestamp: Date.now() });
      const res = new Response(bodyString, {
        status: 200,
        headers: cdnCacheHeaders,
      });
      if (cache) {
        try {
          await cache.put(cacheKey, res.clone());
        } catch {
          // Ignore cache put error
        }
      }
      return res;
    };

    const includeArchived = searchParams.get('include_archived') === 'true';

    // Targeted identifier lookup: GET /api/catalog?ids=102001,102002
    if (idsParam !== null) {
      const ids = idsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 100);
      const products = ids.length > 0
        ? (await fetchProductsByIdentifiers(supabase, ids, { includeArchived, includeCost: false, includeWholesale: false }))
            .filter((p) => !isWholesaleProduct(p))
        : [];
      return respondAndCache(JSON.stringify({ products: stripCostFromCatalog(products) }));
    }

    if (type === 'config' || type === 'hero') {
      const targetKey = type === 'hero' ? 'hero_json' : 'config_json';
      const data = await getCachedSheetDataRow(supabase, targetKey);
      const rawJson = typeof data?.csv_data === 'string'
        ? data.csv_data
        : (data?.csv_data ? JSON.stringify(data.csv_data) : (type === 'hero' ? '[]' : '{}'));
      return respondAndCache(rawJson);
    }

    const pageParam = searchParams.get('page');
    const limitParam = searchParams.get('limit');
    const offsetParam = searchParams.get('offset');
    const allFlag = searchParams.get('all') === '1' || searchParams.get('all') === 'true';

    const limit = Math.min(100, Math.max(1, parseInt(limitParam || '24', 10) || 24));
    const page = offsetParam !== null
      ? Math.max(1, Math.floor((Math.max(0, parseInt(offsetParam, 10) || 0)) / limit) + 1)
      : Math.max(1, parseInt(pageParam || '1', 10) || 1);

    const category = searchParams.get('category') || '';
    const isWholesaleCategory = category.trim().toLowerCase() === 'wholesale';
    const stockStatus = searchParams.get('stock_status') || '';
    const search = searchParams.get('search') || searchParams.get('q') || '';
    const sort = searchParams.get('sort') || 'default';
    const partner = searchParams.get('partner') || '';
    const tag = searchParams.get('tag') || '';

    if (type === 'all') {
      const [catalogRes, data] = await Promise.all([
        isWholesaleCategory
          ? Promise.resolve({ products: [], total: 0 })
          : allFlag
            ? getUnifiedCatalog(supabase, { includeArchived, includeCost: false, includeWholesale: false })
            : queryCatalogProducts(supabase, {
                page,
                limit,
                category,
                stockStatus,
                search,
                sort,
                partner,
                tag,
                includeArchived,
                includeCost: false,
                includeWholesale: false,
              }),
        getCachedSheetDataBatch(supabase, ['config_json', 'hero_json']),
      ]);

      const filteredAllProducts = (catalogRes.products || []).filter((p) => !isWholesaleProduct(p));
      const result = {
        products: stripCostFromCatalog(filteredAllProducts),
        config: { priceRanges: [], categories: [], fabrics: [], weaves: [], occasions: [] },
        hero: [],
      };

      if (!allFlag) {
        const total = Number(catalogRes.total || 0);
        const totalPages = Math.ceil(total / limit);
        const offset = (page - 1) * limit;
        const hasMore = offset + limit < total;
        result.pagination = {
          total,
          page,
          limit,
          totalPages,
          hasMore,
          nextOffset: hasMore ? offset + limit : null,
          prevOffset: offset > 0 ? Math.max(0, offset - limit) : null,
          nextPage: hasMore ? page + 1 : null,
          prevPage: page > 1 ? page - 1 : null,
        };
      }

      (data || []).forEach((row) => {
        try {
          if (row.id === 'config_json' && row.csv_data) {
            result.config = typeof row.csv_data === 'string' ? JSON.parse(row.csv_data) : row.csv_data;
          }
          if (row.id === 'hero_json' && row.csv_data) {
            result.hero = typeof row.csv_data === 'string' ? JSON.parse(row.csv_data) : row.csv_data;
          }
        } catch (e) {
          console.warn(`[Catalog API] JSON parse error on ${row.id}:`, e.message);
        }
      });

      return respondAndCache(JSON.stringify(result));
    }

    // Default: type === 'products'
    if (isWholesaleCategory) {
      if (allFlag) {
        return respondAndCache(JSON.stringify([]));
      }
      return respondAndCache(
        JSON.stringify({
          products: [],
          pagination: {
            total: 0,
            page,
            limit,
            totalPages: 0,
            hasMore: false,
            nextOffset: null,
            prevOffset: null,
            nextPage: null,
            prevPage: null,
          },
        })
      );
    }

    if (allFlag) {
      const { products } = await getUnifiedCatalog(supabase, { includeArchived, includeCost: false, includeWholesale: false });
      const filteredProducts = (products || []).filter((p) => !isWholesaleProduct(p));
      return respondAndCache(JSON.stringify(stripCostFromCatalog(filteredProducts)));
    }

    const { products, total, totalPages } = await queryCatalogProducts(supabase, {
      page,
      limit,
      category,
      stockStatus,
      search,
      sort,
      partner,
      tag,
      includeArchived,
      includeCost: false,
      includeWholesale: false,
    });

    const filteredProducts = (products || []).filter((p) => !isWholesaleProduct(p));
    const offset = (page - 1) * limit;
    const hasMore = offset + limit < total;
    return respondAndCache(
      JSON.stringify({
        products: stripCostFromCatalog(filteredProducts),
        pagination: {
          total,
          page,
          limit,
          totalPages,
          hasMore,
          nextOffset: hasMore ? offset + limit : null,
          prevOffset: offset > 0 ? Math.max(0, offset - limit) : null,
          nextPage: hasMore ? page + 1 : null,
          prevPage: page > 1 ? page - 1 : null,
        },
      })
    );
  } catch (err) {
    console.error('[Catalog API] Error:', err);
    return new Response(JSON.stringify({ error: err.message || 'Server error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }
}
