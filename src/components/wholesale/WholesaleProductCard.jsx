'use client';

/**
 * @file WholesaleProductCard.jsx
 * @description Image-first portrait wholesale catalog card (~88–90% image area).
 * Shows real wholesale INR price with MOQ below the price and an ultra-minimal caption.
 * Fires GA4 `select_item` and invokes `onSelect(product)` when clicked.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getImageSrcSet,
  getOptimizedImageUrl,
  getOriginalImageUrl,
} from '../../utils/imageOptimizer.js';
import { trackEvent, trackWhatsAppClick } from '../../utils/analytics.js';
import { getProductWhatsAppUrl } from '../../data/wholesaleContent.js';
import { useCountryCurrency } from '../../store/useCountryCurrency.js';
import { getLocalizedPrice } from '../../services/pricingService.js';
import { WhatsappIcon } from '../WhatsappIcon.jsx';
import {
  getWholesaleProductCode,
  getWholesaleProductPrice,
  formatWholesaleInr,
  getWholesaleMoqLabel,
  buildWholesaleAltText,
} from '../../utils/wholesaleHelpers.js';

export {
  getWholesaleProductCode,
  getWholesaleProductPrice,
  formatWholesaleInr,
  getWholesaleMoqLabel,
  buildWholesaleAltText,
};

export function WholesaleProductCard({
  product,
  onSelect,
  priority = false,
  eager = false,
  itemListName = 'wholesale_catalog',
}) {
  const images = useMemo(() => {
    if (!product) return [];
    if (Array.isArray(product.images) && product.images.length > 0) {
      return product.images.filter(Boolean);
    }
    if (product.image) return [product.image];
    return [];
  }, [product]);

  const primaryRaw = images[0] || '';
  const optimizedSrc = useMemo(
    () => (primaryRaw ? getOptimizedImageUrl(primaryRaw, 'listing') : ''),
    [primaryRaw]
  );
  const srcSet = useMemo(
    () => (primaryRaw ? getImageSrcSet(primaryRaw, ['card', 'listing']) : undefined),
    [primaryRaw]
  );
  const fallbackSrc = useMemo(
    () => (primaryRaw ? getOriginalImageUrl(primaryRaw) : ''),
    [primaryRaw]
  );

  const imgRef = useRef(null);
  const [imgSrc, setImgSrc] = useState('');
  const [imgFailed, setImgFailed] = useState(false);
  const { currentCountry, exchangeRates } = useCountryCurrency();

  const resolvedSrc = imgSrc || optimizedSrc || fallbackSrc;
  const code = getWholesaleProductCode(product);
  const title = String(product?.title || product?.name || code || 'Wholesale Lot').trim();
  const price = getWholesaleProductPrice(product);
  const compareAt = Number(product?.compareAtPrice) > price ? Number(product.compareAtPrice) : null;
  const localizedPrice = useMemo(
    () => (price > 0 ? getLocalizedPrice(price, currentCountry, exchangeRates) : null),
    [price, currentCountry, exchangeRates]
  );
  const localizedCompareAt = useMemo(
    () => (compareAt ? getLocalizedPrice(compareAt, currentCountry, exchangeRates) : null),
    [compareAt, currentCountry, exchangeRates]
  );
  const moqLabel = getWholesaleMoqLabel(product);
  const altText = buildWholesaleAltText(product);
  const shouldLoadEager = Boolean(priority || eager);
  const whatsappUrl = useMemo(
    () => getProductWhatsAppUrl({ title, code, moq: moqLabel }),
    [title, code, moqLabel]
  );

  const handleClick = useCallback(() => {
    if (code) {
      trackEvent('select_item', {
        item_list_name: itemListName,
        item_id: code,
      });
    }
    if (typeof onSelect === 'function') {
      onSelect(product);
    }
  }, [code, itemListName, onSelect, product]);

  const handleImageError = useCallback(() => {
    const el = imgRef.current;
    const currentSrc = el?.currentSrc || el?.src || resolvedSrc;
    if (fallbackSrc && currentSrc !== fallbackSrc && imgSrc !== fallbackSrc) {
      if (el) el.removeAttribute('srcset');
      setImgSrc(fallbackSrc);
    } else {
      setImgFailed(true);
    }
  }, [fallbackSrc, imgSrc, resolvedSrc]);

  // Recover if SSR eager <img> failed before React attached onError
  useEffect(() => {
    const el = imgRef.current;
    if (!el || imgFailed || !resolvedSrc) return;
    if (el.complete && el.naturalWidth === 0) {
      handleImageError();
    }
  }, [handleImageError, imgFailed, resolvedSrc]);

  if (!product) return null;

  const tags = Array.isArray(product?.tags) ? product.tags : [];
  const isBestSeller = tags.some((t) => ['top-seller', 'best-seller', 'fast-moving'].includes(t));
  const badge = compareAt
    ? { label: 'Sale', tone: 'sale' }
    : isBestSeller
      ? { label: 'Best Seller', tone: 'best' }
      : product?.isNew
        ? { label: 'New Arrival', tone: 'new' }
        : null;
  const subtitle = String(product?.fabric || product?.subcategory || 'Wholesale').trim();

  return (
    <article
      className="ws-ref-card"
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`View ${title}${code ? ` (${code})` : ''}${localizedPrice ? `, ${localizedPrice.formatted}` : ''}${moqLabel ? `, ${moqLabel}` : ''}`}
      data-sku={code || undefined}
    >
      {badge && (
        <span className={`ws-ref-card__badge ws-ref-card__badge--${badge.tone}`}>
          {badge.label}
        </span>
      )}

      <div className="ws-ref-card__media">
        {!imgFailed && resolvedSrc ? (
          <img
            ref={imgRef}
            src={resolvedSrc}
            srcSet={!imgSrc ? srcSet : undefined}
            sizes="(max-width: 767px) 48vw, (max-width: 1199px) 46vw, 31vw"
            alt={altText}
            className="ws-ref-card__img"
            loading={shouldLoadEager ? 'eager' : 'lazy'}
            decoding={shouldLoadEager ? 'sync' : 'async'}
            fetchPriority={priority ? 'high' : undefined}
            onError={handleImageError}
          />
        ) : (
          <div className="ws-card__placeholder" aria-hidden="true">
            {title}
          </div>
        )}
      </div>

      <div className="ws-ref-card__footer">
        <div className="ws-ref-card__info">
          <span className="ws-ref-card__eyebrow">
            {code ? `${code} · ${subtitle}` : subtitle}
          </span>
          <h3 className="ws-ref-card__title" title={title}>
            {title}
          </h3>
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
          aria-label={`Enquire about ${title} on WhatsApp`}
          title="Enquire on WhatsApp"
          onClick={(e) => {
            e.stopPropagation();
            trackWhatsAppClick({
              source: 'wholesale_card_enquiry',
              sku: code || undefined,
              label: title || undefined,
            });
          }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <WhatsappIcon size={17} aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}

export default WholesaleProductCard;
