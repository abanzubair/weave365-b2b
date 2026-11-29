/**
 * @file AffiliateProgramPage.jsx
 * @description B2B Affiliate Partner Program landing page for Weave 365 (Nexrize Ventures, Varanasi).
 * Positioned for textile brokers, sourcing consultants, B2B fashion educators, and wholesale
 * community admins referring boutiques, retailers, resellers, and international export buyers.
 *
 * @module views/AffiliateProgramPage
 */

import { useState } from 'react';
import {
  ArrowRight,
  UserPlus,
  Link2,
  Coins,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  LineChart,
  BadgeCheck,
  Building2,
  Globe,
  Users,
  BookOpen,
  Landmark,
  Clock,
  CheckCircle2,
  FileText,
} from '../components/icons.jsx';
import Breadcrumb from '../components/Breadcrumb.jsx';
import { WhatsappIcon } from '../components/WhatsappIcon.jsx';
import { storeConfig } from '../config.js';
import '../styles/affiliateProgramPage.css';

export const AFFILIATE_FAQS = [
  {
    q: 'Who can join the Weave 365 B2B Affiliate Program?',
    a: 'Textile brokers, boutique sourcing consultants, B2B fashion educators, wholesale community admins, and trade networks who refer boutique owners, ethnic wear retailers, wholesalers, resellers, and international export buyers to Weave 365. Registration is ₹0 with no sales quotas.',
  },
  {
    q: 'How do the tiered B2B commission rates and high-volume bonus work?',
    a: 'All approved affiliates start at a 5.0% standard catalog rate on signup. Tier 1 (Reseller & Small Boutique Starter online catalog checkouts) earns 5%–7%; Tier 2 (Wholesale & Retail Store Bulk orders from ₹50,000 to ₹3,00,000) earns 3%–5%; and Tier 3 (Export, Private Label & Custom Weaving POs of ₹3,00,000+) earns 2%–3%. Top recurring partners generating over ₹5,00,000 in verified monthly referred GMV qualify for a +1%–2% High-Volume Partner Bonus, up to a 10% maximum cap.',
  },
  {
    q: 'How are referrals tracked across online checkouts and WhatsApp bulk inquiries?',
    a: 'When a prospective buyer clicks your approved ?ref=CODE link, a 30-day last-click attribution identifier is saved in their browser. Any online catalog checkout or WhatsApp bulk inquiry submitted during that 30-day window automatically attaches your Partner Ref code so the Varanasi sales desk attributes both web orders and high-value bulk POs to your account.',
  },
  {
    q: 'How long does partner approval take and how do I get my referral link?',
    a: 'Applications submitted through your account are reviewed by our Varanasi partner team within 24–48 business hours. Upon approval, your custom referral links and partner code are generated and unlocked inside your Account Affiliate Dashboard.',
  },
  {
    q: 'When do Pending commissions become Approved and get settled?',
    a: 'Commissions are calculated on the net product value after discounts and coupons, excluding GST, shipping, insurance, and customs charges. A Pending commission moves to Approved only after (1) full buyer payment verification, (2) delivery completion, and (3) expiry of the 7-day post-delivery inspection and defect-claim window. Approved balances are settled manually once a month between the 1st and 7th of the following month.',
  },
  {
    q: 'What is the minimum payout threshold and which payout methods are supported?',
    a: 'The minimum monthly settlement threshold is ₹2,000. If your approved balance is below ₹2,000 in a given cycle, it rolls over automatically to the next month until the threshold is met. Indian partners are paid via UPI, NEFT, IMPS, or RTGS, and international export affiliates receive payouts via SWIFT wire transfer or Wise.',
  },
  {
    q: 'What tax and KYC compliance is required for affiliate payouts?',
    a: 'Before payout release, partners must complete bank/UPI and PAN verification in their Affiliate Dashboard. Domestic payouts are subject to applicable TDS deductions under Section 194H of the Income Tax Act and GST invoicing rules where applicable.',
  },
  {
    q: 'How is the Affiliate Program different from Reselling or B2B Sourcing Partnership, and which orders are excluded?',
    a: 'Affiliate Partners earn 2%–10% tiered referral commissions by introducing B2B buyers without buying stock or managing orders, whereas Resellers/Dropshippers set their own retail margin on catalog orders and Sourcing Partners coordinate ongoing multi-weaver procurement. Self-referrals, cancelled orders, and verified defective returns are excluded from commission eligibility.',
  },
];

const PERSONAS = [
  {
    icon: BookOpen,
    tag: 'Media & Advisory',
    title: 'B2B Fashion & Boutique Business Creators',
    desc: 'YouTube business educators, Instagram boutique mentors, and trade publication writers advising store owners on sourcing authentic Banarasi inventory directly from Varanasi.',
  },
  {
    icon: Building2,
    tag: 'Trade & Export',
    title: 'Textile Brokers & Sourcing Consultants',
    desc: 'Independent merchandising agents, bridal trousseau buyers, and export facilitators introducing multi-brand retailers or international importers for bulk and custom weaving orders.',
  },
  {
    icon: Users,
    tag: 'Networks & Diaspora',
    title: 'Wholesale & Reseller Community Owners',
    desc: 'Admins running WhatsApp, Telegram, or Facebook trade groups across India and NRI hubs (US, UK, UAE, Singapore) connecting active ethnic wear sellers with factory-direct pricing.',
  },
];

const COMMISSION_TIERS = [
  {
    tier: 'Tier 1 · Reseller & Small Boutique Starter',
    scope: 'Online catalog checkouts',
    rate: '5% – 7%',
    notes: '5.0% standard starting rate assigned on signup; scales with verified boutique volume.',
  },
  {
    tier: 'Tier 2 · Wholesale & Retail Store Bulk',
    scope: '₹50,000 – ₹3,00,000 bundles',
    rate: '3% – 5%',
    notes: 'Covers multi-set wholesale bundles and curated showroom restock orders.',
  },
  {
    tier: 'Tier 3 · Export, Private Label & Custom Weaving POs',
    scope: '₹3,00,000+ bulk & bespoke runs',
    rate: '2% – 3%',
    notes: 'Applies to international export consignments, white-label runs, and custom loom POs.',
  },
  {
    tier: 'High-Volume Partner Bonus',
    scope: 'Verified monthly referred GMV > ₹5,00,000',
    rate: '+1% – 2% bonus',
    notes: 'Stacked above tier rate up to a 10% maximum cap for top recurring partners.',
  },
];

const PAYOUT_EXAMPLES = [
  {
    label: 'Boutique Starter Order',
    orderValue: '₹50,000',
    rateApplied: '6% (Tier 1)',
    payout: '₹3,000',
    detail: 'Net catalog order by a referred regional boutique',
  },
  {
    label: 'Wholesale Store Bulk',
    orderValue: '₹2,00,000',
    rateApplied: '4% (Tier 2)',
    payout: '₹8,000',
    detail: 'Seasonal wedding & festive showroom assortment',
  },
  {
    label: 'Export / Custom Weaving PO',
    orderValue: '₹6,00,000',
    rateApplied: '3% (Tier 3)',
    payout: '₹18,000',
    detail: 'Overseas bridal boutique or private-label loom PO',
  },
];

const WORKFLOW_STEPS = [
  {
    num: '01',
    icon: UserPlus,
    title: 'Apply (24–48h Verification)',
    desc: 'Submit your partner profile via your Weave 365 account at ₹0 joining fee. Our Varanasi team verifies B2B applications within 24–48 business hours.',
  },
  {
    num: '02',
    icon: Link2,
    title: 'Get Tracked Link & Partner Code',
    desc: 'Once approved, your custom ?ref=CODE URLs and Partner Code unlock in your Account Affiliate Dashboard for direct catalog and bulk-inquiry sharing.',
  },
  {
    num: '03',
    icon: LineChart,
    title: 'Automatic Checkout & Bulk Inquiry Attribution',
    desc: 'Buyers visiting via your link keep a 30-day last-click attribution token across online catalog checkouts and WhatsApp bulk inquiries.',
  },
  {
    num: '04',
    icon: Coins,
    title: 'Verified Monthly Payout',
    desc: 'Pending commissions move to Approved after payment, delivery, and the 7-day inspection window, then settle monthly between the 1st and 7th.',
  },
];

const COMPARISON_ROWS = [
  {
    dimension: 'Primary Role',
    affiliate: 'Refer B2B buyers via tracked ?ref=CODE links or bulk-inquiry introductions.',
    reseller: 'Sell Weave 365 sarees & suits to end customers under zero-inventory dropshipping.',
    sourcing: 'Coordinate multi-weaver procurement, custom MOQ, QC, and dispatch for large buyers.',
  },
  {
    dimension: 'Capital & Inventory',
    affiliate: '₹0 capital, zero inventory, zero order fulfilment or customer service.',
    reseller: 'No upfront stock; pay wholesale price only after collecting customer orders.',
    sourcing: 'Commercial procurement coordination backed by buyer purchase orders.',
  },
  {
    dimension: 'Earnings Model',
    affiliate: '2%–10% tiered referral commission on verified net order value.',
    reseller: 'Keep your own retail margin above wholesale catalog rates.',
    sourcing: 'Structured sourcing margin or trade facilitation agreement per PO.',
  },
  {
    dimension: 'Best Suited For',
    affiliate: 'Textile brokers, B2B fashion educators, sourcing consultants, trade group admins.',
    reseller: 'WhatsApp, Instagram, and boutique sellers building an ethnic wear storefront.',
    sourcing: 'Showrooms, exporters, and established textile buying houses.',
  },
];

export function AffiliateProgramPage({ user, navigate, openAuth }) {
  const [openFaq, setOpenFaq] = useState(0);

  const toggleFaq = (index) => {
    setOpenFaq((prev) => (prev === index ? null : index));
  };

  const handleApplyClick = () => {
    if (user) {
      if (navigate) {
        navigate('account?tab=influencer');
      } else if (typeof window !== 'undefined') {
        window.location.href = '/account?tab=influencer';
      }
      return;
    }
    if (openAuth) {
      openAuth();
      return;
    }
    if (navigate) {
      navigate('signup');
    }
  };

  const handleSpaLink = (e, routeSlug) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) {
      return;
    }
    if (navigate) {
      e.preventDefault();
      navigate(routeSlug);
    }
  };

  const rawWaPhone = String(storeConfig.whatsapp || storeConfig.phone || '9919101369').replace(/\D/g, '');
  const fullWaPhone = rawWaPhone.length === 10 ? `91${rawWaPhone}` : rawWaPhone;
  const partnerDeskWhatsappUrl = `https://wa.me/${fullWaPhone}?text=${encodeURIComponent(
    'Hi Weave 365 Affiliate Desk, I would like to connect regarding a B2B wholesale / export buyer referral under the Affiliate Program.'
  )}`;

  return (
    <div className="affiliate-page-container">
      {/* 1. Hero Section */}
      <section className="affiliate-hero">
        <Breadcrumb
          items={[{ name: 'Home', url: '/', route: 'home' }, { name: 'Affiliate Program' }]}
          navigate={navigate}
        />

        <div className="affiliate-hero-inner">
          <div className="affiliate-hero-content">
            <h1 className="affiliate-hero-title">
              Earn High-Ticket Commissions by Referring Banarasi Sarees Wholesale &amp; Export Buyers
            </h1>
            <p className="affiliate-hero-description affiliate-hero-description--lead">
              Connect Banarasi saree wholesalers, retailers, boutique owners, resellers, and international ethnic-wear buyers with authentic sarees sourced directly from Varanasi’s traditional looms.
            </p>
            <p className="affiliate-hero-description">
              Share your unique tracked referral links or introduce bulk weaving enquiries to Weave 365. Earn <strong className="affiliate-hero-emphasis">tiered B2B commissions</strong> on qualifying business generated through your referrals.
            </p>

            <ul className="affiliate-proof-strip" aria-label="Program highlights">
              <li className="affiliate-proof-pill">
                <Clock size={15} aria-hidden="true" />
                <span>30-Day Tracking Window</span>
              </li>
              <li className="affiliate-proof-pill">
                <Coins size={15} aria-hidden="true" />
                <span>Tiered B2B Payouts (2%–10%)</span>
              </li>
              <li className="affiliate-proof-pill">
                <BadgeCheck size={15} aria-hidden="true" />
                <span>₹0 Joining Fee</span>
              </li>
            </ul>

            <div className="affiliate-hero-actions">
              <button
                type="button"
                className="affiliate-btn-primary"
                onClick={handleApplyClick}
              >
                <span>Apply as an Affiliate</span>
                <ArrowRight size={15} className="affiliate-btn-arrow" aria-hidden="true" />
              </button>
              <a href="#commission-tiers" className="affiliate-btn-secondary">
                See Commission Tiers
              </a>
            </div>
          </div>

          <div className="affiliate-hero-visual">
            <div className="affiliate-photo-frame">
              <img
                src="https://assets.weave365.com/assets/banner/affiliate-hero.jpg"
                alt="Authentic Varanasi Banarasi silk sarees and wholesale B2B partner catalog"
                className="affiliate-hero-photo"
                width={680}
                height={510}
                loading="eager"
                fetchPriority="high"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Verified Varanasi Credibility Strip */}
      <section className="affiliate-credibility-section" aria-label="Verified Varanasi manufacturer credentials">
        <div className="affiliate-section-inner">
          <div className="affiliate-credibility-grid">
            <div className="credibility-item">
              <Building2 size={18} className="credibility-icon" aria-hidden="true" />
              <div>
                <span className="credibility-label">Registered Entity</span>
                <strong className="credibility-value">
                  {storeConfig.companyName || 'Nexrize Ventures'} · GSTIN {storeConfig.gstin || '09ADDPA8944K1ZA'}
                </strong>
              </div>
            </div>
            <div className="credibility-item">
              <Globe size={18} className="credibility-icon" aria-hidden="true" />
              <div>
                <span className="credibility-label">Export Compliance</span>
                <strong className="credibility-value">
                  DGFT IEC {storeConfig.iec || 'ADDPA8944K'} · Global Dispatch
                </strong>
              </div>
            </div>
            <div className="credibility-item">
              <ShieldCheck size={18} className="credibility-icon" aria-hidden="true" />
              <div>
                <span className="credibility-label">Varanasi Origin</span>
                <strong className="credibility-value">
                  Direct-from-Loom Sourcing · Varanasi, UP
                </strong>
              </div>
            </div>
            <div className="credibility-item">
              <CheckCircle2 size={18} className="credibility-icon" aria-hidden="true" />
              <div>
                <span className="credibility-label">Wholesale Catalog Scope</span>
                <strong className="credibility-value">
                  Authentic Banarasi Sarees &amp; Suits Collection
                </strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Who Should Join (3 B2B Personas) */}
      <section className="affiliate-personas-section">
        <div className="affiliate-section-inner">
          <div className="affiliate-section-header">
            <h2>What is the Weave 365 B2B Affiliate Program?</h2>
            <p>
              The Weave 365 B2B Affiliate Program enables individuals, marketers and business networks to refer wholesalers, retailers, boutique owners, resellers and international buyers looking for wholesale Banarasi sarees and suits. Affiliates can share unique tracked referral links or introduce bulk sourcing enquiries to earn tiered commissions on qualifying business generated through their referrals.
            </p>
          </div>

          <div className="affiliate-personas-grid">
            {PERSONAS.map((persona) => {
              const Icon = persona.icon;
              return (
                <article className="affiliate-persona-card" key={persona.title}>
                  <div className="persona-card-top">
                    <span className="persona-icon-box">
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className="persona-tag">{persona.tag}</span>
                  </div>
                  <h3>{persona.title}</h3>
                  <p>{persona.desc}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Tiered Commission Table + Realistic ₹ Earnings Examples */}
      <section id="commission-tiers" className="affiliate-tiers-section">
        <div className="affiliate-section-inner">
          <div className="affiliate-section-header">
            <h2>Tiered B2B Commission Structure</h2>
            <p>Rates scale by order format so small boutique referrals earn higher percentages while high-value wholesale and export POs deliver substantial single-order payouts</p>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="commission-tiers-caption"
            className="aff-table-wrapper"
          >
            <table className="aff-data-table">
              <caption id="commission-tiers-caption" className="aff-table-caption">
                Weave 365 B2B Affiliate Commission Tiers and High-Volume Partner Bonus
              </caption>
              <thead>
                <tr>
                  <th scope="col">Commission Tier</th>
                  <th scope="col">Order Type &amp; Volume Scope</th>
                  <th scope="col">Commission Rate</th>
                  <th scope="col">Qualification &amp; Notes</th>
                </tr>
              </thead>
              <tbody>
                {COMMISSION_TIERS.map((row) => (
                  <tr key={row.tier}>
                    <th scope="row">{row.tier}</th>
                    <td data-label="Order Scope">{row.scope}</td>
                    <td data-label="Commission Rate" className="aff-rate-cell">{row.rate}</td>
                    <td data-label="Notes">{row.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="affiliate-examples-block">
            <div className="examples-block-head">
              <h3>Realistic Single-Order Payout Examples</h3>
              <span>Calculated on net product value excluding GST, shipping, insurance &amp; customs</span>
            </div>
            <div className="affiliate-examples-grid">
              {PAYOUT_EXAMPLES.map((ex) => (
                <article className="affiliate-example-card" key={ex.label}>
                  <span className="example-label">{ex.label}</span>
                  <div className="example-math">
                    <span className="example-order">
                      <span className="example-order-currency">₹</span>
                      {ex.orderValue.replace(/^₹/, '')}
                    </span>
                    <span className="example-rate">@ {ex.rateApplied}</span>
                  </div>
                  <div className="example-payout">
                    <span>Estimated Payout</span>
                    <strong>{ex.payout}</strong>
                  </div>
                  <p className="example-detail">{ex.detail}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. How the Program Works */}
      <section id="how-it-works" className="affiliate-steps-section">
        <div className="affiliate-section-inner">
          <div className="affiliate-section-header">
            <h2>How the Weave 365 B2B Affiliate Program Works</h2>
            <p>
              Follow four clear steps to join the Weave 365 B2B Affiliate Program, share tracked referrals for wholesale Banarasi sarees and suits, generate qualified B2B enquiries, and earn tiered commissions through monthly settlements.
            </p>
          </div>

          <div className="affiliate-steps-grid">
            {WORKFLOW_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <article className="affiliate-step-item" key={step.num}>
                  <div className="affiliate-step-meta">
                    <span className="affiliate-step-num">{step.num} —</span>
                    <span className="affiliate-step-icon">
                      <Icon size={18} aria-hidden="true" />
                    </span>
                  </div>
                  <h3 className="affiliate-step-title">{step.title}</h3>
                  <p className="affiliate-step-desc">{step.desc}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Program Differentiation Matrix */}
      <section className="affiliate-matrix-section">
        <div className="affiliate-section-inner">
          <div className="affiliate-section-header">
            <h2>Which Weave 365 B2B Business Model is Right for You?</h2>
            <p>
              Review the key differences between the Weave 365 B2B Affiliate Program, B2B Sourcing, and Reselling &amp; Dropshipping to identify the business model best suited to promoting, sourcing, or selling authentic Banarasi sarees and suits.
            </p>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="partner-matrix-caption"
            className="aff-table-wrapper"
          >
            <table className="aff-data-table aff-matrix-table">
              <caption id="partner-matrix-caption" className="aff-table-caption">
                Comparison of Affiliate Program, B2B Sourcing, and Reseller / Dropshipper business models
              </caption>
              <thead>
                <tr>
                  <th scope="col">Comparison Dimension</th>
                  <th scope="col" className="aff-col-highlight">
                    <a href="/affiliate-program" onClick={(e) => handleSpaLink(e, 'affiliate-program')}>
                      Affiliate Program
                    </a>
                  </th>
                  <th scope="col">
                    <a href="/sourcing-partners" onClick={(e) => handleSpaLink(e, 'sourcing-partners')}>
                      B2B Sourcing
                    </a>
                  </th>
                  <th scope="col">
                    <a href="/resell-sarees-online" onClick={(e) => handleSpaLink(e, 'resell-sarees-online')}>
                      Reseller / Dropshipper
                    </a>
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.dimension}>
                    <th scope="row">{row.dimension}</th>
                    <td data-label="Affiliate Program" className="aff-col-highlight">{row.affiliate}</td>
                    <td data-label="B2B Sourcing">{row.sourcing}</td>
                    <td data-label="Reseller / Dropshipper">{row.reseller}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row">Explore Track</th>
                  <td data-label="Affiliate Program" className="aff-col-highlight">
                    <button type="button" className="matrix-inline-btn" onClick={handleApplyClick}>
                      Apply as an Affiliate
                    </button>
                  </td>
                  <td data-label="B2B Sourcing">
                    <a
                      href="/sourcing-partners"
                      className="matrix-inline-link"
                      onClick={(e) => handleSpaLink(e, 'sourcing-partners')}
                    >
                      View B2B Sourcing Details <ArrowRight size={13} aria-hidden="true" />
                    </a>
                  </td>
                  <td data-label="Reseller / Dropshipper">
                    <a
                      href="/resell-sarees-online"
                      className="matrix-inline-link"
                      onClick={(e) => handleSpaLink(e, 'resell-sarees-online')}
                    >
                      View Reselling &amp; Dropshipping Details <ArrowRight size={13} aria-hidden="true" />
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 7. Partner Enablement & Marketing Toolkit */}
      <section className="affiliate-toolkit-section">
        <div className="affiliate-section-inner">
          <div className="affiliate-section-header">
            <h2>B2B Affiliate Marketing Toolkit &amp; Sales Resources</h2>
            <p>
              Access authentic Banarasi saree and suit catalogues, product information, and Varanasi weaving guides to promote wholesale collections and connect with wholesalers, retailers, boutique owners, and international export buyers.
            </p>
          </div>

          <div className="affiliate-toolkit-grid">
            <article className="toolkit-card">
              <div className="toolkit-card-head">
                <Link2 size={20} aria-hidden="true" />
                <h3>Shareable Varanasi Catalog Links</h3>
              </div>
              <p>
                Append your <code>?ref=CODE</code> parameter to high-converting category and inquiry pages directly from your Affiliate Dashboard:
              </p>
              <ul className="toolkit-links-list">
                <li>
                  <a href="/sarees" onClick={(e) => handleSpaLink(e, 'sarees')}>
                    Wholesale Banarasi Sarees (/sarees)
                  </a>
                </li>
                <li>
                  <a href="/suits" onClick={(e) => handleSpaLink(e, 'suits')}>
                    Unstitched Banarasi Suits (/suits)
                  </a>
                </li>
                <li>
                  <a href="/under-999" onClick={(e) => handleSpaLink(e, 'under-999')}>
                    Under-₹999 Wholesale Catalog (/under-999)
                  </a>
                </li>
                <li>
                  <a href="/white-label" onClick={(e) => handleSpaLink(e, 'white-label')}>
                    White-Label Brand Program (/white-label)
                  </a>
                </li>
                <li>
                  <a href="/bulk-inquiry" onClick={(e) => handleSpaLink(e, 'bulk-inquiry')}>
                    Bulk &amp; Export Inquiry Desk (/bulk-inquiry)
                  </a>
                </li>
              </ul>
            </article>

            <article className="toolkit-card">
              <div className="toolkit-card-head">
                <FileText size={20} aria-hidden="true" />
                <h3>Fabric &amp; Weave Buyer Guides</h3>
              </div>
              <p>
                Educate retail store owners and international buyers on loom authenticity, silk grades, and custom weaving specifications before they place bulk orders:
              </p>
              <ul className="toolkit-links-list">
                <li>
                  <a href="/handloom-vs-powerloom-guide" onClick={(e) => handleSpaLink(e, 'handloom-vs-powerloom-guide')}>
                    Handloom vs Semi-Handloom vs Powerloom Guide
                  </a>
                </li>
                <li>
                  <a href="/custom-weaving" onClick={(e) => handleSpaLink(e, 'custom-weaving')}>
                    Custom Woven Sarees &amp; Bespoke Loom POs
                  </a>
                </li>
                <li>
                  <a href="/shipping-delivery" onClick={(e) => handleSpaLink(e, 'shipping-delivery')}>
                    India &amp; Worldwide Export Shipping Timelines
                  </a>
                </li>
                <li>
                  <a href="/returns-cancellation" onClick={(e) => handleSpaLink(e, 'returns-cancellation')}>
                    B2B Returns, Inspection &amp; Defect Policy
                  </a>
                </li>
              </ul>
            </article>

            <article className="toolkit-card toolkit-card-accent">
              <div className="toolkit-card-head">
                <WhatsappIcon size={20} />
                <h3>Direct WhatsApp Affiliate Desk</h3>
              </div>
              <p>
                Introducing a high-value wholesale showroom, white-label brand, or international export buyer (₹3,00,000+ PO)? Warm-introduce them directly to our Varanasi Affiliate Desk with your Affiliate Code for assisted closing and attribution.
              </p>
              <a
                href={partnerDeskWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="toolkit-wa-btn"
              >
                <WhatsappIcon size={16} />
                <span>Message Weave 365 Affiliate Desk</span>
                <ArrowRight size={14} aria-hidden="true" />
              </a>
            </article>
          </div>
        </div>
      </section>

      {/* 8. Commission Eligibility & Payment Terms */}
      <section className="affiliate-terms-section">
        <div className="affiliate-section-inner">
          <div className="affiliate-terms-layout">
            <div className="affiliate-terms-intro">
              <h2>Commission Eligibility &amp; Payment Terms</h2>
              <p>
                Transparent B2B accounting built around wholesale margins, verified buyer settlements, and statutory Indian &amp; export payout compliance.
              </p>

              <div className="affiliate-payout-callout">
                <div className="callout-header">
                  <AlertTriangle size={20} className="callout-icon" aria-hidden="true" />
                  <h4>7-Day Post-Delivery Inspection Window</h4>
                </div>
                <p>
                  Because B2B and wholesale bundles ship on tight Varanasi manufacturing margins, Pending commissions transition to Approved only after full buyer payment verification, delivery completion, and expiry of the 7-day post-delivery inspection and defect-claim window (aligned with our{' '}
                  <a href="/returns-cancellation" onClick={(e) => handleSpaLink(e, 'returns-cancellation')}>
                    Returns &amp; Cancellation Policy
                  </a>
                  ).
                </p>
              </div>
            </div>

            <div className="affiliate-terms-cards">
              <article className="term-card">
                <div className="term-card-head">
                  <Coins size={18} aria-hidden="true" />
                  <h3>Commissionable Order Value</h3>
                </div>
                <p>
                  Calculated strictly on the <strong>net product value after discounts and coupons</strong>, excluding GST, shipping freight, transit insurance, and international customs duties.
                </p>
              </article>

              <article className="term-card">
                <div className="term-card-head">
                  <Link2 size={18} aria-hidden="true" />
                  <h3>30-Day Attribution &amp; Approval</h3>
                </div>
                <p>
                  30-day last-click tracking window via <code>?ref=CODE</code> plus automatic Partner Code tagging on WhatsApp bulk inquiries. Applications are reviewed in <strong>24–48 business hours</strong>; custom referral links are generated upon approval.
                </p>
              </article>

              <article className="term-card">
                <div className="term-card-head">
                  <Landmark size={18} aria-hidden="true" />
                  <h3>Monthly Settlement &amp; Payout Rails</h3>
                </div>
                <p>
                  Approved balances settle via <strong>manual monthly payout between the 1st and 7th</strong> of the following month once the <strong>₹2,000 minimum payout threshold</strong> is reached (smaller balances roll over). Supported rails: <strong>UPI, NEFT, IMPS, RTGS</strong> (India) and <strong>SWIFT / Wise</strong> (international export affiliates).
                </p>
              </article>

              <article className="term-card">
                <div className="term-card-head">
                  <ShieldCheck size={18} aria-hidden="true" />
                  <h3>KYC, Tax &amp; Exclusions</h3>
                </div>
                <p>
                  PAN and bank/UPI verification are required before payout release, with applicable <strong>TDS (Section 194H)</strong> and GST compliance. <strong>Self-referrals, cancelled orders, and verified defective returns are excluded</strong> from commission eligibility.
                </p>
              </article>
            </div>
          </div>
        </div>
      </section>

      {/* 9. Expanded B2B FAQ Accordion (8 Questions) */}
      <section className="affiliate-faq-section" aria-labelledby="affiliate-faq-heading">
        <div className="affiliate-section-header">
          <h2 id="affiliate-faq-heading">Frequently Asked Questions</h2>
          <p>Answers on B2B commission tiers, 30-day tracking, 7-day inspection clearance, and monthly payouts</p>
        </div>

        <div className="affiliate-faq-list">
          {AFFILIATE_FAQS.map((faq, index) => {
            const isOpen = openFaq === index;
            const triggerId = `affiliate-faq-trigger-${index}`;
            const panelId = `affiliate-faq-panel-${index}`;
            return (
              <div
                className={`affiliate-faq-item ${isOpen ? 'active' : ''}`}
                key={faq.q}
              >
                <h3 className="affiliate-faq-heading">
                  <button
                    type="button"
                    id={triggerId}
                    className="affiliate-faq-trigger"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleFaq(index)}
                  >
                    <span>{faq.q}</span>
                    <ChevronDown className="affiliate-faq-icon" size={18} aria-hidden="true" />
                  </button>
                </h3>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={triggerId}
                  className="affiliate-faq-content"
                  hidden={!isOpen}
                >
                  <div className="affiliate-faq-answer">
                    <p>{faq.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 10. Bottom Dual CTA */}
      <section className="affiliate-bottom-cta">
        <div className="affiliate-section-inner">
          <div className="bottom-cta-card">
            <div className="bottom-cta-copy">
              <span className="bottom-cta-kicker">Start Referring Varanasi Handlooms</span>
              <h2>Ready to Affiliate with Weave 365?</h2>
              <p>
                Apply in under two minutes with ₹0 joining fee, unlock your tracked B2B links after 24–48h verification, or coordinate large wholesale and export introductions directly with our Varanasi Affiliate Desk.
              </p>
            </div>
            <div className="bottom-cta-actions">
              <button
                type="button"
                className="affiliate-btn-primary"
                onClick={handleApplyClick}
              >
                <span>Apply as an Affiliate</span>
                <ArrowRight size={15} className="affiliate-btn-arrow" aria-hidden="true" />
              </button>
              <a
                href={partnerDeskWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="affiliate-btn-secondary"
              >
                <WhatsappIcon size={16} />
                <span>Message Weave 365 Affiliate Desk</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Mobile Sticky Bottom CTA Bar */}
      <div className="affiliate-mobile-sticky-bar" role="region" aria-label="Affiliate partner application">
        <div className="mobile-sticky-summary">
          <strong>2%–10% B2B Tiers</strong>
          <span>30-day tracking · ₹0 fee</span>
        </div>
        <button
          type="button"
          className="affiliate-btn-primary mobile-sticky-btn"
          onClick={handleApplyClick}
        >
          <span>Apply as an Affiliate</span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
