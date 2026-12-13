/**
 * @file partnerProgramData.js
 * @description Structured copy, hero UI showcase presets, packaging options, and comparison matrix
 * for White Label Brands and Sourcing Partners landing pages.
 */

import {
  Boxes,
  Coins,
  Compass,
  Factory,
  Image,
  ScanSearch,
  ShieldCheck,
  Tags,
  Truck,
} from '../icons.jsx';

export const partnerPages = {
  'white-label': {
    slug: 'white-label',
    metaTitle: 'White Label Banarasi Sarees & Suits Brand Program | Weave 365',
    metaDescription:
      'Build a high-margin ethnic wear business with authentic Banarasi sarees and suits from Varanasi. Weave 365 provides direct loom sourcing, unbranded HD catalogues, white label support, and blind dropshipping to your customers.',
    badge: 'Private Label Program',
    h1: 'Sell Authentic Banarasi Weaves Under Your Own Brand',
    intro:
      'Launch or scale your ethnic boutique with direct Varanasi loom sourcing, unbranded HD digital catalogues, branded packaging support, and 100% blind dropshipping to your clients.',
    role:
      'A White Label Brand owns customer trust, brand identity, product curation, and retail growth, while Weave 365 acts as your silent, direct-from-loom manufacturing and white-label fulfillment backbone.',
    ctaText: 'Start White Label Inquiry',
    ctaRoute: 'bulk-inquiry',
    heroImage: 'https://assets.weave365.com/assets/banner/collab-brand-hero2.jpg',
    heroShowcase: {
      ariaLabel:
        'Mobile preview of Weave 365 Order Tracking delivery timeline alongside White Label Banarasi silk catalog swatches.',
      leftCardTitle: 'White Label Catalog',
      backdropImage: '/boutique-hero.webp',
      secondaryImage: '/reseller_premium_catalog_display.webp',
      url: 'weave365.com/order-tracking',
      orderNumber: '#W365-8492',
      orderDate: '13 Dec 2026',
      activeStepIndex: 3,
      statusMessage:
        'Great news! Your saree shipment has been shipped from our Varanasi center with blind brand packaging.',
      updatedAt: 'Updated: 13 Dec, 06:10 PM',
      shipping: {
        carrier: 'DHL Express',
        awb: 'W365849201',
      },
      address: {
        recipient: 'Atelier Silk Boutique',
        line: '482 Mercer St, Suite 4B',
        cityPin: 'New York, NY • 10013',
      },
    },
    pillars: [
      {
        code: 'Margin',
        title: '40% – 70% Net',
        line: 'Direct Varanasi loom wholesale pricing built for 2.0x to 3.0x luxury retail markups.',
        image: '/reseller_premium_catalog_display.webp',
        icon: Coins,
      },
      {
        code: 'Branding',
        title: 'Private Label Packaging',
        line: 'Custom brand tags, woven labels, and foil-stamped gift boxes tailored to your label.',
        image: 'https://assets.weave365.com/assets/banner/sourcing-partner/banarasi-muslin-dispatch.avif',
        icon: Tags,
      },
      {
        code: 'Media',
        title: 'Unbranded HD Catalogs',
        line: 'Watermark-free product photography and reels ready for WhatsApp, Instagram, and your store.',
        image: '/boutique-hero.webp',
        icon: Image,
      },
      {
        code: 'Fulfillment',
        title: 'Blind Worldwide Dropship',
        line: 'Direct client dispatch across 45+ countries with zero Weave 365 branding or invoices.',
        image: '/artisan_at_loom_premium.webp',
        icon: Truck,
      },
    ],
    responsibilities: [
      'Build your brand positioning and customer pricing strategy.',
      'Curate Banarasi saree and suit collections for your target customers.',
      'Provide your logo and brand artwork for custom tags and packaging.',
      'Market your brand through WhatsApp, social media, marketplaces, or your own website.',
      'Manage customer enquiries, sales, and after-sales support.',
      'Set your retail prices and profit margins.',
    ],
    accountability: [
      'Supply authentic Banarasi sarees and suits sourced from Varanasi.',
      'Strict Zero-Poaching Guarantee, your customers always remain your customers.',
      'Perform a 5-point quality inspection before every dispatch.',
      'Pack every order using your approved branded packaging.',
      'Provide custom tagging, White Label fulfilment, and blind shipping.',
      'Maintain live stock availability and updated White Label catalogues.',
    ],
    guide: [
      {
        step: '01',
        title: 'Choose Your Collection',
        content:
          'Browse our ready-stock catalogue of authentic Banarasi sarees and suits, including Katan Silk, Organza, Chanderi, Georgette, Tissue, Soft Silk and unstitched suit sets. Select products based on fabric, weave, colour, design, and wholesale price.',
        image: '/reseller_premium_catalog_display.webp',
        icon: Compass,
      },
      {
        step: '02',
        title: 'Add Your Brand Identity',
        content:
          'We customise your orders with your brand name using custom tags, brand labels, branded packaging, and branding materials, helping you build your own ethnic wear brand while maintaining complete brand confidentiality.',
        image: 'https://assets.weave365.com/assets/banner/sourcing-partner/banarasi-muslin-dispatch.avif',
        icon: Tags,
      },
      {
        step: '03',
        title: 'Share, Download & List Products',
        content:
          'Access high-resolution, unbranded product images and catalogues to share on WhatsApp, Instagram, Facebook, and online marketplaces, or list products on your own website without Weave 365 branding. Start selling without holding inventory.',
        image: '/boutique-hero.webp',
        icon: Image,
      },
      {
        step: '04',
        title: 'Blind Fulfilment & Shipping',
        content:
          'After you receive an order, we pack your products using your branded packaging and dispatch them directly to your customer. Every shipment is sent with blind fulfilment, without Weave 365 branding, helping you deliver a consistent branded customer experience.',
        image: '/banarasi_loom_detail.webp',
        icon: Truck,
      },
    ],
    faqs: [
      {
        q: 'What is included in the Weave 365 White Label Program?',
        a: 'The Weave 365 White Label Program includes unbranded HD catalogues, direct wholesale access to authentic Banarasi sarees and suits, custom tags, brand labels, branded packaging, White Label fulfilment, and blind dropshipping directly to your customers.',
      },
      {
        q: 'What is the Minimum Order Quantity (MOQ) for custom branded products?',
        a: 'We offer flexible MOQs starting from 5 to 10 pieces for White Label packaging. For custom branding, the initial setup requires a minimum order of 200 custom tags, which are securely stored at our fulfilment centre for future orders.',
      },
      {
        q: 'Will Weave 365 contact or sell directly to my customers?',
        a: 'No. We follow a strict Zero-Poaching Policy. Your customers always remain your customers. Every order is shipped through blind fulfilment using your brand name, and no Weave 365 invoices, promotional materials, or branding are included in the shipment.',
      },
      {
        q: 'What is required before placing a White Label order?',
        a: 'Before placing a White Label order, you need to finalise your brand name, provide your logo artwork, approve your custom tags and packaging design, and complete the initial custom tag setup. Once your branding materials are ready, all future orders can be fulfilled under your brand.',
      },
      {
        q: 'How do the unbranded White Label catalogues work?',
        a: 'After joining the Weave 365 White Label Program, you receive access to high-resolution, unbranded product images and catalogues of authentic Banarasi sarees and suits. You can add your own logo, pricing, and branding before sharing them on WhatsApp, Instagram, Facebook, online marketplaces, or your own website.',
      },
    ],
  },
  'sourcing-partners': {
    slug: 'sourcing-partners',
    metaTitle: 'Sourcing Partners for Banarasi Sarees & Suits | Weave 365',
    metaDescription:
      'Become a Banarasi saree and suit sourcing partner with Weave 365. Coordinate weavers, MOQ, wholesale pricing, catalog support, quality checks, stock updates, and dispatch.',
    badge: 'Backend Supply Chain Network',
    h1: 'Direct Loom Sourcing for Wholesale & Export Buyers',
    intro:
      'Bridge global boutique demand with Varanasi master weaving looms. Coordinate custom production, 5-point quality inspection, tiered MOQ pricing slabs, and on-time dispatch.',
    role:
      'A Sourcing Partner coordinates, inspects, and manages the supply chain between artisan looms, master weavers, wholesalers, boutiques, and export networks.',
    ctaText: 'Sourcing Inquiry',
    ctaRoute: 'bulk-inquiry',
    heroImage: 'https://assets.weave365.com/assets/banner/weaver-partner.jpg',
    heroShowcase: {
      ariaLabel:
        'Mobile preview of Weave 365 Order Tracking delivery timeline alongside Varanasi handloom catalog swatches.',
      leftCardTitle: 'Varanasi Loom',
      backdropImage: '/artisan_at_loom_premium.webp',
      secondaryImage: '/banarasi_loom_detail.webp',
      url: 'weave365.com/order-tracking',
      orderNumber: '#W365-4108',
      orderDate: '13 Dec 2026',
      activeStepIndex: 2,
      statusMessage:
        'Your order is in process! Pieces are undergoing 5-point zari inspection and packaging at our Varanasi hub.',
      updatedAt: 'Updated: 13 Dec, 06:10 PM',
      shipping: {
        carrier: 'DTDC Priority',
        awb: 'D2008373643',
      },
      address: {
        recipient: 'Royal Zari Emporium',
        line: '142 Linking Road, Bandra West',
        cityPin: 'Mumbai, Maharashtra • 400050',
      },
    },
    pillars: [
      {
        code: 'MOQ',
        title: 'Flexible Tiered Slabs',
        line: 'Wholesale MOQ slabs tailored for boutiques, multi-store buyers, and export volume.',
        image: '/banarasi_loom_detail.webp',
        icon: Boxes,
      },
      {
        code: 'QC',
        title: '5-Point Loom Inspection',
        line: 'Every saree and suit audited for silk purity, zari grade, weave density, and finish.',
        image: 'https://assets.weave365.com/assets/banner/sourcing-partner/banarasi-zari-inspection.avif',
        icon: ShieldCheck,
      },
      {
        code: 'Stock',
        title: 'Real-Time Loom Sync',
        line: 'Live weaver cluster availability updates so you commit bulk orders with certainty.',
        image: '/wholesale-banarasi-saree-hero.webp',
        icon: ScanSearch,
      },
      {
        code: 'Sourcing',
        title: 'Direct Artisan Weavers',
        line: 'Direct Varanasi loom-gate pricing with zero middleman markups or hidden broker fees.',
        image: '/artisan_at_loom_premium.webp',
        icon: Factory,
      },
    ],
    responsibilities: [
      'Coordinate directly with weavers and master artisans',
      'Arrange latest Banarasi saree and suit weave collections',
      'Negotiate wholesale pricing, MOQ slabs, and fabric quality',
      'Maintain live stock availability and inventory communication',
      'Track production and dispatch timelines',
      'Inspect product quality before final packaging',
    ],
    accountability: [
      'Correct product delivery & weave specification match',
      'Consistent quality maintenance across bulk lots',
      'On-time dispatch SLA enforcement',
      'Transparent & competitive wholesale pricing',
      'Low defect ratio & instant replacement policy',
      'Ethical sourcing & genuine Banarasi artisan welfare',
    ],
    guide: [
      {
        step: '01',
        title: 'Weaver & Loom Coordination',
        content:
          'Link buyer demand directly with authentic Varanasi weaving looms, clarifying silk purity, zari grade, colorways, and weave readiness before orders begin.',
        image: '/artisan_at_loom_premium.webp',
        icon: Factory,
      },
      {
        step: '02',
        title: 'Quality Documentation & Specs',
        content:
          'Audit zari purity, finishing, fabric weight, and weave density. Document catalog specs and photographs so buyers receive identical pieces.',
        image: 'https://assets.weave365.com/assets/banner/sourcing-partner/banarasi-zari-inspection.avif',
        icon: ScanSearch,
      },
      {
        step: '03',
        title: 'Timeline & Logistics Control',
        content:
          'Track loom weaving progress, dyeing schedules, finishing, and dispatch risks to guarantee order fulfillment for boutique launches and export shipments.',
        image: '/wholesale-banarasi-saree-hero.webp',
        icon: Truck,
      },
      {
        step: '04',
        title: 'Bulk & Custom Sourcing',
        content:
          'Support bulk orders with clear MOQ slabs, custom color dyeing, motif customization, and alternate suggestions when stock shifts.',
        image: 'https://assets.weave365.com/assets/banner/sourcing-partner/banarasi-muslin-dispatch.avif',
        icon: Boxes,
      },
    ],
    faqs: [
      {
        q: 'Who is a Sourcing Partner best suited for?',
        a: 'This role is designed for textile professionals, agents, and coordinators with strong manufacturer/artisan connections in Varanasi who can manage quality control, stock updates, and dispatch accuracy.',
      },
      {
        q: 'Does a Sourcing Partner build their own consumer brand?',
        a: 'Not primarily. Sourcing partners focus on backend supply chain efficiency, quality control, loom coordination, and bulk fulfillment rather than consumer-facing retail branding.',
      },
      {
        q: 'Can Sourcing Partners manage custom bulk orders for export?',
        a: 'Yes. Custom bulk sourcing—including silk certification, custom colorways, zari customization, and export packaging—is a core capability of our sourcing partner network.',
      },
    ],
  },
};

export const comparisonData = [
  {
    feature: 'Primary Focus',
    whiteLabel: 'Frontend Retail Brand, Marketing & Customer Retention',
    sourcingPartner: 'Backend Supply Chain, Weaver Coordination & QC',
    traditionalRetail: 'Reselling Generic Stock from Wholesalers',
  },
  {
    feature: 'Product Branding',
    whiteLabel: '100% Your Brand (Custom Packaging, Invoices & Cards)',
    sourcingPartner: 'Unbranded / Mill Tags for Bulk Trade',
    traditionalRetail: 'Third-party Mill / Supplier Branding',
  },
  {
    feature: 'Marketing Assets',
    whiteLabel: 'Unbranded HD Photos, Video Clips & Digital Catalogs',
    sourcingPartner: 'Technical Spec Sheets & Live Inventory Lists',
    traditionalRetail: 'Low-res Supplier Photos with Watermarks',
  },
  {
    feature: 'Order Fulfillment',
    whiteLabel: 'Blind Direct Shipping to End-Clients under Your Brand',
    sourcingPartner: 'Bulk Warehouse / Dispatch to Retailers & Exporters',
    traditionalRetail: 'Self-handling & Storage in Local Store',
  },
  {
    feature: 'Profit Margin Potential',
    whiteLabel: '40% – 65% Net Margins (2.0x – 3.0x Retail Markup)',
    sourcingPartner: 'High-Volume Wholesale Spread & Sourcing Commissions',
    traditionalRetail: '15% – 25% Limited Margin After Middlemen',
  },
];
