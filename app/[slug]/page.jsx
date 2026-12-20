import { notFound, permanentRedirect } from 'next/navigation';
import { fetchProducts, fetchConfigOptions, fetchSupabaseLandingPages } from '../../src/productData.js';
import { seoCategoryRoutes, seoCategoryMap, getCategorySlug, getProductCategorySlug, siteUrl } from '../../src/config.js';
import { seoLandingPages } from '../../src/data/seoLandingPages.js';
import { getSeoMetadata } from '../../src/utils/seoHelper.js';
import { getTopProductForCategory } from '../../src/utils/sortProducts.js';
import { getOptimizedImageUrl, getImageSrcSet } from '../../src/utils/imageOptimizer.js';
import { sanitizeCatalogProducts } from '../../src/utils/catalogSanitizer.js';
import { isProductMatchingCategory, isWholesaleProduct } from '../../src/utils/categoryHelpers.js';
import CatalogueClient from '../catalogue/CatalogueClient.jsx';
import SeoLandingPageClient from './SeoLandingPageClient.jsx';

export const revalidate = 300;
export const runtime = 'edge';

function getStaticLandingPagesFallback() {
  return Object.entries(seoLandingPages).map(([slug, page]) => ({
    slug,
    metaTitle: page.metaTitle,
    metaDescription: page.metaDescription,
    ogTitle: page.ogTitle || page.metaTitle,
    ogDescription: page.ogDescription || page.metaDescription,
    imageUrl: page.imageUrl,
    canonicalPath: page.canonicalPath || '/' + slug,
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
    trialPack: page.trialPack || null,
  }));
}

function getAllLandingPages(dbLandingPages = []) {
  const staticFallback = getStaticLandingPagesFallback();
  if (!dbLandingPages || dbLandingPages.length === 0) return staticFallback;
  const dbSlugs = new Set(dbLandingPages.map((p) => p.slug));
  const missingFromDb = staticFallback.filter((p) => !dbSlugs.has(p.slug));
  return [...dbLandingPages, ...missingFromDb];
}

export async function generateMetadata({ params }) {
  const resolvedParams = await params;
  const slug = resolvedParams?.slug || '';

  // 1. Dynamic Category Routes
  if (Object.keys(seoCategoryRoutes).includes(slug)) {
    const categoryName = seoCategoryRoutes[slug];
    const canonicalSlug = getCategorySlug(categoryName) || slug;
    const pluralName =
      categoryName === 'Under 999'
        ? categoryName
        : categoryName.endsWith('s')
        ? categoryName
        : `${categoryName}s`;

    const products = await fetchProducts().catch(() => []);
    const topProduct = getTopProductForCategory(products, categoryName);
    const firstImage = topProduct?.images?.[0] || undefined;

    const defaultMeta = {
      title: `Wholesale Banarasi ${pluralName} Online | Weave 365`,
      description: `Buy handwoven premium Banarasi ${pluralName.toLowerCase()} at wholesale prices direct from Varanasi weavers. High quality, verified silk collections.`,
      alternates: { canonical: `${siteUrl}/${canonicalSlug}` },
      firstImage,
      openGraph: {
        title: `Wholesale Banarasi ${pluralName} Online | Weave 365`,
        description: `Buy handwoven premium Banarasi ${pluralName.toLowerCase()} at wholesale prices direct from Varanasi weavers. High quality, verified silk collections.`,
        url: `${siteUrl}/${canonicalSlug}`,
      },
    };
    return getSeoMetadata(`/${canonicalSlug}`, defaultMeta);
  }

  // 2. SEO Landing Pages
  const dbLandingPages = await fetchSupabaseLandingPages().catch(() => []);
  const allLandingPages = getAllLandingPages(dbLandingPages);
  const pageData = allLandingPages.find((p) => p.slug === slug);

  if (pageData) {
    const defaultMeta = {
      title: pageData.metaTitle,
      description: pageData.metaDescription,
      alternates: { canonical: `${siteUrl}/${slug}` },
      firstImage: pageData.imageUrl || undefined,
      openGraph: {
        title: pageData.ogTitle || pageData.metaTitle,
        description: pageData.ogDescription || pageData.metaDescription,
        url: `${siteUrl}/${slug}`,
        ...(pageData.imageUrl ? { images: [{ url: pageData.imageUrl }] } : {}),
      },
    };
    return getSeoMetadata(`/${slug}`, defaultMeta);
  }

  return { title: 'Page Not Found | Weave 365' };
}

export default async function SlugPage({ params, searchParams }) {
  const resolvedParams = await params;
  const slug = resolvedParams?.slug || '';

  // 1. If it's a category route
  if (Object.keys(seoCategoryRoutes).includes(slug)) {
    const categoryName = seoCategoryRoutes[slug];
    const canonicalSlug = getCategorySlug(categoryName) || slug;
    if (slug !== canonicalSlug) {
      const resolvedSearchParams = await searchParams;
      const q = resolvedSearchParams ? new URLSearchParams(resolvedSearchParams).toString() : '';
      permanentRedirect(`/${canonicalSlug}${q ? `?${q}` : ''}`);
    }

    const [products, configOptions, dbLandingPages] = await Promise.all([
      fetchProducts().catch(() => []),
      fetchConfigOptions().catch(() => null),
      fetchSupabaseLandingPages().catch(() => []),
    ]);

    const cleaned = sanitizeCatalogProducts(products);
    const topProduct = getTopProductForCategory(products, categoryName);
    const firstImage = topProduct?.images?.[0] || cleaned[0]?.images?.[0] || null;
    const isPlpHub = canonicalSlug === 'sarees' || canonicalSlug === 'suits';

    let b2bSummary = null;
    let collectionJsonLd = null;
    let hasJuteLandingPage = false;

    if (isPlpHub) {
      const allLandingPages = getAllLandingPages(dbLandingPages);
      hasJuteLandingPage = allLandingPages.some((p) => p.slug === 'jute-banarasi-sarees-wholesale');

      const matched = cleaned.filter(
        (p) => !p?.isArchived && !isWholesaleProduct(p) && isProductMatchingCategory(p, categoryName)
      );
      const prices = [];
      matched.forEach((p) => {
        const v = p.variants?.[0];
        const candidate = Number(
          v?.prices?.offer || v?.prices?.single || v?.prices?.b2r || v?.prices?.mrp || 0
        );
        if (Number.isFinite(candidate) && candidate > 0) prices.push(candidate);
      });
      const minPrice = prices.length ? Math.min(...prices) : null;
      const maxPrice = prices.length ? Math.max(...prices) : null;
      const labelPlural = canonicalSlug === 'sarees' ? 'Banarasi Sarees' : 'Banarasi Suits';

      b2bSummary = {
        count: matched.length,
        minPrice,
        maxPrice,
        labelPlural,
      };

      const itemListElement = matched.slice(0, 24).map((p, idx) => {
        const itemUrl = `${siteUrl}/${getProductCategorySlug(p.id, p.category)}/${encodeURIComponent(p.id)}`;
        const rawImg = p.images?.[0];
        const image =
          typeof rawImg === 'string' && /^https?:\/\//i.test(rawImg) ? rawImg : undefined;
        return {
          '@type': 'ListItem',
          position: idx + 1,
          url: itemUrl,
          name: p.title || `${labelPlural} #${idx + 1}`,
          ...(image ? { image } : {}),
        };
      });

      collectionJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: `Wholesale ${labelPlural} | Weave 365`,
        url: `${siteUrl}/${canonicalSlug}`,
        description: `Browse ${matched.length} live Banarasi ${labelPlural.toLowerCase()} direct from Varanasi weavers. MOQ 1 pc / bulk sets with worldwide shipping.`,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: matched.length,
          itemListElement,
        },
      };
    }

    const formatInr = (amount) =>
      Number.isFinite(amount)
        ? `₹${Math.round(amount).toLocaleString('en-IN')}`
        : null;

    return (
      <>
        {firstImage && (
          <link
            rel="preload"
            as="image"
            href={getOptimizedImageUrl(firstImage, 'card')}
            imageSrcSet={getImageSrcSet(firstImage, ['card', 'listing'])}
            imageSizes="(max-width: 820px) 50vw, 300px"
            fetchPriority="high"
          />
        )}
        {collectionJsonLd && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(collectionJsonLd).replace(/</g, '\\u003c'),
            }}
          />
        )}
        {b2bSummary && (
          <section
            className="plp-b2b-strip"
            aria-label={`${b2bSummary.labelPlural} B2B Sourcing Summary`}
          >
            <div className="plp-b2b-content">
              <p className="plp-b2b-title">{b2bSummary.labelPlural}</p>
              <p className="plp-b2b-subtitle">
                {b2bSummary.count} live {b2bSummary.labelPlural.toLowerCase()}
                {b2bSummary.minPrice !== null && b2bSummary.maxPrice !== null
                  ? ` from ${formatInr(b2bSummary.minPrice)} to ${formatInr(b2bSummary.maxPrice)}`
                  : ''}
                . MOQ 1 pc or bulk sets, shipped worldwide from Varanasi.
              </p>
              <nav
                className="plp-b2b-nav"
                aria-label={`Related ${b2bSummary.labelPlural} Collections & Guides`}
              >
                <a href="/katan-silk-sarees" className="plp-b2b-link">Katan Silk Sarees</a>
                <a href="/organza-banarasi-sarees" className="plp-b2b-link">Organza Banarasi Sarees</a>
                <a href="/pure-handloom-banarasi-silk-sarees" className="plp-b2b-link">Pure Handloom Silk</a>
                {canonicalSlug === 'sarees' && hasJuteLandingPage && (
                  <a href="/jute-banarasi-sarees-wholesale" className="plp-b2b-link">Jute Banarasi Sarees</a>
                )}
                <a href="/wholesale-banarasi-sarees" className="plp-b2b-link">Manufacturer &amp; Export</a>
                <a href="/wholesale" className="plp-b2b-link">Wholesale Lots</a>
                <a href="/blog/top-banarasi-saree-fabrics-explained-katan-silk-organza-tissue-mashru-and-more" className="plp-b2b-link">Fabrics Guide</a>
                <a href="/blog/banarasi-weaves-guide" className="plp-b2b-link">Weaves Guide</a>
                <a href="/blog/mashru-silk-vs-katan-silk" className="plp-b2b-link">Mashru vs Katan Silk</a>
              </nav>
            </div>
            <div className="plp-b2b-media">
              <img
                src={
                  canonicalSlug === 'suits'
                    ? 'https://assets.weave365.com/assets/suits/suits-hero-banner.webp'
                    : 'https://assets.weave365.com/assets/sarees/sarees-hero-banner.webp'
                }
                alt={
                  canonicalSlug === 'suits'
                    ? 'Folded Banarasi silk unstitched suit sets with woven zari dupattas'
                    : 'Folded Banarasi silk sarees in slate, ivory organza, emerald mashru, champagne tissue, and rose'
                }
                width={canonicalSlug === 'suits' ? 889 : 984}
                height={canonicalSlug === 'suits' ? 530 : 536}
                loading="eager"
                decoding="async"
                fetchPriority="high"
                className="plp-b2b-img"
              />
            </div>
          </section>
        )}
        <CatalogueClient
          initialProducts={cleaned}
          initialConfigOptions={configOptions}
          initialCategory={categoryName}
          categorySlug={canonicalSlug}
        />
      </>
    );
  }

  // 2. If it's a dynamic SEO landing page (verify slug exists BEFORE fetching full catalog)
  const dbLandingPages = await fetchSupabaseLandingPages().catch(() => []);
  const allLandingPages = getAllLandingPages(dbLandingPages);
  const pageData = allLandingPages.find((p) => p.slug === slug);

  if (!pageData) {
    notFound();
  }

  const products = await fetchProducts().catch(() => []);

  return (
    <SeoLandingPageClient
      slug={slug}
      pageData={pageData}
      initialProducts={sanitizeCatalogProducts(products)}
      initialLandingPages={allLandingPages}
    />
  );
}
