import { cache } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import { fetchProducts } from '../../../src/productData.js';
import { getProductCategorySlug, siteUrl, storeConfig } from '../../../src/config.js';
import { BUSINESS_FACTS } from '../../../src/data/businessFacts.js';
import { isSupabaseConfigured, supabase } from '../../../src/supabaseClient.js';
import { fetchProductByIdentifier } from '../../../src/services/catalogRepository.js';
import { getSeoMetadata } from '../../../src/utils/seoHelper.js';
import { getOptimizedImageUrl, getImageSrcSet } from '../../../src/utils/imageOptimizer.js';
import { isWholesaleProduct } from '../../../src/utils/categoryHelpers.js';
import ProductPageClient from './ProductPageClient.jsx';

export const revalidate = 3600;
export const runtime = 'edge';

const getCachedProducts = cache(async () => {
  return fetchProducts().catch(() => []);
});

function getRealVariantPrice(v) {
  const candidates = [v?.prices?.single, v?.prices?.mrp];
  for (const val of candidates) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

function generateProductSchemas(product, activeReviews = [], requestedColor = null) {
  if (!product) return null;

  const categorySlug = getProductCategorySlug(product.id, product.category);
  const parentUrl = `${siteUrl}/${categorySlug}/${encodeURIComponent(product.id)}`;
  const colorQuery = requestedColor ? `?color=${encodeURIComponent(requestedColor)}` : '';
  const prodUrl = `${parentUrl}${colorQuery}`;

  const allVariants = Array.isArray(product.variants) ? product.variants : [];
  let variant = allVariants[0] || { code: product.id, prices: {} };
  let primaryImage = product.images?.[0] || '';
  if (requestedColor) {
    const matchedV = allVariants.find(
      (v) => String(v.color || '').toLowerCase() === String(requestedColor).toLowerCase()
    );
    if (matchedV) {
      variant = matchedV;
      if (matchedV.image) primaryImage = matchedV.image;
    }
  }

  const cleanTitle = (product.title || product.metaTitle || 'Banarasi Saree')
    .replace(new RegExp(`\\s*\\|?\\s*${storeConfig.name || 'Weave 365'}\\s*$`, 'i'), '')
    .trim();
  const schemaProductName = requestedColor ? `${requestedColor} ${cleanTitle}` : (product.title || cleanTitle);
  const images = primaryImage
    ? [primaryImage, ...(product.images || []).filter((img) => img !== primaryImage)]
    : (product.images || []);
  const description =
    product.description ||
    `Elegant handwoven Banarasi saree styled in ${product.fabric || 'pure silk'}. Sourced directly from Varanasi.`;

  const merchantReturnPolicy = {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'IN',
    returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
    merchantReturnLink: `${siteUrl}/returns-cancellation`,
  };

  const shippingDetails = {
    '@type': 'OfferShippingDetails',
    shippingRate: {
      '@type': 'MonetaryAmount',
      value: 0,
      currency: 'INR',
    },
    shippingDestination: {
      '@type': 'DefinedRegion',
      addressCountry: 'IN',
    },
    deliveryTime: {
      '@type': 'ShippingDeliveryTime',
      handlingTime: {
        '@type': 'QuantitativeValue',
        minValue: BUSINESS_FACTS.fulfillment.handlingDays.min,
        maxValue: BUSINESS_FACTS.fulfillment.handlingDays.max,
        unitCode: 'DAY',
      },
      transitTime: {
        '@type': 'QuantitativeValue',
        minValue: BUSINESS_FACTS.fulfillment.domesticTransitDays.min,
        maxValue: BUSINESS_FACTS.fulfillment.domesticTransitDays.max,
        unitCode: 'DAY',
      },
    },
  };

  const isOutOfStock = Boolean(product.isOutOfStock);
  const schemaAvailability = isOutOfStock
    ? 'https://schema.org/OutOfStock'
    : 'https://schema.org/InStock';

  const brandObj = {
    '@type': 'Brand',
    name: BUSINESS_FACTS.brandName,
  };

  const buildOfferForVariant = (v, url) => {
    const price = getRealVariantPrice(v);
    if (price <= 0) return null;
    const vOutOfStock = isOutOfStock || (v?.stock !== undefined && v?.stock !== null && Number(v.stock) <= 0);
    return {
      '@type': 'Offer',
      priceCurrency: 'INR',
      price,
      priceValidUntil: '2027-12-31',
      itemCondition: 'https://schema.org/NewCondition',
      availability: vOutOfStock ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
      url,
      hasMerchantReturnPolicy: merchantReturnPolicy,
      shippingDetails,
    };
  };

  const hasMultipleColorVariants = allVariants.length > 1;
  let productSchema;

  if (hasMultipleColorVariants) {
    const hasVariant = allVariants.map((v, idx) => {
      const vColor = v.color ? String(v.color).trim() : '';
      const vUrl = vColor ? `${parentUrl}?color=${encodeURIComponent(vColor)}` : parentUrl;
      const vImg = v.image ? [v.image] : images.slice(0, 1);
      const vSku = v.code || `${product.id}-${idx + 1}`;
      const vOffer = buildOfferForVariant(v, vUrl);
      return {
        '@type': 'Product',
        name: vColor ? `${cleanTitle} - ${vColor}` : cleanTitle,
        sku: vSku,
        mpn: vSku,
        ...(vColor ? { color: vColor } : {}),
        ...(product.fabric ? { material: String(product.fabric).trim() } : {}),
        image: vImg,
        description,
        brand: brandObj,
        ...(vOffer ? { offers: vOffer } : {}),
      };
    });

    productSchema = {
      '@context': 'https://schema.org',
      '@type': 'ProductGroup',
      productGroupID: String(product.id),
      name: cleanTitle,
      url: parentUrl,
      image: images,
      description,
      ...(product.fabric ? { material: String(product.fabric).trim() } : {}),
      brand: brandObj,
      variesBy: ['https://schema.org/color'],
      hasVariant,
    };
  } else {
    const singleOffer = buildOfferForVariant(variant, parentUrl);
    productSchema = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: schemaProductName,
      url: parentUrl,
      image: images,
      description,
      sku: variant.code || product.id,
      mpn: variant.code || product.id,
      ...(requestedColor ? { color: requestedColor } : {}),
      ...(product.fabric ? { material: String(product.fabric).trim() } : {}),
      brand: brandObj,
      ...(singleOffer ? { offers: singleOffer } : {}),
    };
  }

  if (activeReviews && activeReviews.length > 0) {
    const total = activeReviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
    const count = activeReviews.length;
    const avg = (total / count).toFixed(1);

    productSchema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: avg,
      reviewCount: count,
      bestRating: '5',
      worstRating: '1',
    };

    productSchema.review = activeReviews.map((r) => ({
      '@type': 'Review',
      author: {
        '@type': 'Person',
        name: r.reviewer_name || 'Verified Buyer',
      },
      ...(r.created_at ? { datePublished: r.created_at.split('T')[0] } : {}),
      reviewBody: r.comment || '',
      name: r.title || 'Product Review',
      reviewRating: {
        '@type': 'Rating',
        ratingValue: String(r.rating || 5),
        bestRating: '5',
        worstRating: '1',
      },
    }));
  }

  const categoryName = product.category || (categorySlug === 'saree' ? 'Sarees' : categorySlug.charAt(0).toUpperCase() + categorySlug.slice(1));
  const categoryUrl = `${siteUrl}/${categorySlug === 'saree' ? 'sarees' : categorySlug === 'suit' ? 'suits' : categorySlug}`;

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: siteUrl,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: categoryName,
        item: categoryUrl,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: cleanTitle,
        item: parentUrl,
      },
    ],
  };

  return { productSchema, breadcrumbSchema };
}

export async function generateMetadata({ params, searchParams }) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;
  const rawId = decodeURIComponent(resolvedParams?.productId || '');
  const categoryParam = String(resolvedParams?.slug || resolvedParams?.category || '').trim().toLowerCase();
  if (categoryParam === 'wholesale') {
    return { title: 'Wholesale Archive | Weave 365', robots: { index: false, follow: false } };
  }
  const products = await getCachedProducts();
  const rawLower = rawId.toLowerCase();
  let product = products.find(
    (item) =>
      item.id === rawId ||
      item.sku === rawId ||
      (item.seoSlug && item.seoSlug.toLowerCase() === rawLower)
  );
  let requestedColor = resolvedSearchParams?.color || null;

  if (!product) {
    product = products.find((item) => item.variants?.some((v) => v.code === rawId));
    if (product) {
      const v = product.variants.find((v) => v.code === rawId);
      if (v?.color) requestedColor = v.color;
    }
  }

  if (!product && isSupabaseConfigured && supabase) {
    const { product: resolved } = await fetchProductByIdentifier(supabase, rawId).catch(() => ({ product: null }));
    if (resolved) product = resolved;
  }

  if (!product || product.isArchived || isWholesaleProduct(product)) {
    return { title: 'Product Not Found | Weave 365', robots: { index: false, follow: false } };
  }

  let imageUrl = product.images?.[0] || undefined;
  if (requestedColor) {
    const colorOpt = product.colorOptions?.find(
      (c) => String(c.name || '').toLowerCase() === String(requestedColor).toLowerCase()
    );
    const variantOpt = product.variants?.find(
      (v) => String(v.color || '').toLowerCase() === String(requestedColor).toLowerCase()
    );
    if (colorOpt?.image || variantOpt?.image) {
      imageUrl = colorOpt?.image || variantOpt?.image;
    }
  }

  const categorySlug = getProductCategorySlug(product.id, product.category);
  const canonicalPath = `/${categorySlug}/${encodeURIComponent(product.id)}`;
  const canonicalUrl = `${siteUrl}${canonicalPath}`;
  const brandName = BUSINESS_FACTS.brandName;
  const rawTitle = product.metaTitle || product.title || `${brandName} Product`;
  const cleanBaseTitle = rawTitle.replace(new RegExp(`\\s*\\|?\\s*${brandName}\\s*$`, 'i'), '').trim();
  const title = requestedColor
    ? `${requestedColor} ${cleanBaseTitle} | ${brandName}`
    : rawTitle;
  const description = requestedColor
    ? `Buy ${requestedColor} ${product.title || 'Banarasi Saree'}. Direct Varanasi weaver wholesale price. ${product.description || ''}`
    : (product.metaDescription ||
      product.summary ||
      product.description ||
      `View ${title} in the ${storeConfig.name} wholesale catalogue.`);

  const defaultMeta = {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    firstImage: imageUrl,
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      type: 'website',
      ...(imageUrl
        ? {
            images: [
              {
                url: imageUrl,
                secureUrl: imageUrl,
                type: imageUrl.endsWith('.png')
                  ? 'image/png'
                  : imageUrl.endsWith('.webp')
                  ? 'image/webp'
                  : 'image/jpeg',
                width: 900,
                height: 1200,
                alt: title,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      ...(imageUrl ? { images: [imageUrl] } : {}),
    },
  };

  return getSeoMetadata(canonicalPath, defaultMeta, {
    firstImage: imageUrl,
    pageImage: imageUrl,
  });
}

export default async function ProductPage({ params, searchParams }) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;
  const rawId = decodeURIComponent(resolvedParams?.productId || '');
  const categoryParam = resolvedParams?.slug || resolvedParams?.category || '';
  const isWholesaleSlug = String(categoryParam || '').trim().toLowerCase() === 'wholesale';

  if (isWholesaleSlug) {
    permanentRedirect(
      rawId
        ? `/wholesale/products?item=${encodeURIComponent(rawId)}`
        : '/wholesale/products'
    );
  }

  const products = await getCachedProducts();
  const rawLower = rawId.toLowerCase();
  let product = products.find(
    (item) =>
      item.id === rawId ||
      item.sku === rawId ||
      (item.seoSlug && item.seoSlug.toLowerCase() === rawLower)
  );

  // If rawId is a variant code (e.g. 102045-4), redirect to parent product with ?color=
  if (!product) {
    product = products.find((item) => item.variants?.some((v) => v.code === rawId));
    if (product) {
      const matchedVariant = product.variants.find((v) => v.code === rawId);
      const catSlug = getProductCategorySlug(product.id, product.category);
      const colorQuery = matchedVariant?.color
        ? `?color=${encodeURIComponent(matchedVariant.color)}`
        : `?variant=${encodeURIComponent(rawId)}`;
      permanentRedirect(`/${catSlug}/${encodeURIComponent(product.id)}${colorQuery}`);
    }
  }

  // Fallback: lookup by legacy_id, sku, slug, or product_slug_redirects in Supabase
  if (!product && isSupabaseConfigured && supabase) {
    const { product: resolved, redirectedFromSlug } = await fetchProductByIdentifier(supabase, rawId).catch(() => ({
      product: null,
      redirectedFromSlug: null,
    }));
    if (resolved) {
      if (redirectedFromSlug) {
        const catSlug = getProductCategorySlug(resolved.id, resolved.category);
        const colorQuery = resolvedSearchParams?.color
          ? `?color=${encodeURIComponent(resolvedSearchParams.color)}`
          : '';
        permanentRedirect(`/${catSlug}/${encodeURIComponent(resolved.id)}${colorQuery}`);
      }
      product = resolved;
    }
  }

  if (!product || product.isArchived || isWholesaleProduct(product)) {
    notFound();
  }

  const expectedCategorySlug = getProductCategorySlug(product.id, product.category);
  if (categoryParam !== expectedCategorySlug) {
    const colorQuery = resolvedSearchParams?.color
      ? `?color=${encodeURIComponent(resolvedSearchParams.color)}`
      : '';
    permanentRedirect(`/${expectedCategorySlug}/${encodeURIComponent(product.id)}${colorQuery}`);
  }

  const initialColorName = resolvedSearchParams?.color || null;
  const initialVariantCode = resolvedSearchParams?.variant || null;

  let activeReviews = [];
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('product_reviews')
        .select('id, product_id, reviewer_name, business_name, rating, comment, title, images, verified_buyer, created_at, status')
        .eq('product_id', product.id)
        .eq('status', 'approved')
        .order('created_at', { ascending: false });

      if (!error && data) {
        activeReviews = data;
      }
    } catch (e) {
      console.warn('Error fetching reviews for SSR product schema:', e.message);
    }
  }

  const schemas = generateProductSchemas(product, activeReviews, initialColorName);

  // Score & sort related products by category, fabric/weave/work similarity, and stock status
  const norm = (val) => String(val || '').trim().toLowerCase();
  const baseCat = norm(product.category);
  const baseFabric = norm(product.fabric);
  const baseWork = norm(product.work);
  const basePattern = norm(product.pattern);
  const basePurity = norm(product.purity);
  const baseIdNum = Number(String(product.id).replace(/\D/g, '')) || 0;

  const trimmedRelated = products
    .filter((p) => p.id !== product.id && !p.isArchived && !isWholesaleProduct(p))
    .map((p) => {
      let score = 0;
      if (baseCat && norm(p.category) === baseCat) score += 10;
      if (!p.isOutOfStock) score += 5;
      if (baseFabric && norm(p.fabric) === baseFabric) score += 4;
      if (baseWork && norm(p.work) === baseWork) score += 3;
      if (basePattern && norm(p.pattern) === basePattern) score += 2;
      if (basePurity && norm(p.purity) === basePurity) score += 2;
      const candIdNum = Number(String(p.id).replace(/\D/g, '')) || 0;
      const distance = Math.abs(candIdNum - baseIdNum);
      return { p, score, distance };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.distance - b.distance;
    })
    .slice(0, 4)
    .map(({ p }) => ({
      id: p.id,
      title: p.title,
      category: p.category || '',
      fabric: p.fabric || '',
      work: p.work || '',
      pattern: p.pattern || '',
      purity: p.purity || '',
      images: Array.isArray(p.images) && p.images[0] ? [p.images[0]] : [],
      variants: (p.variants || []).slice(0, 1).map((v) => ({
        code: v.code || '',
        color: v.color || '',
        prices: {
          mrp: v.prices?.mrp || 0,
          b2r: v.prices?.b2r || 0,
          offer: v.prices?.offer || 0,
          single: v.prices?.single || 0,
        },
        stock: v.stock,
      })),
      colorOptions: p.colorOptions?.[0]?.name ? [{ name: p.colorOptions[0].name }] : [],
      totalColors: p.totalColors || p.variants?.length || 1,
      statusTags: p.statusTags || [],
      isNew: Boolean(p.isNew),
      isTopSeller: Boolean(p.isTopSeller),
      isOutOfStock: Boolean(p.isOutOfStock),
      stockStatusOverride: p.stockStatusOverride || '',
      isArchived: Boolean(p.isArchived),
    }));

  const { raw, ...cleanProduct } = product;
  const pcSetVal = raw?.['Pc / Set'] || cleanProduct.pcSet || '';
  if (pcSetVal) {
    cleanProduct.raw = { 'Pc / Set': pcSetVal };
  }

  let primaryHeroImage = product.images?.[0] || '';
  if (initialColorName) {
    const matchedV = (product.variants || []).find(
      (v) => String(v.color || '').toLowerCase() === String(initialColorName).toLowerCase()
    );
    if (matchedV?.image) primaryHeroImage = matchedV.image;
  }

  return (
    <>
      <link rel="preconnect" href="https://assets.weave365.com" crossOrigin="" />
      {primaryHeroImage && (
        <link
          rel="preload"
          as="image"
          href={getOptimizedImageUrl(primaryHeroImage, 'card')}
          imageSrcSet={getImageSrcSet(primaryHeroImage, ['card', 'listing', 'detail'])}
          imageSizes="(max-width: 640px) 120px, 600px"
          fetchPriority="high"
        />
      )}
      {schemas?.breadcrumbSchema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(schemas.breadcrumbSchema).replace(/</g, '\\u003c'),
          }}
        />
      )}
      {schemas?.productSchema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(schemas.productSchema).replace(/</g, '\\u003c'),
          }}
        />
      )}
      <ProductPageClient
        productId={cleanProduct.id}
        initialProduct={cleanProduct}
        initialAllProducts={[cleanProduct, ...trimmedRelated]}
        initialColorName={initialColorName}
        initialVariantCode={initialVariantCode}
        initialReviews={activeReviews}
      />
    </>
  );
}
