/**
 * @file API route for D2C white-label storefronts.
 * Serves D2C-safe storefront configuration, theme color schemes, and filtered
 * product lists, completely removing DB keys and master sheet CSV from client browsers.
 * Also logs customer lead inquiries securely.
 */

export const runtime = 'edge';

import { fetchProductsByIdentifiers } from '../../../src/services/catalogRepository.js';
import { getCatalogEpoch } from '../../../src/utils/edgeDataCache.js';
import { isWholesaleProduct } from '../../../src/utils/categoryHelpers.js';

// Safe server-side client lazy initialization to prevent next build compilation errors
let supabaseInstance = null;
async function getSupabase() {
  if (!supabaseInstance) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    // Use service role key if available to bypass RLS, otherwise fallback to public anon key
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    
    if (!url || !key) {
      return null;
    }
    const { createClient } = await import('@supabase/supabase-js');
    supabaseInstance = createClient(url, key);
  }
  return supabaseInstance;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
}

const getRowVal = (row, key) => {
  const foundKey = Object.keys(row).find(k => k.trim().toLowerCase() === key.toLowerCase());
  return foundKey ? row[foundKey].trim() : '';
};

const driveImageUrl = (link) => {
  const val = String(link || '').trim();
  if (!val) return '';
  if (val.includes('weave365.in') || val.includes('weave365.com') || val.includes('r2.cloudflarestorage.com') || val.includes('supabase.co')) return val;
  const idMatch = val.match(/\/d\/([^/]+)/) || val.match(/[?&]id=([^&]+)/);
  if (!idMatch) return val;
  return `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w1200`;
};

// Lazy secondary database client for tenant data
let storefrontDbInstance = null;
async function getStorefrontDb() {
  if (!storefrontDbInstance) {
    const url = process.env.NEXT_PUBLIC_STOREFRONT_SUPABASE_URL || 'https://agsldsqeynzydujmijgc.supabase.co';
    const key = process.env.STOREFRONT_SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_STOREFRONT_SUPABASE_ANON_KEY;
    if (url && key) {
      const { createClient } = await import('@supabase/supabase-js');
      storefrontDbInstance = createClient(url, key, { auth: { persistSession: false } });
    }
  }
  return storefrontDbInstance;
}

export async function GET(request) {
  try {
    const supabase = await getSupabase();
    const sfDb = await getStorefrontDb();
    const urlObj = new URL(request.url);
    const { searchParams } = urlObj;
    const slug = searchParams.get('slug');
    const domain = searchParams.get('domain');
    const resellerId = searchParams.get('reseller_id') || searchParams.get('userId');

    if (!slug && !domain && !resellerId) {
      return new Response(JSON.stringify({ error: 'Missing store query parameter (slug, domain, or reseller_id)' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const epoch = await getCatalogEpoch();
    const edgeCache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
    const edgeCacheKey = new Request(
      `https://www.weave365.com/__storefront_api/v${epoch}${urlObj.pathname}${urlObj.search}`,
      { method: 'GET' }
    );
    if (edgeCache) {
      try {
        const cachedMatch = await edgeCache.match(edgeCacheKey);
        if (cachedMatch) return cachedMatch;
      } catch {
        // Ignore edge cache match error
      }
    }

    let storefront = null;

    // 1. Resolve Storefront Branding & Settings exclusively from Secondary DB (boutique_tenants)
    if (sfDb) {
      if (resellerId) {
        const { data } = await sfDb
          .from('boutique_tenants')
          .select('*')
          .ilike('about_text', `%${resellerId}%`)
          .eq('is_active', true)
          .maybeSingle();
        storefront = data;
      } else if (slug) {
        const { data } = await sfDb
          .from('boutique_tenants')
          .select('*')
          .eq('slug', slug.toLowerCase().trim())
          .eq('is_active', true)
          .maybeSingle();
        storefront = data;
      } else if (domain) {
        const cleanDomain = domain.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
        const { data: stores } = await sfDb
          .from('boutique_tenants')
          .select('*')
          .eq('is_active', true);
        
        if (stores) {
          storefront = stores.find(s => {
            if (!s.custom_domain) return false;
            const sDom = s.custom_domain.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
            return sDom === cleanDomain || sDom.includes(cleanDomain) || cleanDomain.includes(sDom);
          });
        }
      }
    }

    if (storefront) {
      const parsedResellerId = resellerId || storefront.owner_id || storefront.about_text?.match(/"reseller_id":"([^"]+)"/)?.[1] || null;
      storefront.reseller_id = parsedResellerId;
      storefront.theme_settings = storefront.theme_settings || {
        theme_id: storefront.theme_color || 'vrtx-studio',
        accent_color: storefront.accent_color || '#b58342'
      };
    }

    if (!storefront) {
      return new Response(JSON.stringify({ error: 'Storefront not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    // 2. Fetch Active Reseller Shares & Catalog Items
    const { data: shares, error: sharesError } = await supabase
      .from('reseller_shares')
      .select('*, reseller_share_items (*)')
      .eq('reseller_id', storefront.reseller_id)
      .eq('is_active', true);

    if (sharesError) {
      console.error('[storefront API GET] shares fetch error:', sharesError);
      return new Response(JSON.stringify({ error: 'Failed to fetch catalog shares' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const shareItems = (shares || []).flatMap(s => s.reseller_share_items || []);
    const shareItemsMap = new Map();
    for (const item of shareItems) {
      shareItemsMap.set(item.product_group_key, item);
    }

    // 3. Load ONLY products in the reseller share
    const shareKeys = Array.from(shareItemsMap.keys()).filter(Boolean);
    const productsList = shareKeys.length > 0
      ? await fetchProductsByIdentifiers(supabase, shareKeys, {
          includeArchived: false,
          includeCost: false,
          includeWholesale: false,
        })
      : [];

    // 4. Filter Catalog Products matching reseller shares
    const productsMap = new Map();
    for (const product of productsList) {
      if (!product || isWholesaleProduct(product)) continue;
      const groupKey = product.groupKey || product.id;
      if (!shareItemsMap.has(groupKey)) continue;

      const shareItem = shareItemsMap.get(groupKey);
      const fabricVal = product.fabric || 'Pure Silk';
      const weaveVal = product.weave || 'Handloom';
      const customPrice = Number(shareItem.customer_price);
      
      const uniqueImages = product.images || [];
      const imagesList = uniqueImages.length > 0 ? uniqueImages : ['assets/hero_saree_banner.png'];
      
      const existing = productsMap.get(groupKey);
      if (existing) {
        existing.images = Array.from(new Set([...existing.images, ...imagesList]));
        if ((existing.image === 'assets/hero_saree_banner.png' || !existing.image) && uniqueImages.length > 0) {
          existing.image = uniqueImages[0];
        }
      } else {
        productsMap.set(groupKey, {
          id: parseInt(groupKey) || groupKey,
          title: shareItem.custom_title || product.title || `${fabricVal} ${product.category}`,
          fabric: fabricVal,
          fabricTop: product.fabricTop || '',
          fabricBottom: product.fabricBottom || '',
          fabricDupatta: product.fabricDupatta || '',
          price: customPrice,
          formattedPrice: `₹${customPrice.toLocaleString('en-IN')}`,
          description: shareItem.custom_description || product.description || product.summary || `An exquisite hand-loomed premium ${fabricVal} ${product.category} celebrating timeless craftsmanship.`,
          tag: (product.statusTags?.[0]?.label) || product.status || 'Exclusive',
          image: uniqueImages[0] || 'assets/hero_saree_banner.png',
          images: imagesList,
          origin: weaveVal.toLowerCase().includes('kanchipuram') ? 'Kanchipuram, Tamil Nadu' : 'Varanasi, Uttar Pradesh',
          weaveTime: '30 Days',
          zariType: product.purity || 'Tested Zari',
          yarnCount: '120/120 Double Warp Mulberry Silk',
          weftDensity: '80 threads per inch',
          zariComposition: 'Supplementary metallic yarn threads',
          heritageStory: `Woven by master artisans. The design represents mathematical precision in creating intricate brocade motifs passed down through generations.`,
          weave: weaveVal,
          work: product.work || 'Zari Work'
        });
      }
    }

    const products = Array.from(productsMap.values());

    const response = new Response(JSON.stringify({ storefront, products }), {
      status: 200,
      headers: { 
        'Content-Type': 'application/json', 
        'Cache-Control': 'public, max-age=15, s-maxage=30, stale-while-revalidate=60',
        'CDN-Cache-Control': 'max-age=30',
        'Cloudflare-CDN-Cache-Control': 'max-age=30',
        ...corsHeaders 
      },
    });
    if (edgeCache) {
      try {
        await edgeCache.put(edgeCacheKey, response.clone());
      } catch {
        // Ignore edge cache put error
      }
    }
    return response;
  } catch (err) {
    console.error('[storefront API GET] Server crash:', err);
    return new Response(JSON.stringify({ error: err.message || 'Server encountered an error.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }
}

export async function POST(request) {
  try {
    const supabase = await getSupabase();
    const payload = await request.json();
    
    // Insert new inquiry lead securely into the database
    const { data, error } = await supabase
      .from('reseller_customer_inquiries')
      .insert({
        reseller_id: payload.reseller_id,
        share_id: payload.share_id || null,
        customer_name: payload.customer_name,
        customer_phone: payload.customer_phone || 'N/A',
        items: payload.items || [],
        customer_total: payload.customer_total,
      })
      .select()
      .single();
      
    if (error) {
      console.error('[storefront API POST] Database inquiry insert error:', error);
      return new Response(JSON.stringify({ error: error.message }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }
    
    return new Response(JSON.stringify({ success: true, data }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  } catch (err) {
    console.error('[storefront API POST] Server crash:', err);
    return new Response(JSON.stringify({ error: err.message || 'Server encountered an error.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }
}
