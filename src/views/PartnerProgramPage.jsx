/**
 * @file PartnerProgramPage.jsx
 * @description Out-of-Distribution Luxury Landing View for Weave365's partnership models:
 * "White Label Brands" (private-label boutique owners, online resellers, luxury ethnic labels) and
 * "Sourcing Partners" (loom-to-market coordinators managing Varanasi supply, MOQ slabs, quality checks).
 * Features interactive profit calculator, packaging showcase, workflow steps, comparison matrix, and dynamic JSON-LD schemas.
 * 
 * @module views/PartnerProgramPage
 * @param {Object} props
 * @param {string} [props.type='white-label'] - Partnership channel to display ('white-label' or 'sourcing-partners')
 * @param {Function} props.navigate - Client router transition callback
 */

import React, { useState, useMemo } from 'react';
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  ChevronDown,
  Coins,
  Factory,
  PackageCheck,
  ShieldCheck,
  Store,
  Tags,
  Truck,
} from '../components/icons.jsx';
import PartnerHeroVisual from '../components/partner/PartnerHeroVisual.jsx';
import PartnerHeroPillars from '../components/partner/PartnerHeroPillars.jsx';
import PartnerWorkflowTimeline from '../components/partner/PartnerWorkflowTimeline.jsx';
import {
  partnerPages,
  comparisonData,
} from '../components/partner/partnerProgramData.js';
import '../styles/partnerProgram.css';

export function PartnerProgramPage({ type = 'white-label', navigate }) {
  const activeType = partnerPages[type] ? type : 'white-label';
  const page = partnerPages[activeType];

  const [expandedFaq, setExpandedFaq] = useState(0);

  // Profit Calculator State
  const [calcPriceRange, setCalcPriceRange] = useState('3000-4999');
  const [calcVolume, setCalcVolume] = useState(30);
  const [calcMarkup, setCalcMarkup] = useState(2.2);

  // Profit Calculator Logic
  const calcResults = useMemo(() => {
    const wholesalePrices = {
      '500-999': 750,
      '1000-1999': 1500,
      '3000-4999': 3800,
      '5000-9999': 7500,
    };
    const unitWholesale = wholesalePrices[calcPriceRange] || 3800;
    const unitRetail = Math.round(unitWholesale * calcMarkup);
    const unitProfit = unitRetail - unitWholesale;
    const monthlyCost = unitWholesale * calcVolume;
    const monthlyRevenue = unitRetail * calcVolume;
    const monthlyProfit = unitProfit * calcVolume;
    const marginPercent = Math.round((unitProfit / unitRetail) * 100);

    return {
      unitWholesale,
      unitRetail,
      unitProfit,
      monthlyCost,
      monthlyRevenue,
      monthlyProfit,
      marginPercent,
    };
  }, [calcPriceRange, calcVolume, calcMarkup]);

  const handleInquiry = () => {
    if (typeof navigate === 'function') {
      navigate(page.ctaRoute);
    } else {
      window.location.href = `/${page.ctaRoute}`;
    }
  };

  return (
    <div className="partner-atelier-view">
      {/* Hero Master Section */}
      <section className="atelier-hero-section">
        <div className="maison-hero-stage">
          <div className="maison-hero-main-grid">
            {/* Left Editorial Narrative Column */}
            <div className="maison-content-col">
              <h1 className="maison-title">{page.h1}</h1>

              <p className="maison-lead-text">{page.intro}</p>

              <div className="maison-buttons-row">
                <button
                  type="button"
                  className="maison-btn-primary"
                  onClick={handleInquiry}
                >
                  <span>{page.ctaText}</span>
                  <ArrowRight size={16} className="btn-arrow-motion" />
                </button>
              </div>
            </div>

            {/* Right Visual Stage */}
            <div className="maison-visual-stage">
              <div className="atelier-composition-frame">
                <PartnerHeroVisual showcase={page.heroShowcase} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Scroll-Dealt 4 Core Feature Pillars */}
      <PartnerHeroPillars activeType={activeType} pillars={page.pillars} />

      {/* Scroll-Driven Vertical Workflow Timeline */}
      <PartnerWorkflowTimeline
        activeType={activeType}
        title={
          activeType === 'white-label'
            ? 'How White Label Catalog, Fulfilment & Dropshipping Services Work'
            : 'How the Sourcing Program Works'
        }
        subtitle={
          activeType === 'white-label'
            ? 'A simple process to source authentic Banarasi sarees and suits, access unbranded catalogues, and sell under your own brand with White Label fulfilment and dropshipping services.'
            : 'Designed for clarity, fast execution, and seamless business scaling.'
        }
        steps={page.guide}
      />

      {/* Related Services — White Label only */}
      {activeType === 'white-label' && (
        <section className="related-services-section">
          <div className="atelier-container">
            <div className="atelier-section-head">
              <h2>Related Services</h2>
              <p>
                Weave 365 offers a complete ecosystem for resellers and online sellers. Start with a White Label Catalog, sell without inventory using Dropshipping Services, let our Order Fulfilment team handle dispatch, and access business resources through the Reseller Centre. Together, these services help you build and scale a Banarasi Sarees and Suits business with zero or lower investment and reduced operational complexity.
              </p>
            </div>

            <div className="related-services-list">
              {/* White Label Catalog */}
              <div className="related-service-row">
                <div className="related-service-header">
                  <span className="related-service-icon"><Tags size={20} /></span>
                  <h3>White Label Catalog</h3>
                </div>
                <p>
                  A White Label Catalog allows resellers, boutiques, online stores, and export buyers to sell authentic Banarasi sarees and suits under their own brand without revealing the supplier's identity. Weave 365 provides unbranded product catalogs that are ready to share on WhatsApp, Instagram, Facebook, or your own website. Simply add your own selling price and profit margin, then start selling without investing in product photography or catalogue creation. To complete the selling process, explore our Dropshipping Services, Order Fulfilment, and Reseller Centre.
                </p>
              </div>

              {/* Dropshipping Services */}
              <div className="related-service-row">
                <div className="related-service-header">
                  <span className="related-service-icon"><Truck size={20} /></span>
                  <h3>Dropshipping Services</h3>
                </div>
                <p>
                  Our Dropshipping Services help you sell Banarasi sarees and suits without purchasing inventory in advance. You receive customer orders, while Weave 365 manages product sourcing, quality inspection, packing, and shipping. This zero or low-investment business model is ideal for resellers, boutiques, home-based businesses, and online sellers who want to start or expand their business with minimal operational overhead.
                </p>
                <button
                  className="related-service-link"
                  onClick={() => navigate('dropshipping')}
                  aria-label="Learn more about Dropshipping Services"
                >
                  Learn More <ArrowRight size={15} />
                </button>
              </div>

              {/* Order Fulfilment */}
              <div className="related-service-row">
                <div className="related-service-header">
                  <span className="related-service-icon"><PackageCheck size={20} /></span>
                  <h3>Order Fulfilment</h3>
                </div>
                <p>
                  Order Fulfilment is the process of preparing and dispatching customer orders after they are confirmed. At Weave 365, every order goes through product inspection, dyeing and finishing where required, professional packing, and timely dispatch before being shipped to your customer or business address. Our fulfilment process helps you deliver authentic Banarasi sarees and suits professionally while eliminating the need to manage inventory, warehousing, or logistics.
                </p>
                <div className="related-service-links-row">
                  <button
                    className="related-service-link"
                    onClick={() => navigate('dropshipping')}
                    aria-label="Explore Dropshipping Services"
                  >
                    Dropshipping <ArrowRight size={15} />
                  </button>
                  <button
                    className="related-service-link"
                    onClick={() => navigate('resell-sarees-online')}
                    aria-label="Explore Reseller Centre"
                  >
                    Reseller Centre <ArrowRight size={15} />
                  </button>
                </div>
              </div>

              {/* Reseller Centre */}
              <div className="related-service-row">
                <div className="related-service-header">
                  <span className="related-service-icon"><Store size={20} /></span>
                  <h3>Reseller Centre</h3>
                </div>
                <p>
                  The Reseller Centre is a dedicated resource hub designed to help you start, manage, and grow your Banarasi sarees and suits business. Access white label catalogs, curated product collections, reseller resources, and business support from one place. Whether you sell through WhatsApp, Instagram, Facebook, marketplaces, or your own website, the Reseller Centre provides the tools and guidance needed to build a profitable reselling business.
                </p>
                <button
                  className="related-service-link"
                  onClick={() => navigate('resell-sarees-online')}
                  aria-label="Visit the Reseller Centre"
                >
                  Visit Reseller Centre <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Core Capability Showcase */}
      <section className="atelier-workflow-light">
        <div className="atelier-container">
          <div className="atelier-section-head">
            <h2>Why Partner With Weave 365</h2>
            <p>
              {activeType === 'white-label'
                ? 'Everything you need to source, brand, and sell authentic Banarasi sarees and suits from Varanasi.'
                : 'Direct Varanasi loom infrastructure built for rapid business growth with verified silk quality and dependable dispatch.'}
            </p>
          </div>

          <div className="capabilities-grid">
            {activeType === 'white-label' ? (
              <>
                <div className="capability-row">
                  <div className="capability-icon">
                    <Factory size={38} />
                  </div>
                  <div className="capability-text">
                    <h3>Direct Loom Sourcing</h3>
                    <p>Source authentic Banarasi sarees and suits directly from Varanasi looms, ensuring genuine weaving, consistent quality, competitive wholesale pricing, and a reliable supply.</p>
                  </div>
                </div>

                <div className="capability-row">
                  <div className="capability-icon">
                    <Tags size={38} />
                  </div>
                  <div className="capability-text">
                    <h3>Private Label Support</h3>
                    <p>Sell authentic Banarasi sarees and suits under your own brand with custom tags, brand labels, branded packaging, and complete brand confidentiality.</p>
                  </div>
                </div>

                <div className="capability-row">
                  <div className="capability-icon">
                    <Boxes size={38} />
                  </div>
                  <div className="capability-text">
                    <h3>Zero Risk Inventory Model</h3>
                    <p>Access live ready-stock Banarasi sarees and suits with 1-piece dropshipping, white label catalogues, and blind shipping directly to your customers, without holding inventory.</p>
                  </div>
                </div>

                <div className="capability-row">
                  <div className="capability-icon">
                    <Coins size={38} />
                  </div>
                  <div className="capability-text">
                    <h3>High Retail Margins</h3>
                    <p>Benefit from direct-from-loom wholesale pricing, helping resellers, boutiques, online sellers, and private label brands achieve healthy retail profit margins.</p>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="capability-row">
                  <div className="capability-icon">
                    <Factory size={38} />
                  </div>
                  <div className="capability-text">
                    <h3>Direct Loom Rates</h3>
                    <p>Eliminate middleman commissions with master-weaver wholesale pricing from Varanasi looms.</p>
                  </div>
                </div>

                <div className="capability-row">
                  <div className="capability-icon">
                    <ShieldCheck size={38} />
                  </div>
                  <div className="capability-text">
                    <h3>Pre-Dispatch Inspection</h3>
                    <p>Every saree and suit set undergoes strict 5-point checks for silk purity, zari weave, and finish.</p>
                  </div>
                </div>

                <div className="capability-row">
                  <div className="capability-icon">
                    <Truck size={38} />
                  </div>
                  <div className="capability-text">
                    <h3>Global Logistics SLAs</h3>
                    <p>Full export support, customs documentation, and priority air logistics across 45+ destinations.</p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* WHITE LABEL EXCLUSIVE: Profit & Margin Calculator */}
      {activeType === 'white-label' && (
        <section className="atelier-calculator-section">
          <div className="atelier-container">
            <div className="atelier-calculator-card">
              <div className="calc-left-info">
                <h2>White Label Profit Estimator</h2>
                <p>
                  Estimate your brand revenue and net profits when selling private label Banarasi sarees and suit sets.
                </p>

                <div className="calc-highlights-list">
                  <div className="highlight-item">
                    <CheckCircle2 size={16} />
                    <span><strong>2.0x – 3.0x Markup Potential:</strong> Authentic Varanasi craft commands premium retail prices.</span>
                  </div>
                  <div className="highlight-item">
                    <CheckCircle2 size={16} />
                    <span><strong>Zero Holding Costs:</strong> Leverage our Varanasi center for 1-piece dropship.</span>
                  </div>
                </div>
              </div>

              <div className="calc-right-form">
                <div className="calc-form-group">
                  <label className="price-range-label">Product Category with Price Range</label>
                  <div className="price-range-checkbox-grid">
                    {[
                      { id: '500-999', label: '₹500 - ₹999' },
                      { id: '1000-1999', label: '₹1,000 - ₹1,999' },
                      { id: '3000-4999', label: '₹3,000 - ₹4,999' },
                      { id: '5000-9999', label: '₹5,000 - ₹9,999' },
                    ].map((range) => {
                      const isSelected = calcPriceRange === range.id;
                      return (
                        <label key={range.id} className={`price-range-checkbox-item ${isSelected ? 'selected' : ''}`}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => setCalcPriceRange(range.id)}
                          />
                          <span>{range.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="calc-form-group">
                  <div className="label-val-header">
                    <label htmlFor="atelier-volume-slider">Monthly Sales Volume</label>
                    <span className="val-badge">{calcVolume} Pcs / mo</span>
                  </div>
                  <input
                    id="atelier-volume-slider"
                    type="range"
                    min="10"
                    max="300"
                    step="10"
                    value={calcVolume}
                    onChange={(e) => setCalcVolume(Number(e.target.value))}
                  />
                </div>

                <div className="calc-form-group">
                  <label>Target Retail Markup Multiplier</label>
                  <div className="markup-pill-grid">
                    {[1.8, 2.0, 2.5, 3.0].map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`markup-pill ${calcMarkup === m ? 'active' : ''}`}
                        onClick={() => setCalcMarkup(m)}
                      >
                        {m}x Retail
                      </button>
                    ))}
                  </div>
                </div>

                <div className="calc-output-box">
                  <div className="output-row">
                    <span>Wholesale Investment</span>
                    <strong>₹{calcResults.monthlyCost.toLocaleString('en-IN')}</strong>
                  </div>
                  <div className="output-row">
                    <span>Est. Retail Revenue</span>
                    <strong>₹{calcResults.monthlyRevenue.toLocaleString('en-IN')}</strong>
                  </div>
                  <div className="output-row highlight">
                    <span>Est. Monthly Net Profit</span>
                    <strong className="profit-val">₹{calcResults.monthlyProfit.toLocaleString('en-IN')} ({calcResults.marginPercent}%)</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}



      {/* Split Responsibility */}
      <section className="atelier-split-section">
        <div className="atelier-container">
          <div className="split-section-head">
            <h2>
              {activeType === 'white-label' ? (
                <>
                  <span>Clear brand ownership</span>
                  <span>backed by Weave 365</span>
                </>
              ) : (
                <>
                  <span>Clear sourcing ownership</span>
                  <span>built around Weave 365</span>
                </>
              )}
            </h2>
          </div>

          <div className="split-grid-cols">
            <div className="split-col">
              <div className="col-head">
                <h3>Your Primary Focus</h3>
              </div>
              <ul className="split-list">
                {page.responsibilities.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="split-col">
              <div className="col-head">
                <h3>Our Service Commitment</h3>
              </div>
              <ul className="split-list">
                {page.accountability.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="split-section-cta">
            <button
              type="button"
              className="split-cta-link"
              onClick={handleInquiry}
            >
              <span>{page.ctaText}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Model Comparison Table */}
      <section className="atelier-matrix-section">
        <div className="atelier-container">
          <div className="atelier-section-head">
            <h2>Comparing Partnership Models</h2>
            <p>See how White Label Branding compares with Sourcing Partnership and traditional retail buying.</p>
          </div>

          <div
            className="matrix-table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Comparing Partnership Models"
          >
            <table className="matrix-table">
              <thead>
                <tr>
                  <th scope="col">Feature / Dimension</th>
                  <th scope="col" className={activeType === 'white-label' ? 'highlight-th' : ''}>White Label Brand</th>
                  <th scope="col" className={activeType === 'sourcing-partners' ? 'highlight-th' : ''}>Sourcing Partner</th>
                  <th scope="col">Traditional Retail Buy</th>
                </tr>
              </thead>
              <tbody>
                {comparisonData.map((row) => (
                  <tr key={row.feature}>
                    <th scope="row" className="row-feature">{row.feature}</th>
                    <td
                      className={activeType === 'white-label' ? 'highlight-td' : ''}
                      data-label="White Label Brand"
                    >
                      {row.whiteLabel}
                    </td>
                    <td
                      className={activeType === 'sourcing-partners' ? 'highlight-td' : ''}
                      data-label="Sourcing Partner"
                    >
                      {row.sourcingPartner}
                    </td>
                    <td data-label="Traditional Retail Buy">{row.traditionalRetail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Interactive FAQ Section */}
      <section className="w365-faq">
        <div className="w365-faq-inner">
          <div className="w365-faq-header">
            <h2 className="w365-faq-title">Frequently Asked Questions</h2>
            <p className="w365-faq-subtitle">Everything you need to know about onboarding, custom branding, MOQ, and fulfillment SLAs.</p>
            <button
              type="button"
              className="faq-ask-btn"
              onClick={handleInquiry}
            >
              <span>Submit Inquiry Form</span>
              <ArrowRight size={14} />
            </button>
          </div>

          <div className="w365-faq-list">
            {page.faqs.map((faq, index) => {
              const isOpen = expandedFaq === index;
              return (
                <div key={faq.q} className={`w365-faq-item ${isOpen ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className="w365-faq-trigger"
                    onClick={() => setExpandedFaq(isOpen ? -1 : index)}
                    aria-expanded={isOpen}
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
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

export default PartnerProgramPage;
