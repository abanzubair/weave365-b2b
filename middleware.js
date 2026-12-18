import { NextResponse } from 'next/server';

const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://sdk.cashfree.com https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com https://www.paypalobjects.com https://*.paypalobjects.com https://www.googletagmanager.com https://www.google-analytics.com https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://sdk.cashfree.com https://*.paypal.com https://*.paypalobjects.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://*.supabase.co https://sdk.cashfree.com https://*.paypal.com https://*.paypalobjects.com https://assets.weave365.com https://drive.google.com https://lh3.googleusercontent.com https://*.googleusercontent.com https://www.googletagmanager.com https://www.google-analytics.com",
  "media-src 'self' data: blob: https://assets.weave365.com",
  "connect-src 'self' https://*.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://*.paypal.com https://*.sandbox.paypal.com https://*.paypalobjects.com https://c.paypal.com https://*.supabase.co wss://*.supabase.co https://assets.weave365.com https://www.google-analytics.com https://analytics.google.com https://www.googletagmanager.com https://api.resend.com https://cloudflareinsights.com https://*.cloudflareinsights.com",
  "frame-src 'self' https://sdk.cashfree.com https://*.cashfree.com https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com https://*.sandbox.paypal.com https://*.paypalobjects.com https://ecom-template-1-tau.vercel.app https://50k-gamma.vercel.app https://e-com-template-3.vercel.app https://www.youtube.com https://player.vimeo.com",
  "frame-ancestors 'self' https://ecom-template-1-tau.vercel.app https://50k-gamma.vercel.app https://e-com-template-3.vercel.app",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://*.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://*.paypal.com https://*.sandbox.paypal.com",
].join('; ');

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

export function middleware(request) {
  const url = request.nextUrl.clone();
  const host = request.headers.get('host');

  if (host === 'weave365.com') {
    url.hostname = 'www.weave365.com';
    url.port = ''; // Remove port for canonical production redirects
    url.protocol = 'https:';
    const redirectRes = NextResponse.redirect(url, 301);
    return applySecurityHeaders(redirectRes);
  }

  // Return 410 Gone for legacy PrestaShop demo URLs (edge-safe, no upstream hit)
  const pathnameLower = url.pathname.toLowerCase();
  if (
    pathnameLower === '/en' ||
    pathnameLower.startsWith('/en/') ||
    pathnameLower === '/home-accessories' ||
    pathnameLower.startsWith('/home-accessories/')
  ) {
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
  let decodedPath = url.pathname;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {}
  const decodedLower = decodedPath.toLowerCase();
  if (decodedLower === '/sourcing-partners-for-banarasi-sarees-&-suits') {
    const targetUrl = new URL('/sourcing-partners-for-banarasi-sarees-and-suits' + url.search, url.origin);
    return applySecurityHeaders(NextResponse.redirect(targetUrl, 308));
  }
  if (decodedLower.startsWith('/under 999/')) {
    const rest = decodedPath.slice('/under 999/'.length);
    const targetUrl = new URL(`/under-999/${rest}${url.search}`, url.origin);
    return applySecurityHeaders(NextResponse.redirect(targetUrl, 308));
  }

  const requestHeaders = new Headers(request.headers);
  const rawDetectedCountry = request.headers.get('cf-ipcountry') ||
                             request.cf?.country ||
                             request.headers.get('x-vercel-ip-country') ||
                             request.headers.get('x-country-code') ||
                             request.headers.get('geoip-country-code');
  const detectedCountry = rawDetectedCountry ? String(rawDetectedCountry).trim().toUpperCase() : '';
  const hasValidCountry = Boolean(detectedCountry && detectedCountry !== 'XX' && detectedCountry !== 'T1');
  if (hasValidCountry) {
    requestHeaders.set('x-detected-country', detectedCountry);
  }

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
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
     * - static files with file extensions (.webp, .png, .jpg, .svg, .ico, .txt, .xml, .html)
     */
    '/((?!api|_next/static|_next/image|favicon|assets|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|txt|xml|html)$).*)',
  ],
};
