'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  WholesaleProductCard,
  WholesaleLightbox,
  getWholesaleProductCode,
} from '../../../src/components/wholesale/index.js';
import { useCountryCurrency } from '../../../src/store/useCountryCurrency.js';
import { getLocalizedPrice } from '../../../src/services/pricingService.js';
import { WHOLESALE_CONTENT, getLandingWhatsAppUrl } from '../../../src/data/wholesaleContent.js';
import { trackWhatsAppClick } from '../../../src/utils/analytics.js';

function buildCatalogHref({ q, fabric, sort, page }) {
  const params = new URLSearchParams();
  if (q && q.trim()) params.set('q', q.trim());
  if (fabric && fabric.trim()) params.set('fabric', fabric.trim());
  if (sort && sort !== 'newest') params.set('sort', sort);
  if (page && page > 1) params.set('page', String(page));
  const qs = params.toString();
  return `/wholesale/products${qs ? `?${qs}` : ''}`;
}

function buildPaginationSlots(currentPage, totalPages) {
  if (totalPages <= 1) return [];
  const slots = [];
  const delta = 1;
  const start = Math.max(2, currentPage - delta);
  const end = Math.min(totalPages - 1, currentPage + delta);

  slots.push({ type: 'page', value: 1 });
  if (start > 2) slots.push({ type: 'ellipsis', key: 'start' });
  for (let i = start; i <= end; i += 1) {
    slots.push({ type: 'page', value: i });
  }
  if (end < totalPages - 1) slots.push({ type: 'ellipsis', key: 'end' });
  if (totalPages > 1) slots.push({ type: 'page', value: totalPages });

  return slots;
}

function formatRestockDate(dateStr) {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(parsed);
  } catch {
    return String(dateStr).slice(0, 10);
  }
}

export default function WholesaleCatalogClient({
  items = [],
  total = 0,
  page = 1,
  pageSize = 24,
  totalPages = 1,
  facets = { fabrics: [] },
  summary = {},
  initialQuery = '',
  initialFabric = '',
  initialSort = 'newest',
  initialItemCode = '',
}) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [activeIndex, setActiveIndex] = useState(-1);
  const { currentCountry, exchangeRates } = useCountryCurrency();

  useEffect(() => {
    setSearchInput(initialQuery);
  }, [initialQuery]);

  // Auto-open lightbox when ?item=<code> is present
  useEffect(() => {
    if (!initialItemCode || !Array.isArray(items) || items.length === 0) return;
    const normalized = String(initialItemCode).trim().toLowerCase();
    const idx = items.findIndex((p) => {
      const code = String(getWholesaleProductCode(p) || '').trim().toLowerCase();
      return code && code === normalized;
    });
    if (idx >= 0) {
      setActiveIndex(idx);
    }
  }, [initialItemCode, items]);

  const navigateWithFilters = useCallback(
    (next) => {
      const href = buildCatalogHref({
        q: next.q !== undefined ? next.q : initialQuery,
        fabric: next.fabric !== undefined ? next.fabric : initialFabric,
        sort: next.sort !== undefined ? next.sort : initialSort,
        page: next.page !== undefined ? next.page : 1,
      });
      router.push(href, { scroll: true });
    },
    [router, initialQuery, initialFabric, initialSort]
  );

  const handleSearchSubmit = useCallback(
    (e) => {
      e.preventDefault();
      navigateWithFilters({ q: searchInput, page: 1 });
    },
    [navigateWithFilters, searchInput]
  );

  const handleSelectProduct = useCallback(
    (product) => {
      const targetCode = getWholesaleProductCode(product);
      const idx = items.findIndex((item) => {
        if (item === product) return true;
        if (targetCode && getWholesaleProductCode(item) === targetCode) return true;
        return item?.id != null && item.id === product?.id;
      });
      setActiveIndex(idx >= 0 ? idx : 0);
    },
    [items]
  );

  const handleResetFilters = useCallback(() => {
    setSearchInput('');
    router.push('/wholesale/products', { scroll: true });
  }, [router]);

  const hasActiveFilters = Boolean(
    (initialQuery && initialQuery.trim()) ||
      (initialFabric && initialFabric.trim()) ||
      (initialSort && initialSort !== 'newest')
  );

  const priceRangeText = useMemo(() => {
    const min = Number(summary?.minPrice);
    const max = Number(summary?.maxPrice);
    const hasMin = Number.isFinite(min) && min > 0;
    const hasMax = Number.isFinite(max) && max > 0;
    if (!hasMin && !hasMax) return '—';
    if (hasMin && hasMax && min !== max) {
      return `${getLocalizedPrice(min, currentCountry, exchangeRates).formatted} – ${getLocalizedPrice(max, currentCountry, exchangeRates).formatted}`;
    }
    return getLocalizedPrice(hasMin ? min : max, currentCountry, exchangeRates).formatted;
  }, [summary, currentCountry, exchangeRates]);

  const fabricChips = useMemo(() => {
    if (!Array.isArray(facets?.fabrics)) return [];
    return facets.fabrics
      .map((entry) => {
        if (typeof entry === 'string') return { label: entry, value: entry, count: null };
        const value = entry?.value || entry?.name || entry?.label || '';
        return value
          ? { label: entry?.label || value, value, count: typeof entry?.count === 'number' ? entry.count : null }
          : null;
      })
      .filter(Boolean);
  }, [facets]);

  const paginationSlots = useMemo(() => buildPaginationSlots(page, totalPages), [page, totalPages]);
  const waUrl = useMemo(() => getLandingWhatsAppUrl(), []);

  const handleEmptyWhatsApp = useCallback(() => {
    trackWhatsAppClick({
      source: 'wholesale_catalog_empty',
      page_path: '/wholesale/products',
      label: WHOLESALE_CONTENT.catalog.emptyCta,
    });
  }, []);

  const startIdx = total > 0 ? (page - 1) * pageSize + 1 : 0;
  const endIdx = total > 0 ? Math.min(page * pageSize, total) : 0;

  return (
    <div className="wholesale-page">
      {/* 1. Minimal SSR Header */}
      <section className="wholesale-catalog-header" aria-labelledby="wholesale-catalog-title">
        <div className="wholesale-container">
          <div className="wholesale-section-header" style={{ marginBottom: 0 }}>
            <h1 id="wholesale-catalog-title" className="wholesale-heading-1">
              {WHOLESALE_CONTENT.catalog.title}
            </h1>
            <p className="wholesale-lead">{WHOLESALE_CONTENT.catalog.subtitle}</p>
          </div>
        </div>
      </section>

      {/* 2. Sticky Filter / Search / Sort Toolbar */}
      <section className="wholesale-toolbar" aria-label="Filter and sort wholesale catalog">
        <div className="wholesale-container">
          <div className="wholesale-toolbar__inner">
            <div className="wholesale-toolbar__top">
              <form className="wholesale-toolbar__search" onSubmit={handleSearchSubmit} role="search">
                <div className="ws-input-wrap">
                  <svg className="ws-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                  <input
                    type="search"
                    name="q"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder={WHOLESALE_CONTENT.catalog.searchPlaceholder}
                    aria-label="Search wholesale catalog"
                    className="ws-input"
                  />
                </div>
                <button type="submit" className="ws-btn ws-btn--secondary ws-btn--sm">
                  Search
                </button>
              </form>

              <div className="wholesale-toolbar__sort">
                <label htmlFor="wholesale-sort-select" className="ws-sort-label">
                  Sort
                </label>
                <div className="ws-select-wrap">
                  <select
                    id="wholesale-sort-select"
                    value={initialSort}
                    onChange={(e) => navigateWithFilters({ sort: e.target.value, page: 1 })}
                    className="ws-select"
                    aria-label="Sort wholesale lots"
                  >
                    {WHOLESALE_CONTENT.catalog.sortOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <svg className="ws-select-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </div>
              </div>
            </div>

            {fabricChips.length > 0 && (
              <div className="wholesale-filter-chips" role="tablist" aria-label="Filter by fabric">
                <button
                  type="button"
                  role="tab"
                  aria-selected={!initialFabric}
                  className={`wholesale-filter-chip${!initialFabric ? ' wholesale-filter-chip--active' : ''}`}
                  onClick={() => navigateWithFilters({ fabric: '', page: 1 })}
                >
                  {WHOLESALE_CONTENT.catalog.allFabricsLabel}
                </button>
                {fabricChips.map((chip) => {
                  const isActive = initialFabric.toLowerCase() === chip.value.toLowerCase();
                  return (
                    <button
                      key={chip.value}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`wholesale-filter-chip${isActive ? ' wholesale-filter-chip--active' : ''}`}
                      onClick={() => navigateWithFilters({ fabric: isActive ? '' : chip.value, page: 1 })}
                    >
                      {chip.label}
                      {chip.count != null ? ` (${chip.count})` : ''}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="wholesale-section-header--row" style={{ marginBottom: 0 }}>
              <p className="wholesale-toolbar__count">
                {total > 0
                  ? `Showing ${startIdx}–${endIdx} of ${total} wholesale ${total === 1 ? 'lot' : 'lots'}`
                  : '0 wholesale lots found'}
              </p>
              {hasActiveFilters && (
                <button type="button" className="ws-btn ws-btn--ghost ws-btn--sm" onClick={handleResetFilters}>
                  {WHOLESALE_CONTENT.catalog.resetFiltersLabel}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Product Grid + Pagination */}
      <section className="wholesale-section" aria-label="Wholesale product listings">
        <div className="wholesale-container">
          {items.length > 0 ? (
            <>
              <div className="wholesale-grid">
                {items.map((product, idx) => (
                  <WholesaleProductCard
                    key={product?.id || getWholesaleProductCode(product) || idx}
                    product={product}
                    onSelect={handleSelectProduct}
                    priority={idx < 3}
                    eager={idx < 6}
                    itemListName="wholesale_catalog"
                  />
                ))}
              </div>

              {totalPages > 1 && (
                <nav className="ws-pagination" aria-label="Wholesale catalog pagination">
                  {page > 1 && (
                    <a
                      href={buildCatalogHref({ q: initialQuery, fabric: initialFabric, sort: initialSort, page: page - 1 })}
                      className="ws-pagination__link"
                      rel="prev"
                    >
                      Prev
                    </a>
                  )}

                  {paginationSlots.map((slot) =>
                    slot.type === 'ellipsis' ? (
                      <span key={slot.key} className="ws-pagination__ellipsis" aria-hidden="true">
                        &hellip;
                      </span>
                    ) : (
                      <a
                        key={slot.value}
                        href={buildCatalogHref({
                          q: initialQuery,
                          fabric: initialFabric,
                          sort: initialSort,
                          page: slot.value,
                        })}
                        className={`ws-pagination__link${slot.value === page ? ' ws-pagination__link--active' : ''}`}
                        aria-current={slot.value === page ? 'page' : undefined}
                      >
                        {slot.value}
                      </a>
                    )
                  )}

                  {page < totalPages && (
                    <a
                      href={buildCatalogHref({ q: initialQuery, fabric: initialFabric, sort: initialSort, page: page + 1 })}
                      className="ws-pagination__link"
                      rel="next"
                    >
                      Next
                    </a>
                  )}
                </nav>
              )}
            </>
          ) : (
            <div className="ws-empty-state">
              <h2 className="ws-empty-state__title">{WHOLESALE_CONTENT.catalog.emptyTitle}</h2>
              <p className="ws-empty-state__desc">{WHOLESALE_CONTENT.catalog.emptyDescription}</p>
              <div className="wholesale-hero__actions" style={{ justifyContent: 'center' }}>
                {hasActiveFilters && (
                  <button type="button" className="ws-btn ws-btn--secondary" onClick={handleResetFilters}>
                    {WHOLESALE_CONTENT.catalog.resetFiltersLabel}
                  </button>
                )}
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ws-btn ws-btn--whatsapp"
                  onClick={handleEmptyWhatsApp}
                >
                  {WHOLESALE_CONTENT.catalog.emptyCta}
                </a>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. Cross-Links */}
      <section className="wholesale-section ws-crosslinks-strip" aria-labelledby="catalog-crosslinks-title">
        <div className="wholesale-container">
          <div className="wholesale-section-header">
            <h2 id="catalog-crosslinks-title" className="wholesale-heading-2">
              {WHOLESALE_CONTENT.crossLinks.title}
            </h2>
          </div>
          <div className="ws-crosslinks-grid">
            <Link href="/wholesale" className="ws-crosslink-card">
              <h3 className="wholesale-heading-3">How Wholesale Works</h3>
              <p className="wholesale-body">
                Review our 4-step sourcing workflow, MOQ terms, 5-point QC process, and buyer FAQs.
              </p>
              <span className="ws-crosslink-card__cta">Visit Wholesale Hub &rarr;</span>
            </Link>
            {WHOLESALE_CONTENT.crossLinks.items.map((item) => (
              <Link key={item.href} href={item.href} className="ws-crosslink-card">
                <h3 className="wholesale-heading-3">{item.title}</h3>
                <p className="wholesale-body">{item.description}</p>
                <span className="ws-crosslink-card__cta">{item.cta} &rarr;</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Lightbox Viewer with ?item=<code> URL sync */}
      <WholesaleLightbox
        products={items}
        activeIndex={activeIndex}
        onChangeIndex={setActiveIndex}
        onClose={() => setActiveIndex(-1)}
        syncUrl
        pagePath="/wholesale/products"
      />
    </div>
  );
}
