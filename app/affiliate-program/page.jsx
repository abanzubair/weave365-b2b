import { getSeoMetadata } from '../../src/utils/seoHelper.js';
import { siteUrl, storeConfig } from '../../src/config.js';
import AffiliateProgramClient from './AffiliateProgramClient.jsx';

export const revalidate = 3600;

const PAGE_TITLE = 'B2B Banarasi Saree Wholesale Affiliate Program | Weave 365';
const PAGE_DESCRIPTION =
  'Join the Weave 365 B2B Affiliate Programme. Refer boutiques, retailers, resellers & export buyers for Varanasi Banarasi sarees & suits and earn tiered payouts.';

export async function generateMetadata() {
  const defaultMeta = {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    alternates: { canonical: `${siteUrl}/affiliate-program` },
    openGraph: {
      title: PAGE_TITLE,
      description: PAGE_DESCRIPTION,
      url: `${siteUrl}/affiliate-program`,
    },
  };

  return getSeoMetadata('/affiliate-program', defaultMeta);
}

const affiliateFaqs = [
  {
    q: 'Who can join the Weave 365 B2B Affiliate Program?',
    a: 'Textile brokers, boutique sourcing consultants, B2B fashion educators, wholesale community admins, and trade networks who refer boutique owners, ethnic wear retailers, wholesalers, resellers, and international export buyers to Weave 365. Registration is ₹0 with no sales quotas.',
  },
  {
    q: 'How do the tiered B2B commission rates and high-volume bonus work?',
    a: 'All approved affiliates start at a 5.0% standard catalog rate on signup. Tier 1 (Reseller & Small Boutique Starter online catalog checkouts) earns 5%–7%; Tier 2 (Wholesale & Retail Store Bulk orders from ₹50,000 to ₹3,00,000) earns 3%–5%; and Tier 3 (Export, Private Label & Custom Weaving POs of ₹3,00,000+) earns 2%–3%. Top recurring partners generating over ₹5,00,000 in verified monthly referred GMV qualify for a +1%–2% High-Volume Partner Bonus, up to a 10% maximum cap.',
  },
  {
    q: 'How are referrals tracked across online checkouts and WhatsApp bulk inquiries?',
    a: 'When a prospective buyer clicks your approved ?ref=CODE link, a 30-day last-click attribution identifier is saved in their browser. Any online catalog checkout or WhatsApp bulk inquiry submitted during that 30-day window automatically attaches your Partner Ref code so the Varanasi sales desk attributes both web orders and high-value bulk POs to your account.',
  },
  {
    q: 'How long does partner approval take and how do I get my referral link?',
    a: 'Applications submitted through your account are reviewed by our Varanasi partner team within 24–48 business hours. Upon approval, your custom referral links and partner code are generated and unlocked inside your Account Affiliate Dashboard.',
  },
  {
    q: 'When do Pending commissions become Approved and get settled?',
    a: 'Commissions are calculated on the net product value after discounts and coupons, excluding GST, shipping, insurance, and customs charges. A Pending commission moves to Approved only after (1) full buyer payment verification, (2) delivery completion, and (3) expiry of the 7-day post-delivery inspection and defect-claim window. Approved balances are settled manually once a month between the 1st and 7th of the following month.',
  },
  {
    q: 'What is the minimum payout threshold and which payout methods are supported?',
    a: 'The minimum monthly settlement threshold is ₹2,000. If your approved balance is below ₹2,000 in a given cycle, it rolls over automatically to the next month until the threshold is met. Indian partners are paid via UPI, NEFT, IMPS, or RTGS, and international export affiliates receive payouts via SWIFT wire transfer or Wise.',
  },
  {
    q: 'What tax and KYC compliance is required for affiliate payouts?',
    a: 'Before payout release, partners must complete bank/UPI and PAN verification in their Affiliate Dashboard. Domestic payouts are subject to applicable TDS deductions under Section 194H of the Income Tax Act and GST invoicing rules where applicable.',
  },
  {
    q: 'How is the Affiliate Program different from Reselling or B2B Sourcing Partnership, and which orders are excluded?',
    a: 'Affiliate Partners earn 2%–10% tiered referral commissions by introducing B2B buyers without buying stock or managing orders, whereas Resellers/Dropshippers set their own retail margin on catalog orders and Sourcing Partners coordinate ongoing multi-weaver procurement. Self-referrals, cancelled orders, and verified defective returns are excluded from commission eligibility.',
  },
];

const affiliateSchema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebPage',
      '@id': `${siteUrl}/affiliate-program#webpage`,
      url: `${siteUrl}/affiliate-program`,
      name: PAGE_TITLE,
      description: PAGE_DESCRIPTION,
      isPartOf: {
        '@id': `${siteUrl}/#website`,
      },
      breadcrumb: {
        '@id': `${siteUrl}/affiliate-program#breadcrumb`,
      },
      publisher: {
        '@id': `${siteUrl}/#organization`,
      },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${siteUrl}/affiliate-program#breadcrumb`,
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
          name: 'Affiliate Program',
          item: `${siteUrl}/affiliate-program`,
        },
      ],
    },
    {
      '@type': 'FAQPage',
      '@id': `${siteUrl}/affiliate-program#faq`,
      mainEntity: affiliateFaqs.map((faq) => ({
        '@type': 'Question',
        name: faq.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.a,
        },
      })),
    },
    {
      '@type': 'Organization',
      '@id': `${siteUrl}/#organization`,
      name: storeConfig.name || 'Weave 365',
      legalName: storeConfig.companyName || 'Nexrize Ventures',
      url: siteUrl,
      logo: `${siteUrl}/favicon.png`,
      taxID: storeConfig.gstin || '09ADDPA8944K1ZA',
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Varanasi',
        addressRegion: 'Uttar Pradesh',
        addressCountry: 'IN',
      },
      contactPoint: {
        '@type': 'ContactPoint',
        telephone: `+91-${storeConfig.phone || '9919101369'}`,
        contactType: 'partner support',
        email: storeConfig.email || 'support@weave365.com',
      },
    },
  ],
};

export default function AffiliateProgramRoute() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(affiliateSchema).replace(/</g, '\\u003c'),
        }}
      />
      <AffiliateProgramClient />
    </>
  );
}
