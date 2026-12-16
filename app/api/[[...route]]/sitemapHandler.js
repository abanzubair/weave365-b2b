import { fetchProducts, fetchSupabaseBlogPosts, fetchSupabaseLandingPages, fetchSupabasePageSeoSettings } from '../../../src/productData.js';
import { getProductCategorySlug } from '../../../src/config.js';
import { blogPosts } from '../../../src/data/blogPosts.js';

let cachedSitemapXml = null;
let sitemapCacheTime = 0;
const SITEMAP_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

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
  try {
    const d = val instanceof Date ? val : new Date(val);
    if (!isNaN(d.getTime())) return d.toISOString();
  } catch {}
  return new Date().toISOString();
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

export async function buildSitemapXmlString(siteUrl) {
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
    { url: `${siteUrl}/fabrics`, lastModified: staticLastMod, changeFrequency: 'weekly', priority: 0.8 },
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
    lastModified: new Date(),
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

  let productPages = [];
  let partnerPages = [];
  try {
    const products = await fetchProducts();
    if (products && Array.isArray(products)) {
      const activeProducts = products.filter((p) => !p.isArchived);
      productPages = activeProducts.map((product) => ({
        url: `${siteUrl}/${getProductCategorySlug(product.id, product.category)}/${encodeURIComponent(product.id)}`,
        lastModified: product.stockInDate || new Date(),
        changeFrequency: 'weekly',
        priority: 0.7,
      }));
      const partnerNames = new Set();
      activeProducts.forEach((product) => {
        if (product.partner) partnerNames.add(product.partner);
      });
      partnerPages = Array.from(partnerNames).map((name) => ({
        url: `${siteUrl}/partner/${encodeURIComponent(name.toLowerCase().trim().replace(/\s+/g, '-'))}`,
        lastModified: new Date(),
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
    const categorySet = new Set();
    const slugifyCategory = (cat) => cat.toLowerCase().trim().replace(/\s+/g, '-');

    blogPosts.forEach((post) => {
      let parsedDate = new Date(post.date);
      if (isNaN(parsedDate.getTime())) parsedDate = new Date();
      slugMap.set(post.slug, { slug: post.slug, date: parsedDate });
      if (post.category) categorySet.add(post.category);
    });

    if (dbPosts && Array.isArray(dbPosts)) {
      dbPosts.forEach((post) => {
        let parsedDate = post.createdAt ? new Date(post.createdAt) : post.date ? new Date(post.date) : new Date();
        if (isNaN(parsedDate.getTime())) parsedDate = new Date();
        slugMap.set(post.slug, { slug: post.slug, date: parsedDate });
        if (post.category) categorySet.add(post.category);
      });
    }

    blogPostPages = Array.from(slugMap.values()).map((post) => ({
      url: `${siteUrl}/blog/${encodeURIComponent(post.slug)}`,
      lastModified: post.date,
      changeFrequency: 'weekly',
      priority: 0.7,
    }));

    const staticCatSlugs = new Set(['wholesale-guides', 'reseller-business', 'banarasi-insights', 'business-growth']);
    dynamicCategoryPages = Array.from(categorySet).reduce((acc, cat) => {
      const slug = slugifyCategory(cat);
      if (!staticCatSlugs.has(slug)) {
        acc.push({
          url: `${siteUrl}/blog/category/${slug}`,
          lastModified: new Date(),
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
          lastModified: setting.updatedAt ? new Date(setting.updatedAt) : new Date(),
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
    const adminSeo = pageSeoMap.get(entryPath);
    if (adminSeo && adminSeo.robotsIndex === false) return;
    let finalUrl = entry.url;
    if (adminSeo && adminSeo.canonicalPath && adminSeo.canonicalPath !== entryPath) {
      finalUrl = `${siteUrl}${adminSeo.canonicalPath === '/' ? '' : adminSeo.canonicalPath}`;
    }
    if (!sitemapMap.has(finalUrl)) {
      sitemapMap.set(finalUrl, { ...entry, url: finalUrl });
    }
  });

  const entries = Array.from(sitemapMap.values());
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    (e) => `  <url>
    <loc>${escapeXml(e.url)}</loc>
    <lastmod>${formatLastMod(e.lastModified)}</lastmod>
    <changefreq>${escapeXml(e.changeFrequency || 'weekly')}</changefreq>
    <priority>${typeof e.priority === 'number' ? e.priority.toFixed(2).replace(/\.00$/, '.0') : '0.7'}</priority>
  </url>`
  )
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
    'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
    'CDN-Cache-Control': 'max-age=86400',
    'Cloudflare-CDN-Cache-Control': 'max-age=86400',
  };

  // 1. In-memory cache check (< 0.05ms CPU)
  if (cachedSitemapXml && (Date.now() - sitemapCacheTime < SITEMAP_TTL_MS)) {
    return new Response(cachedSitemapXml, {
      status: 200,
      headers: sitemapResponseHeaders,
    });
  }

  // 2. Cloudflare Edge Cache check (shared across isolates in edge PoP, 0ms CPU)
  const cache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
  const cacheUrl = request?.url || `${siteUrl}/sitemap.xml`;
  const cacheKey = new Request(cacheUrl, { method: 'GET' });

  if (cache) {
    try {
      const match = await cache.match(cacheKey);
      if (match) return match;
    } catch (e) {
      // Ignore cache match error
    }
  }

  // 3. Fast Database Read of Pre-generated Sitemap (< 0.5ms CPU, pure DB I/O)
  const supabase = await getSupabase();
  if (supabase) {
    try {
      const { data: sheetRow } = await supabase
        .from('sheet_data')
        .select('csv_data, updated_at')
        .eq('id', 'sitemap_xml')
        .maybeSingle();

      if (sheetRow?.csv_data) {
        const xml = sheetRow.csv_data;
        cachedSitemapXml = xml;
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
    } catch (dbErr) {
      console.warn('[Sitemap] Failed to read pre-generated sitemap from sheet_data:', dbErr.message);
    }
  }

  // 4. Cold Fallback: If sitemap_xml is not yet pre-generated in sheet_data, build it once and store it
  console.log('[Sitemap] Generating sitemap XML on edge (cold fallback)...');
  const xml = await buildSitemapXmlString(siteUrl);

  cachedSitemapXml = xml;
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

  // Asynchronously persist to sheet_data for all future requests without blocking response
  if (supabase) {
    supabase.from('sheet_data').upsert({
      id: 'sitemap_xml',
      csv_data: xml,
      updated_at: new Date().toISOString(),
    }).then(() => {
      console.log('✅ Saved cold-fallback sitemap_xml to sheet_data');
    }).catch((e) => {
      console.warn('[Sitemap] Failed to persist cold fallback to sheet_data:', e.message);
    });
  }

  return response;
}
