'use client';

/**
 * @file WholesaleLightbox.jsx
 * @description Lightweight, zero-dependency accessible fullscreen product viewer
 * optimized for Cloudflare Edge Runtime bundle budgets.
 *
 * Features:
 * - `role="dialog"`, `aria-modal="true"`, body scroll lock, focus restore, `Esc` close
 * - Full-bleed crisp image canvas with click/tap zoom toggle (fit ↔ 2x pan/zoom)
 * - Prev/next image arrows + thumbnail strip when multiple images exist
 * - Fast product browsing via `←` / `→` keys, edge buttons, and touch swipe
 * - Slim detail panel (bottom bar on mobile, narrow right panel on desktop)
 * - Primary 1-tap WhatsApp inquiry (`BUSINESS_FACTS.contact.whatsapp`) + GA4 tracking
 * - Secondary Copy Link with instant confirmation + GA4 tracking
 * - URL sync via `window.history.replaceState` setting/clearing `?item=<code>`
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Link2, X, ZoomIn } from '../icons.jsx';
import { WhatsappIcon } from '../WhatsappIcon.jsx';
import { getOptimizedImageUrl, getOriginalImageUrl } from '../../utils/imageOptimizer.js';
import { trackEvent, trackWhatsAppClick } from '../../utils/analytics.js';
import { WHOLESALE_CONTENT, getProductWhatsAppUrl } from '../../data/wholesaleContent.js';
import { useCountryCurrency } from '../../store/useCountryCurrency.js';
import { getLocalizedPrice } from '../../services/pricingService.js';
import {
  buildWholesaleAltText,
  getWholesaleMoqLabel,
  getWholesaleProductCode,
  getWholesaleProductPrice,
} from './WholesaleProductCard.jsx';

export function WholesaleLightbox({
  products = [],
  activeIndex = -1,
  onChangeIndex,
  onClose,
  syncUrl = true,
  pagePath,
}) {
  const isOpen =
    Array.isArray(products) &&
    products.length > 0 &&
    activeIndex >= 0 &&
    activeIndex < products.length;

  const product = isOpen ? products[activeIndex] : null;
  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);
  const wasOpenRef = useRef(false);

  const [imageIndex, setImageIndex] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(1);
  const isZoomed = zoomLevel > 1;
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [imgFallbackMap, setImgFallbackMap] = useState({});
  const [imgErrorMap, setImgErrorMap] = useState({});
  const [thumbFallbackMap, setThumbFallbackMap] = useState({});
  const [thumbErrorMap, setThumbErrorMap] = useState({});
  const mainImgRef = useRef(null);

  const dragStateRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });
  const swipeStartRef = useRef({ x: 0, y: 0, active: false });

  const copyText = WHOLESALE_CONTENT.lightbox;

  const images = useMemo(() => {
    if (!product) return [];
    const rawList =
      Array.isArray(product.images) && product.images.length > 0
        ? product.images
        : product.image
          ? [product.image]
          : [];
    return rawList
      .map((entry) => {
        if (typeof entry === 'string') return entry.trim();
        if (entry && typeof entry === 'object') {
          return String(entry.url || entry.src || '').trim();
        }
        return '';
      })
      .filter(Boolean);
  }, [product]);

  const { currentCountry, exchangeRates } = useCountryCurrency();
  const code = getWholesaleProductCode(product);
  const title = String(product?.title || product?.name || code || 'Wholesale Lot').trim();
  const price = getWholesaleProductPrice(product);
  const localizedPrice = useMemo(
    () => (price > 0 ? getLocalizedPrice(price, currentCountry, exchangeRates) : null),
    [price, currentCountry, exchangeRates]
  );
  const moqLabel = getWholesaleMoqLabel(product);
  const specs = product?.specs && typeof product.specs === 'object' ? product.specs : {};
  const fabric = String(product?.fabric || specs.fabric || '').trim();
  const weave = String(product?.weave || product?.work || specs.weave || specs.work || '').trim();
  const wholesaleUnit = String(
    product?.wholesaleUnit || product?.wholesale_unit || specs.wholesale_unit || copyText.unitFallback
  ).trim();

  const specsLine = useMemo(() => {
    return [fabric, weave, moqLabel].filter(Boolean).join(' · ');
  }, [fabric, weave, moqLabel]);

  const activeRawImage = images[imageIndex] || images[0] || '';
  const activeOptimizedImage = useMemo(
    () =>
      activeRawImage
        ? getOptimizedImageUrl(activeRawImage, isZoomed ? 'zoom' : 'detail')
        : '',
    [activeRawImage, isZoomed]
  );
  const activeOriginalImage = useMemo(
    () => (activeRawImage ? getOriginalImageUrl(activeRawImage) : ''),
    [activeRawImage]
  );
  const activeImageFailed = Boolean(activeRawImage && imgErrorMap[activeRawImage]);
  const activeImageSrc = imgFallbackMap[activeRawImage]
    ? activeOriginalImage
    : activeOptimizedImage || activeOriginalImage;

  const handleMainImageError = useCallback(() => {
    if (!activeRawImage) return;
    if (!imgFallbackMap[activeRawImage] && activeOriginalImage && activeImageSrc !== activeOriginalImage) {
      setImgFallbackMap((prev) => ({ ...prev, [activeRawImage]: true }));
    } else {
      setImgErrorMap((prev) => ({ ...prev, [activeRawImage]: true }));
    }
  }, [activeImageSrc, activeOriginalImage, activeRawImage, imgFallbackMap]);

  // Recover if the browser marked the image failed before React attached onError
  useEffect(() => {
    const el = mainImgRef.current;
    if (!el || !activeImageSrc || activeImageFailed) return;
    if (el.complete && el.naturalWidth === 0) {
      handleMainImageError();
    }
  }, [activeImageFailed, activeImageSrc, handleMainImageError]);

  const canPrevProduct = products.length > 1;
  const canNextProduct = products.length > 1;

  const goPrevProduct = useCallback(() => {
    if (!canPrevProduct || typeof onChangeIndex !== 'function') return;
    const next = activeIndex <= 0 ? products.length - 1 : activeIndex - 1;
    onChangeIndex(next);
  }, [activeIndex, canPrevProduct, onChangeIndex, products.length]);

  const goNextProduct = useCallback(() => {
    if (!canNextProduct || typeof onChangeIndex !== 'function') return;
    const next = activeIndex >= products.length - 1 ? 0 : activeIndex + 1;
    onChangeIndex(next);
  }, [activeIndex, canNextProduct, onChangeIndex, products.length]);

  const goPrevImage = useCallback(() => {
    if (images.length <= 1) return;
    setZoomLevel(1);
    setPan({ x: 0, y: 0 });
    setImageIndex((prev) => (prev <= 0 ? images.length - 1 : prev - 1));
  }, [images.length]);

  const goNextImage = useCallback(() => {
    if (images.length <= 1) return;
    setZoomLevel(1);
    setPan({ x: 0, y: 0 });
    setImageIndex((prev) => (prev >= images.length - 1 ? 0 : prev + 1));
  }, [images.length]);

  // Reset image index & zoom when active product changes
  useEffect(() => {
    setImageIndex(0);
    setZoomLevel(1);
    setPan({ x: 0, y: 0 });
    setCopied(false);
  }, [activeIndex, code]);

  // Body scroll lock & focus management
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      previousFocusRef.current = document.activeElement;
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => {
        closeBtnRef.current?.focus();
      });
      wasOpenRef.current = true;
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
    if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      const target = previousFocusRef.current;
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
      previousFocusRef.current = null;
    }
    return undefined;
  }, [isOpen]);

  // Guarantee scroll unlock on unmount while open
  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = '';
      }
    };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrevProduct();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNextProduct();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNextProduct, goPrevProduct, isOpen, onClose]);

  // URL sync via replaceState (?item=<code>)
  useEffect(() => {
    if (!syncUrl || typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (isOpen && code) {
        if (url.searchParams.get('item') !== code) {
          url.searchParams.set('item', code);
          window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
      } else if (!isOpen && url.searchParams.has('item')) {
        url.searchParams.delete('item');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // Non-blocking URL sync
    }
  }, [code, isOpen, syncUrl]);

  const getShareUrl = useCallback(() => {
    if (typeof window === 'undefined') return '';
    try {
      const url = new URL(window.location.href);
      if (code) url.searchParams.set('item', code);
      return url.toString();
    } catch {
      return '';
    }
  }, [code]);

  const shareUrl = isOpen ? getShareUrl() : '';
  const whatsappUrl = useMemo(
    () =>
      getProductWhatsAppUrl({
        title,
        code,
        moq: moqLabel,
        shareUrl,
      }),
    [code, moqLabel, shareUrl, title]
  );

  const resolvedPagePath =
    pagePath || (typeof window !== 'undefined' ? window.location.pathname : '/wholesale/products');

  const handleWhatsAppClick = useCallback(() => {
    trackWhatsAppClick({
      source: 'wholesale_lightbox',
      sku: code,
      page_path: resolvedPagePath,
      label: title,
    });
  }, [code, resolvedPagePath, title]);

  const handleCopyLink = useCallback(async () => {
    const urlToCopy = getShareUrl();
    if (!urlToCopy) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(urlToCopy);
      } else {
        const input = document.createElement('input');
        input.value = urlToCopy;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopied(true);
      trackEvent('wholesale_copy_link', {
        sku: code,
        page_path: resolvedPagePath,
      });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }, [code, getShareUrl, resolvedPagePath]);

  const handleZoomIn = useCallback(() => {
    setZoomLevel((prev) => Math.min(2.5, Math.round((prev + 0.5) * 10) / 10));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomLevel((prev) => {
      const next = Math.max(1, Math.round((prev - 0.5) * 10) / 10);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const handleToggleZoom = useCallback(() => {
    setZoomLevel((prev) => {
      if (prev > 1) {
        setPan({ x: 0, y: 0 });
        return 1;
      }
      return 2;
    });
  }, []);

  const handlePointerDown = useCallback(
    (event) => {
      if (!isZoomed) {
        swipeStartRef.current = {
          x: event.clientX,
          y: event.clientY,
          active: true,
        };
        return;
      }
      dragStateRef.current = {
        active: true,
        moved: false,
        startX: event.clientX,
        startY: event.clientY,
        originX: pan.x,
        originY: pan.y,
      };
      setIsDragging(true);
    },
    [isZoomed, pan.x, pan.y]
  );

  const handlePointerMove = useCallback((event) => {
    if (!dragStateRef.current.active) return;
    const dx = event.clientX - dragStateRef.current.startX;
    const dy = event.clientY - dragStateRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragStateRef.current.moved = true;
    }
    const maxOffset = 260;
    const clampedX = Math.max(-maxOffset, Math.min(maxOffset, dragStateRef.current.originX + dx));
    const clampedY = Math.max(-maxOffset, Math.min(maxOffset, dragStateRef.current.originY + dy));
    setPan({ x: clampedX, y: clampedY });
  }, []);

  const handlePointerUp = useCallback(
    (event) => {
      if (dragStateRef.current.active) {
        const wasMoved = dragStateRef.current.moved;
        dragStateRef.current.active = false;
        setIsDragging(false);
        if (!wasMoved) {
          handleToggleZoom();
        }
        return;
      }
      if (swipeStartRef.current.active) {
        const dx = event.clientX - swipeStartRef.current.x;
        const dy = event.clientY - swipeStartRef.current.y;
        swipeStartRef.current.active = false;
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          if (dx > 0) goPrevProduct();
          else goNextProduct();
        } else if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
          handleToggleZoom();
        }
      }
    },
    [goNextProduct, goPrevProduct, handleToggleZoom]
  );

  if (!isOpen || !product) return null;

  return (
    <div
      className="ws-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`${copyText.dialogLabel}: ${title}`}
    >
      <div className="ws-lightbox__stage">
        <div className="ws-lightbox__zoom-float" aria-label="Zoom controls">
          <button
            type="button"
            className="ws-lightbox__icon-btn"
            onClick={handleZoomOut}
            disabled={zoomLevel <= 1}
            aria-label="Zoom out"
            title="Zoom out"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5M8 11h6" />
            </svg>
          </button>
          <button
            type="button"
            className="ws-lightbox__icon-btn"
            onClick={handleZoomIn}
            disabled={zoomLevel >= 2.5}
            aria-label="Zoom in"
            title="Zoom in"
          >
            <ZoomIn size={17} />
          </button>
        </div>

        {canPrevProduct && (
          <button
            type="button"
            className="ws-lightbox__icon-btn ws-lightbox__nav-btn ws-lightbox__nav-btn--prev"
            onClick={goPrevProduct}
            aria-label={copyText.prevProductLabel}
          >
            <ChevronLeft size={22} />
          </button>
        )}

        <div
          className={`ws-lightbox__viewport${isZoomed ? ' ws-lightbox__viewport--zoomed' : ''}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {activeImageSrc && !activeImageFailed ? (
            <img
              ref={mainImgRef}
              src={activeImageSrc}
              alt={buildWholesaleAltText(product)}
              className={`ws-lightbox__img${isDragging ? ' ws-lightbox__img--dragging' : ''}`}
              style={{
                transform: isZoomed
                  ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoomLevel})`
                  : 'translate3d(0, 0, 0) scale(1)',
              }}
              draggable={false}
              onError={handleMainImageError}
            />
          ) : (
            <div className="ws-card__placeholder">{title}</div>
          )}
        </div>

        {canNextProduct && (
          <button
            type="button"
            className="ws-lightbox__icon-btn ws-lightbox__nav-btn ws-lightbox__nav-btn--next"
            onClick={goNextProduct}
            aria-label={copyText.nextProductLabel}
          >
            <ChevronRight size={22} />
          </button>
        )}

        {images.length > 1 && (
          <div className="ws-lightbox__img-controls" aria-label="Product images">
            <button
              type="button"
              className="ws-lightbox__icon-btn"
              onClick={goPrevImage}
              aria-label={copyText.prevImageLabel}
            >
              <ChevronLeft size={16} />
            </button>
            {images.map((rawUrl, idx) => {
              const originalThumb = getOriginalImageUrl(rawUrl) || rawUrl;
              const thumbSrc = thumbFallbackMap[rawUrl]
                ? originalThumb
                : getOptimizedImageUrl(rawUrl, 'thumbnail') || originalThumb;
              const thumbFailed = Boolean(thumbErrorMap[rawUrl]);
              return (
                <button
                  key={`${rawUrl}-${idx}`}
                  type="button"
                  className={`ws-lightbox__thumb${idx === imageIndex ? ' ws-lightbox__thumb--active' : ''}`}
                  onClick={() => {
                    setImageIndex(idx);
                    setZoomLevel(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  aria-label={`Show image ${idx + 1} of ${images.length}`}
                  aria-current={idx === imageIndex ? 'true' : undefined}
                >
                  {!thumbFailed && thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt=""
                      loading="lazy"
                      onError={() => {
                        if (!thumbFallbackMap[rawUrl] && originalThumb && thumbSrc !== originalThumb) {
                          setThumbFallbackMap((prev) => ({ ...prev, [rawUrl]: true }));
                        } else {
                          setThumbErrorMap((prev) => ({ ...prev, [rawUrl]: true }));
                        }
                      }}
                    />
                  ) : null}
                </button>
              );
            })}
            <button
              type="button"
              className="ws-lightbox__icon-btn"
              onClick={goNextImage}
              aria-label={copyText.nextImageLabel}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      <aside className="ws-lightbox__panel" aria-label="Product details">
        <div className="ws-lightbox__panel-top">
          <span className="ws-lightbox__panel-counter" aria-live="polite">
            {activeIndex + 1} / {products.length}
          </span>
          <button
            ref={closeBtnRef}
            type="button"
            className="ws-lightbox__ctrl-btn ws-lightbox__ctrl-btn--close"
            onClick={onClose}
            aria-label={copyText.closeLabel}
            title={copyText.closeLabel}
          >
            <X size={18} />
          </button>
        </div>

        <div className="ws-lightbox__panel-main">
          <div>
            <h2 className="ws-lightbox__title">{title}</h2>
            {code && <p className="ws-lightbox__code">{code}</p>}
          </div>

          <div className="ws-lightbox__price-row">
            <span className="ws-lightbox__price">{localizedPrice ? localizedPrice.formatted : '—'}</span>
            <span className="ws-lightbox__unit">{wholesaleUnit}</span>
          </div>

          {specsLine && <p className="ws-lightbox__specs">{specsLine}</p>}

          <div className="ws-lightbox__actions">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ws-btn ws-btn--whatsapp"
              onClick={handleWhatsAppClick}
            >
              <WhatsappIcon size={18} />
              <span>{copyText.whatsappCta}</span>
            </a>

            <button
              type="button"
              className="ws-btn ws-btn--secondary"
              onClick={handleCopyLink}
            >
              {copied ? <Check size={16} /> : <Link2 size={16} />}
              <span>{copied ? copyText.copiedLabel : copyText.copyLinkLabel}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}

export default WholesaleLightbox;
