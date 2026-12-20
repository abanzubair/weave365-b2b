import '../../../src/styles/wholesale.css';
import { permanentRedirect } from 'next/navigation';
import { siteUrl, storeConfig } from '../../../src/config.js';
import { BUSINESS_FACTS } from '../../../src/data/businessFacts.js';
import { queryWholesaleProducts, WHOLESALE_INDEX_THRESHOLD } from '../../../src/services/wholesaleRepository.js';
import {
  buildWholesaleAltText,
  getWholesaleProductCode,
} from '../../../src/utils/wholesaleHelpers.js';
import WholesaleCatalogClient from './WholesaleCatalogClient.jsx';

export const runtime = 'edge';
export const revalidate = 300;

const PAGE_SIZE = 24;

function getEdgeEnv() {
  try {
    return typeof process !== 'undefined' ? process.env : undefined;
  } catch {
    return undefined;
  }
}

function parseSearchParams(rawParams = {}) {
  const getVal = (key) => {
    const v = rawParams?.[key];
    return Array.isArray(v) ? String(v[0] || '') : String(v || '');
  };

  const q = getVal('q').trim();
  const fabric = getVal('fabric').trim();
  const sortRaw = getVal('sort').trim();
  const sort = ['newest', 'price_asc', 'price_desc'].includes(sortRaw) ? sortRaw : 'newest';
  const item = getVal('item').trim();
  const pageRaw = Number.parseInt(getVal('page'), 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  const hasFilterOrSortOrItem = Boolean(
    q || fabric || (sortRaw && sortRaw !== 'newest') || item
  );

  return { q, fabric, sort, item, page, hasFilterOrSortOrItem };
}

export async function generateMetadata({ searchParams }) {
  const resolvedParams = await searchParams;
  const { q, fabric, sort, page, hasFilterOrSortOrItem } = parseSearchParams(resolvedParams);

  let data = {
    total: 0,
    summary: { totalLots: 0, isIndexable: false },
  };
  try {
    data = await queryWholesaleProducts(
      { q, fabric, sort, page, pageSize: PAGE_SIZE },
      getEdgeEnv()
    );
  } catch (err) {
    console.warn('[WholesaleProductsPage] metadata query failed:', err?.message || err);
  }

  const totalLots = data?.summary?.totalLots ?? data?.total ?? 0;
  const totalPages = Math.max(1, data?.totalPages ?? Math.ceil(totalLots / PAGE_SIZE));
  const isOutOfRangePage = page > totalPages;
  const isThinContent = data?.summary?.isIndexable === false || totalLots < WHOLESALE_INDEX_THRESHOLD;
  const shouldIndex = !hasFilterOrSortOrItem && !isThinContent && !isOutOfRangePage;

  // Clean paginated URLs (?page=2, ?page=3) MUST have self-referencing canonicals when in range.
  // Out-of-range pagination and filtered/sorted/lightbox states canonicalize to base URL.
  const canonical =
    !hasFilterOrSortOrItem && !isOutOfRangePage && page > 1
      ? `${siteUrl}/wholesale/products?page=${page}`
      : `${siteUrl}/wholesale/products`;

  const baseTitle = 'Wholesale Banarasi Sarees & Ready Lots Catalog | Weave 365';
  const title = !hasFilterOrSortOrItem && !isOutOfRangePage && page > 1
    ? `Wholesale Banarasi Sarees Catalog — Page ${page} | Weave 365`
    : baseTitle;
  const description =
    'Browse authentic wholesale Banarasi sarees direct from Varanasi weavers. Transparent INR wholesale rates, fabric filters, MOQ details, and 1-tap WhatsApp inquiry.';
  const ogImage = 'https://assets.weave365.com/assets/wholesale/wholesale-og.jpg';

  return {
    title,
    description,
    alternates: { canonical },
    robots: shouldIndex
      ? { index: true, follow: true }
      : { index: false, follow: true },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: storeConfig.name || BUSINESS_FACTS.brandName,
      type: 'website',
      images: [{ url: ogImage, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function WholesaleProductsPage({ searchParams }) {
  const resolvedParams = await searchParams;
  const { q, fabric, sort, item, page, hasFilterOrSortOrItem } = parseSearchParams(resolvedParams);

  let result = {
    items: [],
    total: 0,
    page: 1,
    pageSize: PAGE_SIZE,
    totalPages: 1,
    facets: { fabrics: [] },
    summary: {
      totalLots: 0,
      minPrice: null,
      maxPrice: null,
      distinctFabrics: 0,
      moqSummary: null,
      latestRestockDate: null,
      isIndexable: false,
    },
  };

  try {
    const queried = await queryWholesaleProducts(
      { q, fabric, sort, page, pageSize: PAGE_SIZE },
      getEdgeEnv()
    );
    if (queried && typeof queried === 'object') {
      result = queried;
    }
  } catch (err) {
    console.warn('[WholesaleProductsPage] Failed to load wholesale products:', err?.message || err);
  }

  const totalPages = Math.max(1, result.totalPages || Math.ceil((result.total || 0) / PAGE_SIZE));
  if (result.total > 0 && page > totalPages && !hasFilterOrSortOrItem) {
    permanentRedirect(totalPages > 1 ? `/wholesale/products?page=${totalPages}` : '/wholesale/products');
  }

  const pageUrl =
    !hasFilterOrSortOrItem && page > 1
      ? `${siteUrl}/wholesale/products?page=${page}`
      : `${siteUrl}/wholesale/products`;

  // Clean ImageObject list for visible SSR cards (NO ItemList pointing at ?item=<code>!)
  const imageObjects = (result.items || [])
    .map((product) => {
      const primaryImage = Array.isArray(product?.images) && product.images[0]
        ? product.images[0]
        : product?.image || null;
      if (!primaryImage) return null;
      const code = getWholesaleProductCode(product);
      const caption = buildWholesaleAltText(product);
      return {
        '@type': 'ImageObject',
        contentUrl: primaryImage,
        name: product?.title || (code ? `Wholesale Lot ${code}` : 'Wholesale Banarasi Lot'),
        caption,
      };
    })
    .filter(Boolean);

  const collectionSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Wholesale Banarasi Sarees & Ready Lots',
    description:
      'Live wholesale catalog of Banarasi sarees with transparent INR rates and flexible MOQ.',
    url: pageUrl,
    ...(imageObjects.length > 0 ? { image: imageObjects } : {}),
  };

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
        name: 'Wholesale',
        item: `${siteUrl}/wholesale`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: 'Products',
        item: `${siteUrl}/wholesale/products`,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(collectionSchema).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbSchema).replace(/</g, '\\u003c'),
        }}
      />
      <WholesaleCatalogClient
        items={result.items || []}
        total={result.total || 0}
        page={result.page || page}
        pageSize={result.pageSize || PAGE_SIZE}
        totalPages={result.totalPages || 1}
        facets={result.facets || { fabrics: [] }}
        summary={result.summary || {}}
        initialQuery={q}
        initialFabric={fabric}
        initialSort={sort}
        initialItemCode={item}
      />
    </>
  );
}
