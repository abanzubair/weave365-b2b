import { siteUrl, storeConfig } from '../../src/config.js';
import { BUSINESS_FACTS } from '../../src/data/businessFacts.js';
import { getSeoMetadata } from '../../src/utils/seoHelper.js';
import WholesaleSareesClient from './WholesaleSareesClient.jsx';

export const revalidate = 3600;

export async function generateMetadata() {
  const title = 'Banarasi Saree Wholesale & Export (USD/GBP) | Weave 365';
  const description =
    'Direct Banarasi saree manufacturer, exporter & wholesale supplier from Varanasi clusters. MOQ 1 pc, B2B Trial Pack (4–5 sarees), USD/GBP/AED export & global shipping.';
  const canonical = `${siteUrl}/wholesale-banarasi-sarees`;
  const ogImage = `${siteUrl}/wholesale-banarasi-saree-hero.webp`;

  const defaultMeta = {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: storeConfig.name || 'Weave 365',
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

  return getSeoMetadata('/wholesale-banarasi-sarees', defaultMeta);
}

export default function WholesaleSareesRoute() {
  const businessSchema = {
    '@context': 'https://schema.org',
    '@type': 'WholesaleStore',
    name: BUSINESS_FACTS.brandName,
    legalName: BUSINESS_FACTS.legalName,
    description:
      'Premier B2B Banarasi saree manufacturer, global exporter, and wholesale supplier connecting businesses directly to master artisan weaving clusters in Varanasi.',
    url: `${siteUrl}/wholesale-banarasi-sarees`,
    image: `${siteUrl}${BUSINESS_FACTS.brandMedia.ogImage.path}`,
    telephone: BUSINESS_FACTS.contact.phone,
    email: BUSINESS_FACTS.contact.email,
    address: {
      '@type': 'PostalAddress',
      ...BUSINESS_FACTS.address,
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: BUSINESS_FACTS.geo.latitude,
      longitude: BUSINESS_FACTS.geo.longitude,
    },
    openingHoursSpecification: BUSINESS_FACTS.openingHoursSpecification,
    priceRange: BUSINESS_FACTS.payments.priceRange,
    currenciesAccepted: BUSINESS_FACTS.payments.currenciesAccepted,
    paymentAccepted: BUSINESS_FACTS.payments.paymentAccepted,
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
        name: 'Wholesale Sarees',
        item: `${siteUrl}/wholesale-banarasi-sarees`,
      },
    ],
  };

  return (
    <>
      <link
        rel="preload"
        as="image"
        type="image/avif"
        href="https://assets.weave365.com/assets/banner/wholesale/wholesale-sage-cream.avif"
        fetchPriority="high"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(businessSchema).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbSchema).replace(/</g, '\\u003c'),
        }}
      />
      <WholesaleSareesClient />
    </>
  );
}
