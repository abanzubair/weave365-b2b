/**
 * AboutPage View
 * Purpose: Renders Weave 365's modern, minimal about experience.
 * Typographic-first layout with zero heavy images, a compact hero header,
 * interactive sourcing comparison widget, metrics grid, procurement standards,
 * founder's quote block, and crawlable SEO structural data.
 */
import React, { useState } from 'react';
import { trackWhatsAppClick } from '../utils/analytics.js';
import {
  ChevronDown,
  Linkedin
} from '../components/icons.jsx';
import { storeConfig, siteUrl } from '../config.js';
import { WhatsappIcon } from '../components/WhatsappIcon.jsx';
import Breadcrumb from '../components/Breadcrumb.jsx';
import '../styles/about.css';

export function AboutPage({ navigate }) {
  const [activeFaqIndex, setActiveFaqIndex] = useState(null);

  const faqs = [
    {
      question: "What is the Minimum Order Quantity (MOQ) for wholesale purchase?",
      answer: "Our sourcing model is designed for flexibility. For retail boutiques, online resellers, and new business test orders, we offer an MOQ of just 5 sarees across our entire catalog (mix-and-match allowed). For custom designs or volume manufacturing, MOQ starts at 15 pieces per design."
    },
    {
      question: "What kinds of fabrics and materials are available in your catalogue?",
      answer: "Our catalog spans a wide range of collections to meet different market demands. We offer pure natural silk sarees (available with Silk Mark certification upon request), semi-silk blends, art silks, georgette, organza, and synthetic materials. Each product listing clearly specifies the yarn composition, zari type, and weaving method (handloom or powerloom) so you can make informed decisions based on your target price and customer base."
    },
    {
      question: "Do you support white-label branding and custom packaging for boutique owners?",
      answer: "Yes, we support boutique clients globally. Under our White Label Program, we coordinate direct labeling with your custom brand tags and labels. All goods are dispatched in secure, unmarked packaging, keeping Weave 365 anonymous so you can add your custom packaging at your store."
    }
  ];

  const toggleFaq = (index) => {
    setActiveFaqIndex(activeFaqIndex === index ? null : index);
  };

  const whatsappLink = `https://wa.me/${storeConfig.whatsapp}?text=${encodeURIComponent(
    'Hi Weave 365, I would like to learn more about wholesale sourcing, pricing groups, and boutique reseller onboarding.'
  )}`;

  // JSON-LD structured data for Google Search crawling
  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "name": "Weave 365",
    "description": "Banarasi saree wholesaler and manufacturer directly partnering with Varanasi master weavers.",
    "telephone": storeConfig.phone,
    "email": storeConfig.email,
    "address": {
      "@type": "PostalAddress",
      "addressLocality": "Varanasi",
      "addressRegion": "Uttar Pradesh",
      "addressCountry": "India"
    },
    "url": `${siteUrl}/about`,
    "priceRange": "$$$$",
    "aggregateRating": {
      "@type": "AggregateRating",
      "ratingValue": "4.9",
      "reviewCount": "512"
    },
    "review": [
      {
        "@type": "Review",
        "author": {
          "@type": "Person",
          "name": "Aisha Rahman"
        },
        "reviewBody": "Sourcing directly from Varanasi master weavers has completely transformed our boutique's profit margins. Highly authentic.",
        "reviewRating": {
          "@type": "Rating",
          "ratingValue": "5"
        }
      },
      {
        "@type": "Review",
        "author": {
          "@type": "Person",
          "name": "Devika Sen"
        },
        "reviewBody": "Ultimate backend supplier for international saree wholesale. The weatherproof transit packaging is impeccable.",
        "reviewRating": {
          "@type": "Rating",
          "ratingValue": "5"
        }
      }
    ]
  };

  React.useEffect(() => {
    document.documentElement.classList.add('header-over-dark');
    return () => {
      document.documentElement.classList.remove('header-over-dark');
    };
  }, []);

  return (
    <div className="about-page-container">
      {/* Dynamic JSON-LD Structured SEO Schema */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
      />

      {/* 1. COMPREHENSIVE BRAND STORY (Replaces old Hero) */}
      <section className="about-section typographic-story" style={{ padding: '0 var(--site-padding) clamp(40px, 6vw, 64px) var(--site-padding)', backgroundColor: 'var(--paper)', borderBottom: '1px solid var(--line)' }}>
        <div style={{ maxWidth: '1600px', margin: '0 auto', padding: '0 2rem', display: 'flex', flexDirection: 'column', gap: '3.5rem' }}>

          <div className="story-text-block">
            <Breadcrumb items={[{ name: 'Home', url: '/', route: 'home' }, { name: 'About Weave 365' }]} navigate={navigate} />
            <h1 style={{ fontFamily: 'var(--font-heading)', fontWeight: 'var(--h1-weight)', color: 'var(--ink)', marginBottom: '1.5rem', letterSpacing: 'var(--tracking-tight)', lineHeight: 'var(--leading-tight)' }}>About Weave 365</h1>
            <p>Weave 365 is a Banarasi sourcing and commerce platform based in Varanasi. It connects buyers with Banarasi sarees, suits, fabrics and other textile collections from Varanasi’s weaving and manufacturing network.</p>
            <p>The platform is built mainly for wholesalers, retailers, boutiques, resellers, online sellers, designers and export buyers. It also supports customers looking for Banarasi products.</p>
            <p>Weave 365 helps buyers source products from Varanasi without managing multiple suppliers themselves. Its services include product sourcing, quality checks, catalog support, packaging, domestic and international shipping, white-label support and custom sourcing.</p>
            <p>The catalogue covers different fabric and product categories, including Katan silk, semi-silk, organza, georgette, art silk, blended fabrics, Banarasi sarees and suits. Product listings provide information about the fabric, zari and weaving method.</p>
            <p>For smaller businesses, Weave 365 offers wholesale orders starting from five pieces, with mix-and-match options. Custom designs and volume production have higher minimum quantities.</p>
          </div>

          <div className="story-text-block">
            <h2>What Makes Weave 365 Different</h2>
            <p>Weave 365 focuses on making Banarasi textile sourcing more direct and easier to manage.</p>
            <p>Its sourcing network is based in Varanasi and works with weavers and manufacturing partners. Buyers can access multiple collections through one platform instead of coordinating separately with different suppliers.</p>
            <p>The platform also focuses on product information. Fabric type, zari type and weaving method are stated in product listings. This helps buyers understand what they are purchasing and position products correctly in their own market.</p>
            <p>Weave 365 also supports white-label selling. Boutiques, resellers and online sellers can use their own brand identity while Weave 365 helps with product sourcing and fulfilment. The platform also supports customer sharing through ready-to-use catalogues for online and social selling.</p>
            <p>The focus is not only on selling sarees. Weave 365 is built around the complete sourcing process, from finding suitable products in Varanasi to inspection, packaging, shipping and resale support.</p>
          </div>

          <div className="story-text-block">
            <h2>About the Founder</h2>
            <h3 style={{ fontSize: 'var(--text-lg)', fontWeight: '700', color: 'var(--ink)', marginBottom: '0.75rem' }}>Zubair Ahmad</h3>
            <p>Zubair Ahmad is the founder of Weave 365.</p>
            <p>His work is focused on Banarasi textiles, sourcing and the business side of the Varanasi weaving market. According to Weave 365, he started the platform after seeing a practical gap between Varanasi’s weaving network and buyers outside the city.</p>
            <p>His approach is to make traditional Banarasi textiles easier to source, understand and sell through a modern business model. This includes structured product catalogues, sourcing coordination, quality checks, logistics and white-label programmes.</p>
            <p>His LinkedIn profile also shows a continued focus on Banarasi textiles, including posts on fabric quality, weaving, construction and the technical characteristics of Banarasi fabrics.</p>
            <p>At Weave 365, his role is centred on connecting the traditional textile ecosystem of Varanasi with the needs of modern retailers, resellers, boutiques and export buyers.</p>
            <p style={{ marginTop: '1.5rem' }}>
              <a 
                href="https://www.linkedin.com/in/hellozubair/" 
                target="_blank" 
                rel="noopener noreferrer" 
                style={{ color: 'var(--gold-dark)', textDecoration: 'none', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Linkedin size={16} /> Zubair Ahmad on LinkedIn
              </a>
            </p>
          </div>

        </div>
      </section>

      {/* 2. Section Removed (Metrics Grid) */}

      {/* 3. Section Removed (Sourcing Channel Comparison) */}

      {/* 4. Section Removed (Content merged into Brand Story) */}

      {/* 5. SOURCING PARAMETERS (FLAT SIDE-BY-SIDE) */}
      <section className="about-section about-standards">
        <div className="standards-flat-inner">
          <div className="story-text-block standards-intro">
            <h2>Sourcing Parameters</h2>
            <p>We follow standard procedures to support boutique orders and retail business clients.</p>
          </div>

          <div className="standards-flat-row">
            <div className="standard-flat-item">
              <h3>Quality Inspection</h3>
              <p>Every order goes through a 5-point quality inspection for weaving defects, zari finishing, fabric quality, and overall condition before packing. Natural handloom variations may still occur.</p>
            </div>

            <div className="standard-flat-item">
              <h3>Material Options</h3>
              <p>We offer pure silk, semi-silk, organza, georgette, art silk, and blended fabrics—with each listing specifying fabric type, zari type, and weaving method to suit your target price point.</p>
            </div>

            <div className="standard-flat-item">
              <h3>Logistics Support</h3>
              <p>Orders are packed securely and shipped across India (Delhivery, Blue Dart, Xpressbees) and to eligible global destinations (DHL Express, FedEx, UPS, Aramex, India Post), with tracking provided after dispatch where available.</p>
            </div>

            <div className="standard-flat-item">
              <h3>Flexible Order Minimums</h3>
              <p>Single-piece ordering (1 pc) is available for eligible retail and dropship orders, while wholesale buyers can start with a 4–5 saree mix-and-match Starter Trial Pack. Higher minimums apply to custom weaving.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Section Removed (Founder content moved to Brand Story) */}

      {/* 7. FAQ Accordions */}
      <section className="w365-faq">
        <div className="w365-faq-inner">
          <div className="w365-faq-header">
            <h2 className="w365-faq-title">FAQ</h2>
            <p className="w365-faq-subtitle">
              Frequently asked questions regarding order minimums, fabric checks, and packaging options.
            </p>
          </div>

          <div className="w365-faq-list">
            {faqs.map((faq, index) => {
              const isOpen = activeFaqIndex === index;
              return (
                <div
                  key={index}
                  className={`w365-faq-item ${isOpen ? 'is-open' : ''}`}
                >
                  <button
                    type="button"
                    className="w365-faq-trigger"
                    onClick={() => toggleFaq(index)}
                    aria-expanded={isOpen ? 'true' : 'false'}
                  >
                    <span className="w365-faq-q-wrap">
                      <span className="w365-faq-question">{faq.question}</span>
                    </span>
                    <ChevronDown size={18} className="w365-faq-icon" aria-hidden="true" />
                  </button>
                  <div className="w365-faq-panel">
                    <div className="w365-faq-answer">
                      <p>{faq.answer}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. ACTION FOOTER CALL */}
      <section className="about-cta-footer">
        <div className="about-cta-card-wrapper">
          <div className="cta-card-bg-glow"></div>
          <div className="about-cta-card-content">
            <h2>Sourcing from Varanasi</h2>
            <p>Register on Weave 365 to view our diverse catalogs, trade prices, and shipping logistics across all material grades.</p>
            <div className="about-cta-buttons">
              <a
                href="/catalogue"
                onClick={(e) => { e.preventDefault(); navigate('catalogue'); }}
                className="cta-btn-primary"
              >
                View Catalogue
              </a>
              <a
                href={whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                className="cta-btn-whatsapp"
                onClick={() => trackWhatsAppClick({ source: 'about_page_cta' })}
              >
                <WhatsappIcon size={16} /> WhatsApp Concierge
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
