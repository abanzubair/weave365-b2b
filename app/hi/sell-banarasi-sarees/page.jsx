import { Suspense } from 'react';
import SellerPageHindiClient from './SellerPageHindiClient.jsx';
import { siteUrl } from '../../../src/config.js';
import { getSeoMetadata } from '../../../src/utils/seoHelper.js';
import { SUPPLIER_FAQS_HI } from '../../../src/data/supplierPageContent.js';

export const revalidate = 3600;

const HERO_BANNER_URL = 'https://assets.weave365.com/assets/banner/sellersHero.webp';

export async function generateMetadata() {
  const metaTitle = 'बनारसी साड़ी ऑनलाइन बेचें | वाराणसी बुनकर व सप्लायर बनें — Weave 365';
  const metaDescription =
    'वाराणसी के बुनकर, कारखानेदार, सोसाइटी और मैन्युफैक्चरर: Weave 365 पर बनारसी साड़ी और सूट ऑनलाइन बेचें — ₹0 फीस, डिलीवरी के 2 दिन बाद सीधा बैंक पेमेंट, ज़ीरो RTO, 25+ देशों के खरीदार।';

  const defaultMeta = {
    title: metaTitle,
    description: metaDescription,
    keywords: [
      'बनारसी साड़ी ऑनलाइन बेचें',
      'वाराणसी बुनकर सप्लायर',
      'बनारसी साड़ी सप्लायर बनें',
      'बनारसी साड़ी मैन्युफैक्चरर वाराणसी',
      'बनारसी सूट सप्लायर रजिस्ट्रेशन',
      'Weave 365 सप्लायर',
    ],
    alternates: {
      canonical: `${siteUrl}/hi/sell-banarasi-sarees`,
      languages: {
        'en-IN': `${siteUrl}/sell-banarasi-sarees`,
        'hi-IN': `${siteUrl}/hi/sell-banarasi-sarees`,
        'x-default': `${siteUrl}/sell-banarasi-sarees`,
      },
    },
    openGraph: {
      title: metaTitle,
      description: metaDescription,
      url: `${siteUrl}/hi/sell-banarasi-sarees`,
      siteName: 'Weave 365',
      type: 'website',
      locale: 'hi_IN',
      images: [
        {
          url: HERO_BANNER_URL,
          width: 1200,
          height: 630,
          alt: 'Weave 365 वाराणसी बुनकर और बनारसी साड़ी सप्लायर ऑनबोर्डिंग',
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

  return getSeoMetadata('/hi/sell-banarasi-sarees', defaultMeta);
}

const sellerFaqSchemaHi = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  inLanguage: 'hi-IN',
  mainEntity: SUPPLIER_FAQS_HI.map((faq) => ({
    '@type': 'Question',
    name: faq.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: faq.a,
    },
  })),
};

const breadcrumbSchemaHi = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'होम',
      item: siteUrl,
    },
    {
      '@type': 'ListItem',
      position: 2,
      name: 'बनारसी साड़ी सप्लायर बनें',
      item: `${siteUrl}/hi/sell-banarasi-sarees`,
    },
  ],
};

const sellerServiceSchemaHi = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  inLanguage: 'hi-IN',
  name: 'Weave 365 वाराणसी बनारसी साड़ी व सूट बुनकर सप्लायर नेटवर्क',
  description:
    'वाराणसी के बुनकरों, मास्टर वीवर्स (कारखानेदारों) और बनारसी साड़ी मैन्युफैक्चरर्स के लिए डायरेक्ट B2B और B2C प्लेटफॉर्म — मदनपुरा, पीलीकोठी, बजरडीहा, लल्लापुरा, लोहता, अलईपुरा, जैतपुरा, रामनगर और आसपास के क्लस्टर्स से फ्री कैटलॉगिंग और डिलीवरी के 2 दिन बाद सीधा बैंक पेमेंट।',
  url: `${siteUrl}/hi/sell-banarasi-sarees`,
  serviceType: 'B2B और B2C बनारसी साड़ी सप्लायर ऑनबोर्डिंग',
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
    audienceType: 'वाराणसी के बुनकर, मास्टर वीवर (कारखानेदार), हैंडलूम को-ऑपरेटिव सोसाइटी और बनारसी साड़ी मैन्युफैक्चरर्स',
  },
  hasOfferCatalog: {
    '@type': 'OfferCatalog',
    name: 'Weave 365 वाराणसी सप्लायर श्रेणियाँ',
    itemListElement: [
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'बनारसी साड़ियाँ (कतान सिल्क, खड्डी जॉर्जेट, कोरा ऑर्गेंज़ा, टिश्यू, तनचोई, जंगला, कड़वा, मीनाकारी)' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'बनारसी सूट और ड्रेस मटेरियल' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'बनारसी ब्राइडल लहंगे' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'सिल्क दुपट्टे और स्टोल' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'बनारसी, मशरू और रनिंग फैब्रिक' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'कस्टम लूम और बल्क बुनाई' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'GI-टैग्ड और प्राइवेट लेबल सप्लाई' } },
    ],
  },
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'INR',
    description: 'फ्री सप्लायर रजिस्ट्रेशन, ₹0 मासिक शुल्क और डिलीवरी के 2 दिन बाद सीधा बैंक पेमेंट।',
  },
};

const varanasiHubSchemaHi = {
  '@context': 'https://schema.org',
  '@type': 'LocalBusiness',
  '@id': `${siteUrl}/#varanasi-hub`,
  name: 'Weave 365 — वाराणसी सप्लायर हब (Nexrize Ventures)',
  image: HERO_BANNER_URL,
  url: `${siteUrl}/hi/sell-banarasi-sarees`,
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

export default function SellBanarasiSareesHindiRoute() {
  return (
    <div lang="hi">
      <link rel="preload" as="image" href={HERO_BANNER_URL} fetchPriority="high" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(sellerFaqSchemaHi).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbSchemaHi).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(sellerServiceSchemaHi).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(varanasiHubSchemaHi).replace(/</g, '\\u003c'),
        }}
      />
      <Suspense fallback={null}>
        <SellerPageHindiClient />
      </Suspense>
    </div>
  );
}
