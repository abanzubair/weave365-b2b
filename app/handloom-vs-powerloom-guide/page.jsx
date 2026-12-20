import { getSeoMetadata } from '../../src/utils/seoHelper.js';
import { siteUrl, storeConfig } from '../../src/config.js';
import WeaveComparisonClient from './WeaveComparisonClient.jsx';

export const revalidate = 3600;

export async function generateMetadata() {
  const title = 'Handloom vs Powerloom Saree: 5-Second Check | Weave 365';
  const description =
    '5-Second Reverse-Weave & Silk Mark Check to spot pure handloom vs semi-handloom vs powerloom Banarasi sarees. Compare real INR prices, zari floats & loom proof.';
  const defaultMeta = {
    title,
    description,
    alternates: { canonical: `${siteUrl}/handloom-vs-powerloom-guide` },
    openGraph: {
      title,
      description,
      url: `${siteUrl}/handloom-vs-powerloom-guide`,
    },
  };

  return getSeoMetadata('/handloom-vs-powerloom-guide', defaultMeta);
}

const comparisonGuideSchema = {
  '@context': 'https://schema.org',
  '@type': 'TechArticle',
  headline: 'Handloom vs Powerloom Saree: 5-Second Check',
  description:
    '5-Second Reverse-Weave & Silk Mark Check to spot pure handloom vs semi-handloom vs powerloom Banarasi sarees. Compare real INR prices, zari floats & loom proof.',
  author: {
    '@type': 'Organization',
    name: storeConfig.name || 'Weave 365',
  },
  publisher: {
    '@type': 'Organization',
    name: storeConfig.name || 'Weave 365',
    url: siteUrl,
  },
};

export default function HandloomVsPowerloomRoute() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(comparisonGuideSchema).replace(/</g, '\\u003c'),
        }}
      />
      <WeaveComparisonClient />
    </>
  );
}
