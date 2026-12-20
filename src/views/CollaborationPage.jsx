import React, { useEffect, useState, useRef } from 'react';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  CheckCircle2,
  ChevronDown,
  Clock,
  Globe,
  ShieldCheck,
  Store,
} from '../components/icons.jsx';
import { ContactSection } from './ContactPage.jsx';
import Breadcrumb from '../components/Breadcrumb.jsx';
import '../styles/collaboration.css';

const CORE_PILLARS = [
  {
    kicker: 'Brand Identity',
    icon: Award,
    title: 'Preserved Brand Identity',
    desc: "Every design you sell on Weave365 carries your boutique's name alongside the listing. Build direct brand trust and customer affinity with buyers across the globe.",
  },
  {
    kicker: 'Direct Storefront',
    icon: Globe,
    title: 'Dedicated Storefront URL',
    desc: 'Get a personalized brand showroom with a direct URL path (e.g. weave365.com/your-boutique-name). A focused space showing exclusively your collection.',
  },
  {
    kicker: 'Global Fulfillment',
    icon: ShieldCheck,
    title: 'End-to-End Fulfillment',
    desc: 'Focus entirely on curation and designing. Our Varanasi logistics hub manages quality checks, premium packaging, and secure door-to-door express delivery.',
  },
];

const SHOWCASE_FEATURES = [
  {
    num: '01',
    title: 'Direct URL Showrooms',
    desc: (
      <>
        Share a professional, dynamic page showing only your products (like{' '}
        <code>weave365.com/your-boutique-name</code>) with potential buyers and retailers.
      </>
    ),
  },
  {
    num: '02',
    title: 'Co-Branded Product Listings',
    desc: 'Your brand name is prominently displayed directly on the product card, certifying your boutique as the designer of the heritage weaves.',
  },
  {
    num: '03',
    title: 'Varanasi Logistics Infrastructure',
    desc: 'Drop ship or bulk ship your products to our central warehouse. We verify, seal, and route orders to final clients in express courier boxes.',
  },
];

const STOREFRONT_PREVIEW_ITEMS = [
  { code: '01', collection: 'Bridal Katan Silk', meta: 'Co-branded · Silk Mark Verified' },
  { code: '02', collection: 'Kora Organza Edit', meta: 'Co-branded · Varanasi Dispatch' },
  { code: '03', collection: 'Handloom Tissue Weaves', meta: 'Co-branded · Global Express' },
];

const METRICS = [
  {
    value: '₹0',
    label: 'Setup Fees',
    detail: 'Zero listing or onboarding fees for verified brand partners',
  },
  {
    value: '3–5',
    label: 'Days Dispatch',
    detail: 'Inspected, sealed, and shipped via our Varanasi hub',
  },
  {
    value: '100%',
    label: 'Direct Payouts',
    detail: 'Transparent brand settlements with zero middlemen',
  },
];

const IMPACT_POINTS = [
  {
    title: 'Direct Artisan Connection',
    desc: 'Connect boutique owners, designers, and Varanasi weavers directly to global wholesale buyers.',
  },
  {
    title: 'Verified Quality Hub',
    desc: 'Every partner piece undergoes Silk Mark and handloom authentication before dispatch.',
  },
  {
    title: 'Worldwide Express Shipping',
    desc: 'Consolidated packaging and door-to-door DHL/FedEx Express delivery across global markets.',
  },
];

const FAQS = [
  {
    question: 'How do established brands sell on Weave365?',
    answer:
      'Established brands and premium boutiques can apply to become verified seller partners. Once approved, you can list your exclusive handwoven collections directly on our platform. We coordinate cataloging, payment processing, and global logistics, while you focus on curation and manufacturing.',
  },
  {
    question: "Will my boutique's brand name be visible to buyers?",
    answer:
      'Absolutely. We believe in preserving brand identity. Every product you list on Weave365 will display your brand or boutique name prominently on the product details page, ensuring that buyers know exactly who crafted the design.',
  },
  {
    question: 'How does the dedicated boutique URL work?',
    answer:
      "Each verified brand partner gets a dedicated storefront page on our website with a clean, direct URL (e.g., weave365.com/your-boutique-name). This showroom page filters the entire Weave365 catalog to show only your brand's premium products, making it easy to share with your customer base.",
  },
  {
    question: 'Who handles the shipping and quality verification?',
    answer:
      'Weave365 takes care of the heavy lifting. All partner products are routed through our Varanasi quality-check hub, where they undergo rigorous silk mark and handloom authentication. We then pack them in premium packaging and ship them via DHL/FedEx Express worldwide.',
  },
];

export function CollaborationPage({ navigate, openAuth }) {
  const [activeFaqIndex, setActiveFaqIndex] = useState(null);
  const contactRef = useRef(null);

  const toggleFaq = (index) => {
    setActiveFaqIndex(activeFaqIndex === index ? null : index);
  };

  const scrollToApply = () => {
    contactRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // SEO: Update Page Title & Description on client-side SPA navigation
  useEffect(() => {
    document.title = 'Brand Partnership & Dedicated Boutique Storefronts | Weave365';
    const metaDescription = document.querySelector('meta[name="description"]');
    const seoContent =
      'Partner with Weave365 to showcase and sell your premium boutique collection on our global marketplace. Get your own dedicated storefront URL and brand visibility.';
    if (metaDescription) {
      metaDescription.content = seoContent;
    } else {
      const newMeta = document.createElement('meta');
      newMeta.name = 'description';
      newMeta.content = seoContent;
      document.head.appendChild(newMeta);
    }
  }, []);

  return (
    <div className="collab-page">
      {/* 1. Split Atelier Hero Section */}
      <section className="collab-hero">
        <Breadcrumb
          items={[{ name: 'Home', url: '/', route: 'home' }, { name: 'Brand Partnership' }]}
          navigate={navigate}
        />

        <div className="collab-hero-inner">
          <div className="collab-hero-content">
            <h1 className="collab-hero-title">
              Showcase Your Boutique to a Global Audience
            </h1>
            <p className="collab-hero-description">
              Put your brand front and center. Established boutiques and premium ethnic wear brands can list their collections on Weave365, complete with dedicated brand pages, custom URLs, and co-branded listings.
            </p>

            <ul className="collab-proof-strip" aria-label="Partnership highlights">
              <li className="collab-proof-item">
                <BadgeCheck size={15} aria-hidden="true" />
                <span>₹0 Setup Fees</span>
              </li>
              <li className="collab-proof-item">
                <Clock size={15} aria-hidden="true" />
                <span>3–5 Days Dispatch</span>
              </li>
              <li className="collab-proof-item">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>100% Direct Payouts</span>
              </li>
            </ul>

            <div className="collab-hero-actions">
              <button
                type="button"
                className="collab-btn-primary"
                onClick={scrollToApply}
              >
                <span>Apply for Brand Partnership</span>
                <ArrowRight size={15} className="collab-btn-arrow" aria-hidden="true" />
              </button>
              <a href="#brand-storefront" className="collab-btn-secondary">
                Explore Dedicated Storefronts
              </a>
            </div>
          </div>

          <div className="collab-hero-visual">
            <div className="collab-photo-frame">
              <img
                src="https://assets.weave365.com/assets/banner/collab-brand-hero2.jpg"
                alt="Premium brand designer showroom showcasing Banarasi sarees"
                className="collab-hero-photo"
                width={680}
                height={510}
                loading="eager"
                fetchPriority="high"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Metrics & Trust Strip */}
      <section className="collab-metrics-section" aria-label="Brand partnership key terms">
        <div className="collab-section-inner">
          <div className="collab-metrics-grid">
            {METRICS.map((metric) => (
              <div className="collab-metric-item" key={metric.label}>
                <span className="collab-metric-value">{metric.value}</span>
                <div className="collab-metric-copy">
                  <strong className="collab-metric-label">{metric.label}</strong>
                  <span className="collab-metric-detail">{metric.detail}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Core Pillars (Flat Hairline-Divided 3-Column Grid) */}
      <section className="collab-pillars-section">
        <div className="collab-section-inner">
          <div className="collab-section-header">
            <h2>Why Established Brands Partner With Weave365</h2>
            <p>
              Keep full ownership of your boutique name and customer loyalty while our Varanasi hub handles authentication, packing, and international fulfillment.
            </p>
          </div>

          <div className="collab-pillars-grid">
            {CORE_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <article className="collab-pillar-cell" key={pillar.title}>
                  <span className="collab-pillar-kicker">
                    <Icon size={15} aria-hidden="true" />
                    <span>{pillar.kicker}</span>
                  </span>
                  <h3>{pillar.title}</h3>
                  <p>{pillar.desc}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Dedicated Brand Storefront Showcase */}
      <section id="brand-storefront" className="collab-showcase-section">
        <div className="collab-section-inner">
          <div className="collab-showcase-grid">
            <div className="collab-showcase-content">
              <h2 className="collab-display-title">A Dedicated Space for Your Brand</h2>
              <p className="collab-display-lead">
                Weave365 gives premium brands and established boutiques the tools to grow their wholesale channels. Reach verified retail buyers globally under your own designer label.
              </p>

              <ol className="collab-feature-list">
                {SHOWCASE_FEATURES.map((item) => (
                  <li className="collab-feature-row" key={item.num}>
                    <span className="collab-feature-num">{item.num}</span>
                    <div className="collab-feature-body">
                      <h3>{item.title}</h3>
                      <p>{item.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="collab-preview-col">
              <figure className="collab-preview-figure">
                <div className="collab-preview-window">
                  <div className="collab-preview-chrome">
                    <div className="collab-chrome-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                    <div className="collab-chrome-url">
                      <Globe size={13} aria-hidden="true" />
                      <span>weave365.com/your-boutique-name</span>
                    </div>
                  </div>

                  <div className="collab-preview-body">
                    <div className="collab-store-header">
                      <div className="collab-store-identity">
                        <span className="collab-store-icon" aria-hidden="true">
                          <Store size={18} />
                        </span>
                        <div>
                          <div className="collab-store-name">Your Boutique</div>
                          <div className="collab-store-subtitle">Designer Label · Filtered Showroom</div>
                        </div>
                      </div>
                      <span className="collab-partner-tag">Weave365 Partner</span>
                    </div>

                    <ul className="collab-preview-catalog">
                      {STOREFRONT_PREVIEW_ITEMS.map((entry) => (
                        <li className="collab-preview-item" key={entry.code}>
                          <span className="collab-preview-idx">{entry.code}</span>
                          <div className="collab-preview-meta">
                            <span className="collab-preview-title">{entry.collection}</span>
                            <span className="collab-preview-sub">{entry.meta}</span>
                          </div>
                          <CheckCircle2 size={16} className="collab-preview-check" aria-hidden="true" />
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <figcaption className="collab-preview-caption">
                  Dedicated Brand Storefront Preview (weave365.com/your-boutique-name)
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Empowering Varanasi's Artisans & Brands */}
      <section className="collab-impact-section">
        <div className="collab-section-inner">
          <div className="collab-impact-grid">
            <div className="collab-impact-visual">
              <div className="collab-photo-frame">
                <img
                  src="https://assets.weave365.com/assets/banner/custom-woven-hero.webp"
                  alt="Master Banarasi artisan weaving silk saree on a traditional Varanasi handloom"
                  className="collab-hero-photo"
                  width={680}
                  height={510}
                  loading="lazy"
                />
              </div>
            </div>

            <div className="collab-impact-content">
              <h2 className="collab-display-title">Empowering Varanasi&apos;s Artisans &amp; Brands</h2>
              <p className="collab-display-lead">
                We believe premium craft deserves fair compensation. By connecting boutique owners, designers, and local Varanasi weavers directly to global buyers, we eliminate layers of middlemen to support heritage weaving communities.
              </p>

              <ul className="collab-impact-list">
                {IMPACT_POINTS.map((point) => (
                  <li className="collab-impact-item" key={point.title}>
                    <CheckCircle2 size={18} className="collab-impact-icon" aria-hidden="true" />
                    <div>
                      <strong>{point.title}</strong>
                      <p>{point.desc}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 6. FAQ Accordion (Shared Modular w365-faq) */}
      <section className="w365-faq collab-faq-section">
        <div className="w365-faq-inner">
          <div className="w365-faq-header">
            <span className="w365-faq-eyebrow">Customer Support</span>
            <h2 className="w365-faq-title">Frequently Asked Questions</h2>
          </div>

          <div className="w365-faq-list">
            {FAQS.map((faq, index) => {
              const isOpen = activeFaqIndex === index;
              return (
                <div
                  key={faq.question}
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
                    <ChevronDown size={18} strokeWidth={1.5} className="w365-faq-icon" aria-hidden="true" />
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

      {/* 7. Partnership Application / Contact Form */}
      <section
        id="apply-partnership"
        ref={contactRef}
        className="collab-contact-section"
      >
        <div className="collab-contact-inner">
          <ContactSection
            navigate={navigate}
            headingAs="h2"
            headingText="Apply for Brand Partnership"
            subtitle="Share your boutique details and collection profile. Our Varanasi partner team responds within 24–48 business hours."
          />
        </div>
      </section>
    </div>
  );
}

export { CollaborationPage as OurOfferings };
