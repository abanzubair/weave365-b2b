/**
 * @file FreeVsPaidComparison.jsx
 * @description Shared 3-row "Free vs Paid" comparison clarifying that standard
 * reselling and 1-piece blind dropshipping on Weave 365 require zero subscription.
 * All pricing, MOQ, QC, and SLA figures are derived directly from live repository
 * sources (`businessFacts.js` and `DeveloperApiLandingPage.jsx` / `DeveloperDashboard.jsx`).
 *
 * @module components/FreeVsPaidComparison
 */

import Link from 'next/link';
import { ArrowRight, Check } from './icons.jsx';
import { BUSINESS_FACTS } from '../data/businessFacts.js';
import '../styles/freeVsPaid.css';

const TIERS = [
  {
    id: 'free-reseller',
    name: 'Free Reseller Account',
    badge: 'No Subscription Required',
    badgeTone: 'free',
    costPrimary: '₹0 to join',
    costNote: 'No registration, setup, or monthly fee. Pay only the listed product price per order (prepaid before dispatch; no COD).',
    bestFor:
      'WhatsApp, Instagram & Facebook resellers, home-based boutiques, and new sellers starting with zero inventory.',
    included: [
      `1-piece minimum order (${BUSINESS_FACTS.moq.singlePiece} pc blind dropshipping)`,
      'Watermark-free HD catalog download & WhatsApp sharing cards',
      'Set your own retail markup & keep 100% of your profit spread',
      `Blind white-label dispatch under your brand name (${BUSINESS_FACTS.qualityControl.label})`,
      'Domestic India & international express shipping access',
    ],
    ctaLabel: 'Create Free Account',
    ctaHref: '/signup',
    ctaVariant: 'primary',
  },
  {
    id: 'paid-api',
    name: 'Paid API Sync',
    badge: 'Optional Add-On',
    badgeTone: 'optional',
    costPrimary: '₹299/mo or ₹499/mo',
    costNote: 'Growth Partner: ₹299/mo (₹852 / 3 mo) · Pro Scale: ₹499/mo (₹1,422 / 3 mo) — save 5% on quarterly billing.',
    bestFor:
      'Shopify, WooCommerce, PrestaShop & custom e-commerce stores automating catalog sync, stock checks, or order forwarding.',
    included: [
      'Growth (₹299/mo): 10,000 req/mo (3 req/sec), live catalog & stock-status sync (manual orders)',
      'Pro Scale (₹499/mo): 25,000 req/mo (5 req/sec) + automated dropship Orders API (/api/v1/orders)',
      'Official WooCommerce plugin (.zip, HPOS ready) & Shopify SyncX / Matrixify feeds',
      'Priority Varanasi loom dispatch queue on Pro Scale',
      'Requires a free reseller account; cancel or stay on Free anytime',
    ],
    ctaLabel: 'Explore API Plans',
    ctaHref: '/developer-api',
    ctaVariant: 'outline',
  },
  {
    id: 'wholesale-sets',
    name: 'Wholesale Set Orders',
    badge: 'Bulk & Custom Lots',
    badgeTone: 'wholesale',
    costPrimary: '₹0 platform fee',
    costNote: `Pay wholesale lot rates per order. Domestic GST invoice under ${BUSINESS_FACTS.legalName} (HSN ${BUSINESS_FACTS.fulfillment.hsCodes.join(' / ')}).`,
    bestFor:
      'Retail showrooms, established boutiques, distributors & overseas importers sourcing multi-piece sets or custom weaves.',
    included: [
      `${BUSINESS_FACTS.moq.starterTrialPack} B2B Starter Trial Pack (mix & match across fabrics at wholesale rates)`,
      'Ready-stock wholesale lots with transparent INR set pricing',
      `Custom weaving & dyeing from ${BUSINESS_FACTS.moq.customWeaving} pieces per design`,
      `${BUSINESS_FACTS.qualityControl.label} at ${BUSINESS_FACTS.address.addressLocality} hub (${BUSINESS_FACTS.fulfillment.handlingLabel.toLowerCase()} dispatch)`,
      `Export documentation & commercial invoice (IEC ${BUSINESS_FACTS.iec})`,
    ],
    ctaLabel: 'Browse Wholesale',
    ctaHref: '/wholesale',
    ctaVariant: 'outline',
  },
];

export function FreeVsPaidComparison({ id = 'free-vs-paid', className = '' }) {
  const headingId = `${id}-heading`;

  return (
    <section
      id={id}
      className={`fvp-section${className ? ` ${className}` : ''}`}
      aria-labelledby={headingId}
    >
      <div className="fvp-inner">
        <header className="fvp-header">
          <h2 id={headingId} className="fvp-title">
            Free vs Paid: What Do You Actually Pay?
          </h2>
          <p className="fvp-subtitle">
            You do <strong>not</strong> need a paid plan to start reselling or dropshipping Banarasi sarees and suits with {BUSINESS_FACTS.brandName}. Register free, share catalogs, and ship 1-piece orders — upgrade only if you want automated store API sync or bulk wholesale lots.
          </p>
        </header>

        <div className="fvp-table-wrap" role="region" aria-labelledby={headingId}>
          <table className="fvp-table">
            <thead>
              <tr>
                <th scope="col" className="fvp-th-plan">Option</th>
                <th scope="col" className="fvp-th-cost">What It Costs</th>
                <th scope="col" className="fvp-th-best">Best For</th>
                <th scope="col" className="fvp-th-included">What&apos;s Included</th>
                <th scope="col" className="fvp-th-action">Next Step</th>
              </tr>
            </thead>
            <tbody>
              {TIERS.map((tier) => (
                <tr
                  key={tier.id}
                  className={`fvp-row${tier.id === 'free-reseller' ? ' fvp-row--free' : ''}`}
                >
                  <th scope="row" className="fvp-cell fvp-cell--plan">
                    <span className={`fvp-badge fvp-badge--${tier.badgeTone}`}>
                      {tier.badge}
                    </span>
                    <span className="fvp-plan-name">{tier.name}</span>
                  </th>

                  <td className="fvp-cell fvp-cell--cost" data-label="What It Costs">
                    <span className="fvp-cost-primary">{tier.costPrimary}</span>
                    <span className="fvp-cost-note">{tier.costNote}</span>
                  </td>

                  <td className="fvp-cell fvp-cell--best" data-label="Best For">
                    <p className="fvp-best-text">{tier.bestFor}</p>
                  </td>

                  <td className="fvp-cell fvp-cell--included" data-label="What's Included">
                    <ul className="fvp-features">
                      {tier.included.map((item) => (
                        <li key={item} className="fvp-feature-item">
                          <Check size={14} className="fvp-check-icon" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </td>

                  <td className="fvp-cell fvp-cell--action" data-label="Next Step">
                    <Link
                      href={tier.ctaHref}
                      className={`fvp-cta fvp-cta--${tier.ctaVariant}`}
                    >
                      <span>{tier.ctaLabel}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="fvp-footnote">
          All reseller, API, and wholesale orders are prepaid prior to dispatch (COD is currently unavailable). API plan pricing matches our live Developer API plans; GST and international shipping apply as applicable at checkout.
        </p>
      </div>
    </section>
  );
}

export default FreeVsPaidComparison;
