/**
 * @file FreeVsPaidComparison.jsx
 * @description Minimal editorial 3-column "Free vs Paid" comparison clarifying
 * that standard reselling and 1-piece blind dropshipping on Weave 365 require
 * zero subscription. All pricing, MOQ, QC, and SLA figures come directly from
 * `businessFacts.js` and live Developer API plans.
 *
 * @module components/FreeVsPaidComparison
 */

import Link from 'next/link';
import { ArrowRight } from './icons.jsx';
import { BUSINESS_FACTS } from '../data/businessFacts.js';
import '../styles/freeVsPaid.css';

const TIERS = [
  {
    id: 'free-reseller',
    name: 'Reseller Account',
    costPrimary: '₹0 to join',
    costNote: 'No setup or monthly fee. Pay only per order.',
    bestFor: 'WhatsApp, Instagram & boutique resellers starting with zero stock.',
    included: [
      `${BUSINESS_FACTS.moq.singlePiece}-piece MOQ blind dropshipping`,
      'Watermark-free HD catalog & sharing cards',
      'Set your own retail markup & keep 100% margin',
      `White-label dispatch with ${BUSINESS_FACTS.qualityControl.label}`,
    ],
    ctaLabel: 'Create free account',
    ctaHref: '/signup',
    isPrimary: true,
  },
  {
    id: 'paid-api',
    name: 'API Sync Plans',
    costPrimary: '₹299 / ₹499 mo',
    costNote: 'Quarterly: ₹852 or ₹1,422 (save 5%). Cancel anytime.',
    bestFor: 'Shopify, WooCommerce & custom stores automating stock or orders.',
    included: [
      'Growth (₹299/mo): 10k req/mo catalog & stock sync',
      'Pro Scale (₹499/mo): 25k req/mo + automated Orders API',
      'WooCommerce plugin (.zip) & Shopify SyncX feeds',
      'Priority dispatch queue on Pro Scale',
    ],
    ctaLabel: 'Explore API plans',
    ctaHref: '/developer-api',
    isPrimary: false,
  },
  {
    id: 'wholesale-sets',
    name: 'Wholesale Orders',
    costPrimary: '₹0 platform fee',
    costNote: `Pay set rates per order. GST under ${BUSINESS_FACTS.legalName}.`,
    bestFor: 'Showrooms, distributors & importers buying sets or custom weaves.',
    included: [
      `${BUSINESS_FACTS.moq.starterTrialPack} Starter Trial Pack (mix & match)`,
      'Ready-stock wholesale sets with live INR pricing',
      `Custom weaving from ${BUSINESS_FACTS.moq.customWeaving} pcs/design`,
      `Export invoice & HSN ${BUSINESS_FACTS.fulfillment.hsCodes.join(' / ')} (IEC ${BUSINESS_FACTS.iec})`,
    ],
    ctaLabel: 'Browse wholesale',
    ctaHref: '/wholesale',
    isPrimary: false,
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
            Free vs Paid: What You Actually Pay
          </h2>
          <p className="fvp-subtitle">
            You do <strong>not</strong> need a paid plan to resell or dropship with {BUSINESS_FACTS.brandName}. Start free with 1-piece orders — upgrade only if you want automated API sync or bulk sets.
          </p>
        </header>

        <div className="fvp-grid">
          {TIERS.map((tier) => (
            <article
              key={tier.id}
              className={`fvp-col${tier.isPrimary ? ' fvp-col--primary' : ''}`}
            >
              <div className="fvp-col-head">
                <h3 className="fvp-plan-name">{tier.name}</h3>
                <div className="fvp-price-row">
                  <span className="fvp-cost-primary">{tier.costPrimary}</span>
                  <span className="fvp-cost-note">{tier.costNote}</span>
                </div>
                <p className="fvp-best-text">{tier.bestFor}</p>
              </div>

              <ul className="fvp-features">
                {tier.included.map((item) => (
                  <li key={item} className="fvp-feature-item">
                    {item}
                  </li>
                ))}
              </ul>

              <div className="fvp-action">
                <Link
                  href={tier.ctaHref}
                  className={tier.isPrimary ? 'fvp-cta-primary' : 'fvp-cta-link'}
                >
                  <span>{tier.ctaLabel}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>

        <p className="fvp-footnote">
          All orders are prepaid prior to dispatch (COD is currently unavailable). GST and shipping apply as applicable at checkout.
        </p>
      </div>
    </section>
  );
}

export default FreeVsPaidComparison;
