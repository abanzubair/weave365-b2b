import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { CSP_DIRECTIVES } from './src/utils/cspConfig.js';

function applySecurityHeaders(res) {
  res.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  res.headers.set('X-Frame-Options', 'SAMEORIGIN');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), browsing-topics=()');
  res.headers.set('Content-Security-Policy', CSP_DIRECTIVES);
  // Ensure webpage HTML responses never carry wildcard CORS
  res.headers.delete('Access-Control-Allow-Origin');
  return res;
}

export function proxy(request) {
  const url = request.nextUrl.clone();
  const host = request.headers.get('host');

  if (host === 'weave365.com') {
    url.hostname = 'www.weave365.com';
    url.port = ''; // Remove port for canonical production redirects
    url.protocol = 'https:';
    const redirectRes = NextResponse.redirect(url, 301);
    return applySecurityHeaders(redirectRes);
  }

  // Decode pathname once safely so encoded legacy paths (e.g. /under%20999/...) match uniformly
  let decodedPath = url.pathname;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {}
  const decodedLower = decodedPath.toLowerCase();

  // Return 410 Gone for legacy PrestaShop demo URLs, dead test posts & permanently archived SKUs
  const isGoneLegacyPrefix =
    decodedLower === '/en' ||
    decodedLower.startsWith('/en/') ||
    decodedLower === '/home-accessories' ||
    decodedLower.startsWith('/home-accessories/') ||
    decodedLower === '/3-shop' ||
    decodedLower.startsWith('/3-shop/') ||
    decodedLower === '/4-sarees' ||
    decodedLower.startsWith('/4-sarees/') ||
    decodedLower === '/7-everyday-festive' ||
    decodedLower.startsWith('/7-everyday-festive/') ||
    decodedLower.startsWith('/art/') ||
    decodedLower.startsWith('/brand/') ||
    decodedLower.startsWith('/content/') ||
    decodedLower.startsWith('/module/') ||
    decodedLower === '/wp-admin' ||
    decodedLower.startsWith('/wp-admin/');

  const isGoneLegacyExact =
    decodedLower === '/prices-drop' ||
    decodedLower === '/new-products' ||
    decodedLower === '/best-sellers' ||
    decodedLower === '/blog.html' ||
    decodedLower === '/blog/test2' ||
    decodedLower === '/blog/test4' ||
    decodedLower === '/$' ||
    decodedLower === '/&';

  const isGoneLegacyHtml =
    (decodedLower.startsWith('/blog/') && decodedLower.endsWith('.html')) ||
    (decodedLower.startsWith('/sarees/') && decodedLower.endsWith('.html'));

  const isGoneArchivedSku =
    decodedLower === '/saree/107001' ||
    decodedLower === '/saree/100000' ||
    decodedLower === '/product/100000' ||
    /^\/(?:under-999|under 999|wholesale-under-999)\/(?:602001|602004|602006)$/.test(decodedLower);

  if (isGoneLegacyPrefix || isGoneLegacyExact || isGoneLegacyHtml || isGoneArchivedSku) {
    const goneRes = new NextResponse('410 Gone', {
      status: 410,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
        'X-Robots-Tag': 'noindex',
      },
    });
    return applySecurityHeaders(goneRes);
  }

  // Edge-safe 308 redirects for URL-encoded / duplicate legacy paths
  if (decodedLower === '/sourcing-partners-for-banarasi-sarees-&-suits') {
    const targetUrl = new URL('/sourcing-partners-for-banarasi-sarees-and-suits' + url.search, url.origin);
    return applySecurityHeaders(NextResponse.redirect(targetUrl, 308));
  }
  if (decodedLower.startsWith('/under 999/')) {
    const rest = decodedPath.slice('/under 999/'.length);
    const targetUrl = new URL(`/under-999/${rest}${url.search}`, url.origin);
    return applySecurityHeaders(NextResponse.redirect(targetUrl, 308));
  }

  let rawDetectedCountry = request.headers.get('cf-ipcountry');
  if (!rawDetectedCountry) {
    try {
      rawDetectedCountry = getCloudflareContext()?.cf?.country;
    } catch {}
  }
  rawDetectedCountry = rawDetectedCountry ||
                       request.cf?.country ||
                       request.headers.get('x-vercel-ip-country') ||
                       request.headers.get('x-country-code') ||
                       request.headers.get('geoip-country-code');
  const detectedCountry = rawDetectedCountry ? String(rawDetectedCountry).trim().toUpperCase() : '';
  const hasValidCountry = Boolean(detectedCountry && detectedCountry !== 'XX' && detectedCountry !== 'T1');

  const response = NextResponse.next();
  if (hasValidCountry) {
    response.cookies.set('weave365_detected_country', detectedCountry, {
      path: '/',
      maxAge: 3600,
      sameSite: 'lax',
    });
  }
  return applySecurityHeaders(response);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon (favicon files)
     * - assets (internal assets)
     * - static files with file extensions (.png, .jpg, .jpeg, .gif, .webp, .svg, .ico, .txt, .xml)
     */
    '/((?!api|_next/static|_next/image|favicon|assets|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|txt|xml)$).*)',
  ],
};
