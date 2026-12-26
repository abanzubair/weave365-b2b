import { fetchProducts } from '../../../src/productData.js';
import { getProductCategorySlug, storeConfig, siteUrl } from '../../../src/config.js';
import { getCatalogEpoch, registerCatalogMemoryInvalidator } from '../../../src/utils/edgeDataCache.js';
import { isWholesaleProduct } from '../../../src/utils/categoryHelpers.js';

export const runtime = 'edge';
export const revalidate = 21600; // Cache for 6 hours (6 * 3600 seconds)

function escapeXml(unsafe) {
  if (unsafe == null) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isCoverVariantCode(code = '') {
  return /-0$/i.test(String(code || '').trim());
}

function getImagesForVariant(product, variant, hasSubVariants) {
  const images = [];
  if (variant.image) {
    images.push(variant.image);
  }

  const vColor = String(variant.color || '').trim().toLowerCase();
  const vCode = String(variant.code || '').trim().toLowerCase();

  // Find other variant main images to avoid cross-assigning them
  const otherVariantImages = (product.variants || [])
    .filter(v => v.code !== variant.code)
    .map(v => v.image)
    .filter(Boolean);

  // Compile other color names to ensure we don't match them
  const otherColors = (product.variants || [])
    .filter(v => v.code !== variant.code && v.color && v.color !== variant.color)
    .map(v => v.color.trim().toLowerCase())
    .filter(Boolean);

  const codeRegex = new RegExp(vCode.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + '([^0-9]|$)', 'i');

  const allImages = product.images || [];

  for (const img of allImages) {
    if (img === variant.image) continue;

    // Skip if it's the main image of another variant
    if (otherVariantImages.includes(img)) continue;

    let isMatch = false;

    // 1. Match by variant code
    if (codeRegex.test(img)) {
      isMatch = true;
    }

    // 2. Match by color name (if non-empty)
    if (vColor && img.toLowerCase().includes(vColor)) {
      const matchesOtherColor = otherColors.some(other => img.toLowerCase().includes(other));
      if (!matchesOtherColor) {
        isMatch = true;
      }
    }

    if (isMatch && !images.includes(img)) {
      images.push(img);
    }
  }

  return images;
}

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

let cachedShoppingXml = null;
let cachedShoppingEpoch = null;
let shoppingCacheTime = 0;
const SHOPPING_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

registerCatalogMemoryInvalidator(() => {
  cachedShoppingXml = null;
  cachedShoppingEpoch = null;
  shoppingCacheTime = 0;
});

function formatGoogleShoppingTitle(product, variant, brandName = 'Weave 365') {
  const cat = String(product.category || '').toLowerCase();
  const targetCategoryPhrase = cat === 'suit'
    ? 'Banarasi Unstitched Suit'
    : cat === 'dupatta'
    ? 'Banarasi Dupatta'
    : cat === 'lehenga'
    ? 'Banarasi Lehenga'
    : cat === 'gharara'
    ? 'Banarasi Gharara'
    : 'Banarasi Saree';

  const cleanExisting = (product.title || product.metaTitle || '')
    .replace(new RegExp(`\\s*\\|?\\s*${brandName}\\s*$`, 'i'), '')
    .replace(new RegExp(`^${brandName}\\s*[-–|]?\\s*`, 'i'), '')
    .trim();

  const fabric = String(product.fabric || '').trim();
  const work = String(product.work || '').trim();
  const color = String(variant?.color || '').trim();

  let core = '';
  if (fabric) {
    const parts = [fabric];
    if (work && !fabric.toLowerCase().includes(work.toLowerCase())) {
      parts.push(work);
    }
    parts.push(targetCategoryPhrase);
    core = parts.join(' ');
  } else if (cleanExisting) {
    core = cleanExisting;
    if (!core.toLowerCase().includes('banarasi')) {
      core = `${core} ${targetCategoryPhrase}`;
    }
  } else {
    core = targetCategoryPhrase;
  }

  if (color && !core.toLowerCase().includes(color.toLowerCase())) {
    core = `${core} – ${color}`;
  }

  const suffix = ` | Wholesale & Dropshipping | ${brandName}`;
  const maxCoreLen = 150 - suffix.length;
  if (core.length > maxCoreLen) {
    core = core.substring(0, maxCoreLen - 3).trim() + '...';
  }

  return `${core}${suffix}`;
}

function formatGoogleShoppingDescription(product, title, cat, brandName = 'Weave 365') {
  const fabric = String(product.fabric || '').trim();
  const work = String(product.work || '').trim();
  const itemType = cat === 'suit'
    ? 'Banarasi unstitched suit'
    : cat === 'dupatta'
    ? 'Banarasi dupatta'
    : cat === 'lehenga'
    ? 'Banarasi lehenga'
    : cat === 'gharara'
    ? 'Banarasi gharara'
    : 'Banarasi saree';
  const pieceLabel = [fabric, work, itemType].filter(Boolean).join(' ').trim() || title;
  const motifDetail = work
    ? `features authentic ${work} craftsmanship`
    : 'features traditional Varanasi zari and motif craftsmanship';
  const sizeDetail = cat === 'saree'
    ? 'standard 6.3m length including blouse piece'
    : 'authentic regional finishing';
  const baseDesc = (product.summary || product.description || '').trim();
  const extraNote = baseDesc && baseDesc.length > 30 ? ` ${baseDesc}` : '';

  const desc = `Direct from Varanasi weavers for boutiques, wholesalers, and online resellers. This ${pieceLabel} ${motifDetail}, ${sizeDetail}, and authentic regional quality.${extraNote} Available for bulk B2B wholesale, white-label blind dropshipping, and automated e-commerce API sync with India and worldwide shipping. Register at weave365.com to unlock direct wholesale pricing and high-resolution unbranded catalogs by ${brandName}.`;
  return desc.length > 4950 ? desc.substring(0, 4947).trim() + '...' : desc;
}

/**
 * Builds the complete Google Shopping XML feed RSS string from a list of products.
 */
export function buildGoogleShoppingXml(products, siteUrlOverride = null) {
  if (!products || !Array.isArray(products)) {
    throw new Error('Failed to retrieve products.');
  }

  const effectiveSiteUrl = (siteUrlOverride || siteUrl || 'https://www.weave365.com').replace(/\/$/, '');
  const activeProducts = products.filter((p) => !p.isArchived && !isWholesaleProduct(p));

  let itemsXml = '';
  for (const product of activeProducts) {
    const categorySlug = getProductCategorySlug(product.id, product.category);
    const prodUrl = `${effectiveSiteUrl}/${categorySlug}/${product.id}`;

    // Check if product has sub-variants (variant codes containing '-')
    const hasSubVariants = product.variants && product.variants.some(v => v.code && v.code.includes('-'));

    // Determine which variants to export
    let activeVariants = [];
    if (product.variants && product.variants.length > 0) {
      if (hasSubVariants) {
        // Keep only actual color variants, filter out the cover/parent variant
        activeVariants = product.variants.filter(v => v.code && v.code.includes('-') && !isCoverVariantCode(v.code));
      } else {
        activeVariants = product.variants;
      }
    }

    // Fallback if no variants are present
    if (activeVariants.length === 0) {
      activeVariants = [{
        code: product.id,
        color: product.colorOptions?.[0]?.name || 'multicolor',
        image: product.images?.[0] || null,
        prices: {}
      }];
    }

    const brandName = storeConfig?.name || 'Weave 365';
    const cat = String(product.category || '').toLowerCase();
    const size = cat === 'saree' ? '6.3m' : 'one size';
    const weight = Number(product.weight) || 1.2;
    const availability = product.isOutOfStock ? 'out_of_stock' : 'in_stock';

    const fabricSub = String(product.fabric || '').trim();
    let googleCategory = 'Apparel & Accessories > Clothing > Traditional & Ceremonial Clothing > Sarees';
    let productType = fabricSub
      ? `Apparel & Accessories > Ethnic Wear > Banarasi Sarees > ${fabricSub}`
      : 'Apparel & Accessories > Ethnic Wear > Banarasi Sarees';

    if (cat === 'suit') {
      googleCategory = 'Apparel & Accessories > Clothing > Traditional & Ceremonial Clothing > Salwar Kameez';
      productType = fabricSub
        ? `Apparel & Accessories > Ethnic Wear > Banarasi Suits > ${fabricSub}`
        : 'Apparel & Accessories > Ethnic Wear > Banarasi Suits';
    } else if (cat === 'dupatta') {
      googleCategory = 'Apparel & Accessories > Clothing Accessories > Scarves & Shawls';
      productType = fabricSub
        ? `Apparel & Accessories > Ethnic Wear > Banarasi Dupattas > ${fabricSub}`
        : 'Apparel & Accessories > Ethnic Wear > Banarasi Dupattas';
    } else if (cat === 'lehenga') {
      googleCategory = 'Apparel & Accessories > Clothing > Traditional & Ceremonial Clothing > Lehengas';
      productType = fabricSub
        ? `Apparel & Accessories > Ethnic Wear > Banarasi Lehengas > ${fabricSub}`
        : 'Apparel & Accessories > Ethnic Wear > Banarasi Lehengas';
    } else if (cat === 'gharara') {
      googleCategory = 'Apparel & Accessories > Clothing > Traditional & Ceremonial Clothing > Salwar Kameez';
      productType = fabricSub
        ? `Apparel & Accessories > Ethnic Wear > Banarasi Ghararas > ${fabricSub}`
        : 'Apparel & Accessories > Ethnic Wear > Banarasi Ghararas';
    } else if (cat === 'under 999') {
      googleCategory = 'Apparel & Accessories > Clothing > Traditional & Ceremonial Clothing > Sarees';
      productType = fabricSub
        ? `Apparel & Accessories > Ethnic Wear > Banarasi Sarees > Budget Under 999 > ${fabricSub}`
        : 'Apparel & Accessories > Ethnic Wear > Banarasi Sarees > Budget Under 999';
    }

    for (const variant of activeVariants) {
      const rawPrice = variant.prices?.single ?? variant.prices?.mrp ?? null;
      const displayPrice = Number(rawPrice);
      if (!Number.isFinite(displayPrice) || displayPrice <= 0) {
        continue; // Skip variants without a real positive price (never fabricate fallback pricing)
      }

      const color = variant.color || 'multicolor';

      // Map variant images (first is main image, subsequent are additional images)
      // Google Merchant Center rejects SVGs and missing images, so skip invalid variants
      const isValidRasterImage = (img) => typeof img === 'string' && img.trim() !== '' && !/\.svg(\?|#|$)/i.test(img.trim());
      const variantImages = getImagesForVariant(product, variant, hasSubVariants).filter(isValidRasterImage);
      const mainImage = variantImages[0];
      if (!mainImage) {
        continue;
      }
      const additionalImages = variantImages.slice(1, 11); // Max 10 additional images per Google Merchant specs

      // Construct a variant-specific URL linking back to the landing page with the selected color parameter
      const variantUrl = variant.color 
        ? `${prodUrl}?color=${encodeURIComponent(variant.color.toLowerCase())}` 
        : prodUrl;

      // Enhance title with high-intent keywords: Brand + Fabric + Banarasi Saree/Suit + Work + Color
      const title = formatGoogleShoppingTitle(product, variant, brandName);

      // Enhance description with Varanasi origin and fabric details
      const description = formatGoogleShoppingDescription(product, title, cat, brandName);

      let additionalImageXml = '';
      for (const img of additionalImages) {
        additionalImageXml += `\n      <g:additional_image_link>${escapeXml(img)}</g:additional_image_link>`;
      }

      // Include item_group_id if the product has multiple color variants
      const itemGroupIdXml = (activeVariants.length > 1 || (product.variants && product.variants.length > 1))
        ? `\n      <g:item_group_id>${escapeXml(product.id)}</g:item_group_id>`
        : '';

      const materialXml = fabricSub
        ? `\n      <g:material>${escapeXml(fabricSub)}</g:material>`
        : '';

      itemsXml += `
    <item>
      <g:id>${escapeXml(variant.code)}</g:id>${itemGroupIdXml}
      <g:title>${escapeXml(title)}</g:title>
      <g:description>${escapeXml(description)}</g:description>
      <g:link>${escapeXml(variantUrl)}</g:link>
      <g:image_link>${escapeXml(mainImage)}</g:image_link>${additionalImageXml}
      <g:availability>${escapeXml(availability)}</g:availability>
      <g:price>${displayPrice} INR</g:price>
      <g:brand>${escapeXml(brandName)}</g:brand>
      <g:condition>new</g:condition>
      <g:age_group>adult</g:age_group>
      <g:gender>female</g:gender>
      <g:color>${escapeXml(color)}</g:color>${materialXml}
      <g:size>${escapeXml(size)}</g:size>
      <g:shipping_weight>${weight} kg</g:shipping_weight>
      <g:google_product_category>${escapeXml(googleCategory)}</g:google_product_category>
      <g:product_type>${escapeXml(productType)}</g:product_type>
      <g:custom_label_0>Dropshipping-Ready</g:custom_label_0>
      <g:custom_label_1>India-Domestic</g:custom_label_1>
    </item>`;
    }
  }

  return `<?xml version="1.0" encoding="utf-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>${escapeXml(storeConfig?.name || 'Weave 365')} Wholesale Catalogue</title>
    <link>${escapeXml(effectiveSiteUrl)}</link>
    <description>Premium Banarasi sarees and suits direct from Varanasi weavers.</description>${itemsXml}
  </channel>
</rss>`;
}

/**
 * Pre-generate Google Shopping XML and save into Supabase sheet_data table.
 * Used during catalog sync to offload generation completely from edge requests.
 */
export async function pregenerateAndSaveGoogleShopping(supabaseOverride = null, customSiteUrl = null) {
  try {
    const supabase = supabaseOverride || await getSupabase();
    if (!supabase) {
      console.warn('[pregenerateAndSaveGoogleShopping] Supabase client not available.');
      return null;
    }
    const products = await fetchProducts();
    if (!products || !Array.isArray(products)) {
      throw new Error('Failed to retrieve products for Google Shopping XML.');
    }
    const siteUrlToUse = (customSiteUrl || process.env.NEXT_PUBLIC_SITE_URL || siteUrl || 'https://www.weave365.com').replace(/\/$/, '');
    const xml = buildGoogleShoppingXml(products, siteUrlToUse);
    if (xml) {
      const { error } = await supabase.from('sheet_data').upsert({
        id: 'google_shopping_xml',
        csv_data: xml,
        updated_at: new Date().toISOString(),
      });
      if (error) {
        throw error;
      }
      cachedShoppingXml = xml;
      shoppingCacheTime = Date.now();
      console.log('✅ Successfully pre-generated and stored google_shopping_xml in Supabase sheet_data.');
      return xml;
    }
  } catch (err) {
    console.error('[pregenerateAndSaveGoogleShopping] Failed to pre-generate Google Shopping XML:', err.message);
    throw err;
  }
  return null;
}

export async function GET(request) {
  try {
    const shoppingResponseHeaders = {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=3600',
      'CDN-Cache-Control': 'max-age=3600',
      'Cloudflare-CDN-Cache-Control': 'max-age=3600',
    };

    const urlObj = request?.url ? new URL(request.url) : null;
    const forceRefresh = urlObj?.searchParams?.get('refresh') === 'true' || urlObj?.searchParams?.get('nocache') === '1';
    const epoch = await getCatalogEpoch();

    // 1. In-memory cache check (returns in < 0.05ms CPU)
    if (
      !forceRefresh &&
      cachedShoppingXml &&
      cachedShoppingEpoch === epoch &&
      (Date.now() - shoppingCacheTime < SHOPPING_TTL_MS)
    ) {
      return new Response(cachedShoppingXml, {
        status: 200,
        headers: shoppingResponseHeaders,
      });
    }

    // 2. Cloudflare Edge Cache check (shared across isolates, keyed by catalog epoch)
    const cache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
    const cacheKey = new Request(`https://www.weave365.com/__feed/google-shopping/v${epoch}`, { method: 'GET' });

    if (!forceRefresh && cache) {
      try {
        const match = await cache.match(cacheKey);
        if (match) {
          return match;
        }
      } catch (e) {
        // Ignore cache match error
      }
    }

    // 3. Build fresh Google Shopping XML feed from live catalog (cached by epoch in L1 + L2)
    const products = await fetchProducts();
    if (!products || !Array.isArray(products)) {
      throw new Error('Failed to retrieve products.');
    }

    const hostHeader = request?.headers?.get('host') || 'www.weave365.com';
    const host = hostHeader === 'weave365.com' ? 'www.weave365.com' : hostHeader;
    const requestSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || `https://${host}`;

    const feedXml = buildGoogleShoppingXml(products, requestSiteUrl);

    cachedShoppingXml = feedXml;
    cachedShoppingEpoch = epoch;
    shoppingCacheTime = Date.now();

    const response = new Response(feedXml, {
      status: 200,
      headers: shoppingResponseHeaders,
    });

    if (cache) {
      try {
        await cache.put(cacheKey, response.clone());
      } catch (e) {
        // Ignore cache put error
      }
    }

    return response;

  } catch (err) {
    console.error('Error generating Google Shopping XML feed:', err);
    return new Response(
      `<?xml version="1.0" encoding="utf-8"?>\n<error><message>${escapeXml(err.message || 'Server error generating feed')}</message></error>`,
      {
        status: 500,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
        },
      }
    );
  }
}
