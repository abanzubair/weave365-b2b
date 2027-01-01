'use client';

import { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import Link from 'next/link';
import {
  WholesaleLightbox,
  getWholesaleProductCode,
  getWholesaleProductPrice,
  getWholesaleMoqLabel,
  buildWholesaleAltText,
} from '../../src/components/wholesale/index.js';
import { useCountryCurrency } from '../../src/store/useCountryCurrency.js';
import { getLocalizedPrice } from '../../src/services/pricingService.js';
import { WHOLESALE_CONTENT, getLandingWhatsAppUrl, getProductWhatsAppUrl } from '../../src/data/wholesaleContent.js';
import { WhatsappIcon } from '../../src/components/WhatsappIcon.jsx';
import { BUSINESS_FACTS } from '../../src/data/businessFacts.js';
import { getOptimizedImageUrl } from '../../src/utils/imageOptimizer.js';
import { trackEvent, trackWhatsAppClick } from '../../src/utils/analytics.js';

function SvgIcon({ size = 18, className = '', children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className || undefined}
    >
      {children}
    </svg>
  );
}

const ChevronLeft = ({ size = 20 }) => (
  <SvgIcon size={size}><path d="m15 18-6-6 6-6" /></SvgIcon>
);
const ChevronRight = ({ size = 20 }) => (
  <SvgIcon size={size}><path d="m9 18 6-6-6-6" /></SvgIcon>
);
const Check = ({ size = 14 }) => (
  <SvgIcon size={size}><path d="M20 6 9 17l-5-5" /></SvgIcon>
);
const Plus = ({ size = 20, className = '' }) => (
  <SvgIcon size={size} className={className}><path d="M12 5v14M5 12h14" /></SvgIcon>
);
const ShoppingBag = ({ size = 17 }) => (
  <SvgIcon size={size}>
    <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
    <path d="M3 6h18" />
    <path d="M16 10a4 4 0 0 1-8 0" />
  </SvgIcon>
);
const MessageCircle = ({ size = 16 }) => (
  <SvgIcon size={size}><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /></SvgIcon>
);
const FileCheck2 = ({ size = 14 }) => (
  <SvgIcon size={size}>
    <path d="M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4" />
    <path d="M14 2v4a2 2 0 0 0 2 2h4" />
    <path d="m3 15 2 2 4-4" />
  </SvgIcon>
);
const ShieldCheck = ({ size = 18 }) => (
  <SvgIcon size={size}>
    <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
    <path d="m9 12 2 2 4-4" />
  </SvgIcon>
);
const Truck = ({ size = 18 }) => (
  <SvgIcon size={size}>
    <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
    <path d="M15 18H9" />
    <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
    <circle cx="17" cy="18" r="2" />
    <circle cx="7" cy="18" r="2" />
  </SvgIcon>
);
const Layers = ({ size = 18 }) => (
  <SvgIcon size={size}>
    <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
    <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
    <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
  </SvgIcon>
);

// Matches the 5 checkpoints defined in src/data/wholesaleContent.js (from BUSINESS_FACTS.qualityControl)
const QC_CHECKS = [
  'Zari finish',
  'Weave tension',
  'Selvedge integrity',
  'Stain checks',
  'Folding',
];

const WHOLESALE_CATEGORY_RAILS = [
  { id: 'saree', title: 'Wholesale Sarees' },
  { id: 'suit', title: 'Wholesale Suits' },
  { id: 'dupatta', title: 'Wholesale Dupattas' },
  { id: 'lehenga', title: 'Wholesale Lehengas' },
  { id: 'other', title: 'More Wholesale Designs' },
];

function getWholesaleCategoryBucket(product) {
  const primary = String(product?.subcategory || product?.categoryLabel || '').trim().toLowerCase();
  if (primary) {
    if (/\b(saree|sarees|sari|saris)\b/.test(primary)) return 'saree';
    if (/\b(suit|suits|salwar|kurti|kurta|dress\s*material|unstitched)\b/.test(primary)) return 'suit';
    if (/\b(dupatta|dupattas|stole|shawl|odhani)\b/.test(primary)) return 'dupatta';
    if (/\b(lehenga|lehengas|ghagra|chaniya)\b/.test(primary)) return 'lehenga';
  }

  const fallback = String(product?.title || '').trim().toLowerCase();
  if (/\b(suit|suits|salwar|kurti|kurta|dress\s*material|unstitched)\b/.test(fallback)) return 'suit';
  if (/\b(lehenga|lehengas|ghagra|chaniya)\b/.test(fallback)) return 'lehenga';
  if (/\b(dupatta|dupattas|stole|shawl|odhani)\b/.test(fallback)) return 'dupatta';
  if (/\b(saree|sarees|sari|saris)\b/.test(fallback)) return 'saree';

  return 'other';
}

function WholesaleCategoryRail({ id, title, items, onSelectLot, currentCountry, exchangeRates }) {
  const [railTab, setRailTab] = useState('all');
  const trackRef = useRef(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [progressBar, setProgressBar] = useState({ widthPct: 35, leftPct: 0 });

  const hasBestSellers = useMemo(
    () => items.some((p) => Array.isArray(p?.tags) && p.tags.some((t) => ['top-seller', 'best-seller', 'fast-moving'].includes(t))),
    [items]
  );
  const hasNewArrivals = useMemo(
    () => items.some((p) => Boolean(p?.isNew)),
    [items]
  );

  const displayedLots = useMemo(() => {
    if (railTab === 'best' && hasBestSellers) {
      return items.filter((p) => Array.isArray(p?.tags) && p.tags.some((t) => ['top-seller', 'best-seller', 'fast-moving'].includes(t)));
    }
    if (railTab === 'new' && hasNewArrivals) {
      return items.filter((p) => Boolean(p?.isNew));
    }
    return items;
  }, [items, railTab, hasBestSellers, hasNewArrivals]);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 0 || el.scrollWidth <= 0) {
      setProgressBar({ widthPct: 100, leftPct: 0 });
      return;
    }
    const widthPct = Math.max(18, Math.min(100, (el.clientWidth / el.scrollWidth) * 100));
    const maxLeft = 100 - widthPct;
    const leftPct = (el.scrollLeft / maxScroll) * maxLeft;
    setProgressBar({ widthPct, leftPct });
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (el) el.scrollTo({ left: 0, behavior: 'auto' });
    updateScrollState();
    if (!el) return undefined;
    el.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState);
    return () => {
      el.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
    };
  }, [displayedLots.length, railTab, updateScrollState]);

  const scrollCarousel = useCallback((dir) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(300, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  }, []);

  if (!items.length) return null;

  const headingId = `ws-edge-carousel-${id}`;

  return (
    <div className="ws-ref-rail-block" aria-labelledby={headingId}>
      <div className="ws-ref-rail-header">
        <h2 id={headingId} className="ws-ref-rail-title">
          {title}
        </h2>
        {(hasBestSellers || hasNewArrivals) && (
          <div className="ws-ref-rail-tabs" role="tablist" aria-label={`Filter ${title}`}>
            <button
              type="button"
              role="tab"
              aria-selected={railTab === 'all'}
              className={`ws-ref-rail-tab${railTab === 'all' ? ' ws-ref-rail-tab--active' : ''}`}
              onClick={() => setRailTab('all')}
            >
              All Designs
            </button>
            {hasBestSellers && (
              <button
                type="button"
                role="tab"
                aria-selected={railTab === 'best'}
                className={`ws-ref-rail-tab${railTab === 'best' ? ' ws-ref-rail-tab--active' : ''}`}
                onClick={() => setRailTab('best')}
              >
                Best Sellers
              </button>
            )}
            {hasNewArrivals && (
              <button
                type="button"
                role="tab"
                aria-selected={railTab === 'new'}
                className={`ws-ref-rail-tab${railTab === 'new' ? ' ws-ref-rail-tab--active' : ''}`}
                onClick={() => setRailTab('new')}
              >
                New Arrivals
              </button>
            )}
          </div>
        )}
      </div>

      <div ref={trackRef} className="ws-ref-rail-track" role="list">
        {displayedLots.map((product, idx) => {
          const code = getWholesaleProductCode(product);
          const price = getWholesaleProductPrice(product);
          const compareAt = Number(product?.compareAtPrice) > price ? Number(product.compareAtPrice) : null;
          const localizedPrice = price > 0 ? getLocalizedPrice(price, currentCountry, exchangeRates) : null;
          const localizedCompareAt = compareAt ? getLocalizedPrice(compareAt, currentCountry, exchangeRates) : null;
          const tags = Array.isArray(product?.tags) ? product.tags : [];
          const isBestSeller = tags.some((t) => ['top-seller', 'best-seller', 'fast-moving'].includes(t));
          const badge = compareAt
            ? { label: 'Sale', tone: 'sale' }
            : isBestSeller
              ? { label: 'Best Seller', tone: 'best' }
              : product?.isNew
                ? { label: 'New Arrival', tone: 'new' }
                : null;
          const baseSubtitle = product?.fabric || product?.subcategory || 'Wholesale';
          const subtitle = code ? `${code} · ${baseSubtitle}` : baseSubtitle;
          const moqLabel = getWholesaleMoqLabel(product);
          const whatsappUrl = getProductWhatsAppUrl({
            title: product?.title || code || 'Wholesale Lot',
            code,
            moq: moqLabel,
          });
          const rawImg = product?.cover || product?.images?.[0] || '';
          const imgSrc = rawImg && rawImg.startsWith('http')
            ? getOptimizedImageUrl(rawImg, 720)
            : rawImg;
          const alt = buildWholesaleAltText(product);
          return (
            <article
              key={code || idx}
              role="listitem"
              className="ws-ref-card"
              onClick={() => onSelectLot(product, displayedLots, idx, id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectLot(product, displayedLots, idx, id);
                }
              }}
              tabIndex={0}
            >
              {badge && (
                <span className={`ws-ref-card__badge ws-ref-card__badge--${badge.tone}`}>
                  {badge.label}
                </span>
              )}

              <div className="ws-ref-card__media">
                {imgSrc ? (
                  <img
                    src={imgSrc}
                    alt={alt}
                    width={420}
                    height={520}
                    loading={id === 'saree' && idx < 4 ? 'eager' : 'lazy'}
                    className="ws-ref-card__img"
                  />
                ) : (
                  <span className="ws-edge-preview-small">Image unavailable</span>
                )}
              </div>

              <div className="ws-ref-card__footer">
                <div className="ws-ref-card__info">
                  <span className="ws-ref-card__eyebrow">{subtitle}</span>
                  <h3 className="ws-ref-card__title">{product.title}</h3>
                  {localizedPrice && (
                    <>
                      <p className="ws-ref-card__price">
                        <span>{localizedPrice.formatted}</span>
                        {localizedCompareAt && (
                          <s className="ws-ref-card__compare">{localizedCompareAt.formatted}</s>
                        )}
                      </p>
                      <span className="ws-ref-card__tax-note">Excluding GST &amp; shipping</span>
                    </>
                  )}
                  {moqLabel && (
                    <span className="ws-ref-card__moq">{moqLabel}</span>
                  )}
                </div>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ws-ref-card__action"
                  aria-label={`Enquire about ${product.title} on WhatsApp`}
                  title="Enquire on WhatsApp"
                  onClick={(e) => {
                    e.stopPropagation();
                    trackWhatsAppClick({
                      source: 'wholesale_card_enquiry',
                      sku: code || undefined,
                      label: product?.title || undefined,
                    });
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <WhatsappIcon size={17} aria-hidden="true" />
                </a>
              </div>
            </article>
          );
        })}
      </div>

      <div className="ws-ref-rail-bottom">
        <div className="ws-ref-progress" aria-hidden="true">
          <div
            className="ws-ref-progress__bar"
            style={{
              width: `${progressBar.widthPct}%`,
              left: `${progressBar.leftPct}%`,
            }}
          />
        </div>
        <div className="ws-ref-rail-arrows">
          <button
            type="button"
            className="ws-ref-arrow-btn"
            onClick={() => scrollCarousel(-1)}
            disabled={!canPrev}
            aria-label={`Scroll previous ${title.toLowerCase()}`}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="ws-ref-arrow-btn"
            onClick={() => scrollCarousel(1)}
            disabled={!canNext}
            aria-label={`Scroll next ${title.toLowerCase()}`}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function WholesaleLandingClient({
  latestLots = [],
  featuredLots = [],
  fabricRails = [],
  rateMatrix = [],
  summary = {},
  total = 0,
  reviews = [],
}) {
  const [activeStep, setActiveStep] = useState(0);
  const [lightboxState, setLightboxState] = useState({ products: [], index: -1 });
  const { currentCountry, exchangeRates } = useCountryCurrency();

  const activeCurrency = useMemo(
    () => getLocalizedPrice(0, currentCountry, exchangeRates).currency || 'INR',
    [currentCountry, exchangeRates]
  );

  const formatPrice = useCallback(
    (amount) => {
      const num = Number(amount);
      if (!Number.isFinite(num) || num <= 0) return '—';
      return getLocalizedPrice(num, currentCountry, exchangeRates).formatted;
    },
    [currentCountry, exchangeRates]
  );

  const landingWaUrl = useMemo(() => getLandingWhatsAppUrl(), []);

  // Deduplicated live lots for the peeking horizontal carousel
  const carouselLots = useMemo(() => {
    const seen = new Set();
    const out = [];
    const pushAll = (arr) => {
      if (!Array.isArray(arr)) return;
      for (const item of arr) {
        const key = getWholesaleProductCode(item) || String(item?.id || '');
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(item);
      }
    };
    pushAll(latestLots);
    pushAll(featuredLots);
    for (const rail of fabricRails || []) {
      pushAll(rail?.items || rail?.products);
    }
    return out;
  }, [latestLots, featuredLots, fabricRails]);

  const heroProduct = carouselLots[0] || null;
  const heroRawImg = heroProduct?.cover || heroProduct?.images?.[0] || '/reseller_premium_catalog_display.webp';
  const heroImgUrl = heroRawImg.startsWith('http')
    ? getOptimizedImageUrl(heroRawImg, 960)
    : heroRawImg;
  const heroImgAlt = heroProduct
    ? `${buildWholesaleAltText(heroProduct)} – Hero view`
    : 'Weave 365 Varanasi Banarasi wholesale saree collection';

  const heroMatrixRows = useMemo(() => {
    if (!Array.isArray(rateMatrix) || rateMatrix.length === 0) return [];
    return rateMatrix.slice(0, 3);
  }, [rateMatrix]);

  // Live product details strictly when a real DB lot exists (zero fabricated numbers)
  const liveCode = heroProduct ? getWholesaleProductCode(heroProduct) : '';
  const livePrice = heroProduct ? getWholesaleProductPrice(heroProduct) : 0;
  const liveMoq = heroProduct ? getWholesaleMoqLabel(heroProduct) : '';
  const liveImgRaw = heroProduct?.cover || heroProduct?.images?.[0] || '';
  const liveImgUrl = liveImgRaw && liveImgRaw.startsWith('http')
    ? getOptimizedImageUrl(liveImgRaw, 800)
    : liveImgRaw;

  const liveLotCount = Number(summary?.totalLots) > 0
    ? Number(summary.totalLots)
    : (Number(total) > 0 ? Number(total) : 0);

  const livePriceBand = useMemo(() => {
    const min = Number(summary?.minPrice);
    const max = Number(summary?.maxPrice);
    if (Number.isFinite(min) && min > 0 && Number.isFinite(max) && max > 0) {
      return min === max
        ? `${formatPrice(min)} / pc`
        : `${formatPrice(min)} – ${formatPrice(max)} / pc`;
    }
    return null;
  }, [summary?.minPrice, summary?.maxPrice, formatPrice]);

  const liveDistinctFabrics = Number(summary?.distinctFabrics) > 0
    ? Number(summary.distinctFabrics)
    : null;

  const categoryRails = useMemo(() => {
    const buckets = new Map(WHOLESALE_CATEGORY_RAILS.map((cfg) => [cfg.id, []]));
    for (const product of carouselLots) {
      const bucketId = getWholesaleCategoryBucket(product);
      const list = buckets.get(bucketId) || buckets.get('other');
      list.push(product);
    }
    return WHOLESALE_CATEGORY_RAILS
      .map((cfg) => ({ ...cfg, items: buckets.get(cfg.id) || [] }))
      .filter((rail) => rail.items.length > 0);
  }, [carouselLots]);

  const handleLandingWhatsAppClick = useCallback((label) => {
    trackWhatsAppClick({
      source: 'wholesale_landing',
      page_path: '/wholesale',
      label: label || 'WhatsApp Wholesale Desk',
    });
  }, []);

  const handleSelectLot = useCallback((product, productsList, idx, categoryId) => {
    const sku = getWholesaleProductCode(product);
    trackEvent('select_item', {
      item_list_name: `wholesale_landing_${categoryId || 'carousel'}`,
      item_id: sku,
    });
    setLightboxState({ products: productsList, index: idx });
  }, []);

  const steps = WHOLESALE_CONTENT.howItWorks.steps || [];
  const hasLiveLots = liveLotCount > 0 && categoryRails.length > 0;

  return (
    <div className="wholesale-page ws-edge">
      {/* Band 1 — Static Matte Editorial Split Hero with Wholesale Quote Collage */}
      <section className="ws-edge-hero" aria-labelledby="wholesale-hero-title">
        <div className="ws-edge-container">
          <div className="ws-edge-hero__grid">
            <div className="ws-edge-hero__copy">
              <h1 id="wholesale-hero-title" className="ws-edge-hero__title">
                Wholesale Banarasi Sarees
                <span className="ws-edge-hero__title-break">Direct from Varanasi.</span>
              </h1>
              <p className="ws-edge-hero__desc">{WHOLESALE_CONTENT.hero.subtitle}</p>
              <div className="ws-edge-hero__actions">
                <Link
                  href={WHOLESALE_CONTENT.hero.primaryCta.href}
                  className="ws-hero-btn-primary"
                >
                  {WHOLESALE_CONTENT.hero.primaryCta.label}
                </Link>
                <a
                  href={landingWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ws-hero-btn-secondary"
                  onClick={() => handleLandingWhatsAppClick('Hero WhatsApp Desk')}
                >
                  {WHOLESALE_CONTENT.hero.secondaryCta.label}
                </a>
              </div>
            </div>

            <div
              className="ws-hc"
              role="region"
              aria-label="Live wholesale rate summary and trade highlights"
            >
              <div className="ws-hc-backdrop" aria-hidden="true" />
              <div className="ws-hc-corner" aria-hidden="true" />

              <div className="ws-hc-rail" aria-hidden="true">
                <span className="ws-hc-tile">
                  <strong className="ws-hc-tile__val">{`${BUSINESS_FACTS.qualityControl.checkpoints}-Pt`}</strong>
                  <span className="ws-hc-tile__lbl">QC</span>
                </span>
                <span className="ws-hc-tile">
                  <strong className="ws-hc-tile__val">GST</strong>
                  <span className="ws-hc-tile__lbl">Invoice</span>
                </span>
                <span className="ws-hc-tile">
                  <strong className="ws-hc-tile__val">IEC</strong>
                  <span className="ws-hc-tile__lbl">Export</span>
                </span>
                <span className="ws-hc-tile">
                  <strong className="ws-hc-tile__val">4–5</strong>
                  <span className="ws-hc-tile__lbl">Trial</span>
                </span>
              </div>

              <div className="ws-hc-note">
                <p>Mix fabrics in a {BUSINESS_FACTS.moq.starterTrialPack} starter pack at real wholesale rates.</p>
                <p>Formal GST invoice included with every order.</p>
              </div>

              <div className="ws-hc-card">
                <div className="ws-hc-card__head">
                  <span className="ws-hc-card__eyebrow">
                    {BUSINESS_FACTS.address.addressLocality} Wholesale Rate Desk
                  </span>
                  <span className="ws-hc-card__currency">{activeCurrency}</span>
                </div>

                <div className="ws-hc-status">
                  <span className="ws-hc-status__left">
                    <Layers size={13} />
                    <span>
                      {liveLotCount > 0 ? `${liveLotCount} ready designs` : 'Ready stock sets'}
                    </span>
                  </span>
                  <span className="ws-hc-status__right">
                    {BUSINESS_FACTS.fulfillment.handlingLabel}
                  </span>
                </div>

                {heroMatrixRows.length > 0 ? (
                  <dl className="ws-hc-rows">
                    {heroMatrixRows.map((row) => {
                      const rowPrice = row.minPrice && row.maxPrice
                        ? (row.minPrice === row.maxPrice
                          ? formatPrice(row.minPrice)
                          : `${formatPrice(row.minPrice)} – ${formatPrice(row.maxPrice)}`)
                        : '—';
                      return (
                        <div key={`${row.fabric}-${row.weave}`} className="ws-hc-row">
                          <dt>{row.fabric}</dt>
                          <dd>{rowPrice}</dd>
                        </div>
                      );
                    })}
                  </dl>
                ) : (
                  <dl className="ws-hc-rows">
                    {livePriceBand && (
                      <div className="ws-hc-row">
                        <dt>Live Rate Band</dt>
                        <dd>{livePriceBand}</dd>
                      </div>
                    )}
                    <div className="ws-hc-row">
                      <dt>Starter Trial Pack</dt>
                      <dd>{BUSINESS_FACTS.moq.starterTrialPack}</dd>
                    </div>
                    <div className="ws-hc-row">
                      <dt>Custom Weaving</dt>
                      <dd>{`${BUSINESS_FACTS.moq.customWeaving} pcs / design`}</dd>
                    </div>
                  </dl>
                )}

                <p className="ws-hc-card__foot">
                  <span><Check size={13} /> {BUSINESS_FACTS.qualityControl.checkpoints}-Point QC</span>
                  <span><Check size={13} /> HSN {BUSINESS_FACTS.fulfillment.hsCodes.join(' / ')}</span>
                </p>
              </div>
            </div>
          </div>

          {/* 3-column wholesale quick-action strip */}
          <div className="ws-hero-strip" aria-label="Wholesale quick links">
            <div className="ws-hero-strip__item">
              <div className="ws-hero-strip__heading">
                <Layers size={18} />
                <span>Ready Stock Sets</span>
              </div>
              <a
                href={hasLiveLots ? '#wholesale-live-lots' : '/wholesale/products'}
                className="ws-hero-strip__btn"
              >
                {hasLiveLots
                  ? `View ${liveLotCount} Live Lots`
                  : 'Open Catalog'}
              </a>
            </div>

            <div className="ws-hero-strip__item">
              <div className="ws-hero-strip__heading">
                <FileCheck2 size={18} />
                <span>{`${activeCurrency} Rate Sheet`}</span>
              </div>
              <a
                href={Array.isArray(rateMatrix) && rateMatrix.length > 0 ? '#wholesale-rate-sheet' : '/wholesale/products'}
                className="ws-hero-strip__btn"
              >
                {Array.isArray(rateMatrix) && rateMatrix.length > 0 ? 'View Rate Sheet' : 'Browse Catalog'}
              </a>
            </div>

            <div className="ws-hero-strip__item">
              <div className="ws-hero-strip__heading">
                <ShieldCheck size={18} />
                <span>Custom &amp; Export</span>
              </div>
              <a
                href={landingWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ws-hero-strip__btn"
                onClick={() => handleLandingWhatsAppClick('Hero Strip WhatsApp')}
              >
                WhatsApp Inquiry
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Band 2 — Interactive 4-Step Vertical Timeline (single clean surface, no nested cards) */}
      <section
        id="how-wholesale-works"
        className="ws-edge-band"
        aria-labelledby="ws-edge-steps-title"
      >
        <div className="ws-edge-container">
          <div className="ws-edge-band__header ws-edge-band__header--center">
            <h2 id="ws-edge-steps-title" className="ws-edge-h2">
              {WHOLESALE_CONTENT.howItWorks.title}
            </h2>
            <p className="ws-edge-subtitle">
              {WHOLESALE_CONTENT.howItWorks.subtitle}
            </p>
          </div>

          <div className="ws-edge-stepper-layout">
            {/* Left — 1–4 Vertical Timeline */}
            <div className="ws-edge-stepper" role="tablist" aria-label="Wholesale ordering steps">
              {steps.map((step, idx) => {
                const isActive = idx === activeStep;
                const isLast = idx === steps.length - 1;
                return (
                  <button
                    key={step.step}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`ws-edge-step${isActive ? ' ws-edge-step--active' : ''}`}
                    onClick={() => setActiveStep(idx)}
                  >
                    <span className="ws-edge-step__rail" aria-hidden="true">
                      <span className="ws-edge-step__dot">{idx + 1}</span>
                      {!isLast && <span className="ws-edge-step__line" />}
                    </span>
                    <span className="ws-edge-step__body">
                      <span className="ws-edge-step__title">{step.title}</span>
                      <span className="ws-edge-step__desc">{step.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Right — Flat card matching all other section cards (no header/footer chrome) */}
            <div
              className={`ws-edge-square-card${activeStep === 0 && heroProduct ? ' ws-edge-square-card--media' : ''}`}
              role="tabpanel"
              aria-live="polite"
            >
              {activeStep === 0 && (
                heroProduct ? (
                  <div className="ws-edge-preview-body--split">
                    {liveImgUrl && (
                      <div className="ws-edge-preview-photo-wrap">
                        <img
                          src={liveImgUrl}
                          alt={`${buildWholesaleAltText(heroProduct)} – Design preview`}
                          width={800}
                          height={800}
                          loading="lazy"
                          className="ws-edge-preview-photo"
                        />
                      </div>
                    )}
                    <div className="ws-edge-preview-meta">
                      {liveMoq && (
                        <p className="ws-edge-moq-text">
                          {liveMoq.replace(/\s*\([^)]*\)/g, '').trim()}
                        </p>
                      )}
                      <p className="ws-edge-preview-title">{heroProduct.title}</p>
                      {livePrice > 0 && (
                        <p className="ws-edge-preview-price">
                          {formatPrice(livePrice)} <span>/ pc wholesale</span>
                        </p>
                      )}
                      <p className="ws-edge-preview-small">
                        {liveCode ? `Code ${liveCode}` : ''}
                        {liveCode && heroProduct.fabric ? ' · ' : ''}
                        {heroProduct.fabric || ''}
                      </p>
                    </div>
                  </div>
                ) : (
                  <dl className="ws-edge-fact-list">
                    <div className="ws-edge-fact-row">
                      <dt>Starter Trial Pack</dt>
                      <dd>{BUSINESS_FACTS.moq.starterTrialPack}</dd>
                    </div>
                    <div className="ws-edge-fact-row">
                      <dt>Custom Weaving MOQ</dt>
                      <dd>{BUSINESS_FACTS.moq.customWeaving} pcs / design</dd>
                    </div>
                    <div className="ws-edge-fact-row">
                      <dt>Origin</dt>
                      <dd>{BUSINESS_FACTS.address.addressLocality}, {BUSINESS_FACTS.address.addressRegion}</dd>
                    </div>
                  </dl>
                )
              )}

              {activeStep === 1 && (
                <>
                  <dl className="ws-edge-fact-list">
                    <div className="ws-edge-fact-row">
                      <dt>WhatsApp Desk</dt>
                      <dd>{BUSINESS_FACTS.contact.phone}</dd>
                    </div>
                    <div className="ws-edge-fact-row">
                      <dt>Desk Hours</dt>
                      <dd>{BUSINESS_FACTS.openingHoursLabel}</dd>
                    </div>
                    <div className="ws-edge-fact-row">
                      <dt>Languages</dt>
                      <dd>{BUSINESS_FACTS.contact.availableLanguages.join(', ')}</dd>
                    </div>
                    {liveCode && (
                      <div className="ws-edge-fact-row">
                        <dt>Direct Product Link</dt>
                        <dd>?item={liveCode}</dd>
                      </div>
                    )}
                  </dl>
                  <span className="ws-edge-inline-status ws-edge-inline-status--green">
                    <MessageCircle size={15} />
                    Prefilled with product code &amp; MOQ
                  </span>
                </>
              )}

              {activeStep === 2 && (
                <dl className="ws-edge-fact-list">
                  <div className="ws-edge-fact-row">
                    <dt>Legal Entity</dt>
                    <dd>{BUSINESS_FACTS.legalName}</dd>
                  </div>
                  <div className="ws-edge-fact-row">
                    <dt>GSTIN</dt>
                    <dd>{BUSINESS_FACTS.gstin}</dd>
                  </div>
                  <div className="ws-edge-fact-row">
                    <dt>IEC</dt>
                    <dd>{BUSINESS_FACTS.iec}</dd>
                  </div>
                  <div className="ws-edge-fact-row">
                    <dt>HSN Codes</dt>
                    <dd>{BUSINESS_FACTS.fulfillment.hsCodes.join(', ')}</dd>
                  </div>
                  <div className="ws-edge-fact-row">
                    <dt>Accepted Payments</dt>
                    <dd>{BUSINESS_FACTS.payments.paymentAccepted}</dd>
                  </div>
                </dl>
              )}

              {activeStep === 3 && (
                <>
                  <ul className="ws-edge-check-list">
                    {QC_CHECKS.map((item) => (
                      <li key={item} className="ws-edge-check-row">
                        <span className="ws-edge-check-icon"><Check size={13} /></span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="ws-edge-preview-small ws-edge-preview-small--spaced">
                    Handling SLA: {BUSINESS_FACTS.fulfillment.handlingLabel} &middot; {BUSINESS_FACTS.fulfillment.domesticTransitLabel}
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Band 3 — Category Product Rails (Sarees first, then Suits, etc.; empty categories hidden) */}
      <section
        id="wholesale-live-lots"
        className="ws-edge-band"
        aria-label="Wholesale product categories"
      >
        <div className="ws-edge-container">
          {hasLiveLots ? (
            <div className="ws-ref-rails-stack">
              {categoryRails.map((rail) => (
                <WholesaleCategoryRail
                  key={rail.id}
                  id={rail.id}
                  title={rail.title}
                  items={rail.items}
                  onSelectLot={handleSelectLot}
                  currentCountry={currentCountry}
                  exchangeRates={exchangeRates}
                />
              ))}
            </div>
          ) : (
            <div className="ws-empty-state">
              <h3 className="ws-empty-state__title">{WHOLESALE_CONTENT.catalog.emptyTitle}</h3>
              <p className="ws-empty-state__desc">
                New wholesale designs from our {BUSINESS_FACTS.address.addressLocality} weaving clusters are being cataloged now. Message our desk on WhatsApp for today&apos;s stock sheet.
              </p>
              <a
                href={landingWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ws-edge-pill-btn"
                onClick={() => handleLandingWhatsAppClick('Empty State WhatsApp Desk')}
              >
                <MessageCircle size={17} />
                <span>{WHOLESALE_CONTENT.catalog.emptyCta}</span>
              </a>
            </div>
          )}
        </div>
      </section>

      {/* Band 4 — Alternating 50/50 Showcase Stack (single flat cards, hairline rows only) */}
      <section className="ws-edge-band" aria-labelledby="ws-edge-confidence-title">
        <div className="ws-edge-container">
          <div className="ws-edge-band__header ws-edge-band__header--center">
            <h2 id="ws-edge-confidence-title" className="ws-edge-h2">
              Source with confidence
            </h2>
            <p className="ws-edge-subtitle">
              Verified trade details for boutiques, showrooms, and exporters ordering from {BUSINESS_FACTS.address.addressLocality}.
            </p>
          </div>

          <div className="ws-edge-splits">
            {/* Row 1: Text Left / Flat Fact Card Right */}
            <div className="ws-edge-split">
              <div className="ws-edge-split__text">
                <h3 className="ws-edge-h3">Transparent rates &amp; clear MOQs</h3>
                <p className="ws-edge-body">
                  Every design displays real {activeCurrency} wholesale pricing upfront—open any card to check its exact set size and MOQ. Start with a {BUSINESS_FACTS.moq.starterTrialPack} trial pack or place {BUSINESS_FACTS.moq.customWeaving}-piece custom loom orders.
                </p>
              </div>
              <div className="ws-edge-split__visual">
                <div className="ws-edge-square-card">
                  <div className="ws-edge-square-card__head">
                    <Layers size={18} />
                    <span>Wholesale Order Tiers</span>
                  </div>
                  <dl className="ws-edge-fact-list">
                    {liveLotCount > 0 && (
                      <div className="ws-edge-fact-row">
                        <dt>Active Ready Designs</dt>
                        <dd>{liveLotCount}</dd>
                      </div>
                    )}
                    {livePriceBand && (
                      <div className="ws-edge-fact-row">
                        <dt>Current {activeCurrency} Rate Band</dt>
                        <dd>{livePriceBand}</dd>
                      </div>
                    )}
                    {liveDistinctFabrics && (
                      <div className="ws-edge-fact-row">
                        <dt>Distinct Fabrics Listed</dt>
                        <dd>{liveDistinctFabrics}</dd>
                      </div>
                    )}
                    <div className="ws-edge-fact-row">
                      <dt>Starter Trial Pack</dt>
                      <dd>{BUSINESS_FACTS.moq.starterTrialPack}</dd>
                    </div>
                    <div className="ws-edge-fact-row">
                      <dt>Custom Weaving</dt>
                      <dd>{BUSINESS_FACTS.moq.customWeaving} pcs / design</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>

            {/* Row 2: Flat Fact Card Left / Text Right */}
            <div className="ws-edge-split ws-edge-split--reverse">
              <div className="ws-edge-split__text">
                <h3 className="ws-edge-h3">{`${BUSINESS_FACTS.qualityControl.checkpoints}-point quality inspection`}</h3>
                <p className="ws-edge-body">
                  Every piece undergoes our {BUSINESS_FACTS.qualityControl.label} at our {BUSINESS_FACTS.address.addressLocality} facility before packing and dispatch.
                </p>
              </div>
              <div className="ws-edge-split__visual">
                <div className="ws-edge-square-card">
                  <div className="ws-edge-square-card__head">
                    <ShieldCheck size={18} />
                    <span>{`${BUSINESS_FACTS.qualityControl.checkpoints}-Point QC Checklist`}</span>
                  </div>
                  <ul className="ws-edge-check-list">
                    {QC_CHECKS.map((item) => (
                      <li key={item} className="ws-edge-check-row">
                        <span className="ws-edge-check-icon"><Check size={13} /></span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Row 3: Text Left / Flat Fact Card Right */}
            <div className="ws-edge-split">
              <div className="ws-edge-split__text">
                <h3 className="ws-edge-h3">GST invoicing &amp; dispatch</h3>
                <p className="ws-edge-body">
                  Domestic orders are billed under {BUSINESS_FACTS.legalName} with HSN codes {BUSINESS_FACTS.fulfillment.hsCodes.join(', ')}. International shipments carry commercial invoice and packing list under IEC {BUSINESS_FACTS.iec}.
                </p>
              </div>
              <div className="ws-edge-split__visual">
                <div className="ws-edge-square-card">
                  <div className="ws-edge-square-card__head">
                    <Truck size={18} />
                    <span>Billing &amp; Fulfillment Facts</span>
                  </div>
                  <dl className="ws-edge-fact-list">
                    <div className="ws-edge-fact-row">
                      <dt>Dispatch Handling</dt>
                      <dd>{BUSINESS_FACTS.fulfillment.handlingLabel}</dd>
                    </div>
                    <div className="ws-edge-fact-row">
                      <dt>India Transit</dt>
                      <dd>{BUSINESS_FACTS.fulfillment.domesticTransitLabel}</dd>
                    </div>
                    <div className="ws-edge-fact-row">
                      <dt>Domestic Couriers</dt>
                      <dd>{BUSINESS_FACTS.fulfillment.domesticCouriers.join(', ')}</dd>
                    </div>
                    <div className="ws-edge-fact-row">
                      <dt>Export Transit</dt>
                      <dd>{BUSINESS_FACTS.fulfillment.internationalTransitLabel}</dd>
                    </div>
                    <div className="ws-edge-fact-row">
                      <dt>Export Couriers</dt>
                      <dd>{BUSINESS_FACTS.fulfillment.internationalCouriers.join(', ')}</dd>
                    </div>
                    <div className="ws-edge-fact-row">
                      <dt>Currencies</dt>
                      <dd>{BUSINESS_FACTS.payments.currenciesAccepted}</dd>
                    </div>
                  </dl>
                  <p className="ws-edge-card-meta">
                    <FileCheck2 size={14} />
                    <span>GSTIN: {BUSINESS_FACTS.gstin} &middot; IEC: {BUSINESS_FACTS.iec}</span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band 4.5 — Live HTML Wholesale Rate & Spec Matrix (AEO/GEO, strictly DB-backed) */}
      {Array.isArray(rateMatrix) && rateMatrix.length > 0 && (() => {
        const showLengthCol = rateMatrix.some((row) => Boolean(String(row?.length || '').trim()));
        return (
          <section
            id="wholesale-rate-sheet"
            className="ws-edge-band"
            aria-labelledby="ws-edge-rate-title"
          >
            <div className="ws-edge-container">
              <div className="ws-edge-band__header ws-edge-band__header--center">
                <h2 id="ws-edge-rate-title" className="ws-edge-h2">
                  Wholesale rate &amp; spec sheet
                </h2>
                <p className="ws-edge-subtitle">
                  {livePriceBand
                    ? `Active ${BUSINESS_FACTS.address.addressLocality} wholesale designs currently price at ${livePriceBand} across ${liveLotCount} ready ${liveLotCount === 1 ? 'design' : 'designs'}${liveDistinctFabrics ? ` and ${liveDistinctFabrics} ${liveDistinctFabrics === 1 ? 'fabric' : 'fabrics'}` : ''}, billed with formal GST invoices under HSN ${BUSINESS_FACTS.fulfillment.hsCodes.join(' / ')}.`
                    : `Live wholesale rates, weights, and set MOQs pulled directly from our active ${BUSINESS_FACTS.address.addressLocality} inventory.`}
                </p>
              </div>

              <div className="ws-rate-table-wrap">
                <table className="ws-rate-table">
                  <thead>
                    <tr>
                      <th scope="col">Fabric</th>
                      <th scope="col">Weave / Grade</th>
                      <th scope="col">Ready Sets</th>
                      <th scope="col">Wholesale Rate ({activeCurrency})</th>
                      <th scope="col">Set Weight</th>
                      {showLengthCol && <th scope="col">Length</th>}
                      <th scope="col">MOQ / Set</th>
                      <th scope="col">HSN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rateMatrix.map((row) => {
                      const priceText = row.minPrice && row.maxPrice
                        ? (row.minPrice === row.maxPrice
                          ? `${formatPrice(row.minPrice)}${row.unit ? ` ${row.unit}` : ''}`
                          : `${formatPrice(row.minPrice)} – ${formatPrice(row.maxPrice)}${row.unit ? ` ${row.unit}` : ''}`)
                        : '—';
                      const formatWt = (g) => (g >= 1000 ? `${(g / 1000).toFixed(g % 1000 === 0 ? 0 : 1)} kg` : `${g} g`);
                      const weightText = row.minWeightGrams && row.maxWeightGrams
                        ? (row.minWeightGrams === row.maxWeightGrams
                          ? formatWt(row.minWeightGrams)
                          : `${formatWt(row.minWeightGrams)} – ${formatWt(row.maxWeightGrams)}`)
                        : '—';
                      const moqText = row.moqOptions && row.moqOptions.length > 0
                        ? row.moqOptions.join(', ')
                        : BUSINESS_FACTS.moq.starterTrialPack;

                      return (
                        <tr key={`${row.fabric}-${row.weave}`}>
                          <td><strong>{row.fabric}</strong></td>
                          <td>{row.weave}</td>
                          <td>{row.lotCount}</td>
                          <td>{priceText}</td>
                          <td>{weightText}</td>
                          {showLengthCol && <td>{row.length || '—'}</td>}
                          <td>{moqText}</td>
                          <td>{BUSINESS_FACTS.fulfillment.hsCodes.join(' / ')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="ws-rate-table-note">
                GST &amp; billing note: Domestic INR textile orders are billed at 5% GST under HSN {BUSINESS_FACTS.fulfillment.hsCodes.join(' / ')} (exports are zero-rated). Confirm the exact GST rate on your formal invoice under {BUSINESS_FACTS.legalName} (GSTIN: {BUSINESS_FACTS.gstin}).
              </p>
            </div>
          </section>
        );
      })()}

      {/* Band 4.75 — Verified Wholesale Buyer Reviews (only renders real Supabase approved rows) */}
      {Array.isArray(reviews) && reviews.length > 0 && (
        <section
          id="wholesale-reviews"
          className="ws-edge-band"
          aria-labelledby="ws-edge-reviews-title"
        >
          <div className="ws-edge-container">
            <div className="ws-edge-band__header ws-edge-band__header--center">
              <h2 id="ws-edge-reviews-title" className="ws-edge-h2">
                Verified buyer reviews
              </h2>
              <p className="ws-edge-subtitle">
                Approved feedback from boutique owners, retailers, and wholesale partners ordering with {BUSINESS_FACTS.brandName}.
              </p>
            </div>

            <div className="ws-reviews-grid">
              {reviews.map((rev) => {
                const location = [rev.city, rev.state].filter(Boolean).join(', ');
                const metaParts = [rev.businessName, location].filter(Boolean).join(' · ');
                const stars = '★'.repeat(rev.rating) + '☆'.repeat(Math.max(0, 5 - rev.rating));
                return (
                  <article key={rev.id} className="ws-review-card">
                    <div className="ws-review-card__top">
                      <span className="ws-review-card__stars" aria-label={`${rev.rating} out of 5 stars`}>
                        {stars}
                      </span>
                      <span className="ws-review-card__tag">
                        {rev.highlightTag || rev.buyerType}
                      </span>
                    </div>
                    {rev.title && <h3 className="ws-review-card__title">{rev.title}</h3>}
                    <p className="ws-review-card__quote">&ldquo;{rev.comment}&rdquo;</p>
                    <p className="ws-review-card__author">
                      {rev.reviewerName}
                      {metaParts ? <span> &mdash; {metaParts}</span> : null}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Band 4.9 — Varanasi Wholesale Desk Trust Card */}
      <section
        id="varanasi-wholesale-desk"
        className="ws-edge-band"
        aria-labelledby="ws-edge-desk-title"
      >
        <div className="ws-edge-container">
          <div className="ws-desk-card">
            <div className="ws-desk-card__intro">
              <h2 id="ws-edge-desk-title" className="ws-edge-h2">
                Varanasi Wholesale Desk
              </h2>
              <p className="ws-edge-body">
                Visit our Chowk hub for in-person sample reviews or message our wholesale team directly on WhatsApp for today&apos;s ready stock, video checks, and export quotes.
              </p>
              <div className="ws-desk-card__actions">
                <a
                  href={landingWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ws-edge-pill-btn"
                  onClick={() => handleLandingWhatsAppClick('Varanasi Desk Card WhatsApp')}
                >
                  <MessageCircle size={17} />
                  <span>WhatsApp +{BUSINESS_FACTS.contact.whatsapp}</span>
                </a>
                <a
                  href={`tel:${BUSINESS_FACTS.contact.phone.replace(/-/g, '')}`}
                  className="ws-edge-text-link"
                >
                  Call {BUSINESS_FACTS.contact.phone}
                </a>
              </div>
            </div>

            <dl className="ws-edge-fact-list ws-desk-card__details">
              <div className="ws-edge-fact-row">
                <dt>Address</dt>
                <dd>
                  {BUSINESS_FACTS.address.streetAddress}, {BUSINESS_FACTS.address.addressLocality}, {BUSINESS_FACTS.address.addressRegion} {BUSINESS_FACTS.address.postalCode}
                </dd>
              </div>
              <div className="ws-edge-fact-row">
                <dt>Hours</dt>
                <dd>{BUSINESS_FACTS.openingHoursLabel}</dd>
              </div>
              <div className="ws-edge-fact-row">
                <dt>Email</dt>
                <dd>
                  <a href={`mailto:${BUSINESS_FACTS.contact.salesEmail}`}>
                    {BUSINESS_FACTS.contact.salesEmail}
                  </a>
                </dd>
              </div>
              <div className="ws-edge-fact-row">
                <dt>Legal Entity</dt>
                <dd>{BUSINESS_FACTS.legalName} &middot; GSTIN {BUSINESS_FACTS.gstin}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Band 5 — Hairline-Divided FAQ Accordion (NO FAQPage JSON-LD) */}
      <section
        id="wholesale-faq"
        className="ws-edge-band"
        aria-labelledby="ws-edge-faq-title"
      >
        <div className="ws-edge-container">
          <div className="ws-edge-band__header ws-edge-band__header--center">
            <h2 id="ws-edge-faq-title" className="ws-edge-h2">
              Questions, answered
            </h2>
          </div>

          <div className="ws-edge-faq-list">
            {WHOLESALE_CONTENT.faqs.items.map((item, idx) => (
              <details key={item.question} className="ws-edge-faq-item" open={idx === 0}>
                <summary className="ws-edge-faq-summary">
                  <span>{item.question}</span>
                  <Plus size={20} className="ws-edge-faq-plus" />
                </summary>
                <p className="ws-edge-faq-answer">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Band 6 — Centered Bottom Conversion CTA over soft bottom radial wash */}
      <section className="ws-edge-bottom-cta" aria-labelledby="ws-edge-final-title">
        <div className="ws-edge-container ws-edge-bottom-cta__inner">
          <img
            src={BUSINESS_FACTS.brandMedia.logo.path}
            alt={BUSINESS_FACTS.brandName}
            width={168}
            height={31}
            loading="lazy"
            className="ws-edge-bottom-cta__logo"
          />
          <h2 id="ws-edge-final-title" className="ws-edge-h2 ws-edge-bottom-cta__title">
            {WHOLESALE_CONTENT.finalCta.title}
          </h2>
          <p className="ws-edge-subtitle">
            {WHOLESALE_CONTENT.finalCta.description}
          </p>
          <div className="ws-edge-bottom-cta__actions">
            <Link
              href={WHOLESALE_CONTENT.finalCta.primaryHref}
              className="ws-edge-pill-btn"
            >
              <ShoppingBag size={17} />
              <span>{WHOLESALE_CONTENT.finalCta.primaryLabel}</span>
            </Link>
            <a
              href={landingWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ws-edge-text-link"
              onClick={() => handleLandingWhatsAppClick('Bottom CTA WhatsApp Desk')}
            >
              <MessageCircle size={16} />
              <span>{WHOLESALE_CONTENT.finalCta.secondaryLabel}</span>
            </a>
          </div>
        </div>
      </section>

      {/* Band 7 — Dark Charcoal Compliance & Cross-Link Footnote Strip */}
      <aside className="ws-edge-footnote" aria-label="Wholesale terms and related pages">
        <div className="ws-edge-container ws-edge-footnote__inner">
          <p className="ws-edge-footnote__text">
            Billed by {BUSINESS_FACTS.legalName} &middot; {BUSINESS_FACTS.address.streetAddress}, {BUSINESS_FACTS.address.addressLocality} {BUSINESS_FACTS.address.postalCode} &middot; GSTIN {BUSINESS_FACTS.gstin} &middot; IEC {BUSINESS_FACTS.iec}
          </p>
          <nav className="ws-edge-footnote__links" aria-label="Related Weave 365 pages">
            <Link href="/wholesale-banarasi-sarees">Manufacturer &amp; Export</Link>
            <Link href="/sarees">Single-Piece Sarees</Link>
            <Link href="/blog/category/wholesale-guides">Wholesale Guides</Link>
          </nav>
        </div>
      </aside>

      {/* Fullscreen Lightbox */}
      <WholesaleLightbox
        products={lightboxState.products}
        activeIndex={lightboxState.index}
        onChangeIndex={(nextIdx) => setLightboxState((prev) => ({ ...prev, index: nextIdx }))}
        onClose={() => setLightboxState({ products: [], index: -1 })}
        syncUrl={false}
        pagePath="/wholesale"
      />
    </div>
  );
}
