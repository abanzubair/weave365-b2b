/**
 * @file navigationConfig.js
 * @description Single source of truth for Weave 365 top-level header and mobile drawer navigation.
 * 5 balanced 2-column split panels, zero duplicate URLs across menus, keyword-natural anchors.
 */
import { BUSINESS_FACTS } from './businessFacts.js';

export const NAV_MENUS = [
  {
    id: 'collections',
    label: 'COLLECTIONS',
    title: 'Collections',
    align: 'left',
    compact: false,
    activeRoutes: [
      'catalogue',
      'new-arrivals',
      'sarees',
      'suits',
      'lehengas',
      'dupattas',
      'ghararas',
      'under-999',
      'katan-silk-sarees',
      'organza-banarasi-sarees',
      'pure-handloom-banarasi-silk-sarees',
    ],
    columns: [
      {
        heading: 'Shop by Category',
        links: [
          { label: 'All Collections', to: 'catalogue', href: '/catalogue' },
          { label: 'Banarasi Sarees', to: 'sarees', href: '/sarees' },
          { label: 'Banarasi Suits', to: 'suits', href: '/suits' },
          { label: 'Bridal Lehengas', to: 'lehengas', href: '/lehengas' },
          { label: 'Silk Dupattas', to: 'dupattas', href: '/dupattas' },
          { label: 'Banarasi Ghararas', to: 'ghararas', href: '/ghararas' },
        ],
      },
      {
        heading: 'Featured & Craft',
        links: [
          { label: 'New Arrivals', to: 'new-arrivals', href: '/new-arrivals' },
          { label: 'Under ₹999', to: 'under-999', href: '/under-999' },
          { label: 'Katan Silk Sarees', to: 'katan-silk-sarees', href: '/katan-silk-sarees' },
          { label: 'Kora Organza Sarees', to: 'organza-banarasi-sarees', href: '/organza-banarasi-sarees' },
          { label: 'Pure Handloom Silk', to: 'pure-handloom-banarasi-silk-sarees', href: '/pure-handloom-banarasi-silk-sarees' },
        ],
      },
    ],
  },
  {
    id: 'wholesale',
    label: 'WHOLESALE',
    title: 'Wholesale',
    align: 'center',
    compact: false,
    activeRoutes: [
      'wholesale',
      'wholesale/products',
      'wholesale-banarasi-sarees',
      'sourcing-partners',
      'bulk-inquiry',
      'custom-weaving',
      'custom-woven',
      'white-label',
    ],
    columns: [
      {
        heading: 'Bulk & Ready Lots',
        links: [
          { label: 'Wholesale Hub', to: 'wholesale', href: '/wholesale' },
          { label: 'Ready Wholesale Catalog', to: 'wholesale/products', href: '/wholesale/products' },
          { label: 'Banarasi Wholesale & Export', to: 'wholesale-banarasi-sarees', href: '/wholesale-banarasi-sarees' },
          { label: 'Sourcing Partners', to: 'sourcing-partners', href: '/sourcing-partners' },
          { label: 'Bulk & Export Quote', to: 'bulk-inquiry', href: '/bulk-inquiry' },
        ],
      },
      {
        heading: 'Custom & Private Label',
        links: [
          { label: 'Custom Loom Weaving', to: 'custom-weaving', href: '/custom-weaving' },
          { label: 'White Label Manufacturing', to: 'white-label', href: '/white-label' },
        ],
      },
    ],
  },
  {
    id: 'resell',
    label: 'RESELL & API',
    title: 'Resell & API',
    align: 'center',
    compact: true,
    activeRoutes: [
      'resell-sarees-online',
      'resell',
      'dropshipping',
      'reseller-faqs',
      'reseller-dashboard',
      'developer-api',
    ],
    columns: [
      {
        heading: 'Start Without Stock',
        links: [
          { label: 'Resell Sarees Online', to: 'resell-sarees-online', href: '/resell-sarees-online' },
          { label: 'Saree Dropshipping', to: 'dropshipping', href: '/dropshipping' },
          { label: 'Reseller FAQs', to: 'reseller-faqs', href: '/reseller-faqs' },
        ],
      },
      {
        heading: 'Automation & Sync',
        links: [
          { label: 'Developer API & Feeds', to: 'developer-api', href: '/developer-api' },
        ],
      },
    ],
  },
  {
    id: 'guides',
    label: 'GUIDES',
    title: 'Guides',
    align: 'center',
    compact: false,
    activeRoutes: ['blog', 'handloom-vs-powerloom-guide'],
    columns: [
      {
        heading: 'Fabrics & Authenticity',
        links: [
          { label: 'All Guides & Blog', to: 'blog', href: '/blog' },
          {
            label: 'Saree Fabrics & Prices',
            to: 'blog/top-banarasi-saree-fabrics-explained-katan-silk-organza-tissue-mashru-and-more',
            href: '/blog/top-banarasi-saree-fabrics-explained-katan-silk-organza-tissue-mashru-and-more',
          },
          {
            label: 'Mashru vs Katan Silk',
            to: 'blog/mashru-silk-vs-katan-silk',
            href: '/blog/mashru-silk-vs-katan-silk',
          },
          {
            label: 'Handloom vs Powerloom',
            to: 'handloom-vs-powerloom-guide',
            href: '/handloom-vs-powerloom-guide',
          },
          {
            label: 'Banarasi Weaves Guide',
            to: 'blog/banarasi-weaves-guide',
            href: '/blog/banarasi-weaves-guide',
          },
          {
            label: 'Types of Silk Sarees',
            to: 'blog/types-of-silk-sarees-in-india-guide',
            href: '/blog/types-of-silk-sarees-in-india-guide',
          },
        ],
      },
      {
        heading: 'Business & Hinglish',
        links: [
          {
            label: 'Start Saree Business (Home)',
            to: 'blog/how-to-start-a-saree-reselling-business-from-home-in-india',
            href: '/blog/how-to-start-a-saree-reselling-business-from-home-in-india',
          },
          {
            label: 'Asli vs Nakli (Hinglish)',
            to: 'blog/pure-banarasi-saree-kaise-pehchane',
            href: '/blog/pure-banarasi-saree-kaise-pehchane',
          },
          {
            label: 'Business Kaise Start Kare',
            to: 'blog/saree-ka-business-kaise-start-kare',
            href: '/blog/saree-ka-business-kaise-start-kare',
          },
        ],
      },
    ],
  },
  {
    id: 'company',
    label: 'COMPANY',
    title: 'Company',
    align: 'right',
    compact: false,
    activeRoutes: [
      'about',
      'reviews',
      'contact',
      'sell-banarasi-sarees',
      'hi/sell-banarasi-sarees',
      'affiliate-program',
      'collaboration',
    ],
    columns: [
      {
        heading: 'Brand & Trust',
        links: [
          { label: 'About Weave 365', to: 'about', href: '/about' },
          { label: 'Verified Buyer Reviews', to: 'reviews', href: '/reviews' },
          { label: 'Contact Us', to: 'contact', href: '/contact' },
        ],
      },
      {
        heading: 'Work With Us',
        links: [
          { label: 'Sell as Varanasi Weaver', to: 'sell-banarasi-sarees', href: '/sell-banarasi-sarees' },
          { label: 'बनारसी साड़ी बेचें (Hindi)', to: 'hi/sell-banarasi-sarees', href: '/hi/sell-banarasi-sarees' },
          { label: 'Affiliate Program', to: 'affiliate-program', href: '/affiliate-program' },
          { label: 'Brand Collaborations', to: 'collaboration', href: '/collaboration' },
        ],
      },
    ],
  },
];

function normalizeRoutePath(route) {
  return String(route || '')
    .split(/[?#]/)[0]
    .replace(/^\/+|\/+$/g, '');
}

export function isNavMenuActive(menu, route) {
  if (!menu) return false;
  const clean = normalizeRoutePath(route);
  if (!clean || clean === 'home') return false;
  if (menu.id === 'guides' && clean.startsWith('blog/')) {
    return true;
  }
  return Array.isArray(menu.activeRoutes) && menu.activeRoutes.includes(clean);
}

export function isNavLinkCurrent(href, route) {
  const cleanRoute = normalizeRoutePath(route);
  const cleanHref = normalizeRoutePath(href);
  if (!cleanRoute || !cleanHref) return false;
  return cleanRoute === cleanHref;
}

export function buildNavWhatsAppUrl(phone, message) {
  const digits = String(phone || BUSINESS_FACTS.contact.whatsapp).replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : (digits || BUSINESS_FACTS.contact.whatsapp);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message || '')}`;
}
