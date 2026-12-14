/**
 * @file Edge API handler for serving CDN-cached catalog data.
 * Sets aggressive Cloudflare Edge & Browser cache headers to eliminate
 * Supabase PostgREST egress on catalog reads.
 */

export const runtime = 'edge';

import {
  getCachedSheetDataBatch,
  getCachedSheetDataRow,
  getOrFetchEdgeCached,
  isRealSupabaseClient,
} from '../../../src/utils/edgeDataCache.js';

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
  'Cache-Control': 'public, max-age=120, s-maxage=300, stale-while-revalidate=600',
  'CDN-Cache-Control': 'max-age=300',
  'Cloudflare-CDN-Cache-Control': 'max-age=300',
  ...corsHeaders,
};

function applyStockOverrides(products, stockRows) {
  if (!Array.isArray(products) || !Array.isArray(stockRows) || !stockRows.length) return products;
  const map = new Map();
  for (const row of stockRows) {
    if (row.product_id) {
      map.set(row.product_id, row);
    }
  }
  return products.map((product) => {
    const key = product.id || product.groupKey;
    const override = map.get(key);
    if (!override) return product;
    const stockKey = override.stock_status;
    const stockLabel = override.stock_status_label;
    const nonStockTags = (product.statusTags || []).filter(
      (tag) => !['ready-stock', 'pre-order', 'out-of-stock', 'back-soon', 'archived'].includes(tag.key)
    );
    const updatedTags = [
      { key: stockKey, label: stockLabel },
      ...nonStockTags,
    ];
    const isArchived = stockKey === 'archived' || Boolean(product.isArchived);
    if (isArchived && !updatedTags.some((t) => t.key === 'archived')) {
      updatedTags.push({ key: 'archived', label: 'Archived' });
    }
    return {
      ...product,
      stockStatusOverride: stockKey,
      stockStatusLabel: stockLabel,
      stockLastUpdatedIST: override.updated_at_ist,
      stockLastUpdated: override.updated_at,
      statusTags: updatedTags,
      isOutOfStock: stockKey === 'out-of-stock',
      isReadyStock: stockKey === 'ready-stock',
      isPreOrder: stockKey === 'pre-order',
      isBackSoon: stockKey === 'back-soon',
      isArchived: isArchived,
    };
  });
}

function transformSellerProductToCatalog(sp) {
  if (!sp || !sp.sku) return null;
  const baseSku = sp.sku;
  const colors = Array.isArray(sp.colors) ? sp.colors : [];
  const images = Array.isArray(sp.images) ? sp.images : [];
  const coverImage = sp.cover_image || images[0] || '';
  
  const colorOptions = colors.map((c) => ({
    name: c.color || 'Standard',
    image: c.image_url || coverImage,
  }));
  
  const variants = colors.map((c, idx) => ({
    code: c.sku || `${baseSku}-${idx + 1}`,
    color: c.color || '',
    image: c.image_url || coverImage,
    prices: {
      mrp: sp.wholesale_price || null,
      b2r: null,
      single: null,
      cod: null,
      offer: null,
    },
  }));
  
  return {
    id: baseSku,
    groupKey: baseSku,
    categoryCode: sp.category_code || baseSku[0] || '1',
    vendorCode: sp.seller_code,
    designCode: sp.design_code,
    category: sp.category || 'Saree',
    partner: sp.seller_name || `Vendor ${sp.seller_code}`,
    fabric: sp.fabric,
    fabricTop: sp.fabric_top,
    fabricBottom: sp.fabric_bottom,
    fabricDupatta: sp.fabric_dupatta,
    work: sp.work,
    pattern: sp.pattern,
    weave: sp.weave,
    purity: sp.purity,
    type: sp.type,
    dispatchTime: String(sp.dispatch_time || sp.dispatch || '').trim(),
    title: sp.title || `${sp.fabric} ${sp.work} ${sp.category}`,
    images: images.length ? images : (coverImage ? [coverImage] : []),
    cover: coverImage,
    variants,
    colorOptions,
    totalColors: colorOptions.length,
    status: 'Ready Stock',
    statusTags: [{ key: 'ready-stock', label: 'Ready Stock' }],
    isReadyStock: true,
    isOutOfStock: false,
    isArchived: false,
    raw: {
      ...sp,
      VID: sp.seller_code,
      B2B: sp.wholesale_price,
    },
  };
}

const catalogMemoryCache = new Map();
const CATALOG_MEMORY_TTL_MS = 5 * 60 * 1000; // 5 minutes

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'products';
    const cacheKeyStr = request.url;

    // 1. In-memory cache check (< 0.05ms CPU)
    const memCached = catalogMemoryCache.get(cacheKeyStr);
    if (memCached && (Date.now() - memCached.timestamp < CATALOG_MEMORY_TTL_MS)) {
      return new Response(memCached.body, {
        status: 200,
        headers: cdnCacheHeaders,
      });
    }

    // 2. Cloudflare Edge Cache check (shared across isolates in edge PoP)
    const cache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
    const cacheKey = new Request(request.url, { method: 'GET' });
    if (cache) {
      try {
        const match = await cache.match(cacheKey);
        if (match) return match;
      } catch (e) {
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

    const typeToKey = {
      products: 'products_json',
      config: 'config_json',
      hero: 'hero_json',
    };

    const respondAndCache = async (bodyString) => {
      catalogMemoryCache.set(cacheKeyStr, { body: bodyString, timestamp: Date.now() });
      const res = new Response(bodyString, {
        status: 200,
        headers: cdnCacheHeaders,
      });
      if (cache) {
        try {
          await cache.put(cacheKey, res.clone());
        } catch (e) {
          // Ignore cache put error
        }
      }
      return res;
    };

    // Pagination & Filter Parameters
    const pageParam = searchParams.get('page');
    const limitParam = searchParams.get('limit');
    const offsetParam = searchParams.get('offset');
    const hasPagination = pageParam !== null || limitParam !== null || offsetParam !== null || searchParams.has('paginate');

    const page = Math.max(1, parseInt(pageParam || '1', 10));
    const limit = Math.min(250, Math.max(1, parseInt(limitParam || '50', 10)));
    const offset = offsetParam !== null
      ? Math.max(0, parseInt(offsetParam, 10))
      : (page - 1) * limit;

    const categoryFilter = searchParams.get('category');
    const stockStatusFilter = searchParams.get('stock_status');
    const searchQuery = searchParams.get('search') || searchParams.get('q');

    const applyFiltersAndPagination = (items) => {
      let filtered = items;

      const includeArchived = searchParams.get('include_archived') === 'true';
      if (!includeArchived) {
        filtered = filtered.filter((p) => !p.isArchived);
      }

      if (categoryFilter) {
        const catLower = categoryFilter.toLowerCase().trim();
        filtered = filtered.filter((p) => String(p.category || '').toLowerCase().trim() === catLower);
      }

      if (stockStatusFilter) {
        const sLower = stockStatusFilter.toLowerCase().trim();
        filtered = filtered.filter((p) => {
          if (sLower === 'ready-stock') return p.isReadyStock || p.stockStatusOverride === 'ready-stock';
          if (sLower === 'out-of-stock') return p.isOutOfStock || p.stockStatusOverride === 'out-of-stock';
          return (p.stockStatusOverride || '').toLowerCase() === sLower;
        });
      }

      if (searchQuery) {
        const q = searchQuery.toLowerCase().trim();
        filtered = filtered.filter((p) =>
          String(p.id || '').toLowerCase().includes(q) ||
          String(p.title || p.name || '').toLowerCase().includes(q) ||
          String(p.fabric || '').toLowerCase().includes(q) ||
          String(p.weave || '').toLowerCase().includes(q)
        );
      }

      if (!hasPagination) {
        return { isPaginated: false, data: filtered };
      }

      const total = filtered.length;
      const totalPages = Math.ceil(total / limit);
      const paginatedSlice = filtered.slice(offset, offset + limit);
      const hasMore = offset + limit < total;

      return {
        isPaginated: true,
        data: {
          products: paginatedSlice,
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
        },
      };
    };

    if (type === 'all') {
      const useEdgeCache = isRealSupabaseClient(supabase);
      const [data, stockData, approvedSellerProds] = await Promise.all([
        getCachedSheetDataBatch(supabase, ['products_json', 'config_json', 'hero_json']),
        getOrFetchEdgeCached(
          'table:vendor_product_stock',
          async () => {
            const { data: rows } = await supabase
              .from('vendor_product_stock')
              .select('product_id, stock_status, stock_status_label, updated_at, updated_at_ist');
            return Array.isArray(rows) ? rows : [];
          },
          { ttlSeconds: 300, r2TtlSeconds: 1800, bypass: !useEdgeCache }
        ),
        getOrFetchEdgeCached(
          'table:seller_products_approved',
          async () => {
            const { data: rows } = await supabase
              .from('seller_products')
              .select('*')
              .eq('status', 'approved');
            return Array.isArray(rows) ? rows : [];
          },
          { ttlSeconds: 600, r2TtlSeconds: 3600, bypass: !useEdgeCache }
        ),
      ]);

      const result = {
        products: [],
        config: { priceRanges: [], categories: [], fabrics: [], weaves: [], occasions: [] },
        hero: [],
      };

      (data || []).forEach((row) => {
        try {
          if (row.id === 'products_json' && row.csv_data) {
            const rawProds = JSON.parse(row.csv_data);
            result.products = Array.isArray(stockData) && stockData.length > 0
              ? applyStockOverrides(rawProds, stockData)
              : rawProds;
          }
          if (row.id === 'config_json' && row.csv_data) result.config = JSON.parse(row.csv_data);
          if (row.id === 'hero_json' && row.csv_data) result.hero = JSON.parse(row.csv_data);
        } catch (e) {
          console.warn(`[Catalog API] JSON parse error on ${row.id}:`, e.message);
        }
      });

      if (Array.isArray(approvedSellerProds) && approvedSellerProds.length > 0) {
        const approvedMapped = approvedSellerProds.map(transformSellerProductToCatalog).filter(Boolean);
        result.products = [...approvedMapped, ...result.products];
      }

      const processed = applyFiltersAndPagination(result.products);
      if (processed.isPaginated) {
        result.products = processed.data.products;
        result.pagination = processed.data.pagination;
      } else {
        result.products = processed.data;
      }

      return respondAndCache(JSON.stringify(result));
    }

    if (type === 'products') {
      const useEdgeCache = isRealSupabaseClient(supabase);
      const [data, stockData, approvedSellerProds] = await Promise.all([
        getCachedSheetDataRow(supabase, 'products_json'),
        getOrFetchEdgeCached(
          'table:vendor_product_stock',
          async () => {
            const { data: rows } = await supabase
              .from('vendor_product_stock')
              .select('product_id, stock_status, stock_status_label, updated_at, updated_at_ist');
            return Array.isArray(rows) ? rows : [];
          },
          { ttlSeconds: 300, r2TtlSeconds: 1800, bypass: !useEdgeCache }
        ),
        getOrFetchEdgeCached(
          'table:seller_products_approved',
          async () => {
            const { data: rows } = await supabase
              .from('seller_products')
              .select('*')
              .eq('status', 'approved');
            return Array.isArray(rows) ? rows : [];
          },
          { ttlSeconds: 600, r2TtlSeconds: 3600, bypass: !useEdgeCache }
        ),
      ]);

      let products = [];
      try {
        products = typeof data?.csv_data === 'string'
          ? JSON.parse(data.csv_data || '[]')
          : (Array.isArray(data?.csv_data) ? data.csv_data : []);
      } catch (e) {
        products = [];
      }

      if (Array.isArray(stockData) && stockData.length > 0) {
        products = applyStockOverrides(products, stockData);
      }

      if (Array.isArray(approvedSellerProds) && approvedSellerProds.length > 0) {
        const approvedMapped = approvedSellerProds.map(transformSellerProductToCatalog).filter(Boolean);
        products = [...approvedMapped, ...products];
      }

      const processed = applyFiltersAndPagination(products);
      const responsePayload = processed.isPaginated ? processed.data : processed.data;

      return respondAndCache(JSON.stringify(responsePayload));
    }

    if (type === 'stock') {
      const useEdgeCache = isRealSupabaseClient(supabase);
      const rows = await getOrFetchEdgeCached(
        'table:vendor_product_stock_full',
        async () => {
          const { data: stockRows, error } = await supabase
            .from('vendor_product_stock')
            .select('*');
          if (error) return null;
          return Array.isArray(stockRows) ? stockRows : [];
        },
        { ttlSeconds: 300, r2TtlSeconds: 1800, bypass: !useEdgeCache }
      );
      return respondAndCache(JSON.stringify(Array.isArray(rows) ? rows : []));
    }

    const targetKey = typeToKey[type] || 'products_json';
    const data = await getCachedSheetDataRow(supabase, targetKey);

    const rawJson = typeof data?.csv_data === 'string'
      ? data.csv_data
      : (data?.csv_data ? JSON.stringify(data.csv_data) : (type === 'hero' ? '[]' : '{}'));
    return respondAndCache(rawJson);
  } catch (err) {
    console.error('[Catalog API] Error:', err);
    return new Response(JSON.stringify({ error: err.message || 'Server error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }
}
