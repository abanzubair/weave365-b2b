/**
 * @file SellerUploadsModeration.jsx
 * @description Admin Moderation Dashboard for Seller Product Uploads.
 * Enables Weave365 administrators to inspect multi-color single-design uploads,
 * verify Cloudflare R2 bucket images, review attributes and Suit components,
 * and approve products to immediately publish them to the live storefront catalog.
 */

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Boxes,
  Search,
  CheckCircle2,
  Clock,
  RefreshCw,
  Filter,
  Check,
  X,
  Eye,
  Tag,
  AlertCircle,
  ExternalLink,
  ChevronRight,
  ChevronLeft,
  Layers,
} from '../../components/icons.jsx';
import AdminLoadingScreen from './AdminLoadingScreen.jsx';
import { adminProductsFetch } from '../../components/admin/products/apiClient.js';
import { fallbackProductImage } from '../../storefrontShared.jsx';
import { clearProductDataCache } from '../../productData.js';
import { extractImagePath } from '../../utils/imageOptimizer.js';

function getDesignR2Folder(item) {
  const sampleUrl =
    item?.cover_image ||
    item?.colors?.[0]?.image_url ||
    (Array.isArray(item?.images) ? item.images[0] : '') ||
    '';
  const path = extractImagePath(sampleUrl);
  if (!path || !path.includes('/')) return '';
  const parts = path.split('/').filter(Boolean);
  if (parts.length <= 1) return '';
  return parts.slice(0, -1).join('/');
}

export function SellerUploadsModeration() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('submitted'); // default to pending submissions
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Selected product for detailed modal inspection
  const [inspectItem, setInspectItem] = useState(null);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [rejectNote, setRejectNote] = useState('');
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [actionMessage, setActionMessage] = useState('');

  // Active color preview in inspector modal
  const [activePreviewIndex, setActivePreviewIndex] = useState(0);

  // Fetch all seller uploads
  const loadSellerProducts = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const data = await adminProductsFetch('/api/admin/products/seller-submissions?status=all');
      const list = Array.isArray(data?.submissions)
        ? data.submissions
        : Array.isArray(data?.products)
          ? data.products
          : [];
      setProducts(list);
    } catch (err) {
      console.error('Failed to load seller products for moderation:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadSellerProducts();
  }, [loadSellerProducts]);

  // Compute status metrics
  const metrics = useMemo(() => {
    const total = products.length;
    const submitted = products.filter((p) => p.status === 'submitted' || !p.status).length;
    const approved = products.filter((p) => p.status === 'approved').length;
    const rejected = products.filter((p) => p.status === 'rejected').length;
    return { total, submitted, approved, rejected };
  }, [products]);

  // Filter products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      // Status filter
      if (statusFilter !== 'all') {
        const itemStatus = p.status || 'submitted';
        if (itemStatus !== statusFilter) return false;
      }

      // Category filter
      if (categoryFilter !== 'all') {
        if (String(p.category || '').toLowerCase() !== categoryFilter.toLowerCase()) return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const skuMatch = String(p.sku || '').toLowerCase().includes(q);
        const sellerMatch = String(p.seller_code || '').toLowerCase().includes(q) || String(p.seller_name || '').toLowerCase().includes(q);
        const fabricMatch = String(p.fabric || '').toLowerCase().includes(q);
        const titleMatch = String(p.title || '').toLowerCase().includes(q);
        if (!skuMatch && !sellerMatch && !fabricMatch && !titleMatch) return false;
      }

      return true;
    });
  }, [products, statusFilter, categoryFilter, searchQuery]);

  // Approve product action
  const handleApprove = async (item) => {
    if (!item?.id || actionLoadingId) return;
    setActionLoadingId(item.id);
    setActionMessage('');

    try {
      await adminProductsFetch('/api/admin/seller-products', {
        method: 'PATCH',
        body: JSON.stringify({
          id: item.id,
          status: 'approved',
        }),
      });

      clearProductDataCache();

      // Update local state
      setProducts((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, status: 'approved' } : p))
      );
      if (inspectItem?.id === item.id) {
        setInspectItem((prev) => ({ ...prev, status: 'approved' }));
      }
      setActionMessage(`Product ${item.sku} approved and published to live website.`);
    } catch (err) {
      alert(`Approval error: ${err.message}`);
    } finally {
      setActionLoadingId(null);
    }
  };

  // Reject product action
  const handleReject = async (item) => {
    if (!item?.id || actionLoadingId) return;
    setActionLoadingId(item.id);
    setActionMessage('');

    try {
      await adminProductsFetch('/api/admin/seller-products', {
        method: 'PATCH',
        body: JSON.stringify({
          id: item.id,
          status: 'rejected',
          admin_notes: rejectNote.trim() || undefined,
        }),
      });

      clearProductDataCache();

      setProducts((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, status: 'rejected', admin_notes: rejectNote.trim() } : p))
      );
      if (inspectItem?.id === item.id) {
        setInspectItem((prev) => ({ ...prev, status: 'rejected', admin_notes: rejectNote.trim() }));
      }
      setShowRejectInput(false);
      setRejectNote('');
      setActionMessage(`Product ${item.sku} marked as rejected.`);
    } catch (err) {
      alert(`Rejection error: ${err.message}`);
    } finally {
      setActionLoadingId(null);
    }
  };

  // Open inspector modal
  const openInspector = (item) => {
    setInspectItem(item);
    setActivePreviewIndex(0);
    setShowRejectInput(false);
    setRejectNote(item.admin_notes || '');
    setActionMessage('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--admin-space-5)' }}>
      {/* 1. Header Toolbar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--admin-space-3)' }}>
        <div>
          <h2 style={{ fontSize: 'var(--text-md)', fontWeight: 'var(--fw-bold)', margin: 0, color: 'var(--admin-text-heading)' }}>
            Seller Product Uploads & Moderation
          </h2>
          <p style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', margin: 'var(--admin-space-1) 0 0 0' }}>
            Review single-design products uploaded by loom partners. Only approved products are visible on the website.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadSellerProducts(true)}
          disabled={refreshing}
          className="admin-btn-refresh-partners"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 'var(--radius-btn)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', background: 'var(--admin-surface-muted)', border: '1px solid var(--admin-border-strong)', cursor: 'pointer' }}
        >
          <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh Uploads'}</span>
        </button>
      </div>

      {/* 2. Metrics Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 'var(--admin-space-3)' }}>
        <div
          onClick={() => setStatusFilter('submitted')}
          style={{
            background: statusFilter === 'submitted' ? 'var(--admin-warning-bg)' : 'var(--admin-surface)',
            border: `1px solid ${statusFilter === 'submitted' ? 'var(--admin-warning)' : 'var(--admin-border)'}`,
            borderRadius: 'var(--admin-radius-lg)',
            padding: '14px 18px',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-warning-text)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Pending Approval
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--admin-space-2)', marginTop: 'var(--admin-space-1)' }}>
            <strong style={{ fontSize: 'var(--text-xl)', color: 'var(--admin-warning-text)' }}>{metrics.submitted}</strong>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-warning-text)' }}>Needs Review</span>
          </div>
        </div>

        <div
          onClick={() => setStatusFilter('approved')}
          style={{
            background: statusFilter === 'approved' ? 'var(--admin-success-bg)' : 'var(--admin-surface)',
            border: `1px solid ${statusFilter === 'approved' ? 'var(--admin-success)' : 'var(--admin-border)'}`,
            borderRadius: 'var(--admin-radius-lg)',
            padding: '14px 18px',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-success-text)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Approved & Live
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--admin-space-2)', marginTop: 'var(--admin-space-1)' }}>
            <strong style={{ fontSize: 'var(--text-xl)', color: 'var(--admin-success-text)' }}>{metrics.approved}</strong>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-success-text)' }}>On Storefront</span>
          </div>
        </div>

        <div
          onClick={() => setStatusFilter('rejected')}
          style={{
            background: statusFilter === 'rejected' ? 'var(--admin-danger-bg)' : 'var(--admin-surface)',
            border: `1px solid ${statusFilter === 'rejected' ? 'var(--admin-danger)' : 'var(--admin-border)'}`,
            borderRadius: 'var(--admin-radius-lg)',
            padding: '14px 18px',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-danger-text)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Rejected
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--admin-space-2)', marginTop: 'var(--admin-space-1)' }}>
            <strong style={{ fontSize: 'var(--text-xl)', color: 'var(--admin-danger-text)' }}>{metrics.rejected}</strong>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-danger-text)' }}>Changes Requested</span>
          </div>
        </div>

        <div
          onClick={() => setStatusFilter('all')}
          style={{
            background: statusFilter === 'all' ? 'var(--admin-surface-muted)' : 'var(--admin-surface)',
            border: `1px solid ${statusFilter === 'all' ? 'var(--admin-text-secondary)' : 'var(--admin-border)'}`,
            borderRadius: 'var(--admin-radius-lg)',
            padding: '14px 18px',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            All Uploads
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--admin-space-2)', marginTop: 'var(--admin-space-1)' }}>
            <strong style={{ fontSize: 'var(--text-xl)', color: 'var(--admin-text-heading)' }}>{metrics.total}</strong>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>Total Submissions</span>
          </div>
        </div>
      </div>

      {/* 3. Filter & Search Controls */}
      <div style={{ display: 'flex', gap: 'var(--admin-space-3)', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 220 }}>
          <Search size={15} style={{ position: 'absolute', left: 'var(--admin-space-3)', top: 'var(--admin-space-3)', color: 'var(--admin-text-dim)' }} />
          <input
            type="text"
            placeholder="Search by SKU, Seller Code, Fabric, Title..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: '100%', padding: '9px 12px 9px 34px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border-strong)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', outline: 'none' }}
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          style={{ padding: '9px 14px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border-strong)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', background: 'var(--admin-surface)', outline: 'none' }}
        >
          <option value="all">All Categories</option>
          <option value="Saree">Saree (1)</option>
          <option value="Suit">Suit (2)</option>
          <option value="Dupatta">Dupatta (3)</option>
          <option value="Lehenga">Lehenga (4)</option>
          <option value="Gharara">Gharara (5)</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ padding: '9px 14px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border-strong)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', background: 'var(--admin-surface)', outline: 'none' }}
        >
          <option value="all">All Statuses ({metrics.total})</option>
          <option value="submitted">Pending Approval ({metrics.submitted})</option>
          <option value="approved">Approved & Live ({metrics.approved})</option>
          <option value="rejected">Rejected ({metrics.rejected})</option>
        </select>
      </div>

      {actionMessage && (
        <div style={{ background: 'var(--admin-success-bg)', border: '1px solid var(--admin-success-border)', color: 'var(--admin-success-text)', padding: '10px 16px', borderRadius: 'var(--admin-radius-md)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} />
          <span>{actionMessage}</span>
        </div>
      )}

      {/* 4. Products Table / List */}
      {loading ? (
        <AdminLoadingScreen
          compact
          title="Loading Seller Product Submissions..."
          subtitle="Fetching submitted products and artisan details for moderation…"
        />
      ) : filteredProducts.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 0', background: 'var(--admin-surface)', borderRadius: 'var(--admin-radius-lg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text-muted)' }}>
          <Boxes size={36} style={{ opacity: 0.3, marginBottom: 'var(--admin-space-2)' }} />
          <p style={{ margin: 0, fontWeight: 'var(--fw-semibold)' }}>No products found</p>
          <p style={{ margin: 'var(--admin-space-1) 0 0 0', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
            {statusFilter === 'submitted' ? 'No pending seller submissions at this moment.' : 'Try adjusting your search or filters.'}
          </p>
        </div>
      ) : (
        <div style={{ background: 'var(--admin-surface)', borderRadius: 'var(--admin-radius-lg)', border: '1px solid var(--admin-border)', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
            <thead>
              <tr style={{ background: 'var(--admin-surface-subtle)', borderBottom: '1px solid var(--admin-border)', color: 'var(--admin-text-secondary)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>Photo</th>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>SKU</th>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>Seller</th>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>Category & Details</th>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>Colors</th>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>Status</th>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((p) => {
                const colors = Array.isArray(p.colors) ? p.colors : [];
                const isPending = !p.status || p.status === 'submitted';
                const isApproved = p.status === 'approved';
                return (
                  <tr key={p.id} style={{ borderBottom: '1px solid var(--admin-surface-muted)', verticalAlign: 'middle' }}>
                    <td style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', width: 64 }}>
                      <div
                        onClick={() => openInspector(p)}
                        style={{
                          width: 48,
                          height: 60,
                          borderRadius: 'var(--admin-radius-sm)',
                          overflow: 'hidden',
                          background: 'var(--admin-surface-muted)',
                          cursor: 'pointer',
                          border: '1px solid var(--admin-border)',
                        }}
                      >
                        <img
                          src={p.cover_image || colors[0]?.image_url || fallbackProductImage}
                          alt={p.sku}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          onError={(e) => {
                            e.currentTarget.src = fallbackProductImage;
                          }}
                        />
                      </div>
                    </td>
                    <td style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>
                      <strong style={{ fontFamily: 'monospace', fontSize: 'var(--text-sm)', color: 'var(--admin-text-heading)' }}>{p.sku}</strong>
                    </td>
                    <td style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>
                      <span style={{ fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-primary)', display: 'block' }}>{p.seller_code}</span>
                      <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>{p.seller_name || 'Artisan Partner'}</span>
                    </td>
                    <td style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-heading)' }}>{p.category}</span>
                        <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>
                          {p.fabric} • {p.work}
                        </span>
                        <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-dim)' }}>
                          {p.weave} • {p.pattern}
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--admin-space-1)' }}>
                        {colors.slice(0, 3).map((c, i) => (
                          <span
                            key={i}
                            style={{
                              background: 'var(--admin-surface-muted)',
                              border: '1px solid var(--admin-border)',
                              padding: '2px 6px',
                              borderRadius: 'var(--admin-radius-xs)',
                              fontSize: 'var(--text-xs)',
                              fontWeight: 'var(--fw-small)',
                              color: 'var(--admin-text-secondary)',
                            }}
                          >
                            {c.color}
                          </span>
                        ))}
                        {colors.length > 3 && (
                          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', alignSelf: 'center' }}>
                            +{colors.length - 3} more
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: 'var(--admin-space-3) var(--admin-space-4)' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: 'var(--admin-radius-full)',
                          fontSize: 'var(--text-xs)',
                          fontWeight: 'var(--fw-bold)',
                          textTransform: 'uppercase',
                          background: isApproved ? 'var(--admin-success-bg)' : p.status === 'rejected' ? 'var(--admin-danger-bg)' : 'var(--admin-warning-bg)',
                          color: isApproved ? 'var(--admin-success-text)' : p.status === 'rejected' ? 'var(--admin-danger-text)' : 'var(--admin-warning-text)',
                          border: `1px solid ${isApproved ? 'var(--admin-success-border)' : p.status === 'rejected' ? 'var(--admin-danger-border)' : 'var(--admin-warning-border)'}`,
                        }}
                      >
                        {isApproved ? 'Approved & Live' : p.status === 'rejected' ? 'Rejected' : 'Pending'}
                      </span>
                    </td>
                    <td style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 'var(--admin-space-2)' }}>
                        <button
                          type="button"
                          onClick={() => openInspector(p)}
                          style={{
                            background: 'var(--admin-surface-subtle)',
                            border: '1px solid var(--admin-border-strong)',
                            borderRadius: 'var(--admin-radius-sm)',
                            padding: '6px 12px',
                            fontSize: 'var(--text-xs)',
                            fontWeight: 'var(--fw-semibold)',
                            color: 'var(--admin-text-secondary)',
                            cursor: 'pointer',
                          }}
                        >
                          Review
                        </button>
                        {!isApproved && (
                          <button
                            type="button"
                            onClick={() => handleApprove(p)}
                            disabled={actionLoadingId === p.id}
                            style={{
                              background: 'var(--admin-success)',
                              border: 'none',
                              borderRadius: 'var(--admin-radius-sm)',
                              padding: '6px 12px',
                              fontSize: 'var(--text-xs)',
                              fontWeight: 'var(--fw-bold)',
                              color: 'var(--admin-surface)',
                              cursor: 'pointer',
                            }}
                          >
                            {actionLoadingId === p.id ? '...' : 'Approve'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 5. Full Inspection & Review Modal */}
      {inspectItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectItem(null);
          }}
        >
          <div
            style={{
              background: 'var(--admin-surface)',
              borderRadius: 'var(--admin-radius-xl)',
              width: '100%',
              maxWidth: 900,
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: 'var(--admin-shadow-modal)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '20px 24px',
                borderBottom: '1px solid var(--admin-border)',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 'var(--text-md)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-heading)' }}>
                    Review SKU: {inspectItem.sku}
                  </h3>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: 'var(--admin-radius-full)',
                      fontSize: 'var(--text-xs)',
                      fontWeight: 'var(--fw-bold)',
                      textTransform: 'uppercase',
                      background: inspectItem.status === 'approved' ? 'var(--admin-success-bg)' : inspectItem.status === 'rejected' ? 'var(--admin-danger-bg)' : 'var(--admin-warning-bg)',
                      color: inspectItem.status === 'approved' ? 'var(--admin-success-text)' : inspectItem.status === 'rejected' ? 'var(--admin-danger-text)' : 'var(--admin-warning-text)',
                    }}
                  >
                    {inspectItem.status || 'submitted'}
                  </span>
                </div>
                <p style={{ margin: 'var(--admin-space-1) 0 0 0', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>
                  Submitted by {inspectItem.seller_code} ({inspectItem.seller_name || 'Vendor'}) on{' '}
                  {new Date(inspectItem.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--admin-text-muted)' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: 'var(--admin-space-6)', display: 'grid', gridTemplateColumns: 'minmax(280px, 340px) 1fr', gap: 'var(--admin-space-6)' }}>
              {/* Left Column: Image Viewer */}
              <div>
                {/* Main Large Image */}
                <div
                  style={{
                    width: '100%',
                    aspectRatio: '3 / 4',
                    borderRadius: 'var(--admin-radius-lg)',
                    overflow: 'hidden',
                    background: 'var(--admin-surface-muted)',
                    border: '1px solid var(--admin-border)',
                    position: 'relative',
                  }}
                >
                  <img
                    src={
                      inspectItem.colors?.[activePreviewIndex]?.image_url ||
                      inspectItem.images?.[activePreviewIndex] ||
                      inspectItem.cover_image ||
                      fallbackProductImage
                    }
                    alt={inspectItem.sku}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    onError={(e) => {
                      e.currentTarget.src = fallbackProductImage;
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 8,
                      left: 8,
                      background: 'rgba(0, 0, 0, 0.75)',
                      color: 'var(--admin-surface)',
                      padding: '3px 8px',
                      borderRadius: 'var(--admin-radius-sm)',
                      fontSize: 'var(--text-xs)',
                      fontWeight: 'var(--fw-semibold)',
                    }}
                  >
                    {inspectItem.colors?.[activePreviewIndex]?.color || `Photo ${activePreviewIndex + 1}`}
                  </div>
                </div>

                {/* Thumbnails list */}
                <div style={{ display: 'flex', gap: 'var(--admin-space-2)', marginTop: 'var(--admin-space-2)', overflowX: 'auto', paddingBottom: 'var(--admin-space-1)' }}>
                  {(inspectItem.colors || []).map((c, i) => (
                    <div
                      key={i}
                      onClick={() => setActivePreviewIndex(i)}
                      style={{
                        width: 52,
                        height: 64,
                        borderRadius: 'var(--admin-radius-sm)',
                        overflow: 'hidden',
                        cursor: 'pointer',
                        border: `2px solid ${activePreviewIndex === i ? 'var(--admin-info)' : 'var(--admin-border)'}`,
                        flexShrink: 0,
                      }}
                    >
                      <img
                        src={c.image_url || fallbackProductImage}
                        alt={c.color}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        onError={(e) => {
                          e.currentTarget.src = fallbackProductImage;
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Right Column: Attribute Details */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--admin-space-4)' }}>
                <div>
                  <h4 style={{ margin: '0 0 var(--admin-space-2) 0', fontSize: 'var(--text-base)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-heading)' }}>
                    {inspectItem.title}
                  </h4>
                  {inspectItem.wholesale_price && (
                    <div style={{ fontSize: 'var(--text-base)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-success)' }}>
                      ₹{Number(inspectItem.wholesale_price).toLocaleString('en-IN')}{' '}
                      <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-medium)', color: 'var(--admin-text-muted)' }}>per piece (B2B)</span>
                    </div>
                  )}
                  {getDesignR2Folder(inspectItem) && (
                    <div style={{ marginTop: 6, fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', wordBreak: 'break-all' }}>
                      <span>R2 Folder: </span>
                      <code style={{ color: 'var(--admin-text-secondary)' }}>{getDesignR2Folder(inspectItem)}/</code>
                    </div>
                  )}
                </div>

                {/* Attributes Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, background: 'var(--admin-surface-subtle)', padding: 16, borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
                  <div>
                    <span style={{ color: 'var(--admin-text-muted)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', textTransform: 'uppercase', display: 'block' }}>Category</span>
                    <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectItem.category}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--admin-text-muted)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', textTransform: 'uppercase', display: 'block' }}>Fabric</span>
                    <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectItem.fabric}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--admin-text-muted)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', textTransform: 'uppercase', display: 'block' }}>Work</span>
                    <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectItem.work}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--admin-text-muted)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', textTransform: 'uppercase', display: 'block' }}>Pattern</span>
                    <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectItem.pattern}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--admin-text-muted)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', textTransform: 'uppercase', display: 'block' }}>Weave</span>
                    <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectItem.weave}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--admin-text-muted)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', textTransform: 'uppercase', display: 'block' }}>Purity & Type</span>
                    <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectItem.purity} • {inspectItem.type}</strong>
                  </div>
                </div>

                {/* Suit Breakdown if Suit */}
                {String(inspectItem.category).toLowerCase() === 'suit' && (
                  <div style={{ background: 'var(--admin-metric-purple-bg)', border: '1px solid var(--admin-metric-purple-border)', borderRadius: 'var(--admin-radius-md)', padding: 14 }}>
                    <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-metric-purple)', display: 'block', marginBottom: 8 }}>
                      Suit Component Fabrics
                    </span>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)' }}>
                      <div>
                        <span style={{ color: 'var(--admin-metric-purple)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', display: 'block' }}>Top Fabric:</span>
                        <strong>{inspectItem.fabric_top || 'N/A'}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--admin-metric-purple)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', display: 'block' }}>Bottom Fabric:</span>
                        <strong>{inspectItem.fabric_bottom || 'N/A'}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--admin-metric-purple)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', display: 'block' }}>Dupatta Fabric:</span>
                        <strong>{inspectItem.fabric_dupatta || 'N/A'}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* Color Variations Breakdown */}
                <div>
                  <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-secondary)', textTransform: 'uppercase', display: 'block', marginBottom: 'var(--admin-space-2)' }}>
                    Color Variations & Variant SKUs
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--admin-space-1)' }}>
                    {(inspectItem.colors || []).map((c, i) => (
                      <div
                        key={i}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '6px 12px',
                          background: 'var(--admin-surface-subtle)',
                          borderRadius: 'var(--admin-radius-sm)',
                          fontSize: 'var(--text-xs)',
                          fontWeight: 'var(--fw-small)',
                        }}
                      >
                        <span>
                          <strong>{c.color}</strong> {c.is_cover && <span style={{ color: 'var(--admin-info)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)' }}>(Cover)</span>}
                        </span>
                        <code style={{ color: 'var(--admin-text-secondary)', fontWeight: 'var(--fw-semibold)' }}>{c.sku || `${inspectItem.sku}-${i + 1}`}</code>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Admin Notes / Rejection input */}
                {showRejectInput && (
                  <div style={{ marginTop: 8 }}>
                    <label style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-danger-text)', display: 'block', marginBottom: 'var(--admin-space-1)' }}>
                      Rejection Reason / Notes for Seller:
                    </label>
                    <textarea
                      rows={2}
                      value={rejectNote}
                      onChange={(e) => setRejectNote(e.target.value)}
                      placeholder="e.g. Please upload higher resolution pallu photo..."
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-danger-border)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', outline: 'none' }}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '16px 24px',
                borderTop: '1px solid var(--admin-border)',
                background: 'var(--admin-surface-subtle)',
                borderRadius: '0 0 var(--admin-radius-xl) var(--admin-radius-xl)',
              }}
            >
              <div>
                {!showRejectInput ? (
                  <button
                    type="button"
                    onClick={() => setShowRejectInput(true)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--admin-danger)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-semibold)', cursor: 'pointer' }}
                  >
                    Reject Design...
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: 'var(--admin-space-2)' }}>
                    <button
                      type="button"
                      onClick={() => handleReject(inspectItem)}
                      disabled={actionLoadingId === inspectItem.id}
                      style={{ background: 'var(--admin-danger)', color: 'var(--admin-surface)', border: 'none', borderRadius: 'var(--radius-btn)', padding: '8px 16px', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-bold)', cursor: 'pointer' }}
                    >
                      Confirm Rejection
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRejectInput(false)}
                      style={{ background: 'var(--admin-surface-muted)', color: 'var(--admin-text-secondary)', border: 'none', borderRadius: 'var(--radius-btn)', padding: 'var(--admin-space-2) var(--admin-space-3)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', cursor: 'pointer' }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 'var(--admin-space-3)' }}>
                <button
                  type="button"
                  onClick={() => setInspectItem(null)}
                  style={{ background: 'var(--admin-surface)', border: '1px solid var(--admin-border-strong)', borderRadius: 'var(--radius-btn)', padding: '8px 18px', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-secondary)', cursor: 'pointer' }}
                >
                  Close
                </button>
                {inspectItem.status !== 'approved' && (
                  <button
                    type="button"
                    onClick={() => handleApprove(inspectItem)}
                    disabled={actionLoadingId === inspectItem.id}
                    style={{ background: 'var(--admin-success)', color: 'var(--admin-surface)', border: 'none', borderRadius: 'var(--radius-btn)', padding: '8px 22px', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-bold)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <CheckCircle2 size={16} />
                    <span>{actionLoadingId === inspectItem.id ? 'Approving...' : 'Approve & Publish Live'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
