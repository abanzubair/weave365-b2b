import React, { cache } from 'react';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import { siteUrl, DEFAULT_OG_IMAGE } from '../../../src/config';
import { getSocialOgImageUrl } from '../../../src/utils/imageOptimizer.js';

export const runtime = 'edge';
export const revalidate = 300; // Cache on CDN Edge for 5 minutes

const STOREFRONT_URL = process.env.NEXT_PUBLIC_STOREFRONT_SUPABASE_URL || 'https://agsldsqeynzydujmijgc.supabase.co';
const STOREFRONT_KEY = process.env.STOREFRONT_SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_STOREFRONT_SUPABASE_ANON_KEY;

let storefrontDb = null;
function getStorefrontClient() {
  if (!storefrontDb && STOREFRONT_URL && STOREFRONT_KEY) {
    storefrontDb = createClient(STOREFRONT_URL, STOREFRONT_KEY, {
      auth: { persistSession: false },
    });
  }
  return storefrontDb;
}

// In-memory edge cache to prevent repeated database hits for the same storefront
const edgeStoreCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

const getStorefrontData = cache(async (slug) => {
  if (!slug) return null;
  const cleanSlug = String(slug).toLowerCase().trim();

  // Check in-memory edge cache
  const cached = edgeStoreCache.get(cleanSlug);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const sb = getStorefrontClient();
    if (!sb) {
      console.error('[store route] Storefront secondary DB not configured');
      return null;
    }

    const { data, error } = await sb
      .from('boutique_tenants')
      .select('slug, store_name, logo_url, theme_color, theme_settings, is_active')
      .eq('slug', cleanSlug)
      .eq('is_active', true)
      .maybeSingle();

    if (error) {
      console.error('[store route] Error fetching storefront from secondary DB:', error);
      return null;
    }

    if (data) {
      edgeStoreCache.set(cleanSlug, { data, timestamp: Date.now() });
    }
    return data;
  } catch (err) {
    console.error('[store route] Server error:', err);
    return null;
  }
});

export async function generateMetadata({ params }) {
  const resolvedParams = await params;
  const storeSlug = decodeURIComponent(resolvedParams?.storeSlug || '');
  const storefront = await getStorefrontData(storeSlug);

  if (!storefront) {
    return {
      title: 'Boutique Storefront Not Found | Weave 365',
      description: 'The requested boutique storefront is not available on Weave 365.',
      robots: { index: false, follow: false },
    };
  }

  const storeTitle = `${storefront.store_name || 'Boutique'} | Official Online Store`;
  const storeDescription = `Explore exclusive handcrafted Banarasi sarees, suits, and handloom textiles from ${storefront.store_name || 'our boutique'}, curated with Weave 365.`;
  const canonicalUrl = `${siteUrl}/store/${encodeURIComponent(storeSlug)}`;

    const storeImage = storefront.logo_url || DEFAULT_OG_IMAGE;
    const finalStoreOgUrl = getSocialOgImageUrl(storeImage);
    const isTransformedJpeg = finalStoreOgUrl.includes('format=jpeg');
    const storeImageType = isTransformedJpeg
      ? 'image/jpeg'
      : storeImage?.endsWith('.png')
      ? 'image/png'
      : storeImage?.endsWith('.webp')
      ? 'image/webp'
      : 'image/jpeg';

    return {
      title: storeTitle,
      description: storeDescription,
      robots: { index: false, follow: false },
      alternates: {
        canonical: canonicalUrl,
      },
      openGraph: {
        title: storeTitle,
        description: storeDescription,
        url: canonicalUrl,
        type: 'website',
        siteName: storefront.store_name || 'Weave 365',
        images: [
          {
            url: finalStoreOgUrl,
            secureUrl: finalStoreOgUrl,
            type: storeImageType,
            width: isTransformedJpeg ? 800 : 1200,
            height: isTransformedJpeg ? 800 : 630,
            alt: storeTitle,
          },
        ],
      },
      twitter: {
        card: 'summary_large_image',
        title: storeTitle,
        description: storeDescription,
        images: [finalStoreOgUrl],
      },
    };
}

export default async function StorefrontHostPage({ params }) {
  const resolvedParams = await params;
  const storeSlug = decodeURIComponent(resolvedParams?.storeSlug || '');
  const storefront = await getStorefrontData(storeSlug);

  if (!storefront) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--slate-50)',
        fontFamily: 'var(--font-body)',
        padding: '2rem',
        textAlign: 'center'
      }}>
        <div style={{
          maxWidth: '480px',
          background: 'var(--color-bg-surface)',
          padding: '2.5rem 2rem',
          borderRadius: '16px',
          border: '1px solid var(--color-border-default)',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            background: 'var(--color-danger-soft)',
            color: 'var(--color-danger)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.25rem'
          }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h1 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--slate-900)', margin: '0 0 0.5rem 0' }}>
            Storefront Not Found
          </h1>
          <p style={{ color: 'var(--slate-500)', fontSize: 'var(--text-base)', lineHeight: '1.5', margin: '0 0 1.75rem 0' }}>
            The boutique handle <strong style={{ color: 'var(--slate-900)' }}>"{storeSlug}"</strong> has not been registered or is currently inactive.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <Link
              href="/wholesale-catalogue"
              style={{
                display: 'inline-block',
                background: 'var(--slate-900)',
                color: 'var(--neutral-0)',
                padding: '0.75rem 1.25rem',
                borderRadius: '8px',
                fontWeight: 600,
                fontSize: 'var(--text-sm)',
                textDecoration: 'none'
              }}
            >
              Browse Wholesale Catalogue
            </Link>
            <Link
              href="/resell-sarees-online"
              style={{
                display: 'inline-block',
                background: 'transparent',
                color: 'var(--slate-500)',
                padding: '0.6rem 1.25rem',
                borderRadius: '8px',
                fontWeight: 500,
                fontSize: 'var(--text-sm)',
                textDecoration: 'none'
              }}
            >
              Create Your Own Boutique Website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Strictly isolated iframe targeting the reseller's specific tenant route and chosen theme
  const themeKey = String(storefront.theme_color || storefront.theme_settings?.theme_id || '').toLowerCase().trim();
  const isTavishiHeritage = themeKey === 'tavishi-heritage' || themeKey === '50k' || themeKey === 'theme-classic-luxury' || themeKey === 'tavishi';
  const isAtelierBanaras = themeKey === 'kasaya-atelier' || themeKey === 'atelier' || themeKey === 'atelier-banaras' || themeKey === 'ecom-template-3' || themeKey === 'template-3' || themeKey === 'e-com-template-3';

  const vrtxBase = process.env.TEMPLATE_VRTX_URL || 'https://ecom-template-1-tau.vercel.app';
  const tavishiBase = process.env.TEMPLATE_TAVISHI_URL || 'https://50k-gamma.vercel.app';
  const atelierBase = process.env.TEMPLATE_ATELIER_URL || 'https://e-com-template-3.vercel.app';

  let templateTargetUrl;
  if (isAtelierBanaras) {
    templateTargetUrl = `${atelierBase.replace(/\/+$/, '')}/?store=${encodeURIComponent(storefront.slug)}`;
  } else if (isTavishiHeritage) {
    templateTargetUrl = `${tavishiBase.replace(/\/+$/, '')}/?store=${encodeURIComponent(storefront.slug)}`;
  } else {
    templateTargetUrl = `${vrtxBase.replace(/\/+$/, '')}/${encodeURIComponent(storefront.slug)}`;
  }

  return (
    <main style={{
      position: 'fixed',
      inset: 0,
      width: '100vw',
      height: '100vh',
      margin: 0,
      padding: 0,
      overflow: 'hidden',
      background: 'var(--color-bg-surface)',
      zIndex: 999999
    }}>
      <iframe
        src={templateTargetUrl}
        title={storefront.store_name || 'Boutique Storefront'}
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: 'block'
        }}
        allow="clipboard-write; payment; geolocation"
      />
    </main>
  );
}
