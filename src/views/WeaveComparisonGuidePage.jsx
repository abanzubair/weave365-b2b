import { useState, useEffect } from 'react';
import { ChevronDown, ArrowRight, ShieldCheck, CheckCircle } from '../components/icons.jsx';
import { WhatsappIcon } from '../components/WhatsappIcon.jsx';
import { seoLandingPages } from '../data/seoLandingPages.js';
import { BUSINESS_FACTS } from '../data/businessFacts.js';
import { trackWhatsAppClick } from '../utils/analytics.js';
import Breadcrumb from '../components/Breadcrumb.jsx';
import '../styles/weaveComparisonGuide.css';

const COMPARISON_META_TITLE = 'Handloom vs Powerloom Banarasi Saree (5 Tests) | Weave 365';
const COMPARISON_META_DESC =
  'Spot handloom vs semi-handloom vs powerloom Banarasi sarees in 5 seconds: reverse-weave float test, Silk Mark QR check, burn test & live INR prices.';

export function WeaveComparisonGuidePage({ navigate }) {
  const pageData = seoLandingPages['handloom-vs-powerloom-guide'] || seoLandingPages['handloom-vs-semi-handloom-vs-powerloom-guide'] || {};
  const [openFaq, setOpenFaq] = useState(null);

  const inspectionWaLink = `https://wa.me/${BUSINESS_FACTS.contact.whatsapp}?text=${encodeURIComponent(
    'Hi Weave 365, I would like a close-up reverse-weave / loom inspection video for a Banarasi saree.'
  )}`;

  // Synchronize dynamic head titles on client route switches
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const originalTitle = document.title;
    document.title = COMPARISON_META_TITLE;
    
    let metaDesc = document.querySelector('meta[name="description"]');
    const originalDesc = metaDesc ? metaDesc.getAttribute('content') : '';
    if (metaDesc) {
      metaDesc.setAttribute('content', COMPARISON_META_DESC);
    }
    
    return () => {
      document.title = originalTitle;
      if (metaDesc && originalDesc) {
        metaDesc.setAttribute('content', originalDesc);
      }
    };
  }, [pageData]);

  const toggleFaq = (index) => {
    setOpenFaq(openFaq === index ? null : index);
  };

  const introParagraphs = pageData.introText ? pageData.introText.split('\n\n') : [];

  const priceGapRows = [
    {
      tier: 'Powerloom (Live Catalog)',
      examples: 'Art Silk, Soft Silk, Kora Organza, Satin Silk',
      wholesaleRange: '₹1,071 – ₹3,822',
      singleRange: '₹1,080 – ₹4,280',
      weight: '686g – 1,200g',
      note: 'Verified active Weave 365 catalog SKUs. Mass-market synthetic powerloom dupes outside our catalog are often sold cheaper as unverified market stock.',
    },
    {
      tier: 'Semi-Handloom (Live Catalog)',
      examples: 'Mashru Silk (11 open + 30 lots), Tissue (6 lots), Katan SKU 111001',
      wholesaleRange: '₹2,680 – ₹3,900/pc (set lots) · ₹3,822 – ₹4,788 (open)',
      singleRange: '₹4,280 – ₹5,720 (Mashru) · ₹16,120 (Katan 111001)',
      weight: '900g – 1,200g',
      note: 'Verified active Weave 365 catalog SKUs (Jan 2027). Pure Katan Semi-Handloom SKU 111001 sits at ₹13,650 reseller / ₹16,120 single.',
    },
    {
      tier: 'Pure Handloom (Custom / Loom-Allocated)',
      examples: 'Pit-loom Katan Silk Kadhwa & heavy bridal Jangla',
      wholesaleRange: 'Quoted on request (no fixed stock price)',
      singleRange: 'Custom / made-to-order',
      weight: 'Varies by zari density',
      note: `Custom weaving MOQ: ${BUSINESS_FACTS.moq.customWeaving} pcs per design in Madanpura/Chowk clusters. Pricing depends on silk grade, zari purity & weaving days.`,
    },
  ];

  const visualComparisons = [
    {
      src: '/banarasi_loom_detail.webp',
      alt: 'Close-up of traditional Varanasi handloom warp threads and weaving mechanism',
      badge: 'Pit-Loom Construction',
      title: 'Traditional Loom & Warp Tension',
      caption: 'Hand-guided shuttle tension creates subtle organic texture along the weave that high-speed powerlooms cannot replicate.',
    },
    {
      src: 'https://assets.weave365.com/saree/111001/red-banarasi-katan-silk-saree-for-wedding-weave-365-111001-0.jpg',
      alt: 'Red Banarasi Katan Silk Saree semi-handloom reference SKU 111001',
      badge: 'Semi-Handloom · SKU 111001',
      title: 'Pure Katan Silk Reference',
      caption: 'Rich sheen, crisp drape & denser hand-guided zari work (live catalog base ₹12,600, 900g).',
    },
    {
      src: 'https://assets.weave365.com/saree/102001/copper-soft-silk-banarasi-saree-wholesale-102001-0.jpg',
      alt: 'Copper Soft Silk Banarasi Saree powerloom reference SKU 102001',
      badge: 'Powerloom · SKU 102001',
      title: 'Powerloom Soft Silk Reference',
      caption: 'Uniform automated weave with consistent motif spacing for budget-friendly retail (live catalog base ₹1,344–₹2,184 avg, 741g).',
    },
  ];

  const silkMarkSteps = [
    'Locate the official Silk Mark India hangtag stitched with a tamper-evident hologram seal on the saree.',
    'Check the unique serial number printed on the Silk Mark label and scan the QR code with your phone camera.',
    'Confirm the authorised user ID, organisation name, and declared pure silk category match the seller and saree fabric.',
    'Never treat a plain printed "100% Pure Silk" paper card or shop sticker as a Silk Mark India certification.',
  ];

  const burnTestPoints = [
    'Thread pull test (safe first step): Only ever test a loose 2–3 cm single warp or weft thread from an inner unstitched edge—never burn the saree pallu or border.',
    'Real silk fiber: Smells like burnt hair or feathers, burns slowly, self-extinguishes quickly, and leaves dark brittle ash that crushes easily into fine powder between fingers.',
    'Synthetic / polyester / art silk: Smells sweet or plastic-like, melts rapidly, curls into a hard black plastic bead that will not crush into powder.',
    'Float-thread check (5 seconds): Flip the saree over. Kadhwa handloom leaves clean, interlocked motifs with almost no long loose floats; powerloom shows long uniform parallel zari floats or machine-clipped ends.',
  ];

  return (
    <article className="weave-guide-container">
      <Breadcrumb items={[{ name: 'Home', url: '/', route: 'home' }, { name: 'Weave Guide' }]} navigate={navigate} />

      {/* Magazine Hero */}
      <header className="weave-guide-hero">
        <span className="kicker">{pageData.introTitle || "Weave Comparison"}</span>
        <h1>{pageData.h1 || "Handloom vs Semi Handloom vs Powerloom, What is the Real Difference"}</h1>
        <div className="divider"></div>
        <p className="tagline">Flip the saree over: check reverse zari floats, Silk Mark QR seal, loom tension, burn ash &amp; live INR price band before you pay.</p>
      </header>

      <div className="weave-guide-layout">
        {/* Intro Narrative */}
        <section className="weave-guide-intro" aria-label="Introduction">
          {introParagraphs.map((para, idx) => (
            <p key={idx}>{para}</p>
          ))}
        </section>

        {/* Side-by-Side Real Asset Comparison Gallery */}
        <section className="weave-matrix-section" aria-label="Side-by-Side Loom and Saree Reference">
          <h2>Side-by-Side Visual Reference: Loom vs Semi-Handloom vs Powerloom</h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '1.5rem',
            }}
          >
            {visualComparisons.map((item) => (
              <figure
                key={item.badge}
                style={{
                  margin: 0,
                  border: '1px solid var(--editorial-border)',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  background: 'var(--neutral-0)',
                  boxShadow: 'var(--editorial-shadow)',
                }}
              >
                <div style={{ position: 'relative', aspectRatio: '4 / 3', overflow: 'hidden', background: 'var(--slate-100)' }}>
                  <img
                    src={item.src}
                    alt={item.alt}
                    loading="lazy"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                  <span className="weave-comparison-badge">{item.badge}</span>
                </div>
                <figcaption style={{ padding: '1rem 1.25rem' }}>
                  <h3 style={{ margin: '0 0 0.4rem', fontSize: 'var(--text-base)', fontWeight: 600, color: 'var(--editorial-gold-dark)' }}>
                    {item.title}
                  </h3>
                  <p style={{ margin: 0, fontSize: 'var(--text-sm)', fontWeight: 500, lineHeight: 1.6, color: 'var(--neutral-600)' }}>
                    {item.caption}
                  </p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* Alternating Split Rows Section */}
        {pageData.comparisonSections && (
          <section className="weave-comparison-rows-container" aria-label="Weave comparison details">
            {pageData.comparisonSections.map((sec, idx) => (
              <article className="weave-comparison-row" key={idx}>
                <div className="weave-comparison-image-column">
                  <div className="weave-comparison-image-wrap">
                    <img src={sec.image} alt={sec.title} loading="lazy" />
                    {sec.badge && <span className="weave-comparison-badge">{sec.badge}</span>}
                  </div>
                </div>
                <div className="weave-comparison-text-column">
                  <h2>{sec.title}</h2>
                  <p>{sec.content}</p>
                </div>
              </article>
            ))}
          </section>
        )}

        {/* Real INR Price-Gap Comparison Table */}
        <section className="weave-matrix-section" aria-label="INR Price-Gap Comparison Table">
          <h2>INR Price-Gap Comparison Table (Live Catalog Benchmarks)</h2>
          <p style={{ textAlign: 'center', maxWidth: '720px', margin: '-1.2rem auto 1.75rem', fontSize: 'var(--text-sm)', fontWeight: 500, color: 'var(--neutral-600)', lineHeight: 1.6 }}>
            Ranges below are derived directly from active Weave 365 catalog SKUs (all sarees 6.3m incl. 85cm blouse). Custom pit-loom orders are quoted individually after motif and zari specification.
          </p>
          <div className="weave-matrix-wrapper">
            <table className="weave-matrix-table">
              <thead>
                <tr>
                  <th>Weave Tier</th>
                  <th>Fabric Examples</th>
                  <th>Wholesale Base INR</th>
                  <th>Single / Retail Ref</th>
                  <th>Avg Weight</th>
                  <th>Sourcing Note</th>
                </tr>
              </thead>
              <tbody>
                {priceGapRows.map((row) => (
                  <tr key={row.tier}>
                    <td>{row.tier}</td>
                    <td>{row.examples}</td>
                    <td>{row.wholesaleRange}</td>
                    <td>{row.singleRange}</td>
                    <td>{row.weight}</td>
                    <td>{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Features Comparison Matrix */}
        <section className="weave-matrix-section" aria-label="Feature Comparison Matrix">
          <h2>Weaving Technology &amp; Quality Matrix</h2>
          <div className="weave-matrix-wrapper">
            <table className="weave-matrix-table">
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>Handloom Weaving</th>
                  <th>Semi-Handloom Weaving</th>
                  <th>Powerloom Weaving</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Loom Type</td>
                  <td>Pit loom / Frame loom (Manual)</td>
                  <td>Modified machine loom with manual help</td>
                  <td>Electric powerloom (Fully mechanized)</td>
                </tr>
                <tr>
                  <td>Weaving Mechanism</td>
                  <td>Operated by hand &amp; foot pedals (No electricity)</td>
                  <td>Hand-guided jacquard with machine helper</td>
                  <td>Automated shuttle and pattern card rollers</td>
                </tr>
                <tr>
                  <td>Crafting Time</td>
                  <td>Several days to weeks per saree</td>
                  <td>1 to 3 days per saree</td>
                  <td>A few hours per saree</td>
                </tr>
                <tr>
                  <td>Texture &amp; Finish</td>
                  <td>Soft, organic with unique minor slub variations</td>
                  <td>Even weave, matching handwoven drapes</td>
                  <td>Extremely uniform, stiff, machine-perfect</td>
                </tr>
                <tr>
                  <td>Border &amp; Reverse Side</td>
                  <td>Soft raw thread floats and neat tied knots</td>
                  <td>Clean reverse side with clipped threads</td>
                  <td>Strictly even, machine-locked selvage borders</td>
                </tr>
                <tr>
                  <td>Pricing Grade</td>
                  <td>Premium / Luxury Heritage</td>
                  <td>Medium / Budget Friendly</td>
                  <td>Affordable / Mass Market</td>
                </tr>
                <tr>
                  <td>Ideal Sourcing Focus</td>
                  <td>High-end bridal boutiques, heirloom buyers</td>
                  <td>Affordable boutique retailers, resellers</td>
                  <td>Daily wear showrooms, high volume resellers</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* 5-Second Reverse-Weave, Silk Mark QR & Burn-Test Checklist */}
        <section className="weave-matrix-section" aria-label="Silk Mark QR and Burn-Test Verification">
          <h2>5-Second Reverse-Weave, Silk Mark QR &amp; Burn-Test Checklist</h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '1.5rem',
            }}
          >
            <div
              style={{
                border: '1px solid var(--editorial-border)',
                borderRadius: '12px',
                background: 'var(--neutral-0)',
                padding: '1.75rem',
                boxShadow: 'var(--editorial-shadow)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1rem', color: 'var(--editorial-gold-dark)' }}>
                <ShieldCheck size={20} />
                <h3 style={{ margin: 0, fontSize: 'var(--text-lg)', fontWeight: 600 }}>Silk Mark QR Verification Steps</h3>
              </div>
              <ol style={{ margin: 0, paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', color: 'var(--neutral-600)', fontSize: 'var(--text-sm)', fontWeight: 500, lineHeight: 1.6 }}>
                {silkMarkSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>

            <div
              style={{
                border: '1px solid var(--editorial-border)',
                borderRadius: '12px',
                background: 'var(--neutral-0)',
                padding: '1.75rem',
                boxShadow: 'var(--editorial-shadow)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1rem', color: 'var(--editorial-gold-dark)' }}>
                <CheckCircle size={20} />
                <h3 style={{ margin: 0, fontSize: 'var(--text-lg)', fontWeight: 600 }}>Burn-Test &amp; Float-Thread Check</h3>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', color: 'var(--neutral-600)', fontSize: 'var(--text-sm)', fontWeight: 500, lineHeight: 1.6 }}>
                {burnTestPoints.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
              <p
                style={{
                  margin: '1.25rem 0 0',
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  background: 'var(--slate-100)',
                  border: '1px solid var(--editorial-border)',
                  fontSize: 'var(--text-xs)',
                  fontWeight: 600,
                  color: 'var(--neutral-750)',
                  lineHeight: 1.5,
                }}
              >
                Safety Note: Keep a cup of water nearby and only test a single detached thread from an inner seam—never apply a flame directly to a finished saree, zari border, or tassel.
              </p>
            </div>
          </div>
        </section>

        {/* Live Reverse-Weave Video Inspection Callout (no fake VideoObject schema) */}
        <section
          aria-label="Request Reverse-Weave Inspection Video"
          style={{
            maxWidth: '1100px',
            margin: '0 auto 5rem',
            border: '1px solid var(--editorial-border)',
            borderRadius: '12px',
            background: 'var(--slate-100)',
            padding: '2rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1.5rem',
          }}
        >
          <div style={{ flex: '1 1 320px' }}>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--editorial-gold-dark)' }}>
              Direct Loom Transparency
            </span>
            <h2 style={{ margin: '0.35rem 0 0.6rem', fontFamily: 'var(--font-hero-heading, serif)', fontSize: 'var(--text-2xl)', fontWeight: 400, color: 'var(--editorial-gold-dark)' }}>
              Want a Reverse-Weave &amp; Drape Video Before Ordering?
            </h2>
            <p style={{ margin: 0, fontSize: 'var(--text-sm)', fontWeight: 500, lineHeight: 1.65, color: 'var(--neutral-600)' }}>
              Before dispatching any wholesale lot or B2B trial pack, our Varanasi team shares close-up natural-light inspection clips showing the front pallu, reverse zari floats, and selvedge finish.
            </p>
          </div>
          <a
            href={inspectionWaLink}
            target="_blank"
            rel="noopener noreferrer"
            className="editorial-btn editorial-btn-primary"
            onClick={() =>
              trackWhatsAppClick({
                source: 'weave_guide_video_request',
                label: 'Request Reverse-Weave Video',
              })
            }
          >
            <WhatsappIcon size={18} />
            <span>Request Loom Video on WhatsApp</span>
          </a>
        </section>

        {/* Sourcing Sorter / Checklist Steps */}
        {pageData.buyerGuideSections && (
          <section className="weave-steps-section" aria-label="Quality Checks">
            <h2>{pageData.buyerGuideTitle || "How We Check Handloom, Semi Handloom and Powerloom Saree"}</h2>
            <span className="section-subtitle">Varanasi's direct-weaver B2B sourcing checks for boutiques worldwide</span>
            <div className="weave-steps-grid">
              {pageData.buyerGuideSections.map((step, idx) => (
                <div className="weave-step-card" key={idx}>
                  <div className="step-num">0{idx + 1}</div>
                  <h3>{step.title.replace(/^\d+\.\s*/, '')}</h3>
                  <p>{step.content}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Helpful Internal Links */}
        <section className="weave-matrix-section" aria-label="Related Sourcing Guides and Collections">
          <h2>Explore Verified Collections &amp; Authentication Guides</h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem',
            }}
          >
            {[
              { href: '/blog/pure-banarasi-saree-kaise-pehchane', label: 'Pure Banarasi Saree Kaise Pehchane (Hindi/English Guide)' },
              { href: '/pure-handloom-banarasi-silk-sarees', label: 'Pure Handloom Banarasi Silk Sarees' },
              { href: '/katan-silk-sarees', label: 'Katan Silk Banarasi Sarees' },
              { href: '/wholesale-banarasi-sarees', label: 'Wholesale Banarasi Sarees & Trial Pack' },
            ].map((link) => (
              <a
                key={link.href}
                href={link.href}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '1rem 1.25rem',
                  border: '1px solid var(--editorial-border)',
                  borderRadius: '10px',
                  background: 'var(--neutral-0)',
                  color: 'var(--editorial-gold-dark)',
                  textDecoration: 'none',
                  fontSize: 'var(--text-sm)',
                  fontWeight: 600,
                }}
              >
                <span>{link.label}</span>
                <ArrowRight size={16} />
              </a>
            ))}
          </div>
        </section>

        {/* FAQ Section */}
        {pageData.faqs && (
          <section className="w365-faq w365-faq--compact" aria-label="Frequently Asked Questions">
            <div className="w365-faq-inner">
              <div className="w365-faq-header w365-faq-header--left">
                <h2 className="w365-faq-title">Frequently Asked Questions</h2>
              </div>
              <div className="w365-faq-list">
                {pageData.faqs.map((faq, idx) => (
                  <div className={`w365-faq-item ${openFaq === idx ? 'is-open' : ''}`} key={idx}>
                    <button
                      type="button"
                      className="w365-faq-trigger"
                      onClick={() => toggleFaq(idx)}
                      aria-expanded={openFaq === idx}
                    >
                      <span className="w365-faq-q-wrap">
                        <h3 className="w365-faq-question">{faq.q}</h3>
                      </span>
                      <span className="w365-faq-icon" aria-hidden="true">
                        <ChevronDown size={18} />
                      </span>
                    </button>
                    <div className="w365-faq-panel">
                      <div className="w365-faq-answer">
                        <p>{faq.a}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Bottom CTA Panel */}
        <section className="weave-cta-panel">
          <h2>Source Varanasi Weaves with Absolute Transparency</h2>
          <p>
            Join over 2,000+ verified boutiques, exporters, and resellers sourcing directly from Varanasi weavers with transparent pricing grades.
          </p>
          <div className="weave-cta-buttons">
            <a
              href="/catalogue"
              className="editorial-btn editorial-btn-primary"
              onClick={(e) => { e.preventDefault(); navigate('catalogue'); }}
            >
              <span>Browse Saree Catalog</span>
              <ArrowRight size={16} />
            </a>
            <a
              href="/bulk-inquiry"
              className="editorial-btn editorial-btn-secondary"
              onClick={(e) => { e.preventDefault(); navigate('bulk-inquiry'); }}
            >
              <span>Submit Custom Inquiry</span>
            </a>
          </div>
        </section>
      </div>
    </article>
  );
}
