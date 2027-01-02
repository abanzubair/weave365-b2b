/**
 * @file landingFaqs.js
 * @description Single source of truth for landing page FAQs so visible UI copy
 * and FAQPage JSON-LD structured data stay in strict parity.
 */

import { BUSINESS_FACTS } from './businessFacts.js';

export const DROPSHIPPING_FAQS = [
  {
    q: 'How does the Weave 365 Saree & Suit Dropshipping program work?',
    a: 'Resellers can browse our live catalog of Banarasi sarees and suits. You share the designs with your buyers using our tools. You collect the payment from your customer (with your own profit margin added), and place the order on our website with their delivery details. We ship the items directly to them under your name.',
  },
  {
    q: 'Is the dropshipping program really free?',
    a: 'Yes, our dropshipping program is 100% free. There are no registration costs, setup charges, monthly subscription fees, or minimum sales targets. Anyone can start dropshipping sarees and suits immediately.',
  },
  {
    q: 'How do I earn profit with saree & suit dropshipping?',
    a: 'Weave 365 only charges you the price listed on our website. Before you present or share a product to your prospective buyer, you must add your profit margin. For example, if a Banarasi suit is listed on our site at ₹1,500 and you sell it for ₹2,500, you pay us ₹1,500 and keep the remaining ₹1,000 as your pure profit.',
  },
  {
    q: 'Will my customers know the products are shipped by Weave 365?',
    a: 'Absolutely not. We do completely blind, white-labeled fulfillment. The package sent to your customer will not contain any Weave 365 branding, invoice, or retail pricing details. The sender details on the label will list your business name, ensuring your customers remain loyal to your brand.',
  },
  {
    q: 'Can I dropship internationally?',
    a: 'Yes! We ship Banarasi handlooms globally. You can target customers in the US, UK, Canada, Australia, and UAE. International shipping rates are calculated dynamically at checkout.',
  },
  {
    q: 'How do I use the White-Label Website feature?',
    a: 'Once registered, you can activate your reseller website from the reseller dashboard. You get a personalized subdomain or can link a custom domain. Our system automatically populates it with our live saree and suit catalog, showing prices with your custom markup percentages added.',
  },
];

export const CUSTOM_WEAVING_FAQS = [
  {
    q: 'Can I make only 10 custom Banarasi sarees?',
    a: 'Normally no. Custom loom development is generally not commercially viable for such small quantities. In most cases, 5 to 10 pieces are not sufficient for custom loom development, and existing collections are recommended for orders of 5 to 10 pieces.',
  },
  {
    q: 'What is the minimum order quantity for custom woven Banarasi sarees?',
    a: 'The MOQ generally starts from 15 pieces per design for handloom and 50 pieces per design for powerloom. The exact quantity depends on the design, fabric, and weaving complexity.',
  },
  {
    q: 'Can I provide my own design?',
    a: 'Yes. You can share artwork, sketches, images, CAD files, fabric references, motifs, or design concepts for evaluation.',
  },
  {
    q: 'Are sampling charges applicable?',
    a: 'Yes. Pre-production charges generally apply for design evaluation, technical development, loom setup, sampling, and production planning.',
  },
  {
    q: 'How long does custom Banarasi saree development take?',
    a: 'The timeline depends on the design complexity, sampling requirements, loom preparation, approvals, and production quantity. An estimated schedule is shared after reviewing the design.',
  },
  {
    q: 'Do you manufacture under private label?',
    a: 'Yes. We support custom weaving and private label manufacturing for eligible production quantities.',
  },
];

export const RESELLER_FAQS = [
  {
    q: "Do you provide all types of saree catalogues?",
    a: "Yes. Weave 365 provides direct-from-Varanasi Banarasi catalogues across Katan Silk, Kora Organza, Georgette, Tissue, Mashru Silk, Soft Silk, Satin Silk, and Cotton/Viscose blends — covering Sarees, Suits, Dupattas, Lehengas, and Under 999 collections. Registered resellers can browse the live catalogue on weave365.com, download ready-to-share catalogues, and share directly via WhatsApp Catalogue Sharing."
  },
  {
    q: "Do you provide free product photos and videos for reselling?",
    a: "Yes, for available media on eligible listings. Approved product photos, descriptions, catalogues, and any product videos included on a listing are free for registered resellers to download and share for selling Weave 365 products. Separate custom drape or inspection videos are not offered. Materials must only be used for genuine sales of Weave 365 products — never for unrelated products or misleading claims."
  },
  {
    q: "Is registration free with zero investment?",
    a: "Yes. Registration is 100% free for the standard reseller and dropshipping programme — there is no registration fee, setup fee, monthly subscription fee, or minimum sales target. You do not need to buy or hold inventory upfront for eligible dropshipping products."
  },
  {
    q: "What is the minimum order quantity — can I start with a single piece?",
    a: "Yes. Eligible reseller and dropshipping orders can be placed starting from a single piece (1 pc). For wholesale buyers, a flexible 4–5 piece Mix & Match Starter Trial Pack is available at wholesale rates. Custom weaving and private-label orders have separate MOQs (from 15 pcs/design handloom or 50 pcs/design powerloom, confirmed after review)."
  },
  {
    q: "Is Cash on Delivery (COD) available?",
    a: "Yes — Partial COD is available on selected products for India (INR) orders. Orders above ₹300 and under ₹1,000 require a ₹300 online advance, and orders of ₹1,000 or more require a ₹500 online advance (via PhonePe or Cashfree), with the remaining balance payable on delivery. Orders of ₹300 or below, international orders, carts containing any non-COD product, and bulk/custom/private-label orders require full online payment unless approved otherwise."
  },
  {
    q: "Will packaging be done with my own brand name?",
    a: "Yes, for eligible white-label dropshipping orders. Shipments are dispatched blind without Weave 365 branding or wholesale price tags, with your business/sender name on the shipping label, and you issue the customer-facing invoice under your own brand. Custom printed packaging, woven labels, or private-label inserts require a separate arrangement and MOQ."
  },
  {
    q: "Do you deliver directly to my customers?",
    a: "Yes. For dropshipping orders, we dispatch directly from Varanasi to your customer's delivery address across India and worldwide (including USA, UK, UAE, Canada, Australia, Singapore, and Malaysia). Tracking details are shared after dispatch; as the reseller, you share tracking updates and coordinate directly with your customer."
  },
  {
    q: "What is your return and exchange policy?",
    a: "For reseller and dropshipping orders, returns and exchanges are not accepted for change of mind, customer preference, slow-moving stock, incorrect customer addresses, customer refusals, or normal handloom/handmade variations. A replacement, exchange, or return remedy is considered only for an incorrect product supplied by Weave 365 or a verified qualifying manufacturing defect or transit damage — report promptly (within 48 hours of delivery) with a continuous unboxing video showing the sealed parcel and shipping label."
  },
  {
    q: "How long does shipping and delivery take?",
    a: `Orders enter processing after payment verification, with handling taking ${BUSINESS_FACTS.fulfillment.handlingLabel.toLowerCase()}. Estimated courier transit is ${BUSINESS_FACTS.fulfillment.domesticTransitLabel} via ${BUSINESS_FACTS.fulfillment.domesticCouriers.join(', ')}, and ${BUSINESS_FACTS.fulfillment.internationalTransitLabel} via ${BUSINESS_FACTS.fulfillment.internationalCouriers.join(', ')}. Timelines are estimates unless guaranteed in writing, and international customs duties or import taxes are payable separately by the customer/importer.`
  },
  {
    q: "What are the prices — are they GST inclusive and what margin can I keep?",
    a: "For domestic INR textile orders, listed website prices include 5% GST (under HSN 5007 / 5208; international exports are zero-rated — confirm exact GST details on your invoice). Weave 365 only charges the applicable listed reseller price. You set your own customer selling price and keep the difference as your gross margin (before your own business, payment, or marketing costs). Weave 365 does not guarantee any specific sales volume or profit."
  },
  {
    q: "How do I start and what is the reseller signup process?",
    a: "Start free in 4 steps: (1) Register for a free Business & Reseller account on weave365.com (₹0 fee, no monthly charges). (2) Browse live collections and use 'Sell This Product', WhatsApp Catalogue Sharing, or free image/catalogue downloads. (3) Add your own margin and collect payment from your buyer on WhatsApp, Instagram, Facebook, or your own store. (4) Place the single-piece order on weave365.com with your customer's delivery address and your sender/brand name for direct dispatch. Optional paid API plans (Growth Partner / Pro Scale) are also available if you later want automated Shopify or WooCommerce sync."
  },
  {
    q: "What are Weave 365's official business details?",
    a: `Brand: ${BUSINESS_FACTS.brandName} · Legal Entity: ${BUSINESS_FACTS.legalName} · Registered Office: ${BUSINESS_FACTS.address.streetAddress}, ${BUSINESS_FACTS.address.addressLocality}, ${BUSINESS_FACTS.address.addressRegion} ${BUSINESS_FACTS.address.postalCode}, India · GSTIN: ${BUSINESS_FACTS.gstin} · IEC (Export Code): ${BUSINESS_FACTS.iec} · Phone / WhatsApp: +91 8948489484 · Email: ${BUSINESS_FACTS.contact.salesEmail} · Hours: ${BUSINESS_FACTS.openingHoursLabel} · Website: weave365.com.`
  },
  {
    q: "Do I need to maintain stock or buy inventory upfront?",
    a: "No. You do not need to maintain inventory for eligible dropshipping products. You first receive the order from your customer and then place the corresponding order with Weave 365."
  },
  {
    q: "Do I pay Weave 365 before dispatch?",
    a: "Yes. The applicable Weave 365 payment must be received before the reseller or dropshipping order is processed and dispatched, unless different payment terms have been approved in writing."
  },
  {
    q: "Can I issue the customer-facing invoice under my own brand?",
    a: "Yes, where you are selling the product to your customer as the reseller. You are responsible for issuing the customer-facing invoice or other required sales document in your own business name and for meeting your applicable GST, tax, invoicing and record-keeping requirements. Weave 365's invoice to the reseller is separate from the reseller's invoice or sales document to its customer."
  },
  {
    q: "Do you provide a GST invoice?",
    a: "Weave 365 will issue the applicable invoice for the transaction with the reseller, subject to the information required for invoicing. The reseller is responsible for issuing its own customer-facing invoice and complying with its own applicable GST and tax requirements. The reseller should provide correct business and GST details to Weave 365 where required."
  },
  {
    q: "Where can I sell Weave 365 products?",
    a: "You can sell eligible products through channels such as WhatsApp, Instagram, Facebook and your own website or online store. You may use approved Weave 365 product images, product information and white-label catalogues for legitimate sales of Weave 365 products. You are responsible for your own pricing, advertising, customer communication and sales activity."
  },
  {
    q: "Will my customer see Weave 365 branding or wholesale prices?",
    a: "For eligible white-label dropshipping orders, the customer-facing shipment is intended to be presented without Weave 365 branding and without displaying the reseller's wholesale purchase price. The exact packaging and documentation may depend on the applicable fulfilment arrangement. You must not make false claims about the product's origin, manufacturing, certification or brand ownership."
  },
  {
    q: "What are the shipping charges for India and international orders?",
    a: "Eligible reseller and dropshipping orders may qualify for free shipping within India, as stated at the time of order. International shipping charges depend on factors such as destination, parcel weight, dimensions, courier service and applicable rates. International customs duties, import taxes and destination-specific charges are generally separate from the product price and shipping charge and may be payable by the customer or reseller, as applicable."
  },
  {
    q: "What happens if my customer cancels an order?",
    a: "You may request cancellation before Weave 365 has processed or dispatched the order, subject to the applicable order status. Once the order has entered processing, packing or dispatch, cancellation may no longer be possible. The applicable cancellation and refund rules are set out in the Returns, Cancellation & Refunds Policy."
  },
  {
    q: "Do I need to record an unboxing video?",
    a: "For certain incorrect-product, damage or product-defect claims, Weave 365 may require a continuous, unedited unboxing video. Where required, the video should start with the sealed parcel and show the opening and inspection of the product. You should report the issue promptly and provide the evidence requested for verification."
  },
  {
    q: "What does Weave 365 cover?",
    a: "Weave 365 handles the product sourcing, applicable quality checking, packing and fulfilment services included in the order. Where a product supplied by Weave 365 is incorrect or has a verified qualifying defect, the matter may be reviewed under the applicable claim process. Weave 365 does not take responsibility for the reseller's independent customer promises, pricing, advertising or other business decisions."
  },
  {
    q: "Who communicates with the customer?",
    a: "The reseller normally communicates directly with its customer. For dropshipping, Weave 365 handles the fulfilment activities agreed for the order, while the reseller manages the customer relationship. The reseller should keep its customer informed about order and delivery matters."
  },
  {
    q: "Who handles NDR?",
    a: "The reseller is responsible for coordinating with its customer when an NDR is raised. Weave 365 may provide the shipment or NDR information received from the shipping partner. The reseller is responsible for obtaining any required confirmation or information from its customer for re-delivery."
  },
  {
    q: "Who pays RTO charges?",
    a: "For reseller and dropshipping orders, RTO charges caused by customer-side or reseller-side issues are generally payable by the reseller. Examples include customer refusal, an incorrect or incomplete address, or customer unavailability. Where the issue is caused by a fulfilment error attributable to Weave 365, the matter will be reviewed under the applicable process."
  },
  {
    q: "Who pays the return or RTO shipping cost?",
    a: "Where a return or RTO results from a customer-side or reseller-side issue, the applicable return, RTO or additional shipping cost may be charged to the reseller. Where the issue is caused by an incorrect product supplied by Weave 365 or another qualifying fulfilment issue attributable to Weave 365, the applicable cost will be handled under the relevant claim process."
  },
  {
    q: "Who is responsible for customer-related issues?",
    a: "The reseller is responsible for: Customer communication, Customer selling price, Product selection and customer advice, Correct customer and delivery information, Customer-side cancellations and refusals, NDR coordination, Customer-side delivery issues, Claims and communication with the customer. Weave 365 is responsible for the fulfilment activities included in the reseller's order."
  },
  {
    q: "Are there any registration or monthly charges?",
    a: "No. There is no registration fee or monthly subscription fee for the standard reseller and dropshipping programme. Any separately purchased service, custom arrangement or optional service will be governed by its applicable commercial terms."
  },
  {
    q: "Does Weave 365 guarantee my sales or profit?",
    a: "No. Weave 365 provides products and eligible reseller or fulfilment services. It does not guarantee sales volume, customer demand, revenue, gross margin or profit."
  },
  {
    q: "Who is responsible for GST and taxes on my customer sale?",
    a: "You are responsible for your own tax and GST obligations arising from your sale to your customer. This includes determining whether you need to register, issue an invoice, charge GST, maintain records or meet other applicable requirements. Weave 365's tax and invoicing obligations apply to its transaction with you and do not replace your own legal obligations as a reseller."
  }
];

export function buildFaqPageSchema(faqs = []) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };
}
