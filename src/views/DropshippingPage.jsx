/**
 * @file DropshippingPage.jsx
 * @description Saree & Suit Dropshipping Partner Page.
 * Outlines the free dropshipping program, profit margin mechanics,
 * WhatsApp/catalog/white-label/API tools, fulfillment SLA, reseller economics,
 * verified partner feedback, and FAQs with calm editorial styling.
 *
 * @module views/DropshippingPage
 */

import { useState, useRef, useEffect } from 'react';
import {
  SiShopify,
  SiWhatsapp,
  SiWoo,
} from '@icons-pack/react-simple-icons';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Globe,
  Plus,
  Search,
  ShieldCheck,
  Truck,
} from '../components/icons.jsx';
import Breadcrumb from '../components/Breadcrumb.jsx';
import { FreeVsPaidComparison } from '../components/FreeVsPaidComparison.jsx';
import { BUSINESS_FACTS } from '../data/businessFacts.js';
import { isSupabaseConfigured, supabase } from '../supabaseClient.js';
import { getOptimizedImageUrl } from '../utils/imageOptimizer.js';
import '../styles/dropshipping.css';

const STEP_IMAGES = {
  organza: 'https://assets.weave365.com/saree/102032/mauve-kora-organza-embroidery-banarasi-saree-102032-0.jpg',
  softSilk: 'https://assets.weave365.com/Saree/102019/black-soft-silk-zari-designer-saree-102019-0.jpg',
  suit: 'https://assets.weave365.com/04/204026/204026-0.jpg',
};

const handleStepImageFallback = (fallbackUrl) => (e) => {
  e.currentTarget.onerror = null;
  if (e.currentTarget.src !== fallbackUrl) {
    e.currentTarget.src = fallbackUrl;
  }
};

export function DropshippingPage({ navigate, openAuth }) {
  const [openFaq, setOpenFaq] = useState(null);
  const [activeStep, setActiveStep] = useState(0);
  const [stepDir, setStepDir] = useState('fwd');
  const [tabIndicator, setTabIndicator] = useState({ left: 0, width: 0, ready: false });
  const [verifiedReviews, setVerifiedReviews] = useState([]);
  const tabsRef = useRef(null);
  const prevActiveStepRef = useRef(undefined);

  const goToStep = (nextIdx) => {
    const clamped = Math.max(0, Math.min(4, nextIdx));
    if (clamped === activeStep) return;
    setStepDir(clamped > activeStep ? 'fwd' : 'back');
    setActiveStep(clamped);
  };

  useEffect(() => {
    let active = true;
    async function loadApprovedReviews() {
      if (!isSupabaseConfigured || !supabase) return;
      try {
        const { data, error } = await supabase
          .from('service_reviews')
          .select('id, reviewer_name, business_name, rating, title, comment, created_at')
          .eq('status', 'approved')
          .order('created_at', { ascending: false })
          .limit(4);
        if (!error && active && Array.isArray(data) && data.length > 0) {
          const normalized = data
            .filter((r) => r && String(r.comment || '').trim())
            .map((r) => {
              const rawBusiness = String(r.business_name || '').trim();
              const parts = rawBusiness.split(',').map((p) => p.trim()).filter(Boolean);
              const city = parts.length > 1 ? parts[parts.length - 1] : '';
              const businessName = parts.join(', ');
              const numericRating = Number(r.rating);
              const rating = Number.isFinite(numericRating) && numericRating >= 1 && numericRating <= 5
                ? numericRating
                : null;
              return {
                id: r.id,
                reviewer_name: String(r.reviewer_name || '').trim(),
                business_name: businessName,
                city,
                state: '',
                rating,
                title: String(r.title || '').trim(),
                comment: String(r.comment || '').trim(),
                created_at: r.created_at,
              };
            });
          if (normalized.length > 0) {
            setVerifiedReviews(normalized);
          }
        }
      } catch {
        // Gracefully hide reviews section if unavailable
      }
    }
    loadApprovedReviews();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const updateIndicator = () => {
      if (!tabsRef.current) return;
      const activeTab = tabsRef.current.querySelector('.ds-tab-btn.active');
      if (!activeTab) return;
      setTabIndicator({
        left: activeTab.offsetLeft,
        width: activeTab.offsetWidth,
        ready: true,
      });
    };
    updateIndicator();
    window.addEventListener('resize', updateIndicator);
    if (prevActiveStepRef.current !== undefined && prevActiveStepRef.current !== activeStep) {
      if (tabsRef.current) {
        const activeTab = tabsRef.current.querySelector('.ds-tab-btn.active');
        if (activeTab) {
          activeTab.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
            inline: 'center',
          });
        }
      }
    }
    prevActiveStepRef.current = activeStep;
    return () => window.removeEventListener('resize', updateIndicator);
  }, [activeStep]);

  const toggleFaq = (index) => {
    setOpenFaq(openFaq === index ? null : index);
  };

  const steps = [
    {
      num: '1',
      title: 'Select Saree & Suit Designs',
      desc: 'Browse our extensive catalog of authentic handwoven Banarasi sarees, premium suits, and fabrics directly from Varanasi. Pick the designs you wish to sell.',
    },
    {
      num: '2',
      title: 'Add Your Profit Margin',
      desc: 'Important: Weave 365 takes the price listed on our website in full. Before sharing, add your desired profit markup. The markup you add is entirely your profit.',
    },
    {
      num: '3',
      title: 'Share via WhatsApp & Download Media',
      desc: 'Use our native WhatsApp Catalogue Sharing feature to instantly send products to customers. Or use the Catalogue Download feature to download high-resolution photos and descriptions in bulk for your social media channels.',
    },
    {
      num: '4',
      title: 'Connect Catalogue & Order API',
      desc: 'Sync live Banarasi saree and suit inventory, prices, and stock status straight into your Shopify, WooCommerce, or custom store via our Catalogue API. When a buyer checks out, forward the order automatically through our Order API for blind dispatch.',
    },
    {
      num: '5',
      title: 'Collect Orders & We Dropship',
      desc: 'Collect retail payment from your buyer, place the order on Weave 365 using your customer’s delivery address. We charge you only the price listed on our website and ship the product directly to your customer.',
    },
  ];

  const faqs = [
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

  const handleStartCatalog = () => {
    navigate('catalogue');
  };

  return (
    <div className="ds-page">
      {/* 1. Hero Section — Editorial split with layered fulfillment collage */}
      <section className="ds-section ds-section--white ds-hero">
        <div className="ds-container">
          <Breadcrumb
            items={[
              { name: 'Home', url: '/', route: 'home' },
              { name: 'Dropshipping Program', url: '/dropshipping' },
            ]}
            navigate={navigate}
          />
          <div className="ds-hero-grid">
            <div className="ds-hero-content">
              <h1 className="ds-hero-title">
                Direct Loom Sourcing &amp;
                <span className="ds-hero-title-break">Blind Dropshipping Engine.</span>
              </h1>
              <p className="ds-hero-desc">
                Launch an ethnic fashion storefront with zero inventory risk. We handle master artisan sourcing, rigorous fabric inspection, and 100% blind doorstep delivery directly to your clients.
              </p>

              <div className="ds-hero-actions">
                <button
                  type="button"
                  className="ds-btn-primary"
                  onClick={handleStartCatalog}
                >
                  Browse Catalog
                </button>
                <button
                  type="button"
                  className="ds-btn-secondary ds-btn-outline-accent"
                  onClick={openAuth}
                >
                  Start Dropshipping
                </button>
              </div>
            </div>

            <div
              className="ds-collage"
              role="img"
              aria-label="Illustration of a Weave 365 blind dropshipping order workflow across Shopify, WooCommerce, WhatsApp, and custom APIs"
            >
              <div className="ds-collage-backdrop" aria-hidden="true" />
              <div className="ds-collage-corner" aria-hidden="true" />

              <div className="ds-collage-prompt" aria-hidden="true">
                <p>1 Katan Silk saree ordered. Ship blind under my boutique label.</p>
                <p>Include no Weave 365 invoice.</p>
              </div>

              <div className="ds-collage-card" aria-hidden="true">
                <div className="ds-collage-card-eyebrow">
                  <span>Weave 365 Blind Dispatch, order ready</span>
                  <ChevronRight size={13} />
                </div>

                <div className="ds-collage-status">
                  <span className="ds-collage-status-left">
                    <Clock size={13} />
                    <span>Blind packing queued</span>
                  </span>
                  <span className="ds-collage-status-right">
                    <span>~3 business days</span>
                    <ChevronRight size={12} />
                  </span>
                </div>

                <p className="ds-collage-intro">
                  You&apos;re all set! From our Varanasi hub, we will:
                </p>

                <ol className="ds-collage-steps">
                  <li>Run 5-point fabric &amp; zari inspection</li>
                  <li>Pack under your brand name (zero branding)</li>
                  <li>Dispatch via Delhivery, Blue Dart, or DHL</li>
                  <li>Share live tracking link with your account</li>
                </ol>

                <p className="ds-collage-outro">
                  Your customer sees only your brand!
                </p>
              </div>

              <div className="ds-collage-rail" aria-hidden="true">
                <span className="ds-collage-tile">
                  <SiShopify size={44} color="default" aria-hidden="true" />
                </span>
                <span className="ds-collage-tile">
                  <SiWoo size={60} color="default" aria-hidden="true" />
                </span>
                <span className="ds-collage-tile">
                  <SiWhatsapp size={42} color="default" aria-hidden="true" />
                </span>
                <span className="ds-collage-tile ds-collage-tile--muted">
                  <Plus size={36} />
                </span>
              </div>
            </div>
          </div>

          {/* 3-channel row inspired by reference */}
          <div className="ds-hero-channels">
            <div className="ds-channel-item">
              <div className="ds-channel-brand">
                <SiShopify size={22} aria-hidden="true" />
                <span>Shopify</span>
              </div>
              <a href="/developer-api" className="ds-channel-btn">
                Sync Shopify
              </a>
            </div>
            <div className="ds-channel-item">
              <div className="ds-channel-brand">
                <span className="ds-woo-mark" aria-hidden="true">
                  <SiWoo size={44} aria-hidden="true" />
                </span>
                <span>WooCommerce</span>
              </div>
              <a href="/developer-api" className="ds-channel-btn">
                WooCommerce Plugin
              </a>
            </div>
            <div className="ds-channel-item">
              <div className="ds-channel-brand ds-channel-brand--caps">
                <SiWhatsapp size={20} aria-hidden="true" />
                <span>WHATSAPP &amp; IG</span>
              </div>
              <button
                type="button"
                className="ds-channel-btn"
                onClick={openAuth}
              >
                Start Selling Free
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Profit Margin Structure — Flat open strip */}
      <section className="ds-section ds-section--subtle">
        <div className="ds-container">
          <div className="ds-margin-grid">
            <div className="ds-margin-copy">
              <h2 className="ds-h2">Important Profit Margin Structure</h2>
              <p className="ds-body">
                Weave 365 charges resellers only the wholesale price listed on our platform.{' '}
                <strong>We do not pay a sales commission on our listed price.</strong> You must add
                your desired profit markup to our price before sharing a product with your
                customers. The markup you add is entirely your profit to keep.
              </p>
            </div>
            <div className="ds-formula" aria-label="Example profit calculation">
              <div className="ds-formula-col">
                <span className="ds-formula-label">Weave 365 Price</span>
                <span className="ds-formula-value">₹1,500</span>
              </div>
              <span className="ds-formula-op" aria-hidden="true">+</span>
              <div className="ds-formula-col">
                <span className="ds-formula-label">Your Markup</span>
                <span className="ds-formula-value ds-formula-value--accent">₹1,000</span>
              </div>
              <span className="ds-formula-op" aria-hidden="true">=</span>
              <div className="ds-formula-col">
                <span className="ds-formula-label">Your Retail Price</span>
                <span className="ds-formula-value">₹2,500</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Core Benefits — Simple hairline 2×2 grid (no icon boxes) */}
      <section className="ds-section ds-section--white">
        <div className="ds-container">
          <div className="ds-section-head">
            <h2 className="ds-h2">Why Saree &amp; Suit Dropshipping with Weave 365?</h2>
            <p className="ds-lead">
              We provide a reliable, premium backbone for your e-commerce brand with authentic Varanasi loom-direct manufacturing.
            </p>
          </div>
          <div className="ds-benefits-grid">
            <div className="ds-benefit">
              <h3>Completely Free Setup</h3>
              <p>
                Start your fashion dropshipping store with zero investment. No monthly fees, sign-up deposits, or bulk warehousing risks.
              </p>
            </div>
            <div className="ds-benefit">
              <h3>Blind White-Label Delivery</h3>
              <p>
                We pack and ship the products directly to your customer. Your business name is printed as the sender. No invoices or Weave 365 brand names are visible.
              </p>
            </div>
            <div className="ds-benefit">
              <h3>Direct Varanasi Factory Pricing</h3>
              <p>
                Get authentic pure silk Banarasi sarees, organza handlooms, Georgette fabrics, and designer suits direct from the loom, bypassing all middlemen.
              </p>
            </div>
            <div className="ds-benefit">
              <h3>Strict Quality Control</h3>
              <p>
                Every single product undergoes physical inspection by our experts in Varanasi before packaging, eliminating returns and complaints.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Dropshipping Tools — Calm text-left / visual-right split + stacked rows */}
      <section className="ds-section ds-section--subtle">
        <div className="ds-container">
          <div className="ds-section-head">
            <h2 className="ds-h2">Premium Dropshipping Tools</h2>
            <p className="ds-lead">
              We provide state-of-the-art catalog distribution and storefront tools to help you scale.
            </p>
          </div>

          <div className="ds-tools-split">
            <div className="ds-tool-primary">
              <h3>White Label Website Tool</h3>
              <p>
                Create your own branded storefront loaded with Weave 365 products. Customize your logo, color palette, link your custom domain, and configure profit markup rules in real-time.
              </p>
              <p className="ds-tool-note">
                Note: This is an optional paid add-on. WhatsApp sharing and downloads are 100% free.
              </p>
              <ul className="ds-list">
                <li>Custom domains (e.g. yourbrand.com)</li>
                <li>Automatic catalog sync &amp; price calculation</li>
                <li>Secure customer ordering under your name</li>
              </ul>
            </div>

            <div
              className="ds-wl-collage"
              role="img"
              aria-label="Layered preview of a white-label Banarasi storefront running on a custom domain with live catalog sync and markup rules"
            >
              <div className="ds-wl-backdrop" aria-hidden="true" />
              <div className="ds-wl-corner" aria-hidden="true" />

              <div className="ds-wl-markup" aria-hidden="true">
                <span className="ds-wl-markup-label">Auto Markup</span>
                <span className="ds-wl-markup-values">
                  <span>₹1,500</span>
                  <span className="ds-wl-markup-arrow">→</span>
                  <strong>₹2,500</strong>
                </span>
              </div>

              <div className="ds-wl-browser" aria-hidden="true">
                <div className="ds-wl-bar">
                  <span className="ds-wl-url">yourbrand.com/store</span>
                </div>
                <img
                  src="/images/white-label-catalogue.webp"
                  alt=""
                  className="ds-wl-img"
                  loading="lazy"
                  width={1024}
                  height={618}
                />
              </div>

              <div className="ds-wl-mobile" aria-hidden="true">
                <img
                  src="/images/white-label-mobile.webp"
                  alt=""
                  className="ds-wl-img"
                  loading="lazy"
                  width={385}
                  height={688}
                />
              </div>
            </div>
          </div>

          <div className="ds-tools-row">
            <div className="ds-tool-col">
              <h3>WhatsApp Catalogue Sharing</h3>
              <p>
                Share live, updated saree and suit catalogs with your WhatsApp contacts, status updates, or broadcasts. Instantly build customer interest with curated designer cards.
              </p>
            </div>
            <div className="ds-tool-col">
              <h3>Catalogue Download Feature</h3>
              <p>
                Download high-quality professional imagery, styling videos, and specifications for all Banarasi designs. Export them in bulk format to easily feed your Shopify store or Instagram page.
              </p>
            </div>
            <div className="ds-tool-col">
              <h3>Developer REST API &amp; Feeds</h3>
              <p>
                Automate real-time inventory sync and order dispatch directly with Shopify, WooCommerce, or custom apps using our{' '}
                <a href="/developer-api" className="ds-inline-link">Developer API</a>.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Free vs Paid Comparison */}
      <FreeVsPaidComparison id="dropshipping-free-vs-paid" />

      {/* 6. Start Dropshipping in 5 Steps — Calm underline tabs */}
      <section className="ds-section ds-section--subtle">
        <div className="ds-container">
          <div className="ds-section-head">
            <h2 className="ds-h2">Start Dropshipping in 5 Steps</h2>
            <p className="ds-lead">
              Explore the interactive walkthrough below to see how our fulfillment pipeline works.
            </p>
          </div>

          <div className="ds-tabs" ref={tabsRef} role="tablist" aria-label="Dropshipping steps">
            {steps.map((step, idx) => (
              <button
                key={step.num}
                type="button"
                role="tab"
                aria-selected={activeStep === idx}
                className={`ds-tab-btn${activeStep === idx ? ' active' : ''}`}
                onClick={() => goToStep(idx)}
              >
                <span className="ds-tab-num">0{step.num}</span>
                <span>{step.title.split(' ')[0]}</span>
              </button>
            ))}
            <span
              className={`ds-tab-indicator${tabIndicator.ready ? ' is-ready' : ''}`}
              aria-hidden="true"
              style={{
                width: `${tabIndicator.width}px`,
                transform: `translateX(${tabIndicator.left}px)`,
              }}
            />
          </div>

          <div className="ds-step-panel" data-dir={stepDir} role="tabpanel">
            <div className="ds-step-copy">
              <div key={activeStep} className="ds-step-copy-inner">
                <h3>{steps[activeStep].title}</h3>
                <p>{steps[activeStep].desc}</p>
              </div>
              <div className="ds-step-actions">
                <button
                  type="button"
                  className="ds-btn-secondary ds-step-prev"
                  onClick={() => goToStep(activeStep - 1)}
                  disabled={activeStep === 0}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className={`ds-btn-primary ds-step-next${activeStep === 4 ? ' is-final' : ''}`}
                  onClick={activeStep < 4 ? () => goToStep(activeStep + 1) : handleStartCatalog}
                >
                  <span>{activeStep < 4 ? 'Next Step' : 'Browse Catalogue'}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="ds-step-visual">
              <div className={`ds-step-stage ds-step-stage--${activeStep + 1}${activeStep % 2 === 1 ? ' is-alt' : ''}`}>
                <div className="ds-step-backdrop ds-step-backdrop--a" aria-hidden="true" />
                <div className="ds-step-backdrop ds-step-backdrop--b" aria-hidden="true" />
                <div className="ds-step-corner ds-step-corner--a" aria-hidden="true" />
                <div className="ds-step-corner ds-step-corner--b" aria-hidden="true" />

                <div key={activeStep} className="ds-step-stage-inner">
                  {activeStep === 0 && (
                    <>
                      <div className="ds-step-float ds-step-float--top-right ds-step-search-pill">
                        <Search size={14} aria-hidden="true" />
                        <span>Search Varanasi handlooms...</span>
                      </div>

                      <div className="ds-step-card ds-step-card--catalog">
                        <div className="ds-step-catalog-grid">
                          <div className="ds-step-product is-selected">
                            <div className="ds-step-product-media">
                              <img
                                src={getOptimizedImageUrl(STEP_IMAGES.organza, 'card')}
                                onError={handleStepImageFallback(STEP_IMAGES.organza)}
                                alt="Kora Organza floral embroidered Banarasi saree"
                                loading="lazy"
                              />
                              <span className="ds-step-check" aria-hidden="true">
                                <Check size={12} strokeWidth={2.5} />
                              </span>
                            </div>
                            <span className="ds-step-product-name">Kora Organza Saree</span>
                            <span className="ds-step-product-meta">
                              <strong>₹2,499</strong>
                              <span className="ds-step-selected-label">Selected</span>
                            </span>
                          </div>

                          <div className="ds-step-product">
                            <div className="ds-step-product-media">
                              <img
                                src={getOptimizedImageUrl(STEP_IMAGES.softSilk, 'card')}
                                onError={handleStepImageFallback(STEP_IMAGES.softSilk)}
                                alt="Soft Silk zari Banarasi saree"
                                loading="lazy"
                              />
                            </div>
                            <span className="ds-step-product-name">Soft Silk Saree</span>
                            <span className="ds-step-product-meta">
                              <strong>₹2,331</strong>
                              <span>4 Colors</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="ds-step-float ds-step-float--bottom-right ds-step-chip">
                        <span className="ds-step-chip-dot" aria-hidden="true" />
                        <span>1-Piece MOQ · Live Stock</span>
                      </div>
                    </>
                  )}

                  {activeStep === 1 && (
                    <>
                      <div className="ds-step-float ds-step-float--top-left ds-step-chip ds-step-chip--strong">
                        <span className="ds-step-chip-muted">Your Margin</span>
                        <strong className="ds-text-accent">+ ₹1,000</strong>
                      </div>

                      <div className="ds-step-card ds-step-card--margin">
                        <div className="ds-step-margin-item">
                          <img
                            src={getOptimizedImageUrl(STEP_IMAGES.suit, 'thumbnail')}
                            onError={handleStepImageFallback(STEP_IMAGES.suit)}
                            alt="Banarasi silk suit preview"
                            className="ds-step-mini-thumb"
                            loading="lazy"
                          />
                          <div className="ds-step-margin-item-copy">
                            <strong>Banarasi Suit Set</strong>
                            <span>Margin Calculator</span>
                          </div>
                        </div>

                        <div className="ds-mock-row">
                          <span>Wholesale Base</span>
                          <strong>₹1,500</strong>
                        </div>
                        <div className="ds-mock-row">
                          <span>Your Added Markup</span>
                          <strong className="ds-text-accent">+ ₹1,000</strong>
                        </div>

                        <div className="ds-step-split-bar" aria-hidden="true">
                          <span className="ds-step-split-base" />
                          <span className="ds-step-split-profit" />
                        </div>

                        <div className="ds-mock-row ds-mock-row--total">
                          <span>Your Selling Price</span>
                          <strong>₹2,500</strong>
                        </div>
                      </div>

                      <div className="ds-step-float ds-step-float--bottom-right ds-step-chip">
                        <span>100% Profit Kept</span>
                      </div>
                    </>
                  )}

                  {activeStep === 2 && (
                    <>
                      <div className="ds-step-float ds-step-float--top-right ds-step-brand-tile" aria-hidden="true">
                        <SiWhatsapp size={28} color="default" aria-hidden="true" />
                      </div>

                      <div className="ds-step-card ds-step-card--share">
                        <div className="ds-step-share-layout">
                          <div className="ds-step-share-media">
                            <img
                              src={getOptimizedImageUrl(STEP_IMAGES.organza, 'card')}
                              onError={handleStepImageFallback(STEP_IMAGES.organza)}
                              alt="WhatsApp product catalogue preview image"
                              loading="lazy"
                            />
                          </div>
                          <div className="ds-step-share-body">
                            <span className="ds-step-share-tag">WhatsApp Share</span>
                            <strong>Premium Banarasi Collection</strong>
                            <p>Handwoven floral organza with delicate zari border.</p>
                            <div className="ds-step-share-foot">
                              <span className="ds-mock-price">₹2,500</span>
                              <span className="ds-mock-time">10:42 AM</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="ds-step-float ds-step-float--bottom-left ds-step-chip">
                        <Download size={14} aria-hidden="true" />
                        <span>HD Photos &amp; Video Pack</span>
                      </div>
                    </>
                  )}

                  {activeStep === 3 && (
                    <>
                      <div className="ds-step-float ds-step-float--top-left ds-step-chip">
                        <span className="ds-step-chip-dot" aria-hidden="true" />
                        <span>Connected &amp; Live</span>
                      </div>

                      <div className="ds-step-card ds-step-card--api">
                        <div className="ds-step-api-head">
                          <strong>Catalogue &amp; Order API</strong>
                          <span className="ds-step-api-tag">REST · JSON</span>
                        </div>

                        <div className="ds-step-api-group">
                          <span className="ds-mock-field-label">Catalogue Sync</span>
                          <div className="ds-mock-domain ds-mock-code">
                            <span className="ds-mock-method">GET</span>
                            <span>/api/v1/catalog.json</span>
                          </div>
                        </div>

                        <div className="ds-step-api-group">
                          <span className="ds-mock-field-label">Order Forwarding</span>
                          <div className="ds-mock-domain ds-mock-code">
                            <span className="ds-mock-method">POST</span>
                            <span>/api/v1/orders</span>
                          </div>
                        </div>

                        <div className="ds-step-api-res">
                          <span className="ds-step-api-code">200 OK</span>
                          <span>Blind dispatch queued</span>
                        </div>
                      </div>

                      <div className="ds-step-api-rail" aria-hidden="true">
                        <span className="ds-step-brand-tile">
                          <SiShopify size={28} color="default" aria-hidden="true" />
                        </span>
                        <span className="ds-step-brand-tile">
                          <SiWoo size={40} color="default" aria-hidden="true" />
                        </span>
                        <span className="ds-step-brand-tile ds-step-brand-tile--globe">
                          <Globe size={26} aria-hidden="true" />
                        </span>
                        <span className="ds-step-brand-tile ds-step-brand-tile--muted">
                          <Plus size={26} aria-hidden="true" />
                        </span>
                      </div>
                    </>
                  )}

                  {activeStep === 4 && (
                    <>
                      <div className="ds-step-float ds-step-float--top-right ds-step-chip">
                        <ShieldCheck size={14} aria-hidden="true" />
                        <span>Zero Weave 365 Branding</span>
                      </div>

                      <div className="ds-step-card ds-step-card--label">
                        <div className="ds-step-label-head">
                          <span>Air Express · Prepaid</span>
                          <span className="ds-step-barcode" aria-hidden="true" />
                        </div>

                        <div className="ds-mock-label-block">
                          <span className="ds-mock-field-label">From (Sender)</span>
                          <strong>YOUR BRAND NAME</strong>
                          <span>Varanasi Hub Facility</span>
                        </div>

                        <div className="ds-mock-label-block ds-mock-label-block--border">
                          <span className="ds-mock-field-label">To (Customer)</span>
                          <strong>Anjali Sharma</strong>
                          <span>MG Road, Bengaluru, 560001</span>
                        </div>
                      </div>

                      <div className="ds-step-float ds-step-float--bottom-left ds-step-chip">
                        <Truck size={14} aria-hidden="true" />
                        <span>5-pt QC Passed · Delhivery</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Editorial SEO Copy */}
      <section className="ds-section ds-section--white">
        <div className="ds-container">
          <div className="ds-editorial-grid">
            <div className="ds-editorial-head">
              <h2 className="ds-h2">India’s Leading Saree &amp; Suit Dropshipping Platform</h2>
              <blockquote className="ds-editorial-quote">
                &ldquo;Weave 365 bridges the gap between Varanasi&apos;s heritage master weavers and modern digital boutiques worldwide.&rdquo;
              </blockquote>
            </div>
            <div className="ds-editorial-body">
              <p>
                The Indian ethnic wear market is experiencing an unprecedented global surge. With Weave 365, starting a <strong>saree dropshipping</strong> or <strong>suit dropshipping</strong> business has never been easier. We eliminate the biggest friction points of traditional retail—sourcing genuine handlooms, carrying expensive inventory, quality checking delicate silks, and packing.
              </p>
              <p>
                By utilizing our <strong>free saree dropshipping program</strong>, you gain immediate access to a live, curated catalog of hundreds of premium Banarasi sarees and suits. Our blind-shipping guarantee ensures that your brand equity is protected. Leverage our advanced white-label tools, connect your custom domain, share on WhatsApp with a tap, and begin scaling your fashion dropshipping store today.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Fulfillment SLA & Reseller Economics — Clean open tables */}
      <section
        className="ds-section ds-section--subtle"
        aria-label="Fulfillment SLA and Illustrative Reseller Economics"
      >
        <div className="ds-container">
          <div className="ds-section-head">
            <h2 className="ds-h2">Fulfillment SLA &amp; Reseller Economics</h2>
            <p className="ds-lead">
              Verified dispatch timelines from Varanasi, blind-shipping claim rules, and illustrative markup examples built from live catalog ranges.
            </p>
          </div>

          <div className="ds-tables-grid">
            <div className="ds-table-wrap">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th>SLA / Policy Metric</th>
                    <th>Standard Term</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="ds-td-key">Handling &amp; QC Check</td>
                    <td>
                      {BUSINESS_FACTS.fulfillment.handlingLabel} ({BUSINESS_FACTS.qualityControl.label})
                    </td>
                  </tr>
                  <tr>
                    <td className="ds-td-key">Domestic Transit (India)</td>
                    <td>
                      {BUSINESS_FACTS.fulfillment.domesticTransitLabel} ({BUSINESS_FACTS.fulfillment.domesticCouriers.join(', ')})
                    </td>
                  </tr>
                  <tr>
                    <td className="ds-td-key">International Air Express</td>
                    <td>
                      {BUSINESS_FACTS.fulfillment.internationalTransitLabel} ({BUSINESS_FACTS.fulfillment.internationalCouriers.slice(0, 4).join(', ')})
                    </td>
                  </tr>
                  <tr>
                    <td className="ds-td-key">MOQ &amp; Blind Packaging</td>
                    <td>
                      1 piece minimum · Your brand name as sender, zero Weave 365 invoices
                    </td>
                  </tr>
                  <tr>
                    <td className="ds-td-key">Damage / Defect Claim Rule</td>
                    <td>
                      Continuous unboxing video from sealed parcel opening required for transit/wrong-item claims
                    </td>
                  </tr>
                  <tr>
                    <td className="ds-td-key">Zero-RTO Best Practice</td>
                    <td>
                      Verify buyer phone &amp; pin code before placing order; prepaid/advance collection strongly reduces RTO risk
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="ds-table-wrap">
              <table className="ds-table ds-table--econ">
                <thead>
                  <tr>
                    <th>Category (Illustrative)</th>
                    <th>Live Reseller Base</th>
                    <th>Example Retail*</th>
                    <th>Gross Spread*</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="ds-td-key">Under ₹999 Cotton Silk</td>
                    <td>₹756</td>
                    <td>₹1,299</td>
                    <td className="ds-td-strong">₹543 (~42%)</td>
                  </tr>
                  <tr>
                    <td className="ds-td-key">Soft Silk Powerloom</td>
                    <td>₹1,428 – ₹2,331</td>
                    <td>₹2,499 – ₹3,899</td>
                    <td className="ds-td-strong">₹1,071 – ₹1,568</td>
                  </tr>
                  <tr>
                    <td className="ds-td-key">Kora Organza</td>
                    <td>₹1,701 – ₹2,499</td>
                    <td>₹2,899 – ₹4,199</td>
                    <td className="ds-td-strong">₹1,198 – ₹1,700</td>
                  </tr>
                  <tr>
                    <td className="ds-td-key">Banarasi Suit Sets</td>
                    <td>₹945 – ₹2,415</td>
                    <td>₹1,650 – ₹3,999</td>
                    <td className="ds-td-strong">₹705 – ₹1,584</td>
                  </tr>
                  <tr>
                    <td className="ds-td-key">Mashru Semi-Handloom</td>
                    <td>₹4,095 – ₹5,145</td>
                    <td>₹6,999 – ₹8,499</td>
                    <td className="ds-td-strong">₹2,904 – ₹3,354</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <p className="ds-footnote">
            *Illustrative examples only — resellers set their own retail prices. Gross spread figures shown above are before courier charges, payment gateway fees, GST adjustments, and marketing spend. Weave 365 does not guarantee retail selling prices or sales volume.
          </p>
        </div>
      </section>

      {/* 9. Verified Partner Feedback — De-boxed editorial quotes */}
      {verifiedReviews.length > 0 && (
        <section
          className="ds-section ds-section--white"
          aria-label="Verified Reseller and Partner Reviews"
        >
          <div className="ds-container">
            <div className="ds-section-head">
              <h2 className="ds-h2">Verified Partner Feedback</h2>
              <p className="ds-lead">
                Recent approved reviews submitted directly by verified Weave 365 buyers.
              </p>
            </div>
            <div className="ds-reviews-grid">
              {verifiedReviews.map((review) => (
                <article key={review.id} className="ds-review">
                  <span className="ds-review-meta">
                    {review.rating ? `${review.rating} / 5 Verified` : 'Verified'}
                  </span>
                  {review.title && <h3 className="ds-review-title">{review.title}</h3>}
                  <p className="ds-review-quote">&ldquo;{review.comment}&rdquo;</p>
                  <p className="ds-review-author">
                    {review.reviewer_name || 'Verified Buyer'}
                    {review.business_name ? ` · ${review.business_name}` : ''}
                    {review.city && (!review.business_name || !review.business_name.includes(review.city))
                      ? `, ${review.city}`
                      : ''}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 10. FAQ Section — Reuses clean hairline accordion */}
      <section className="w365-faq">
        <div className="w365-faq-inner">
          <div className="w365-faq-header">
            <h2 className="w365-faq-title">Frequently Asked Questions</h2>
            <p className="w365-faq-subtitle">
              Got questions about saree &amp; suit dropshipping? Find quick answers below.
            </p>
          </div>
          <div className="w365-faq-list">
            {faqs.map((faq, index) => {
              const isOpen = openFaq === index;
              return (
                <div
                  key={index}
                  className={`w365-faq-item ${isOpen ? 'is-open' : ''}`}
                >
                  <button
                    type="button"
                    className="w365-faq-trigger"
                    onClick={() => toggleFaq(index)}
                    aria-expanded={isOpen}
                  >
                    <span className="w365-faq-q-wrap">
                      <span className="w365-faq-question">{faq.q}</span>
                    </span>
                    <ChevronDown size={18} className="w365-faq-icon" aria-hidden="true" />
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

      {/* 11. Bottom CTA — Calm light cool surface (no heavy black wall) */}
      <section className="ds-section ds-section--subtle ds-cta">
        <div className="ds-container">
          <div className="ds-cta-grid">
            <h2 className="ds-cta-title">Ready to Launch Your Saree Dropshipping Brand?</h2>
            <div className="ds-cta-body">
              <p>
                Register today, access our live catalog, set your profit margins, and start selling globally with Varanasi&apos;s premium manufacturer.
              </p>
              <button
                type="button"
                className="ds-btn-primary"
                onClick={handleStartCatalog}
              >
                <span>Access Saree &amp; Suit Catalogue</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <div className="ds-cta-notes">
                <span>No Upfront Cost</span>
                <span aria-hidden="true">·</span>
                <span>Instant Setup</span>
                <span aria-hidden="true">·</span>
                <span>Dedicated Support</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
