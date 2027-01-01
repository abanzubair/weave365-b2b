import { notFound } from 'next/navigation';
import { siteUrl, storeConfig } from '../../../src/config.js';
import { blogPosts } from '../../../src/data/blogPosts.js';
import { fetchSupabaseBlogPosts } from '../../../src/productData.js';
import { getSeoMetadata } from '../../../src/utils/seoHelper.js';
import BlogPostClient from './BlogPostClient.jsx';

export const revalidate = 3600;

function mergeBlogPosts(dbPosts = [], staticPosts = []) {
  const mergedMap = new Map();
  (staticPosts || []).forEach((post) => {
    if (post?.slug) mergedMap.set(post.slug, post);
  });
  (dbPosts || []).forEach((post) => {
    if (post?.slug) mergedMap.set(post.slug, post);
  });
  return Array.from(mergedMap.values());
}

function toValidIsoDate(val) {
  if (!val) return undefined;
  try {
    const d = val instanceof Date ? val : new Date(val);
    if (!isNaN(d.getTime())) return d.toISOString();
  } catch {}
  return undefined;
}

function isGenericBrandAuthor(authorName) {
  const normalized = String(authorName || '').trim().toLowerCase();
  if (!normalized) return true;
  return (
    normalized.includes('weave 365') ||
    normalized.includes('weave365') ||
    normalized.includes('editorial') ||
    normalized.includes('team') ||
    normalized.includes('staff') ||
    normalized.includes('admin') ||
    normalized.includes('desk') ||
    normalized.includes('studio') ||
    normalized.includes('official')
  );
}

export async function generateMetadata({ params }) {
  const resolvedParams = await params;
  const slug = resolvedParams?.slug || '';
  const dbPosts = await fetchSupabaseBlogPosts().catch(() => []);
  const allPosts = mergeBlogPosts(dbPosts, blogPosts);
  const post = allPosts.find((p) => p.slug === slug);

  if (!post) {
    return { title: 'Blog Post | Weave 365' };
  }

  const canonicalUrl = `${siteUrl}/blog/${encodeURIComponent(slug)}`;
  const defaultMeta = {
    title: post.metaTitle || post.title,
    description: post.metaDescription || post.summary,
    alternates: { canonical: canonicalUrl },
    firstImage: post.image || undefined,
    openGraph: {
      title: post.metaTitle || post.title,
      description: post.metaDescription || post.summary,
      url: canonicalUrl,
      ...(post.image ? { images: [{ url: post.image }] } : {}),
    },
  };

  const resolvedMeta = await getSeoMetadata(`/blog/${encodeURIComponent(slug)}`, defaultMeta);
  const rawCanonical = resolvedMeta?.alternates?.canonical;
  const absoluteCanonical =
    typeof rawCanonical === 'string' && /^https?:\/\//i.test(rawCanonical)
      ? rawCanonical
      : typeof rawCanonical === 'string' && rawCanonical.startsWith('/')
      ? `${siteUrl}${rawCanonical}`
      : canonicalUrl;

  return {
    ...resolvedMeta,
    alternates: {
      ...resolvedMeta?.alternates,
      canonical: absoluteCanonical,
    },
  };
}

export default async function BlogPostPage({ params }) {
  const resolvedParams = await params;
  const slug = resolvedParams?.slug || '';
  const dbPosts = await fetchSupabaseBlogPosts().catch(() => []);
  const allPosts = mergeBlogPosts(dbPosts, blogPosts);
  const post = allPosts.find((p) => p.slug === slug);

  if (!post) {
    notFound();
  }

  const brandName = storeConfig.name || 'Weave 365';
  const postUrl = `${siteUrl}/blog/${encodeURIComponent(slug)}`;
  const datePublished = toValidIsoDate(post.date) || toValidIsoDate(post.createdAt);
  const dateModified = toValidIsoDate(post.updatedAt || post.updated_at || post.modifiedDate) || datePublished;
  const authorName = (post.author || '').trim() || brandName;

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.summary || post.metaDescription || post.intro,
    image: post.image ? [post.image] : [],
    ...(datePublished ? { datePublished } : {}),
    ...(dateModified ? { dateModified } : {}),
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': postUrl,
    },
    author: {
      '@type': isGenericBrandAuthor(authorName) ? 'Organization' : 'Person',
      name: authorName,
    },
    publisher: {
      '@type': 'Organization',
      name: brandName,
      url: siteUrl,
      logo: {
        '@type': 'ImageObject',
        url: `${siteUrl}/weave365-logo.png`,
        width: 1200,
        height: 223,
      },
    },
  };

  const categorySlug = post.category
    ? String(post.category).toLowerCase().trim().replace(/\s+/g, '-')
    : '';
  const breadcrumbItems = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Home',
      item: siteUrl,
    },
    {
      '@type': 'ListItem',
      position: 2,
      name: 'Blog',
      item: `${siteUrl}/blog`,
    },
    ...(post.category && categorySlug
      ? [
          {
            '@type': 'ListItem',
            position: 3,
            name: post.category,
            item: `${siteUrl}/blog/category/${encodeURIComponent(categorySlug)}`,
          },
        ]
      : []),
    {
      '@type': 'ListItem',
      position: post.category && categorySlug ? 4 : 3,
      name: post.title,
      item: postUrl,
    },
  ];

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(articleSchema).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbSchema).replace(/</g, '\\u003c'),
        }}
      />
      <BlogPostClient slug={slug} initialBlogs={allPosts} />
    </>
  );
}
