/**
 * @file wholesaleRepository.js
 * @description Server-side only Wholesale Catalog Repository.
 * Reads ONLY active `category = 'Wholesale'` / `category_slug = 'wholesale'` rows
 * from Supabase using `SUPABASE_SERVICE_ROLE_KEY` (NEVER anon key).
 * Compatible with Cloudflare Pages Edge Runtime (no Node-only APIs).
 */

import { createClient } from '@supabase/supabase-js';
import { getCatalogEpoch, getOrFetchEdgeCached, isRealSupabaseClient } from '../utils/edgeDataCache.js';
import { normalizeSpecValue } from '../utils/catalogSanitizer.js';
import { normalizeProductImages } from './catalogRepository.js';

export const WHOLESALE_INDEX_THRESHOLD = 5;

const WHOLESALE_SELECT_COLS =
  'id, legacy_id, sku, slug, category_slug, title, subtitle, summary, description, category, subcategory, category_code, vendor_code, design_code, partner_name, status, base_price_inr, reseller_price_inr, single_price_inr, offer_price_inr, compare_at_price_inr, price_range, weight_grams, images, video_url, tags, seo_title, seo_description, specs, stock_status, stock_status_label, stock_in_date, sort_order, created_at, updated_at';

function resolveEnvValue(env, key) {
  if (env && typeof env === 'object' && typeof env[key] === 'string' && env[key].trim()) {
    return env[key].trim();
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[key] === 'string' && process.env[key].trim()) {
    return process.env[key].trim();
  }
  return '';
}

function getWholesaleSupabaseClient(env) {
  if (typeof window !== 'undefined') return null;

  const url = resolveEnvValue(env, 'NEXT_PUBLIC_SUPABASE_URL');
  const serviceKey = resolveEnvValue(env, 'SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) {
    return null;
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function parsePositiveInt(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num);
}

function toIsoDate(value) {
  if (!value) return null;
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

function normalizeWholesaleRow(row) {
  if (!row) return null;
  const specs = (row.specs && typeof row.specs === 'object') ? row.specs : {};
  const { imageObjects, imageUrls } = normalizeProductImages(row.images);

  const code = String(row.legacy_id || row.sku || row.id || '').trim();
  const basePrice = Number(row.base_price_inr) || 0;
  const resellerPrice = Number(row.reseller_price_inr) || 0;
  const offerPrice = row.offer_price_inr != null ? Number(row.offer_price_inr) : null;
  const price = offerPrice && offerPrice > 0
    ? offerPrice
    : (basePrice > 0 ? basePrice : resellerPrice);

  const moq = String(specs.moq || specs.MOQ || '').trim();
  const setSize = parsePositiveInt(specs.set_size ?? specs.setSize);
  const wholesaleUnit = String(specs.wholesale_unit || specs.wholesaleUnit || '').trim();
  const wholesaleNote = String(specs.wholesale_note || specs.wholesaleNote || '').trim();

  const rawTags = Array.isArray(row.tags)
    ? row.tags.map((t) => String(t || '').trim().toLowerCase().replace(/[\s_]+/g, '-')).filter(Boolean)
    : [];
  const tagSet = new Set(rawTags);

  const stockInDate = toIsoDate(row.stock_in_date);
  const updatedAt = toIsoDate(row.updated_at) || toIsoDate(row.created_at) || null;
  const stockTimestamp = stockInDate ? new Date(stockInDate).getTime() : 0;
  const isNew = tagSet.has('new-arrival') || tagSet.has('new-arrivals') ||
    (stockTimestamp > 0 && (Date.now() - stockTimestamp) <= 30 * 24 * 60 * 60 * 1000);

  return {
    id: code,
    uuid: row.id,
    sku: row.sku || code,
    code,
    slug: 'wholesale',
    category: 'Wholesale',
    categorySlug: 'wholesale',
    subcategory: normalizeSpecValue(row.subcategory || specs.type || specs.productType || ''),
    title: String(row.title || '').trim(),
    subtitle: String(row.subtitle || '').trim(),
    summary: String(row.summary || '').trim(),
    description: String(row.description || '').trim(),
    fabric: normalizeSpecValue(specs.fabric || ''),
    weave: normalizeSpecValue(specs.weave || ''),
    work: normalizeSpecValue(specs.work || ''),
    pattern: normalizeSpecValue(specs.pattern || ''),
    purity: normalizeSpecValue(specs.purity || ''),
    occasion: normalizeSpecValue(specs.occasion || ''),
    moq,
    setSize,
    wholesaleUnit,
    wholesaleNote,
    price,
    basePriceInr: basePrice,
    compareAtPrice: row.compare_at_price_inr != null ? Number(row.compare_at_price_inr) : null,
    priceRange: String(row.price_range || '').trim(),
    weightGrams: Number(row.weight_grams) > 0 ? Math.round(Number(row.weight_grams)) : null,
    length: normalizeSpecValue(specs.length || ''),
    dispatchTime: normalizeSpecValue(specs.dispatchTime || specs.dispatch_time || ''),
    images: imageUrls,
    imageObjects,
    cover: imageUrls[0] || '',
    video: String(row.video_url || '').trim(),
    tags: rawTags,
    isNew,
    isTopSeller: tagSet.has('top-seller'),
    isFastMoving: tagSet.has('fast-moving'),
    stockStatus: row.stock_status || 'in_stock',
    stockStatusLabel: row.stock_status_label || 'Ready Stock',
    stockInDate,
    updatedAt,
    _stockTimestamp: Number.isNaN(stockTimestamp) ? 0 : stockTimestamp,
    sortOrder: Number(row.sort_order) || 0,
  };
}

function buildWholesaleRateMatrix(products) {
  const list = Array.isArray(products) ? products : [];
  const groups = new Map();

  for (const p of list) {
    const fabric = String(p.fabric || '').trim() || 'Unspecified';
    const weave = String(p.weave || '').trim() || 'Unspecified';
    const key = `${fabric.toLowerCase()}::${weave.toLowerCase()}`;
    if (!groups.has(key)) {
      groups.set(key, {
        fabric,
        weave,
        lotCount: 0,
        prices: [],
        weights: [],
        moqs: new Set(),
        units: new Set(),
        lengths: new Set(),
        dispatchTimes: new Set(),
      });
    }
    const g = groups.get(key);
    g.lotCount += 1;
    if (Number(p.price) > 0) g.prices.push(Number(p.price));
    if (Number(p.weightGrams) > 0) g.weights.push(Number(p.weightGrams));
    if (p.moq) g.moqs.add(String(p.moq).trim());
    if (p.wholesaleUnit) g.units.add(String(p.wholesaleUnit).trim());
    if (p.length) g.lengths.add(String(p.length).trim());
    if (p.dispatchTime) g.dispatchTimes.add(String(p.dispatchTime).trim());
  }

  return Array.from(groups.values())
    .sort((a, b) => b.lotCount - a.lotCount || a.fabric.localeCompare(b.fabric))
    .map((g) => ({
      fabric: g.fabric,
      weave: g.weave,
      lotCount: g.lotCount,
      minPrice: g.prices.length > 0 ? Math.min(...g.prices) : null,
      maxPrice: g.prices.length > 0 ? Math.max(...g.prices) : null,
      minWeightGrams: g.weights.length > 0 ? Math.min(...g.weights) : null,
      maxWeightGrams: g.weights.length > 0 ? Math.max(...g.weights) : null,
      moqOptions: Array.from(g.moqs).sort(),
      unit: Array.from(g.units)[0] || '',
      length: Array.from(g.lengths)[0] || '',
      dispatchTime: Array.from(g.dispatchTimes)[0] || '',
    }));
}

function buildWholesaleSummary(products) {
  const list = Array.isArray(products) ? products : [];
  const totalLots = list.length;

  const prices = list.map((p) => Number(p.price) || 0).filter((n) => n > 0);
  const minPrice = prices.length > 0 ? Math.min(...prices) : null;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : null;

  const fabricSet = new Set();
  for (const p of list) {
    if (p.fabric) fabricSet.add(p.fabric);
  }
  const distinctFabrics = Array.from(fabricSet).sort((a, b) => a.localeCompare(b));

  const moqValues = Array.from(new Set(list.map((p) => p.moq).filter(Boolean)));
  const moqSummary = moqValues.length === 1
    ? moqValues[0]
    : (moqValues.length > 1 ? moqValues.slice(0, 3).join(', ') : null);

  let latestRestockDate = null;
  let latestTs = 0;
  for (const p of list) {
    const candidate = p.stockInDate || p.updatedAt;
    if (!candidate) continue;
    const ts = new Date(candidate).getTime();
    if (!Number.isNaN(ts) && ts > latestTs) {
      latestTs = ts;
      latestRestockDate = candidate;
    }
  }

  return {
    totalLots,
    minPrice,
    maxPrice,
    distinctFabrics: distinctFabrics.length,
    moqSummary,
    latestRestockDate,
    isIndexable: totalLots >= WHOLESALE_INDEX_THRESHOLD,
  };
}

/**
 * Fetches all active Wholesale products using the server-side service role key.
 * Returns [] gracefully when the service role key is missing or DB has 0 wholesale rows.
 *
 * @param {Object} [env] - Optional Cloudflare Workers / runtime env bindings
 * @returns {Promise<Array<Object>>}
 */
export async function fetchAllWholesaleProducts(env) {
  const supabase = getWholesaleSupabaseClient(env);
  if (!supabase) return [];

  const useEdgeCache = isRealSupabaseClient(supabase);
  const epoch = useEdgeCache ? await getCatalogEpoch() : '0';
  const cacheKey = `wholesale:supabase:v${epoch}:active`;

  const loadRaw = async () => {
    const allRows = [];
    const PAGE_SIZE = 1000;
    let offset = 0;

    while (true) {
      const { data: rows, error } = await supabase
        .from('products')
        .select(WHOLESALE_SELECT_COLS)
        .eq('status', 'active')
        .or('category.ilike.wholesale,category_slug.eq.wholesale')
        .order('sort_order', { ascending: true })
        .order('stock_in_date', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) {
        if (
          error.code === '42P01' ||
          error.code === 'PGRST205' ||
          String(error.message || '').includes('does not exist')
        ) {
          return [];
        }
        console.warn('[wholesaleRepository] Supabase fetch error:', error.message);
        return [];
      }

      if (!Array.isArray(rows) || rows.length === 0) break;
      allRows.push(...rows);
      if (rows.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
    }

    return allRows.map(normalizeWholesaleRow).filter(Boolean);
  };

  try {
    const items = await getOrFetchEdgeCached(cacheKey, loadRaw, {
      ttlSeconds: 300,
      r2TtlSeconds: 1800,
      bypass: !useEdgeCache,
    });
    return Array.isArray(items) ? items : [];
  } catch (err) {
    console.warn('[wholesaleRepository] fetchAllWholesaleProducts warning:', err?.message || err);
    return [];
  }
}

/**
 * Queries active Wholesale products with in-memory filtering, sorting, and pagination.
 *
 * @param {{ q?: string, fabric?: string, sort?: string, page?: number, pageSize?: number }} [params]
 * @param {Object} [env]
 */
export async function queryWholesaleProducts(params = {}, env) {
  const {
    q = '',
    fabric = '',
    sort = 'newest',
    page = 1,
    pageSize = 24,
  } = params || {};

  const safePageSize = Math.min(100, Math.max(1, parseInt(pageSize, 10) || 24));
  const safePage = Math.max(1, parseInt(page, 10) || 1);

  const allProducts = await fetchAllWholesaleProducts(env);
  const summary = buildWholesaleSummary(allProducts);

  const fabricCounts = new Map();
  for (const p of allProducts) {
    if (!p.fabric) continue;
    fabricCounts.set(p.fabric, (fabricCounts.get(p.fabric) || 0) + 1);
  }
  const fabrics = Array.from(fabricCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);

  let filtered = allProducts;

  const cleanFabric = String(fabric || '').trim().toLowerCase();
  if (cleanFabric && cleanFabric !== 'all') {
    filtered = filtered.filter((p) => String(p.fabric || '').trim().toLowerCase() === cleanFabric);
  }

  const cleanQuery = String(q || '').trim().toLowerCase();
  if (cleanQuery) {
    filtered = filtered.filter((p) => {
      const haystack = `${p.title} ${p.code} ${p.sku} ${p.fabric} ${p.weave} ${p.work} ${p.moq} ${p.wholesaleNote}`.toLowerCase();
      return haystack.includes(cleanQuery);
    });
  }

  const sorted = filtered.slice();
  const cleanSort = String(sort || 'newest').trim().toLowerCase();
  if (cleanSort === 'price-asc' || cleanSort === 'price_asc') {
    sorted.sort((a, b) => (a.price || Infinity) - (b.price || Infinity) || a.sortOrder - b.sortOrder);
  } else if (cleanSort === 'price-desc' || cleanSort === 'price_desc') {
    sorted.sort((a, b) => (b.price || 0) - (a.price || 0) || a.sortOrder - b.sortOrder);
  } else {
    sorted.sort((a, b) => (b._stockTimestamp || 0) - (a._stockTimestamp || 0) || a.sortOrder - b.sortOrder);
  }

  const total = sorted.length;
  const totalPages = total > 0 ? Math.ceil(total / safePageSize) : 0;
  const clampedPage = totalPages > 0 ? Math.min(safePage, totalPages) : 1;
  const start = (clampedPage - 1) * safePageSize;
  const items = sorted.slice(start, start + safePageSize);

  return {
    items,
    total,
    page: clampedPage,
    pageSize: safePageSize,
    totalPages,
    facets: { fabrics },
    summary,
  };
}

/**
 * Returns curated rails and summary stats for the `/wholesale` landing page.
 *
 * @param {Object} [env]
 */
export async function getWholesaleLandingData(env) {
  const allProducts = await fetchAllWholesaleProducts(env);
  const summary = buildWholesaleSummary(allProducts);

  const byNewest = allProducts
    .slice()
    .sort((a, b) => (b._stockTimestamp || 0) - (a._stockTimestamp || 0) || a.sortOrder - b.sortOrder);
  const latestLots = byNewest.slice(0, 12);

  const taggedFeatured = allProducts.filter((p) => p.isTopSeller || p.isFastMoving);
  const featuredLots = (taggedFeatured.length > 0 ? taggedFeatured : byNewest).slice(0, 12);

  const byFabric = new Map();
  for (const p of allProducts) {
    if (!p.fabric) continue;
    if (!byFabric.has(p.fabric)) byFabric.set(p.fabric, []);
    byFabric.get(p.fabric).push(p);
  }

  const fabricRails = Array.from(byFabric.entries())
    .filter(([, items]) => items.length >= 2)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([fabric, items]) => ({
      fabric,
      items: items.slice(0, 10),
      total: items.length,
    }));

  const rateMatrix = buildWholesaleRateMatrix(allProducts);

  return {
    latestLots,
    featuredLots,
    fabricRails,
    rateMatrix,
    summary,
    total: allProducts.length,
  };
}

/**
 * Returns sitemap eligibility and real lastmod date (never synthetic `new Date()`).
 *
 * @param {Object} [env]
 * @returns {Promise<{ count: number, lastmod: string|null, isIndexable: boolean }>}
 */
export async function getWholesaleSitemapInfo(env) {
  const allProducts = await fetchAllWholesaleProducts(env);
  const count = allProducts.length;

  let lastmod = null;
  let latestTs = 0;

  if (count > 0) {
    for (const p of allProducts) {
      for (const candidate of [p.updatedAt, p.stockInDate]) {
        if (!candidate) continue;
        const ts = new Date(candidate).getTime();
        if (!Number.isNaN(ts) && ts > latestTs) {
          latestTs = ts;
          lastmod = new Date(ts).toISOString();
        }
      }
    }
  }

  return {
    count,
    lastmod,
    isIndexable: count >= WHOLESALE_INDEX_THRESHOLD,
  };
}

/**
 * Fetches up to `limit` real approved `service_reviews` from Supabase.
 * NEVER falls back to seed/fabricated reviews — returns [] gracefully if empty or unavailable.
 *
 * @param {Object} [env]
 * @param {number} [limit=4]
 * @returns {Promise<Array<Object>>}
 */
export async function fetchVerifiedWholesaleReviews(env, limit = 4) {
  const supabase = getWholesaleSupabaseClient(env);
  if (!supabase) return [];

  const safeLimit = Math.min(12, Math.max(1, parseInt(limit, 10) || 4));
  const cacheKey = `wholesale:service_reviews:v2:approved:${safeLimit}`;
  const useEdgeCache = isRealSupabaseClient(supabase);

  const loadReviews = async () => {
    const { data: rows, error } = await supabase
      .from('service_reviews')
      .select('id, reviewer_name, business_name, rating, title, comment, created_at')
      .eq('status', 'approved')
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (error) {
      console.warn('[wholesaleRepository] service_reviews fetch error:', error.message);
      return null;
    }
    if (!Array.isArray(rows)) return [];

    return rows
      .filter((r) => {
        if (!r || !String(r.comment || '').trim()) return false;
        const idStr = String(r.id || '').toLowerCase();
        if (idStr.startsWith('seed-')) return false;
        return true;
      })
      .map((r) => {
        const rawBusiness = String(r.business_name || '').trim();
        const parts = rawBusiness.split(',').map((p) => p.trim()).filter(Boolean);
        const city = parts.length > 1 ? parts[parts.length - 1] : '';
        const businessName = parts.length > 1 ? parts.slice(0, -1).join(', ') : (parts[0] || '');
        return {
          id: r.id,
          reviewerName: String(r.reviewer_name || '').trim() || 'Verified Buyer',
          businessName,
          city,
          state: '',
          rating: Math.min(5, Math.max(1, Number(r.rating) || 5)),
          title: String(r.title || '').trim(),
          comment: String(r.comment || '').trim(),
          highlightTag: '',
          buyerType: 'Verified Wholesale Buyer',
          createdAt: toIsoDate(r.created_at),
        };
      });
  };

  try {
    const reviews = await getOrFetchEdgeCached(cacheKey, loadReviews, {
      ttlSeconds: 600,
      r2TtlSeconds: 3600,
      bypass: !useEdgeCache,
    });
    return Array.isArray(reviews) ? reviews : [];
  } catch (err) {
    console.warn('[wholesaleRepository] fetchVerifiedWholesaleReviews warning:', err?.message || err);
    return [];
  }
}
