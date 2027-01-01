import os from 'os';

const getLocalIPs = () => {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    const list = interfaces[name];
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
};

const localIPs = getLocalIPs();

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ['@heroicons/react'],
  },
  allowedDevOrigins: [
    'localhost',
    'localhost:3000',
    '127.0.0.1',
    '127.0.0.1:3000',
    ...localIPs,
    ...localIPs.map(ip => `${ip}:3000`),
  ],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin-allow-popups',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
          },
          {
            key: 'Content-Security-Policy',
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://sdk.cashfree.com https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com https://www.paypalobjects.com https://*.paypalobjects.com https://www.googletagmanager.com https://www.google-analytics.com https://static.cloudflareinsights.com https://apis.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://sdk.cashfree.com https://*.paypal.com https://*.paypalobjects.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://*.supabase.co https://sdk.cashfree.com https://*.paypal.com https://*.paypalobjects.com https://assets.weave365.com https://drive.google.com https://lh3.googleusercontent.com https://*.googleusercontent.com https://www.googletagmanager.com https://www.google-analytics.com https://www.gstatic.com; media-src 'self' data: blob: https://assets.weave365.com; connect-src 'self' https://*.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://*.paypal.com https://*.sandbox.paypal.com https://*.paypalobjects.com https://c.paypal.com https://*.supabase.co wss://*.supabase.co https://assets.weave365.com https://www.google-analytics.com https://analytics.google.com https://www.googletagmanager.com https://api.resend.com https://cloudflareinsights.com https://*.cloudflareinsights.com https://apis.google.com https://www.google.com; frame-src 'self' https://sdk.cashfree.com https://*.cashfree.com https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com https://*.sandbox.paypal.com https://*.paypalobjects.com https://ecom-template-1-tau.vercel.app https://50k-gamma.vercel.app https://e-com-template-3.vercel.app https://www.youtube.com https://player.vimeo.com https://apis.google.com https://www.google.com; frame-ancestors 'self' https://ecom-template-1-tau.vercel.app https://50k-gamma.vercel.app https://e-com-template-3.vercel.app; object-src 'none'; base-uri 'self'; form-action 'self' https://*.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://*.paypal.com https://*.sandbox.paypal.com;",
          },
        ],
      },
      {
        source: '/fonts/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/assets/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
      {
        source: '/api/v1/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization, X-API-Key' },
        ],
      },
      {
        source: '/api/developer/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization, X-API-Key' },
        ],
      },
      {
        source: '/api/catalog',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization' },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/login',
        destination: '/signup?mode=login',
        permanent: false,
      },
      {
        source: '/register',
        destination: '/signup?mode=register',
        permanent: false,
      },
      {
        source: '/store',
        destination: '/resell-sarees-online',
        permanent: true,
      },
      {
        source: '/custom-woven',
        destination: '/custom-weaving',
        permanent: true,
      },
      {
        source: '/weaver-onboarding',
        destination: '/sell-banarasi-sarees',
        permanent: true,
      },
      {
        source: '/become-a-supplier',
        destination: '/sell-banarasi-sarees',
        permanent: true,
      },
      {
        source: '/reseller-banarasi-sarees',
        destination: '/resell-sarees-online',
        permanent: true,
      },
      {
        source: '/private-label',
        destination: '/white-label',
        permanent: true,
      },
      {
        source: '/banarasi-sarees/occasion',
        destination: '/sarees',
        permanent: true,
      },
      {
        source: '/banarasi-sarees',
        destination: '/sarees',
        permanent: true,
      },
      {
        source: '/banarasi-suits',
        destination: '/suits',
        permanent: true,
      },
      {
        source: '/banarasi-lehengas',
        destination: '/lehengas',
        permanent: true,
      },
      {
        source: '/banarasi-dupattas',
        destination: '/dupattas',
        permanent: true,
      },
      {
        source: '/banarasi-ghararas',
        destination: '/ghararas',
        permanent: true,
      },
      {
        source: '/banarasi-fabrics',
        destination: '/catalogue',
        permanent: true,
      },
      {
        source: '/fabrics',
        destination: '/catalogue',
        permanent: true,
      },
      {
        source: '/fabric',
        destination: '/catalogue',
        permanent: true,
      },
      {
        source: '/saree',
        destination: '/sarees',
        permanent: true,
      },
      {
        source: '/suit',
        destination: '/suits',
        permanent: true,
      },
      {
        source: '/lehenga',
        destination: '/lehengas',
        permanent: true,
      },
      {
        source: '/dupatta',
        destination: '/dupattas',
        permanent: true,
      },
      {
        source: '/gharara',
        destination: '/ghararas',
        permanent: true,
      },
      {
        source: '/wholesale-banarasi-sarees-in-varanasi',
        destination: '/wholesale-banarasi-sarees',
        permanent: true,
      },
      {
        source: '/home',
        destination: '/',
        permanent: true,
      },
      {
        source: '/wholesale-under-999/:id',
        destination: '/under-999/:id',
        permanent: true,
      },
      {
        source: '/product/:id',
        destination: '/saree/:id',
        permanent: true,
      },
      {
        source: '/under%20999/:id',
        destination: '/under-999/:id',
        permanent: true,
      },
      {
        source: '/under 999/:id',
        destination: '/under-999/:id',
        permanent: true,
      },
      // Legacy / renamed Weave 365 URLs flagged by GSC 404 audit (1 Jan 2027)
      {
        source: '/wholesale-banarasi-suits',
        destination: '/suits',
        permanent: true,
      },
      {
        source: '/wholesale-banarasi-fabrics',
        destination: '/catalogue',
        permanent: true,
      },
      {
        source: '/wholesale-banarasi-lehengas',
        destination: '/lehengas',
        permanent: true,
      },
      {
        source: '/wholesale-under-999',
        destination: '/under-999',
        permanent: true,
      },
      {
        source: '/contact-us',
        destination: '/contact',
        permanent: true,
      },
      {
        source: '/early-access',
        destination: '/signup',
        permanent: true,
      },
      {
        source: '/partner-program',
        destination: '/sourcing-partners',
        permanent: true,
      },
      {
        source: '/wholesale-partner-program',
        destination: '/sourcing-partners',
        permanent: true,
      },
      {
        source: '/trusted-partner-registration',
        destination: '/sell-banarasi-sarees',
        permanent: true,
      },
      {
        source: '/vendor-registration',
        destination: '/sell-banarasi-sarees',
        permanent: true,
      },
      {
        source: '/vendor-onboarding',
        destination: '/sell-banarasi-sarees',
        permanent: true,
      },
      {
        source: '/weaver-registration',
        destination: '/sell-banarasi-sarees',
        permanent: true,
      },
      {
        source: '/white-label-brands',
        destination: '/white-label',
        permanent: true,
      },
      {
        source: '/custom-branded-saree-catalog-india',
        destination: '/white-label',
        permanent: true,
      },
      {
        source: '/banarasi-saree-dropshipping-for-resellers',
        destination: '/dropshipping',
        permanent: true,
      },
      {
        source: '/unmarked-packaging-banarasi-saree-supplier',
        destination: '/dropshipping',
        permanent: true,
      },
      {
        source: '/new-arrival-banarasi-sarees-online',
        destination: '/new-arrivals',
        permanent: true,
      },
      {
        source: '/banarasi-saree-manufacturer-for-bulk-orders',
        destination: '/wholesale-banarasi-sarees',
        permanent: true,
      },
      {
        source: '/reseller-vs-wholesaler-banarasi-saree-pricing',
        destination: '/resell-sarees-online',
        permanent: true,
      },
      {
        source: '/low-moq-banarasi-sarees-for-resellers',
        destination: '/wholesale-banarasi-sarees',
        permanent: true,
      },
      {
        source: '/handloom-vs-semi-handloom-vs-powerloom-guide',
        destination: '/handloom-vs-powerloom-guide',
        permanent: true,
      },
      {
        source: '/blog/free-banarasi-saree-buying-guide-for-kashi-visitors',
        destination: '/blog/banarasi-saree-buying-guide-for-kashi-visitors',
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/sitemap.xml',
        destination: '/api/sitemap.xml',
      },
      {
        source: '/sitemap',
        destination: '/api/sitemap.xml',
      },
      {
        source: '/cdn-cgi/image/:path*',
        destination: 'https://assets.weave365.com/cdn-cgi/image/:path*',
      },
    ];
  },
};

export default nextConfig;
