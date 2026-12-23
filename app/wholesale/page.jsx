import '../../src/styles/wholesale.css';
import { siteUrl, storeConfig } from '../../src/config.js';
import { BUSINESS_FACTS } from '../../src/data/businessFacts.js';
import { fetchVerifiedWholesaleReviews, getWholesaleLandingData } from '../../src/services/wholesaleRepository.js';
import {
  buildWholesaleAltText,
  formatWholesaleInr,
  getWholesaleProductCode,
} from '../../src/utils/wholesaleHelpers.js';
import WholesaleLandingClient from './WholesaleLandingClient.jsx';

export const runtime = 'edge';
export const revalidate = 300;

function getEdgeEnv() {
  try {
    return typeof process !== 'undefined' ? process.env : undefined;
  } catch {
    return undefined;
  }
}

async function loadLandingData() {
  const fallback = {
    latestLots: [],
    featuredLots: [],
    fabricRails: [],
    summary: {
      totalLots: 0,
      minPrice: null,
      maxPrice: null,
      distinctFabrics: 0,
      moqSummary: null,
      latestRestockDate: null,
      isIndexable: false,
    },
    total: 0,
  };

  try {
    const result = await getWholesaleLandingData(getEdgeEnv());
    if (result && typeof result === 'object') {
      return result;
    }
  } catch (err) {
    console.warn('[WholesaleLandingPage] Failed to load landing data:', err?.message || err);
  }
  return fallback;
}

export async function generateMetadata() {
  const landingData = await loadLandingData();
  const minPrice = Number(landingData?.summary?.minPrice);
  const hasMinPrice = Number.isFinite(minPrice) && minPrice > 0;
  const priceTag = hasMinPrice ? `from ${formatWholesaleInr(minPrice)}` : '';

  const title = hasMinPrice
    ? `Wholesale Banarasi Sarees ${priceTag} | Weave 365`
    : 'Wholesale Banarasi Sarees & Ready Stock | Weave 365';
  const description = hasMinPrice
    ? `Varanasi wholesale Banarasi sarees with real INR rates (${priceTag}). Mix ${BUSINESS_FACTS.moq.starterTrialPack} trial pack, ${BUSINESS_FACTS.qualityControl.label}, GST invoice & ${BUSINESS_FACTS.fulfillment.handlingLabel.toLowerCase()} dispatch.`
    : `Varanasi wholesale Banarasi sarees with transparent INR rates, ${BUSINESS_FACTS.moq.starterTrialPack} starter trial pack, ${BUSINESS_FACTS.qualityControl.label}, GST invoice & ${BUSINESS_FACTS.fulfillment.handlingLabel.toLowerCase()} dispatch.`;

  const canonical = `${siteUrl}/wholesale`;
  const ogImage = 'https://assets.weave365.com/assets/wholesale/wholesale-og.jpg';

  return {
    title,
    description,
    alternates: { canonical },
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

export default async function WholesaleLandingPage() {
  const [landingData, reviews] = await Promise.all([
    loadLandingData(),
    fetchVerifiedWholesaleReviews(getEdgeEnv(), 4).catch(() => []),
  ]);

  const seenCodes = new Set();
  const uniqueLots = [];
  const collect = (arr) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      const key = getWholesaleProductCode(item) || String(item?.id || '');
      if (!key || seenCodes.has(key)) continue;
      seenCodes.add(key);
      uniqueLots.push(item);
    }
  };
  collect(landingData.latestLots);
  collect(landingData.featuredLots);
  for (const rail of landingData.fabricRails || []) {
    collect(rail?.items || rail?.products);
  }

  const businessSchema = {
    '@context': 'https://schema.org',
    '@type': 'WholesaleStore',
    '@id': `${siteUrl}/wholesale#wholesale-store`,
    name: `${BUSINESS_FACTS.brandName} Wholesale`,
    legalName: BUSINESS_FACTS.legalName,
    description:
      'Varanasi-based B2B wholesale supplier offering Banarasi sarees with transparent INR pricing, flexible MOQ, 5-point QC, and GST invoicing.',
    url: `${siteUrl}/wholesale`,
    image: 'https://assets.weave365.com/assets/wholesale/wholesale-og.jpg',
    telephone: BUSINESS_FACTS.contact.phone,
    email: BUSINESS_FACTS.contact.salesEmail || BUSINESS_FACTS.contact.email,
    parentOrganization: {
      '@id': `${siteUrl}/#organization`,
    },
    address: {
      '@type': 'PostalAddress',
      ...BUSINESS_FACTS.address,
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: BUSINESS_FACTS.geo.latitude,
      longitude: BUSINESS_FACTS.geo.longitude,
    },
    areaServed: ['IN', 'US', 'GB', 'AE', 'CA', 'AU', 'SG', 'MY'],
    openingHoursSpecification: BUSINESS_FACTS.openingHoursSpecification,
    priceRange: BUSINESS_FACTS.payments.priceRange,
    currenciesAccepted: BUSINESS_FACTS.payments.currenciesAccepted,
    paymentAccepted: BUSINESS_FACTS.payments.paymentAccepted,
  };

  const imageObjects = uniqueLots
    .filter((p) => p?.cover || p?.images?.[0])
    .slice(0, 12)
    .map((p) => ({
      '@type': 'ImageObject',
      contentUrl: p.cover || p.images[0],
      name: String(p.title || getWholesaleProductCode(p)).trim(),
      caption: buildWholesaleAltText(p),
    }));

  const itemListSchema = imageObjects.length > 0
    ? {
        '@type': 'ItemList',
        name: 'Latest Wholesale Banarasi Saree Designs',
        numberOfItems: imageObjects.length,
        itemListElement: imageObjects.map((imgObj, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          item: imgObj,
        })),
      }
    : null;

  const collectionSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${siteUrl}/wholesale#webpage`,
    url: `${siteUrl}/wholesale`,
    name: 'Wholesale Banarasi Sarees & Ready Stock',
    isPartOf: {
      '@id': `${siteUrl}/#website`,
    },
    about: {
      '@id': `${siteUrl}/wholesale#wholesale-store`,
    },
    ...(itemListSchema ? { mainEntity: itemListSchema } : {}),
    ...(imageObjects.length > 0 ? { hasPart: imageObjects } : {}),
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
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(businessSchema).replace(/</g, '\\u003c'),
        }}
      />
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
      <WholesaleLandingClient
        latestLots={landingData.latestLots || []}
        featuredLots={landingData.featuredLots || []}
        fabricRails={landingData.fabricRails || []}
        rateMatrix={landingData.rateMatrix || []}
        summary={landingData.summary || {}}
        total={landingData.total || 0}
        reviews={Array.isArray(reviews) ? reviews : []}
      />
    </>
  );
}
