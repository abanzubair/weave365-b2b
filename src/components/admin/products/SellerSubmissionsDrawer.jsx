/**
 * @file SellerSubmissionsDrawer.jsx
 * @description Slide-over drawer for reviewing pending seller submissions and
 * importing them into the master catalog in one click.
 */
import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, RefreshCw, Check, ArrowRight } from '../../icons.jsx';
import { fallbackProductImage } from '../../../storefrontShared.jsx';
import { clearProductDataCache } from '../../../productData.js';
import { adminProductsFetch, formatInr } from './apiClient.js';

export default function SellerSubmissionsDrawer({
  open,
  onClose,
  onImportedProduct,
  onRejectedProduct,
  onCountChange,
}) {
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [importingId, setImportingId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [error, setError] = useState('');

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminProductsFetch('/api/admin/products/seller-submissions?status=submitted');
      const list = Array.isArray(data?.submissions)
        ? data.submissions
        : Array.isArray(data?.products)
          ? data.products
          : [];
      setSubmissions(list);
      onCountChange?.(list.length);
    } catch (err) {
      setError(err.message || 'Failed to load seller submissions');
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    if (open) {
      void loadSubmissions();
    }
  }, [open, loadSubmissions]);

  const handleReview = async (upload) => {
    if (!upload?.id || importingId) return;
    setImportingId(upload.id);
    setError('');
    try {
      const data = await adminProductsFetch(`/api/admin/products/from-seller-upload/${upload.id}`, {
        method: 'POST',
        body: JSON.stringify({ mode: 'review' }),
      });
      onImportedProduct?.(data?.product || null);
    } catch (err) {
      setError(err.message || 'Failed to open seller upload for review');
    } finally {
      setImportingId(null);
    }
  };

  const handleReject = async (upload) => {
    if (!upload?.id || importingId) return;
    setImportingId(upload.id);
    setError('');
    try {
      await adminProductsFetch('/api/admin/seller-products', {
        method: 'PATCH',
        body: JSON.stringify({
          id: upload.id,
          status: 'rejected',
          admin_notes: rejectReason.trim() || undefined,
        }),
      });
      clearProductDataCache();
      setSubmissions((prev) => {
        const next = prev.filter((item) => item.id !== upload.id);
        onCountChange?.(next.length);
        return next;
      });
      setRejectingId(null);
      setRejectReason('');
      onRejectedProduct?.(upload);
    } catch (err) {
      setError(err.message || 'Failed to reject seller upload');
    } finally {
      setImportingId(null);
    }
  };

  if (!open) return null;

  return createPortal(
    <div className="ap-drawer-overlay" onClick={onClose}>
      <div className="ap-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="ap-card-header">
          <div>
            <h3 className="ap-card-title">Pending Seller Submissions</h3>
            <span className="ap-helper">{submissions.length} awaiting catalog import</span>
          </div>
          <div style={{ display: 'flex', gap: 'var(--admin-space-2)' }}>
            <button
              type="button"
              className="ap-btn ap-btn-icon"
              onClick={loadSubmissions}
              disabled={loading}
              title="Refresh"
            >
              <RefreshCw size={15} />
            </button>
            <button type="button" className="ap-btn ap-btn-icon" onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="ap-drawer-body">
          {error && <div className="ap-banner-error"><span>{error}</span></div>}

          {loading ? (
            <div className="ap-empty-state">Loading seller submissions…</div>
          ) : submissions.length === 0 ? (
            <div className="ap-empty-state">
              <Check size={24} />
              <div style={{ marginTop: 'var(--admin-space-2)' }}>
                All caught up! No pending seller submissions.
              </div>
            </div>
          ) : (
            submissions.map((item) => {
              const thumb =
                item.cover_image ||
                item.image_url ||
                (Array.isArray(item.images) && item.images[0]?.url) ||
                (Array.isArray(item.images) && typeof item.images[0] === 'string' ? item.images[0] : '') ||
                fallbackProductImage;
              const isBusy = importingId === item.id;
              const colorCount = Array.isArray(item.colors) ? item.colors.length : 0;

              return (
                <div key={item.id} className="ap-submission-card">
                  <img
                    src={thumb}
                    alt={item.title || item.sku || 'Seller upload'}
                    className="ap-thumb"
                    onError={(e) => {
                      e.target.src = fallbackProductImage;
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 'var(--admin-font-semibold)', fontSize: 'var(--admin-text-sm)', color: 'var(--admin-text-heading)' }}>
                      {item.title || `${item.fabric || ''} ${item.category || 'Product'}`.trim()}
                    </div>
                    <div className="ap-product-sub">
                      <span>SKU: {item.sku || '—'}</span>
                      {item.seller_code && <span>· {item.seller_code}</span>}
                      {item.seller_name && <span>({item.seller_name})</span>}
                    </div>
                    <div className="ap-product-sub">
                      {item.category && <span>{item.category}</span>}
                      {colorCount > 0 && <span>· {colorCount} color{colorCount === 1 ? '' : 's'}</span>}
                      {(item.wholesale_price ?? item.price_inr) != null && (
                        <span>· {formatInr(item.wholesale_price ?? item.price_inr)}</span>
                      )}
                    </div>
                    {rejectingId === item.id ? (
                      <div style={{ marginTop: 'var(--admin-space-2)', display: 'flex', flexDirection: 'column', gap: 'var(--admin-space-2)' }}>
                        <input
                          type="text"
                          className="ap-input"
                          placeholder="Rejection reason (optional)..."
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                        />
                        <div style={{ display: 'flex', gap: 'var(--admin-space-2)' }}>
                          <button
                            type="button"
                            className="ap-btn ap-btn-danger ap-btn-sm"
                            disabled={isBusy}
                            onClick={() => handleReject(item)}
                          >
                            {isBusy ? 'Rejecting…' : 'Confirm Reject'}
                          </button>
                          <button
                            type="button"
                            className="ap-btn ap-btn-sm"
                            disabled={isBusy}
                            onClick={() => {
                              setRejectingId(null);
                              setRejectReason('');
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ marginTop: 'var(--admin-space-2)', display: 'flex', flexWrap: 'wrap', gap: 'var(--admin-space-2)' }}>
                        <button
                          type="button"
                          className="ap-btn ap-btn-primary ap-btn-sm"
                          disabled={isBusy}
                          onClick={() => handleReview(item)}
                        >
                          <span>{isBusy ? 'Opening…' : 'Review'}</span>
                          <ArrowRight size={13} />
                        </button>
                        <button
                          type="button"
                          className="ap-btn ap-btn-sm"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectingId(item.id);
                            setRejectReason('');
                          }}
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
