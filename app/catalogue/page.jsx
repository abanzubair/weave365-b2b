import { redirect } from 'next/navigation';
import { fetchProducts, fetchConfigOptions } from '../../src/productData.js';
import { getSeoMetadata } from '../../src/utils/seoHelper.js';
import { getTopProductForCategory, getTopProductForCatalogue, sortByStockDateDesc, shuffleProducts } from '../../src/utils/sortProducts.js';
import { siteUrl, getCategorySlug } from '../../src/config.js';
import { getOptimizedImageUrl, getImageSrcSet } from '../../src/utils/imageOptimizer.js';
import { sanitizeCatalogProducts } from '../../src/utils/catalogSanitizer.js';
import CatalogueClient from './CatalogueClient.jsx';

export const revalidate = 300;
export const runtime = 'edge';

export async function generateMetadata({ searchParams }) {
  const resolvedSearchParams = await searchParams;
  const search = resolvedSearchParams?.search;
  const category = resolvedSearchParams?.category;
  const fabric = resolvedSearchParams?.fabric;

  let title = 'Wholesale Saree & Suit Catalogue | Weave 365';
  let description = 'Browse our live Banarasi saree and suit wholesale catalogue. Sourced directly from Varanasi weavers for boutiques and retailers.';
  let canonical = '/catalogue';

  if (search) {
    title = `Wholesale Banarasi Sarees matching "${search}" | Weave 365`;
    description = `Explore wholesale Banarasi sarees matching "${search}" at direct-from-weaver wholesale prices with flexible MOQ for resellers and boutiques.`;
    canonical = `/catalogue?search=${encodeURIComponent(search)}`;
  } else if (category && category !== 'all' && category !== 'All') {
    const catSlug = getCategorySlug(category);
    const prettyCategory = category.charAt(0).toUpperCase() + category.slice(1);
    title = `Wholesale Banarasi ${prettyCategory} Collection | Weave 365`;
    description = `Shop premium wholesale Banarasi ${prettyCategory} direct from Varanasi weavers. High quality, flexible MOQ, and worldwide delivery for resellers.`;
    canonical = `/${catSlug}`;
  } else if (fabric && fabric !== 'all' && fabric !== 'All') {
    const prettyFabric = fabric.charAt(0).toUpperCase() + fabric.slice(1);
    title = `Pure ${prettyFabric} Silk Banarasi Sarees Wholesale | Weave 365`;
    description = `Discover handwoven pure ${prettyFabric} Banarasi sarees at wholesale prices. Certified quality checks and worldwide shipping for boutique owners.`;
    canonical = `/catalogue?fabric=${encodeURIComponent(fabric)}`;
  }

  const products = await fetchProducts().catch(() => []);
  let topProduct = null;
  if (category && category !== 'all' && category !== 'All') {
    topProduct = getTopProductForCategory(products, category);
  } else if (fabric && fabric !== 'all' && fabric !== 'All') {
    const activeProducts = products.filter(
      (p) => !p.isArchived && String(p.fabric || '').toLowerCase() === fabric.toLowerCase()
    );
    topProduct = sortByStockDateDesc(activeProducts)[0] || null;
  } else {
    topProduct = getTopProductForCatalogue(products);
  }
  const firstImage = topProduct?.images?.[0] || undefined;

  const defaultMeta = {
    title,
    description,
    alternates: { canonical: `${siteUrl}${canonical}` },
    firstImage,
    openGraph: {
      title,
      description,
      url: `${siteUrl}${canonical}`,
    },
  };

  return getSeoMetadata(canonical, defaultMeta);
}

export default async function CataloguePage({ searchParams }) {
  const resolvedSearchParams = await searchParams;
  const category = resolvedSearchParams?.category;

  if (category && category.toLowerCase() !== 'all') {
    const slug = getCategorySlug(category);
    if (slug) {
      const remainingParams = new URLSearchParams();
      for (const [key, val] of Object.entries(resolvedSearchParams)) {
        if (key !== 'category' && val) {
          remainingParams.set(key, val);
        }
      }
      const q = remainingParams.toString();
      redirect(`/${slug}${q ? `?${q}` : ''}`);
    }
  }

  const [products, configOptions] = await Promise.all([
    fetchProducts().catch(() => []),
    fetchConfigOptions().catch(() => null),
  ]);

  const cleanProducts = sanitizeCatalogProducts(products);
  const initialShuffleSeed = Math.floor(Math.random() * 0xffffffff);
  const firstProduct = shuffleProducts(cleanProducts, initialShuffleSeed)[0] || cleanProducts[0] || null;
  const firstImage = firstProduct?.images?.[0] || null;

  return (
    <>
      <link rel="preconnect" href="https://assets.weave365.com" crossOrigin="" />
      {firstImage && (
        <link
          rel="preload"
          as="image"
          href={getOptimizedImageUrl(firstImage, 'card')}
          imageSrcSet={getImageSrcSet(firstImage, ['thumbnail', 'card', 'listing'])}
          imageSizes="(max-width: 640px) 130px, (max-width: 1024px) 280px, 320px"
          fetchPriority="high"
        />
      )}
      <CatalogueClient
        initialProducts={cleanProducts}
        initialConfigOptions={configOptions}
        initialShuffleSeed={initialShuffleSeed}
      />
    </>
  );
}
