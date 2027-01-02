/**
 * @file vendorStockHandler.js
 * @description Paginated Vendor Stock Management API (`GET /api/vendor/stock`, `PATCH /api/vendor/stock`).
 * Backed directly by `public.products` and `public.product_variants` in Supabase.
 */

import { invalidateCatalogCaches } from '../../../src/utils/edgeDataCache.js';
import { isWholesaleProduct } from '../../../src/utils/categoryHelpers.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(url, key, { auth: { persistSession: false } })
  );
}

async function verifyVendorOrAdmin(request, supabase) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { authorized: false, status: 401, error: 'Missing authentication token.' };
  }

  const { data: { user: authUser }, error: userError } = await supabase.auth.getUser(token);
  if (userError || !authUser?.id) {
    return { authorized: false, status: 401, error: 'Invalid or expired session token.' };
  }

  const adminEmailsList = String(process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const userEmail = String(authUser.email || '').trim().toLowerCase();
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role, vendor_code')
    .eq('id', authUser.id)
    .maybeSingle();

  const isAdmin =
    adminEmailsList.includes(userEmail) ||
    authUser.app_metadata?.role === 'admin' ||
    profile?.role === 'admin';

  const vendorCode = String(profile?.vendor_code || '').trim();

  if (!isAdmin && !vendorCode) {
    return {
      authorized: false,
      status: 403,
      error: 'Forbidden: No vendor code linked to your account.',
    };
  }

  return {
    authorized: true,
    user: authUser,
    isAdmin,
    vendorCode,
  };
}

function mapIncomingStockStatus(rawStatus) {
  const key = String(rawStatus || '').trim().toLowerCase();
  if (key === 'archived') {
    return {
      status: 'archived',
      stock_status: 'out_of_stock',
      stock_status_label: 'Archived',
    };
  }
  if (key === 'out-of-stock' || key === 'out_of_stock') {
    return {
      status: 'active',
      stock_status: 'out_of_stock',
      stock_status_label: 'Out of Stock',
    };
  }
  if (key === 'pre-order' || key === 'made_to_order') {
    return {
      status: 'active',
      stock_status: 'made_to_order',
      stock_status_label: 'Pre-Order',
    };
  }
  if (key === 'back-soon') {
    return {
      status: 'active',
      stock_status: 'made_to_order',
      stock_status_label: 'Back Soon',
    };
  }
  if (key === 'low-stock' || key === 'low_stock') {
    return {
      status: 'active',
      stock_status: 'low_stock',
      stock_status_label: 'Low Stock',
    };
  }
  return {
    status: 'active',
    stock_status: 'in_stock',
    stock_status_label: 'Ready Stock',
  };
}

function getUrlPath(raw) {
  return String(raw || '').trim().split(/[?#]/)[0];
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isZeroSuffixImageUrl(url) {
  return /-0\.[a-z0-9]+$/i.test(getUrlPath(url));
}

function normalizeImageEntries(rawImages) {
  if (!Array.isArray(rawImages)) return [];
  const entries = rawImages
    .map((entry, idx) => {
      if (typeof entry === 'string') {
        const url = entry.trim();
        return url ? { url, isCover: idx === 0, sortOrder: idx, idx } : null;
      }
      if (entry && typeof entry === 'object') {
        const url = String(entry.url || entry.src || '').trim();
        if (!url) return null;
        const explicitOrder =
          entry.sort_order !== undefined &&
          entry.sort_order !== null &&
          !Number.isNaN(Number(entry.sort_order))
            ? Number(entry.sort_order)
            : idx;
        const isCover =
          entry.is_cover !== undefined
            ? Boolean(entry.is_cover)
            : entry.is_primary !== undefined
              ? Boolean(entry.is_primary)
              : idx === 0;
        return { url, isCover, sortOrder: explicitOrder, idx };
      }
      return null;
    })
    .filter(Boolean);

  entries.sort((a, b) => a.sortOrder - b.sortOrder || a.idx - b.idx);
  return entries;
}

function extractNormalizedImageUrls(rawImages, variants = []) {
  const urls = [];
  const seen = new Set();
  const pushUrl = (raw) => {
    const u = String(raw || '').trim();
    if (!u || seen.has(u)) return;
    seen.add(u);
    urls.push(u);
  };

  for (const entry of normalizeImageEntries(rawImages)) {
    pushUrl(entry.url);
  }
  const sortedVariants = (Array.isArray(variants) ? variants : [])
    .slice()
    .sort((a, b) => (Number(a?.sort_order) || 0) - (Number(b?.sort_order) || 0));
  for (const v of sortedVariants) {
    if (v?.image_url) pushUrl(v.image_url);
  }
  return urls;
}

export function resolveVendorCardImage(row, activeVariants = [], normalizedUrls = null) {
  const imageEntries = normalizeImageEntries(row?.images);
  const sortedVariants = (Array.isArray(activeVariants) ? activeVariants : [])
    .slice()
    .sort((a, b) => (Number(a?.sort_order) || 0) - (Number(b?.sort_order) || 0));
  const allUrls = Array.isArray(normalizedUrls)
    ? normalizedUrls
    : extractNormalizedImageUrls(row?.images, sortedVariants);

  if (allUrls.length === 0) return '';

  const baseSkus = Array.from(
    new Set(
      [row?.sku, row?.legacy_id]
        .map((s) => String(s || '').trim())
        .filter(Boolean)
    )
  );

  const coverEntry = imageEntries.find((e) => e.isCover) || imageEntries[0] || null;
  const coverUrl = coverEntry?.url || '';
  const isDistinctFromCover = (url) =>
    Boolean(url) && !isZeroSuffixImageUrl(url) && (!coverUrl || url !== coverUrl);

  // 1. Prefer active variant image for `<sku>-1` (or any `*-1` variant SKU) when distinct from cover
  const exactOneVariant = sortedVariants.find((v) => {
    const vSku = String(v?.variant_sku || '').trim().toLowerCase();
    if (!vSku || !v?.image_url) return false;
    return baseSkus.some((base) => vSku === `${base.toLowerCase()}-1`);
  });
  const anyOneVariant =
    exactOneVariant ||
    sortedVariants.find((v) => {
      const vSku = String(v?.variant_sku || '').trim();
      return Boolean(v?.image_url) && /-1$/i.test(vSku);
    });
  if (anyOneVariant && isDistinctFromCover(anyOneVariant.image_url)) {
    return String(anyOneVariant.image_url).trim();
  }

  // 2. Prefer URL whose filename explicitly ends with `<sku>-1.<ext>`
  for (const baseSku of baseSkus) {
    const skuOneRe = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(baseSku)}-1\\.[a-z0-9]+$`, 'i');
    const matched = allUrls.find((u) => skuOneRe.test(getUrlPath(u)));
    if (matched) return matched;
  }

  // 3. Prefer any URL whose filename ends with `-1.<ext>`
  const genericOneUrl = allUrls.find((u) => /-1\.[a-z0-9]+$/i.test(getUrlPath(u)));
  if (genericOneUrl) return genericOneUrl;

  // 4. First non-cover product image (ignoring `-0` filenames and duplicate cover URL)
  const firstNonCoverEntry = imageEntries.find((e) => !e.isCover && isDistinctFromCover(e.url));
  if (firstNonCoverEntry) return firstNonCoverEntry.url;

  // 5. First URL in combined gallery/variant list that isn't the cover / `-0`
  const firstNonCoverUrl = allUrls.find((u) => isDistinctFromCover(u));
  if (firstNonCoverUrl) return firstNonCoverUrl;

  // 6. If the `-1` variant exists with an image_url, use it
  if (anyOneVariant?.image_url) return String(anyOneVariant.image_url).trim();

  // 7. Final fallback: first available image
  return allUrls[0] || '';
}

function isUuid(val) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(val || '').trim()
  );
}

/**
 * GET /api/vendor/stock?page=1&limit=20&search=&status=
 */
export async function handleVendorStockGet(request) {
  try {
    const supabase = await getSupabaseAdmin();
    if (!supabase) {
      return Response.json({ error: 'Database unconfigured' }, { status: 500, headers: corsHeaders });
    }

    const auth = await verifyVendorOrAdmin(request, supabase);
    if (!auth.authorized) {
      return Response.json({ error: auth.error }, { status: auth.status, headers: corsHeaders });
    }

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20));
    const offset = (page - 1) * limit;
    const search = String(searchParams.get('search') || '').trim();
    const statusFilter = String(searchParams.get('status') || '').trim().toLowerCase();
    const requestedVendorCode = String(searchParams.get('vendor_code') || '').trim();

    const effectiveVendorCode = auth.isAdmin
      ? (requestedVendorCode || auth.vendorCode || '')
      : auth.vendorCode;

    let query = supabase
      .from('products')
      .select(
        'id, legacy_id, sku, title, category, category_slug, partner_name, vendor_code, status, stock_status, stock_status_label, images, updated_at, product_variants(id, variant_sku, sort_order, stock_qty, is_active, image_url)',
        { count: 'exact' }
      );

    if (effectiveVendorCode) {
      query = query.ilike('vendor_code', effectiveVendorCode);
    }

    if (statusFilter && statusFilter !== 'all') {
      if (statusFilter === 'archived') {
        query = query.eq('status', 'archived');
      } else {
        query = query.neq('status', 'archived');
        if (statusFilter === 'ready-stock' || statusFilter === 'in_stock') {
          query = query.eq('stock_status', 'in_stock');
        } else if (statusFilter === 'out-of-stock' || statusFilter === 'out_of_stock') {
          query = query.eq('stock_status', 'out_of_stock');
        } else if (statusFilter === 'pre-order' || statusFilter === 'made_to_order') {
          query = query.eq('stock_status', 'made_to_order');
        } else if (statusFilter === 'back-soon') {
          query = query.eq('stock_status_label', 'Back Soon');
        } else if (statusFilter === 'low-stock' || statusFilter === 'low_stock') {
          query = query.eq('stock_status', 'low_stock');
        }
      }
    }

    const cleanSearch = search.replace(/[%_,()]/g, ' ').trim();
    if (cleanSearch) {
      query = query.or(
        `title.ilike.%${cleanSearch}%,sku.ilike.%${cleanSearch}%,legacy_id.ilike.%${cleanSearch}%,category.ilike.%${cleanSearch}%`
      );
    }

    query = query
      .order('updated_at', { ascending: false })
      .range(offset, offset + limit - 1);

    const { data: rows, count, error } = await query;
    if (error) {
      return Response.json({ error: error.message }, { status: 500, headers: corsHeaders });
    }

    const rawRows = Array.isArray(rows) ? rows : [];
    // Intentional admin-only path: admins can inspect wholesale stock; non-admin vendors never see wholesale SKUs
    const visibleRows = auth.isAdmin ? rawRows : rawRows.filter((row) => !isWholesaleProduct(row));
    const filteredOutCount = rawRows.length - visibleRows.length;

    const products = visibleRows.map((row) => {
      const activeVariants = (Array.isArray(row.product_variants) ? row.product_variants : [])
        .filter((v) => v && v.is_active !== false);
      const totalStockQty = activeVariants.reduce((sum, v) => sum + (Number(v.stock_qty) || 0), 0);

      const images = extractNormalizedImageUrls(row.images, activeVariants);

      return {
        id: row.id,
        legacy_id: row.legacy_id,
        sku: row.sku,
        title: row.title,
        category: row.category,
        partner_name: row.partner_name,
        vendor_code: row.vendor_code,
        status: row.status,
        stock_status: row.status === 'archived' ? 'archived' : row.stock_status,
        stock_status_label: row.status === 'archived' ? 'Archived' : row.stock_status_label,
        total_stock_qty: totalStockQty,
        card_image: resolveVendorCardImage(row, activeVariants, images),
        images,
        updated_at: row.updated_at,
      };
    });

    return Response.json(
      {
        products,
        total: Math.max(products.length, Number(count ?? products.length) - filteredOutCount),
        page,
        limit,
        vendorCode: effectiveVendorCode || null,
      },
      {
        status: 200,
        headers: {
          ...corsHeaders,
          'Cache-Control': 'private, no-store, max-age=0',
        },
      }
    );
  } catch (err) {
    console.error('[vendorStockHandler] GET error:', err);
    return Response.json({ error: err?.message || 'Server error' }, { status: 500, headers: corsHeaders });
  }
}

/**
 * PATCH /api/vendor/stock
 * Supports single `{ productId, stockStatus, stockQty }` or batch `{ updates: [...] }`.
 */
export async function handleVendorStockPatch(request) {
  try {
    const supabase = await getSupabaseAdmin();
    if (!supabase) {
      return Response.json({ error: 'Database unconfigured' }, { status: 500, headers: corsHeaders });
    }

    const auth = await verifyVendorOrAdmin(request, supabase);
    if (!auth.authorized) {
      return Response.json({ error: auth.error }, { status: auth.status, headers: corsHeaders });
    }

    const body = await request.json().catch(() => ({}));
    const rawUpdates = Array.isArray(body?.updates)
      ? body.updates
      : (body?.productId || body?.id ? [body] : []);

    if (rawUpdates.length === 0) {
      return Response.json(
        { error: 'Provide productId or updates array.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const nowIso = new Date().toISOString();
    const updatedIds = [];
    const errors = [];

    for (const item of rawUpdates) {
      const targetKey = String(item.productId || item.id || '').trim();
      if (!targetKey) continue;

      let findQuery = supabase
        .from('products')
        .select('id, legacy_id, sku, category, category_slug, vendor_code, status');

      if (isUuid(targetKey)) {
        findQuery = findQuery.eq('id', targetKey);
      } else {
        const safeVal = `"${targetKey.replace(/"/g, '')}"`;
        findQuery = findQuery.or(`legacy_id.eq.${safeVal},sku.eq.${safeVal}`);
      }

      const { data: productRow, error: findErr } = await findQuery.maybeSingle();
      if (findErr || !productRow) {
        errors.push({ productId: targetKey, error: 'Product not found' });
        continue;
      }

      if (!auth.isAdmin) {
        if (isWholesaleProduct(productRow)) {
          errors.push({ productId: targetKey, error: 'Forbidden: Wholesale products are admin-only' });
          continue;
        }
        const rowVendor = String(productRow.vendor_code || '').trim().toLowerCase();
        if (!rowVendor || rowVendor !== auth.vendorCode.toLowerCase()) {
          errors.push({ productId: targetKey, error: 'Forbidden: Product belongs to another vendor' });
          continue;
        }
      }

      const updateFields = { updated_at: nowIso };
      if (item.stockStatus !== undefined || item.stock_status !== undefined) {
        const mapped = mapIncomingStockStatus(item.stockStatus ?? item.stock_status);
        updateFields.stock_status = mapped.stock_status;
        updateFields.stock_status_label = mapped.stock_status_label;
        updateFields.status = mapped.status;
      }

      const { error: updErr } = await supabase
        .from('products')
        .update(updateFields)
        .eq('id', productRow.id);

      if (updErr) {
        errors.push({ productId: targetKey, error: updErr.message });
        continue;
      }

      if (item.stockQty !== undefined && item.stockQty !== null && !isNaN(Number(item.stockQty))) {
        const qty = Math.max(0, parseInt(item.stockQty, 10) || 0);
        await supabase
          .from('product_variants')
          .update({ stock_qty: qty })
          .eq('product_id', productRow.id);
      }

      updatedIds.push(productRow.legacy_id || productRow.sku || productRow.id);
    }

    if (updatedIds.length > 0) {
      await invalidateCatalogCaches(supabase).catch(() => {});
    }

    if (updatedIds.length === 0 && errors.length > 0) {
      const firstStatus = errors[0].error.startsWith('Forbidden') ? 403 : 400;
      return Response.json({ error: errors[0].error, errors }, { status: firstStatus, headers: corsHeaders });
    }

    return Response.json(
      {
        success: true,
        updatedCount: updatedIds.length,
        updatedIds,
        errors: errors.length > 0 ? errors : undefined,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[vendorStockHandler] PATCH error:', err);
    return Response.json({ error: err?.message || 'Server error' }, { status: 500, headers: corsHeaders });
  }
}
