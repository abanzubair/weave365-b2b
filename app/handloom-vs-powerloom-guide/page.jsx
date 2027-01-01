import { getSeoMetadata } from '../../src/utils/seoHelper.js';
import { siteUrl, storeConfig } from '../../src/config.js';
import WeaveComparisonClient from './WeaveComparisonClient.jsx';

export const revalidate = 3600;

export async function generateMetadata() {
  const title = 'Handloom vs Powerloom Banarasi Saree (5 Tests) | Weave 365';
  const description =
    'Spot handloom vs semi-handloom vs powerloom Banarasi sarees in 5 seconds: reverse-weave float test, Silk Mark QR check, burn test & live INR prices.';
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
  headline: 'Handloom vs Powerloom Banarasi Saree: 5 Tests to Tell Them Apart',
  description:
    'Spot handloom vs semi-handloom vs powerloom Banarasi sarees in 5 seconds: reverse-weave float test, Silk Mark QR check, burn test & live INR prices.',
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
