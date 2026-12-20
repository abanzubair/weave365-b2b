/**
 * @file sellerProductCatalogSync.js
 * @description Shared helpers and catalog synchronization for seller product uploads.
 * Ensures that seller submissions stay strictly invisible on the live storefront until
 * explicitly approved by an admin, and keeps both admin approval entrypoints
 * (`/api/admin/seller-products` and `/api/admin/products/from-seller-upload/:id`)
 * completely synchronized with `public.products` and `public.product_variants`.
 */

import { getProductCategorySlug } from '../config.js';
import { getVendorDigits } from '../constants/sellerProductOptions.js';
import { normalizeSpecValue } from '../utils/catalogSanitizer.js';
import { invalidateCatalogCaches, invalidateEdgeDataCache } from '../utils/edgeDataCache.js';
import { extractR2KeyFromUrl, moveR2ObjectByUrl } from '../../app/api/[[...route]]/uploadHandler.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(val) {
  return UUID_RE.test(String(val || '').trim());
}

export function toNullableUuid(val) {
  const s = String(val ?? '').trim();
  return isUuid(s) ? s : null;
}

export function slugifyText(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildNormalizedSpecs(input = {}) {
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

  // Wholesale-only optional specs (canonical snake_case keys).
  // Preserve non-empty values, and pass explicit null when cleared so PATCH
  // `{ ...(existing.specs || {}), ...buildNormalizedSpecs(body) }` clears DB values.
  const wholesaleTextFields = [
    ['moq', ['moq']],
    ['wholesale_unit', ['wholesale_unit', 'wholesaleUnit']],
    ['wholesale_note', ['wholesale_note', 'wholesaleNote']],
  ];
  for (const [outKey, aliases] of wholesaleTextFields) {
    let found = false;
    let rawVal;
    for (const key of aliases) {
      if (src[key] !== undefined) {
        found = true;
        rawVal = src[key];
        break;
      }
      if (input[key] !== undefined) {
        found = true;
        rawVal = input[key];
        break;
      }
    }
    if (!found) continue;
    if (rawVal === null || String(rawVal).trim() === '') {
      specs[outKey] = null;
    } else {
      specs[outKey] = String(rawVal).trim();
    }
  }

  const rawSetSize =
    src.set_size !== undefined
      ? src.set_size
      : src.setSize !== undefined
        ? src.setSize
        : input.set_size !== undefined
          ? input.set_size
          : input.setSize;
  if (rawSetSize !== undefined) {
    if (rawSetSize === null || String(rawSetSize).trim() === '') {
      specs.set_size = null;
    } else {
      const num = Number(rawSetSize);
      specs.set_size = Number.isFinite(num) && num > 0 ? num : null;
    }
  }

  return specs;
}

export function normalizeImagesInput(rawImages) {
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

export function buildVariantRows(productId, baseSku, basePrices, variantsInput = []) {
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

function buildOrderedSellerImages(sp, title) {
  const seen = new Set();
  const orderedUrls = [];

  const pushUrl = (raw) => {
    const url = String(raw || '').trim();
    if (!url || seen.has(url)) return;
    seen.add(url);
    orderedUrls.push(url);
  };

  if (sp.cover_image) pushUrl(sp.cover_image);
  if (Array.isArray(sp.images)) {
    for (const img of sp.images) {
      pushUrl(typeof img === 'string' ? img : img?.url || img?.src);
    }
  }
  if (Array.isArray(sp.colors)) {
    for (const c of sp.colors) {
      pushUrl(c?.image_url);
    }
  }

  return orderedUrls.map((url, idx) => ({
    url,
    alt: title,
    is_cover: idx === 0,
    sort_order: idx,
  }));
}

async function resolveVendorProfileId(supabase, sellerUserId) {
  const cleanUserId = toNullableUuid(sellerUserId);
  if (!cleanUserId) return null;
  try {
    const { data } = await supabase
      .from('vendor_profiles')
      .select('id')
      .eq('user_id', cleanUserId)
      .maybeSingle();
    return data?.id || null;
  } catch {
    return null;
  }
}

function resolveVendorCodeFolder(vendorCode, sku) {
  const raw = String(vendorCode || '').trim();
  if (raw) {
    const hasDigits = /\d/.test(raw);
    if (hasDigits) {
      return getVendorDigits(raw);
    }
    const slug = slugifyText(raw);
    if (slug) return slug;
  }
  const cleanSku = String(sku || '').trim();
  if (/^[1-6]\d{5}$/.test(cleanSku)) {
    return cleanSku.slice(1, 3);
  }
  return '00';
}

/**
 * Transfers any product / variant images stored under `vendor_uploads/...` into
 * `{vendor_code_digits}/{design_sku}/...` (matching the existing R2 bucket layout,
 * e.g. `02/102046/red-dupion-silk-saree-102046-0.webp`) and updates `products`,
 * `product_variants`, and `seller_products` with the new URLs.
 *
 * @param {any} supabase
 * @param {Object} productRow
 * @param {Array<Object>} [variants=[]]
 * @param {Object|null} [sellerProduct=null]
 * @returns {Promise<{ productRow: Object, variants: Array<Object>, transferredCount: number }>}
 */
export async function transferVendorImagesToCatalogFolder(
  supabase,
  productRow,
  variants = [],
  sellerProduct = null
) {
  if (!productRow) {
    return { productRow, variants, transferredCount: 0 };
  }

  const cleanSku = String(productRow.sku || productRow.legacy_id || sellerProduct?.sku || '').trim();
  const skuFolder = slugifyText(cleanSku) || String(productRow.id || 'design').slice(0, 8);
  const vendorFolder = resolveVendorCodeFolder(
    productRow.vendor_code || sellerProduct?.seller_code,
    cleanSku
  );
  const titleSlug = slugifyText(productRow.title || '');

  // Build color lookup for descriptive filenames
  const colorByUrl = new Map();
  if (Array.isArray(productRow.images)) {
    for (const img of productRow.images) {
      if (img && typeof img === 'object' && img.url && img.color) {
        colorByUrl.set(String(img.url).trim(), String(img.color).trim());
      }
    }
  }
  for (const v of Array.isArray(variants) ? variants : []) {
    const vUrl = String(v?.image_url || v?.image || '').trim();
    if (vUrl && v?.color && !colorByUrl.has(vUrl)) {
      colorByUrl.set(vUrl, String(v.color).trim());
    }
  }
  if (Array.isArray(sellerProduct?.colors)) {
    for (const c of sellerProduct.colors) {
      const cUrl = String(c?.image_url || '').trim();
      if (cUrl && c?.color && !colorByUrl.has(cUrl)) {
        colorByUrl.set(cUrl, String(c.color).trim());
      }
    }
  }

  // Collect all unique URLs currently residing in vendor_uploads/
  const candidateUrls = [];
  const seenUrls = new Set();
  const pushIfVendorUpload = (rawUrl) => {
    const u = String(rawUrl || '').trim();
    if (!u || seenUrls.has(u)) return;
    const key = extractR2KeyFromUrl(u);
    if (!key || !key.startsWith('vendor_uploads/')) return;
    seenUrls.add(u);
    candidateUrls.push(u);
  };

  if (Array.isArray(productRow.images)) {
    for (const img of productRow.images) {
      pushIfVendorUpload(typeof img === 'string' ? img : img?.url || img?.src);
    }
  }
  for (const v of Array.isArray(variants) ? variants : []) {
    pushIfVendorUpload(v?.image_url || v?.image);
  }
  if (sellerProduct) {
    if (sellerProduct.cover_image) pushIfVendorUpload(sellerProduct.cover_image);
    if (Array.isArray(sellerProduct.images)) {
      for (const img of sellerProduct.images) {
        pushIfVendorUpload(typeof img === 'string' ? img : img?.url);
      }
    }
    if (Array.isArray(sellerProduct.colors)) {
      for (const c of sellerProduct.colors) {
        pushIfVendorUpload(c?.image_url);
      }
    }
  }

  if (candidateUrls.length === 0) {
    return { productRow, variants, transferredCount: 0 };
  }

  const urlMap = new Map();
  let fileIndex = 0;

  for (const oldUrl of candidateUrls) {
    const sourceKey = extractR2KeyFromUrl(oldUrl);
    const rawExt = sourceKey.split('?')[0].split('.').pop()?.toLowerCase() || 'webp';
    const ext = ['jpg', 'jpeg', 'png', 'webp', 'avif'].includes(rawExt) ? rawExt : 'webp';
    const colorSlug = colorByUrl.has(oldUrl) ? slugifyText(colorByUrl.get(oldUrl)) : '';
    const baseParts = [colorSlug, titleSlug, skuFolder, String(fileIndex)].filter(Boolean);
    const destKey = `${vendorFolder}/${skuFolder}/${baseParts.join('-')}.${ext}`;
    fileIndex += 1;

    const res = await moveR2ObjectByUrl(oldUrl, destKey);
    if (res.moved && res.url) {
      urlMap.set(oldUrl, res.url);
    }
  }

  if (urlMap.size === 0) {
    return { productRow, variants, transferredCount: 0 };
  }

  const mapUrl = (u) => {
    const trimmed = String(u || '').trim();
    return urlMap.get(trimmed) || trimmed;
  };

  let nextProductRow = productRow;
  if (Array.isArray(productRow.images)) {
    const nextImages = productRow.images.map((img) => {
      if (typeof img === 'string') return mapUrl(img);
      if (img && typeof img === 'object') {
        return { ...img, url: mapUrl(img.url || img.src) };
      }
      return img;
    });
    const { data: updatedProd } = await supabase
      .from('products')
      .update({ images: nextImages })
      .eq('id', productRow.id)
      .select()
      .single();
    if (updatedProd) nextProductRow = updatedProd;
  }

  const nextVariants = [];
  for (const v of Array.isArray(variants) ? variants : []) {
    const oldVUrl = String(v?.image_url || '').trim();
    const mappedVUrl = oldVUrl ? mapUrl(oldVUrl) : v?.image_url;
    if (v?.id && mappedVUrl && mappedVUrl !== oldVUrl) {
      const { data: updatedVar } = await supabase
        .from('product_variants')
        .update({ image_url: mappedVUrl })
        .eq('id', v.id)
        .select()
        .single();
      nextVariants.push(updatedVar || { ...v, image_url: mappedVUrl });
    } else {
      nextVariants.push(v);
    }
  }

  const sellerProdId = productRow.seller_product_id || sellerProduct?.id;
  if (sellerProdId) {
    let spRow = sellerProduct;
    if (!spRow) {
      const { data: fetchedSp } = await supabase
        .from('seller_products')
        .select('*')
        .eq('id', sellerProdId)
        .maybeSingle();
      spRow = fetchedSp || null;
    }
    if (spRow) {
      const nextSpImages = Array.isArray(spRow.images)
        ? spRow.images.map((img) => (typeof img === 'string' ? mapUrl(img) : img))
        : spRow.images;
      const nextSpCover = spRow.cover_image ? mapUrl(spRow.cover_image) : spRow.cover_image;
      const nextSpColors = Array.isArray(spRow.colors)
        ? spRow.colors.map((c) => (c && typeof c === 'object' ? { ...c, image_url: mapUrl(c.image_url) } : c))
        : spRow.colors;

      await supabase
        .from('seller_products')
        .update({
          images: nextSpImages,
          cover_image: nextSpCover,
          colors: nextSpColors,
          updated_at: new Date().toISOString(),
        })
        .eq('id', sellerProdId);
    }
  }

  return {
    productRow: nextProductRow,
    variants: nextVariants,
    transferredCount: urlMap.size,
  };
}

/**
 * Approves a `seller_products` row and publishes (or re-activates) it in `public.products`
 * and `public.product_variants`, then invalidates catalog caches.
 *
 * @param {any} supabase
 * @param {string} uploadId
 * @param {{ adminNotes?: string }} [options]
 * @returns {Promise<{ ok: boolean, status?: number, error?: string, sp?: Object, productRow?: Object, alreadyExists?: boolean }>}
 */
export async function publishSellerProductToCatalog(supabase, uploadId, options = {}) {
  const { publishImmediately = true, adminNotes } = options;

  const { data: sp, error: spErr } = await supabase
    .from('seller_products')
    .select('*')
    .eq('id', uploadId)
    .maybeSingle();

  if (spErr || !sp) {
    return { ok: false, status: 404, error: 'Seller submission not found.' };
  }

  const prevStatus = sp.status || 'submitted';
  let updatedSp = sp;

  if (publishImmediately) {
    const spUpdatePayload = {
      status: 'approved',
      updated_at: new Date().toISOString(),
    };
    if (adminNotes !== undefined) {
      spUpdatePayload.admin_notes = adminNotes;
    }

    const { data: spUpdatedRow, error: spUpdateErr } = await supabase
      .from('seller_products')
      .update(spUpdatePayload)
      .eq('id', uploadId)
      .select()
      .single();

    if (spUpdateErr) {
      return { ok: false, status: 500, error: spUpdateErr.message || 'Failed to update seller submission status.' };
    }
    updatedSp = spUpdatedRow || sp;
  }

  // Check if already linked in public.products
  const { data: existingProd } = await supabase
    .from('products')
    .select('*')
    .or(`seller_product_id.eq.${uploadId},sku.eq.${sp.sku}`)
    .maybeSingle();

  if (existingProd) {
    let finalProd = existingProd;
    const targetProdStatus = publishImmediately ? 'active' : existingProd.status;
    if (existingProd.status !== targetProdStatus || existingProd.seller_product_id !== sp.id) {
      const { data: reactivated, error: reactErr } = await supabase
        .from('products')
        .update({
          status: targetProdStatus,
          seller_product_id: sp.id,
        })
        .eq('id', existingProd.id)
        .select()
        .single();
      if (reactErr) {
        return { ok: false, status: 500, error: reactErr.message };
      }
      finalProd = reactivated || existingProd;
    }

    if (publishImmediately) {
      const { data: existingVars } = await supabase
        .from('product_variants')
        .select('*')
        .eq('product_id', finalProd.id)
        .order('sort_order', { ascending: true });
      const transferred = await transferVendorImagesToCatalogFolder(
        supabase,
        finalProd,
        existingVars || [],
        updatedSp
      );
      finalProd = transferred.productRow;

      await invalidateEdgeDataCache('table:seller_products_approved');
      await invalidateCatalogCaches(supabase);
    }
    return { ok: true, sp: updatedSp, productRow: finalProd, alreadyExists: true };
  }

  const category = normalizeSpecValue(sp.category || 'Saree') || 'Saree';
  const title = sp.title || `${sp.fabric || ''} ${sp.work || ''} ${category}`.trim();
  const baseSlug = slugifyText(`${title}-${sp.sku}`) || `product-${slugifyText(sp.sku) || String(sp.id).slice(0, 8)}`;

  // Ensure slug uniqueness in case a product with identical title+sku slug exists
  let slug = baseSlug;
  const { data: slugConflict } = await supabase
    .from('products')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();
  if (slugConflict) {
    slug = `${baseSlug}-${String(sp.id).slice(0, 6)}`;
  }

  const images = buildOrderedSellerImages(sp, title);
  const wholesalePrice = Number(sp.wholesale_price) || 0;
  const supplierId = await resolveVendorProfileId(supabase, sp.seller_id);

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
    supplier_id: supplierId,
    seller_product_id: sp.id,
    status: publishImmediately ? 'active' : 'draft',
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
    if (publishImmediately) {
      await supabase
        .from('seller_products')
        .update({ status: prevStatus, updated_at: new Date().toISOString() })
        .eq('id', uploadId);
    }
    return { ok: false, status: 500, error: createErr.message };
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
      sort_order: idx,
    }))
  );

  const { data: insertedVars, error: varErr } = await supabase
    .from('product_variants')
    .insert(variantRows)
    .select();
  if (varErr) {
    await supabase.from('products').delete().eq('id', created.id);
    if (publishImmediately) {
      await supabase
        .from('seller_products')
        .update({ status: prevStatus, updated_at: new Date().toISOString() })
        .eq('id', uploadId);
    }
    return { ok: false, status: 500, error: `Variant creation failed: ${varErr.message}` };
  }

  let finalCreated = created;
  if (publishImmediately) {
    const transferred = await transferVendorImagesToCatalogFolder(
      supabase,
      created,
      insertedVars || variantRows,
      updatedSp
    );
    finalCreated = transferred.productRow;
    await invalidateEdgeDataCache('table:seller_products_approved');
    await invalidateCatalogCaches(supabase);
  }

  return { ok: true, sp: updatedSp, productRow: finalCreated, alreadyExists: false };
}

/**
 * Hides any catalog product linked to a rejected/unapproved `seller_products` submission
 * by archiving it in `public.products` and invalidating catalog caches.
 *
 * @param {any} supabase
 * @param {string} uploadId
 * @param {string} [sku]
 */
export async function unpublishSellerProductFromCatalog(supabase, uploadId, sku = '') {
  const cleanSku = String(sku || '').trim();
  const filter = cleanSku
    ? `seller_product_id.eq.${uploadId},sku.eq.${cleanSku}`
    : `seller_product_id.eq.${uploadId}`;

  const { data: linked } = await supabase
    .from('products')
    .select('id, status')
    .or(filter)
    .maybeSingle();

  if (linked && linked.status !== 'archived') {
    await supabase
      .from('products')
      .update({ status: 'archived' })
      .eq('id', linked.id);
  }

  await invalidateEdgeDataCache('table:seller_products_approved');
  await invalidateCatalogCaches(supabase);
}
