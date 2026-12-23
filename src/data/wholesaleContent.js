/**
 * @file wholesaleContent.js
 * @description Centralized copy, structured sections, FAQs, and cross-links for
 * `/wholesale` and `/wholesale/products`. All business facts (MOQ, QC, SLA, NAP,
 * hours, couriers, currencies, WhatsApp number) are derived directly from
 * `BUSINESS_FACTS` so there is a single source of truth across the site.
 *
 * Keeping all user-facing strings here makes Phase 2 native `/hi/wholesale`
 * mirroring straightforward.
 */

import { BUSINESS_FACTS } from './businessFacts.js';

export const WHOLESALE_WHATSAPP_NUMBER = BUSINESS_FACTS.contact.whatsapp;

/**
 * Builds a prefilled WhatsApp URL for wholesale inquiries.
 * @param {string} message
 * @returns {string}
 */
export function buildWholesaleWhatsAppUrl(message) {
  const text = encodeURIComponent(String(message || '').trim());
  return `https://wa.me/${WHOLESALE_WHATSAPP_NUMBER}?text=${text}`;
}

/**
 * Shared WhatsApp CTA URL for the `/wholesale` landing page.
 */
export function getLandingWhatsAppUrl() {
  return buildWholesaleWhatsAppUrl(
    `Hi ${BUSINESS_FACTS.brandName} Wholesale team, I'm interested in viewing bulk/set wholesale rates and placing a starter order (${BUSINESS_FACTS.moq.starterTrialPack}). Please share details.`
  );
}

/**
 * Shared WhatsApp CTA URL for a specific product inside the lightbox.
 * @param {Object} params
 * @param {string} params.title
 * @param {string} params.code
 * @param {string} [params.moq]
 * @param {string} [params.shareUrl]
 * @returns {string}
 */
export function getProductWhatsAppUrl({ title, code, moq, shareUrl }) {
  const parts = [
    `Hi ${BUSINESS_FACTS.brandName} Wholesale team, I'd like to inquire about:`,
    title ? `• ${title}` : '',
    code ? `• Code: ${code}` : '',
    moq ? `• MOQ: ${moq}` : '',
    shareUrl ? `• Link: ${shareUrl}` : '',
    'Please share availability and bulk dispatch timeline.',
  ].filter(Boolean);
  return buildWholesaleWhatsAppUrl(parts.join('\n'));
}

export const WHOLESALE_CONTENT = {
  brand: {
    name: BUSINESS_FACTS.brandName,
    logoPath: BUSINESS_FACTS.brandMedia.logo.path,
    city: BUSINESS_FACTS.address.addressLocality,
    state: BUSINESS_FACTS.address.addressRegion,
    hours: BUSINESS_FACTS.openingHoursLabel,
    email: BUSINESS_FACTS.contact.salesEmail,
    phone: BUSINESS_FACTS.contact.phone,
  },

  hero: {
    eyebrow: `Direct from ${BUSINESS_FACTS.address.addressLocality} Looms · B2B Wholesale Sets`,
    title: 'Wholesale Banarasi Sarees Direct from Varanasi',
    subtitle: `Browse real wholesale pricing with clear MOQs. Order a ${BUSINESS_FACTS.moq.starterTrialPack} trial pack or full sets backed by ${BUSINESS_FACTS.qualityControl.label} and GST invoicing.`,
    primaryCta: {
      label: 'Browse All Wholesale',
      href: '/wholesale/products',
    },
    secondaryCta: {
      label: 'WhatsApp Wholesale Desk',
    },
    tertiaryCta: {
      label: 'How It Works',
      href: '#how-wholesale-works',
    },
    trustChips: [
      `Starter Pack: ${BUSINESS_FACTS.moq.starterTrialPack}`,
      `${BUSINESS_FACTS.qualityControl.label}`,
      `Dispatch: ${BUSINESS_FACTS.fulfillment.handlingLabel}`,
      'GST Invoice Included',
    ],
  },

  howItWorks: {
    eyebrow: 'Simple 4-Step Process',
    title: 'How Wholesale Works',
    subtitle: `Built for boutiques, retail showrooms, and exporters ordering directly from ${BUSINESS_FACTS.address.addressLocality}.`,
    steps: [
      {
        step: '01',
        title: 'Browse Live Sets & Real Rates',
        description:
          'View wholesale catalog sets with transparent INR pricing, short SKU codes, and fabric details. Open any design to inspect full specs and MOQ.',
      },
      {
        step: '02',
        title: 'Shortlist & Share on WhatsApp',
        description:
          `Tap any design to zoom into weave texture, copy a direct shareable link, or send a 1-tap inquiry to our ${BUSINESS_FACTS.address.addressLocality} desk.`,
      },
      {
        step: '03',
        title: 'Confirm Stock, GST & Dispatch',
        description:
          `We confirm stock availability, share a formal proforma with GST (${BUSINESS_FACTS.gstin}), and accept ${BUSINESS_FACTS.payments.paymentAccepted}.`,
      },
      {
        step: '04',
        title: '5-Point QC & Fast Shipping',
        description:
          `Every piece passes our ${BUSINESS_FACTS.qualityControl.label} before dispatch in ${BUSINESS_FACTS.fulfillment.handlingLabel} via trusted domestic or air-express partners.`,
      },
    ],
  },

  termsAtAGlance: {
    eyebrow: 'Clear B2B Terms',
    title: 'Wholesale Terms At a Glance',
    subtitle: 'Straightforward policies so you can plan margins, reorders, and seasonal drops with confidence.',
    items: [
      {
        id: 'moq',
        title: 'Flexible MOQ',
        value: BUSINESS_FACTS.moq.starterTrialPack,
        description: `Mix & match a ${BUSINESS_FACTS.moq.starterTrialPackLabel}. Custom weaving starts at ${BUSINESS_FACTS.moq.customWeaving} pieces per design.`,
      },
      {
        id: 'qc',
        title: 'Quality & Purity',
        value: `${BUSINESS_FACTS.qualityControl.checkpoints}-Point QC`,
        description: `Every piece undergoes our ${BUSINESS_FACTS.qualityControl.label} for zari finish, weave tension, selvedge integrity, stain checks, and folding.`,
      },
      {
        id: 'shipping',
        title: 'Pan-India & Export',
        value: BUSINESS_FACTS.fulfillment.handlingLabel,
        description: `India transit: ${BUSINESS_FACTS.fulfillment.domesticTransitLabel} (${BUSINESS_FACTS.fulfillment.domesticCouriers.join(', ')}). Export: ${BUSINESS_FACTS.fulfillment.internationalTransitLabel} (${BUSINESS_FACTS.fulfillment.internationalCouriers.slice(0, 4).join(', ')}).`,
      },
      {
        id: 'payments',
        title: 'GST & Payments',
        value: 'Multi-Currency',
        description: `Formal GST invoices issued by ${BUSINESS_FACTS.legalName}. Accepted currencies: ${BUSINESS_FACTS.payments.currenciesAccepted}.`,
      },
    ],
  },

  catalog: {
    eyebrow: 'Wholesale Catalog',
    title: 'Wholesale Sarees & Ready Stock',
    subtitle:
      'Transparent INR wholesale rates direct from Varanasi. Click any design for zoomable full-screen inspection, MOQ details, and 1-tap WhatsApp inquiry.',
    emptyTitle: 'Fresh wholesale designs are being updated',
    emptyDescription:
      'No products match the current filter right now. Clear filters to view available inventory, or message our wholesale desk on WhatsApp for the latest loom arrivals.',
    emptyCta: 'Message Wholesale Desk',
    resetFiltersLabel: 'Clear all filters',
    searchPlaceholder: 'Search by title, fabric, or SKU code…',
    allFabricsLabel: 'All Fabrics',
    sortOptions: [
      { value: 'newest', label: 'Newest Arrivals' },
      { value: 'price_asc', label: 'Price: Low to High' },
      { value: 'price_desc', label: 'Price: High to Low' },
    ],
    summaryLabels: {
      totalLots: 'Active Designs',
      priceRange: 'Wholesale Range',
      fabrics: 'Distinct Fabrics',
      moq: 'MOQ',
      latestRestock: 'Latest Restock',
    },
    viewAllLabel: 'View All Wholesale',
  },

  lightbox: {
    dialogLabel: 'Wholesale product viewer',
    closeLabel: 'Close viewer',
    prevProductLabel: 'Previous product',
    nextProductLabel: 'Next product',
    prevImageLabel: 'Previous image',
    nextImageLabel: 'Next image',
    zoomInLabel: 'Zoom in to inspect weave',
    zoomOutLabel: 'Fit image to screen',
    zoomHint: 'Click image to zoom · ← / → to browse products',
    whatsappCta: 'Inquire on WhatsApp',
    copyLinkLabel: 'Copy Link',
    copiedLabel: 'Link Copied',
    fabricLabel: 'Fabric',
    weaveLabel: 'Weave',
    moqLabel: 'MOQ',
    unitFallback: 'per piece',
    specsNoteLabel: 'Note',
    priceSuffix: 'wholesale',
  },

  faqs: {
    eyebrow: 'Buyer Questions',
    title: 'Frequently Asked Questions',
    subtitle: 'Practical answers about MOQs, fabric guarantees, GST billing, and shipping timelines.',
    items: [
      {
        question: 'What is the minimum order quantity (MOQ) for wholesale orders?',
        answer: `For first-time B2B buyers, our Starter Trial Pack is ${BUSINESS_FACTS.moq.starterTrialPack} — you can mix and match across eligible fabrics at wholesale rates. Open any product card to see its exact MOQ and set size. Private loom custom weaving and custom dyeing start at ${BUSINESS_FACTS.moq.customWeaving} pieces per design.`,
      },
      {
        question: 'Do you guarantee color accuracy and consistent dye batches?',
        answer:
          'We photograph every wholesale design under neutral studio lighting so colors stay true to the loom finish. Minor 5–8% shade variation can occur across screens or hand-dyed batches, and matching dye batches are grouped together when packed. Before dispatch on bulk orders, you can request a quick video check on WhatsApp.',
      },
      {
        question: 'How do you verify fabric purity and weaving quality?',
        answer: `Each wholesale saree set is inspected directly at our ${BUSINESS_FACTS.address.addressLocality} facility using a ${BUSINESS_FACTS.qualityControl.label} covering weave consistency, zari finish, border alignment, blouse piece cut, and fabric integrity. Fabric composition (pure silk, silk blend, katan, organza, tissue, georgette, etc.) is stated transparently on every catalog card.`,
      },
      {
        question: 'Will I receive a proper GST invoice for my business?',
        answer: `Yes. Every domestic wholesale order is billed under ${BUSINESS_FACTS.legalName} (GSTIN: ${BUSINESS_FACTS.gstin}) with HSN codes (${BUSINESS_FACTS.fulfillment.hsCodes.join(', ')}) so you can claim full input tax credit. Export shipments include commercial invoice and packing list under IEC ${BUSINESS_FACTS.iec}.`,
      },
      {
        question: 'How do domestic India shipping and international export work?',
        answer: `Domestic India orders dispatch via ${BUSINESS_FACTS.fulfillment.domesticCouriers.join(', ')} with typical transit of ${BUSINESS_FACTS.fulfillment.domesticTransitLabel}. International wholesale exports ship air-express via ${BUSINESS_FACTS.fulfillment.internationalCouriers.join(', ')} to ${BUSINESS_FACTS.fulfillment.exportMarkets.join(', ')} with transit of ${BUSINESS_FACTS.fulfillment.internationalTransitLabel}.`,
      },
      {
        question: 'What are the usual dispatch and lead times?',
        answer: `Ready-stock wholesale orders typically dispatch within ${BUSINESS_FACTS.fulfillment.handlingLabel} after payment confirmation and QC check. Custom-woven or custom-dyed orders (${BUSINESS_FACTS.moq.customWeaving}+ pcs per design) require loom scheduling — our desk confirms exact lead times on WhatsApp before you finalize.`,
      },
    ],
  },

  crossLinks: {
    eyebrow: 'Explore More',
    title: 'Continue Sourcing with Weave 365',
    items: [
      {
        href: '/wholesale-banarasi-sarees',
        eyebrow: 'Manufacturer & Export',
        title: 'Wholesale Banarasi Sarees',
        description:
          'Direct loom sourcing guide, export specs, and bulk production capabilities from Varanasi.',
        cta: 'Explore Banarasi Hub',
      },
      {
        href: '/sarees',
        eyebrow: 'Single-Piece & Retail',
        title: 'Shop Single-Piece Sarees',
        description:
          'Browse our ready-to-ship saree collection with 1-piece ordering and reseller dropshipping.',
        cta: 'View Sarees',
      },
      {
        href: '/blog/category/wholesale-guides',
        eyebrow: 'Buyer Guides',
        title: 'Wholesale Sourcing Guides',
        description:
          'Playbooks on Banarasi fabric grading, boutique pricing margins, and seasonal inventory planning.',
        cta: 'Read Guides',
      },
    ],
  },

  finalCta: {
    title: 'Need a Custom Assortment or Live Video Check?',
    description: `Connect directly with our ${BUSINESS_FACTS.address.addressLocality} wholesale desk (${BUSINESS_FACTS.openingHoursLabel}) for curated sets, export quotes, or ${BUSINESS_FACTS.moq.customWeaving}-piece custom weaving.`,
    primaryLabel: 'Browse All Wholesale',
    primaryHref: '/wholesale/products',
    secondaryLabel: 'Chat on WhatsApp',
  },
};

export default WHOLESALE_CONTENT;
