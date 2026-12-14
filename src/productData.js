/**
 * @file productData.js
 * @description Core B2B Product and Catalog Data Service.
 * Orchestrates CSV ingestion from Google Sheets config, parsing and normalizing product codes,
 * variants, status tags, stock-in dates, and images, and manages background auto-synchronization
 * to the Supabase database.
 * 
 * @module productData
 */

import { cache } from 'react';
import { categoryCodes, csvUrl, heroCsvUrl, configCsvUrl, categoryCsvUrls, getProductCategorySlug } from './config.js';
import { supabase, isSupabaseConfigured } from './supabaseClient.js';
import {
  getCachedSheetDataRow,
  getOrFetchEdgeCached,
  invalidateEdgeDataCache,
  invalidateSheetDataCache,
  isRealSupabaseClient,
} from './utils/edgeDataCache.js';
import { seoLandingPages } from './data/seoLandingPages.js';
import { blogPosts as defaultBlogPosts } from './data/blogPosts.js';

const safeCache = typeof cache === 'function' ? cache : (fn) => fn;

const moneyColumns = {
  mrp: 'B2B',
  b2r: 'B2C',
  single: 'D2C',
  cod: 'COD',
  offer: 'Offer',
};

// In-memory cache for Edge Worker isolates to prevent CPU limit exceeded (Error 1102) on Cloudflare Pages
const memoryCache = new Map();
const DEFAULT_CACHE_TTL_MS = typeof window === 'undefined' ? 15 * 60 * 1000 : 5 * 60 * 1000;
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
let normalizedProductsTimestamp = 0;
const NORMALIZED_CACHE_TTL_MS = typeof window === 'undefined' ? 15 * 60 * 1000 : 5 * 60 * 1000;

export function clearProductDataCache() {
  memoryCache.clear();
  normalizedProductsCache = null;
  normalizedProductsTimestamp = 0;
  void invalidateEdgeDataCache([
    'sheet_data:products_json',
    'sheet_data:config_json',
    'sheet_data:hero_json',
    'sheet_data:stock_map',
    'table:vendor_product_stock',
    'table:vendor_product_stock_full',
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
  const cacheKey = `json_${id}`;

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
        products_json: 'products',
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

export function checkIsRowArchived(row) {
  if (!row || typeof row !== 'object') return false;
  for (const [key, val] of Object.entries(row)) {
    if (!val) continue;
    const normKey = key.toLowerCase().replace(/[\s_-]+/g, '');
    const normVal = String(val).toLowerCase().trim();
    if (normKey === 'archive' || normKey === 'archived' || normKey === 'isarchived' || normKey === 'archivestatus') {
      if (['true', 'yes', 'y', '1', 'archive', 'archived', 'archieved', 'hidden', 'inactive'].includes(normVal)) {
        return true;
      }
    }
    if (normKey === 'status' || normKey === 'tag' || normKey === 'stockstatus' || normKey === 'visibility' || normKey === 'stock') {
      if (normVal.includes('archiv')) {
        return true;
      }
      const tokens = normVal.split(/[,|/\n\r]+/).map((t) => t.trim()).filter(Boolean);
      if (tokens.some((t) => ['archive', 'archived', 'archieved', 'hidden', 'inactive', 'disabled', 'draft', 'delisted', 'deactivated', 'closed'].includes(t))) {
        return true;
      }
    }
  }
  return false;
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
  const hasRawArchive = Boolean(product.isArchived || hasArchivedTag || checkIsRowArchived(product.raw));
  const isArchived = Boolean(product.isArchived || hasArchivedTag || hasRawArchive);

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

  // Safely prune raw row if present in payload
  const { raw: _discardRaw, ...cleanProduct } = product;
  const dispatchTime = String(
    product.dispatchTime || product.raw?.Dispatch || product.raw?.dispatch || ''
  ).trim();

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
    weight: (sp.weight && !isNaN(Number(sp.weight)) && Number(sp.weight) > 0) ? Number(sp.weight) : 1.2,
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

export const fetchProducts = safeCache(async function fetchProducts() {
  if (normalizedProductsCache && (Date.now() - normalizedProductsTimestamp < NORMALIZED_CACHE_TTL_MS)) {
    return normalizedProductsCache;
  }

  const cachedJson = await fetchSyncedJsonCached('products_json');
  if (cachedJson && Array.isArray(cachedJson)) {
    let normalizedProducts = cachedJson.map((p, idx) => normalizeLoadedProduct(p, idx));

    // Server-side: merge approved seller products and vendor stock overrides directly from Supabase
    // so SSR-rendered pages immediately reflect approved seller items and archived / stock status.
    // Protected by ISR cache (revalidate=300) — the DB is queried at most once per 5 min.
    if (typeof window === 'undefined' && isSupabaseConfigured && supabase) {
      try {
        const useEdgeCache = isRealSupabaseClient(supabase);
        const [stockRows, approvedSellerProds] = await Promise.all([
          getOrFetchEdgeCached(
            'table:vendor_product_stock',
            async () => {
              const { data } = await supabase
                .from('vendor_product_stock')
                .select('product_id, stock_status, stock_status_label, updated_at, updated_at_ist');
              return Array.isArray(data) ? data : [];
            },
            { ttlSeconds: 300, r2TtlSeconds: 1800, bypass: !useEdgeCache }
          ),
          getOrFetchEdgeCached(
            'table:seller_products_approved',
            async () => {
              const { data } = await supabase
                .from('seller_products')
                .select('*')
                .eq('status', 'approved');
              return Array.isArray(data) ? data : [];
            },
            { ttlSeconds: 600, r2TtlSeconds: 3600, bypass: !useEdgeCache }
          ),
        ]);

        if (Array.isArray(approvedSellerProds) && approvedSellerProds.length > 0) {
          const sellerMapped = approvedSellerProds
            .map(transformSellerProductToCatalog)
            .filter(Boolean)
            .map((p, idx) => normalizeLoadedProduct(p, normalizedProducts.length + idx));
          normalizedProducts = [...sellerMapped, ...normalizedProducts];
        }

        if (Array.isArray(stockRows) && stockRows.length > 0) {
          const stockMap = new Map();
          for (const row of stockRows) {
            if (row.product_id) stockMap.set(row.product_id, row);
          }
          normalizedProducts = normalizedProducts.map((product) => {
            const key = product.id || product.groupKey;
            const row = stockMap.get(key);
            if (!row) return product;
            const stockKey = row.stock_status;
            const stockLabel = row.stock_status_label;
            const nonStockTags = (product.statusTags || []).filter(
              (tag) => !['ready-stock', 'pre-order', 'out-of-stock', 'back-soon', 'archived'].includes(tag.key)
            );
            const isArchived = stockKey === 'archived' || Boolean(product.isArchived);
            const updatedTags = [{ key: stockKey, label: stockLabel }, ...nonStockTags];
            if (isArchived && !updatedTags.some((t) => t.key === 'archived')) {
              updatedTags.push({ key: 'archived', label: 'Archived' });
            }
            return {
              ...product,
              stockStatusOverride: stockKey,
              stockStatusLabel: stockLabel,
              stockLastUpdatedIST: row.updated_at_ist || '',
              stockLastUpdated: row.updated_at || '',
              statusTags: updatedTags,
              isOutOfStock: stockKey === 'out-of-stock',
              isReadyStock: stockKey === 'ready-stock',
              isPreOrder: stockKey === 'pre-order',
              isBackSoon: stockKey === 'back-soon',
              isArchived,
            };
          });
        }
      } catch (e) {
        console.warn('[productData] Server-side vendor stock merge skipped:', e?.message || e);
      }
    }

    // Client-side: check localStorage for vendor stock overrides
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('weave365_vendor_product_stock');
        if (raw) {
          const overrides = JSON.parse(raw);
          if (overrides && Object.keys(overrides).length > 0) {
            return normalizedProducts.map((product) => {
              const key = product.id || product.groupKey;
              const override = overrides[key];
              if (!override) return product;
              const stockKey = override.stockStatus;
              const stockLabel = override.stockStatusLabel;
              const nonStockTags = (product.statusTags || []).filter(
                (tag) => !['ready-stock', 'pre-order', 'out-of-stock', 'back-soon', 'archived'].includes(tag.key)
              );
              const isArchived = stockKey === 'archived' || Boolean(product.isArchived);
              const updatedTags = [{ key: stockKey, label: stockLabel }, ...nonStockTags];
              if (isArchived && !updatedTags.some((t) => t.key === 'archived')) {
                updatedTags.push({ key: 'archived', label: 'Archived' });
              }
              return {
                ...product,
                stockStatusOverride: stockKey,
                stockStatusLabel: stockLabel,
                stockLastUpdatedIST: override.updatedAtIST,
                stockLastUpdated: override.updatedAt,
                statusTags: updatedTags,
                isOutOfStock: stockKey === 'out-of-stock',
                isReadyStock: stockKey === 'ready-stock',
                isPreOrder: stockKey === 'pre-order',
                isBackSoon: stockKey === 'back-soon',
                isArchived,
              };
            });
          }
        }
      } catch (e) {
        // Fallback to normalizedProducts
      }
    }
    normalizedProductsCache = normalizedProducts;
    normalizedProductsTimestamp = Date.now();
    return normalizedProducts;
  }
  return [];
});

export async function parseProductCsv(text) {
  const Papa = (await import('papaparse')).default;
  const parsed = Papa.parse(text, {
    header: true,
    skipEmptyLines: false,
    transformHeader: normalizeCsvHeader,
  });

  if (parsed.errors.length) {
    throw new Error(parsed.errors[0].message);
  }

  const products = new Map();
  let currentGroupKey = null;

  for (const rawRow of parsed.data) {
    const row = normalizeRow(rawRow);
    const hasVariantCol = Boolean(row.Variant || row.variant);
    const firstVariantCode = (function() {
      if (!hasVariantCol) return '';
      const segs = String(row.Variant || row.variant || '').split('|').map(s => s.trim()).filter(Boolean);
      if (!segs.length) return '';
      const idx = segs[0].indexOf(':');
      return idx === -1 ? segs[0] : segs[0].substring(0, idx).trim();
    })();

    const hasProductData = Boolean(row.Code) || Boolean(firstVariantCode) || Boolean(row['Pre Code']) || Boolean(row.Category);

    if (!hasProductData) {
      const coverImage = driveImageUrl(row['Cover Image'] || row.Cover);
      const imagesRawStr = String(row['Product Images'] || row['Product Link'] || row.Color || '').trim();
      const imageUrls = imagesRawStr.split('|').map(s => s.trim()).filter(Boolean);
      const images = unique([coverImage, ...imageUrls.map(url => driveImageUrl(url))]);

      if (images.length > 0 && currentGroupKey && products.has(currentGroupKey)) {
        products.get(currentGroupKey).images.push(...images);
      }
      continue;
    }

    const { colorEntries, variants: rowVariants, images } = parseRowMediaAndVariants(row);

    const primaryCode = row.Code || firstVariantCode;
    const primaryColorName = rowVariants[0]?.color || getPrimaryColorName(row.Color);
    const codeInfo = parseCode(primaryCode, row['Pre Code'], primaryColorName);
    const groupKey = codeInfo.groupKey;
    currentGroupKey = groupKey;

    const existing = products.get(groupKey);
    if (existing) {
      for (const rv of rowVariants) {
        if (!existing.variants.some(v => v.code === rv.code)) {
          existing.variants.push(rv);
        }
      }
      if (images.length > 0) existing.images.push(...images);
      existing.colorOptions.push(...colorEntries);
      const parsedTotalColors = parseTotalColors(row.Color || row.Col || row.Variant || row.variant, colorEntries);
      if (parsedTotalColors > 0 && existing.totalColors === null) {
        existing.totalColors = parsedTotalColors;
      }
      if (!existing.isArchived && checkIsRowArchived(row)) {
        existing.isArchived = true;
        if (!existing.statusTags.some(t => t.key === 'archived')) {
          existing.statusTags.push({ key: 'archived', label: 'Archived' });
        }
      }
      if (!existing.dispatchTime) {
        const rowDispatch = readDispatchTime(row);
        if (rowDispatch) existing.dispatchTime = rowDispatch;
      }
      continue;
    }

    const category = row.Category || categoryCodes[codeInfo.category] || 'Saree';

    // Check if the row has any explicit archive column or tag
    const isExplicitlyArchived = checkIsRowArchived(row);

    const rawStatus = [row.Tag, row.Status, row['Stock Status'], row.StockStatus, row.Archive, row.Archived]
      .filter(Boolean)
      .join(',');
    let initialStatusTags = parseStatusTags(rawStatus);
    if (isExplicitlyArchived && !initialStatusTags.some(t => t.key === 'archived')) {
      initialStatusTags.push({ key: 'archived', label: 'Archived' });
    }

    const video = (function() {
      const key = Object.keys(row).find(k => {
        const norm = k.trim().toLowerCase().replace(/\s+/g, '');
        return norm === 'productvideo';
      }) || 'Product Video';
      return row[key] || '';
    })();

    const product = {
      id: groupKey,
      groupKey,
      categoryCode: codeInfo.category,
      vendorCode: row.VID || row.vid || row['Vendor ID'] || row['Vendor Code'] || codeInfo.vendor,
      designCode: codeInfo.design,
      category,
      subCategory: row['Sub Category'],
      partner: row.Partner || row.partner || row['Vendor Name'] || row.Vendor || '',
      style: row.Style,
      occasion: row.Occasion,
      fabric: row.Fabric,
      fabricTop: readCsvValue(row, 'Fabric Top', 'FabricTop'),
      fabricBottom: readCsvValue(row, 'Fabric Bottom', 'FabricBottom'),
      fabricDupatta: readCsvValue(row, 'Fabric Dupatta', 'FabricDupatta'),
      work: row.Work,
      pattern: row.Pattern,
      weave: row.Weave || row.weave || row.WEAVE || '',
      purity: row.Purity,
      type: row.Type,
      status: rawStatus,
      statusTags: initialStatusTags,
      isArchived: isExplicitlyArchived,
      stockInDate: parseStockInDate(row),
      title: productTitle(row, category),
      metaTitle: row['Meta Title'] || '',
      metaDescription: row['Meta Description'] || '',
      summary: row.Summary || wholesaleSummary(row),
      description: row.Description || wholesaleDescription(row),
      subtitle: row.Title || category,
      images: images,
      video: formatYoutubeUrl(video),
      variants: rowVariants,
      colorOptions: colorEntries,
      weight: (function() {
        const key = Object.keys(row).find(k => k.trim().toLowerCase() === 'weight') || 'Weight';
        const val = String(row[key] || '').replace(/[^\d.]/g, '');
        return val ? Number(val) : 1.2;
      })(),
      totalColors: parseTotalColors(row.Col || row.Color, colorEntries),
      quantity: (function() {
        const key = Object.keys(row).find(k => {
          const lo = k.trim().toLowerCase();
          return lo === 'quantity' || lo === 'qty' || lo === 'set qty' || lo === 'designs';
        });
        const val = String(row[key] || '').replace(/[^\d.]/g, '');
        return val ? Number(val) : null;
      })(),
      priceRange: (function() {
        const key = Object.keys(row).find(k => {
          const norm = k.trim().toLowerCase().replace(/\s+/g, '');
          return norm === 'pricerange';
        });
        if (row[key]) return String(row[key]).trim();
        
        // Derive from B2B price (mrp)
        const price = Number(String(row.B2B || '').replace(/[^\d.]/g, '')) || 0;
        if (price >= 10000) return '₹10,000+';
        if (price >= 5000) return '₹5,000 \u2013 ₹9,999';
        if (price >= 3000) return '₹3,000 \u2013 ₹4,999';
        if (price >= 2000) return '₹2,000 \u2013 ₹2,999';
        if (price >= 1000) return '₹1,000 \u2013 ₹1,999';
        if (price >= 500) return '₹500 \u2013 ₹999';
        return 'Below ₹500';
      })(),
      comboDiscount: (function() {
        const key = Object.keys(row).find(k => k.trim().toLowerCase() === 'combo');
        if (!key) return 0;
        const val = String(row[key] || '').replace(/[^\d.]/g, '');
        return val ? Number(val) : 0;
      })(),
      cost: (function() {
        const key = Object.keys(row).find(k => {
          const lo = k.trim().toLowerCase().replace(/[\s_-]+/g, '');
          return lo === 'cost' || lo === 'costprice';
        });
        if (key && row[key]) {
          const num = Number(String(row[key]).replace(/[^\d.]/g, ''));
          return Number.isFinite(num) && num > 0 ? num : null;
        }
        return null;
      })(),
      pcSet: readCsvValue(row, 'Pc / Set', 'pc_set', 'Pc/Set') || '',
      length: readCsvValue(row, 'Length', 'Saree Length', 'saree_length') || '6.3m (incl. 85cm blouse)',
      dispatchTime: readDispatchTime(row),
      csvColors: [row.Color, row.Col, row.Colors, row['Colors Name List']].map(s => String(s || '').trim()).filter(Boolean),
    };

    products.set(groupKey, product);
  }

  const now = new Date();
  return Array.from(products.values()).map((product, idx) => {
    const baseStatusTags = dedupeStatusTags(product.statusTags);
    const statusKeys = new Set(baseStatusTags.map((tag) => tag.key));
    const isOutOfStock = statusKeys.has('out-of-stock');
    const isFastMoving = statusKeys.has('high-demand') || statusKeys.has('fast-moving');
    const isLowMoq = statusKeys.has('low-moq');
    const isPreOrder = statusKeys.has('pre-order');
    const isReadyStock = statusKeys.has('ready-stock');
    const isDealOfDay = statusKeys.has('todays-deal');
    const isTopSeller = statusKeys.has('bestseller');
    const isManualNew = statusKeys.has('new-arrival') || statusKeys.has('new-arrivals');
    const isArchived = Boolean(product.isArchived) || statusKeys.has('archived') || statusKeys.has('archive');

    const stockTime = product.stockInDate ? new Date(product.stockInDate).getTime() : NaN;
    const isDateNew = !isArchived && !isNaN(stockTime)
      ? (now.getTime() - stockTime) <= 30 * 24 * 60 * 60 * 1000
      : false;

    const isNew = !isArchived && (isManualNew || isDateNew);
    const statusTags = isNew && !isManualNew
      ? dedupeStatusTags([{ key: 'new-arrival', label: 'New Arrival' }, ...baseStatusTags])
      : baseStatusTags;
    const normalizedColorOptions = dedupeColorOptions(product.colorOptions).map((entry) => ({
      ...entry,
      image: driveImageUrl(entry.image),
    }));
    const normalizedImages = unique([
      ...product.images,
      ...normalizedColorOptions.map((entry) => entry.image),
    ]);
    const firstColorName = normalizedColorOptions[0]?.name || '';

    const firstVariant = product.variants?.[0] || {};
    const firstPrices = firstVariant.prices || {};
    const mrp = firstPrices.mrp || 0;
    const reseller_price = firstPrices.b2r || mrp;
    const base_price = mrp;
    const price = mrp;
    const slug = getProductCategorySlug(product.id, product.category);
    const colors = normalizedColorOptions.map((entry) => entry.name).filter(Boolean);

    // Explicitly omit the raw spreadsheet row from stored catalog JSON
    const { raw: _discardRaw, ...cleanProduct } = product;

    return {
      ...cleanProduct,
      slug,
      price,
      base_price,
      reseller_price,
      mrp,
      colors,
      _originalIndex: idx,
      _stockTimestamp: isNaN(stockTime) ? 0 : stockTime,
      isNew,
      isOutOfStock,
      isFastMoving,
      isLowMoq,
      isPreOrder,
      isReadyStock,
      isDealOfDay,
      isTopSeller,
      isArchived,
      statusTags,
      colorOptions: normalizedColorOptions,
      totalColors: product.totalColors || normalizedColorOptions.length || null,
      images: normalizedImages,
      variants: product.variants.map((variant, index) => ({
        ...variant,
        color: variant.color || firstColorName,
        image: variant.image || normalizedImages[index] || normalizedImages[0],
      })),
    };
  });
}

function normalizeRow(row) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key.trim(), String(value || '').trim()]),
  );
}

const STANDARD_CSV_HEADERS = [
  'ID', 'Code', 'Stock In', 'Tag', 'Variant', 'Color',
  'VID', 'Partner', 'Mobile', 'Pc / Set', 'Cost', 'B2B',
  'B2C', 'D2C', 'Offer', 'COD', 'Quantity', 'Weight'
];

function normalizeCsvHeader(header, index) {
  const trimmed = String(header || '').trim();
  if (trimmed) return trimmed;
  if (typeof index === 'number' && index < STANDARD_CSV_HEADERS.length) {
    return STANDARD_CSV_HEADERS[index];
  }
  return `__empty_${index}`;
}

function readCsvValue(row, ...keys) {
  for (const key of keys) {
    const value = String(row[key] || '').trim();
    if (value) return value;
  }
  return '';
}

function readDispatchTime(row) {
  if (!row || typeof row !== 'object') return '';
  const key = Object.keys(row).find((k) => {
    const norm = k.trim().toLowerCase().replace(/[\s_-]+/g, '');
    return norm === 'dispatch' || norm === 'dispatchtime' || norm === 'dispatchdays';
  });
  return key ? String(row[key] || '').trim() : '';
}

function normalizeHeroType(rawType, imageName) {
  const type = String(rawType || '').trim().toLowerCase();
  const name = String(imageName || '').trim().toLowerCase();

  if (type === 'desktop' || type === 'hero desktop' || type === 'banner desktop') {
    return 'banner';
  }

  if (type === 'mobile' || type === 'hero mobile' || type === 'banner mobile') {
    return 'banner mobile';
  }

  if ((type === 'category' || type === 'categories') && name) {
    return name;
  }

  return type || 'banner';
}

function parseCode(code = '', preCode = '', color = '') {
  const cleanCode = String(code || '').replace(/\s+/g, '');
  const cleanPreCode = String(preCode || '').replace(/\s+/g, '');
  let base = cleanPreCode;
  let colorCode = String(color || '').trim();

  if (cleanCode.includes('-')) {
    const [beforeDash, afterDash] = cleanCode.split('-');
    base = beforeDash;
    colorCode = afterDash || colorCode;
  } else if (!base && cleanCode.length > 6) {
    base = cleanCode.slice(0, 6);
    colorCode = cleanCode.slice(6) || colorCode;
  } else if (!base) {
    base = cleanCode;
  }

  const category = base.slice(0, 1) || '1';
  const vendor = base.slice(1, 3) || '00';
  const design = base.slice(3, 6) || base.slice(3) || '000';

  return {
    category,
    vendor,
    design,
    color: colorCode,
    groupKey: `${category}${vendor}${design}`,
    variantCode: cleanCode || `${category}${vendor}${design}${colorCode}`,
  };
}

function productTitle(row, category) {
  if (row.Name) return row.Name;
  if (row['Product Name']) return row['Product Name'];
  if (row.Title) return row.Title;

  const parts = [row.Fabric, row.Occasion, category].filter(Boolean);
  return parts.length ? parts.join(' ') : 'Premium Saree';
}

function wholesaleSummary(row) {
  const pieces = [row.Fabric, row.Work, row.Pattern].filter(Boolean);
  return pieces.length ? pieces.join(' / ') : 'Premium wholesale design for resellers.';
}

function wholesaleDescription(row) {
  const details = [row.Fabric, row.Work, row.Pattern, row.Weave, row.Purity].filter(Boolean);
  return details.length
    ? `A refined ${details.join(', ')} piece curated for wholesale and single-unit orders.`
    : 'A refined saree curated for wholesale and single-unit orders.';
}

function parsePrice(value) {
  const cleaned = String(value || '').replace(/[^\d.]/g, '');
  return cleaned ? Number(cleaned) : null;
}

function isCoverVariantCode(code = '') {
  return /-0$/i.test(String(code || '').trim());
}

function parseRowMediaAndVariants(row) {
  const imagesRawStr = String(row['Product Images'] || row['Product Link'] || '').trim();
  const rawImageUrls = imagesRawStr ? imagesRawStr.split('|').map(s => s.trim()).filter(Boolean) : [];
  
  // If row.Color actually has URL strings in legacy sheets, only use if it has http/drive
  if (rawImageUrls.length === 0 && row.Color && (row.Color.includes('http') || row.Color.includes('drive.google.com'))) {
    rawImageUrls.push(...String(row.Color).split('|').map(s => s.trim()).filter(Boolean));
  }

  const imageUrls = rawImageUrls.map(url => driveImageUrl(url)).filter(Boolean);
  
  // 0th index of the URL list is treated as the cover image only
  const coverImage = driveImageUrl(row['Cover Image'] || row.Cover || imageUrls[0] || '');
  
  let colorEntries = [];
  let rowVariants = [];
  
  const variantColValue = row.Variant || row.variant || '';
  
  if (variantColValue) {
    const variantSegments = String(variantColValue).split('|').map(s => s.trim()).filter(Boolean);
    const parsedVariants = variantSegments.map(seg => {
      const idx = seg.indexOf(':');
      if (idx === -1) {
        return { code: seg, color: '' };
      }
      return {
        code: seg.substring(0, idx).trim(),
        color: seg.substring(idx + 1).trim()
      };
    });
    
    const hasSubVariants = parsedVariants.some(pv => pv.code && pv.code.includes('-'));
    
    // First variant image starts at index 1 for fallback, cover is index 0
    const firstVariantImage = imageUrls[1] ? driveImageUrl(imageUrls[1]) : coverImage;
    
    for (let i = 0; i < parsedVariants.length; i++) {
      const pv = parsedVariants[i];
      // Index i matches imageUrls[i] directly
      const rawImg = imageUrls[i] || '';
      const imgUrl = rawImg ? driveImageUrl(rawImg) : (i === 0 ? coverImage : firstVariantImage);
      
      const pvCodeInfo = parseCode(pv.code, row['Pre Code'], pv.color);
      const variantCode = pv.code || pvCodeInfo.variantCode;
      
      const isExplicitCover = isCoverVariantCode(variantCode);
      const isDynamicCover = hasSubVariants && !String(variantCode).includes('-');
      const isCoverVariant = isExplicitCover || isDynamicCover;

      // The -0 code is reserved for the cover image, not an orderable color.
      if (pv.color && !isCoverVariant) {
        colorEntries.push({
          name: pv.color,
          image: imgUrl,
        });
      }
      
      if (!isExplicitCover) {
        rowVariants.push({
          code: variantCode,
          preCode: row['Pre Code'],
          color: pv.color || pvCodeInfo.color || '',
          image: imgUrl,
          prices: {
            mrp: parsePrice(row[moneyColumns.mrp]),
            b2r: parsePrice(row[moneyColumns.b2r]),
            single: parsePrice(row[moneyColumns.single]),
            cod: parsePrice(row[moneyColumns.cod]),
            offer: parsePrice(row[moneyColumns.offer]),
            cost: parsePrice(row.Cost || row.cost || row['Cost Price'] || row['Cost'] || ''),
          },
        });
      }
    }
  } else {
    // Single variant fallback: Color is row.Color, image is coverImage or imageUrls[0]
    const primaryImage = coverImage;
    
    const colorName = String(row.Color || row.Col || '').trim();
    const primaryColorName = (colorName && !colorName.includes('/') && !colorName.includes('http') && !colorName.includes(':') && !/^\d+$/.test(colorName)) ? colorName : '';
    
    const codeInfo = parseCode(row.Code, row['Pre Code'], primaryColorName);
    
    rowVariants.push({
      code: row.Code || codeInfo.variantCode,
      preCode: row['Pre Code'],
      color: primaryColorName,
      image: primaryImage,
      prices: {
        mrp: parsePrice(row[moneyColumns.mrp]),
        b2r: parsePrice(row[moneyColumns.b2r]),
        single: parsePrice(row[moneyColumns.single]),
        cod: parsePrice(row[moneyColumns.cod]),
        offer: parsePrice(row[moneyColumns.offer]),
        cost: parsePrice(row.Cost || row.cost || row['Cost Price'] || row['Cost'] || ''),
      },
    });
    
    if (primaryColorName) {
      colorEntries.push({
        name: primaryColorName,
        image: primaryImage,
      });
    }
  }
  
  const rawImagesParsed = imageUrls.map(url => driveImageUrl(url)).filter(Boolean);
  const images = unique([coverImage, ...rawImagesParsed]);
  
  return {
    colorEntries,
    variants: rowVariants,
    images,
  };
}

function parseTotalColors(value, colorEntries = []) {
  if (colorEntries.length > 0) return colorEntries.length;

  const rawValue = String(value || '').trim();
  if (rawValue.includes('|') || rawValue.includes(':')) {
    const parsed = rawValue.split('|').map(s => s.trim()).filter(Boolean).length;
    if (parsed > 0) return parsed;
  }
  const parsed = parseInt(rawValue, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function getPrimaryColorName(value) {
  const val = String(value || '').trim();
  if (val.includes('/') || val.includes('http') || val.includes(':')) {
    return '';
  }
  return val;
}

function dedupeColorOptions(items) {
  const seen = new Set();
  return items.filter((item) => {
    if (!item?.name && !item?.image) return false;
    const key = `${item.name}|${item.image}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseStatusTags(value) {
  const rawValue = String(value || '').trim();
  if (!rawValue) return [];

  const parts = rawValue.split(/[,|/]+/).map((part) => part.trim()).filter(Boolean);
  return parts
    .map(normalizeStatusTag)
    .filter(Boolean);
}

function normalizeStatusTag(value) {
  const normalized = String(value || '')
    .toLowerCase()
    .replace(/[‘’']/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const tagMap = {
    'new arrival': { key: 'new-arrival', label: 'New Arrival' },
    'new arrivals': { key: 'new-arrival', label: 'New Arrival' },
    'new': { key: 'new-arrival', label: 'New Arrival' },
    'new launch': { key: 'new-arrival', label: 'New Arrival' },
    'new launches': { key: 'new-arrival', label: 'New Arrival' },
    'latest': { key: 'new-arrival', label: 'New Arrival' },
    'latest arrival': { key: 'new-arrival', label: 'New Arrival' },
    'latest arrivals': { key: 'new-arrival', label: 'New Arrival' },
    'best seller': { key: 'bestseller', label: 'Best Seller' },
    'bestseller': { key: 'bestseller', label: 'Best Seller' },
    'best sellers': { key: 'bestseller', label: 'Best Seller' },
    'bestsellers': { key: 'bestseller', label: 'Best Seller' },
    'top seller': { key: 'bestseller', label: 'Best Seller' },
    'top-seller': { key: 'bestseller', label: 'Best Seller' },
    'top sellers': { key: 'bestseller', label: 'Best Seller' },
    'high demand': { key: 'high-demand', label: 'High Demand' },
    'high-demand': { key: 'high-demand', label: 'High Demand' },
    'fast moving': { key: 'high-demand', label: 'High Demand' },
    'fast-moving': { key: 'high-demand', label: 'High Demand' },
    'low moq': { key: 'low-moq', label: 'Low MOQ' },
    'low-moq': { key: 'low-moq', label: 'Low MOQ' },
    'pre-order': { key: 'pre-order', label: 'Pre-Order' },
    'preorder': { key: 'pre-order', label: 'Pre-Order' },
    'ready stock': { key: 'ready-stock', label: 'Ready Stock' },
    'ready-stock': { key: 'ready-stock', label: 'Ready Stock' },
    'todays deal': { key: 'todays-deal', label: "Today's Deal" },
    'today deal': { key: 'todays-deal', label: "Today's Deal" },
    'today deals': { key: 'todays-deal', label: "Today's Deal" },
    'deals of the day': { key: 'todays-deal', label: "Today's Deal" },
    'deal of the day': { key: 'todays-deal', label: "Today's Deal" },
    'out of stock': { key: 'out-of-stock', label: 'Out of Stock' },
    'out-of-stock': { key: 'out-of-stock', label: 'Out of Stock' },
    'archived': { key: 'archived', label: 'Archived' },
    'archive': { key: 'archived', label: 'Archived' },
    'archieved': { key: 'archived', label: 'Archived' },
    'is-archived': { key: 'archived', label: 'Archived' },
    'is archived': { key: 'archived', label: 'Archived' },
    'inactive': { key: 'archived', label: 'Archived' },
    'hidden': { key: 'archived', label: 'Archived' },
    'draft': { key: 'archived', label: 'Archived' },
    'disabled': { key: 'archived', label: 'Archived' },
    'delisted': { key: 'archived', label: 'Archived' },
    'closed': { key: 'archived', label: 'Archived' },
    'deactivated': { key: 'archived', label: 'Archived' },
  };

  return tagMap[normalized] || {
    key: normalized.replace(/[^a-z0-9]+/g, '-'),
    label: value.trim(),
  };
}

function dedupeStatusTags(items) {
  const seen = new Set();
  return items.filter((item) => {
    if (!item?.key) return false;
    if (seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
}

function driveImageUrl(link) {
  const value = String(link || '').trim();
  if (!value) return '';

  // If it's just a number (e.g. '11', '5') or doesn't look like a URL / path, return empty
  if (/^\d+$/.test(value)) return '';

  // Cloudflare R2 URLs — pass through directly
  if (value.includes('weave365.in') || value.includes('weave365.com') || value.includes('r2.cloudflarestorage.com')) {
    return value;
  }

  // Supabase Storage URLs — pass through directly
  if (value.includes('supabase.co/storage')) return value;

  const idMatch = value.match(/\/d\/([^/]+)/) || value.match(/[?&]id=([^&]+)/);
  if (!idMatch) {
    if (value.startsWith('http://') || value.startsWith('https://') || value.startsWith('/')) {
      return value;
    }
    return '';
  }
  return `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w1200`;
}

function driveVideoUrl(link) {
  const value = String(link || '').trim();
  if (!value) return '';

  const idMatch = value.match(/\/d\/([^/]+)/) || value.match(/[?&]id=([^&]+)/);
  if (!idMatch) return value;
  return `https://drive.google.com/uc?export=download&id=${idMatch[1]}`;
}

function formatYoutubeUrl(link) {
  const value = String(link || '').trim();
  if (!value) return '';

  // Extract ID from various formats:
  // - https://www.youtube.com/watch?v=VIDEO_ID
  // - https://youtu.be/VIDEO_ID
  // - https://www.youtube.com/embed/VIDEO_ID
  // - https://www.youtube.com/shorts/VIDEO_ID
  
  let videoId = '';

  const watchMatch = value.match(/[?&]v=([^&]+)/);
  const shortMatch = value.match(/youtu\.be\/([^?&/]+)/);
  const embedMatch = value.match(/youtube\.com\/embed\/([^?&/]+)/);
  const shortsMatch = value.match(/youtube\.com\/shorts\/([^?&/]+)/);

  if (watchMatch) videoId = watchMatch[1];
  else if (shortMatch) videoId = shortMatch[1];
  else if (embedMatch) videoId = embedMatch[1];
  else if (shortsMatch) videoId = shortsMatch[1];

  if (videoId) {
    // Clean up any trailing parameters from the ID
    videoId = videoId.split(/[?&]/)[0];
    return `https://www.youtube.com/embed/${videoId}`;
  }

  return value;
}

function parseStockInDate(row) {
  const key = Object.keys(row).find(k => {
    const norm = k.trim().toLowerCase().replace(/\s+/g, '');
    return norm === 'stockin' || norm === 'stockindate';
  }) || 'Stock in';
  const val = String(row[key] || '').trim();
  if (!val) return null;

  // Try DD/MM/YY, DD-MM-YY, DD/MM/YYYY, DD-MM-YYYY
  const dmy = val.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{2,4})$/);
  if (dmy) {
    const [, a, b, yearStr] = dmy;
    let year = Number(yearStr);
    if (yearStr.length === 2) {
      year += 2000;
    }
    // Assume DD/MM/YYYY (Indian date format)
    const date = new Date(year, Number(b) - 1, Number(a));
    if (!isNaN(date.getTime())) return date;
  }

  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function unique(items) {
  return Array.from(new Set(items.filter(Boolean)));
}

export const fetchHeroData = safeCache(async function fetchHeroData() {
  const cachedJson = await fetchSyncedJsonCached('hero_json');
  if (cachedJson && Array.isArray(cachedJson)) {
    return cachedJson;
  }
  return [];
});

let isSyncing = false;

export async function autoSyncIfNeeded() {
  if (!isSupabaseConfigured || isSyncing) return;
  
  try {
    // Check last sync time
    const { data } = await supabase.from('sheet_data').select('updated_at').eq('id', 'products').single();
    
    const lastSync = data?.updated_at ? new Date(data.updated_at) : new Date(0);
    const now = new Date();
    const diffHours = (now - lastSync) / (1000 * 60 * 60);

    // Auto sync every 6 hours
    if (diffHours > 6) {
      console.log('Auto-syncing sheets to Supabase (6-hour interval)...');
      await syncSheetsToSupabase();
    }
  } catch (err) {
    console.error('Auto-sync check failed:', err);
  }
}

export async function syncSheetsToSupabase(supabaseOverride = null) {
  const db = supabaseOverride || supabase;
  if (!db || isSyncing) return;
  isSyncing = true;
  
  try {
    const Papa = (await import('papaparse')).default;
    const appendCacheBuster = (rawUrl) => {
      if (!rawUrl) return rawUrl;
      let url = rawUrl;
      if (url.includes('/gviz/tq') && url.includes('tqx=out:csv')) {
        url = url.replace('/gviz/tq', '/export').replace('tqx=out:csv', 'format=csv');
      }
      const separator = url.includes('?') ? '&' : '?';
      return `${url}${separator}_t=${Date.now()}`;
    };

    const fetchText = async (url) => {
      const targetUrl = appendCacheBuster(url);
      const res = await fetch(targetUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Fetch failed for ${url}`);
      return res.text();
    };

    // Gracefully handle hero sheet fetch failure so the entire sync doesn't abort
    const fetchHeroText = async (url) => {
      try {
        const targetUrl = appendCacheBuster(url);
        const res = await fetch(targetUrl, { cache: 'no-store' });
        if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
        return await res.text();
      } catch (err) {
        console.warn(`Optional hero sheet fetch failed, skipping hero update:`, err.message);
        return null;
      }
    };

    // Fetch main sheets + all category sheets in parallel
    const categoryEntries = Object.entries(categoryCsvUrls);
    const categoryFetches = categoryEntries.map(([catName, catUrl]) =>
      fetchHeroText(catUrl).then(text => ({ catName, text }))
    );

    const [products, hero, config, ...categoryResults] = await Promise.all([
      fetchText(csvUrl),
      fetchHeroText(heroCsvUrl),
      fetchText(configCsvUrl),
      ...categoryFetches,
    ]);

    const timestamp = new Date().toISOString();

    // 1. Parse products CSV to JSON
    let parsedProductsJson = null;
    let cleanProductList = null;
    try {
      const mainProducts = await parseProductCsv(products);
      const productMap = new Map(mainProducts.map(p => [p.groupKey, p]));

      for (const result of categoryResults) {
        if (result?.text) {
          try {
            const categoryProducts = await parseProductCsv(result.text);
            for (const product of categoryProducts) {
              if (!product.category || product.category === 'Saree') {
                product.category = result.catName;
              }
              productMap.set(product.groupKey, product);
            }
          } catch (err) {
            console.warn(`[Sync] Failed to parse ${result.catName} category:`, err.message);
          }
        }
      }
      // Prune raw row from stored products_json to protect Edge Worker CPU and memory limits
      cleanProductList = Array.from(productMap.values()).map(p => {
        const { raw: _discardRaw, ...clean } = p;
        return clean;
      });
      parsedProductsJson = JSON.stringify(cleanProductList);
    } catch (err) {
      console.error('[Sync] Error parsing products CSV during sync:', err);
    }

    // 2. Parse config CSV to JSON
    let parsedConfigJson = null;
    try {
      const parsedConfig = Papa.parse(config, {
        header: true,
        skipEmptyLines: true,
        transformHeader: normalizeCsvHeader,
      });
      const priceRanges = [];
      const categories = [];
      const fabrics = [];
      const weaves = [];
      const occasions = [];
      for (const row of parsedConfig.data) {
        const pr = row['Price Range'] || row['PriceRange'];
        if (pr) {
          const trimmed = pr.trim();
          if (trimmed && priceRanges.length < 50) priceRanges.push(trimmed);
        }
        const cat = row['Category'];
        if (cat) {
          const trimmed = cat.trim();
          if (trimmed && categories.length < 50) categories.push(trimmed);
        }
        const fab = row['Fabric'];
        if (fab) {
          const trimmed = fab.trim();
          if (trimmed && fabrics.length < 50) fabrics.push(trimmed);
        }
        const wv = row['Weave'] || row['weave'];
        if (wv) {
          const trimmed = wv.trim();
          if (trimmed && weaves.length < 50) weaves.push(trimmed);
        }
        const occ = row['Occasion'] || row['occasion'];
        if (occ) {
          const trimmed = occ.trim();
          if (trimmed && occasions.length < 50) occasions.push(trimmed);
        }
      }
      parsedConfigJson = JSON.stringify({ priceRanges, categories, fabrics, weaves, occasions });
    } catch (err) {
      console.error('[Sync] Error parsing config CSV during sync:', err);
    }

    // 3. Parse hero CSV to JSON
    let parsedHeroJson = null;
    if (hero !== null) {
      try {
        const parsedHero = Papa.parse(hero, {
          header: true,
          skipEmptyLines: true,
          transformHeader: normalizeCsvHeader,
        });
        const heroes = [];
        for (const row of parsedHero.data) {
          const imageName = readCsvValue(row, 'Image Name', 'Name');
          const type = normalizeHeroType(readCsvValue(row, 'Type'), imageName);
          const image = driveImageUrl(readCsvValue(row, 'Image URL', 'Image'));
          const video = driveVideoUrl(readCsvValue(row, 'Video URL', 'Video'));

          if (image || video) {
            heroes.push({
              imageName,
              image,
              video,
              title: readCsvValue(row, 'Title', 'Heading'),
              subtitle: readCsvValue(row, 'Subtitle', 'Subheading'),
              buttonText: readCsvValue(row, 'Button1 Text', 'Button 1 Text', 'Button Text'),
              buttonLink: readCsvValue(row, 'Button1 Link', 'Button 1 Link', 'Button Link'),
              button2Text: readCsvValue(row, 'Button2 Text', 'Button 2 Text'),
              button2Link: readCsvValue(row, 'Button2 Link', 'Button 2 Link'),
              type,
              headingColor: readCsvValue(row, 'Title Color', 'Heading Color'),
              subheadingColor: readCsvValue(row, 'Subtitle Color', 'Subheading Color'),
              button1Color: readCsvValue(row, 'Button1 Color', 'Button 1 Color', 'Button Color'),
              button2Color: readCsvValue(row, 'Button2 Color', 'Button 2 Color'),
              headerColor: readCsvValue(row, 'Header Color'),
              accentColor: readCsvValue(row, 'Accent Color'),
              rightText: readCsvValue(row, 'Right Text', 'Sidebar Text'),
              rightTextColor: readCsvValue(row, 'Right Text Color', 'Sidebar Text Color'),
              feature1Title: readCsvValue(row, 'Feature Text1', 'Feature 1 Title', 'Feature 1', 'Feature1'),
              feature1Desc: readCsvValue(row, 'Feature Para1', 'Feature 1 Para', 'Feature 1 Text', 'Feature 1 Description'),
              feature2Title: readCsvValue(row, 'Feature Text2', 'Feature 2 Title', 'Feature 2', 'Feature2'),
              feature2Desc: readCsvValue(row, 'Feature Para2', 'Feature 2 Para', 'Feature 2 Text', 'Feature 2 Description'),
              feature3Title: readCsvValue(row, 'Feature Text3', 'Feature 3 Title', 'Feature 3', 'Feature3'),
              feature3Desc: readCsvValue(row, 'Feature Para3', 'Feature 3 Para', 'Feature 3 Text', 'Feature 3 Description'),
              feature1: readCsvValue(row, 'Feature Text1', 'Feature 1', 'Feature1'),
              feature2: readCsvValue(row, 'Feature Text2', 'Feature 2', 'Feature2'),
              feature3: readCsvValue(row, 'Feature Text3', 'Feature 3', 'Feature3'),
              featureSvgColor: readCsvValue(row, 'Feature SVG Color', 'Feature Icon Color'),
              featureHeadingColor: readCsvValue(row, 'Feature Heading Color', 'Feature Title Color'),
              featureTextColor: readCsvValue(row, 'Feature Text Color', 'Feature Description Color'),
              imagePosition: readCsvValue(row, 'Image Position', 'Background Position'),
              overlayColor: readCsvValue(row, 'Overlay Color'),
              overlayOpacity: readCsvValue(row, 'Overlay Opacity'),
              logoColor: readCsvValue(row, 'Logo', 'Logo Color'),
              navigationColor: readCsvValue(row, 'Navigation', 'Navigation Color', 'Nav Color'),
              scrollColor: readCsvValue(row, 'Scroll Color', 'ScrollColor', 'Scroll'),
            });
          }
        }
        parsedHeroJson = JSON.stringify(heroes);
      } catch (err) {
        console.error('[Sync] Error parsing hero CSV during sync:', err);
      }
    }
    
    const updates = [
      { id: 'products', csv_data: products, updated_at: timestamp },
      { id: 'config', csv_data: config, updated_at: timestamp }
    ];

    if (hero !== null) {
      updates.push({ id: 'hero', csv_data: hero, updated_at: timestamp });
    }

    // Store each category sheet in Supabase
    for (const result of categoryResults) {
      if (result?.text) {
        const supabaseId = 'products_' + result.catName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        updates.push({ id: supabaseId, csv_data: result.text, updated_at: timestamp });
      }
    }

    // Upsert parsed JSON values for high-speed read operations
    if (parsedProductsJson) {
      updates.push({ id: 'products_json', csv_data: parsedProductsJson, updated_at: timestamp });

      // Automatically generate decoupled stock_map alongside products_json
      if (Array.isArray(cleanProductList) && cleanProductList.length > 0) {
        try {
          const { data: stockRows } = await db.from('vendor_product_stock').select('*');
          const { generateStockMap } = await import('./utils/stockMapService.js');
          const stockMap = generateStockMap(cleanProductList, stockRows || []);
          updates.push({ id: 'stock_map', csv_data: JSON.stringify(stockMap), updated_at: timestamp });
        } catch (stockMapErr) {
          console.warn('[Sync] Optional stock_map pregeneration notice:', stockMapErr.message);
        }
      }
    }
    if (parsedConfigJson) {
      updates.push({ id: 'config_json', csv_data: parsedConfigJson, updated_at: timestamp });
    }
    if (parsedHeroJson) {
      updates.push({ id: 'hero_json', csv_data: parsedHeroJson, updated_at: timestamp });
    }

    const { error } = await db.from('sheet_data').upsert(updates);
    if (error) throw error;
    
    await invalidateSheetDataCache(updates.map((u) => u.id).filter(Boolean));
    clearProductDataCache();
    console.log('Successfully synced sheets and parsed JSON to Supabase at', timestamp);
  } catch (err) {
    console.error('Manual sync failed:', err);
    throw err;
  } finally {
    isSyncing = false;
  }
}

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
