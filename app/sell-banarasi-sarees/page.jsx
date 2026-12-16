import { Suspense } from 'react';
import SellerPageClient from './SellerPageClient.jsx';
import { siteUrl } from '../../src/config.js';
import { getSeoMetadata } from '../../src/utils/seoHelper.js';
import { SUPPLIER_FAQS_EN } from '../../src/data/supplierPageContent.js';

export const revalidate = 3600;

const HERO_BANNER_URL = 'https://assets.weave365.com/assets/banner/sellersHero.webp';

export async function generateMetadata() {
  const metaTitle = 'Sell Banarasi Sarees Online — Varanasi Weavers & Suppliers | Weave 365';
  const metaDescription =
    'Varanasi weavers, master weavers (karkhanedars), clusters & manufacturers: sell Banarasi sarees & suits direct — ₹0 fee, 2-day bank payout, zero RTO, 25+ countries buyers.';

  const defaultMeta = {
    title: metaTitle,
    description: metaDescription,
    keywords: [
      'sell banarasi sarees online',
      'become a banarasi saree supplier',
      'varanasi weavers supplier platform',
      'master weavers banarasi sarees',
      'varanasi weaving clusters',
      'handloom co-operative society varanasi',
      'sell banarasi suits direct',
      'zero commission saree selling weave 365',
    ],
    alternates: {
      canonical: `${siteUrl}/sell-banarasi-sarees`,
      languages: {
        'en-IN': `${siteUrl}/sell-banarasi-sarees`,
        'hi-IN': `${siteUrl}/hi/sell-banarasi-sarees`,
        'x-default': `${siteUrl}/sell-banarasi-sarees`,
      },
    },
    openGraph: {
      title: metaTitle,
      description: metaDescription,
      url: `${siteUrl}/sell-banarasi-sarees`,
      siteName: 'Weave 365',
      type: 'website',
      locale: 'en_IN',
      images: [
        {
          url: HERO_BANNER_URL,
          width: 1200,
          height: 630,
          alt: 'Sell Banarasi Sarees Direct — Weave 365 Varanasi Weavers, Artisans & Clusters Program',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: metaTitle,
      description: metaDescription,
      images: [HERO_BANNER_URL],
    },
  };

  return getSeoMetadata('/sell-banarasi-sarees', defaultMeta);
}

// Structured Data: FAQPage Schema (All 15 FAQs matching visible English page verbatim)
const sellerFaqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  inLanguage: 'en-IN',
  mainEntity: SUPPLIER_FAQS_EN.map((faq) => ({
    '@type': 'Question',
    name: faq.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: faq.a,
    },
  })),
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
      name: 'Sell Banarasi Sarees',
      item: `${siteUrl}/sell-banarasi-sarees`,
    },
  ],
};

const sellerServiceSchema = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  inLanguage: 'en-IN',
  name: 'Weave 365 Varanasi Banarasi Saree & Suit Weaver Supplier Network',
  description:
    'Direct B2B & B2C Banarasi saree, suit, lehenga, dupatta, and fabric supplier onboarding, free WhatsApp cataloging, and fulfilment connecting Varanasi weaving clusters (Madanpura, Pilikothi, Bajardiha, Lallapura, Lohta, Alaipura, Jaitpura, Badi Bazar, Nati Imli, Bunkar Colony, Kotwa, Ramnagar, Sarai Mohana, Cholapur, Chiraigaon, Mubarakpur, and Mau) to verified buyers across India & 25+ countries with 2-day post-delivery direct bank payout.',
  url: `${siteUrl}/sell-banarasi-sarees`,
  serviceType: 'B2B & B2C Banarasi Saree Supplier Onboarding and Fulfilment',
  provider: {
    '@id': `${siteUrl}/#organization`,
  },
  areaServed: [
    { '@type': 'City', name: 'Varanasi' },
    { '@type': 'AdministrativeArea', name: 'Uttar Pradesh' },
    { '@type': 'Country', name: 'India' },
  ],
  audience: {
    '@type': 'BusinessAudience',
    audienceType:
      'Varanasi Weavers, Master Weavers (Karkhanedars), Artisans, Weaving Clusters, Bunkars, Handloom Co-operative Societies, Banarasi Saree Manufacturers',
  },
  hasOfferCatalog: {
    '@type': 'OfferCatalog',
    name: 'Varanasi Supplier Categories on Weave 365',
    itemListElement: [
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: 'Banarasi Sarees (Katan Silk, Khaddi Georgette, Kora Organza, Tissue, Tanchoi, Jangla, Kadhwa, Rangkat, Shikargah, Meenakari)',
        },
      },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Banarasi Suits & Dress Materials' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Banarasi Bridal Lehengas' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Silk Dupattas & Stoles' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Banarasi, Mashru & Running Fabrics' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Custom Loom & Bulk Weaving' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'GI-Tagged & Private Label Supply' } },
    ],
  },
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'INR',
    description: 'Free supplier registration with zero monthly subscription and 2-day post-delivery direct bank payout.',
  },
};

const varanasiHubSchema = {
  '@context': 'https://schema.org',
  '@type': 'LocalBusiness',
  '@id': `${siteUrl}/#varanasi-hub`,
  name: 'Weave 365 — Varanasi Supplier Hub (Nexrize Ventures)',
  image: HERO_BANNER_URL,
  url: `${siteUrl}/sell-banarasi-sarees`,
  telephone: '+91-9919101369',
  email: 'support@weave365.com',
  parentOrganization: {
    '@id': `${siteUrl}/#organization`,
  },
  address: {
    '@type': 'PostalAddress',
    streetAddress: 'Chhattatale, Govindpura, Chowk',
    addressLocality: 'Varanasi',
    addressRegion: 'Uttar Pradesh',
    postalCode: '221001',
    addressCountry: 'IN',
  },
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      opens: '10:00',
      closes: '19:00',
    },
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Sunday'],
      opens: '10:00',
      closes: '14:00',
    },
  ],
};

export default function SellBanarasiSareesRoute() {
  return (
    <>
      <link rel="preload" as="image" href={HERO_BANNER_URL} fetchPriority="high" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(sellerFaqSchema).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbSchema).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(sellerServiceSchema).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(varanasiHubSchema).replace(/</g, '\\u003c'),
        }}
      />
      <Suspense fallback={null}>
        <SellerPageClient />
      </Suspense>
    </>
  );
}
