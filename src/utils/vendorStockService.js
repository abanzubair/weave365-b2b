/**
 * @file vendorStockService.js
 * @description Pure in-memory / localStorage helpers for vendor stock status options,
 * IST date formatting, and optimistic local stock overrides.
 * Database persistence is handled directly via `/api/vendor/stock` against `public.products`
 * and `public.product_variants` (zero `vendor_product_stock` queries).
 */

export const VENDOR_STOCK_STORAGE_KEY = 'weave365_vendor_product_stock';
export const VENDOR_STOCK_UPDATED_EVENT = 'vendor-stock-updated';

export const STOCK_STATUS_OPTIONS = [
  { key: 'ready-stock', label: 'Ready Stock', number: 1, color: '#1b8042', bg: 'rgba(27, 128, 66, 0.1)', border: 'rgba(27, 128, 66, 0.25)' },
  { key: 'pre-order', label: 'Pre-Order', number: 2, color: '#b8860b', bg: 'rgba(184, 134, 11, 0.1)', border: 'rgba(184, 134, 11, 0.25)' },
  { key: 'out-of-stock', label: 'Out of Stock', number: 3, color: '#c93b2b', bg: 'rgba(201, 59, 43, 0.1)', border: 'rgba(201, 59, 43, 0.25)' },
  { key: 'back-soon', label: 'Back Soon', number: 4, color: '#6a3cbc', bg: 'rgba(106, 60, 188, 0.1)', border: 'rgba(106, 60, 188, 0.25)' },
  { key: 'archived', label: 'Archived (Hidden)', number: 5, color: '#64748b', bg: 'rgba(100, 116, 139, 0.1)', border: 'rgba(100, 116, 139, 0.25)' }
];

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

function setVendorStockLocal(overrides) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(VENDOR_STOCK_STORAGE_KEY, JSON.stringify(overrides));
    window.dispatchEvent(new CustomEvent(VENDOR_STOCK_UPDATED_EVENT, { detail: overrides }));
  } catch (e) {
    console.warn('[vendorStockService] Error writing local stock cache:', e);
  }
}

/**
 * Pure in-memory/local cache reader (no Supabase vendor_product_stock queries).
 */
export async function fetchVendorStockOverrides() {
  return getVendorStockLocal();
}

/**
 * Pure local cache updater (legacy compatibility shim; DB writes go through PATCH /api/vendor/stock).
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

  const currentOverrides = getVendorStockLocal();
  setVendorStockLocal({
    ...currentOverrides,
    [productId]: updateItem,
  });

  return { success: true, item: updateItem };
}

/**
 * Pure local cache batch updater (legacy compatibility shim; DB writes go through PATCH /api/vendor/stock).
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
    : productIds.map((pid) => ({ productId: pid, vendorCode, vendorName }));

  if (!targetItems.length) {
    return { success: false, error: 'Target products are required' };
  }

  const now = new Date();
  const timestampISO = now.toISOString();
  const timestampIST = formatISTDateTime(now);

  const currentOverrides = getVendorStockLocal();
  const newOverrides = { ...currentOverrides };

  for (const item of targetItems) {
    const pid = item.productId || item.id;
    if (!pid) continue;

    const itemStatus = item.stockStatus || stockStatus || 'ready-stock';
    const opt = STOCK_STATUS_OPTIONS.find((o) => o.key === itemStatus) || STOCK_STATUS_OPTIONS[0];
    const existingOverride = currentOverrides[pid];
    let prevStockStatus = item.prevStockStatus || existingOverride?.prevStockStatus || null;
    if (itemStatus === 'archived' && existingOverride && existingOverride.stockStatus !== 'archived') {
      prevStockStatus = existingOverride.stockStatus;
    }

    newOverrides[pid] = {
      productId: pid,
      vendorCode: String(item.vendorCode || vendorCode || '').trim(),
      vendorName: String(item.vendorName || vendorName || '').trim(),
      stockStatus: opt.key,
      stockStatusLabel: opt.label,
      prevStockStatus,
      updatedAt: timestampISO,
      updatedBy: userId ? String(userId) : null,
      updatedByName: String(userName || '').trim(),
      updatedAtIST: timestampIST,
    };
  }

  setVendorStockLocal(newOverrides);
  return { success: true, count: targetItems.length };
}

/**
 * Applies vendor stock status overrides onto an array of product items (pure in-memory).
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
