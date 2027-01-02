/**
 * @file VendorStockPanel.jsx
 * @description Vendor stock & availability management dashboard component.
 * Uses paginated server API (/api/vendor/stock) to list and update vendor product stock status.
 */

import { useState, useEffect, useCallback } from 'react';
import '../styles/vendorStock.css';
import {
  Search,
  Clock,
  Boxes,
  Check,
  RefreshCw,
} from './icons.jsx';
import { supabase, isSupabaseConfigured } from '../supabaseClient.js';
import { fallbackProductImage } from '../storefrontShared.jsx';
import { getOptimizedImageUrl } from '../utils/imageOptimizer.js';
import { AppLink } from './AppLink.jsx';
import { WhatsappIcon } from './WhatsappIcon.jsx';
import { adminEmails } from '../config.js';

const STOCK_STATUS_OPTIONS = [
  { key: 'ready-stock', number: 1, label: 'Ready Stock' },
  { key: 'pre-order', number: 2, label: 'Pre-Order' },
  { key: 'out-of-stock', number: 3, label: 'Out of Stock' },
  { key: 'back-soon', number: 4, label: 'Back Soon' },
];

const PAGE_LIMIT = 20;

function formatISTDateTime(dateInput) {
  if (!dateInput) return null;
  try {
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST';
  } catch {
    return null;
  }
}

export function VendorStockPanel({ user, buyerProfile }) {
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [apiVendorCode, setApiVendorCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [justSavedId, setJustSavedId] = useState(null);
  const [savingId, setSavingId] = useState(null);

  const userEmail = String(user?.email || '').toLowerCase().trim();
  const isAdmin =
    Boolean(userEmail && adminEmails.includes(userEmail)) ||
    user?.role === 'admin' ||
    user?.user_metadata?.role === 'admin' ||
    buyerProfile?.role === 'admin';

  const profileBusinessName = String(
    buyerProfile?.business_name || user?.user_metadata?.buyer_profile?.business_name || user?.buyer_profile?.business_name || ''
  ).trim();
  const profileVid = String(
    buyerProfile?.vendor_code || user?.user_metadata?.buyer_profile?.vendor_code || user?.buyer_profile?.vendor_code || ''
  ).trim();
  const profilePartner = String(
    buyerProfile?.partner_name || user?.user_metadata?.buyer_profile?.partner_name || user?.buyer_profile?.partner_name || ''
  ).trim();

  // Debounce search input and reset to page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const getAccessToken = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return '';
    try {
      const { data: { session } } = await supabase.auth.getSession();
      return session?.access_token || '';
    } catch {
      return '';
    }
  }, []);

  const fetchVendorStock = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg('');

    try {
      const token = await getAccessToken();
      if (!token) {
        setProducts([]);
        setTotal(0);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_LIMIT),
        search: debouncedSearch,
        status: statusFilter,
      });

      const res = await fetch(`/api/vendor/stock?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || `Failed to load vendor stock (${res.status})`);
      }

      const data = await res.json();
      setProducts(Array.isArray(data?.products) ? data.products : []);
      setTotal(Number(data?.total ?? 0));
      if (data?.vendorCode) {
        setApiVendorCode(String(data.vendorCode));
      }
    } catch (err) {
      console.error('[VendorStockPanel] Fetch error:', err);
      setErrorMsg(err?.message || 'Unable to load vendor stock.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [page, debouncedSearch, statusFilter, getAccessToken]);

  useEffect(() => {
    void fetchVendorStock(false);
  }, [fetchVendorStock]);

  const handleStatusChange = async (product, newStatus) => {
    const pKey = product.id || product.legacy_id || product.sku;
    if (!pKey || savingId === pKey) return;

    const prevStatus = product.stock_status;
    setSavingId(pKey);
    setErrorMsg('');

    // Optimistic update
    setProducts((prev) =>
      prev.map((item) =>
        (item.id || item.legacy_id || item.sku) === pKey
          ? {
              ...item,
              stock_status: newStatus,
              stock_status_label: STOCK_STATUS_OPTIONS.find((o) => o.key === newStatus)?.label || newStatus,
              updated_at: new Date().toISOString(),
            }
          : item
      )
    );

    try {
      const token = await getAccessToken();
      const res = await fetch('/api/vendor/stock', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          productId: product.id,
          legacyId: product.legacy_id,
          sku: product.sku,
          stockStatus: newStatus,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Failed to update stock status');
      }

      const data = await res.json().catch(() => ({}));
      if (data?.product) {
        setProducts((prev) =>
          prev.map((item) =>
            (item.id || item.legacy_id || item.sku) === pKey ? { ...item, ...data.product } : item
          )
        );
      }

      setJustSavedId(pKey);
      setTimeout(() => setJustSavedId((cur) => (cur === pKey ? null : cur)), 2500);
    } catch (err) {
      console.error('[VendorStockPanel] Update error:', err);
      setErrorMsg(err?.message || 'Failed to update stock status.');
      // Rollback optimistic update
      setProducts((prev) =>
        prev.map((item) =>
          (item.id || item.legacy_id || item.sku) === pKey ? { ...item, stock_status: prevStatus } : item
        )
      );
    } finally {
      setSavingId(null);
    }
  };

  const resolvedVid = apiVendorCode || profileVid;
  const isAssigned = Boolean(resolvedVid || profilePartner || isAdmin);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  if (!loading && !isAssigned) {
    const businessOrName = profileBusinessName || buyerProfile?.full_name || user?.email || 'Partner';
    const sellerWaMsg = `Hello Weave 365 Team,\n\nI have registered as a seller on Weave 365 (${businessOrName}, Email: ${user?.email || ''}). Could you please help activate my vendor portal?`;
    const waUrl = `https://wa.me/918948489484?text=${encodeURIComponent(sellerWaMsg)}`;

    return (
      <div className="vendor-stock-pending-view">
        <Clock size={32} className="vendor-stock-pending-icon" aria-hidden="true" />
        <h2 className="vendor-stock-pending-title">Catalog Setup in Progress</h2>
        <p className="vendor-stock-pending-desc">
          Your seller account for <strong>{businessOrName}</strong> is ready. To speed up catalog linking, send our onboarding team your collection details on WhatsApp.
        </p>
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="vendor-stock-pending-wa-btn"
        >
          <WhatsappIcon size={17} />
          <span>Chat on WhatsApp</span>
        </a>
      </div>
    );
  }

  return (
    <div className="vendor-stock-dashboard">
      {/* Header Card */}
      <div className="vendor-stock-header-card">
        <div className="vendor-stock-header-top">
          <div className="vendor-stock-title-wrap">
            <h2 className="vendor-stock-heading">Product Availability Portal</h2>
            <div className="vendor-identity-pill">
              {resolvedVid && resolvedVid !== 'N/A' && (
                <span className="vendor-vid-code">{resolvedVid}</span>
              )}
              <span>{profilePartner || profileBusinessName || (isAdmin ? 'Administrator View' : 'Loom Partner')}</span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="vendor-stock-sync-btn"
              onClick={() => void fetchVendorStock(true)}
              disabled={refreshing || loading}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: 'rgba(255, 255, 255, 0.18)',
                color: 'var(--neutral-0)',
                border: '1px solid rgba(255, 255, 255, 0.3)',
                borderRadius: '8px',
                padding: '7px 13px',
                fontSize: 'var(--text-sm)',
                fontWeight: '600',
                cursor: (refreshing || loading) ? 'not-allowed' : 'pointer',
              }}
              title="Refresh vendor stock from database"
            >
              <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
              <span>{refreshing ? 'Refreshing…' : 'Refresh Stock'}</span>
            </button>
          </div>
        </div>

        {/* Summary Ribbon */}
        <div className="vendor-stock-stats-ribbon">
          <div className="vendor-stat-item">
            <span className="vendor-stat-num">{total}</span>
            <span className="vendor-stat-label">Matching Products</span>
          </div>
          <div className="vendor-stat-item">
            <span className="vendor-stat-num">{page} / {totalPages}</span>
            <span className="vendor-stat-label">Current Page</span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="vendor-stock-controls">
        <div className="vendor-stock-search-row">
          <div className="vendor-search-input-wrap">
            <Search className="vendor-search-icon" size={14} />
            <input
              type="text"
              className="vendor-stock-search-input"
              placeholder="Search designs, SKU, category..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <button
            type="button"
            className={`vendor-filter-tab ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => {
              setStatusFilter('all');
              setPage(1);
            }}
          >
            All
          </button>
          <button
            type="button"
            className={`vendor-filter-tab ready-tab ${statusFilter === 'ready-stock' ? 'active' : ''}`}
            onClick={() => {
              setStatusFilter('ready-stock');
              setPage(1);
            }}
          >
            Ready
          </button>
          <button
            type="button"
            className={`vendor-filter-tab preorder-tab ${statusFilter === 'pre-order' ? 'active' : ''}`}
            onClick={() => {
              setStatusFilter('pre-order');
              setPage(1);
            }}
          >
            Pre-Order
          </button>
          <button
            type="button"
            className={`vendor-filter-tab out-tab ${statusFilter === 'out-of-stock' ? 'active' : ''}`}
            onClick={() => {
              setStatusFilter('out-of-stock');
              setPage(1);
            }}
          >
            Out
          </button>
          <button
            type="button"
            className={`vendor-filter-tab backsoon-tab ${statusFilter === 'back-soon' ? 'active' : ''}`}
            onClick={() => {
              setStatusFilter('back-soon');
              setPage(1);
            }}
          >
            Back Soon
          </button>
        </div>
      </div>

      {errorMsg && (
        <div style={{ padding: '10px 14px', marginBottom: '12px', borderRadius: '8px', background: 'var(--admin-danger-bg)', color: 'var(--admin-danger)', fontSize: 'var(--text-sm)' }}>
          {errorMsg}
        </div>
      )}

      {/* Products Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px', color: 'var(--color-text-muted)' }}>
          <RefreshCw size={24} className="spin" style={{ margin: '0 auto 12px' }} />
          <p>Loading vendor catalog...</p>
        </div>
      ) : products.length === 0 ? (
        <div className="vendor-stock-empty">
          <Boxes size={36} style={{ color: 'var(--slate-700)', margin: '0 auto 8px' }} />
          <h4>No Products Found</h4>
          <p>No products match your current search or status filter.</p>
        </div>
      ) : (
        <>
          <div className="vendor-stock-grid">
            {products.map((product) => {
              const pKey = product.id || product.legacy_id || product.sku;
              const activeStatus = product.stock_status || 'ready-stock';
              const lastUpdatedText = formatISTDateTime(product.updated_at);
              const imageUrls = Array.isArray(product.images)
                ? product.images
                    .map((img) =>
                      typeof img === 'string'
                        ? img.trim()
                        : String(img?.url || img?.src || '').trim()
                    )
                    .filter(Boolean)
                : [];
              const rawImageUrl =
                String(product.card_image || '').trim() ||
                imageUrls[1] ||
                imageUrls[0] ||
                '';
              const image = rawImageUrl
                ? (getOptimizedImageUrl(rawImageUrl, 'card') || rawImageUrl)
                : fallbackProductImage;
              const linkId = product.legacy_id || product.id;

              return (
                <div className="vendor-product-card" key={pKey}>
                  <AppLink to="product" productId={linkId} className="vendor-card-main vendor-card-link">
                    <div className="vendor-card-img-wrap">
                      <img
                        src={image}
                        alt={product.title || product.sku}
                        className="vendor-card-img"
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.src = fallbackProductImage;
                        }}
                      />
                    </div>
                    <div className="vendor-card-meta">
                      <div className="vendor-card-code-row">
                        <span className="vendor-card-code">{product.sku || product.legacy_id || product.id}</span>
                        <span className="vendor-card-category">{product.category || 'Saree'}</span>
                      </div>
                      {(product.vendor_code || product.partner_name) && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: 'var(--text-xs)', background: 'var(--slate-100)', padding: '2px 8px', borderRadius: '4px', color: 'var(--neutral-600)', fontWeight: '600', margin: '3px 0' }}>
                          {product.vendor_code && <span style={{ fontFamily: 'monospace', color: 'var(--neutral-880)', background: 'var(--slate-200)', padding: '0 4px', borderRadius: '2px' }}>{product.vendor_code}</span>}
                          <span>{product.partner_name || 'Loom Partner'}</span>
                        </div>
                      )}
                      <div className="vendor-card-title" title={product.title}>
                        {product.title}
                      </div>
                      {product.total_stock_qty != null && (
                        <div className="vendor-card-details">
                          <span>Stock Qty: {product.total_stock_qty}</span>
                        </div>
                      )}
                    </div>
                  </AppLink>

                  <div className="vendor-stock-action-block">
                    <div className="vendor-stock-options-label">Stock Availability:</div>

                    <div className="vendor-stock-options-grid">
                      {STOCK_STATUS_OPTIONS.map((opt) => {
                        const isSelected = activeStatus === opt.key;
                        const optClass =
                          opt.key === 'ready-stock'
                            ? 'ready'
                            : opt.key === 'pre-order'
                              ? 'preorder'
                              : opt.key === 'out-of-stock'
                                ? 'outofstock'
                                : 'backsoon';

                        return (
                          <button
                            key={opt.key}
                            type="button"
                            className={`vendor-stock-radio-btn ${optClass} ${isSelected ? 'selected' : ''}`}
                            onClick={() => void handleStatusChange(product, opt.key)}
                            disabled={savingId === pKey}
                            aria-pressed={isSelected}
                          >
                            <div className="vendor-stock-radio-dot" />
                            <span className="vendor-stock-radio-text">
                              {opt.number}. {opt.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="vendor-stock-footer-row">
                      <div className="vendor-timestamp-text">
                        <Clock size={12} />
                        {lastUpdatedText ? (
                          <span>Last updated: <span className="vendor-timestamp-val">{lastUpdatedText}</span></span>
                        ) : (
                          <span style={{ fontStyle: 'italic', color: 'var(--color-text-muted)' }}>Default availability</span>
                        )}
                      </div>

                      {justSavedId === pKey && (
                        <div className="vendor-saved-indicator">
                          <Check size={13} /> Saved
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          <div
            className="vendor-stock-pagination"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              marginTop: '20px',
              paddingTop: '16px',
              borderTop: '1px solid var(--slate-200)',
              fontSize: 'var(--text-sm)',
              color: 'var(--color-text-muted)',
            }}
          >
            <span>
              Showing <strong>{Math.min((page - 1) * PAGE_LIMIT + 1, total)}</strong>–<strong>{Math.min(page * PAGE_LIMIT, total)}</strong> of <strong>{total}</strong> products
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                className="vendor-filter-tab"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </button>
              <span style={{ fontWeight: '600', color: 'var(--neutral-880)' }}>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className="vendor-filter-tab"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
