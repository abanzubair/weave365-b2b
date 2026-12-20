import { fetchProducts } from '../../src/productData.js';
import { getSeoMetadata } from '../../src/utils/seoHelper.js';
import { getTopProductForCatalogue } from '../../src/utils/sortProducts.js';
import { siteUrl } from '../../src/config.js';
import { isWholesaleProduct } from '../../src/utils/categoryHelpers.js';
import NewArrivalsClient from './NewArrivalsClient.jsx';

export const revalidate = 300;
export const runtime = 'edge';

export async function generateMetadata() {
  const products = (await fetchProducts().catch(() => [])).filter((p) => !isWholesaleProduct(p));
  const topProduct = getTopProductForCatalogue(products);
  const firstImage = topProduct?.images?.[0] || undefined;

  const defaultMeta = {
    title: 'New Arrivals: Latest Wholesale Banarasi Sarees & Suits | Weave 365',
    description:
      'Explore our latest collection of handwoven pure silk Banarasi sarees, suits, and fabrics direct from Varanasi weavers. Updated weekly with fresh designs.',
    alternates: { canonical: `${siteUrl}/new-arrivals` },
    firstImage,
    openGraph: {
      title: 'New Arrivals: Latest Wholesale Banarasi Sarees & Suits | Weave 365',
      description:
        'Explore our latest collection of handwoven pure silk Banarasi sarees, suits, and fabrics direct from Varanasi weavers. Updated weekly with fresh designs.',
      url: `${siteUrl}/new-arrivals`,
    },
  };

  return getSeoMetadata('/new-arrivals', defaultMeta);
}

export default async function NewArrivalsRoute() {
  const products = (await fetchProducts().catch(() => [])).filter((p) => !isWholesaleProduct(p));

  return <NewArrivalsClient initialProducts={products} />;
}
