import { fetchHeroData, fetchProducts, fetchSupabaseBlogPosts } from '../src/productData.js';
import { fetchServiceReviews, generateReviewsJsonLd } from '../src/data/reviewsData.js';
import { getSeoMetadata } from '../src/utils/seoHelper.js';
import { siteUrl } from '../src/config.js';
import { sanitizeCatalogProducts } from '../src/utils/catalogSanitizer.js';
import { sortByStockDateDesc } from '../src/utils/sortProducts.js';
import HomeRouteClient from './HomeRouteClient.jsx';

export const revalidate = 300; // Cache and revalidate every 5 minutes
export const runtime = 'edge';

export async function generateMetadata() {
  const homeOgImage = `${siteUrl}/og-image.png`;
  const title = 'Wholesale Banarasi Sarees, Suits & Custom Weaving | Weave 365';
  const description =
    'Source authentic handloom Banarasi sarees, unstitched suits, and bespoke heirlooms straight from Varanasi looms. MOQ 1, white-label dropshipping & worldwide export.';

  const defaultMeta = {
    title,
    description,
    alternates: { canonical: siteUrl },
    openGraph: {
      title,
      description,
      url: siteUrl,
      images: [
        {
          url: homeOgImage,
          secureUrl: homeOgImage,
          type: 'image/png',
          width: 1200,
          height: 630,
          alt: 'Weave 365 Logo — Wholesale Banarasi Sarees, Suits & Custom Weaving',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [homeOgImage],
    },
  };

  const meta = await getSeoMetadata('/', defaultMeta);
  const ogAlt = meta.openGraph?.title || title;

  return {
    ...meta,
    openGraph: {
      ...meta.openGraph,
      images: [
        {
          url: homeOgImage,
          secureUrl: homeOgImage,
          type: 'image/png',
          width: 1200,
          height: 630,
          alt: ogAlt,
        },
      ],
    },
    twitter: {
      ...meta.twitter,
      card: 'summary_large_image',
      images: [homeOgImage],
    },
  };
}

export default async function HomePage() {
  const [heroSlides, allProducts, blogs, reviews] = await Promise.all([
    fetchHeroData().catch(() => []),
    fetchProducts().catch(() => []),
    fetchSupabaseBlogPosts().catch(() => []),
    fetchServiceReviews().catch(() => []),
  ]);

  const unarchived = allProducts.filter((p) => !p.isArchived);

  // Exact top 8 arrivals sorted by stockInDate
  const topArrivals = sortByStockDateDesc(
    unarchived.filter((p) => p.isNew)
  ).slice(0, 8);

  // Exact top 8 bestsellers sorted by stockInDate
  const topBestsellers = sortByStockDateDesc(
    unarchived.filter((p) => p.isTopSeller)
  ).slice(0, 8);

  // Top deals of the day
  const topDeals = unarchived
    .filter((p) => {
      const v = p.variants?.[0];
      return v?.prices?.mrp && v?.prices?.offer && v.prices.offer < v.prices.mrp;
    })
    .slice(0, 4);

  // Category preview samples for each homepage category
  const catSamples = ['saree', 'suit', 'dupatta', 'lehenga', 'under 999']
    .map((cat) => unarchived.find((p) => String(p.category || '').toLowerCase().trim() === cat))
    .filter(Boolean);

  const homeProductMap = new Map();
  [...topArrivals, ...topBestsellers, ...topDeals, ...catSamples].forEach((p) => {
    homeProductMap.set(p.id, p);
  });

  const cleanProducts = sanitizeCatalogProducts(Array.from(homeProductMap.values()));

  // Trim blog posts to card-only fields for the home page (only 4 are rendered, saves ~110KB)
  const trimmedBlogs = (blogs || []).slice(0, 4).map((b) => ({
    id: b.id,
    slug: b.slug,
    title: b.title,
    intro: b.intro || '',
    image: b.image || '',
    category: b.category || '',
    date: b.date || '',
    readTime: b.readTime || '',
  }));

  // Trim hero slides to needed fields
  const trimmedHeroSlides = (heroSlides || []).map((s) => ({
    type: s.type || '',
    image: s.image || '',
    video: s.video || '',
    title: s.title || '',
    subtitle: s.subtitle || '',
    link: s.link || '',
  }));

  // Generate structured reviews & AggregateRating schema for search engines & LLMs
  const reviewsJsonLd = generateReviewsJsonLd(reviews, siteUrl);

  return (
    <>
      {/* Preload Homepage LCP Hero Banner */}
      <link
        rel="preload"
        as="image"
        href="https://assets.weave365.com/assets/banner/homepage/hero-bright.avif"
        type="image/avif"
        fetchPriority="high"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(reviewsJsonLd) }}
      />
      <HomeRouteClient
        initialProducts={cleanProducts}
        initialHeroSlides={trimmedHeroSlides}
        initialBlogs={trimmedBlogs}
        initialReviews={reviews}
      />
      <nav
        aria-label="Featured Banarasi Silk Collections"
        style={{
          maxWidth: '1280px',
          margin: '0 auto',
          padding: '14px 20px',
          borderTop: '1px solid var(--border, var(--ink-soft))',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px 18px',
          fontSize: 'var(--text-sm)',
          color: 'var(--muted)',
        }}
      >
        <span style={{ fontWeight: 600, color: 'var(--ink)' }}>Explore Collections:</span>
        <a href="/katan-silk-sarees" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px' }}>Katan Silk Sarees</a>
        <a href="/organza-banarasi-sarees" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px' }}>Organza Banarasi Sarees</a>
        <a href="/pure-handloom-banarasi-silk-sarees" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px' }}>Pure Handloom Silk Sarees</a>
        <a href="/sarees" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px' }}>All Banarasi Sarees</a>
        <a href="/suits" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px' }}>Banarasi Suits</a>
        <a href="/wholesale" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px' }}>Wholesale Hub</a>
        <a href="/wholesale-banarasi-sarees" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px' }}>Manufacturer &amp; Export</a>
      </nav>
    </>
  );
}
