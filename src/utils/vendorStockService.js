/**
 * @file vendorStockService.js
 * @description Data service for managing vendor product stock availability overrides and IST timestamps.
 * Handles persistence to Supabase (`vendor_product_stock`) and local browser cache,
 * and dispatches live events for real-time reactivity across storefront & account pages.
 */

async function getSupabase() {
  const mod = await import('../supabaseClient.js');
  return mod.isSupabaseConfigured && mod.supabase ? mod.supabase : null;
}

export const VENDOR_STOCK_STORAGE_KEY = 'weave365_vendor_product_stock';
export const VENDOR_STOCK_UPDATED_EVENT = 'vendor-stock-updated';

export const STOCK_STATUS_OPTIONS = [
  { key: 'ready-stock', label: 'Ready Stock', number: 1, color: '#1b8042', bg: 'rgba(27, 128, 66, 0.1)', border: 'rgba(27, 128, 66, 0.25)' },
  { key: 'pre-order', label: 'Pre-Order', number: 2, color: '#b8860b', bg: 'rgba(184, 134, 11, 0.1)', border: 'rgba(184, 134, 11, 0.25)' },
  { key: 'out-of-stock', label: 'Out of Stock', number: 3, color: '#c93b2b', bg: 'rgba(201, 59, 43, 0.1)', border: 'rgba(201, 59, 43, 0.25)' },
  { key: 'back-soon', label: 'Back Soon', number: 4, color: '#6a3cbc', bg: 'rgba(106, 60, 188, 0.1)', border: 'rgba(106, 60, 188, 0.25)' },
  { key: 'archived', label: 'Archived (Hidden)', number: 5, color: '#64748b', bg: 'rgba(100, 116, 139, 0.1)', border: 'rgba(100, 116, 139, 0.25)' }
];

export const VENDOR_STOCK_TABLE_SQL = `CREATE TABLE IF NOT EXISTS public.vendor_product_stock (
  product_id text PRIMARY KEY,
  vendor_code text,
  vendor_name text,
  stock_status text NOT NULL,
  stock_status_label text NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_by text,
  updated_by_name text,
  updated_at_ist text NOT NULL
);

ALTER TABLE public.vendor_product_stock ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public read vendor stock" ON public.vendor_product_stock;
CREATE POLICY "public read vendor stock" ON public.vendor_product_stock FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public modify vendor stock" ON public.vendor_product_stock;
CREATE POLICY "public modify vendor stock" ON public.vendor_product_stock FOR ALL USING (true) WITH CHECK (true);`;

/**
 * Formats any Date or timestamp string into standard Indian Standard Time (IST).
 * Example output: "14 Aug 2026, 4:44 PM"
 */
export function formatISTDateTime(dateInput = new Date()) {
  try {
    const date = typeof dateInput === 'string' || typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
    if (!date || isNaN(date.getTime())) return '';

    const parts = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).formatToParts(date);

    const day = parts.find((p) => p.type === 'day')?.value || '';
    const month = parts.find((p) => p.type === 'month')?.value || '';
    const year = parts.find((p) => p.type === 'year')?.value || '';
    const hour = parts.find((p) => p.type === 'hour')?.value || '';
    const minute = parts.find((p) => p.type === 'minute')?.value || '';
    const rawPeriod = parts.find((p) => p.type === 'dayPeriod')?.value || '';
    const dayPeriod = rawPeriod.toUpperCase();

    return `${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod}`;
  } catch (e) {
    console.warn('[vendorStockService] Error formatting IST date:', e);
    return new Date().toLocaleString('en-IN');
  }
}

/**
 * Synchronously retrieves stock overrides from local storage cache.
 * Returns an object keyed by product_id: { [productId]: { stock_status, stock_status_label, updated_at_ist, ... } }
 */
export function getVendorStockLocal() {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(VENDOR_STOCK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (e) {
    console.warn('[vendorStockService] Error reading local stock cache:', e);
  }
  return {};
}

/**
 * Saves stock overrides to local storage cache and notifies active components.
 */
function setVendorStockLocal(overrides) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(VENDOR_STOCK_STORAGE_KEY, JSON.stringify(overrides));
    window.dispatchEvent(new CustomEvent(VENDOR_STOCK_UPDATED_EVENT, { detail: overrides }));
  } catch (e) {
    console.warn('[vendorStockService] Error writing local stock cache:', e);
  }
}

// In-memory cache and in-flight request deduplication
let inFlightFetchPromise = null;
let lastFetchTimestamp = 0;
const FETCH_CACHE_TTL_MS = 15000; // 15 seconds in-memory TTL

// Debounced save timers keyed by productId to coalesce rapid clicks into a single DB write
const saveDebounceTimers = new Map();

/**
 * Fetches vendor product stock overrides from Supabase and syncs with local cache.
 * Deduplicates concurrent in-flight requests and uses a lightweight in-memory cache window.
 */
export async function fetchVendorStockOverrides(forceRefresh = false) {
  const localOverrides = getVendorStockLocal();

  const now = Date.now();
  if (!forceRefresh && Object.keys(localOverrides).length > 0 && (now - lastFetchTimestamp < FETCH_CACHE_TTL_MS)) {
    return localOverrides;
  }

  if (inFlightFetchPromise) {
    return inFlightFetchPromise;
  }

  inFlightFetchPromise = (async () => {
    try {
      let data = null;

      // For passive storefront hydration in the browser, read from the CDN-cached Edge endpoint
      // instead of hitting Supabase PostgREST directly on every page visit.
      if (!forceRefresh && typeof window !== 'undefined') {
        try {
          const res = await fetch('/api/catalog?type=stock');
          if (res.ok) {
            const apiRows = await res.json();
            if (Array.isArray(apiRows)) {
              data = apiRows;
            }
          }
        } catch {
          // Fall through to Supabase fallback
        }
      }

      if (!Array.isArray(data)) {
        const supabase = await getSupabase();
        if (!supabase) return localOverrides;

        const { data: sbData, error } = await supabase
          .from('vendor_product_stock')
          .select('*');

        if (error) {
          console.warn('[vendorStockService] Remote fetch error (using local cache):', error.message);
          return localOverrides;
        }
        data = sbData;
      }

      if (Array.isArray(data)) {
        const mapped = {};
        for (const row of data) {
          if (row.product_id) {
            mapped[row.product_id] = {
              productId: row.product_id,
              vendorCode: row.vendor_code,
              vendorName: row.vendor_name,
              stockStatus: row.stock_status,
              stockStatusLabel: row.stock_status_label,
              updatedAt: row.updated_at,
              updatedBy: row.updated_by,
              updatedByName: row.updated_by_name,
              updatedAtIST: row.updated_at_ist || formatISTDateTime(row.updated_at),
            };
          }
        }
        lastFetchTimestamp = Date.now();
        const merged = { ...localOverrides, ...mapped };
        setVendorStockLocal(merged);
        return merged;
      }
    } catch (err) {
      console.error('[vendorStockService] Unexpected fetch error:', err);
    } finally {
      inFlightFetchPromise = null;
    }
    return localOverrides;
  })();

  return inFlightFetchPromise;
}

/**
 * Updates stock availability for a specific product.
 * Features:
 * - 0ms instant optimistic UI updates via local cache & event bus
 * - Debounced write coalescing: rapid successive clicks on the same product within 250ms
 *   are collapsed into a single minimal database upsert.
 */
export async function saveVendorProductStock({
  productId,
  vendorCode = '',
  vendorName = '',
  stockStatus,
  userId = null,
  userName = ''
}) {
  if (!productId || !stockStatus) {
    return { success: false, error: 'Product ID and stock status are required' };
  }

  const opt = STOCK_STATUS_OPTIONS.find((o) => o.key === stockStatus) || STOCK_STATUS_OPTIONS[0];
  const now = new Date();
  const timestampISO = now.toISOString();
  const timestampIST = formatISTDateTime(now);

  const updateItem = {
    productId,
    vendorCode: String(vendorCode || '').trim(),
    vendorName: String(vendorName || '').trim(),
    stockStatus: opt.key,
    stockStatusLabel: opt.label,
    updatedAt: timestampISO,
    updatedBy: userId ? String(userId) : null,
    updatedByName: String(userName || '').trim(),
    updatedAtIST: timestampIST,
  };

  // 1. Optimistically update local storage and broadcast to all tabs/components immediately (0ms lag)
  const currentOverrides = getVendorStockLocal();
  const updatedOverrides = {
    ...currentOverrides,
    [productId]: updateItem,
  };
  setVendorStockLocal(updatedOverrides);

  // 2. Coalesce rapid clicks into a single debounced Supabase write
  if (saveDebounceTimers.has(productId)) {
    clearTimeout(saveDebounceTimers.get(productId));
  }

  return new Promise((resolve) => {
    const timer = setTimeout(async () => {
      saveDebounceTimers.delete(productId);
      try {
        const supabase = await getSupabase();
        if (!supabase) {
          resolve({ success: true, localOnly: true, item: updateItem });
          return;
        }

        const { error } = await supabase
          .from('vendor_product_stock')
          .upsert(
            {
              product_id: productId,
                vendor_code: updateItem.vendorCode,
                vendor_name: updateItem.vendorName,
                stock_status: updateItem.stockStatus,
                stock_status_label: updateItem.stockStatusLabel,
                updated_at: timestampISO,
                updated_by: updateItem.updatedBy,
                updated_by_name: updateItem.updatedByName,
                updated_at_ist: timestampIST,
              },
              { onConflict: 'product_id' }
            );

          if (error) {
            console.warn('[vendorStockService] Supabase upsert error:', error.message);
            resolve({ success: true, warning: 'Saved locally. DB warning: ' + error.message, item: updateItem });
            return;
          }

          // Write-through cache invalidation: update sheet_data.stock_map
          import('./stockMapService.js').then(({ updateStockMapWriteThrough }) => {
            updateStockMapWriteThrough(supabase, {
              productId,
              stockStatus: updateItem.stockStatus,
              stockStatusLabel: updateItem.stockStatusLabel,
              updatedAt: timestampIST,
            }).catch((err) => console.warn('[vendorStockService] Write-through stock_map error:', err.message));
          });

          resolve({ success: true, item: updateItem });
        } catch (err) {
          console.error('[vendorStockService] Save exception:', err);
          resolve({ success: true, warning: 'Saved locally.', item: updateItem });
        }
      }, 250);

      saveDebounceTimers.set(productId, timer);
    });
}

/**
 * Batch updates multiple products for a vendor.
 */
/**
 * Batch updates multiple products for one or more vendors.
 * Supports passing `items` array [{ productId, vendorCode, vendorName }]
 * or `productIds` array with fallback `vendorCode` / `vendorName`.
 */
export async function batchSaveVendorStock({
  items = [],
  productIds = [],
  vendorCode = '',
  vendorName = '',
  stockStatus,
  userId = null,
  userName = ''
}) {
  const targetItems = items.length > 0 
    ? items 
    : productIds.map(pid => ({ productId: pid, vendorCode, vendorName }));

  if (!targetItems.length) {
    return { success: false, error: 'Target products are required' };
  }

  const now = new Date();
  const timestampISO = now.toISOString();
  const timestampIST = formatISTDateTime(now);

  const currentOverrides = getVendorStockLocal();
  const newOverrides = { ...currentOverrides };
  const dbRows = [];

  for (const item of targetItems) {
    const pid = item.productId || item.id;
    if (!pid) continue;

    const itemStatus = item.stockStatus || stockStatus || 'ready-stock';
    const opt = STOCK_STATUS_OPTIONS.find((o) => o.key === itemStatus) || STOCK_STATUS_OPTIONS[0];

    const vCode = String(item.vendorCode || vendorCode || '').trim();
    const vName = String(item.vendorName || vendorName || '').trim();

    // Preserve previous stock status when hiding/archiving
    const existingOverride = currentOverrides[pid];
    let prevStockStatus = item.prevStockStatus || existingOverride?.prevStockStatus || null;
    if (itemStatus === 'archived' && existingOverride && existingOverride.stockStatus !== 'archived') {
      prevStockStatus = existingOverride.stockStatus;
    }

    const updateObj = {
      productId: pid,
      vendorCode: vCode,
      vendorName: vName,
      stockStatus: opt.key,
      stockStatusLabel: opt.label,
      prevStockStatus,
      updatedAt: timestampISO,
      updatedBy: userId ? String(userId) : null,
      updatedByName: String(userName || '').trim(),
      updatedAtIST: timestampIST,
    };
    newOverrides[pid] = updateObj;
    dbRows.push({
      product_id: pid,
      vendor_code: updateObj.vendorCode,
      vendor_name: updateObj.vendorName,
      stock_status: updateObj.stockStatus,
      stock_status_label: updateObj.stockStatusLabel,
      updated_at: timestampISO,
      updated_by: updateObj.updatedBy,
      updated_by_name: updateObj.updatedByName,
      updated_at_ist: timestampIST,
    });
  }

  setVendorStockLocal(newOverrides);

  if (dbRows.length > 0) {
    try {
      const supabase = await getSupabase();
      if (supabase) {
        const { error } = await supabase
          .from('vendor_product_stock')
          .upsert(dbRows, { onConflict: 'product_id' });

        if (error) {
          console.warn('[vendorStockService] Supabase batch upsert error:', error.message);
        } else {
          // Write-through cache invalidation: update sheet_data.stock_map
          import('./stockMapService.js').then(({ updateStockMapWriteThrough }) => {
            const updates = dbRows.map((r) => ({
              productId: r.product_id,
              stockStatus: r.stock_status,
              stockStatusLabel: r.stock_status_label,
              updatedAt: r.updated_at_ist,
            }));
            updateStockMapWriteThrough(supabase, updates).catch((err) =>
              console.warn('[vendorStockService] Write-through batch stock_map error:', err.message)
            );
          });
        }
      }
    } catch (err) {
      console.error('[vendorStockService] Batch save exception:', err);
    }
  }

  return { success: true, count: targetItems.length };
}

/**
 * Applies vendor stock status overrides onto an array of product items.
 */
export function applyStockOverridesToProducts(products = [], overrides = {}) {
  if (!Array.isArray(products) || !products.length) return [];
  if (!overrides || Object.keys(overrides).length === 0) return products;

  return products.map((product) => {
    const key = product.id || product.groupKey;
    const parentKey = key && typeof key === 'string' && key.includes('-') ? key.split('-')[0] : null;
    const override = overrides[key] ||
      (product.id ? overrides[product.id] : null) ||
      (product.groupKey ? overrides[product.groupKey] : null) ||
      (parentKey ? overrides[parentKey] : null);

    if (!override) return product;

    const stockKey = override.stockStatus || override.stock_status;
    const stockLabel = override.stockStatusLabel || override.stock_status_label;

    // Filter out existing stock tags and prepend the active override tag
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
      stockLastUpdatedIST: override.updatedAtIST || override.updated_at_ist,
      stockLastUpdated: override.updatedAt || override.updated_at,
      statusTags: updatedTags,
      isOutOfStock: stockKey === 'out-of-stock',
      isReadyStock: stockKey === 'ready-stock',
      isPreOrder: stockKey === 'pre-order',
      isBackSoon: stockKey === 'back-soon',
      isArchived,
    };
  });
}
