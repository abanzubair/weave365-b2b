'use client';

/**
 * @file SellerLandingPage.jsx
 * @description Minimal, calm editorial supplier onboarding page inspired by Weave 365's
 * White Label, Sourcing Partner, and Reseller pages. Preserves full SEO coverage,
 * exact 2-day post-delivery payment terms, 3-day Varanasi hub dispatch, and 15 FAQs
 * in English (/sell-banarasi-sarees) and Devanagari Hindi (/hi/sell-banarasi-sarees).
 *
 * @module views/SellerLandingPage
 */

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronDown,
  Globe,
  MapPin,
  MessageCircle,
  Phone,
  Share2,
} from '../components/icons.jsx';
import Breadcrumb from '../components/Breadcrumb.jsx';
import { assetSrc } from '../utils/assetSrc.js';
import { SUPPLIER_COPY } from '../data/supplierPageContent.js';
import '../styles/sellerLandingPage.css';

const HERO_IMAGE_URL = 'https://assets.weave365.com/assets/banner/sellersHero.webp';
const VARANASI_HUB_MAP_URL =
  'https://www.google.com/maps/search/?api=1&query=Weave+365+Chhattatale+Govindpura+Chowk+Varanasi+Uttar+Pradesh';

export function SellerLandingPage({ navigate, openAuth, lang = 'en' }) {
  const [openFaq, setOpenFaq] = useState(null);
  const copy = SUPPLIER_COPY[lang] || SUPPLIER_COPY.en;
  const isHi = lang === 'hi';

  const whatsappDeskUrl = `https://wa.me/919919101369?text=${encodeURIComponent(copy.whatsappDeskMsg)}`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(copy.whatsappShareMsg)}`;
  const currentPath = isHi ? '/hi/sell-banarasi-sarees' : '/sell-banarasi-sarees';

  const distilledPillars = isHi
    ? [
        {
          num: '01',
          title: 'व्हाट्सएप से फ्री कैटलॉगिंग',
          text: '₹0 लिस्टिंग फीस और कोई पेड ऐड खर्च नहीं।',
        },
        {
          num: '02',
          title: 'डिलीवरी के 2 दिन बाद बैंक पेमेंट',
          text: 'बिना 30–90 दिन के उधार या छिपी कटौती के।',
        },
        {
          num: '03',
          title: 'ज़ीरो मार्केटप्लेस RTO बोझ',
          text: 'रिटर्न, कैंसिलेशन और NDR Weave 365 संभालता है।',
        },
      ]
    : [
        {
          num: '01',
          title: 'Free WhatsApp Cataloging',
          text: '₹0 listing fee with zero paid promotion spend.',
        },
        {
          num: '02',
          title: '2-Day Direct Bank Payout',
          text: 'Settled 2 days post-delivery—no 30–90 day credit.',
        },
        {
          num: '03',
          title: 'Zero Marketplace RTO',
          text: 'Returns, cancellations, and NDR handled by Weave 365.',
        },
      ];

  const toggleFaq = (index) => {
    setOpenFaq((prev) => (prev === index ? null : index));
  };

  const handleSellerSignup = (e) => {
    if (e) e.preventDefault();
    if (navigate) {
      navigate('signup', 'partner');
    } else if (openAuth) {
      openAuth();
    }
  };

  const handleRouteNav = (route) => (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    if (navigate) {
      e.preventDefault();
      navigate(route);
    }
  };

  const scrollToFaqs = (e) => {
    if (e) e.preventDefault();
    const el = document.getElementById('faqs');
    if (el) {
      const headerOffset = 85;
      const elementPosition = el.getBoundingClientRect().top;
      const currentScroll = window.scrollY || window.pageYOffset || 0;
      window.scrollTo({
        top: elementPosition + currentScroll - headerOffset,
        behavior: 'smooth',
      });
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', '#faqs');
      }
    }
  };

  return (
    <div className="sl-page">
      {/* 1. Centered Minimal Editorial Hero + Distilled 3-Pillar Strip */}
      <section className="sl-hero">
        <div className="sl-hero-glow" aria-hidden="true" />
        <div className="sl-container sl-hero-inner">
          <div className="sl-top-bar">
            <Link
              href={copy.switchLangHref}
              hrefLang={isHi ? 'en-IN' : 'hi-IN'}
              className="sl-lang-pill"
            >
              <Globe size={14} aria-hidden="true" />
              <span>{copy.switchLangLabel}</span>
            </Link>
          </div>

          <div className="sl-hero-masthead">
            <h1 className="sl-hero-title">
              {copy.heroTitleLead}
              <span className="sl-title-accent">{copy.heroTitleAccent}</span>
            </h1>
            <p className="sl-hero-desc">{copy.heroDesc}</p>

            <div className="sl-buttons-row">
              <a
                href="/signup?type=partner"
                className="sl-btn-primary"
                onClick={handleSellerSignup}
              >
                <span>{copy.ctaPrimary}</span>
                <ArrowRight size={15} className="sl-btn-arrow" aria-hidden="true" />
              </a>
              <a
                href="#faqs"
                className="sl-btn-secondary"
                onClick={scrollToFaqs}
              >
                <span>{copy.ctaFaqs}</span>
              </a>
            </div>

            <div className="sl-assurance-note">
              <span>{copy.quickFacts[0].value}</span>
              <span aria-hidden="true">·</span>
              <span>{copy.quickFacts[1].value}</span>
              <span aria-hidden="true">·</span>
              <span>{copy.quickFacts[2].value}</span>
            </div>

            <div className="sl-hero-utility">
              <a
                href={whatsappDeskUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="sl-utility-link"
              >
                <MessageCircle size={14} aria-hidden="true" />
                <span>{copy.ctaWhatsapp}</span>
              </a>
              <span aria-hidden="true">·</span>
              <a href="tel:+919919101369" className="sl-utility-link">
                <Phone size={14} aria-hidden="true" />
                <span>{copy.ctaCall}</span>
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={VARANASI_HUB_MAP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="sl-utility-link"
              >
                <MapPin size={14} aria-hidden="true" />
                <span>{copy.ctaLocation}</span>
              </a>
            </div>
          </div>

          <div className="sl-photo-frame">
            <img
              src={assetSrc(HERO_IMAGE_URL)}
              alt={copy.heroAlt}
              className="sl-hero-photo"
              width={1200}
              height={600}
              loading="eager"
              fetchPriority="high"
              decoding="async"
            />
          </div>

          <div className="sl-distilled-strip" aria-label={copy.quickFactsAria}>
            {distilledPillars.map((item) => (
              <div key={item.num} className="sl-distilled-col">
                <span className="sl-distilled-num">{item.num}</span>
                <h2 className="sl-distilled-title">{item.title}</h2>
                <p className="sl-distilled-text">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Loom-to-Buyer Editorial Intro (0.8fr / 1.2fr split) */}
      <section className="sl-section sl-section-tint">
        <div className="sl-container sl-intro-split">
          <div className="sl-intro-heading">
            <h2>{copy.hookHeading}</h2>
          </div>
          <div className="sl-intro-content">
            <p>{copy.hookLead}</p>
            <p>{copy.clustersLead}</p>
            <div className="sl-intro-links">
              {copy.introLinks.map((link) => (
                <a
                  key={link.route}
                  href={link.href}
                  className="sl-inline-link"
                  onClick={handleRouteNav(link.route)}
                >
                  <span>{link.label}</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Split Ownership (White Label / Sourcing Partner style) */}
      <section className="sl-section">
        <div className="sl-container">
          <div className="sl-split-head">
            <h2>
              <span>{isHi ? 'आपकी सिर्फ 3 ज़िम्मेदारियाँ' : 'Your only 3 responsibilities'}</span>
              <span>{isHi ? 'बाकी बिक्री और पेमेंट Weave 365 पर' : 'backed by Weave 365'}</span>
            </h2>
          </div>

          <div className="sl-split-cols">
            <div className="sl-split-col">
              <h3>{copy.responsibilitiesLabel}</h3>
              <ul className="sl-split-list">
                <li>
                  {isHi
                    ? 'फोटो और रंग के अनुसार क्वालिटी चेक करके वही सही साड़ी, सूट, लहंगा या दुपट्टा भेजना।'
                    : 'Quality-check and dispatch the exact piece matching your shared photo and colour.'}
                </li>
                <li>
                  {isHi
                    ? 'कन्फर्म ऑर्डर को 3 दिन के अंदर छत्तातले, गोविंदपुरा, चौक (वाराणसी) हब तक पहुँचाना।'
                    : 'Deliver confirmed orders within 3 days to our Chhattatale, Govindpura, Chowk (Varanasi) hub.'}
                </li>
                <li>
                  {isHi
                    ? 'अपने स्टॉक की उपलब्धता अपडेट रखना और फैब्रिक व बुनाई की सच्ची जानकारी देना।'
                    : 'Keep stock availability updated and provide accurate fabric and weave disclosure.'}
                </li>
                <li>
                  {isHi
                    ? 'कोई एक्सक्लूसिविटी लॉक-इन नहीं — अपनी गद्दी, मंडी और पुराने खरीदारों के साथ बिक्री जारी रखें।'
                    : 'Zero exclusivity lock-in — continue your Varanasi gaddi, mandi, and offline buyers freely.'}
                </li>
              </ul>
            </div>

            <div className="sl-split-col">
              <h3>{isHi ? 'Weave 365 क्या संभालता है' : 'Our Supplier Commitment'}</h3>
              <ul className="sl-split-list">
                <li>
                  {isHi
                    ? '₹0 रजिस्ट्रेशन, ₹0 लिस्टिंग और कोई मासिक शुल्क नहीं — बिना पेड ऐड के ऑनलाइन कैटलॉग।'
                    : '₹0 registration, ₹0 listing, and no monthly fee — free WhatsApp cataloging with no paid ad spend.'}
                </li>
                <li>
                  {isHi
                    ? 'सफल डिलीवरी के 2 दिन बाद सीधे आपके बैंक खाते में पेमेंट — 30–90 दिन का उधार नहीं।'
                    : 'Direct bank payout 2 days after successful delivery — zero 30–90 day local credit cycles.'}
                </li>
                <li>
                  {isHi
                    ? 'ग्राहक के मन बदलने वाले रिटर्न, कैंसिलेशन, NDR और RTO की पूरी ज़िम्मेदारी Weave 365 की।'
                    : 'Customer change-of-mind returns, cancellations, NDR follow-ups, and RTO managed by Weave 365.'}
                </li>
                <li>
                  {isHi
                    ? 'भारत और 25+ देशों के वेरिफाइड बुटीक, होलसेलर्स, रिसेलर्स और एक्सपोर्ट खरीदारों तक पहुँच।'
                    : 'Verified B2B & B2C buyer discovery across India and 25+ countries with export documentation handled.'}
                </li>
              </ul>
            </div>
          </div>

          <div className="sl-split-cta">
            <a
              href="/signup?type=partner"
              className="sl-inline-link"
              onClick={handleSellerSignup}
            >
              <span>{copy.ctaPrimary}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* 4. 2x2 Crosshair Quadrant: Varanasi Clusters & Supplier Paths (Reseller page style) */}
      <section className="sl-section sl-section-tint">
        <div className="sl-container">
          <div className="sl-section-header">
            <h2>{copy.clustersHeading}</h2>
            <p>{copy.personasSub}</p>
          </div>

          <div className="sl-quad-grid">
            <div className="sl-quad sl-quad-steps">
              {copy.persona1Steps.map((step, idx) => (
                <div key={idx} className="sl-wf-step">
                  <span className="sl-wf-num">{idx + 1}</span>
                  <div className="sl-wf-text">
                    <strong>{step.title}</strong>
                    <p>{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="sl-quad sl-quad-copy">
              <h3 className="sl-quad-title">{copy.persona1Title}</h3>
              <p className="sl-quad-text">
                {copy.clusters[0].desc} {copy.clusters[2].desc}
              </p>
              <a
                href="/signup?type=partner"
                className="sl-btn-secondary"
                onClick={handleSellerSignup}
              >
                <span>{copy.persona1Cta}</span>
              </a>
            </div>

            <div className="sl-quad sl-quad-copy">
              <h3 className="sl-quad-title">{copy.persona2Title}</h3>
              <p className="sl-quad-text">
                {copy.clusters[1].desc} {copy.clusters[3].desc}
              </p>
              <a
                href={whatsappDeskUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="sl-btn-secondary"
              >
                <span>{copy.persona2Cta}</span>
              </a>
            </div>

            <div className="sl-quad sl-quad-steps">
              {copy.persona2Steps.map((step, idx) => (
                <div key={idx} className="sl-wf-step">
                  <span className="sl-wf-num">{idx + 1}</span>
                  <div className="sl-wf-text">
                    <strong>{step.title}</strong>
                    <p>{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. Quiet 6-Step Workflow + Clean 2-Column Supply & Buyer Directory */}
      <section className="sl-section">
        <div className="sl-container">
          <div className="sl-section-header">
            <h2>{copy.stepsHeading}</h2>
            <p>{copy.stepsSub}</p>
          </div>

          <ol className="sl-steps-row">
            {copy.steps.map((step) => (
              <li key={step.num} className="sl-step-item">
                <span className="sl-step-num">{step.num}</span>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </li>
            ))}
          </ol>

          <div className="sl-directory-divider" />

          <div className="sl-index-grid">
            <div className="sl-index-col">
              <h2>{copy.catalogHeading}</h2>
              <ul className="sl-index-list">
                {copy.categories.map((cat, idx) => (
                  <li key={idx} className="sl-index-item">
                    <strong>{cat.title}</strong>
                    <span>{cat.desc}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="sl-index-col">
              <h2>{copy.buyersHeading}</h2>
              <ul className="sl-index-list">
                {copy.buyers.map((buyer, idx) => (
                  <li key={idx} className="sl-index-item">
                    <strong>{buyer.title}</strong>
                    <span>{buyer.desc}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Comparison Matrix + Who Can Join & Varanasi Hub */}
      <section className="sl-section sl-section-tint">
        <div className="sl-container">
          <div className="sl-section-header">
            <h2 id="comparison-ledger-heading">{copy.compHeading}</h2>
            <p>{copy.compSub}</p>
          </div>

          <div
            className="sl-table-wrap"
            tabIndex={0}
            role="region"
            aria-labelledby="comparison-ledger-heading"
          >
            <table className="sl-table">
              <thead>
                <tr>
                  <th scope="col">{copy.compHeaders[0]}</th>
                  <th scope="col" className="is-accent">{copy.compHeaders[1]}</th>
                  <th scope="col">{copy.compHeaders[2]}</th>
                  <th scope="col">{copy.compHeaders[3]}</th>
                </tr>
              </thead>
              <tbody>
                {copy.compRows.map((row, idx) => (
                  <tr key={idx}>
                    <th scope="row" className="sl-row-label">{row[0]}</th>
                    <td className="is-accent" data-label={copy.compHeaders[1]}>{row[1]}</td>
                    <td className="sl-muted" data-label={copy.compHeaders[2]}>{row[2]}</td>
                    <td className="sl-muted" data-label={copy.compHeaders[3]}>{row[3]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="sl-meta-summary">
            <p className="sl-parallel-line">{copy.parallelFormula}</p>
            <p className="sl-suitability-line">
              <strong>{isHi ? 'कौन जुड़ सकता है:' : 'Eligible Suppliers:'}</strong>{' '}
              {copy.suitabilityList.map((s) => s.title).join(' · ')}
            </p>
            <p className="sl-hub-line">
              {copy.hubVisitNote}{' '}
              <a href="tel:+919919101369" className="sl-inline-link">+91 9919101369</a> · Nexrize Ventures · GSTIN: 09ADDPA8944K1ZA · IEC: ADDPA8944K
            </p>
          </div>
        </div>
      </section>

      {/* 7. All 15 FAQs (Calm Centered Accordion) */}
      <section id="faqs" className="w365-faq">
        <div className="w365-faq-inner">
          <div className="w365-faq-header">
            <h2 className="w365-faq-title">{copy.faqTitle}</h2>
            <p className="w365-faq-subtitle">{copy.faqSub}</p>
          </div>

          <div className="w365-faq-list">
            {copy.faqs.map((faq, index) => {
              const isOpen = openFaq === index;
              const answerId = `seller-faq-answer-${index}`;
              return (
                <div key={index} className={`w365-faq-item ${isOpen ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className="w365-faq-trigger"
                    onClick={() => toggleFaq(index)}
                    aria-expanded={isOpen}
                    aria-controls={answerId}
                  >
                    <span className="w365-faq-q-wrap">
                      <span className="w365-faq-num">{String(index + 1).padStart(2, '0')} -</span>
                      <span className="w365-faq-question">{faq.q}</span>
                    </span>
                    <span className="w365-faq-icon" aria-hidden="true">
                      <ChevronDown size={18} />
                    </span>
                  </button>
                  <div id={answerId} className="w365-faq-panel">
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

      {/* 8. Quiet Closing Conversion Band */}
      <section className="sl-section sl-section-tint sl-closing">
        <div className="sl-container sl-closing-inner">
          <h2>{copy.closingTitle}</h2>
          <p>{copy.closingDesc}</p>

          <div className="sl-buttons-row">
            <a
              href="/signup?type=partner"
              className="sl-btn-primary"
              onClick={handleSellerSignup}
            >
              <span>{copy.ctaPrimary}</span>
              <ArrowRight size={15} className="sl-btn-arrow" aria-hidden="true" />
            </a>
            <a
              href={whatsappDeskUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="sl-btn-secondary"
            >
              <MessageCircle size={15} aria-hidden="true" />
              <span>{copy.ctaWhatsapp}</span>
            </a>
          </div>

          <div className="sl-closing-links">
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="sl-inline-link"
            >
              <Share2 size={14} aria-hidden="true" />
              <span>{copy.shareLabel}</span>
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/supplier-terms-conditions"
              className="sl-inline-link"
              onClick={handleRouteNav('supplier-terms-conditions')}
            >
              <span>{copy.termsLabel}</span>
            </a>
            <span aria-hidden="true">·</span>
            <span className="sl-closing-tagline">{copy.closingTagline}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
