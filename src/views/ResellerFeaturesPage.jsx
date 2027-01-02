/**
 * @file ResellerFeaturesPage.jsx
 * @description Premium Saree & Suit Reseller Features Landing Page.
 * Showcases all reseller features (WhatsApp sharing, catalog download, custom pricing,
 * white-label websites, customer inquiry dashboard) with interactive tool demos,
 * persona mappings, comparison tables, earnings estimates, and strategic internal links.
 * 
 * @module views/ResellerFeaturesPage
 */

import { useState } from 'react';
import { 
  ArrowRight, 
  Share2, 
  Download, 
  Sliders, 
  Globe, 
  Code2,
  LayoutDashboard, 
  Users, 
  TrendingUp, 
  Percent, 
  Truck, 
  ShieldCheck, 
  HelpCircle, 
  ChevronDown, 
  Layers, 
  FileText,
  HeartHandshake
} from '../components/icons.jsx';
import { FreeVsPaidComparison } from '../components/FreeVsPaidComparison.jsx';
import '../styles/resellerFeatures.css';

export function ResellerFeaturesPage({ user, navigate, openAuth }) {
  const [openFaq, setOpenFaq] = useState(null);

  const toggleFaq = (index) => {
    setOpenFaq(openFaq === index ? null : index);
  };

  const handleStartSharing = () => {
    if (user) {
      navigate('catalogue');
    } else if (navigate) {
      navigate('signup', null, null, { type: 'reseller' });
    } else if (openAuth) {
      openAuth();
    }
  };

  const faqs = [
    {
      q: "Is registration free?",
      a: "Yes. Registration is free for the standard reseller and dropshipping programme. There is no registration fee, setup fee or monthly subscription fee."
    },
    {
      q: "Do I need to maintain stock or buy inventory upfront?",
      a: "No. You do not need to maintain inventory for eligible dropshipping products. You first receive the order from your customer and then place the corresponding order with Weave 365."
    },
    {
      q: "Can I place a single-piece order?",
      a: "Yes. Eligible reseller and dropshipping orders can be placed for a single piece. Regular wholesale and bulk orders may have separate minimum order quantities or commercial terms."
    },
    {
      q: "Do I pay Weave 365 before dispatch?",
      a: "Yes. The applicable Weave 365 payment must be received before the reseller or dropshipping order is processed and dispatched, unless different payment terms have been approved in writing."
    },
    {
      q: "How do I make a profit?",
      a: "You purchase the product from Weave 365 at the applicable reseller price and decide your own customer selling price, subject to applicable law and any specific commercial arrangement. Your gross margin is the difference between the price charged to your customer and the amount payable to Weave 365, before your other business costs. Weave 365 does not guarantee any particular sales, income or profit."
    },
    {
      q: "Can I sell products under my own brand?",
      a: "Yes. Eligible products can be sold under your own brand name through the white-label reseller programme. Weave 365 may provide approved white-label catalogues, product images and product information for this purpose. Your use of Weave 365 products under your own brand does not transfer ownership of Weave 365's intellectual property to you."
    },
    {
      q: "Can products be shipped without Weave 365 branding?",
      a: "Yes, for eligible white-label dropshipping orders. The external customer-facing shipment may be arranged without Weave 365 branding and may be processed under the reseller's brand, subject to the applicable fulfilment arrangement. White-label fulfilment is available only where the product and shipping arrangement support it."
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
      q: "Is COD available?",
      a: "Yes — Partial COD is available on selected products for India (INR) orders. Orders above ₹300 and under ₹1,000 require a ₹300 online advance, and orders of ₹1,000 or more require a ₹500 online advance (via PhonePe or Cashfree), with the remaining balance payable on delivery. Orders of ₹300 or below, international orders, carts containing any non-COD product, and bulk/custom/private-label orders require full online payment unless approved otherwise."
    },
    {
      q: "What happens if my customer cancels an order?",
      a: "You may request cancellation before Weave 365 has processed or dispatched the order, subject to the applicable order status. Once the order has entered processing, packing or dispatch, cancellation may no longer be possible. The applicable cancellation and refund rules are set out in the Returns, Cancellation & Refunds Policy."
    },
    {
      q: "What is the return policy for reseller orders?",
      a: "For reseller and dropshipping orders, returns are generally not accepted for change of mind, customer preference, slow-moving stock or normal product variations. A return or other remedy may be considered where the customer receives an incorrect product or where there is a verified qualifying product defect, subject to the applicable claim process."
    },
    {
      q: "When is an exchange allowed?",
      a: "An exchange or replacement may be considered for an incorrect product supplied by Weave 365 or a verified qualifying product defect. Normal product characteristics, change of mind and customer preference do not normally qualify for exchange on reseller orders."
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
      q: "Can I use Weave 365 product images and catalogues?",
      a: "Yes, where the materials are provided or authorised for reseller use. You may use approved product images, descriptions and catalogues to market eligible Weave 365 products. You must not use the materials for unrelated products, misleading claims or unauthorised purposes."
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

  return (
    <div className="reseller-features-container">
      {/* 1. Centered Editorial Hero */}
      <section className="rf-hero">
        <div className="rf-hero-masthead">
          <h1 className="rf-hero-title">
            The Modern Toolkit to
            <span className="rf-title-accent">Resell Banarasi Sarees Online.</span>
          </h1>
          <p className="rf-hero-desc">
            Source authentic Varanasi weaves at direct artisan wholesale rates. Share unbranded HD catalogs, set your own profit margins, and ship blindly to your clients.
          </p>
          <div className="rf-buttons-row">
            <button
              type="button"
              className="rf-btn-primary"
              onClick={handleStartSharing}
            >
              <span>Start Reseller</span>
            </button>
            <button
              type="button"
              className="rf-btn-secondary"
              onClick={() => navigate('catalogue')}
            >
              Explore Stock
            </button>
          </div>
          <div className="rf-assurance-note">
            <span>Single-Piece Orders</span>
            <span aria-hidden="true">·</span>
            <span>Zero Inventory</span>
            <span aria-hidden="true">·</span>
            <span>Free India Delivery</span>
          </div>
        </div>

        <div className="rf-photo-frame">
          <img
            src="https://assets.weave365.com/assets/banner/resell-sarees-online/resell-banarasi-hero.avif"
            alt="Boutique reseller photographing folded royal blue and silver zari Banarasi silk sarees in a bright studio for catalog sharing"
            className="rf-hero-photo"
            loading="eager"
          />
        </div>

        {/* Distilled 3-Pillar Reseller Strip */}
        <div className="rf-distilled-strip">
          <div className="rf-distilled-col">
            <span className="rf-distilled-num">01</span>
            <h3 className="rf-distilled-title">Share Catalogs</h3>
            <p className="rf-distilled-text">Watermark-free HD media for social&nbsp;channels.</p>
          </div>

          <div className="rf-distilled-col">
            <span className="rf-distilled-num">02</span>
            <h3 className="rf-distilled-title">Add Your Margin</h3>
            <p className="rf-distilled-text">Set your own retail price &amp; keep 100% of&nbsp;profit.</p>
          </div>

          <div className="rf-distilled-col">
            <span className="rf-distilled-num">03</span>
            <h3 className="rf-distilled-title">Blind Dispatch</h3>
            <p className="rf-distilled-text">Packed &amp; shipped under your boutique&nbsp;name.</p>
          </div>
        </div>
      </section>

      {/* 2. Unified Brand Reselling Intro & SEO Pillar */}
      <section className="rf-intro">
        <div className="rf-section-intro-inner">
          <div className="rf-intro-heading">
            <h2>The Loom-to-Social Bridge</h2>
          </div>
          <div className="rf-intro-content">
            <p>
              Reselling sarees online is one of India's fastest-growing digital boutique models. However, standard reselling apps offer cheap mass-manufactured fabrics and generic catalogs, forcing you to compete purely on price.
            </p>
            <p>
              Weave 365 changes the equation by giving you direct factory access to authentic handwoven Banarasi sarees, premium suits, and fabrics directly from Varanasi. We combine this heritage artisan network with modern software tools that let you customize, download, control margins, and automate order management under your own brand identity.
            </p>
            <div className="rf-intro-links">
              <a href="/dropshipping" className="rf-inline-link" onClick={(e) => { e.preventDefault(); navigate('dropshipping'); }}>
                Dropshipping Program Details <ArrowRight size={12} />
              </a>
              <a href="/developer-api" className="rf-inline-link" onClick={(e) => { e.preventDefault(); navigate('developer-api'); }}>
                Developer API Integration <ArrowRight size={12} />
              </a>
              <a href="/sourcing-partners" className="rf-inline-link" onClick={(e) => { e.preventDefault(); navigate('sourcing-partners'); }}>
                Sourcing Partnerships <ArrowRight size={12} />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Non-Identical Personas Section */}
      <section className="rf-personas">
        <div className="rf-section-header">
          <h2>Tailored for Every Selling Style</h2>
          <p>Whether you share catalogs on WhatsApp groups or run a multi-national boutique, our tools adapt to your business format.</p>
        </div>

        <div className="rf-personas-layout">
          <div className="rf-persona-quad rf-persona-steps">
            <div className="rf-wf-step">
              <span className="rf-wf-num">1</span>
              <div className="rf-wf-text">
                <strong>Choose Designs</strong>
                <p>Select Banarasi sarees from Weave 365</p>
              </div>
            </div>
            <div className="rf-wf-step">
              <span className="rf-wf-num">2</span>
              <div className="rf-wf-text">
                <strong>Set Selling Price</strong>
                <p>Markup gets embedded in your share links</p>
              </div>
            </div>
            <div className="rf-wf-step">
              <span className="rf-wf-num">3</span>
              <div className="rf-wf-text">
                <strong>WhatsApp Broadcast</strong>
                <p>Forward beautiful product cards to buyers</p>
              </div>
            </div>
          </div>

          <div className="rf-persona-quad rf-persona-card-content">
            <h3 className="rf-persona-title">Home-Based Social Sellers</h3>
            <p className="rf-persona-text">
              Perfect for entrepreneurs running WhatsApp broadcast lists, Facebook groups, or local network circles. Instantly share live, updated collections without downloading huge photo files or manually copy-pasting descriptions. Your customers check out or inquire, and the leads land directly in your reseller center.
            </p>
            <button type="button" className="rf-btn-secondary" onClick={handleStartSharing}>
              Get Free Share Links
            </button>
          </div>

          <div className="rf-persona-quad rf-persona-card-content">
            <h3 className="rf-persona-title">Instagram Handloom Creators</h3>
            <p className="rf-persona-text">
              For fashion creators and online curators who market through Instagram Reels, styling videos, and Pinterest boards. Use our Catalog Download feature to get professional studio-grade imagery and weave specifications. Post custom styling advice, collect premium orders, and let our Varanasi hub manage delivery.
            </p>
            <button type="button" className="rf-btn-secondary" onClick={() => navigate('catalogue')}>
              Explore Catalogue Slabs
            </button>
          </div>

          <div className="rf-persona-quad rf-persona-steps">
            <div className="rf-wf-step">
              <span className="rf-wf-num">1</span>
              <div className="rf-wf-text">
                <strong>Bulk Media Export</strong>
                <p>Download original studio photos &amp; styling clips</p>
              </div>
            </div>
            <div className="rf-wf-step">
              <span className="rf-wf-num">2</span>
              <div className="rf-wf-text">
                <strong>Post &amp; Style</strong>
                <p>Publish reel and direct buyers to your store or share links</p>
              </div>
            </div>
            <div className="rf-wf-step">
              <span className="rf-wf-num">3</span>
              <div className="rf-wf-text">
                <strong>Direct Checkout</strong>
                <p>Order processed under your name, shipped globally</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Architectural Multi-Column Features Grid */}
      <section className="rf-features-demo-section">
        <div className="rf-features-demo-inner">
          <div className="rf-features-arch">
            <div className="rf-features-arch-head">
              <div className="rf-arch-title-cell">
                <h2 className="rf-arch-title">
                  Explore
                  <span className="rf-arch-title-line">
                    <span>Reselling Features</span>
                  </span>
                </h2>
              </div>
              <div className="rf-arch-lead-cell">
                <p className="rf-arch-lead">
                  We don&apos;t clutter your workflow — pick any tool below to share unbranded catalogs, set margins, export media, or automate orders:
                </p>
              </div>
            </div>

            <div className="rf-features-arch-grid">
              {[
                {
                  id: 'whatsapp',
                  icon: Share2,
                  title: 'WhatsApp Catalog Share',
                  desc: 'Send clean, unbranded product cards with your custom retail markup directly to buyers on WhatsApp.',
                  onClick: handleStartSharing,
                },
                {
                  id: 'api',
                  icon: Code2,
                  title: 'REST API & Live Lead CRM',
                  desc: 'Sync live inventory via REST endpoints and track every customer inquiry from your reseller dashboard.',
                  featured: true,
                  onClick: () => navigate('developer-api'),
                },
                {
                  id: 'pricing',
                  icon: Sliders,
                  title: 'Custom Pricing Markups',
                  desc: 'Set global or per-product margin percentages while hiding factory trade rates from end customers.',
                  onClick: handleStartSharing,
                },
                {
                  id: 'download',
                  icon: Download,
                  title: 'Bulk Catalog Media Export',
                  desc: 'Download studio-grade saree photos and weave specs in bulk for Instagram, Pinterest, and storefronts.',
                  onClick: () => navigate('catalogue'),
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <article
                    key={feat.id}
                    className={`rf-arch-col ${feat.featured ? 'is-active' : ''}`}
                    onClick={feat.onClick}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        feat.onClick();
                      }
                    }}
                    role="link"
                    tabIndex={0}
                    style={{ cursor: 'pointer' }}
                  >
                    <div className="rf-arch-block">
                      <Icon className="rf-arch-icon" size={40} strokeWidth={1.5} aria-hidden="true" />
                      <h3 className="rf-arch-col-title">{feat.title}</h3>
                      <p className="rf-arch-col-desc">{feat.desc}</p>
                    </div>
                    <span className="rf-arch-foot" aria-hidden="true">
                      <ArrowRight size={22} strokeWidth={2} />
                    </span>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Free vs Paid Transparency Comparison */}
      <FreeVsPaidComparison id="resell-free-vs-paid" />

      {/* 5. Competitor Comparison Table */}
      <section className="rf-comparison">
        <div className="rf-comparison-inner">
          <div className="rf-section-header">
            <h2>Why Choose Weave 365?</h2>
            <p>See how our premium reselling platform compares to generic mass-market social commerce apps.</p>
          </div>

          <div
            className="rf-table-wrapper"
            tabIndex={0}
            role="region"
            aria-label="Weave 365 Platform vs Generic Reseller Apps comparison"
          >
            <table className="rf-table">
              <thead>
                <tr>
                  <th scope="col">Feature</th>
                  <th scope="col" className="highlight-th">Weave 365 Platform</th>
                  <th scope="col">Generic Reseller Apps</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row" className="row-feature">Catalog Authenticity</th>
                  <td className="highlight-td" data-label="Weave 365 Platform">
                    100% Varanasi direct, verified sarees &amp; premium suits
                  </td>
                  <td className="rf-cell-muted" data-label="Generic Reseller Apps">
                    Mass-manufactured synthetic fabrics with no origin checks
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="row-feature">Branding &amp; Integration</th>
                  <td className="highlight-td" data-label="Weave 365 Platform">
                    Blind dispatch under your boutique name, plus REST API sync
                  </td>
                  <td className="rf-cell-muted" data-label="Generic Reseller Apps">
                    Generic platform branding; no API feeds or automated sync
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="row-feature">Pricing Autonomy</th>
                  <td className="highlight-td" data-label="Weave 365 Platform">
                    Set your own markup percentage. You collect payments directly
                  </td>
                  <td className="rf-cell-muted" data-label="Generic Reseller Apps">
                    Fixed sales commissions set by the platform
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="row-feature">Media Quality</th>
                  <td className="highlight-td" data-label="Weave 365 Platform">
                    High-res studio photography + detailed weave specifications
                  </td>
                  <td className="rf-cell-muted" data-label="Generic Reseller Apps">
                    Low-quality user-uploaded images, inaccurate details
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="row-feature">Delivery Method</th>
                  <td className="highlight-td" data-label="Weave 365 Platform">
                    Blind fulfillment under your business name globally
                  </td>
                  <td className="rf-cell-muted" data-label="Generic Reseller Apps">
                    Basic domestic shipping with generic provider tags
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 6. Realistic Earnings Framework */}
      <section className="rf-earnings">
        <div className="rf-earnings-inner">
          <div className="rf-earnings-grid">
            <div className="rf-earnings-desc">
              <h2>Earnings Potential Framework</h2>
              <p>
                We believe in transparent, realistic projections instead of overnight get-rich-quick claims. Because you set your own markup prices, your monthly earnings depend entirely on the customer base you build and the designs you curate.
              </p>
              <p>
                Below is a structured calculation based on average order sizes and a standard ₹600 profit markup per premium handloom saree or designer suit.
              </p>
              <a href="/affiliate-program" className="rf-inline-link" onClick={(e) => { e.preventDefault(); navigate('affiliate-program'); }}>
                Prefer a simple commission model? See Affiliate Program <ArrowRight size={16} />
              </a>
            </div>
            <div className="rf-earnings-table-box">
              <div className="rf-earning-row header">
                <span>Reseller Tier / Activity</span>
                <span>Est. Profit / Month</span>
              </div>
              <div className="rf-earning-row">
                <span>Part-Time (10 sales/month × ₹600 markup)</span>
                <span>₹6,000 / mo</span>
              </div>
              <div className="rf-earning-row highlighted">
                <span>Active Curator (50 sales/month × ₹600 markup)</span>
                <span>₹30,000 / mo</span>
              </div>
              <div className="rf-earning-row">
                <span>Full-Scale Boutique (200 sales/month × ₹650 markup)</span>
                <span>₹1,30,000 / mo</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Getting Started Pathway (Distilled Architecture) */}
      <section className="rf-pathway">
        <div className="rf-pathway-inner">
          <div className="rf-section-header">
            <h2>Select Your Starting Path</h2>
            <p>Ready to build your ethnic wear business? Choose the path that matches your current sales format.</p>
          </div>

          <div className="rf-distilled-pathway">
            <div className="rf-path-option">
              <div className="rf-path-meta">
                <span className="rf-path-index">01</span>
              </div>
              <h3 className="rf-path-title">WhatsApp &amp; Social&nbsp;Sharing</h3>
              <p className="rf-path-desc">
                Start immediately without a website. Browse our Varanasi direct catalog, configure your profit markup, and generate sharing cards to send to WhatsApp, Facebook, or&nbsp;Instagram.
              </p>
              <button type="button" className="rf-btn-primary" onClick={handleStartSharing}>
                <span>Start Sharing Catalogs</span>
              </button>
            </div>

            <div className="rf-path-divider" />

            <div className="rf-path-option">
              <div className="rf-path-meta">
                <span className="rf-path-index">02</span>
              </div>
              <h3 className="rf-path-title">Developer &amp; REST&nbsp;API</h3>
              <p className="rf-path-desc">
                Connect your custom website, mobile app, or e-commerce store directly to Weave 365. Automate live catalog sync, real-time inventory checks, and single-piece blind dropship order dispatch via our production REST APIs.
              </p>
              <button type="button" className="rf-btn-secondary" onClick={() => navigate('developer-api')}>
                <span>Explore Developer API</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Trust Signals Strip */}
      <section className="rf-trust-strip">
        <div className="rf-trust-strip-inner">
          <div className="rf-strip-item">
            <HeartHandshake className="rf-strip-icon" size={24} />
            <div className="rf-strip-meta">
              <h4>Direct Varanasi Looms</h4>
              <p>Supporting certified weavers and heritage handloom artisans.</p>
            </div>
          </div>
          <div className="rf-strip-item">
            <ShieldCheck className="rf-strip-icon" size={24} />
            <div className="rf-strip-meta">
              <h4>Strict Pre-Dispatch QC</h4>
              <p>Every saree physically checked before it leaves Varanasi hub.</p>
            </div>
          </div>
          <div className="rf-strip-item">
            <Truck className="rf-strip-icon" size={24} />
            <div className="rf-strip-meta">
              <h4>Worldwide Shipping</h4>
              <p>Express courier logistics spanning India, US, UK, UAE, and Canada.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 9. FAQs Section */}
      <section className="w365-faq">
        <div className="w365-faq-inner">
          <div className="w365-faq-header">
            <h2 className="w365-faq-title">Frequently Asked Questions</h2>
            <p className="w365-faq-subtitle">Clear, direct answers about catalog distribution, customer ownership, and order logistics.</p>
          </div>

          <div className="w365-faq-list">
            {faqs.map((faq, index) => {
              const isOpen = openFaq === index;
              return (
                <div key={index} className={`w365-faq-item ${isOpen ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className="w365-faq-trigger"
                    onClick={() => toggleFaq(index)}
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
