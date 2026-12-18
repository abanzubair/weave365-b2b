/**
 * @file Edge API handler for Seller Product Uploads and Admin Moderation.
 * Handles:
 * - POST /api/seller/products : Upload a new single-design product with multi-color Cloudflare images
 * - GET  /api/seller/products : Retrieve products by seller_code or status
 * - PATCH /api/admin/seller-products : Admin approval/rejection of uploaded products
 */

export const runtime = 'edge';

import { getVendorDigits } from '../../../src/constants/sellerProductOptions.js';
import {
  publishSellerProductToCatalog,
  unpublishSellerProductFromCatalog,
} from '../../../src/services/sellerProductCatalogSync.js';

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
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

/**
 * Validates predefined SKU format: [Category 1][Vendor 2][Design 3]
 * Must be exactly 6 digits starting with 1-6 (1: Saree, 2: Suit, 3: Dupatta, 4: Lehenga, 5: Gharara, 6: Under 999).
 */
function isValidSku(sku) {
  if (!sku || typeof sku !== 'string') return false;
  return /^[1-6][0-9]{2}[0-9]{3}$/.test(sku.trim());
}

/**
 * POST /api/seller/products
 */
export async function handleSellerProductPost(request) {
  try {
    const body = await request.json();
    const {
      seller_id,
      seller_code,
      seller_name,
      sku,
      category,
      category_code,
      design_code,
      title,
      fabric,
      fabric_top,
      fabric_bottom,
      fabric_dupatta,
      work,
      pattern,
      weave,
      purity,
      type,
      colors,
      images,
      cover_image,
      wholesale_price,
    } = body || {};

    // 1. Validate seller code is present
    const cleanSellerCode = String(seller_code || '').trim().toUpperCase();
    if (!cleanSellerCode) {
      return Response.json(
        { error: 'Seller Code is required. Please wait until admin assigns your Seller Code.' },
        { status: 403, headers: corsHeaders }
      );
    }

    // 2. Validate SKU format
    const cleanSku = String(sku || '').trim();
    if (!isValidSku(cleanSku)) {
      return Response.json(
        { error: `Invalid SKU '${cleanSku}'. SKU must strictly follow the predefined 6-digit format: [Category][Vendor][Design]` },
        { status: 400, headers: corsHeaders }
      );
    }

    // 3. Validate mandatory attributes
    if (!category || !fabric || !work || !pattern || !weave || !purity || !type) {
      return Response.json(
        { error: 'Missing required product attributes (Category, Fabric, Work, Pattern, Weave, Purity, Type).' },
        { status: 400, headers: corsHeaders }
      );
    }

    // 4. Validate Suit-specific fields if category is Suit
    const isSuit = String(category).toLowerCase() === 'suit';
    if (isSuit && (!fabric_top || !fabric_bottom || !fabric_dupatta)) {
      return Response.json(
        { error: 'Suit products require Top Fabric, Bottom Fabric, and Dupatta Fabric to be specified.' },
        { status: 400, headers: corsHeaders }
      );
    }

    // 5. Validate at least one color/image
    const colorsList = Array.isArray(colors) ? colors : [];
    const imagesList = Array.isArray(images) ? images : [];
    if (colorsList.length === 0 || imagesList.length === 0) {
      return Response.json(
        { error: 'At least one color variation with an image uploaded to Cloudflare is required.' },
        { status: 400, headers: corsHeaders }
      );
    }

    // 5a. Validate mandatory price
    const numericPrice = Number(wholesale_price);
    if (
      wholesale_price === undefined ||
      wholesale_price === null ||
      wholesale_price === '' ||
      !Number.isFinite(numericPrice) ||
      numericPrice <= 0
    ) {
      return Response.json(
        { error: 'A valid Price (₹ / pc) greater than 0 is required.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const supabase = await getSupabase();
    if (!supabase) {
      return Response.json(
        { error: 'Database service is currently unconfigured.' },
        { status: 503, headers: corsHeaders }
      );
    }

    // 5b. Prevent duplicate active/pending SKU collisions
    const [{ data: existingSellerSku }, { data: existingCatalogSku }] = await Promise.all([
      supabase
        .from('seller_products')
        .select('id, sku, status')
        .eq('sku', cleanSku)
        .in('status', ['submitted', 'approved'])
        .limit(1)
        .maybeSingle(),
      supabase
        .from('products')
        .select('id, sku')
        .eq('sku', cleanSku)
        .limit(1)
        .maybeSingle(),
    ]);

    if (existingSellerSku || existingCatalogSku) {
      return Response.json(
        { error: `SKU ${cleanSku} is already registered. Please refresh and try again for the next design number.` },
        { status: 409, headers: corsHeaders }
      );
    }

    // 6. Insert new product record into seller_products (status: 'submitted' by default)
    const newProduct = {
      seller_id: seller_id || null,
      seller_code: cleanSellerCode,
      seller_name: seller_name || '',
      sku: cleanSku,
      category,
      category_code: String(category_code || cleanSku[0] || '1'),
      design_code: String(design_code || cleanSku.slice(3) || '001'),
      title: title || `${fabric} ${work} ${category}`,
      fabric,
      fabric_top: isSuit ? fabric_top : null,
      fabric_bottom: isSuit ? fabric_bottom : null,
      fabric_dupatta: isSuit ? fabric_dupatta : null,
      work,
      pattern,
      weave,
      purity,
      type,
      colors: colorsList,
      images: imagesList,
      cover_image: cover_image || imagesList[0] || '',
      wholesale_price: wholesale_price ? Number(wholesale_price) : null,
      status: 'submitted', // strictly requires admin approval to go live
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('seller_products')
      .insert([newProduct])
      .select()
      .single();

    if (error) {
      console.error('[sellerProductHandler POST] Insert error:', error);
      return Response.json(
        { error: error.message || 'Failed to save product in database.' },
        { status: 500, headers: corsHeaders }
      );
    }

    return Response.json(
      {
        status: 'success',
        message: 'Product design uploaded successfully and submitted for admin review.',
        product: data,
      },
      { status: 201, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[sellerProductHandler POST] Exception:', err);
    return Response.json(
      { error: err.message || 'Internal server error while processing upload.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * GET /api/seller/products
 */
export async function handleSellerProductGet(request) {
  try {
    const url = new URL(request.url);
    const sellerCode = url.searchParams.get('seller_code');
    const status = url.searchParams.get('status'); // 'all', 'submitted', 'approved', 'rejected'
    const sku = url.searchParams.get('sku');
    const category = url.searchParams.get('category');

    const supabase = await getSupabase();
    if (!supabase) {
      return Response.json({ error: 'Database unconfigured' }, { status: 503, headers: corsHeaders });
    }

    let query = supabase.from('seller_products').select('*').order('created_at', { ascending: false });

    if (sellerCode && sellerCode !== 'all') {
      query = query.ilike('seller_code', sellerCode.trim());
    }

    if (status && status !== 'all') {
      query = query.eq('status', status.trim());
    }

    if (sku) {
      query = query.eq('sku', sku.trim());
    }

    if (category && category !== 'all') {
      query = query.ilike('category', category.trim());
    }

    const { data, error } = await query;
    if (error) {
      return Response.json({ error: error.message }, { status: 500, headers: corsHeaders });
    }

    const submissions = Array.isArray(data) ? data : [];

    // Also include existing live catalog products for this vendor_code (imported via Admin/Sheet/CSV)
    // when querying a specific seller's designs (without filtering to only submitted/rejected).
    const shouldIncludeCatalog =
      Boolean(sellerCode && sellerCode !== 'all') &&
      (!status || status === 'all' || status === 'approved');

    if (!shouldIncludeCatalog) {
      return Response.json(
        { status: 'success', products: submissions },
        {
          status: 200,
          headers: {
            ...corsHeaders,
            'Cache-Control': 'private, no-store, max-age=0',
          },
        }
      );
    }

    const cleanVendor = sellerCode.trim();
    const venDigits = getVendorDigits(cleanVendor);
    let catalogQuery = supabase
      .from('products')
      .select(
        'id, legacy_id, sku, title, category, category_code, design_code, vendor_code, partner_name, seller_product_id, status, base_price_inr, images, specs, created_at, updated_at, product_variants(variant_sku, color, image_url, is_active, sort_order)'
      )
      .or(`vendor_code.ilike.${cleanVendor},sku.like._${venDigits}%`)
      .order('created_at', { ascending: false });

    if (sku) {
      catalogQuery = catalogQuery.eq('sku', sku.trim());
    }
    if (category && category !== 'all') {
      catalogQuery = catalogQuery.ilike('category', category.trim());
    }

    const { data: catalogRows } = await catalogQuery;
    const seenSellerProdIds = new Set(submissions.map((s) => s.id).filter(Boolean));
    const seenSkus = new Set(submissions.map((s) => String(s.sku || '').trim()).filter(Boolean));
    const usedSkuSet = new Set(
      submissions
        .filter((s) => s.status !== 'rejected')
        .map((s) => String(s.sku || '').trim())
        .filter(Boolean)
    );

    const merged = [...submissions];
    for (const row of Array.isArray(catalogRows) ? catalogRows : []) {
      const rowSku = String(row.sku || row.legacy_id || '').trim();
      if (rowSku) usedSkuSet.add(rowSku);
      if (row.legacy_id) usedSkuSet.add(String(row.legacy_id).trim());

      // Only show active catalog products in "My Uploaded Designs"
      if (row.status !== 'active') continue;
      const matchesVendor = String(row.vendor_code || '').trim().toLowerCase() === cleanVendor.toLowerCase();
      if (!matchesVendor) continue;

      if (row.seller_product_id && seenSellerProdIds.has(row.seller_product_id)) continue;
      if (rowSku && seenSkus.has(rowSku)) continue;
      if (rowSku) seenSkus.add(rowSku);

      const imageUrls = (Array.isArray(row.images) ? row.images : [])
        .map((img) => (typeof img === 'string' ? img.trim() : String(img?.url || img?.src || '').trim()))
        .filter(Boolean);

      const variants = (Array.isArray(row.product_variants) ? row.product_variants : [])
        .filter((v) => v && v.is_active !== false)
        .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));

      const colors = variants.map((v, idx) => ({
        color: v.color || `Color ${idx + 1}`,
        image_url: v.image_url || imageUrls[0] || '',
        sku: v.variant_sku || `${rowSku}-${idx + 1}`,
        is_cover: idx === 0,
      }));

      const specs = (row.specs && typeof row.specs === 'object') ? row.specs : {};
      merged.push({
        id: row.id,
        seller_code: row.vendor_code || sellerCode.trim().toUpperCase(),
        seller_name: row.partner_name || '',
        sku: rowSku,
        category: row.category || 'Saree',
        category_code: row.category_code || rowSku[0] || '1',
        design_code: row.design_code || rowSku.slice(3) || '001',
        title: row.title || '',
        fabric: specs.fabric || '—',
        fabric_top: specs.fabricTop || specs.fabric_top || null,
        fabric_bottom: specs.fabricBottom || specs.fabric_bottom || null,
        fabric_dupatta: specs.fabricDupatta || specs.fabric_dupatta || null,
        work: specs.work || '—',
        pattern: specs.pattern || '—',
        weave: specs.weave || '—',
        purity: specs.purity || '—',
        type: specs.type || '—',
        colors,
        images: imageUrls,
        cover_image: imageUrls[0] || colors[0]?.image_url || '',
        wholesale_price: row.base_price_inr != null ? Number(row.base_price_inr) : null,
        status: 'approved',
        source: 'catalog',
        created_at: row.created_at,
        updated_at: row.updated_at,
      });
    }

    return Response.json(
      { status: 'success', products: merged, usedSkus: Array.from(usedSkuSet) },
      {
        status: 200,
        headers: {
          ...corsHeaders,
          'Cache-Control': 'private, no-store, max-age=0',
        },
      }
    );
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500, headers: corsHeaders });
  }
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

/**
 * PATCH /api/admin/seller-products
 * Updates status ('approved', 'rejected', 'submitted') and optional admin notes.
 */
export async function handleAdminSellerProductPatch(request) {
  try {
    const supabase = await getSupabase();
    if (!supabase) {
      return Response.json({ error: 'Database unconfigured' }, { status: 503, headers: corsHeaders });
    }

    const auth = await verifyAdminAuth(request, supabase);
    if (!auth.authorized) {
      return Response.json({ error: auth.error }, { status: auth.status || 403, headers: corsHeaders });
    }

    const body = await request.json();
    const { id, status, admin_notes } = body || {};

    if (!id || !status) {
      return Response.json(
        { error: 'Product id and target status are required.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const validStatuses = ['submitted', 'approved', 'rejected'];
    if (!validStatuses.includes(status)) {
      return Response.json(
        { error: `Invalid status '${status}'. Must be one of: ${validStatuses.join(', ')}` },
        { status: 400, headers: corsHeaders }
      );
    }

    if (status === 'approved') {
      const result = await publishSellerProductToCatalog(supabase, id, {
        adminNotes: admin_notes,
      });
      if (!result.ok) {
        return Response.json(
          { error: result.error || 'Failed to publish approved seller product.' },
          { status: result.status || 500, headers: corsHeaders }
        );
      }

      return Response.json(
        {
          status: 'success',
          message: `Product ${result.sp.sku} approved and published to catalog.`,
          product: result.sp,
          catalogProductId: result.productRow?.id || null,
        },
        { status: 200, headers: corsHeaders }
      );
    }

    const updatePayload = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (admin_notes !== undefined) {
      updatePayload.admin_notes = admin_notes;
    }

    const { data, error } = await supabase
      .from('seller_products')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('[AdminSellerProductPatch] Update error:', error);
      return Response.json({ error: error.message }, { status: 500, headers: corsHeaders });
    }

    await unpublishSellerProductFromCatalog(supabase, id, data?.sku);

    return Response.json(
      {
        status: 'success',
        message: `Product ${data.sku} marked as ${status}.`,
        product: data,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[AdminSellerProductPatch] Exception:', err);
    return Response.json({ error: err.message }, { status: 500, headers: corsHeaders });
  }
}
