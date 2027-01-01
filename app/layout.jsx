import '../src/styles.css';
import { siteUrl } from '../src/config.js';
import SchemaMarkup from '../src/components/SchemaMarkup.jsx';
import { AppShell } from '../src/components/AppShell.jsx';
import Script from 'next/script';
import { registerEdgeBindings } from '../src/utils/registerEdgeBindings.js';

registerEdgeBindings();


export const metadata = {
  title: "Banarasi Sarees and Suits for Wholesale & Export | Weave 365",
  description:
    "Wholesale Banarasi sarees and suits for boutiques, retailers, sourcing partners and white label brands. Flexible MOQ. Global shipping & dropshipping support.",
  keywords: [
    "wholesale banarasi sarees",
    "wholesale saree supplier",
    "banarasi silk saree wholesale",
    "saree wholesaler online India",
    "bulk saree order",
    "banarasi saree manufacturer",
    "weave 365",
  ],
  metadataBase: new URL(siteUrl),
  alternates: {
    canonical: siteUrl,
  },
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
  },
  openGraph: {
    title: "Banarasi Sarees and Suits for Wholesale & Export | Weave 365",
    description:
      "Wholesale Banarasi sarees and suits for boutiques, retailers, sourcing partners and white label brands. Flexible MOQ. Global shipping & dropshipping support.",
    url: siteUrl,
    siteName: "Weave 365",
    images: [
      {
        url: `${siteUrl}/og-image.png`,
        secureUrl: `${siteUrl}/og-image.png`,
        type: 'image/png',
        width: 1200,
        height: 630,
        alt: "Banarasi Sarees and Suits for Wholesale & Export | Weave 365",
      },
    ],
    type: "website",
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: "Banarasi Sarees and Suits for Wholesale & Export | Weave 365",
    description:
      "Wholesale Banarasi sarees and suits for boutiques, retailers, sourcing partners and white label brands. Flexible MOQ. Global shipping & dropshipping support.",
    images: [`${siteUrl}/og-image.png`],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
    },
  },
  icons: {
    icon: [
      { url: '/favicon.png', sizes: '48x48', type: 'image/png' },
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
    ],
    shortcut: '/favicon.png',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      prefix="og: https://ogp.me/ns#"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <link
          rel="preload"
          href="/fonts/manrope-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Lora:wght@400&display=swap"
        />
        <link rel="preconnect" href="https://assets.weave365.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://assets.weave365.com" />
        <SchemaMarkup />
      </head>
      <body suppressHydrationWarning>
        <AppShell>
          {children}
        </AppShell>
        {/* Google tag (gtag.js) - production hostnames only, excluding /admin */}
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            if (typeof window !== 'undefined') {
              var __w365Host = window.location.hostname;
              var __w365Prod = __w365Host === 'www.weave365.com' || __w365Host === 'weave365.com';
              var __w365IsAdminPath = window.location.pathname.startsWith('/admin');
              window['ga-disable-G-4K369BHS5L'] = !__w365Prod || __w365IsAdminPath;
              if (__w365Prod && !__w365IsAdminPath) {
                window.dataLayer = window.dataLayer || [];
                window.gtag = window.gtag || function(){ window.dataLayer.push(arguments); };
                var s = document.createElement('script');
                s.async = true;
                s.src = 'https://www.googletagmanager.com/gtag/js?id=G-4K369BHS5L';
                document.head.appendChild(s);
                window.gtag('js', new Date());
                window.gtag('config', 'G-4K369BHS5L');
              }
            }
          `}
        </Script>
      </body>
    </html>
  );
}
