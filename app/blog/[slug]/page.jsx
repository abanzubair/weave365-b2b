import { notFound } from 'next/navigation';
import { siteUrl, storeConfig } from '../../../src/config.js';
import { blogPosts } from '../../../src/data/blogPosts.js';
import { fetchSupabaseBlogPosts } from '../../../src/productData.js';
import { getSeoMetadata } from '../../../src/utils/seoHelper.js';
import BlogPostClient from './BlogPostClient.jsx';

export const revalidate = 3600;
export const runtime = 'edge';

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

  const defaultMeta = {
    title: post.metaTitle || post.title,
    description: post.metaDescription || post.summary,
    alternates: { canonical: `${siteUrl}/blog/${encodeURIComponent(slug)}` },
    firstImage: post.image || undefined,
    openGraph: {
      title: post.metaTitle || post.title,
      description: post.metaDescription || post.summary,
      url: `${siteUrl}/blog/${encodeURIComponent(slug)}`,
      ...(post.image ? { images: [{ url: post.image }] } : {}),
    },
  };

  return getSeoMetadata(`/blog/${encodeURIComponent(slug)}`, defaultMeta);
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
        name: 'Blog',
        item: `${siteUrl}/blog`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: post.title,
        item: postUrl,
      },
    ],
  };

  const faqSchema = post.faqs && post.faqs.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: post.faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.a,
      },
    })),
  } : null;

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
      {faqSchema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(faqSchema).replace(/</g, '\\u003c'),
          }}
        />
      )}
      <BlogPostClient slug={slug} initialBlogs={allPosts} />
    </>
  );
}
