/**
 * @file productData.js
 * @description Core B2B Product and Catalog Data Service.
 * Backed by Supabase (`public.products` + `public.product_variants`) with multi-tier
 * isolate, sessionStorage, and React request caching.
 * 
 * @module productData
 */

import { cache } from 'react';
import { getProductCategorySlug } from './config.js';
import { supabase, isSupabaseConfigured } from './supabaseClient.js';
import {
  getCachedSheetDataRow,
  getOrFetchEdgeCached,
  invalidateEdgeDataCache,
  isRealSupabaseClient,
  getCatalogEpoch,
  registerCatalogMemoryInvalidator,
} from './utils/edgeDataCache.js';
import { getUnifiedCatalog } from './services/catalogRepository.js';
import { isWholesaleProduct } from './utils/categoryHelpers.js';
import { seoLandingPages } from './data/seoLandingPages.js';
import { blogPosts as defaultBlogPosts } from './data/blogPosts.js';

const safeCache = typeof cache === 'function' ? cache : (fn) => fn;

// In-memory cache for Edge Worker isolates to prevent CPU limit exceeded (Error 1102) on Cloudflare Pages
const memoryCache = new Map();
const DEFAULT_CACHE_TTL_MS = typeof window === 'undefined' ? 60 * 1000 : 5 * 60 * 1000;
const BROWSER_CACHE_PREFIX = 'weave_cache_';
const BROWSER_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes (aligned with edge cache)

function getBrowserStorageCache(key) {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(`${BROWSER_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && (Date.now() - parsed.timestamp < BROWSER_CACHE_TTL_MS)) {
      return parsed.data;
    }
  } catch (e) {
    // Ignore sessionStorage errors
  }
  return null;
}

function setBrowserStorageCache(key, data) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(`${BROWSER_CACHE_PREFIX}${key}`, JSON.stringify({
      data,
      timestamp: Date.now(),
    }));
  } catch (e) {
    // Ignore sessionStorage quota errors
  }
}

let normalizedProductsCache = null;
let normalizedProductsEpoch = null;
let normalizedProductsTimestamp = 0;
const NORMALIZED_CACHE_TTL_MS = typeof window === 'undefined' ? 60 * 1000 : 5 * 60 * 1000;

registerCatalogMemoryInvalidator(() => {
  memoryCache.clear();
  normalizedProductsCache = null;
  normalizedProductsEpoch = null;
  normalizedProductsTimestamp = 0;
});

export function clearProductDataCache() {
  memoryCache.clear();
  normalizedProductsCache = null;
  normalizedProductsEpoch = null;
  normalizedProductsTimestamp = 0;
  void invalidateEdgeDataCache([
    'catalog:supabase:active',
    'catalog:supabase:all',
    'sheet_data:config_json',
    'sheet_data:hero_json',
    'table:seller_products_approved',
  ]);
  if (typeof window !== 'undefined') {
    try {
      const keysToRemove = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith(BROWSER_CACHE_PREFIX)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch (e) {
      // Ignore
    }
  }
}

async function fetchSyncedJsonCached(id, ttlMs = DEFAULT_CACHE_TTL_MS) {
  const epoch = typeof window === 'undefined' ? await getCatalogEpoch() : null;
  const cacheKey = epoch ? `v${epoch}:json_${id}` : `json_${id}`;

  // 1. In-memory cache check (fastest)
  const cached = memoryCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < ttlMs)) {
    return cached.data;
  }

  // 2. Client-side persistent cache check (sessionStorage)
  const storageData = getBrowserStorageCache(id);
  if (storageData !== null) {
    memoryCache.set(cacheKey, { data: storageData, timestamp: Date.now() });
    return storageData;
  }

  // 3. Client-side CDN-cached Edge API fetch (/api/catalog?type=...)
  if (typeof window !== 'undefined') {
    try {
      const typeMap = {
        config_json: 'config',
        hero_json: 'hero',
      };
      const apiType = typeMap[id];
      if (apiType) {
        const res = await fetch(`/api/catalog?type=${apiType}`);
        if (res.ok) {
          const data = await res.json();
          if (data !== null) {
            memoryCache.set(cacheKey, { data, timestamp: Date.now() });
            setBrowserStorageCache(id, data);
            return data;
          }
        }
      }
    } catch (e) {
      console.warn(`[Data] /api/catalog fallback for ${id}:`, e.message);
    }
  }

  // 4. Server-side Supabase direct fetch
  const data = await fetchSyncedJson(id);
  if (data !== null) {
    memoryCache.set(cacheKey, { data, timestamp: Date.now() });
    setBrowserStorageCache(id, data);
  } else if (cached) {
    return cached.data;
  }
  return data;
}

async function fetchSyncedJson(id) {
  if (isSupabaseConfigured && supabase) {
    try {
      const data = await getCachedSheetDataRow(supabase, id);
      if (data?.csv_data) {
        return typeof data.csv_data === 'string' ? JSON.parse(data.csv_data) : data.csv_data;
      }
    } catch (err) {
      console.warn(`[Data] Supabase JSON ${id} unavailable:`, err.message);
    }
  }
  return null;
}

/**
 * High-speed paginated product retrieval.
 * Connects to the Edge-optimized /api/catalog endpoint with pagination parameters
 * to protect edge worker CPU time limits.
 */
export async function fetchPaginatedProducts({
  page = 1,
  limit = 50,
  category = '',
  search = '',
  stockStatus = '',
} = {}) {
  const params = new URLSearchParams({
    type: 'products',
    page: String(page),
    limit: String(limit),
  });
  if (category) params.set('category', category);
  if (search) params.set('search', search);
  if (stockStatus) params.set('stock_status', stockStatus);

  if (typeof window !== 'undefined') {
    try {
      const res = await fetch(`/api/catalog?${params.toString()}`);
      if (res.ok) {
        return await res.json();
      }
    } catch (e) {
      console.warn('[Data] Paginated /api/catalog fetch error, falling back to cached full list:', e.message);
    }
  }

  // Fallback for SSR / server contexts
  const allProds = await fetchProducts();
  let filtered = allProds || [];
  if (category) {
    const catLower = category.toLowerCase().trim();
    filtered = filtered.filter((p) => String(p.category || '').toLowerCase().trim() === catLower);
  }
  if (stockStatus) {
    const sLower = stockStatus.toLowerCase().trim();
    filtered = filtered.filter((p) => {
      if (sLower === 'ready-stock') return p.isReadyStock || p.stockStatusOverride === 'ready-stock';
      if (sLower === 'out-of-stock') return p.isOutOfStock || p.stockStatusOverride === 'out-of-stock';
      return (p.stockStatusOverride || '').toLowerCase() === sLower;
    });
  }
  if (search) {
    const q = search.toLowerCase().trim();
    filtered = filtered.filter((p) =>
      String(p.id || '').toLowerCase().includes(q) ||
      String(p.title || p.name || '').toLowerCase().includes(q) ||
      String(p.fabric || '').toLowerCase().includes(q)
    );
  }

  const total = filtered.length;
  const safeLimit = Math.min(250, Math.max(1, limit));
  const safePage = Math.max(1, page);
  const offset = (safePage - 1) * safeLimit;
  const paginatedSlice = filtered.slice(offset, offset + safeLimit);
  const totalPages = Math.ceil(total / safeLimit);
  const hasMore = offset + safeLimit < total;

  return {
    products: paginatedSlice,
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages,
      hasMore,
      nextOffset: hasMore ? offset + safeLimit : null,
      prevOffset: offset > 0 ? Math.max(0, offset - safeLimit) : null,
      nextPage: hasMore ? safePage + 1 : null,
      prevPage: safePage > 1 ? safePage - 1 : null,
    },
  };
}

export const fetchConfigOptions = safeCache(async function fetchConfigOptions() {
  const cachedJson = await fetchSyncedJsonCached('config_json');
  if (cachedJson) return cachedJson;
  return { priceRanges: [], categories: [], fabrics: [], weaves: [], occasions: [] };
});

function dedupeStatusTags(items) {
  const seen = new Set();
  return items.filter((item) => {
    if (!item?.key) return false;
    if (seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
}

function normalizeLoadedProduct(product, idx) {
  if (!product) return product;
  let statusTags = (product.statusTags || []).map((tag) => {
    if (tag && tag.key === 'new-arrivals') {
      return { key: 'new-arrival', label: 'New Arrival' };
    }
    if (tag && (tag.key === 'archive' || tag.key === 'archived' || tag.key === 'archieved')) {
      return { key: 'archived', label: 'Archived' };
    }
    return tag;
  });

  const hasArchivedTag = statusTags.some((t) => t.key === 'archived' || t.key === 'archive' || t.key === 'archieved');
  const isArchived = Boolean(product.isArchived || hasArchivedTag);

  if (isArchived && !hasArchivedTag) {
    statusTags = [{ key: 'archived', label: 'Archived' }, ...statusTags];
  }

  const hasNewArrivalTag = statusTags.some((t) => t.key === 'new-arrival');
  let isNew = !isArchived && Boolean(product.isNew || hasNewArrivalTag);

  if (!isNew && !isArchived && product.stockInDate) {
    const stockTime = new Date(product.stockInDate).getTime();
    if (!isNaN(stockTime) && (Date.now() - stockTime) <= 30 * 24 * 60 * 60 * 1000) {
      isNew = true;
    }
  }

  if (isNew && !hasNewArrivalTag) {
    statusTags = [{ key: 'new-arrival', label: 'New Arrival' }, ...statusTags];
  }

  const stockTimestamp = product.stockInDate ? new Date(product.stockInDate).getTime() : NaN;
  const parsedWeight = Number(product.weight);
  const resolvedWeight = (!isNaN(parsedWeight) && parsedWeight > 0) ? parsedWeight : 1.2;

  const firstVariant = product.variants?.[0] || {};
  const firstPrices = firstVariant.prices || {};
  const mrp = product.mrp ?? firstPrices.mrp ?? 0;
  const reseller_price = product.reseller_price ?? firstPrices.b2r ?? mrp;
  const base_price = product.base_price ?? mrp;
  const price = product.price ?? mrp;
  const slug = product.slug || getProductCategorySlug(product.id, product.category);
  const colors = product.colors || (product.colorOptions || []).map((entry) => entry.name).filter(Boolean);

  const { raw: _discardRaw, ...cleanProduct } = product;
  const dispatchTime = String(product.dispatchTime || '').trim();

  return {
    ...cleanProduct,
    dispatchTime,
    slug,
    price,
    base_price,
    reseller_price,
    mrp,
    colors,
    weight: resolvedWeight,
    _originalIndex: product._originalIndex !== undefined ? product._originalIndex : (typeof idx === 'number' ? idx : 0),
    _stockTimestamp: isNaN(stockTimestamp) ? 0 : stockTimestamp,
    isNew,
    isArchived,
    statusTags: dedupeStatusTags(statusTags),
  };
}

export const fetchProducts = safeCache(async function fetchProducts() {
  const serverEpoch = typeof window === 'undefined' ? await getCatalogEpoch() : null;
  if (
    normalizedProductsCache &&
    (typeof window !== 'undefined' || normalizedProductsEpoch === serverEpoch) &&
    (Date.now() - normalizedProductsTimestamp < NORMALIZED_CACHE_TTL_MS)
  ) {
    return normalizedProductsCache;
  }

  // Server-side: query Supabase products + product_variants via unified catalog repository
  if (typeof window === 'undefined' && isSupabaseConfigured && supabase) {
    try {
      const { products: unified } = await getUnifiedCatalog(supabase, {
        includeArchived: true,
        includeCost: false,
        includeWholesale: false,
      });
      if (Array.isArray(unified) && unified.length > 0) {
        const normalizedProducts = unified
          .filter((p) => !isWholesaleProduct(p))
          .map((p, idx) => normalizeLoadedProduct(p, idx));
        normalizedProductsCache = normalizedProducts;
        normalizedProductsEpoch = serverEpoch;
        normalizedProductsTimestamp = Date.now();
        return normalizedProducts;
      }
    } catch (err) {
      console.warn('[productData] getUnifiedCatalog error:', err?.message || err);
    }
    return [];
  }

  // Browser-side: check sessionStorage cache first, then /api/catalog?type=products&all=1
  if (typeof window !== 'undefined') {
    const cachedBrowser = getBrowserStorageCache('catalog_all');
    if (Array.isArray(cachedBrowser) && cachedBrowser.length > 0) {
      const normalizedProducts = cachedBrowser
        .filter((p) => !isWholesaleProduct(p))
        .map((p, idx) => normalizeLoadedProduct(p, idx));
      normalizedProductsCache = normalizedProducts;
      normalizedProductsTimestamp = Date.now();
      return normalizedProducts;
    }

    try {
      const res = await fetch('/api/catalog?type=products&all=1');
      if (res.ok) {
        const payload = await res.json();
        const items = Array.isArray(payload) ? payload : (Array.isArray(payload?.products) ? payload.products : []);
        const normalizedProducts = items
          .filter((p) => !isWholesaleProduct(p))
          .map((p, idx) => normalizeLoadedProduct(p, idx));
        normalizedProductsCache = normalizedProducts;
        normalizedProductsTimestamp = Date.now();
        setBrowserStorageCache('catalog_all', normalizedProducts);
        return normalizedProducts;
      }
    } catch (err) {
      console.warn('[productData] Browser /api/catalog fetch error:', err?.message || err);
    }
  }

  return [];
});

export const fetchHeroData = safeCache(async function fetchHeroData() {
  const cachedJson = await fetchSyncedJsonCached('hero_json');
  if (cachedJson && Array.isArray(cachedJson)) {
    return cachedJson;
  }
  return [];
});

export const fetchSupabaseBlogPosts = safeCache(async function fetchSupabaseBlogPosts() {
  const cacheKey = 'db_blog_posts';
  const cached = memoryCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < DEFAULT_CACHE_TTL_MS)) {
    return cached.data;
  }
  const storageData = getBrowserStorageCache(cacheKey);
  if (storageData !== null) {
    memoryCache.set(cacheKey, { data: storageData, timestamp: Date.now() });
    return storageData;
  }
  if (!isSupabaseConfigured || !supabase) return [];
  try {
    const data = await getOrFetchEdgeCached(
      'table:blog_posts',
      async () => {
        const { data: rows, error } = await supabase
          .from('blog_posts')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) throw error;
        return Array.isArray(rows) ? rows : [];
      },
      { ttlSeconds: 1800, r2TtlSeconds: 21600, bypass: typeof window !== 'undefined' || !isRealSupabaseClient(supabase) }
    );
    let dbResults = [];
    if (Array.isArray(data)) {
      dbResults = data.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        metaTitle: row.meta_title,
        metaDescription: row.meta_description,
        category: row.category,
        tag: row.tag,
        date: row.date,
        readTime: row.read_time,
        author: row.author,
        image: row.image,
        intro: row.intro,
        content: row.content,
        faqs: row.faqs || [],
        createdAt: row.created_at,
      }));
    }

    // Merge default static blogs with Supabase blogs (DB entries take precedence by slug)
    const mergedMap = new Map();
    (defaultBlogPosts || []).forEach((p) => {
      if (p?.slug) mergedMap.set(p.slug, p);
    });
    dbResults.forEach((p) => {
      if (p?.slug) mergedMap.set(p.slug, p);
    });

    const result = Array.from(mergedMap.values());
    memoryCache.set(cacheKey, { data: result, timestamp: Date.now() });
    setBrowserStorageCache(cacheKey, result);
    return result;
  } catch (err) {
    console.error('Error fetching Supabase blog posts:', err);
    return defaultBlogPosts || [];
  }
});

function normalizeSeoPath(path) {
  const cleaned = String(path || '/').trim();
  if (!cleaned || cleaned === 'home') return '/';
  const withSlash = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  return withSlash.replace(/\/+/g, '/').replace(/\/$/, '') || '/';
}

export const fetchSupabasePageSeoSettings = safeCache(async function fetchSupabasePageSeoSettings() {
  const cacheKey = 'db_page_seo_settings';
  const cached = memoryCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < DEFAULT_CACHE_TTL_MS)) {
    return cached.data;
  }
  const storageData = getBrowserStorageCache(cacheKey);
  if (storageData !== null) {
    memoryCache.set(cacheKey, { data: storageData, timestamp: Date.now() });
    return storageData;
  }
  if (!isSupabaseConfigured || !supabase) return [];
  try {
    const data = await getOrFetchEdgeCached(
      'table:page_seo_settings',
      async () => {
        const { data: rows, error } = await supabase
          .from('page_seo_settings')
          .select('*')
          .order('path', { ascending: true });
        if (error) {
          console.warn('Unable to select from page_seo_settings:', error.message);
          return null;
        }
        return Array.isArray(rows) ? rows : [];
      },
      { ttlSeconds: 1800, r2TtlSeconds: 21600, bypass: typeof window !== 'undefined' || !isRealSupabaseClient(supabase) }
    );
    if (!data) {
      return cached ? cached.data : [];
    }
    const result = (data || []).map((row) => ({
      id: row.id,
      path: normalizeSeoPath(row.path),
      metaTitle: row.meta_title || '',
      metaDescription: row.meta_description || '',
      ogTitle: row.og_title || '',
      ogDescription: row.og_description || '',
      imageUrl: row.image_url || '',
      canonicalPath: row.canonical_path ? normalizeSeoPath(row.canonical_path) : '',
      robotsIndex: row.robots_index !== false,
      robotsFollow: row.robots_follow !== false,
      updatedAt: row.updated_at,
    }));
    memoryCache.set(cacheKey, { data: result, timestamp: Date.now() });
    setBrowserStorageCache(cacheKey, result);
    return result;
  } catch (err) {
    console.error('Error fetching Supabase page SEO settings:', err);
    return cached ? cached.data : [];
  }
});

export async function saveSupabasePageSeoSetting(setting) {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured');

  const now = new Date().toISOString();
  const row = {
    path: normalizeSeoPath(setting.path),
    meta_title: setting.metaTitle,
    meta_description: setting.metaDescription,
    og_title: setting.ogTitle || setting.metaTitle,
    og_description: setting.ogDescription || setting.metaDescription,
    image_url: setting.imageUrl || null,
    canonical_path: setting.canonicalPath ? normalizeSeoPath(setting.canonicalPath) : normalizeSeoPath(setting.path),
    robots_index: setting.robotsIndex !== false,
    robots_follow: setting.robotsFollow !== false,
    updated_at: now,
  };

  if (setting.id) {
    row.id = setting.id;
  } else {
    row.created_at = now;
  }

  const { data, error } = await supabase
    .from('page_seo_settings')
    .upsert(row, { onConflict: 'path' })
    .select()
    .single();

  if (error) throw error;
  memoryCache.delete('db_page_seo_settings');
  void invalidateEdgeDataCache('table:page_seo_settings');
  if (typeof window !== 'undefined') {
    try { sessionStorage.removeItem(`${BROWSER_CACHE_PREFIX}db_page_seo_settings`); } catch (e) {}
  }
  return data;
}

export async function saveSupabaseBlogPost(post) {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured');
  
  const row = {
    slug: post.slug,
    title: post.title,
    meta_title: post.metaTitle,
    meta_description: post.metaDescription,
    category: post.category,
    tag: post.tag,
    date: post.date,
    read_time: post.readTime,
    author: post.author,
    image: post.image,
    intro: post.intro,
    content: post.content,
    faqs: post.faqs || [],
    created_at: post.createdAt || new Date().toISOString(),
  };

  if (post.id) {
    row.id = post.id;
  }

  const { data, error } = await supabase
    .from('blog_posts')
    .upsert(row)
    .select()
    .single();

  if (error) throw error;
  memoryCache.delete('db_blog_posts');
  void invalidateEdgeDataCache('table:blog_posts');
  if (typeof window !== 'undefined') {
    try { sessionStorage.removeItem(`${BROWSER_CACHE_PREFIX}db_blog_posts`); } catch (e) {}
  }
  return data;
}

export const fetchSupabaseLandingPages = safeCache(async function fetchSupabaseLandingPages() {
  const cacheKey = 'db_landing_pages';
  const cached = memoryCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < DEFAULT_CACHE_TTL_MS)) {
    return cached.data;
  }
  const storageData = getBrowserStorageCache(cacheKey);
  if (storageData !== null) {
    memoryCache.set(cacheKey, { data: storageData, timestamp: Date.now() });
    return storageData;
  }

  const staticPages = Object.entries(seoLandingPages).map(([slug, page]) => ({
    slug,
    metaTitle: page.metaTitle,
    metaDescription: page.metaDescription,
    ogTitle: page.ogTitle || page.metaTitle,
    ogDescription: page.ogDescription || page.metaDescription,
    imageUrl: page.imageUrl,
    canonicalPath: page.canonicalPath || ('/' + slug),
    robotsIndex: page.robotsIndex !== false,
    robotsFollow: page.robotsFollow !== false,
    h1: page.h1,
    introTitle: page.introTitle,
    introText: page.introText,
    buyerGuideTitle: page.buyerGuideTitle,
    buyerGuideSections: page.buyerGuideSections || [],
    faqs: page.faqs || [],
    filter: page.filter || {},
    comparisonSections: page.comparisonSections || [],
    catalogTitle: page.catalogTitle || '',
    catalogSubtitle: page.catalogSubtitle || ''
  }));

  const pagesMap = new Map();
  staticPages.forEach(p => pagesMap.set(p.slug, p));

  if (!isSupabaseConfigured) {
    const res = Array.from(pagesMap.values());
    memoryCache.set(cacheKey, { data: res, timestamp: Date.now() });
    setBrowserStorageCache(cacheKey, res);
    return res;
  }

  try {
    const data = await getOrFetchEdgeCached(
      'table:landing_pages',
      async () => {
        const { data: rows, error } = await supabase
          .from('landing_pages')
          .select('*')
          .order('slug', { ascending: true });
        if (error) {
          console.warn('Unable to select from landing_pages:', error.message);
          return null;
        }
        return Array.isArray(rows) ? rows : [];
      },
      { ttlSeconds: 1800, r2TtlSeconds: 21600, bypass: typeof window !== 'undefined' || !isRealSupabaseClient(supabase) }
    );
    if (!data) {
      const res = Array.from(pagesMap.values());
      memoryCache.set(cacheKey, { data: res, timestamp: Date.now() });
      setBrowserStorageCache(cacheKey, res);
      return res;
    }

    const dbPages = (data || []).map((row) => ({
      id: row.id,
      slug: row.slug,
      metaTitle: row.meta_title || '',
      metaDescription: row.meta_description || '',
      ogTitle: row.og_title || '',
      ogDescription: row.og_description || '',
      imageUrl: row.image_url || '',
      canonicalPath: row.canonical_path || '',
      robotsIndex: row.robots_index !== false,
      robotsFollow: row.robots_follow !== false,
      h1: row.h1 || '',
      introTitle: row.intro_title || '',
      introText: row.intro_text || '',
      buyerGuideTitle: row.buyer_guide_title || '',
      buyerGuideSections: row.buyer_guide_sections || [],
      faqs: row.faqs || [],
      filter: row.filter || {},
      comparisonSections: row.comparison_sections || row.comparisonSections || [],
      catalogTitle: row.catalog_title || '',
      catalogSubtitle: row.catalog_subtitle || '',
      updatedAt: row.updated_at,
    }));

    dbPages.forEach(p => pagesMap.set(p.slug, p));
    const result = Array.from(pagesMap.values());
    memoryCache.set(cacheKey, { data: result, timestamp: Date.now() });
    setBrowserStorageCache(cacheKey, result);
    return result;
  } catch (err) {
    console.error('Failed to fetch dynamic landing pages:', err);
    const res = Array.from(pagesMap.values());
    memoryCache.set(cacheKey, { data: res, timestamp: Date.now() });
    setBrowserStorageCache(cacheKey, res);
    return res;
  }
});

export async function saveSupabaseLandingPage(page) {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured');

  const now = new Date().toISOString();
  const row = {
    slug: page.slug,
    meta_title: page.metaTitle,
    meta_description: page.metaDescription,
    og_title: page.ogTitle || page.metaTitle,
    og_description: page.ogDescription || page.metaDescription,
    image_url: page.imageUrl || null,
    canonical_path: page.canonicalPath || ('/' + page.slug),
    robots_index: page.robotsIndex !== false,
    robots_follow: page.robotsFollow !== false,
    h1: page.h1,
    intro_title: page.introTitle || '',
    intro_text: page.introText || '',
    buyer_guide_title: page.buyerGuideTitle || '',
    buyer_guide_sections: page.buyerGuideSections || [],
    faqs: page.faqs || [],
    filter: page.filter || {},
    catalog_title: page.catalogTitle || null,
    catalog_subtitle: page.catalogSubtitle || null,
    updated_at: now,
  };

  if (page.id) {
    row.id = page.id;
  } else {
    row.created_at = now;
  }

  const { data, error } = await supabase
    .from('landing_pages')
    .upsert(row, { onConflict: 'slug' })
    .select()
    .single();

  if (error) throw error;
  memoryCache.delete('db_landing_pages');
  void invalidateEdgeDataCache('table:landing_pages');
  if (typeof window !== 'undefined') {
    try { sessionStorage.removeItem(`${BROWSER_CACHE_PREFIX}db_landing_pages`); } catch (e) {}
  }
  return data;
}

export async function deleteSupabaseLandingPage(slug) {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured');

  const { data, error } = await supabase
    .from('landing_pages')
    .delete()
    .eq('slug', slug)
    .select();

  if (error) throw error;
  memoryCache.delete('db_landing_pages');
  void invalidateEdgeDataCache('table:landing_pages');
  if (typeof window !== 'undefined') {
    try { sessionStorage.removeItem(`${BROWSER_CACHE_PREFIX}db_landing_pages`); } catch (e) {}
  }
  return data;
}
