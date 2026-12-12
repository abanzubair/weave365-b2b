'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../styles/customerSegmentation.css';
import { AppLink } from './AppLink.jsx';
import { ArrowLeft, ArrowRight, ArrowUpRight } from './icons.jsx';

const SEGMENT_R2_BASE = 'https://assets.weave365.com/assets/how%20you%20buy%20from%20us';

/**
 * Business model cards for the "How Do You Buy From Us?" section.
 */
const SEGMENTS = [
  {
    id: 'wholesale_bulk',
    eyebrow: 'Wholesale & Bulk · Primary B2B',
    title: 'Wholesale & Bulk',
    headline: 'Direct volume sourcing with tiered pricing and flexible MOQs.',
    ctaText: 'Inquire Bulk Sourcing',
    route: 'bulk-inquiry',
    href: '/bulk-inquiry',
    highlight: true,
    imageUrl: `${SEGMENT_R2_BASE}/Folded_sarees_on_wooden_counter.avif`,
    imageAlt: 'Folded stacks of luxury Banarasi silk sarees prepared for wholesale bulk dispatch',
    toneClass: 'tone-obsidian',
  },
  {
    id: 'retail_boutique',
    eyebrow: 'Boutique & Retail Store',
    title: 'Boutique & Retail Store',
    headline: 'High-margin Banarasi weaves with weaver-direct quality checks.',
    ctaText: 'Browse Boutique Catalog',
    route: 'catalogue',
    href: '/catalogue',
    highlight: false,
    imageUrl: `${SEGMENT_R2_BASE}/Silk_sarees_draped_on_rail.avif`,
    imageAlt: 'Curated Banarasi handloom sarees displayed in a refined boutique showroom',
    toneClass: 'tone-charcoal',
  },
  {
    id: 'own_website',
    eyebrow: 'Website & Dropshipping',
    title: 'Website & Dropshipping',
    headline: 'Automated inventory sync, unbranded packing, and global dispatch.',
    ctaText: 'Get Fulfilment Support',
    route: 'dropshipping',
    href: '/dropshipping',
    highlight: false,
    imageUrl: `${SEGMENT_R2_BASE}/Black_box_with_silk_saree.avif`,
    imageAlt: 'Unbranded luxury saree parcel packed for global e-commerce dropshipping dispatch',
    toneClass: 'tone-slate',
  },
  {
    id: 'whatsapp_instagram',
    eyebrow: 'WhatsApp & Social Sellers',
    title: 'WhatsApp & Social Sellers',
    headline: 'Zero-inventory reselling with ready-to-share digital catalogues.',
    ctaText: 'Start Reselling',
    route: 'resell-sarees-online',
    href: '/resell-sarees-online',
    highlight: false,
    imageUrl: `${SEGMENT_R2_BASE}/Woman_photographing_saree_at_table.avif`,
    imageAlt: 'Fashion reseller photographing and sharing Banarasi silk saree digital catalogues',
    toneClass: 'tone-umber',
  },
  {
    id: 'private_label',
    eyebrow: 'Custom Loom & Private Label',
    title: 'Custom Loom & Private Label',
    headline: 'Bespoke jacquard motifs, exclusive colors, and brand tagging.',
    ctaText: 'Explore Custom Loom',
    route: 'custom-weaving',
    href: '/custom-weaving',
    highlight: false,
    imageUrl: `${SEGMENT_R2_BASE}/Weaver_working_on_wooden_handloom.avif`,
    imageAlt: 'Master weaver working on intricate zari jacquard Banarasi handloom in Varanasi',
    toneClass: 'tone-indigo',
  },
  {
    id: 'end_customer',
    eyebrow: 'Personal Shopping & Gifting',
    title: 'Personal Shopping & Gifting',
    headline: 'Authentic handloom sarees direct from Varanasi for celebrations.',
    ctaText: 'Shop Collection',
    route: 'catalogue',
    href: '/catalogue',
    highlight: false,
    imageUrl: `${SEGMENT_R2_BASE}/Woman_posing_in_Banarasi_saree.avif`,
    imageAlt: 'Editorial portrait featuring an heirloom Banarasi Katan silk saree',
    imagePosition: '50% 10%',
    toneClass: 'tone-garnet',
  },
];

const clamp = (val, min, max) => Math.min(max, Math.max(min, val));

// Gentle 1.35:1 vertical-to-horizontal scroll ratio & frame-rate-independent damping
const RUNWAY_MULTIPLIER = 1.35;
const SMOOTH_SPEED = 11;

export function CustomerSegmentation({ navigate }) {
  const sectionRef = useRef(null);
  const viewportRef = useRef(null);
  const trackRef = useRef(null);
  const progressBarRef = useRef(null);
  const prevBtnRef = useRef(null);
  const nextBtnRef = useRef(null);

  const travelRef = useRef(0);
  const runwayRef = useRef(0);
  const bufferRef = useRef(0);
  const pendingStepRef = useRef(null);
  const lastSettledIndexRef = useRef(0);

  const [isMounted, setIsMounted] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [hasTravel, setHasTravel] = useState(true);
  const [statusMessage, setStatusMessage] = useState('');
  const [failedImages, setFailedImages] = useState({});

  const trackSegmentClick = useCallback((segment) => {
    if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
      window.gtag('event', 'homepage_segment_selection', {
        segment_id: segment.id,
        event_label: segment.title,
      });
    }
  }, []);

  useEffect(() => {
    setIsMounted(true);
    const section = sectionRef.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!section || !viewport || !track) return undefined;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const shortViewportQuery = window.matchMedia('(max-height: 540px)');

    let rafId = null;
    let settleTimer = null;
    let currentX = 0;
    let targetX = 0;
    let lastTime = 0;
    let initialized = false;

    section.classList.add('is-js-smoothed');

    const isStickyMode = () =>
      !reducedMotionQuery.matches && !shortViewportQuery.matches && travelRef.current > 4;

    const computeTargetFromScroll = () => {
      const travel = travelRef.current;
      const activeRunway = runwayRef.current;
      const buffer = bufferRef.current;
      const totalRunway = activeRunway + buffer * 2;
      if (!isStickyMode() || travel <= 0 || activeRunway <= 0) return 0;
      const rect = section.getBoundingClientRect();
      const scrolled = clamp(-rect.top, 0, totalRunway);
      const activeScrolled = clamp(scrolled - buffer, 0, activeRunway);
      return (activeScrolled / activeRunway) * travel;
    };

    const applyVisualState = (x) => {
      const travel = travelRef.current;
      track.style.transform = `translate3d(${-x.toFixed(2)}px, 0, 0)`;

      const progress = travel > 0 ? clamp(x / travel, 0, 1) : 0;
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${progress})`;
      }

      const nearest = Math.round(progress * (SEGMENTS.length - 1));
      setActiveIndex((prev) => (prev === nearest ? prev : nearest));
      return nearest;
    };

    const measureLayout = () => {
      const travel = Math.max(0, Math.round(track.scrollWidth - viewport.clientWidth));
      const useSticky = !reducedMotionQuery.matches && !shortViewportQuery.matches && travel > 4;
      const buffer = useSticky ? clamp(Math.round(window.innerHeight * 0.18), 120, 200) : 0;
      const activeRunway = useSticky ? Math.round(travel * RUNWAY_MULTIPLIER) : 0;
      const totalRunway = activeRunway + buffer * 2;

      travelRef.current = travel;
      runwayRef.current = activeRunway;
      bufferRef.current = buffer;
      setHasTravel(travel > 4);
      section.style.setProperty('--seg-travel', `${totalRunway}px`);

      if (!useSticky) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        track.style.transform = '';
        currentX = 0;
        targetX = 0;
      } else {
        targetX = computeTargetFromScroll();
        if (!initialized) {
          currentX = targetX;
          initialized = true;
          applyVisualState(currentX);
        }
      }
    };

    const animateFrame = (now) => {
      if (!isStickyMode()) {
        rafId = null;
        return;
      }

      const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60;
      lastTime = now;

      targetX = computeTargetFromScroll();
      const diff = targetX - currentX;

      if (Math.abs(diff) <= 0.15) {
        currentX = targetX;
        applyVisualState(currentX);
        rafId = null;
        lastTime = 0;
        return;
      }

      const alpha = 1 - Math.exp(-SMOOTH_SPEED * dt);
      currentX += diff * alpha;
      applyVisualState(currentX);
      rafId = window.requestAnimationFrame(animateFrame);
    };

    const handleScroll = () => {
      if (!isStickyMode()) {
        const maxScrollLeft = Math.max(1, viewport.scrollWidth - viewport.clientWidth);
        const p = clamp(viewport.scrollLeft / maxScrollLeft, 0, 1);
        if (progressBarRef.current) {
          progressBarRef.current.style.transform = `scaleX(${p})`;
        }
        const approxIdx = Math.round(p * (SEGMENTS.length - 1));
        setActiveIndex((prev) => (prev === approxIdx ? prev : approxIdx));
        return;
      }

      targetX = computeTargetFromScroll();
      if (rafId === null) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(animateFrame);
      }

      const targetNearest =
        travelRef.current > 0
          ? Math.round((targetX / travelRef.current) * (SEGMENTS.length - 1))
          : 0;

      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        if (pendingStepRef.current !== null || targetNearest !== lastSettledIndexRef.current) {
          const announcedIndex = pendingStepRef.current ?? targetNearest;
          lastSettledIndexRef.current = announcedIndex;
          pendingStepRef.current = null;
          setStatusMessage(
            `Showing option ${announcedIndex + 1} of ${SEGMENTS.length}: ${SEGMENTS[announcedIndex].title}`
          );
        }
      }, 160);
    };

    measureLayout();
    handleScroll();

    const resizeObserver = new ResizeObserver(() => {
      measureLayout();
      handleScroll();
    });
    resizeObserver.observe(viewport);
    resizeObserver.observe(track);

    window.addEventListener('scroll', handleScroll, { passive: true });
    viewport.addEventListener('scroll', handleScroll, { passive: true });
    reducedMotionQuery.addEventListener('change', measureLayout);
    shortViewportQuery.addEventListener('change', measureLayout);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        measureLayout();
        handleScroll();
      });
    }

    return () => {
      section.classList.remove('is-js-smoothed');
      resizeObserver.disconnect();
      window.removeEventListener('scroll', handleScroll);
      viewport.removeEventListener('scroll', handleScroll);
      reducedMotionQuery.removeEventListener('change', measureLayout);
      shortViewportQuery.removeEventListener('change', measureLayout);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, []);

  const scrollToCard = useCallback((targetIndex, triggeredByButton) => {
    const clampedIndex = clamp(targetIndex, 0, SEGMENTS.length - 1);
    const section = sectionRef.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!section || !viewport || !track) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shortViewport = window.matchMedia('(max-height: 540px)').matches;
    const travel = travelRef.current;
    const runway = runwayRef.current;

    // Redirect focus before the clicked button becomes disabled at either boundary
    if (triggeredByButton === 'prev' && clampedIndex === 0 && nextBtnRef.current) {
      nextBtnRef.current.focus({ preventScroll: true });
    } else if (
      triggeredByButton === 'next' &&
      clampedIndex === SEGMENTS.length - 1 &&
      prevBtnRef.current
    ) {
      prevBtnRef.current.focus({ preventScroll: true });
    }

    pendingStepRef.current = clampedIndex;

    if (reducedMotion || shortViewport || travel <= 4 || runway <= 0) {
      const cards = track.querySelectorAll('.segment-card');
      const card = cards[clampedIndex];
      if (card) {
        const trackPaddingLeft = parseFloat(window.getComputedStyle(track).paddingLeft) || 0;
        viewport.scrollTo({
          left: Math.max(0, card.offsetLeft - trackPaddingLeft),
          behavior: reducedMotion ? 'auto' : 'smooth',
        });
      }
      return;
    }

    const targetOffset =
      bufferRef.current + Math.round((clampedIndex / (SEGMENTS.length - 1)) * runway);
    const sectionTop = window.scrollY + section.getBoundingClientRect().top;

    window.scrollTo({
      top: sectionTop + targetOffset,
      behavior: 'smooth',
    });
  }, []);

  const cardSlides = useMemo(
    () =>
      SEGMENTS.map((segment, index) => {
        const showImage = Boolean(segment.imageUrl) && !failedImages[segment.id];
        return (
          <article
            key={segment.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${SEGMENTS.length}: ${segment.title}`}
            className={`segment-card ${segment.toneClass} ${
              segment.highlight ? 'highlighted-segment' : ''
            }`}
          >
            <AppLink
              to={segment.route}
              href={segment.href}
              className="segment-card-link"
              navigate={navigate}
              onClick={() => trackSegmentClick(segment)}
              aria-label={`${segment.title} - ${segment.ctaText}`}
            >
              <div className="segment-card-media" aria-hidden="true">
                {showImage ? (
                  <img
                    src={segment.imageUrl}
                    alt={segment.imageAlt}
                    className="segment-card-bg-img"
                    style={
                      segment.imagePosition
                        ? { objectPosition: segment.imagePosition }
                        : undefined
                    }
                    loading="eager"
                    decoding="async"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [segment.id]: true }))
                    }
                  />
                ) : (
                  <div className="segment-card-placeholder" />
                )}
                <div className="segment-card-scrim" />
              </div>

              <div className="segment-card-top">
                <span className="segment-card-eyebrow">{segment.eyebrow}</span>
                <h3 className="segment-card-title">{segment.headline}</h3>
              </div>

              <div className="segment-card-bottom">
                <span className="segment-card-cta-label">{segment.ctaText}</span>
                <span className="segment-card-circle-btn" aria-hidden="true">
                  <ArrowUpRight size={18} strokeWidth={2} />
                </span>
              </div>
            </AppLink>
          </article>
        );
      }),
    [failedImages, navigate, trackSegmentClick]
  );

  const canGoPrev = activeIndex > 0;
  const canGoNext = activeIndex < SEGMENTS.length - 1;

  return (
    <section
      id="customer-segmentation"
      ref={sectionRef}
      className="customer-segmentation-section"
      aria-labelledby="customer-segmentation-heading"
      aria-roledescription="carousel"
    >
      <div className="customer-segmentation-sticky">
        <div className="customer-segmentation-header-wrap">
          <div className="customer-segmentation-header">
            <p className="segmentation-eyebrow">
              DIRECT FROM VARANASI WEAVERS &bull; NO MIDDLEMEN &bull; MOQ 1 PIECE
            </p>
            <h2 id="customer-segmentation-heading" className="segmentation-heading">
              How Do You Buy From Us?
            </h2>
            <p className="segmentation-subtitle">
              Select your business model for tailored pricing, minimum order quantities, and dedicated fulfilment support.
            </p>
          </div>
        </div>

        <div
          ref={viewportRef}
          className="segmentation-viewport"
          role="group"
          aria-label="Buying model cards"
        >
          <div ref={trackRef} className="segmentation-track">
            {cardSlides}
          </div>
        </div>

        {hasTravel && (
          <div className="segmentation-controls-wrap">
            <div className="segmentation-progress-group" aria-hidden="true">
              <span className="segmentation-step-count">
                {String(activeIndex + 1).padStart(2, '0')} / {String(SEGMENTS.length).padStart(2, '0')}
              </span>
              <div className="segmentation-progress-track">
                <div ref={progressBarRef} className="segmentation-progress-fill" />
              </div>
            </div>

            <div className="segmentation-nav-buttons">
              <button
                ref={prevBtnRef}
                type="button"
                className="segmentation-nav-btn"
                onClick={() => scrollToCard(activeIndex - 1, 'prev')}
                disabled={isMounted && !canGoPrev}
                aria-label="Previous buying option"
              >
                <ArrowLeft size={16} strokeWidth={1.9} />
              </button>
              <button
                ref={nextBtnRef}
                type="button"
                className="segmentation-nav-btn"
                onClick={() => scrollToCard(activeIndex + 1, 'next')}
                disabled={isMounted && !canGoNext}
                aria-label="Next buying option"
              >
                <ArrowRight size={16} strokeWidth={1.9} />
              </button>
            </div>
          </div>
        )}

        <p className="segmentation-sr-status" role="status" aria-live="polite">
          {statusMessage}
        </p>
      </div>
    </section>
  );
}
