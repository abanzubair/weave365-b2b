/**
 * @file adminProductsHandler.js
 * @description Secure Admin Products CRUD, Bulk Actions, CSV Import/Export,
 * and Seller Submission Approval API handler.
 *
 * Protected by Bearer JWT + admin role verification (`NEXT_PUBLIC_ADMIN_EMAILS`,
 * `profiles.role === 'admin'`, or `app_metadata.role === 'admin'`).
 */

export const runtime = 'edge';

import { getProductCategorySlug } from '../../../src/config.js';
import { normalizeSpecValue } from '../../../src/utils/catalogSanitizer.js';
import { invalidateCatalogCaches } from '../../../src/utils/edgeDataCache.js';
import { transformSupabaseRowToCatalog } from '../../../src/services/catalogRepository.js';
import { deleteFromR2ByUrl } from './uploadHandler.js';

const ALLOWED_ADMIN_ORIGINS = [
  'https://www.weave365.com',
  'https://weave365.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

function getCorsHeaders(request) {
  const origin = request?.headers?.get('origin');
  const isAllowed = origin && (ALLOWED_ADMIN_ORIGINS.includes(origin) || origin.endsWith('.weave365.com'));
  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : 'https://www.weave365.com',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
  };
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(url, key, { auth: { persistSession: false } })
  );
}

async function verifyAdminAuth(request, supabase) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { authorized: false, status: 401, error: 'Missing authentication token.' };
  }

  const { data: { user: authUser }, error: userError } = await supabase.auth.getUser(token);
  if (userError || !authUser?.email) {
    return { authorized: false, status: 401, error: 'Invalid or expired session token.' };
  }

  const adminEmailsList = String(process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const userEmail = authUser.email.trim().toLowerCase();
  let isAuthorized =
    adminEmailsList.includes(userEmail) ||
    authUser.app_metadata?.role === 'admin';

  if (!isAuthorized) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', authUser.id)
      .maybeSingle();

    if (profile?.role === 'admin') {
      isAuthorized = true;
    }
  }

  if (!isAuthorized) {
    return { authorized: false, status: 403, error: 'Forbidden: Admin privileges required.' };
  }

  return { authorized: true, user: authUser };
}

function isUuid(val) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(val || '').trim());
}

function toNullableUuid(val) {
  const s = String(val ?? '').trim();
  return isUuid(s) ? s : null;
}

function slugifyText(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildNormalizedSpecs(input = {}) {
  const src = (input.specs && typeof input.specs === 'object') ? input.specs : input;
  const specs = {};
  const fields = [
    ['fabric', 'fabric'],
    ['fabricTop', 'fabricTop'],
    ['fabricBottom', 'fabricBottom'],
    ['fabricDupatta', 'fabricDupatta'],
    ['work', 'work'],
    ['pattern', 'pattern'],
    ['weave', 'weave'],
    ['purity', 'purity'],
    ['type', 'type'],
    ['style', 'style'],
    ['occasion', 'occasion'],
  ];
  for (const [outKey, inKey] of fields) {
    const val = src[inKey] ?? input[inKey];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      specs[outKey] = normalizeSpecValue(val);
    }
  }
  const pcSet = src.pcSet ?? src.pc_set ?? input.pcSet;
  if (pcSet) specs.pcSet = String(pcSet).trim();
  const length = src.length ?? input.length;
  if (length) specs.length = String(length).trim();
  const dispatchTime = src.dispatchTime ?? src.dispatch_time ?? input.dispatchTime;
  if (dispatchTime) specs.dispatchTime = String(dispatchTime).trim();
  return specs;
}

function normalizeImagesInput(rawImages) {
  if (!Array.isArray(rawImages)) return [];
  return rawImages
    .map((item, idx) => {
      if (typeof item === 'string') {
        const url = item.trim();
        return url ? { url, alt: '', is_cover: idx === 0, sort_order: idx } : null;
      }
      if (item && typeof item === 'object') {
        const url = String(item.url || item.src || '').trim();
        if (!url) return null;
        return {
          url,
          alt: String(item.alt || '').trim(),
          is_cover: item.is_cover !== undefined ? Boolean(item.is_cover) : idx === 0,
          sort_order: item.sort_order !== undefined ? Number(item.sort_order) : idx,
        };
      }
      return null;
    })
    .filter(Boolean);
}

function extractImageUrlSet(imagesJson, variants = []) {
  const urls = new Set();
  if (Array.isArray(imagesJson)) {
    for (const img of imagesJson) {
      const u = typeof img === 'string' ? img.trim() : String(img?.url || '').trim();
      if (u) urls.add(u);
    }
  }
  if (Array.isArray(variants)) {
    for (const v of variants) {
      const u = String(v?.image_url || v?.image || '').trim();
      if (u) urls.add(u);
    }
  }
  return urls;
}

async function resolveProductRow(supabase, idOrKey) {
  const key = String(idOrKey || '').trim();
  if (!key) return null;

  if (isUuid(key)) {
    const { data } = await supabase.from('products').select('*').eq('id', key).maybeSingle();
    if (data) return data;
  }

  const { data: byLegacy } = await supabase.from('products').select('*').eq('legacy_id', key).maybeSingle();
  if (byLegacy) return byLegacy;

  const { data: bySku } = await supabase.from('products').select('*').eq('sku', key).maybeSingle();
  return bySku || null;
}

async function fetchFullAdminProduct(supabase, productRow) {
  const [{ data: variants }, { data: redirects }] = await Promise.all([
    supabase
      .from('product_variants')
      .select('*')
      .eq('product_id', productRow.id)
      .order('sort_order', { ascending: true }),
    supabase
      .from('product_slug_redirects')
      .select('old_slug, created_at')
      .eq('product_id', productRow.id)
      .order('created_at', { ascending: false }),
  ]);

  const mapped = transformSupabaseRowToCatalog(productRow, variants || [], { includeCost: true });
  return {
    ...mapped,
    redirects: redirects || [],
    rawVariants: variants || [],
    rawRow: productRow,
  };
}

async function isR2ImageReferencedElsewhere(supabase, url, excludeProductId) {
  try {
    const { data: orderRefs } = await supabase
      .from('order_items')
      .select('id')
      .eq('thumbnail_url', url)
      .limit(1);
    if (Array.isArray(orderRefs) && orderRefs.length > 0) return true;

    const { data: variantRefs } = await supabase
      .from('product_variants')
      .select('id')
      .eq('image_url', url)
      .neq('product_id', excludeProductId)
      .limit(1);
    if (Array.isArray(variantRefs) && variantRefs.length > 0) return true;

    const { data: prodRefs } = await supabase
      .from('products')
      .select('id')
      .neq('id', excludeProductId)
      .ilike('images::text', `%${url}%`)
      .limit(1);
    if (Array.isArray(prodRefs) && prodRefs.length > 0) return true;
  } catch (err) {
    console.warn('[adminProducts] R2 reference check failed (preserving image):', err?.message || err);
    return true;
  }
  return false;
}

function buildVariantRows(productId, baseSku, basePrices, variantsInput = []) {
  if (!Array.isArray(variantsInput) || variantsInput.length === 0) {
    return [
      {
        product_id: productId,
        variant_sku: `${baseSku}-1`,
        pre_code: '',
        title: 'Standard',
        color: 'Standard',
        size: '',
        price_override_inr: basePrices.base_price_inr ?? null,
        prices: {
          mrp: basePrices.base_price_inr ?? 0,
          b2r: basePrices.reseller_price_inr ?? basePrices.base_price_inr ?? 0,
          single: basePrices.single_price_inr ?? null,
          cod: basePrices.cod_price_inr ?? null,
          offer: basePrices.offer_price_inr ?? null,
        },
        stock_qty: 10,
        image_url: null,
        sort_order: 0,
        is_active: true,
      },
    ];
  }

  return variantsInput.map((v, idx) => {
    const color = normalizeSpecValue(v.color || v.title || `Variant ${idx + 1}`);
    const vSku = String(v.variant_sku || v.sku || v.code || `${baseSku}-${idx + 1}`).trim();
    const pricesObj = (v.prices && typeof v.prices === 'object') ? v.prices : {};
    const mrp = pricesObj.mrp ?? v.price_override_inr ?? basePrices.base_price_inr ?? 0;

    return {
      ...(v.id && isUuid(v.id) ? { id: v.id } : {}),
      product_id: productId,
      variant_sku: vSku,
      pre_code: String(v.pre_code || v.preCode || '').trim(),
      title: String(v.title || color || vSku).trim(),
      color,
      size: String(v.size || '').trim(),
      price_override_inr: v.price_override_inr != null ? Number(v.price_override_inr) : Number(mrp),
      prices: {
        mrp: Number(mrp) || 0,
        b2r: Number(pricesObj.b2r ?? pricesObj.reseller ?? basePrices.reseller_price_inr ?? mrp) || 0,
        single: pricesObj.single != null ? Number(pricesObj.single) : (basePrices.single_price_inr ?? null),
        cod: pricesObj.cod != null ? Number(pricesObj.cod) : (basePrices.cod_price_inr ?? null),
        offer: pricesObj.offer != null ? Number(pricesObj.offer) : (basePrices.offer_price_inr ?? null),
      },
      stock_qty: Math.max(0, parseInt(v.stock_qty ?? v.stock ?? 10, 10) || 0),
      image_url: v.image_url || v.image || null,
      sort_order: v.sort_order !== undefined ? Number(v.sort_order) : idx,
      is_active: v.is_active !== false,
    };
  });
}

/**
 * GET /api/admin/products
 */
async function handleListProducts(request, supabase, corsHeaders) {
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '25', 10) || 25));
  const offset = (page - 1) * limit;
  const search = String(searchParams.get('search') || '').trim();
  const status = String(searchParams.get('status') || 'all').trim().toLowerCase();
  const category = String(searchParams.get('category') || '').trim();
  const supplierId = String(searchParams.get('supplier_id') || '').trim();
  const vendorCode = String(searchParams.get('vendor_code') || '').trim();
  const fabric = String(searchParams.get('fabric') || '').trim();
  const weave = String(searchParams.get('weave') || '').trim();
  const sort = String(searchParams.get('sort') || 'updated_desc').trim().toLowerCase();

  let query = supabase
    .from('products')
    .select(
      '*, product_variants(id, variant_sku, color, stock_qty, is_active, image_url, prices, sort_order, pre_code, size, price_override_inr, title)',
      { count: 'exact' }
    );

  if (status && status !== 'all') {
    if (status === 'out_of_stock') {
      query = query.eq('stock_status', 'out_of_stock');
    } else {
      query = query.eq('status', status);
    }
  }
  if (category) query = query.ilike('category', category);
  if (supplierId) {
    query = isUuid(supplierId)
      ? query.eq('supplier_id', supplierId)
      : query.eq('vendor_code', supplierId);
  }
  if (vendorCode) query = query.ilike('vendor_code', vendorCode);
  if (fabric) query = query.ilike('specs->>fabric', fabric);
  if (weave) query = query.ilike('specs->>weave', weave);

  const cleanSearch = search.replace(/[%_,()]/g, ' ').trim();
  if (cleanSearch) {
    query = query.or(
      `title.ilike.%${cleanSearch}%,sku.ilike.%${cleanSearch}%,legacy_id.ilike.%${cleanSearch}%,slug.ilike.%${cleanSearch}%,category.ilike.%${cleanSearch}%,vendor_code.ilike.%${cleanSearch}%,partner_name.ilike.%${cleanSearch}%`
    );
  }

  if (sort === 'updated_asc') {
    query = query.order('updated_at', { ascending: true });
  } else if (sort === 'price_asc') {
    query = query.order('base_price_inr', { ascending: true });
  } else if (sort === 'price_desc') {
    query = query.order('base_price_inr', { ascending: false });
  } else if (sort === 'title_asc') {
    query = query.order('title', { ascending: true });
  } else {
    query = query.order('updated_at', { ascending: false });
  }

  query = query.range(offset, offset + limit - 1);

  const [productsRes, facetsRes] = await Promise.all([
    query,
    supabase.rpc('get_admin_product_facets'),
  ]);

  if (productsRes.error) {
    return Response.json({ error: productsRes.error.message }, { status: 500, headers: corsHeaders });
  }

  const pageRows = Array.isArray(productsRes.data) ? productsRes.data : [];
  const total = Number(productsRes.count ?? pageRows.length);
  const pageSlice = pageRows.map((row) =>
    transformSupabaseRowToCatalog(row, row.product_variants || [], { includeCost: true })
  );

  const rpcData = facetsRes?.data && typeof facetsRes.data === 'object' ? facetsRes.data : {};
  const counts = rpcData.counts || { all: total, active: 0, draft: 0, archived: 0, out_of_stock: 0 };
  const facets = {
    categories: Array.isArray(rpcData.categories) ? rpcData.categories : [],
    fabrics: Array.isArray(rpcData.fabrics) ? rpcData.fabrics : [],
    weaves: Array.isArray(rpcData.weaves) ? rpcData.weaves : [],
    suppliers: Array.isArray(rpcData.suppliers) ? rpcData.suppliers : [],
  };

  return Response.json(
    {
      products: pageSlice,
      total,
      page,
      limit,
      facets,
      counts,
    },
    {
      status: 200,
      headers: {
        ...corsHeaders,
        'Cache-Control': 'private, no-store, max-age=0',
      },
    }
  );
}

/**
 * GET /api/admin/products/seller-submissions
 */
async function handleSellerSubmissions(request, supabase, corsHeaders) {
  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');

  let query = supabase
    .from('seller_products')
    .select('*')
    .order('created_at', { ascending: false });

  if (status && status !== 'all') {
    query = query.eq('status', status.trim());
  }

  const { data, error } = await query;
  if (error) {
    return Response.json({ error: error.message }, { status: 500, headers: corsHeaders });
  }
  return Response.json(
    { submissions: data || [] },
    {
      status: 200,
      headers: {
        ...corsHeaders,
        'Cache-Control': 'private, no-store, max-age=0',
      },
    }
  );
}

/**
 * POST /api/admin/products
 */
async function handleCreateProduct(request, supabase, authUser, corsHeaders) {
  const body = await request.json();
  const sku = String(body.sku || body.legacy_id || body.id || '').trim();
  const title = String(body.title || '').trim();
  const category = normalizeSpecValue(body.category || 'Saree') || 'Saree';

  if (!sku || !title) {
    return Response.json({ error: 'SKU and title are required.' }, { status: 400, headers: corsHeaders });
  }

  const slug = slugifyText(body.slug || body.seoSlug || `${title}-${sku}`);
  if (!slug) {
    return Response.json({ error: 'A valid slug is required.' }, { status: 400, headers: corsHeaders });
  }

  // Check unique SKU & slug
  const { data: existing } = await supabase
    .from('products')
    .select('id, sku, slug')
    .or(`sku.eq.${sku},slug.eq.${slug}`)
    .limit(1);

  if (Array.isArray(existing) && existing.length > 0) {
    return Response.json(
      { error: `A product with SKU "${sku}" or slug "${slug}" already exists.` },
      { status: 409, headers: corsHeaders }
    );
  }

  const basePrice = Number(body.base_price_inr ?? body.mrp ?? body.price ?? 0) || 0;
  const resellerPrice = Number(body.reseller_price_inr ?? body.reseller_price ?? basePrice) || 0;
  const singlePrice = body.single_price_inr != null ? Number(body.single_price_inr) : null;
  const codPrice = body.cod_price_inr != null ? Number(body.cod_price_inr) : null;
  const offerPrice = body.offer_price_inr != null ? Number(body.offer_price_inr) : null;
  const costPrice = body.cost_price_inr != null ? Number(body.cost_price_inr) : (body.cost != null ? Number(body.cost) : null);

  const weightGrams = body.weight_grams != null
    ? Math.max(1, parseInt(body.weight_grams, 10) || 1200)
    : (body.weight ? Math.max(1, Math.round(Number(body.weight) * 1000)) : 1200);

  const insertRow = {
    legacy_id: String(body.legacy_id || sku).trim(),
    sku,
    slug,
    category_slug: body.category_slug || getProductCategorySlug(sku, category),
    title,
    subtitle: body.subtitle || null,
    summary: body.summary || null,
    description: body.description || null,
    category,
    subcategory: body.subcategory || body.subCategory ? normalizeSpecValue(body.subcategory || body.subCategory) : null,
    category_code: body.category_code || body.categoryCode || sku[0] || '1',
    vendor_code: body.vendor_code || body.vendorCode || null,
    design_code: body.design_code || body.designCode || null,
    partner_name: body.partner_name || body.partner || null,
    supplier_id: toNullableUuid(body.supplier_id),
    seller_product_id: toNullableUuid(body.seller_product_id),
    status: ['active', 'draft', 'archived'].includes(body.status) ? body.status : 'active',
    base_price_inr: basePrice,
    reseller_price_inr: resellerPrice,
    single_price_inr: singlePrice,
    cod_price_inr: codPrice,
    offer_price_inr: offerPrice,
    compare_at_price_inr: body.compare_at_price_inr != null ? Number(body.compare_at_price_inr) : null,
    cost_price_inr: costPrice,
    combo_discount: Number(body.combo_discount ?? body.combo_discount_inr ?? body.comboDiscount ?? 0) || 0,
    price_range: body.price_range || body.priceRange || null,
    weight_grams: weightGrams,
    images: normalizeImagesInput(body.images),
    video_url: body.video_url || body.video || null,
    tags: Array.isArray(body.tags) ? body.tags : [],
    seo_title: body.seo_title || body.metaTitle || null,
    seo_description: body.seo_description || body.metaDescription || null,
    specs: buildNormalizedSpecs(body),
    stock_status: ['in_stock', 'low_stock', 'out_of_stock', 'made_to_order'].includes(body.stock_status)
      ? body.stock_status
      : 'in_stock',
    stock_status_label: body.stock_status_label || null,
    stock_in_date: body.stock_in_date || new Date().toISOString(),
    sort_order: Number(body.sort_order) || 0,
  };

  const { data: created, error: insertErr } = await supabase
    .from('products')
    .insert([insertRow])
    .select()
    .single();

  if (insertErr) {
    return Response.json({ error: insertErr.message }, { status: 500, headers: corsHeaders });
  }

  const variantRows = buildVariantRows(created.id, sku, insertRow, body.variants);
  const { error: varErr } = await supabase.from('product_variants').insert(variantRows);
  if (varErr) {
    // Atomic rollback of parent product
    await supabase.from('products').delete().eq('id', created.id);
    return Response.json({ error: `Variant creation failed: ${varErr.message}` }, { status: 500, headers: corsHeaders });
  }

  await invalidateCatalogCaches(supabase);

  const product = await fetchFullAdminProduct(supabase, created);
  return Response.json({ product }, { status: 201, headers: corsHeaders });
}

/**
 * PATCH /api/admin/products/:id
 */
async function handleUpdateProduct(request, supabase, idOrKey, authUser, corsHeaders) {
  const existing = await resolveProductRow(supabase, idOrKey);
  if (!existing) {
    return Response.json({ error: 'Product not found.' }, { status: 404, headers: corsHeaders });
  }

  const body = await request.json();
  const { data: existingVariants } = await supabase
    .from('product_variants')
    .select('*')
    .eq('product_id', existing.id);

  const oldImageUrls = extractImageUrlSet(existing.images, existingVariants);

  const nextCategory = body.category ? normalizeSpecValue(body.category) : existing.category;
  const nextSlug = body.slug || body.seoSlug ? slugifyText(body.slug || body.seoSlug) : existing.slug;
  const slugChanged = Boolean(nextSlug && nextSlug !== existing.slug);

  if (slugChanged) {
    const { data: conflict } = await supabase
      .from('products')
      .select('id')
      .eq('slug', nextSlug)
      .neq('id', existing.id)
      .maybeSingle();
    if (conflict) {
      return Response.json({ error: `Slug "${nextSlug}" is already in use.` }, { status: 409, headers: corsHeaders });
    }
  }

  const updatePayload = {};
  if (body.title !== undefined) updatePayload.title = String(body.title).trim();
  if (body.subtitle !== undefined) updatePayload.subtitle = body.subtitle;
  if (body.summary !== undefined) updatePayload.summary = body.summary;
  if (body.description !== undefined) updatePayload.description = body.description;
  if (body.category !== undefined) {
    updatePayload.category = nextCategory;
    updatePayload.category_slug = body.category_slug || getProductCategorySlug(existing.legacy_id || existing.sku, nextCategory);
  }
  if (body.category_slug !== undefined) updatePayload.category_slug = body.category_slug;
  if (body.subcategory !== undefined || body.subCategory !== undefined) {
    updatePayload.subcategory = normalizeSpecValue(body.subcategory ?? body.subCategory);
  }
  if (body.vendor_code !== undefined || body.vendorCode !== undefined) {
    updatePayload.vendor_code = body.vendor_code ?? body.vendorCode;
  }
  if (body.design_code !== undefined || body.designCode !== undefined) {
    updatePayload.design_code = body.design_code ?? body.designCode;
  }
  if (body.partner_name !== undefined || body.partner !== undefined) {
    updatePayload.partner_name = body.partner_name ?? body.partner;
  }
  if (body.supplier_id !== undefined) updatePayload.supplier_id = toNullableUuid(body.supplier_id);
  if (body.seller_product_id !== undefined) updatePayload.seller_product_id = toNullableUuid(body.seller_product_id);
  if (body.status !== undefined && ['active', 'draft', 'archived'].includes(body.status)) {
    updatePayload.status = body.status;
  }
  if (body.base_price_inr !== undefined || body.mrp !== undefined || body.price !== undefined) {
    updatePayload.base_price_inr = Number(body.base_price_inr ?? body.mrp ?? body.price) || 0;
  }
  if (body.reseller_price_inr !== undefined || body.reseller_price !== undefined) {
    updatePayload.reseller_price_inr = Number(body.reseller_price_inr ?? body.reseller_price) || 0;
  }
  if (body.single_price_inr !== undefined) {
    updatePayload.single_price_inr = body.single_price_inr != null ? Number(body.single_price_inr) : null;
  }
  if (body.cod_price_inr !== undefined) {
    updatePayload.cod_price_inr = body.cod_price_inr != null ? Number(body.cod_price_inr) : null;
  }
  if (body.offer_price_inr !== undefined) {
    updatePayload.offer_price_inr = body.offer_price_inr != null ? Number(body.offer_price_inr) : null;
  }
  if (body.compare_at_price_inr !== undefined) {
    updatePayload.compare_at_price_inr = body.compare_at_price_inr != null ? Number(body.compare_at_price_inr) : null;
  }
  if (body.cost_price_inr !== undefined || body.cost !== undefined) {
    const cVal = body.cost_price_inr ?? body.cost;
    updatePayload.cost_price_inr = cVal != null ? Number(cVal) : null;
  }
  if (body.combo_discount !== undefined || body.combo_discount_inr !== undefined || body.comboDiscount !== undefined) {
    updatePayload.combo_discount = Number(body.combo_discount ?? body.combo_discount_inr ?? body.comboDiscount) || 0;
  }
  if (body.price_range !== undefined || body.priceRange !== undefined) {
    updatePayload.price_range = body.price_range ?? body.priceRange;
  }
  if (body.weight_grams !== undefined || body.weight !== undefined) {
    updatePayload.weight_grams = body.weight_grams != null
      ? Math.max(1, parseInt(body.weight_grams, 10) || 1200)
      : Math.max(1, Math.round(Number(body.weight) * 1000) || 1200);
  }
  if (body.images !== undefined) updatePayload.images = normalizeImagesInput(body.images);
  if (body.video_url !== undefined || body.video !== undefined) {
    updatePayload.video_url = body.video_url ?? body.video;
  }
  if (body.tags !== undefined && Array.isArray(body.tags)) updatePayload.tags = body.tags;
  if (body.seo_title !== undefined || body.metaTitle !== undefined) {
    updatePayload.seo_title = body.seo_title ?? body.metaTitle;
  }
  if (body.seo_description !== undefined || body.metaDescription !== undefined) {
    updatePayload.seo_description = body.seo_description ?? body.metaDescription;
  }
  if (body.specs !== undefined || body.fabric !== undefined || body.weave !== undefined || body.work !== undefined) {
    updatePayload.specs = { ...(existing.specs || {}), ...buildNormalizedSpecs(body) };
  }
  if (body.stock_status !== undefined && ['in_stock', 'low_stock', 'out_of_stock', 'made_to_order'].includes(body.stock_status)) {
    updatePayload.stock_status = body.stock_status;
  }
  if (body.stock_status_label !== undefined) updatePayload.stock_status_label = body.stock_status_label;
  if (body.stock_in_date !== undefined) updatePayload.stock_in_date = body.stock_in_date ? body.stock_in_date : null;
  if (slugChanged) updatePayload.slug = nextSlug;

  let updatedRow = existing;
  if (Object.keys(updatePayload).length > 0) {
    const { data, error: updErr } = await supabase
      .from('products')
      .update(updatePayload)
      .eq('id', existing.id)
      .select()
      .single();
    if (updErr) {
      return Response.json({ error: updErr.message }, { status: 500, headers: corsHeaders });
    }
    updatedRow = data;
  }

  // Record slug redirect if slug changed
  if (slugChanged && existing.slug) {
    await supabase.from('product_slug_redirects').upsert(
      {
        old_slug: existing.slug,
        product_id: existing.id,
        legacy_id: existing.legacy_id || existing.sku,
      },
      { onConflict: 'old_slug' }
    );
  }

  // Upsert/delete variants if provided
  let finalVariants = existingVariants || [];
  if (Array.isArray(body.variants)) {
    const incomingRows = buildVariantRows(existing.id, existing.sku, updatedRow, body.variants);
    const keepIds = new Set(incomingRows.map((v) => v.id).filter(Boolean));
    const toDeleteIds = (existingVariants || [])
      .map((v) => v.id)
      .filter((id) => !keepIds.has(id));

    if (toDeleteIds.length > 0) {
      const { error: delVarErr } = await supabase.from('product_variants').delete().in('id', toDeleteIds);
      if (delVarErr) {
        return Response.json({ error: `Variant delete failed: ${delVarErr.message}` }, { status: 500, headers: corsHeaders });
      }
    }

    const toUpdate = incomingRows.filter((v) => v.id);
    const toInsert = incomingRows.filter((v) => !v.id);

    for (const v of toUpdate) {
      const { id: vId, ...vFields } = v;
      const { error: updVarErr } = await supabase.from('product_variants').update(vFields).eq('id', vId);
      if (updVarErr) {
        return Response.json({ error: `Variant update failed: ${updVarErr.message}` }, { status: 500, headers: corsHeaders });
      }
    }
    if (toInsert.length > 0) {
      const { error: insVarErr } = await supabase.from('product_variants').insert(toInsert);
      if (insVarErr) {
        return Response.json({ error: `Variant insert failed: ${insVarErr.message}` }, { status: 500, headers: corsHeaders });
      }
    }

    const { data: refreshed } = await supabase
      .from('product_variants')
      .select('*')
      .eq('product_id', existing.id)
      .order('sort_order', { ascending: true });
    finalVariants = refreshed || [];
  } else if (body.stock_qty !== undefined && !isNaN(Number(body.stock_qty))) {
    const nextQty = Math.max(0, parseInt(body.stock_qty, 10));
    await supabase
      .from('product_variants')
      .update({ stock_qty: nextQty })
      .eq('product_id', existing.id);
    const { data: refreshed } = await supabase
      .from('product_variants')
      .select('*')
      .eq('product_id', existing.id)
      .order('sort_order', { ascending: true });
    finalVariants = refreshed || [];
  }

  // Detect removed R2 image URLs and delete safely if unreferenced elsewhere
  const newImageUrls = extractImageUrlSet(updatedRow.images, finalVariants);
  for (const oldUrl of oldImageUrls) {
    if (!newImageUrls.has(oldUrl) && oldUrl.includes('assets.weave365.com/')) {
      const referenced = await isR2ImageReferencedElsewhere(supabase, oldUrl, existing.id);
      if (!referenced) {
        await deleteFromR2ByUrl(oldUrl);
      }
    }
  }

  if (body.stock_status !== undefined || body.status !== undefined) {
  }

  await invalidateCatalogCaches(supabase);

  const product = await fetchFullAdminProduct(supabase, updatedRow);
  return Response.json({ product, slugChanged }, { status: 200, headers: corsHeaders });
}

/**
 * DELETE /api/admin/products/:id
 */
async function handleDeleteProduct(request, supabase, idOrKey, authUser, corsHeaders) {
  const existing = await resolveProductRow(supabase, idOrKey);
  if (!existing) {
    return Response.json({ error: 'Product not found.' }, { status: 404, headers: corsHeaders });
  }

  const { searchParams } = new URL(request.url);
  const hardDelete = searchParams.get('hard') === 'true' || existing.status === 'draft';

  if (hardDelete) {
    const { data: orderRefs } = await supabase
      .from('order_items')
      .select('id')
      .or(`product_id.eq.${existing.id},product_legacy_id.eq.${existing.legacy_id || existing.sku}`)
      .limit(1);

    if (!orderRefs || orderRefs.length === 0) {
      const { error: delErr } = await supabase.from('products').delete().eq('id', existing.id);
      if (delErr) {
        return Response.json({ error: delErr.message }, { status: 500, headers: corsHeaders });
      }
      await invalidateCatalogCaches(supabase);
      return Response.json({ deleted: true, id: existing.id }, { status: 200, headers: corsHeaders });
    }
  }

  const { data: archived, error: archErr } = await supabase
    .from('products')
    .update({ status: 'archived' })
    .eq('id', existing.id)
    .select()
    .single();

  if (archErr) {
    return Response.json({ error: archErr.message }, { status: 500, headers: corsHeaders });
  }

  await invalidateCatalogCaches(supabase);

  return Response.json({ archived: true, id: existing.id }, { status: 200, headers: corsHeaders });
}

/**
 * POST /api/admin/products/:id/duplicate
 */
async function handleDuplicateProduct(supabase, idOrKey, corsHeaders) {
  const existing = await resolveProductRow(supabase, idOrKey);
  if (!existing) {
    return Response.json({ error: 'Product not found.' }, { status: 404, headers: corsHeaders });
  }

  const suffix = `copy-${Date.now().toString(36).slice(-4)}`;
  const newSku = `${existing.sku}-${suffix}`;
  const newSlug = `${existing.slug}-${suffix}`;

  const { id: _id, created_at: _c, updated_at: _u, legacy_id: _l, ...cloneFields } = existing;
  const insertRow = {
    ...cloneFields,
    legacy_id: newSku,
    sku: newSku,
    slug: newSlug,
    title: `${existing.title} (Copy)`,
    status: 'draft',
  };

  const { data: created, error: insErr } = await supabase
    .from('products')
    .insert([insertRow])
    .select()
    .single();

  if (insErr) {
    return Response.json({ error: insErr.message }, { status: 500, headers: corsHeaders });
  }

  const { data: variants } = await supabase
    .from('product_variants')
    .select('*')
    .eq('product_id', existing.id);

  if (Array.isArray(variants) && variants.length > 0) {
    const clonedVariants = variants.map((v, idx) => {
      const { id: _vid, updated_at: _vu, product_id: _pid, ...vRest } = v;
      return {
        ...vRest,
        product_id: created.id,
        variant_sku: `${newSku}-${idx + 1}`,
      };
    });
    await supabase.from('product_variants').insert(clonedVariants);
  }

  const product = await fetchFullAdminProduct(supabase, created);
  return Response.json({ product }, { status: 201, headers: corsHeaders });
}

/**
 * POST /api/admin/products/bulk
 */
async function handleBulkAction(request, supabase, authUser, corsHeaders) {
  const body = await request.json();
  const { ids = [], action, payload = {} } = body || {};

  if (!Array.isArray(ids) || ids.length === 0 || !action) {
    return Response.json({ error: 'ids array and action are required.' }, { status: 400, headers: corsHeaders });
  }

  const uuidIds = ids.filter(isUuid);
  const legacyIds = ids.filter((id) => !isUuid(id)).map(String);

  let query = supabase.from('products').select('*');
  if (uuidIds.length > 0 && legacyIds.length > 0) {
    query = query.or(`id.in.(${uuidIds.join(',')}),legacy_id.in.(${legacyIds.join(',')})`);
  } else if (uuidIds.length > 0) {
    query = query.in('id', uuidIds);
  } else {
    query = query.in('legacy_id', legacyIds);
  }

  const { data: targets, error: fetchErr } = await query;
  if (fetchErr) {
    return Response.json({ error: fetchErr.message }, { status: 500, headers: corsHeaders });
  }
  if (!targets || targets.length === 0) {
    return Response.json({ updated: 0 }, { status: 200, headers: corsHeaders });
  }

  const targetIds = targets.map((t) => t.id);

  if (action === 'set_status') {
    const nextStatus = payload.status;
    if (!['active', 'draft', 'archived'].includes(nextStatus)) {
      return Response.json({ error: 'Invalid status.' }, { status: 400, headers: corsHeaders });
    }
    await supabase.from('products').update({ status: nextStatus }).in('id', targetIds);
    for (const t of targets) {
    }
  } else if (action === 'set_category') {
    const cat = normalizeSpecValue(payload.category || '');
    if (!cat) {
      return Response.json({ error: 'Category is required.' }, { status: 400, headers: corsHeaders });
    }
    await supabase.from('products').update({ category: cat }).in('id', targetIds);
  } else if (action === 'update_tags') {
    const mode = payload.mode || 'replace'; // 'add' | 'remove' | 'replace'
    const tags = Array.isArray(payload.tags) ? payload.tags : [];
    for (const t of targets) {
      const current = new Set(Array.isArray(t.tags) ? t.tags : []);
      if (mode === 'add') {
        tags.forEach((tag) => current.add(tag));
      } else if (mode === 'remove') {
        tags.forEach((tag) => current.delete(tag));
      } else {
        current.clear();
        tags.forEach((tag) => current.add(tag));
      }
      await supabase.from('products').update({ tags: Array.from(current) }).eq('id', t.id);
    }
  } else if (action === 'adjust_price') {
    const mode = payload.mode || 'percent'; // 'percent' | 'fixed'
    const value = Number(payload.value) || 0;
    for (const t of targets) {
      const curBase = Number(t.base_price_inr) || 0;
      const curReseller = Number(t.reseller_price_inr) || curBase;
      const calc = (n) => Math.max(0, Math.round(mode === 'percent' ? n * (1 + value / 100) : n + value));
      await supabase
        .from('products')
        .update({
          base_price_inr: calc(curBase),
          reseller_price_inr: calc(curReseller),
        })
        .eq('id', t.id);
    }
  } else if (action === 'update_stock') {
    const stockStatus = payload.stock_status;
    if (stockStatus && ['in_stock', 'low_stock', 'out_of_stock', 'made_to_order'].includes(stockStatus)) {
      await supabase
        .from('products')
        .update({
          stock_status: stockStatus,
          ...(payload.stock_status_label ? { stock_status_label: payload.stock_status_label } : {}),
        })
        .in('id', targetIds);
      for (const t of targets) {
      }
    }
    if (payload.stock_qty !== undefined && !isNaN(Number(payload.stock_qty))) {
      await supabase
        .from('product_variants')
        .update({ stock_qty: Math.max(0, parseInt(payload.stock_qty, 10)) })
        .in('product_id', targetIds);
    }
  } else {
    return Response.json({ error: `Unsupported bulk action: ${action}` }, { status: 400, headers: corsHeaders });
  }

  await invalidateCatalogCaches(supabase);
  return Response.json({ updated: targetIds.length, action }, { status: 200, headers: corsHeaders });
}

/**
 * GET /api/admin/products/export-csv
 */
async function handleExportCsv(supabase, corsHeaders) {
  const { data: rows, error } = await supabase
    .from('products')
    .select('*, product_variants(*)')
    .order('updated_at', { ascending: false });

  if (error) {
    return Response.json({ error: error.message }, { status: 500, headers: corsHeaders });
  }

  const headers = [
    'SKU', 'Legacy ID', 'Slug', 'Title', 'Category', 'Status', 'Stock Status',
    'Base Price INR', 'Reseller Price INR', 'Single Price INR', 'Cost Price INR',
    'Weight Grams', 'Vendor Code', 'Partner Name', 'Fabric', 'Weave', 'Work',
    'Tags', 'Cover Image',
  ];

  const escapeCsv = (val) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const lines = [headers.join(',')];
  for (const r of rows || []) {
    const specs = r.specs || {};
    const firstImg = Array.isArray(r.images) && r.images[0]
      ? (typeof r.images[0] === 'string' ? r.images[0] : r.images[0].url || '')
      : '';
    lines.push([
      r.sku,
      r.legacy_id || '',
      r.slug,
      r.title,
      r.category,
      r.status,
      r.stock_status,
      r.base_price_inr,
      r.reseller_price_inr,
      r.single_price_inr ?? '',
      r.cost_price_inr ?? '',
      r.weight_grams,
      r.vendor_code || '',
      r.partner_name || '',
      specs.fabric || '',
      specs.weave || '',
      specs.work || '',
      Array.isArray(r.tags) ? r.tags.join('|') : '',
      firstImg,
    ].map(escapeCsv).join(','));
  }

  const csvBody = '\uFEFF' + lines.join('\n');
  return new Response(csvBody, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="weave365-products-export.csv"',
      'Cache-Control': 'private, no-store, max-age=0',
      ...corsHeaders,
    },
  });
}

/**
 * POST /api/admin/products/import-csv
 */
async function handleImportCsv(request, supabase, corsHeaders) {
  const body = await request.json();
  const csvText = String(body?.csv || '').trim();
  if (!csvText) {
    return Response.json({ error: 'CSV content is required.' }, { status: 400, headers: corsHeaders });
  }

  const Papa = (await import('papaparse')).default;
  const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
  const rows = Array.isArray(parsed.data) ? parsed.data : [];

  let imported = 0;
  const errors = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const sku = String(row.SKU || row.sku || row.Code || '').trim();
    const title = String(row.Title || row.title || row.Name || '').trim();
    if (!sku || !title) {
      errors.push({ row: i + 1, error: 'Missing SKU or Title' });
      continue;
    }

    const category = normalizeSpecValue(row.Category || row.category || 'Saree') || 'Saree';
    const slug = slugifyText(row.Slug || row.slug || `${title}-${sku}`);
    const basePrice = Number(row['Base Price INR'] || row.base_price_inr || row.B2B || 0) || 0;
    const resellerPrice = Number(row['Reseller Price INR'] || row.reseller_price_inr || row.B2C || basePrice) || 0;
    const coverImg = String(row['Cover Image'] || row.cover_image || '').trim();

    const upsertRow = {
      legacy_id: String(row['Legacy ID'] || row.legacy_id || sku).trim(),
      sku,
      slug,
      category_slug: getProductCategorySlug(sku, category),
      title,
      category,
      status: ['active', 'draft', 'archived'].includes(String(row.Status || row.status || '').toLowerCase())
        ? String(row.Status || row.status).toLowerCase()
        : 'active',
      stock_status: ['in_stock', 'low_stock', 'out_of_stock', 'made_to_order'].includes(row['Stock Status'] || row.stock_status)
        ? (row['Stock Status'] || row.stock_status)
        : 'in_stock',
      base_price_inr: basePrice,
      reseller_price_inr: resellerPrice,
      weight_grams: Math.max(1, parseInt(row['Weight Grams'] || row.weight_grams || '1200', 10) || 1200),
      vendor_code: String(row['Vendor Code'] || row.vendor_code || '').trim() || null,
      partner_name: String(row['Partner Name'] || row.partner_name || '').trim() || null,
      specs: buildNormalizedSpecs({
        fabric: row.Fabric || row.fabric,
        weave: row.Weave || row.weave,
        work: row.Work || row.work,
      }),
      tags: row.Tags || row.tags ? String(row.Tags || row.tags).split('|').map((t) => t.trim()).filter(Boolean) : [],
      ...(coverImg ? { images: [{ url: coverImg, alt: title, is_cover: true, sort_order: 0 }] } : {}),
    };

    const { error: upErr } = await supabase
      .from('products')
      .upsert(upsertRow, { onConflict: 'sku' });

    if (upErr) {
      errors.push({ row: i + 1, sku, error: upErr.message });
    } else {
      imported++;
    }
  }

  await invalidateCatalogCaches(supabase);
  return Response.json({ imported, errors }, { status: 200, headers: corsHeaders });
}

/**
 * POST /api/admin/products/from-seller-upload/:uploadId
 */
async function handleApproveSellerUpload(supabase, uploadId, authUser, corsHeaders) {
  const { data: sp, error: spErr } = await supabase
    .from('seller_products')
    .select('*')
    .eq('id', uploadId)
    .maybeSingle();

  if (spErr || !sp) {
    return Response.json({ error: 'Seller submission not found.' }, { status: 404, headers: corsHeaders });
  }

  // Mark seller submission approved
  await supabase
    .from('seller_products')
    .update({ status: 'approved', updated_at: new Date().toISOString() })
    .eq('id', uploadId);

  // Check if already linked in products
  const { data: existingProd } = await supabase
    .from('products')
    .select('*')
    .or(`seller_product_id.eq.${uploadId},sku.eq.${sp.sku}`)
    .maybeSingle();

  if (existingProd) {
    await invalidateCatalogCaches(supabase);
    const product = await fetchFullAdminProduct(supabase, existingProd);
    return Response.json({ product, alreadyExists: true }, { status: 200, headers: corsHeaders });
  }

  const category = normalizeSpecValue(sp.category || 'Saree') || 'Saree';
  const title = sp.title || `${sp.fabric || ''} ${sp.work || ''} ${category}`.trim();
  const slug = slugifyText(`${title}-${sp.sku}`);
  const images = normalizeImagesInput(
    Array.isArray(sp.images) && sp.images.length ? sp.images : (sp.cover_image ? [sp.cover_image] : [])
  );
  const wholesalePrice = Number(sp.wholesale_price) || 0;

  const insertRow = {
    legacy_id: sp.sku,
    sku: sp.sku,
    slug,
    category_slug: getProductCategorySlug(sp.sku, category),
    title,
    category,
    category_code: sp.category_code || sp.sku[0] || '1',
    vendor_code: sp.seller_code || '',
    design_code: sp.design_code || '',
    partner_name: sp.seller_name || `Vendor ${sp.seller_code || ''}`.trim(),
    seller_product_id: sp.id,
    status: 'active',
    base_price_inr: wholesalePrice,
    reseller_price_inr: wholesalePrice,
    weight_grams: sp.weight ? Math.max(1, Math.round(Number(sp.weight) * 1000)) : 1200,
    images,
    specs: buildNormalizedSpecs({
      fabric: sp.fabric,
      fabricTop: sp.fabric_top,
      fabricBottom: sp.fabric_bottom,
      fabricDupatta: sp.fabric_dupatta,
      work: sp.work,
      pattern: sp.pattern,
      weave: sp.weave,
      purity: sp.purity,
      type: sp.type,
      dispatchTime: sp.dispatch_time,
    }),
    stock_status: 'in_stock',
    stock_status_label: 'Ready Stock',
    stock_in_date: new Date().toISOString(),
  };

  const { data: created, error: createErr } = await supabase
    .from('products')
    .insert([insertRow])
    .select()
    .single();

  if (createErr) {
    return Response.json({ error: createErr.message }, { status: 500, headers: corsHeaders });
  }

  const colors = Array.isArray(sp.colors) ? sp.colors : [];
  const variantRows = buildVariantRows(
    created.id,
    sp.sku,
    insertRow,
    colors.map((c, idx) => ({
      variant_sku: c.sku || `${sp.sku}-${idx + 1}`,
      color: c.color || 'Standard',
      image_url: c.image_url || sp.cover_image || null,
      stock_qty: 10,
    }))
  );
  await supabase.from('product_variants').insert(variantRows);

  await invalidateCatalogCaches(supabase);

  const product = await fetchFullAdminProduct(supabase, created);
  return Response.json({ product }, { status: 201, headers: corsHeaders });
}

/**
 * Main router for `/api/admin/products/*`
 */
export async function handleAdminProductsRequest(request, routeArray) {
  const corsHeaders = getCorsHeaders(request);
  const method = request.method.toUpperCase();

  try {
    const supabase = await getSupabaseAdmin();
    if (!supabase) {
      return Response.json({ error: 'Database unconfigured.' }, { status: 503, headers: corsHeaders });
    }

    const auth = await verifyAdminAuth(request, supabase);
    if (!auth.authorized) {
      return Response.json({ error: auth.error }, { status: auth.status || 403, headers: corsHeaders });
    }

    // routeArray starts with ['admin', 'products', ...]
    const sub = routeArray.slice(2);

    if (method === 'GET') {
      if (sub.length === 0) {
        return handleListProducts(request, supabase, corsHeaders);
      }
      if (sub[0] === 'seller-submissions') {
        return handleSellerSubmissions(request, supabase, corsHeaders);
      }
      if (sub[0] === 'export-csv') {
        return handleExportCsv(supabase, corsHeaders);
      }
      const existing = await resolveProductRow(supabase, sub[0]);
      if (!existing) {
        return Response.json({ error: 'Product not found.' }, { status: 404, headers: corsHeaders });
      }
      const product = await fetchFullAdminProduct(supabase, existing);
      return Response.json(
        { product },
        {
          status: 200,
          headers: {
            ...corsHeaders,
            'Cache-Control': 'private, no-store, max-age=0',
          },
        }
      );
    }

    if (method === 'POST') {
      if (sub.length === 0) {
        return handleCreateProduct(request, supabase, auth.user, corsHeaders);
      }
      if (sub[0] === 'bulk') {
        return handleBulkAction(request, supabase, auth.user, corsHeaders);
      }
      if (sub[0] === 'import-csv') {
        return handleImportCsv(request, supabase, corsHeaders);
      }
      if (sub[0] === 'from-seller-upload' && sub[1]) {
        return handleApproveSellerUpload(supabase, sub[1], auth.user, corsHeaders);
      }
      if (sub[1] === 'duplicate') {
        return handleDuplicateProduct(supabase, sub[0], corsHeaders);
      }
    }

    if (method === 'PATCH' || method === 'PUT') {
      if (sub.length === 1) {
        return handleUpdateProduct(request, supabase, sub[0], auth.user, corsHeaders);
      }
    }

    if (method === 'DELETE') {
      if (sub.length === 1) {
        return handleDeleteProduct(request, supabase, sub[0], auth.user, corsHeaders);
      }
    }

    return Response.json({ error: `${method} /api/${routeArray.join('/')} Not Found` }, { status: 404, headers: corsHeaders });
  } catch (err) {
    console.error('[adminProductsHandler] Exception:', err);
    return Response.json({ error: err?.message || 'Internal server error.' }, { status: 500, headers: corsHeaders });
  }
}
