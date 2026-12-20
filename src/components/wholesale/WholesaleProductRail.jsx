'use client';

/**
 * @file WholesaleProductRail.jsx
 * @description Accessible horizontal scroll rail with prev/next arrow buttons,
 * section heading, optional subtitle, and "View All" link to `/wholesale/products`.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from '../icons.jsx';
import { WholesaleProductCard, getWholesaleProductCode } from './WholesaleProductCard.jsx';

export function WholesaleProductRail({
  title,
  subtitle,
  products = [],
  onSelectProduct,
  viewAllHref = '/wholesale/products',
  viewAllLabel = 'View All',
  itemListName = 'wholesale_landing_rail',
  priorityFirstCount = 0,
}) {
  const trackRef = useRef(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = trackRef.current;
    if (!el) return undefined;
    el.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState);
    return () => {
      el.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
    };
  }, [products.length, updateScrollState]);

  const scrollByDirection = useCallback((direction) => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(el.clientWidth * 0.8, 280);
    el.scrollBy({
      left: direction * distance,
      behavior: 'smooth',
    });
  }, []);

  if (!Array.isArray(products) || products.length === 0) {
    return null;
  }

  const railId = `ws-rail-${String(title || 'lots')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}`;

  return (
    <section className="ws-rail" aria-labelledby={railId}>
      <div className="ws-rail__header">
        <div className="ws-rail__heading-group">
          {title && (
            <h2 id={railId} className="wholesale-heading-2">
              {title}
            </h2>
          )}
          {subtitle && <p className="wholesale-body">{subtitle}</p>}
        </div>

        <div className="ws-rail__controls">
          <button
            type="button"
            className="ws-rail__arrow"
            onClick={() => scrollByDirection(-1)}
            disabled={!canPrev}
            aria-label={`Scroll ${title || 'products'} left`}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="ws-rail__arrow"
            onClick={() => scrollByDirection(1)}
            disabled={!canNext}
            aria-label={`Scroll ${title || 'products'} right`}
          >
            <ChevronRight size={18} />
          </button>
          {viewAllHref && (
            <Link href={viewAllHref} className="ws-btn ws-btn--secondary ws-btn--sm">
              <span>{viewAllLabel}</span>
            </Link>
          )}
        </div>
      </div>

      <div
        ref={trackRef}
        className="ws-rail__track"
        role="region"
        aria-label={title || 'Wholesale product rail'}
      >
        {products.map((product, index) => {
          const key = getWholesaleProductCode(product) || product.id || index;
          return (
            <div key={key} className="ws-rail__slide">
              <WholesaleProductCard
                product={product}
                onSelect={onSelectProduct}
                priority={index < priorityFirstCount}
                eager={index < Math.max(priorityFirstCount, 2)}
                itemListName={itemListName}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default WholesaleProductRail;
