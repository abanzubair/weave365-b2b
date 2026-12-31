/**
 * @file DeveloperApiLandingPage.jsx
 * @description Minimal, Refined Light-Mode Landing Page for Weave365 B2B Developer API
 * Simple, clean, minimalist design with editorial typography and zero visual bloat:
 * - Pure light mode, true edge-to-edge hairline dividers, ample whitespace
 * - Editorial serif headings (Marcellus / Georgia) matching Weave365 heritage
 * - Clean inline metrics strip with crisp vertical hairlines (zero double-borders)
 * - Restrained, purposeful sections: Primitives, Platforms, Endpoints, Pricing, FAQ, CTA
 * - Strictly adhering to @modern-web-guidance (semantic HTML, native accessible accordion, text-wrap)
 * - Zero bento grids, zero gradients, zero eyebrow kicker headings, zero repetitive buttons
 * 
 * @module views/DeveloperApiLandingPage
 */

'use client';

import React, { useState } from 'react';
import { ChevronDown } from '../components/icons.jsx';
import Breadcrumb from '../components/Breadcrumb.jsx';
import { BillingCycleToggle } from '../components/developer/SegmentedControl.jsx';
import '../styles/developerApiLanding.css';

const PLATFORMS = [
  {
    name: 'Shopify',
    tag: 'SyncX & Matrixify',
    desc: 'Pre-formatted hourly inventory feed URLs. Supports dynamic profit markups (e.g. +35%) and automated variant mapping.'
  },
  {
    name: 'WooCommerce',
    tag: 'Official Plugin v1.2.0 • HPOS Ready',
    desc: 'One-click 22-column catalog CSV import with self-serve markup, hourly stock sync, live Classic & Blocks checkout guard, HPOS compatibility, and optional automated order forwarding.'
  },
  {
    name: 'PrestaShop',
    tag: 'REST Connector',
    desc: 'Turnkey inventory connector designed for European and international multi-currency fashion storefronts.'
  },
  {
    name: 'Custom Apps & SDKs',
    tag: 'REST • JSON',
    desc: 'Clean, predictable JSON payloads. Integrates with Node.js, Python, PHP, mobile applications, or enterprise ERPs.'
  }
];

const CORE_ENDPOINTS = [
  {
    method: 'GET',
    path: '/api/v1/catalog',
    desc: 'Full wholesale catalog feed with high-res model photography, zari specs, and reseller wholesale pricing.'
  },
  {
    method: 'GET',
    path: '/api/v1/stock-status',
    desc: 'Sub-40ms live stock status map across Varanasi weaving clusters to verify availability before checkout.'
  },
  {
    method: 'POST',
    path: '/api/v1/orders',
    desc: 'Submit wholesale dropship orders. Varanasi master weavers package and dispatch directly under your white label.'
  },
  {
    method: 'GET',
    path: '/api/v1/orders',
    desc: 'Query fulfillment status and live AWB tracking milestones across Bluedart, Delhivery, and Xpressbees.'
  }
];

export default function DeveloperApiLandingPage({ onSwitchToDocs }) {
  const [billingCycle, setBillingCycle] = useState('monthly'); // 'monthly' | 'quarterly'
  const isQuarterly = billingCycle === 'quarterly';

  return (
    <div className="api-min-root">
      {/* --------------------------------------------------------------------
          Breadcrumbs Only (Top sub-bar, border, and extra buttons removed)
          -------------------------------------------------------------------- */}
      <div className="api-min-breadcrumb-container">
        <Breadcrumb
          items={[
            { name: 'Home', url: '/' },
            { name: 'Developer API' }
          ]}
        />
      </div>

      {/* --------------------------------------------------------------------
          Minimal Hero Section
          -------------------------------------------------------------------- */}
      <section className="api-min-hero-wrap" aria-labelledby="hero-title">
        {/* Decorative Stationery Aura Frames (purely visual, zero network weight) */}
        <div className="api-hero-frames" aria-hidden="true">
          {/* Top-Left: Teal & Blush indexed spec card */}
          <div className="api-aura-frame api-aura-frame--teal">
            <span className="api-frame-micro api-frame-pos-tl">&lt;REST · JSON&gt;</span>
            <div className="api-frame-index">
              <span>&lt;01&gt;</span>
              <span>&lt;02&gt;</span>
              <span>&lt;03&gt;</span>
              <span>&lt;04&gt;</span>
              <span>&lt;05&gt;</span>
            </div>
            <span className="api-frame-hand api-frame-pos-bl">GET /api/v1/catalog</span>
          </div>

          {/* Top-Right: Dusty Coral-Rose bracket card */}
          <div className="api-aura-frame api-aura-frame--rose">
            <span className="api-frame-micro api-frame-pos-tr">webhook · dispatch</span>
            <span className="api-frame-brace api-frame-brace--l">&#123;</span>
            <span className="api-frame-brace api-frame-brace--r">&#125;</span>
            <span className="api-frame-hand api-frame-pos-bl">200 OK · blind label</span>
          </div>

          {/* Bottom-Left: Cobalt-Sky Memo card */}
          <div className="api-aura-frame api-aura-frame--blue">
            <span className="api-frame-memo">MEMO</span>
            <div className="api-frame-steps">
              <span>1)</span>
              <span>2)</span>
              <span>3)</span>
              <span>&hellip;</span>
            </div>
            <span className="api-frame-hand api-frame-hand--light api-frame-pos-tr">sync · 40ms</span>
            <span className="api-frame-micro api-frame-pos-br">live loom stock</span>
          </div>

          {/* Bottom-Right: Muted Lavender payload card */}
          <div className="api-aura-frame api-aura-frame--lavender">
            <span className="api-frame-brace api-frame-brace--lt">&#123;</span>
            <span className="api-frame-brace api-frame-brace--rt">&#125;</span>
            <p className="api-frame-payload">
              &quot;status&quot;: &quot;shipped&quot;,<br />
              &quot;carrier&quot;: &quot;bluedart&quot;
            </p>
            <span className="api-frame-micro api-frame-pos-bl">v1.2 · HPOS ready</span>
          </div>

          {/* Bottom-Center: Peeking Soft Sage card */}
          <div className="api-aura-frame api-aura-frame--sage">
            <span className="api-frame-tag">&lt;LIVE LOOM FEED&gt;</span>
          </div>
        </div>

        <div className="api-min-hero">
          <div className="api-min-hero-content">
            <h1 id="hero-title" className="api-min-hero-title">
              Direct loom sourcing, delivered by API.
            </h1>

            <p className="api-min-hero-subtitle">
              Sync authentic Banarasi inventory, check live weaver stock, and automate white-label fulfillment.
            </p>

            <div className="api-min-hero-actions">
              <a href="/account?tab=developer" className="api-btn-dark">
                Get API Key
              </a>
              {onSwitchToDocs && (
                <button type="button" className="api-btn-light" onClick={onSwitchToDocs}>
                  Docs
                </button>
              )}
            </div>
          </div>

          {/* Minimal inline metrics strip (Zero double-borders, crisp hairlines) */}
          <div className="api-min-metrics-strip" aria-label="Key Weave365 Metrics">
            <div className="api-min-metric">
              <span className="api-min-metric-val">200+</span>
              <span className="api-min-metric-lbl">Varanasi Weavers</span>
            </div>
            <div className="api-min-metric-divider" aria-hidden="true" />
            <div className="api-min-metric">
              <span className="api-min-metric-val">1 Piece</span>
              <span className="api-min-metric-lbl">No Minimum Order</span>
            </div>
            <div className="api-min-metric-divider" aria-hidden="true" />
            <div className="api-min-metric">
              <span className="api-min-metric-val">100%</span>
              <span className="api-min-metric-lbl">Blind White-Label</span>
            </div>
            <div className="api-min-metric-divider" aria-hidden="true" />
            <div className="api-min-metric">
              <span className="api-min-metric-val">40+</span>
              <span className="api-min-metric-lbl">Countries Shipped</span>
            </div>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------------------
          Core Capabilities: Clean Editorial Grid (Full-bleed hairline top)
          -------------------------------------------------------------------- */}
      <section className="api-min-section-wrap" aria-labelledby="capabilities-title">
        <div className="api-min-section">
          <div className="api-min-section-header">
            <h2 id="capabilities-title">Commerce primitives for modern fashion retailers</h2>
            <p>Everything you need to automate catalog synchronization, stock checks, and blind fulfillment.</p>
          </div>

          <div className="api-min-features-grid">
            <div className="api-min-feature-item">
              <h3>Real-Time Catalog Sync</h3>
              <p>Access high-resolution model photography, zari weave specifications, fabric details, and real-time wholesale reseller rates.</p>
            </div>
            <div className="api-min-feature-item">
              <h3>Live Loom Verification</h3>
              <p>Sub-40ms stock queries directly against Varanasi weaving clusters to verify availability before capturing customer payments.</p>
            </div>
            <div className="api-min-feature-item">
              <h3>Automated Dropshipping</h3>
              <p>Submit wholesale orders programmatically. Varanasi master weavers package and dispatch parcels with your custom white-label packing slip.</p>
            </div>
            <div className="api-min-feature-item">
              <h3>Courier Tracking</h3>
              <p>Live AWB tracking numbers, carrier details (Delhivery, Bluedart, Xpressbees), and milestone updates via <code>GET /orders</code>.</p>
            </div>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------------------
          Supported Platforms: Clean Minimal Cards (Full-bleed hairline top)
          -------------------------------------------------------------------- */}
      <section className="api-min-section-wrap" aria-labelledby="platforms-title">
        <div className="api-min-section">
          <div className="api-min-section-header">
            <h2 id="platforms-title">Seamless platform integrations</h2>
            <p>Connect your existing storefront or build bespoke workflows with standard REST JSON.</p>
          </div>

          <div className="api-min-platforms-grid">
            {PLATFORMS.map((platform) => (
              <div key={platform.name} className="api-min-platform-card">
                <div className="api-min-platform-head">
                  <span className="api-min-platform-name">{platform.name}</span>
                </div>
                <p className="api-min-platform-desc">{platform.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------------------
          REST Endpoints: Monospace Clean List (Full-bleed hairline top)
          -------------------------------------------------------------------- */}
      <section className="api-min-section-wrap" aria-labelledby="endpoints-title">
        <div className="api-min-section">
          <div className="api-min-section-header">
            <h2 id="endpoints-title">Core REST Endpoints</h2>
            <p>Clean, predictable endpoints optimized for low latency and zero payload overhead.</p>
          </div>

          <div className="api-min-endpoints-list">
            {CORE_ENDPOINTS.map((endpoint, idx) => (
              <div key={idx} className="api-min-endpoint-row">
                <span className={`api-min-verb ${endpoint.method.toLowerCase()}`}>
                  {endpoint.method}
                </span>
                <code className="api-min-path">{endpoint.path}</code>
                <span className="api-min-desc">{endpoint.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------------------
          Transparent Pricing: Minimal 2-Column Comparison (Full-bleed hairline top)
          -------------------------------------------------------------------- */}
      <section className="api-min-section-wrap" aria-labelledby="pricing-title">
        <div className="api-min-section">
          <div className="api-min-section-header">
            <h2 id="pricing-title">Simple, transparent pricing</h2>
            <p>Select the plan matched to your store&apos;s monthly sync and dropship order volume.</p>
          </div>

          <BillingCycleToggle value={billingCycle} onChange={setBillingCycle} align="start" />

          <div className="api-min-pricing-wrap">
            <div className="api-min-pricing-card">
              <div className="api-min-pricing-head">
                <div>
                  <h3>Growth Partner</h3>
                  <p>For stores syncing live stock &amp; catalog feeds.</p>
                </div>
                <div className="api-min-price">
                  {isQuarterly ? (
                    <>
                      <div className="api-min-price-row">
                        <span className="api-min-original-price">₹897</span>
                        <span className="amount">₹852</span>
                        <span className="period">/ 3 months</span>
                      </div>
                      <span className="api-min-savings-line">₹284 / month · Save 5%</span>
                    </>
                  ) : (
                    <>
                      <span className="amount">₹299</span>
                      <span className="period">/mo</span>
                    </>
                  )}
                </div>
              </div>
              <ul className="api-min-pricing-list">
                <li>
                  {isQuarterly
                    ? '10,000 API requests / month (3 req/sec · 90-day access)'
                    : '10,000 API requests / month (3 req/sec)'}
                </li>
                <li>Full B2R catalog feed access (<code>/catalog</code>)</li>
                <li>Real-time stock status sync (<code>/stock-status</code>)</li>
                <li>WooCommerce Plugin (.zip) &amp; Shopify feed compatibility</li>
                <li>Standard B2R wholesale pricing</li>
              </ul>
              <a
                href={`/account?tab=developer&plan=growth&cycle=${billingCycle}`}
                className="api-btn-outline"
              >
                {isQuarterly ? 'Activate Growth Plan (3 Months)' : 'Activate Growth Plan'}
              </a>
            </div>

            <div className="api-min-pricing-card featured">
              <div className="api-min-pricing-head">
                <div>
                  <h3>Pro Scale</h3>
                  <p>Full automation: Catalog Sync + Dropship Orders API.</p>
                </div>
                <div className="api-min-price">
                  {isQuarterly ? (
                    <>
                      <div className="api-min-price-row">
                        <span className="api-min-original-price">₹1,497</span>
                        <span className="amount">₹1,422</span>
                        <span className="period">/ 3 months</span>
                      </div>
                      <span className="api-min-savings-line">₹474 / month · Save 5%</span>
                    </>
                  ) : (
                    <>
                      <span className="amount">₹499</span>
                      <span className="period">/mo</span>
                    </>
                  )}
                </div>
              </div>
              <ul className="api-min-pricing-list">
                <li>
                  {isQuarterly
                    ? '25,000 API requests / month (5 req/sec · 90-day access)'
                    : '25,000 API requests / month (5 req/sec)'}
                </li>
                <li>Automated dropship Orders API (<code>/orders</code>)</li>
                <li>Everything included in Growth Partner</li>
                <li>Priority Varanasi loom dispatch queue</li>
                <li>Dedicated technical account manager</li>
              </ul>
              <a
                href={`/account?tab=developer&plan=pro&cycle=${billingCycle}`}
                className="api-btn-dark"
              >
                {isQuarterly ? 'Activate Pro Scale (3 Months)' : 'Activate Pro Scale'}
              </a>
            </div>
          </div>

          <p className="api-min-enterprise-note">
            Need higher request quotas or custom ERP integration? <a href="/contact">Talk to our enterprise team &rarr;</a>
          </p>
        </div>
      </section>

      {/* --------------------------------------------------------------------
          Accessible Minimal FAQ Accordion (Full-bleed hairline top)
          -------------------------------------------------------------------- */}
      <section className="w365-faq" aria-labelledby="faq-title">
        <div className="w365-faq-inner">
          <div className="w365-faq-header w365-faq-header--left">
            <h2 id="faq-title" className="w365-faq-title">Frequently asked questions</h2>
          </div>

          <div className="w365-faq-list" role="region" aria-labelledby="faq-title">
            <details className="w365-faq-item">
              <summary className="w365-faq-trigger">
                <span className="w365-faq-q-wrap">
                  <span className="w365-faq-question">How do I get access to an API key?</span>
                </span>
                <ChevronDown size={18} className="w365-faq-icon" aria-hidden="true" />
              </summary>
              <div className="w365-faq-panel">
                <div className="w365-faq-answer">
                  <p>
                    Sign up for a free Weave365 reseller account and navigate to the <strong>Developer</strong> tab in your account dashboard. Production keys (<code>w365_live_...</code>) activate immediately upon choosing a Growth or Pro plan, and admin-provisioned Sandbox test keys (<code>w365_test_...</code>) are available on request for integration testing (100 req/month, 1 sample product per category, simulated orders).
                  </p>
                </div>
              </div>
            </details>

            <details className="w365-faq-item">
              <summary className="w365-faq-trigger">
                <span className="w365-faq-q-wrap">
                  <span className="w365-faq-question">Can I connect Shopify or WooCommerce without writing custom backend code?</span>
                </span>
                <ChevronDown size={18} className="w365-faq-icon" aria-hidden="true" />
              </summary>
              <div className="w365-faq-panel">
                <div className="w365-faq-answer">
                  <p>
                    Yes. For <strong>Shopify</strong>, we provide pre-formatted JSON and CSV feed URLs compatible with <strong>SyncX</strong>, <strong>Stock Sync</strong>, and <strong>Matrixify</strong>, plus native webhook order forwarding. For <strong>WooCommerce</strong>, our official <strong>v1.2.0 WordPress plugin (.zip)</strong> provides one-click 22-column catalog CSV export with custom markup and rounding, hourly stock sync, live Classic &amp; Blocks checkout protection, HPOS support, and optional automated order forwarding with zero coding.
                  </p>
                </div>
              </div>
            </details>

            <details className="w365-faq-item">
              <summary className="w365-faq-trigger">
                <span className="w365-faq-q-wrap">
                  <span className="w365-faq-question">Does the customer know the parcel came from Weave365?</span>
                </span>
                <ChevronDown size={18} className="w365-faq-icon" aria-hidden="true" />
              </summary>
              <div className="w365-faq-panel">
                <div className="w365-faq-answer">
                  <p>
                    No. All dropship orders dispatched through the API feature 100% white-label packaging. The courier dispatch slip displays your store name as the sender, your customer&apos;s retail purchase price, and includes zero Weave365 branding.
                  </p>
                </div>
              </div>
            </details>

            <details className="w365-faq-item">
              <summary className="w365-faq-trigger">
                <span className="w365-faq-q-wrap">
                  <span className="w365-faq-question">How does live loom stock verification work?</span>
                </span>
                <ChevronDown size={18} className="w365-faq-icon" aria-hidden="true" />
              </summary>
              <div className="w365-faq-panel">
                <div className="w365-faq-answer">
                  <p>
                    Our <code>GET /stock-status</code> endpoint updates continuously with Varanasi loom production status. If an order is submitted for a SKU that is exhausted, the API immediately returns a <code>409 Conflict</code> with the estimated loom replenishment date to prevent unexpected billing.
                  </p>
                </div>
              </div>
            </details>

            <details className="w365-faq-item">
              <summary className="w365-faq-trigger">
                <span className="w365-faq-q-wrap">
                  <span className="w365-faq-question">What rate limits and monthly quotas apply?</span>
                </span>
                <ChevronDown size={18} className="w365-faq-icon" aria-hidden="true" />
              </summary>
              <div className="w365-faq-panel">
                <div className="w365-faq-answer">
                  <p>
                    The Growth Partner plan (₹299/mo) provides 10,000 requests per month (3 req/sec), ideal for automated catalog and stock syncing. The Pro Scale plan (₹499/mo) provides 25,000 requests per month (5 req/sec), including full automated dropship order placement.
                  </p>
                </div>
              </div>
            </details>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------------------
          Refined Minimal Footer CTA (Full-bleed hairline top)
          -------------------------------------------------------------------- */}
      <section className="api-min-footer-cta-wrap" aria-labelledby="cta-title">
        <div className="api-min-footer-cta">
          <h2 id="cta-title">Start sourcing handlooms via API</h2>
          <p>Generate your API credentials and start syncing your store in minutes.</p>
          <div className="api-min-hero-actions">
            <a href="/account?tab=developer" className="api-btn-dark">
              Get API Key
            </a>
            {onSwitchToDocs && (
              <button type="button" className="api-btn-light" onClick={onSwitchToDocs}>
                Read Documentation
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
