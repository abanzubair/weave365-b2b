import { fetchProducts, fetchSupabaseBlogPosts, fetchSupabaseLandingPages, fetchSupabasePageSeoSettings } from '../../../src/productData.js';
import { getProductCategorySlug } from '../../../src/config.js';
import { blogPosts } from '../../../src/data/blogPosts.js';
import { getCatalogEpoch, registerCatalogMemoryInvalidator } from '../../../src/utils/edgeDataCache.js';
import { isWholesaleProduct } from '../../../src/utils/categoryHelpers.js';
import { getWholesaleSitemapInfo } from '../../../src/services/wholesaleRepository.js';

let cachedSitemapXml = null;
let cachedSitemapEpoch = null;
let sitemapCacheTime = 0;
const SITEMAP_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

registerCatalogMemoryInvalidator(() => {
  cachedSitemapXml = null;
  cachedSitemapEpoch = null;
  sitemapCacheTime = 0;
});

function escapeXml(unsafe) {
  if (!unsafe) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatLastMod(val) {
  if (!val) return null;
  try {
    const d = val instanceof Date ? val : new Date(val);
    if (!isNaN(d.getTime())) return d.toISOString();
  } catch {}
  return null;
}

function parseValidDate(val) {
  if (!val) return null;
  try {
    const d = val instanceof Date ? val : new Date(val);
    if (!isNaN(d.getTime())) return d;
  } catch {}
  return null;
}

// Keep in sync with redirects() in next.config.js so /sitemap.xml never emits redirected URLs
const REDIRECTED_PATHS = new Set([
  '/login',
  '/register',
  '/store',
  '/custom-woven',
  '/weaver-onboarding',
  '/become-a-supplier',
  '/reseller-banarasi-sarees',
  '/private-label',
  '/banarasi-sarees/occasion',
  '/banarasi-sarees',
  '/banarasi-suits',
  '/banarasi-lehengas',
  '/banarasi-dupattas',
  '/banarasi-ghararas',
  '/banarasi-fabrics',
  '/fabrics',
  '/fabric',
  '/saree',
  '/suit',
  '/lehenga',
  '/dupatta',
  '/gharara',
  '/wholesale-banarasi-sarees-in-varanasi',
  '/home',
]);

function isRedirectedPath(pathname) {
  const normalized = String(pathname || '').toLowerCase();
  if (REDIRECTED_PATHS.has(normalized)) return true;
  if (
    normalized.startsWith('/wholesale-under-999/') ||
    normalized.startsWith('/product/') ||
    normalized.startsWith('/under%20999/') ||
    normalized.startsWith('/under 999/')
  ) {
    return true;
  }
  return false;
}

let supabaseInstance = null;
async function getSupabase() {
  if (!supabaseInstance) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    const { createClient } = await import('@supabase/supabase-js');
    supabaseInstance = createClient(url, key);
  }
  return supabaseInstance;
}

export async function buildSitemapXmlString(siteUrl, env = undefined) {
  const staticLastMod = new Date('2026-12-16T00:00:00.000Z');
  const staticPages = [
    { url: siteUrl, lastModified: staticLastMod, changeFrequency: 'daily', priority: 1.0 },
    { url: `${siteUrl}/wholesale-banarasi-sarees`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.95 },
    { url: `${siteUrl}/catalogue`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${siteUrl}/new-arrivals`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/custom-weaving`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/resell-sarees-online`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/resell`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${siteUrl}/white-label`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/dropshipping`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/developer-api`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${siteUrl}/affiliate-program`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${siteUrl}/handloom-vs-powerloom-guide`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/sourcing-partners`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.75 },
    { url: `${siteUrl}/bulk-inquiry`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.75 },
    { url: `${siteUrl}/collaboration`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${siteUrl}/sell-banarasi-sarees`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/hi/sell-banarasi-sarees`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/signup`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${siteUrl}/reviews`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${siteUrl}/about`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${siteUrl}/contact`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${siteUrl}/sarees`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${siteUrl}/suits`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/lehengas`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${siteUrl}/dupattas`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${siteUrl}/ghararas`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${siteUrl}/under-999`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/shipping-delivery`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${siteUrl}/returns-cancellation`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${siteUrl}/privacy-security`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${siteUrl}/terms-conditions`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${siteUrl}/payment-policy`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${siteUrl}/reseller-faqs`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${siteUrl}/disclaimer`, lastModified: staticLastMod, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${siteUrl}/blog`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${siteUrl}/blog/category/wholesale-guides`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.75 },
    { url: `${siteUrl}/blog/category/reseller-business`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.75 },
    { url: `${siteUrl}/blog/category/banarasi-insights`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.75 },
    { url: `${siteUrl}/blog/category/business-growth`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.75 },
  ];

  let activeLandingPages = [];
  try {
    activeLandingPages = await fetchSupabaseLandingPages();
  } catch (err) {
    console.warn('Sitemap: Failed to fetch Supabase landing pages:', err.message);
  }

  const seoLandingSitemaps = (activeLandingPages || []).map((page) => ({
    url: `${siteUrl}/${page.slug.replace(/^\//, '')}`,
    lastModified: parseValidDate(page.updatedAt || page.updated_at || page.createdAt),
    changeFrequency: 'weekly',
    priority: 0.85,
  }));

  let pageSeoSettings = [];
  try {
    pageSeoSettings = await fetchSupabasePageSeoSettings();
  } catch (err) {
    console.warn('Sitemap: Failed to fetch Supabase page SEO settings:', err.message);
  }

  const pageSeoMap = new Map();
  if (Array.isArray(pageSeoSettings)) {
    pageSeoSettings.forEach((setting) => {
      if (setting && setting.path) {
        pageSeoMap.set(setting.path, setting);
      }
    });
  }

  let wholesalePages = [];
  try {
    const wholesaleInfo = await getWholesaleSitemapInfo(env);
    const wholesaleLastMod = parseValidDate(wholesaleInfo?.lastmod) || null;
    wholesalePages.push({
      url: `${siteUrl}/wholesale`,
      lastModified: wholesaleLastMod,
      changeFrequency: 'weekly',
      priority: 0.95,
    });
    if (wholesaleInfo?.isIndexable === true) {
      wholesalePages.push({
        url: `${siteUrl}/wholesale/products`,
        lastModified: wholesaleLastMod,
        changeFrequency: 'weekly',
        priority: 0.9,
      });
    }
  } catch (err) {
    console.warn('Sitemap: Failed to fetch wholesale sitemap info:', err.message || err);
    wholesalePages.push({
      url: `${siteUrl}/wholesale`,
      lastModified: null,
      changeFrequency: 'weekly',
      priority: 0.95,
    });
  }

  let productPages = [];
  let partnerPages = [];
  try {
    const products = await fetchProducts();
    if (products && Array.isArray(products)) {
      const activeProducts = products.filter((p) => !p.isArchived && !isWholesaleProduct(p));
      productPages = activeProducts.map((product) => ({
        url: `${siteUrl}/${getProductCategorySlug(product.id, product.category)}/${encodeURIComponent(product.id)}`,
        lastModified: parseValidDate(product.updatedAt || product.updated_at || product.stockInDate),
        changeFrequency: 'weekly',
        priority: 0.7,
      }));
      const partnerLatestDates = new Map();
      activeProducts.forEach((product) => {
        if (!product.partner || isWholesaleProduct(product)) return;
        const pDate = parseValidDate(product.updatedAt || product.updated_at || product.stockInDate);
        const existing = partnerLatestDates.get(product.partner) || null;
        if (!partnerLatestDates.has(product.partner) || (pDate && (!existing || pDate > existing))) {
          partnerLatestDates.set(product.partner, pDate);
        }
      });
      partnerPages = Array.from(partnerLatestDates.entries()).map(([name, latestDate]) => ({
        url: `${siteUrl}/partner/${encodeURIComponent(name.toLowerCase().trim().replace(/\s+/g, '-'))}`,
        lastModified: latestDate,
        changeFrequency: 'weekly',
        priority: 0.6,
      }));
    }
  } catch (error) {
    console.warn('Sitemap: Failed to fetch products for sitemap:', error.message || error);
  }

  let blogPostPages = [];
  let dynamicCategoryPages = [];
  try {
    let dbPosts = [];
    try {
      dbPosts = await fetchSupabaseBlogPosts();
    } catch (dbError) {
      console.warn('Sitemap: Failed to fetch Supabase blog posts:', dbError.message || dbError);
    }
    const slugMap = new Map();
    const categoryLatestDates = new Map();
    const slugifyCategory = (cat) => cat.toLowerCase().trim().replace(/\s+/g, '-');

    const recordCategoryDate = (category, dateVal) => {
      if (!category) return;
      const existing = categoryLatestDates.get(category) || null;
      if (!categoryLatestDates.has(category) || (dateVal && (!existing || dateVal > existing))) {
        categoryLatestDates.set(category, dateVal);
      }
    };

    blogPosts.forEach((post) => {
      const parsedDate = parseValidDate(post.updatedAt || post.updated_at || post.date || post.createdAt);
      slugMap.set(post.slug, { slug: post.slug, date: parsedDate });
      recordCategoryDate(post.category, parsedDate);
    });

    if (dbPosts && Array.isArray(dbPosts)) {
      dbPosts.forEach((post) => {
        const parsedDate = parseValidDate(post.updatedAt || post.updated_at || post.createdAt || post.date);
        slugMap.set(post.slug, { slug: post.slug, date: parsedDate });
        recordCategoryDate(post.category, parsedDate);
      });
    }

    blogPostPages = Array.from(slugMap.values()).map((post) => ({
      url: `${siteUrl}/blog/${encodeURIComponent(post.slug)}`,
      lastModified: post.date,
      changeFrequency: 'weekly',
      priority: 0.7,
    }));

    const staticCatSlugs = new Set(['wholesale-guides', 'reseller-business', 'banarasi-insights', 'business-growth']);
    dynamicCategoryPages = Array.from(categoryLatestDates.entries()).reduce((acc, [cat, latestDate]) => {
      const slug = slugifyCategory(cat);
      if (!staticCatSlugs.has(slug)) {
        acc.push({
          url: `${siteUrl}/blog/category/${slug}`,
          lastModified: latestDate,
          changeFrequency: 'weekly',
          priority: 0.7,
        });
      }
      return acc;
    }, []);
  } catch (error) {
    console.warn('Sitemap: Failed to fetch blog posts for sitemap:', error.message || error);
  }

  const rawEntries = [
    ...staticPages,
    ...wholesalePages,
    ...seoLandingSitemaps,
    ...productPages,
    ...partnerPages,
    ...blogPostPages,
    ...dynamicCategoryPages,
  ];

  if (Array.isArray(pageSeoSettings)) {
    pageSeoSettings.forEach((setting) => {
      if (setting && setting.path && setting.robotsIndex !== false) {
        const fullUrl = `${siteUrl}${setting.path === '/' ? '' : setting.path}`;
        rawEntries.push({
          url: fullUrl,
          lastModified: parseValidDate(setting.updatedAt || setting.updated_at),
          changeFrequency: 'weekly',
          priority: 0.8,
        });
      }
    });
  }

  const sitemapMap = new Map();
  rawEntries.forEach((entry) => {
    if (!entry || !entry.url) return;
    let entryPath = '/';
    try {
      const parsed = new URL(entry.url);
      entryPath = parsed.pathname || '/';
    } catch {
      entryPath = entry.url.replace(siteUrl, '') || '/';
    }
    if (entryPath.length > 1 && entryPath.endsWith('/')) {
      entryPath = entryPath.slice(0, -1);
    }
    if (isRedirectedPath(entryPath)) return;
    const adminSeo = pageSeoMap.get(entryPath);
    if (adminSeo && adminSeo.robotsIndex === false) return;
    let finalUrl = entry.url;
    let finalPath = entryPath;
    if (adminSeo && adminSeo.canonicalPath && adminSeo.canonicalPath !== entryPath) {
      finalPath = adminSeo.canonicalPath === '/' ? '/' : adminSeo.canonicalPath;
      if (isRedirectedPath(finalPath)) return;
      finalUrl = `${siteUrl}${finalPath === '/' ? '' : finalPath}`;
    }
    if (!sitemapMap.has(finalUrl)) {
      sitemapMap.set(finalUrl, { ...entry, url: finalUrl });
    }
  });

  const entries = Array.from(sitemapMap.values());
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map((e) => {
    const lastModStr = formatLastMod(e.lastModified);
    return `  <url>
    <loc>${escapeXml(e.url)}</loc>${lastModStr ? `\n    <lastmod>${lastModStr}</lastmod>` : ''}
    <changefreq>${escapeXml(e.changeFrequency || 'weekly')}</changefreq>
    <priority>${typeof e.priority === 'number' ? e.priority.toFixed(2).replace(/\.00$/, '.0') : '0.7'}</priority>
  </url>`;
  })
  .join('\n')}
</urlset>`;
}

/**
 * Pre-generate sitemap XML and save into Supabase sheet_data table.
 * Used during catalog sync to offload generation completely from edge requests.
 */
export async function pregenerateAndSaveSitemap(supabaseOverride = null, customSiteUrl = null) {
  try {
    const supabase = supabaseOverride || await getSupabase();
    if (!supabase) return null;
    const siteUrl = (customSiteUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://www.weave365.com').replace(/\/$/, '');
    const xml = await buildSitemapXmlString(siteUrl);
    if (xml) {
      await supabase.from('sheet_data').upsert({
        id: 'sitemap_xml',
        csv_data: xml,
        updated_at: new Date().toISOString(),
      });
      cachedSitemapXml = xml;
      sitemapCacheTime = Date.now();
      console.log('✅ Successfully pre-generated and stored sitemap_xml in Supabase sheet_data.');
      return xml;
    }
  } catch (err) {
    console.error('[pregenerateAndSaveSitemap] Failed to pre-generate sitemap:', err.message);
  }
  return null;
}

export async function generateSitemapXml(request) {
  const hostHeader = request?.headers?.get('host') || 'www.weave365.com';
  let host = hostHeader === 'weave365.com' ? 'www.weave365.com' : hostHeader;
  const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || `https://${host}`;
  const siteUrl = rawSiteUrl.replace(/\/$/, '');

  const sitemapResponseHeaders = {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=3600',
    'CDN-Cache-Control': 'max-age=3600',
    'Cloudflare-CDN-Cache-Control': 'max-age=3600',
  };

  const epoch = await getCatalogEpoch();

  // 1. In-memory cache check (< 0.05ms CPU)
  if (
    cachedSitemapXml &&
    cachedSitemapEpoch === epoch &&
    (Date.now() - sitemapCacheTime < SITEMAP_TTL_MS)
  ) {
    return new Response(cachedSitemapXml, {
      status: 200,
      headers: sitemapResponseHeaders,
    });
  }

  // 2. Cloudflare Edge Cache check (shared across isolates in edge PoP, keyed by catalog epoch)
  const cache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
  const cacheKey = new Request(`https://www.weave365.com/__feed/sitemap/v${epoch}`, { method: 'GET' });

  if (cache) {
    try {
      const match = await cache.match(cacheKey);
      if (match) return match;
    } catch (e) {
      // Ignore cache match error
    }
  }

  // 3. Build fresh sitemap XML from live catalog/SEO data (cached by epoch in L1 + L2)
  const xml = await buildSitemapXmlString(siteUrl);

  cachedSitemapXml = xml;
  cachedSitemapEpoch = epoch;
  sitemapCacheTime = Date.now();

  const response = new Response(xml, {
    status: 200,
    headers: sitemapResponseHeaders,
  });

  if (cache) {
    try {
      await cache.put(cacheKey, response.clone());
    } catch {}
  }

  return response;
}
