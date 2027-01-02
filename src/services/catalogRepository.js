/**
 * @file catalogRepository.js
 * @description Unified Catalog Repository backed solely by Supabase (`public.products`,
 * `public.product_variants`, and `public.product_slug_redirects`).
 */

import { getProductCategorySlug } from '../config.js';
import {
  getCatalogEpoch,
  getOrFetchEdgeCached,
  invalidateCatalogCaches,
  isRealSupabaseClient,
} from '../utils/edgeDataCache.js';
import { normalizeSpecValue, stripCostFromCatalog } from '../utils/catalogSanitizer.js';
import { isWholesaleProduct } from '../utils/categoryHelpers.js';

const TAG_KEY_LABELS = {
  'new-arrival': 'New Arrival',
  'top-seller': 'Top Seller',
  'deal-of-day': 'Deal of the Day',
  'fast-moving': 'Fast Moving',
  'low-moq': 'Low MOQ',
  'ready-stock': 'Ready Stock',
  'pre-order': 'Pre-Order',
  'back-soon': 'Back Soon',
  'out-of-stock': 'Out of Stock',
  archived: 'Archived',
};

const STOCK_STATUS_MAP = {
  in_stock: { key: 'ready-stock', label: 'Ready Stock' },
  low_stock: { key: 'ready-stock', label: 'Low Stock' },
  out_of_stock: { key: 'out-of-stock', label: 'Out of Stock' },
  made_to_order: { key: 'pre-order', label: 'Pre-Order' },
};

function normalizeTagKey(raw) {
  const norm = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');
  if (norm === 'new-arrivals') return 'new-arrival';
  if (norm === 'archive' || norm === 'archieved') return 'archived';
  if (norm === 'deal-of-the-day') return 'deal-of-day';
  return norm;
}

function dedupeStatusTags(tags = []) {
  const seen = new Set();
  const out = [];
  for (const tag of tags) {
    if (!tag || !tag.key) continue;
    const key = normalizeTagKey(tag.key);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label: tag.label || TAG_KEY_LABELS[key] || key });
  }
  return out;
}

/**
 * Normalizes product `images` JSONB into `{ imageObjects, imageUrls }`.
 */
export function normalizeProductImages(rawImages) {
  if (!Array.isArray(rawImages)) return { imageObjects: [], imageUrls: [] };
  const imageObjects = [];
  const imageUrls = [];
  const seenUrls = new Set();

  rawImages.forEach((entry, idx) => {
    let url = '';
    let alt = '';
    let is_cover = idx === 0;
    let sort_order = idx;

    if (typeof entry === 'string') {
      url = entry.trim();
    } else if (entry && typeof entry === 'object') {
      url = String(entry.url || entry.src || '').trim();
      alt = String(entry.alt || '').trim();
      if (entry.is_cover !== undefined) is_cover = Boolean(entry.is_cover);
      if (entry.sort_order !== undefined && !isNaN(Number(entry.sort_order))) {
        sort_order = Number(entry.sort_order);
      }
    }

    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    imageObjects.push({ url, alt, is_cover, sort_order });
    imageUrls.push(url);
  });

  return { imageObjects, imageUrls };
}

/**
 * Transforms a Supabase `products` row + its `product_variants` rows into the
 * exact legacy runtime product shape expected by all storefront & API consumers.
 *
 * @param {Object} row
 * @param {Array<Object>} [variantRows=[]]
 * @param {{ includeCost?: boolean }} [options]
 * @returns {Object|null}
 */
export function transformSupabaseRowToCatalog(row, variantRows = [], options = {}) {
  if (!row) return null;
  const { includeCost = false } = options;

  const id = row.legacy_id || row.sku || String(row.id);
  const specs = (row.specs && typeof row.specs === 'object') ? row.specs : {};
  const { imageObjects, imageUrls } = normalizeProductImages(row.images);

  const sortedVariants = (Array.isArray(variantRows) ? variantRows : [])
    .slice()
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));

  const baseMrp = Number(row.base_price_inr) || 0;
  const baseReseller = Number(row.reseller_price_inr) || baseMrp;
  const baseSingle = row.single_price_inr != null ? Number(row.single_price_inr) : null;
  const baseCod = row.cod_price_inr != null ? Number(row.cod_price_inr) : null;
  const baseOffer = row.offer_price_inr != null ? Number(row.offer_price_inr) : null;
  const baseCost = row.cost_price_inr != null ? Number(row.cost_price_inr) : null;

  const variants = sortedVariants
    .filter((v) => v && v.is_active !== false)
    .map((v) => {
      const vPrices = (v.prices && typeof v.prices === 'object') ? v.prices : {};
      const mrp = Number(vPrices.mrp ?? v.price_override_inr ?? baseMrp) || 0;
      const b2r = Number(vPrices.b2r ?? baseReseller) || mrp;
      const single = vPrices.single != null ? Number(vPrices.single) : baseSingle;
      const cod = vPrices.cod != null ? Number(vPrices.cod) : baseCod;
      const offer = vPrices.offer != null ? Number(vPrices.offer) : baseOffer;

      const prices = { mrp, b2r, single, cod, offer };
      if (includeCost) {
        prices.cost = vPrices.cost != null ? Number(vPrices.cost) : baseCost;
      }

      return {
        id: v.id,
        code: v.variant_sku,
        preCode: v.pre_code || '',
        color: normalizeSpecValue(v.color || v.title || ''),
        size: v.size || '',
        image: v.image_url || imageUrls[0] || '',
        stock: v.stock_qty ?? 10,
        prices,
      };
    });

  // Ensure every image from variants is also represented in images[] if needed
  const allImageUrls = [...imageUrls];
  for (const v of variants) {
    if (v.image && !allImageUrls.includes(v.image)) {
      allImageUrls.push(v.image);
    }
  }

  const colorOptions = [];
  const seenColors = new Set();
  for (const v of variants) {
    const colorName = v.color || 'Standard';
    const key = colorName.toLowerCase();
    if (!seenColors.has(key)) {
      seenColors.add(key);
      colorOptions.push({ name: colorName, image: v.image || allImageUrls[0] || '' });
    }
  }
  const colors = colorOptions.map((c) => c.name);

  // Stock & Status resolution
  const isArchived = row.status === 'archived' || row.status === 'draft';
  const stockMeta = STOCK_STATUS_MAP[row.stock_status] || STOCK_STATUS_MAP.in_stock;
  const stockStatusLabel = row.stock_status_label || stockMeta.label;
  const stockStatusOverride = row.status === 'archived' ? 'archived' : stockMeta.key;

  const rawTags = Array.isArray(row.tags) ? row.tags : [];
  const statusTags = [{ key: stockStatusOverride, label: stockStatusLabel }];
  for (const t of rawTags) {
    const normKey = normalizeTagKey(t);
    if (normKey) {
      statusTags.push({ key: normKey, label: TAG_KEY_LABELS[normKey] || normalizeSpecValue(normKey) });
    }
  }

  const stockInDateStr = row.stock_in_date ? new Date(row.stock_in_date).toISOString() : '';
  const stockTimestamp = row.stock_in_date ? new Date(row.stock_in_date).getTime() : 0;

  let isNew = !isArchived && statusTags.some((t) => t.key === 'new-arrival');
  if (!isNew && !isArchived && stockTimestamp > 0) {
    if (Date.now() - stockTimestamp <= 30 * 24 * 60 * 60 * 1000) {
      isNew = true;
    }
  }
  if (isNew && !statusTags.some((t) => t.key === 'new-arrival')) {
    statusTags.unshift({ key: 'new-arrival', label: 'New Arrival' });
  }
  if (isArchived && !statusTags.some((t) => t.key === 'archived')) {
    statusTags.unshift({ key: 'archived', label: 'Archived' });
  }

  const dedupedTags = dedupeStatusTags(statusTags);
  const tagSet = new Set(dedupedTags.map((t) => t.key));

  const isOutOfStock = row.stock_status === 'out_of_stock' || tagSet.has('out-of-stock');
  const isPreOrder = row.stock_status === 'made_to_order' || tagSet.has('pre-order');
  const isReadyStock = !isOutOfStock && !isPreOrder && !isArchived;

  const totalQty = variants.length > 0
    ? variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0)
    : null;

  const weightKg = row.weight_grams && Number(row.weight_grams) > 0
    ? Number((Number(row.weight_grams) / 1000).toFixed(3))
    : 1.2;

  const category = normalizeSpecValue(row.category || 'Saree') || 'Saree';
  const categorySlug = row.category_slug || getProductCategorySlug(id, category);

  const product = {
    id,
    uuid: row.id,
    groupKey: id,
    sku: row.sku,
    categoryCode: row.category_code || String(id)[0] || '1',
    vendorCode: row.vendor_code || '',
    designCode: row.design_code || '',
    slug: categorySlug,
    seoSlug: row.slug || '',
    title: row.title || '',
    subtitle: row.subtitle || '',
    summary: row.summary || '',
    description: row.description || '',
    metaTitle: row.seo_title || '',
    metaDescription: row.seo_description || '',
    category,
    subCategory: normalizeSpecValue(row.subcategory || ''),
    partner: row.partner_name || '',
    supplierId: row.supplier_id || null,
    sellerProductId: row.seller_product_id || null,
    fabric: normalizeSpecValue(specs.fabric || ''),
    fabricTop: normalizeSpecValue(specs.fabricTop || specs.fabric_top || ''),
    fabricBottom: normalizeSpecValue(specs.fabricBottom || specs.fabric_bottom || ''),
    fabricDupatta: normalizeSpecValue(specs.fabricDupatta || specs.fabric_dupatta || ''),
    work: normalizeSpecValue(specs.work || ''),
    pattern: normalizeSpecValue(specs.pattern || ''),
    weave: normalizeSpecValue(specs.weave || ''),
    purity: normalizeSpecValue(specs.purity || ''),
    type: normalizeSpecValue(specs.type || ''),
    style: normalizeSpecValue(specs.style || ''),
    occasion: normalizeSpecValue(specs.occasion || ''),
    pcSet: String(specs.pcSet || specs.pc_set || '').trim(),
    length: String(specs.length || '').trim(),
    dispatchTime: String(specs.dispatchTime || specs.dispatch_time || '').trim(),
    price: baseMrp,
    base_price: baseMrp,
    mrp: baseMrp,
    reseller_price: baseReseller,
    compareAtPrice: row.compare_at_price_inr != null ? Number(row.compare_at_price_inr) : null,
    priceRange: row.price_range || '',
    comboDiscount: Number(row.combo_discount) || 0,
    variants,
    images: allImageUrls,
    imageObjects,
    cover: allImageUrls[0] || '',
    colors,
    colorOptions,
    totalColors: colorOptions.length,
    video: row.video_url || '',
    weight: weightKg,
    quantity: totalQty,
    stockInDate: stockInDateStr,
    _stockTimestamp: isNaN(stockTimestamp) ? 0 : stockTimestamp,
    _originalIndex: Number(row.sort_order) || 0,
    status: row.status === 'archived' ? 'Archived' : row.status === 'draft' ? 'Draft' : stockStatusLabel,
    statusTags: dedupedTags,
    isArchived,
    isDraft: row.status === 'draft',
    isNew,
    isOutOfStock,
    isPreOrder,
    isTopSeller: tagSet.has('top-seller'),
    isDealOfDay: tagSet.has('deal-of-day'),
    isFastMoving: tagSet.has('fast-moving'),
    isLowMoq: tagSet.has('low-moq'),
    isReadyStock,
    stockStatusOverride,
    stockStatusLabel,
    codEnabled: row.cod_enabled !== false,
    cod_enabled: row.cod_enabled !== false,
    updatedAt: row.updated_at || null,
  };

  if (includeCost && baseCost !== null) {
    product.cost = baseCost;
    product.cost_price_inr = baseCost;
  }

  return product;
}

/**
 * Shared helper: Transforms a `seller_products` row into the canonical catalog product shape.
 * Replaces the 4 divergent copies across productData, catalogHandler, orderPricingVerifier, and catalogGrounding.
 *
 * @param {Object} sp
 * @returns {Object|null}
 */
export function transformSellerProductToCatalog(sp) {
  if (!sp || !sp.sku) return null;
  const baseSku = String(sp.sku).trim();
  const colors = Array.isArray(sp.colors) ? sp.colors : [];
  const images = Array.isArray(sp.images) ? sp.images.filter(Boolean) : [];
  const coverImage = sp.cover_image || images[0] || '';
  const wholesalePrice = sp.wholesale_price != null ? Number(sp.wholesale_price) : 0;

  const colorOptions = colors.map((c) => ({
    name: normalizeSpecValue(c.color || 'Standard'),
    image: c.image_url || coverImage,
  }));

  const variants = colors.map((c, idx) => ({
    code: c.sku || `${baseSku}-${idx + 1}`,
    color: normalizeSpecValue(c.color || ''),
    image: c.image_url || coverImage,
    prices: {
      mrp: wholesalePrice || null,
      b2r: wholesalePrice || null,
      single: null,
      cod: null,
      offer: null,
    },
  }));

  const weightVal = Number(sp.weight);
  const weightKg = (!isNaN(weightVal) && weightVal > 0) ? weightVal : 1.2;
  const category = normalizeSpecValue(sp.category || 'Saree') || 'Saree';

  return {
    id: baseSku,
    groupKey: baseSku,
    sku: baseSku,
    categoryCode: sp.category_code || baseSku[0] || '1',
    vendorCode: sp.seller_code || '',
    designCode: sp.design_code || '',
    slug: getProductCategorySlug(baseSku, category),
    category,
    partner: sp.seller_name || `Vendor ${sp.seller_code || ''}`.trim(),
    fabric: normalizeSpecValue(sp.fabric || ''),
    fabricTop: normalizeSpecValue(sp.fabric_top || ''),
    fabricBottom: normalizeSpecValue(sp.fabric_bottom || ''),
    fabricDupatta: normalizeSpecValue(sp.fabric_dupatta || ''),
    work: normalizeSpecValue(sp.work || ''),
    pattern: normalizeSpecValue(sp.pattern || ''),
    weave: normalizeSpecValue(sp.weave || ''),
    purity: normalizeSpecValue(sp.purity || ''),
    type: normalizeSpecValue(sp.type || ''),
    dispatchTime: String(sp.dispatch_time || sp.dispatch || '').trim(),
    title: sp.title || `${sp.fabric || ''} ${sp.work || ''} ${category}`.trim(),
    price: wholesalePrice,
    base_price: wholesalePrice,
    mrp: wholesalePrice,
    reseller_price: wholesalePrice,
    images: images.length ? images : (coverImage ? [coverImage] : []),
    cover: coverImage,
    variants,
    colors: colorOptions.map((c) => c.name),
    colorOptions,
    totalColors: colorOptions.length,
    weight: weightKg,
    status: 'Ready Stock',
    statusTags: [{ key: 'ready-stock', label: 'Ready Stock' }],
    isReadyStock: true,
    isOutOfStock: false,
    isArchived: false,
  };
}

/**
 * Queries a paginated, SQL-filtered slice of products + their variants from Supabase.
 *
 * @param {any} supabase
 * @param {{
 *   page?: number,
 *   limit?: number,
 *   search?: string,
 *   category?: string,
 *   partner?: string,
 *   stockStatus?: string,
 *   tag?: string,
 *   sort?: string,
 *   includeArchived?: boolean,
 *   includeCost?: boolean,
 *   includeWholesale?: boolean,
 * }} [options]
 * @returns {Promise<{ products: Array<Object>, total: number, page: number, limit: number, totalPages: number }>}
 */
export async function queryCatalogProducts(supabase, options = {}) {
  const page = Math.max(1, parseInt(options.page || 1, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(options.limit || 24, 10) || 24));
  const offset = (page - 1) * limit;

  if (!supabase?.from) {
    return { products: [], total: 0, page, limit, totalPages: 0 };
  }

  const {
    search = '',
    category = '',
    partner = '',
    stockStatus = '',
    tag = '',
    sort = 'default',
    includeArchived = false,
    includeCost = false,
    includeWholesale = false,
  } = options;

  const cleanCat = String(category || '').trim();
  if (!includeWholesale && cleanCat.toLowerCase() === 'wholesale') {
    return { products: [], total: 0, page, limit, totalPages: 0 };
  }

  const productCols = includeCost
    ? '*'
    : 'id, legacy_id, sku, slug, category_slug, title, subtitle, summary, description, category, subcategory, category_code, vendor_code, design_code, partner_name, supplier_id, seller_product_id, status, base_price_inr, reseller_price_inr, single_price_inr, cod_price_inr, cod_enabled, offer_price_inr, compare_at_price_inr, combo_discount, price_range, weight_grams, images, video_url, tags, seo_title, seo_description, specs, stock_status, stock_status_label, stock_in_date, sort_order, created_at, updated_at';

  let query = supabase
    .from('products')
    .select(productCols, { count: 'exact' });

  const cleanStock = String(stockStatus || '').trim().toLowerCase();
  if (cleanStock === 'archived') {
    query = query.eq('status', 'archived');
  } else if (!includeArchived) {
    query = query.eq('status', 'active');
  }

  if (cleanStock && cleanStock !== 'all' && cleanStock !== 'archived') {
    if (cleanStock === 'ready-stock' || cleanStock === 'in_stock') {
      query = query.eq('stock_status', 'in_stock');
    } else if (cleanStock === 'pre-order' || cleanStock === 'made_to_order') {
      query = query.eq('stock_status', 'made_to_order');
    } else if (cleanStock === 'out-of-stock' || cleanStock === 'out_of_stock') {
      query = query.eq('stock_status', 'out_of_stock');
    } else if (cleanStock === 'low_stock' || cleanStock === 'low-stock') {
      query = query.eq('stock_status', 'low_stock');
    }
  }

  if (cleanCat && cleanCat.toLowerCase() !== 'all') {
    query = query.ilike('category', cleanCat);
  }
  if (!includeWholesale) {
    if (typeof query.neq === 'function') {
      query = query.neq('category_slug', 'wholesale');
    }
    if (typeof query.not === 'function') {
      query = query.not('category', 'ilike', 'wholesale');
    }
  }

  const cleanPartner = String(partner || '').trim();
  if (cleanPartner && cleanPartner.toLowerCase() !== 'all') {
    query = query.ilike('partner_name', cleanPartner);
  }

  const cleanTag = normalizeTagKey(tag);
  if (cleanTag) {
    query = query.contains('tags', [cleanTag]);
  }

  const cleanSearch = String(search || '').trim().replace(/[%_,()]/g, ' ').trim();
  if (cleanSearch) {
    query = query.or(
      `title.ilike.%${cleanSearch}%,sku.ilike.%${cleanSearch}%,legacy_id.ilike.%${cleanSearch}%,category.ilike.%${cleanSearch}%,partner_name.ilike.%${cleanSearch}%`
    );
  }

  const cleanSort = String(sort || 'default').trim().toLowerCase();
  if (cleanSort === 'price-asc' || cleanSort === 'price_asc') {
    query = query.order('base_price_inr', { ascending: true });
  } else if (cleanSort === 'price-desc' || cleanSort === 'price_desc') {
    query = query.order('base_price_inr', { ascending: false });
  } else if (cleanSort === 'newest' || cleanSort === 'new-arrivals') {
    query = query
      .order('stock_in_date', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });
  } else if (cleanSort === 'updated') {
    query = query.order('updated_at', { ascending: false });
  } else {
    query = query
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });
  }

  query = query.range(offset, offset + limit - 1);

  const { data: rows, count, error } = await query;
  if (error) throw error;

  const productRows = Array.isArray(rows) ? rows : [];
  if (productRows.length === 0) {
    return {
      products: [],
      total: Number(count || 0),
      page,
      limit,
      totalPages: Math.ceil((Number(count || 0)) / limit),
    };
  }

  const productIds = productRows.map((r) => r.id).filter(Boolean);
  const { data: variantRows } = await supabase
    .from('product_variants')
    .select('*')
    .in('product_id', productIds)
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  const variantsByProductId = new Map();
  for (const v of Array.isArray(variantRows) ? variantRows : []) {
    if (!v?.product_id) continue;
    if (!variantsByProductId.has(v.product_id)) {
      variantsByProductId.set(v.product_id, []);
    }
    variantsByProductId.get(v.product_id).push(v);
  }

  let products = productRows.map((row) =>
    transformSupabaseRowToCatalog(row, variantsByProductId.get(row.id) || [], { includeCost })
  );
  if (!includeWholesale) {
    products = products.filter((p) => !isWholesaleProduct(p));
  }
  if (!includeCost) {
    products = stripCostFromCatalog(products);
  }

  const total = Number(count || productRows.length);
  return {
    products,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Fetches specific products by `legacy_id`, `sku`, `id` (UUID), or `product_variants.variant_sku`.
 * Queries ONLY the requested identifiers instead of loading the entire catalog.
 *
 * @param {any} supabase
 * @param {Array<string>} ids
 * @param {{ includeArchived?: boolean, includeCost?: boolean, includeWholesale?: boolean }} [options]
 * @returns {Promise<Array<Object>>}
 */
export async function fetchProductsByIdentifiers(supabase, ids = [], options = {}) {
  if (!supabase?.from) return [];
  const cleanIds = Array.from(
    new Set(
      (Array.isArray(ids) ? ids : [ids])
        .map((x) => String(x || '').trim())
        .filter(Boolean)
    )
  );
  if (cleanIds.length === 0) return [];

  const { includeArchived = false, includeCost = false, includeWholesale = false } = options;
  const productCols = includeCost
    ? '*'
    : 'id, legacy_id, sku, slug, category_slug, title, subtitle, summary, description, category, subcategory, category_code, vendor_code, design_code, partner_name, supplier_id, seller_product_id, status, base_price_inr, reseller_price_inr, single_price_inr, cod_price_inr, cod_enabled, offer_price_inr, compare_at_price_inr, combo_discount, price_range, weight_grams, images, video_url, tags, seo_title, seo_description, specs, stock_status, stock_status_label, stock_in_date, sort_order, created_at, updated_at';

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const uuidIds = cleanIds.filter((id) => uuidRegex.test(id));
  const safePostgrestVal = (val) => `"${String(val).replace(/"/g, '')}"`;
  const quotedList = cleanIds.map(safePostgrestVal).join(',');

  const orClauses = [
    `legacy_id.in.(${quotedList})`,
    `sku.in.(${quotedList})`,
  ];
  if (uuidIds.length > 0) {
    orClauses.push(`id.in.(${uuidIds.map(safePostgrestVal).join(',')})`);
  }

  let query = supabase
    .from('products')
    .select(productCols)
    .or(orClauses.join(','));

  if (!includeArchived) {
    query = query.eq('status', 'active');
  }

  const { data: directRows, error: directErr } = await query;
  if (directErr) throw directErr;

  const rowMap = new Map();
  for (const r of Array.isArray(directRows) ? directRows : []) {
    if (r?.id) rowMap.set(r.id, r);
  }

  // Also check if any IDs are variant_skus not yet matched via parent product
  const matchedKeys = new Set();
  for (const r of rowMap.values()) {
    if (r.legacy_id) matchedKeys.add(String(r.legacy_id));
    if (r.sku) matchedKeys.add(String(r.sku));
    if (r.id) matchedKeys.add(String(r.id));
  }
  const unresolvedIds = cleanIds.filter((id) => !matchedKeys.has(id));

  if (unresolvedIds.length > 0) {
    const { data: matchedVariants } = await supabase
      .from('product_variants')
      .select('product_id')
      .in('variant_sku', unresolvedIds)
      .eq('is_active', true);

    const extraProductIds = Array.from(
      new Set(
        (Array.isArray(matchedVariants) ? matchedVariants : [])
          .map((v) => v.product_id)
          .filter((pid) => pid && !rowMap.has(pid))
      )
    );

    if (extraProductIds.length > 0) {
      let extraQuery = supabase
        .from('products')
        .select(productCols)
        .in('id', extraProductIds);
      if (!includeArchived) {
        extraQuery = extraQuery.eq('status', 'active');
      }
      const { data: extraRows } = await extraQuery;
      for (const r of Array.isArray(extraRows) ? extraRows : []) {
        if (r?.id) rowMap.set(r.id, r);
      }
    }
  }

  const allRows = Array.from(rowMap.values());
  if (allRows.length === 0) return [];

  const allProductIds = allRows.map((r) => r.id);
  const { data: variantRows } = await supabase
    .from('product_variants')
    .select('*')
    .in('product_id', allProductIds)
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  const variantsByProductId = new Map();
  for (const v of Array.isArray(variantRows) ? variantRows : []) {
    if (!v?.product_id) continue;
    if (!variantsByProductId.has(v.product_id)) {
      variantsByProductId.set(v.product_id, []);
    }
    variantsByProductId.get(v.product_id).push(v);
  }

  let products = allRows.map((row) =>
    transformSupabaseRowToCatalog(row, variantsByProductId.get(row.id) || [], { includeCost })
  );
  if (!includeWholesale) {
    products = products.filter((p) => !isWholesaleProduct(p));
  }

  return includeCost ? products : stripCostFromCatalog(products);
}

/**
 * Queries all products + variants from Supabase `products` & `product_variants`.
 * Returns `null` if the `products` table is empty or does not exist (safe cutover fallback).
 *
 * @param {any} supabase
 * @param {{ includeArchived?: boolean, includeCost?: boolean, includeWholesale?: boolean, bypassCache?: boolean }} [options]
 * @returns {Promise<Array<Object>|null>}
 */
export async function fetchCatalogFromSupabase(supabase, options = {}) {
  if (!supabase?.from) return null;
  const {
    includeArchived = false,
    includeCost = false,
    includeWholesale = false,
    bypassCache = false,
  } = options;

  const useEdgeCache = !bypassCache && isRealSupabaseClient(supabase);
  const epoch = useEdgeCache ? await getCatalogEpoch() : '0';
  const cacheKey = includeWholesale
    ? (includeArchived
        ? `catalog:supabase:v${epoch}:all:wholesale`
        : `catalog:supabase:v${epoch}:wholesale`)
    : (includeArchived
        ? `catalog:supabase:v${epoch}:all`
        : `catalog:supabase:v${epoch}:active`);

  const loadRaw = async () => {
    const productCols = includeCost
      ? '*'
      : 'id, legacy_id, sku, slug, category_slug, title, subtitle, summary, description, category, subcategory, category_code, vendor_code, design_code, partner_name, supplier_id, seller_product_id, status, base_price_inr, reseller_price_inr, single_price_inr, cod_price_inr, cod_enabled, offer_price_inr, compare_at_price_inr, combo_discount, price_range, weight_grams, images, video_url, tags, seo_title, seo_description, specs, stock_status, stock_status_label, stock_in_date, sort_order, created_at, updated_at';

    const allProducts = [];
    const PAGE_SIZE = 1000;
    let offset = 0;

    while (true) {
      let query = supabase
        .from('products')
        .select(productCols)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (!includeArchived) {
        query = query.eq('status', 'active');
      }

      const { data: rows, error } = await query;
      if (error) {
        // Table missing or schema not ready -> fall back to sheets
        if (
          error.code === '42P01' ||
          error.code === 'PGRST205' ||
          String(error.message || '').includes('does not exist')
        ) {
          return null;
        }
        throw error;
      }

      if (!Array.isArray(rows) || rows.length === 0) break;
      allProducts.push(...rows);
      if (rows.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
    }

    if (allProducts.length === 0) {
      return null;
    }

    // Fetch variants in batches
    const allVariants = [];
    let vOffset = 0;
    while (true) {
      const { data: vRows, error: vErr } = await supabase
        .from('product_variants')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .range(vOffset, vOffset + PAGE_SIZE - 1);

      if (vErr) {
        console.warn('[catalogRepository] product_variants fetch warning:', vErr.message);
        break;
      }
      if (!Array.isArray(vRows) || vRows.length === 0) break;
      allVariants.push(...vRows);
      if (vRows.length < PAGE_SIZE) break;
      vOffset += PAGE_SIZE;
    }

    const variantsByProductId = new Map();
    for (const v of allVariants) {
      if (!v?.product_id) continue;
      if (!variantsByProductId.has(v.product_id)) {
        variantsByProductId.set(v.product_id, []);
      }
      variantsByProductId.get(v.product_id).push(v);
    }

    const transformed = allProducts.map((row) =>
      transformSupabaseRowToCatalog(row, variantsByProductId.get(row.id) || [], { includeCost })
    );
    const scoped = includeWholesale ? transformed : transformed.filter((p) => !isWholesaleProduct(p));
    return includeCost ? scoped : stripCostFromCatalog(scoped);
  };

  const rows = await getOrFetchEdgeCached(
    includeCost ? `${cacheKey}:internal` : cacheKey,
    loadRaw,
    {
      ttlSeconds: 300,
      r2TtlSeconds: 1800,
      bypass: !useEdgeCache,
    }
  );

  if (!Array.isArray(rows) || rows.length === 0) return null;
  // Cost fields are already stripped inside loadRaw() before caching when includeCost is false,
  // so avoid deep-cloning all products & variants on every L1/L2/L3 cache hit.
  return includeWholesale ? rows : rows.filter((p) => !isWholesaleProduct(p));
}

/**
 * Fetches a single product by `legacy_id`, `sku`, `slug`, or `product_slug_redirects.old_slug`.
 *
 * @param {any} supabase
 * @param {string} identifier
 * @param {{ includeArchived?: boolean, includeCost?: boolean, includeWholesale?: boolean }} [options]
 * @returns {Promise<{ product: Object|null, redirectedFromSlug: string|null }>}
 */
export async function fetchProductByIdentifier(supabase, identifier, options = {}) {
  const cleanId = String(identifier || '').trim();
  if (!supabase?.from || !cleanId) {
    return { product: null, redirectedFromSlug: null };
  }

  const { includeArchived = false, includeCost = false, includeWholesale = false } = options;

  const findProduct = async (field, value) => {
    let query = supabase
      .from('products')
      .select('*')
      .eq(field, value);
    if (!includeArchived) {
      query = query.eq('status', 'active');
    }
    const { data, error } = await query.maybeSingle();
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      console.warn(`[catalogRepository] Lookup by ${field} warning:`, error.message);
    }
    return data || null;
  };

  // 1. Direct lookup: legacy_id, sku, or slug
  let row = await findProduct('legacy_id', cleanId);
  if (!row) row = await findProduct('sku', cleanId);
  if (!row) row = await findProduct('slug', cleanId.toLowerCase());

  let redirectedFromSlug = null;

  // 2. Fallback: check product_slug_redirects
  if (!row) {
    try {
      const { data: redir } = await supabase
        .from('product_slug_redirects')
        .select('product_id, legacy_id, old_slug')
        .eq('old_slug', cleanId.toLowerCase())
        .maybeSingle();

      if (redir?.product_id) {
        let q = supabase.from('products').select('*').eq('id', redir.product_id);
        if (!includeArchived) q = q.eq('status', 'active');
        const { data: targetRow } = await q.maybeSingle();
        if (targetRow) {
          row = targetRow;
          redirectedFromSlug = redir.old_slug;
        }
      }
    } catch {
      // product_slug_redirects table may not exist yet
    }
  }

  if (!row) {
    return { product: null, redirectedFromSlug: null };
  }
  if (!includeWholesale && isWholesaleProduct(row)) {
    return { product: null, redirectedFromSlug: null };
  }

  const { data: variants } = await supabase
    .from('product_variants')
    .select('*')
    .eq('product_id', row.id)
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  const product = transformSupabaseRowToCatalog(row, variants || [], { includeCost });
  return {
    product: includeCost ? product : stripCostFromCatalog(product),
    redirectedFromSlug,
  };
}

/**
 * Loads the unified catalog from Supabase (`public.products` + `public.product_variants`).
 *
 * @param {any} supabase
 * @param {{ includeArchived?: boolean, includeCost?: boolean, includeWholesale?: boolean, bypassCache?: boolean }} [options]
 * @returns {Promise<{ source: 'supabase', products: Array<Object> }>}
 */
export async function getUnifiedCatalog(supabase, options = {}) {
  const {
    includeArchived = false,
    includeCost = false,
    includeWholesale = false,
    bypassCache = false,
  } = options;

  if (!supabase?.from) {
    return { source: 'supabase', products: [] };
  }

  const supaProducts = await fetchCatalogFromSupabase(supabase, {
    includeArchived,
    includeCost,
    includeWholesale,
    bypassCache,
  });

  let products = Array.isArray(supaProducts) ? supaProducts : [];
  if (!includeWholesale) {
    products = products.filter((p) => !isWholesaleProduct(p));
  }
  return {
    source: 'supabase',
    products: includeCost ? products : stripCostFromCatalog(products),
  };
}

/**
 * Safely calls `decrement_variant_stock` or `restock_variant_stock` RPC for an order's items.
 * Gracefully skips if `product_variants` does not yet contain a legacy SKU or RPC is unavailable.
 *
 * @param {any} supabase
 * @param {string} orderId
 * @param {'decrement'|'restock'} [action='decrement']
 * @returns {Promise<{ ok: boolean, skipped?: boolean, error?: string }>}
 */
export async function adjustOrderVariantStock(supabase, orderId, action = 'decrement') {
  if (!supabase?.from || !supabase?.rpc || !orderId) {
    return { ok: false, skipped: true };
  }

  try {
    const { data: items, error: itemsErr } = await supabase
      .from('order_items')
      .select('product_id, product_legacy_id, variant_sku, sku, quantity')
      .eq('order_id', orderId);

    if (itemsErr || !Array.isArray(items) || items.length === 0) {
      return { ok: true, skipped: true };
    }

    const pItems = items
      .map((item) => ({
        variant_sku: String(item.variant_sku || item.sku || '').trim() || null,
        product_legacy_id: String(item.product_legacy_id || item.product_id || '').trim() || null,
        qty: Math.max(1, parseInt(item.quantity || 1, 10) || 1),
      }))
      .filter((i) => i.variant_sku || i.product_legacy_id);

    if (pItems.length === 0) {
      return { ok: true, skipped: true };
    }

    const rpcName = action === 'restock' ? 'restock_variant_stock' : 'decrement_variant_stock';
    const { data: rpcRes, error: rpcErr } = await supabase.rpc(rpcName, { p_items: pItems });

    if (rpcErr) {
      console.warn(`[catalogRepository] ${rpcName} skipped for order ${orderId}:`, rpcErr.message);
      return { ok: false, skipped: true, error: rpcErr.message };
    }

    if (rpcRes?.updated_variants > 0) {
      await invalidateCatalogCaches(supabase).catch(() => {});
    }

    return { ok: true, ...rpcRes };
  } catch (err) {
    console.warn(`[catalogRepository] adjustOrderVariantStock(${action}) warning:`, err?.message || err);
    return { ok: false, skipped: true, error: err?.message };
  }
}
