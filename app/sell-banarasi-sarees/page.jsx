import { Suspense } from 'react';
import SellerPageClient from './SellerPageClient.jsx';
import { siteUrl } from '../../src/config.js';
import { getSeoMetadata } from '../../src/utils/seoHelper.js';

export const revalidate = 3600;

export async function generateMetadata() {
  const metaTitle = 'Sell Banarasi Sarees — Varanasi Weavers & Clusters | Weave 365';
  const metaDescription =
    'Varanasi weavers, master weavers, artisans, clusters & societies: sell Banarasi sarees direct — ₹0 fee, 2-day payout, no RTO, 25+ countries buyers. Join free.';

  const defaultMeta = {
    title: metaTitle,
    description: metaDescription,
    keywords: [
      'sell banarasi sarees online',
      'varanasi weavers supplier platform',
      'master weavers banarasi sarees',
      'varanasi weaving clusters',
      'handloom co-operative society varanasi',
      'sell banarasi suits direct',
      'zero commission saree selling weave 365',
    ],
    alternates: { canonical: `${siteUrl}/sell-banarasi-sarees` },
    openGraph: {
      title: metaTitle,
      description: metaDescription,
      url: `${siteUrl}/sell-banarasi-sarees`,
      siteName: 'Weave 365',
      type: 'website',
      images: [
        {
          url: 'https://assets.weave365.com/assets/banner/sellersHero.webp',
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
      images: ['https://assets.weave365.com/assets/banner/sellersHero.webp'],
    },
  };

  return getSeoMetadata('/sell-banarasi-sarees', defaultMeta);
}

// Structured Data: FAQPage Schema (All 15 FAQs for Google Rich Accordion Snippets & AEO)
const sellerFaqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'Kya registration free hai?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Haan. Weave 365 par Seller registration bilkul free hai. Koi monthly ya yearly fee nahi hai.',
      },
    },
    {
      '@type': 'Question',
      name: 'Kya mujhe apni poori collection Weave 365 par list karni hogi?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Nahi. Aapko apni poori collection list karne ki zaroorat nahi hai. Aap apne selected products hi Weave 365 par list kar sakte hain. Aap product ki photo aur details share kar dijiye. Baaki listing ka kaam hum kar lenge. Jitna product available hoga, utna hi aap sell kar sakte hain.',
      },
    },
    {
      '@type': 'Question',
      name: 'Kya main saree ke saath suit, lehenga and dupatta bhi list kar sakta hoon?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Haan. Aap Banarasi Sarees ke saath Suits, Dupattas aur Lehengas bhi list kar sakte hain. Aap jo products sell karna chahte hain, unki photo aur details share karna hoga.',
      },
    },
    {
      '@type': 'Question',
      name: 'Kya meri collection online catalog mein show hogi?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Haan. Aapke approved products Weave 365 ke online catalog mein show kiye jayenge. Aapko extra listing ya product promotion fee dene ki zaroorat nahi hai. Marketplace ki tarah apne products ko upar dikhane ke liye alag se paid promotion karna nahi padega. Aap product ki photos aur details share kijiye. Hum unhe catalog mein add karke customers ke liye available karenge. Aapka fayda: Aap apne products ko bina extra promotion fee ke India aur worldwide customers tak pahucha sakte hain. Agar aapke product ki price competitive hogi, to customers ke order aane ke chances bhi zyada honge. Weave 365 website customer demand aur price ke basis par products ko automatically promote karegi — iske liye aapko koi extra promotion fee nahi deni hogi.',
      },
    },
    {
      '@type': 'Question',
      name: 'Kya mujhe marketplace ki tarah customer returns manage karne padenge?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Nahi. Customer return, cancellation ka kaam Weave 365 handle karega. Aapko sirf product ki quality check karke jo photo diya hai wahi product hamare warehouse tak bhejna hai. Product mein koi quality problem ya galat product ho, to uske liye alag claim process rahega.',
      },
    },
    {
      '@type': 'Question',
      name: 'NDR aur RTO ka kya hoga?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'NDR ke liye aap zimmedaar nahi honge. RTO ke rules order process karne se pehle clear kar diye jayenge. Aapko order lene se pehle saari terms aur zimmedari clearly bata di jayegi.',
      },
    },
    {
      '@type': 'Question',
      name: 'GST ka kya hoga?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'GST ka rule aapke business aur order ke hisaab se rahega. Weave 365 applicable transaction ka GST invoice provide karega. Aapke customer ko sale par GST ki zimmedari aapke business par ho sakti hai, jo aapke GST registration aur business setup par depend karegi.',
      },
    },
    {
      '@type': 'Question',
      name: 'Kya main apna existing business bhi continue kar sakta hoon?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Haan. Aap apna existing business jaise chal raha hai waise hi continue kar sakte hain. Weave 365 ko aap extra business line ki tarah use kar sakte hain.',
      },
    },
    {
      '@type': 'Question',
      name: 'Weave 365 par sell karna marketplace se kaise alag hai?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Weave 365 par seller ko sirf product list karke competition mein nahi chhod diya jata. Aapke approved products ko Weave 365 ke catalog mein customers ke liye available kiya jata hai. Aapko monthly fee ya paid promotion ke bina apne products showcase karne ka option milta hai. Aapka kaam product ki quality aur availability maintain karna hai. Baaki sales aur fulfilment ka process Weave 365 handle karta hai.',
      },
    },
    {
      '@type': 'Question',
      name: 'Mujhe apne products Weave 365 ke through hi kyun sell karne chahiye?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Kyuki aapko apna alag online store banane aur customers lane ka poora burden nahi lena padta. Aap apne Banarasi products Weave 365 par list kijiye aur naye customers tak pahunchiye. Aap product ki quality check karke hamare warehouse tak product bhejiye; sales aur fulfilment Weave 365 handle karega. Isse aap apna existing business bhi continue kar sakte hain aur Weave 365 ko ek additional sales channel ke roop mein use kar sakte hain.',
      },
    },
    {
      '@type': 'Question',
      name: 'Payment kab aur kaise milega?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Order successfully deliver hone ke 2 din baad aapka payment directly aapke bank account mein clear kar diya jata hai. Koi hidden marketplace deduction ya 60-din ka credit cycle nahi hota.',
      },
    },
    {
      '@type': 'Question',
      name: 'Varanasi mein Weave 365 ka office ya warehouse kahan hai? Kya main milkar baat kar sakta hoon?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Haan. Weave 365 (Nexrize Ventures) ka registered office aur operations hub Varanasi (Chhattatale, Govindpura, Chowk, Varanasi, Uttar Pradesh) mein hi hai. Aap onboarding ya sample discussion ke liye +91 9919101369 par WhatsApp ya call karke appointment fix kar sakte hain.',
      },
    },
    {
      '@type': 'Question',
      name: 'Kya chhote bunkar, master weavers ya weaving co-operatives bhi join kar sakte hain?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Bilkul. Chahe aap individual weaver/bunkar hon, master weaver (karkhanedar) hon, Madanpura, Lohta, Jaitpura ya Lallapura ka weaving cluster hon, ya registered handloom co-operative society — aap apni ready collection ya custom weaving capability ke saath free register kar sakte hain.',
      },
    },
    {
      '@type': 'Question',
      name: 'Kya sirf pure handloom accept hota hai ya semi-handloom aur powerloom Banarasi bhi?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Weave 365 par pure handloom (Katan Silk, Kadhwa, Meenakari, Organza, Khaddi Georgette) ke saath-saath high-quality semi-handloom aur powerloom Banarasi sarees, suits, dupattas aur lehengas bhi accept kiye jaate hain — bas fabric aur weave ki sahi jaankari (accurate disclosure) zaroori hoti hai.',
      },
    },
    {
      '@type': 'Question',
      name: 'Kya bina GST registration ke chhote weavers ya bunkar join kar sakte hain?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Haan. Agar aapke paas abhi GST registration nahi hai, to bhi aap free register kar sakte hain — signup form mein GST wale sawal par "No" select kijiye. Hamari Varanasi team aapko applicable billing aur onboarding terms par guide kar degi.',
      },
    },
  ],
};

// Structured Data: HowTo Schema (6-Step Registration & Fulfilment Workflow)
const sellerHowToSchema = {
  '@context': 'https://schema.org',
  '@type': 'HowTo',
  name: 'How to Sell Banarasi Sarees and Suits on Weave 365',
  description: 'A 6-step guide for Varanasi weavers and suppliers from joining Weave 365 to direct bank payment without marketplace friction.',
  step: [
    {
      '@type': 'HowToStep',
      position: 1,
      name: 'Register Your Business',
      text: 'Apna naam, business details, location aur collection information submit kijiye.',
    },
    {
      '@type': 'HowToStep',
      position: 2,
      name: 'Share Your Collection',
      text: 'Banarasi sarees, suits, lehengas, dupattas ya other Varanasi textile collections ke photos, specifications aur pricing details share kijiye.',
    },
    {
      '@type': 'HowToStep',
      position: 3,
      name: 'Collection Verification',
      text: 'Our team product details, quality information aur sourcing credentials review karta hai.',
    },
    {
      '@type': 'HowToStep',
      position: 4,
      name: 'Professional Cataloging',
      text: 'Approved products ko Weave 365 ki website par India aur International buyers ke liye professionally present kiya jata hai.',
    },
    {
      '@type': 'HowToStep',
      position: 5,
      name: 'Buyer Discovery',
      text: 'Wholesalers, boutiques, retailers, resellers, exporters aur other business buyers aapki available collection discover kar sakte hain.',
    },
    {
      '@type': 'HowToStep',
      position: 6,
      name: 'Order & Fulfilment',
      text: 'Approved commercial terms ke according order process, successfully delivery ke 2 din baad payment kiye jaate hain.',
    },
  ],
};

// Structured Data: BreadcrumbList Schema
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

// Structured Data: Service Schema (Varanasi Weaver & Supplier Onboarding)
const sellerServiceSchema = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Weave 365 Varanasi Banarasi Saree & Suit Weaver Supplier Network',
  description:
    'Direct B2B & B2C Banarasi saree, suit, lehenga, dupatta, and fabric supplier onboarding, free cataloging, and fulfilment connecting Varanasi weaving clusters (Madanpura, Pilikothi, Bajardiha, Lallapura, Lohta, Alaipura, Jaitpura, Badi Bazar, Nati Imli, Bunkar Colony, Kotwa, Ramnagar, Sarai Mohana, Cholapur, Chiraigaon) to verified buyers across India & 25+ countries.',
  url: `${siteUrl}/sell-banarasi-sarees`,
  serviceType: 'B2B & B2C Banarasi Saree Supplier Onboarding and Fulfilment',
  provider: {
    '@id': `${siteUrl}/#organization`,
  },
  areaServed: [
    {
      '@type': 'City',
      name: 'Varanasi',
    },
    {
      '@type': 'AdministrativeArea',
      name: 'Uttar Pradesh',
    },
    {
      '@type': 'Country',
      name: 'India',
    },
  ],
  audience: {
    '@type': 'BusinessAudience',
    audienceType:
      'Varanasi Weavers, Master Weavers, Artisans, Weaving Clusters, Bunkars, Handloom Co-operative Societies, Banarasi Saree Manufacturers',
  },
  hasOfferCatalog: {
    '@type': 'OfferCatalog',
    name: 'Varanasi Supplier Categories on Weave 365',
    itemListElement: [
      { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Banarasi Sarees (Katan Silk, Khaddi Georgette, Kora Organza, Tissue, Tanchoi, Jangla, Kadwa, Rangkat, Shikargah, Meenakari)' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Banarasi Suits & Dress Materials' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Banarasi Bridal Lehengas' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Silk Dupattas & Stoles' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Banarasi, Mashru & Running Fabrics' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Custom Loom & Bulk Weaving' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'GI-Tagged & Private Label Supply' } },
    ],
  },
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'INR',
    description:
      'Free seller registration with no monthly subscription and 2-day post-delivery payout.',
  },
};

export default function SellBanarasiSareesRoute() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(sellerFaqSchema).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(sellerHowToSchema).replace(/</g, '\\u003c'),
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
      <Suspense fallback={null}>
        <SellerPageClient />
      </Suspense>
    </>
  );
}
