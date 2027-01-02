/**
 * @file ProductsListView.jsx
 * @description Shopify-style Admin Products list with search, status tabs,
 * facet filters, inline stock quick-edit popover, row actions, and pagination.
 */
import { useState } from 'react';
import {
  Search,
  Plus,
  ArrowUpTrayIcon,
  Download,
  Inbox,
  PencilSquareIcon,
  DocumentDuplicateIcon,
  ExternalLink,
  ArchiveBoxIcon,
  Trash2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from '../../icons.jsx';
import { getProductCategorySlug } from '../../../config.js';
import { fallbackProductImage } from '../../../storefrontShared.jsx';
import { clearProductDataCache } from '../../../productData.js';
import { adminProductsFetch, formatInr, getAdminAuthHeaders } from './apiClient.js';
import ProductBulkActionBar from './ProductBulkActionBar.jsx';

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'draft', label: 'Draft' },
  { key: 'archived', label: 'Archived' },
  { key: 'out_of_stock', label: 'Out of Stock' },
];

export default function ProductsListView({
  products = [],
  total = 0,
  page = 1,
  limit = 25,
  facets = {},
  counts = {},
  filters,
  loading = false,
  pendingSubmissionsCount = 0,
  onFilterChange,
  onPageChange,
  onRefresh,
  onAddProduct,
  onEditProduct,
  onOpenCsvModal,
  onOpenSubmissions,
  onNotify,
}) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [stockPopoverId, setStockPopoverId] = useState(null);
  const [quickStockQty, setQuickStockQty] = useState(0);
  const [quickStockStatus, setQuickStockStatus] = useState('in_stock');
  const [savingRowId, setSavingRowId] = useState(null);

  const allOnPageSelected =
    products.length > 0 && products.every((p) => selectedIds.includes(p.id));

  const toggleSelectAll = () => {
    if (allOnPageSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(products.map((p) => p.id));
    }
  };

  const toggleSelectRow = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const openStockPopover = (product) => {
    const totalQty = computeTotalStock(product);
    setStockPopoverId(product.id);
    setQuickStockQty(totalQty);
    setQuickStockStatus(normalizeStockStatus(product));
  };

  const handleSaveQuickStock = async (product) => {
    setSavingRowId(product.id);
    try {
      await adminProductsFetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stock_status: quickStockStatus,
          stock_qty: Number(quickStockQty),
        }),
      });
      setStockPopoverId(null);
      onNotify?.('success', `Updated inventory for ${product.title || product.sku}`);
      onRefresh?.();
    } catch (err) {
      onNotify?.('error', err.message || 'Failed to update stock');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleDuplicate = async (product) => {
    setSavingRowId(product.id);
    try {
      await adminProductsFetch(`/api/admin/products/${product.id}/duplicate`, {
        method: 'POST',
      });
      onNotify?.('success', `Duplicated "${product.title || product.sku}"`);
      onRefresh?.();
    } catch (err) {
      onNotify?.('error', err.message || 'Duplicate failed');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleArchive = async (product) => {
    setSavingRowId(product.id);
    try {
      await adminProductsFetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'archived' }),
      });
      clearProductDataCache();
      onNotify?.('success', `Archived "${product.title || product.sku}"`);
      onRefresh?.();
    } catch (err) {
      onNotify?.('error', err.message || 'Archive failed');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleDelete = async (product) => {
    const label = product.title || product.sku || 'this product';
    if (!window.confirm(`Permanently delete "${label}"? This cannot be undone.`)) {
      return;
    }
    setSavingRowId(product.id);
    try {
      await adminProductsFetch(`/api/admin/products/${product.id}?hard=true`, {
        method: 'DELETE',
      });
      clearProductDataCache();
      setSelectedIds((prev) => prev.filter((id) => id !== product.id));
      onNotify?.('success', `Permanently deleted "${label}"`);
      onRefresh?.();
    } catch (err) {
      onNotify?.('error', err.message || 'Delete failed');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleExportCsv = async () => {
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/products/export-csv', { headers });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `weave365-products-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      onNotify?.('error', err.message || 'Export CSV failed');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const selectedSupplierValue = filters.supplier_id
    ? `id:${filters.supplier_id}`
    : filters.vendor_code
      ? `code:${filters.vendor_code}`
      : '';

  return (
    <>
      <div className="ap-header">
        <div className="ap-title-group">
          <h2>Products</h2>
          <p>Manage master catalog, variants, R2 media, pricing tiers, and SEO listings</p>
        </div>

        <div className="ap-header-actions">
          <button type="button" className="ap-btn" onClick={onOpenSubmissions}>
            <Inbox size={15} />
            <span>Seller Submissions</span>
            {pendingSubmissionsCount > 0 && (
              <span className="ap-badge-count">{pendingSubmissionsCount}</span>
            )}
          </button>
          <button type="button" className="ap-btn" onClick={handleExportCsv}>
            <Download size={15} />
            <span>Export CSV</span>
          </button>
          <button type="button" className="ap-btn" onClick={onOpenCsvModal}>
            <ArrowUpTrayIcon size={15} />
            <span>Import CSV</span>
          </button>
          <button type="button" className="ap-btn ap-btn-primary" onClick={onAddProduct}>
            <Plus size={15} />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      <div className="ap-card">
        {/* Status Tabs */}
        <div className="ap-status-tabs" role="tablist">
          {STATUS_TABS.map((tab) => {
            const countVal = counts?.[tab.key] ?? (tab.key === 'all' ? total : 0);
            const isActive = filters.status === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`ap-status-tab ${isActive ? 'active' : ''}`}
                onClick={() => onFilterChange({ status: tab.key })}
              >
                <span>{tab.label}</span>
                <span className="ap-status-tab-count">{countVal}</span>
              </button>
            );
          })}
        </div>

        {/* Search & Facet Filters */}
        <div className="ap-filters-bar">
          <div className="ap-search-wrap">
            <Search size={15} className="ap-search-icon" />
            <input
              type="search"
              className="ap-input"
              placeholder="Search by title, SKU, or legacy ID…"
              value={filters.search}
              onChange={(e) => onFilterChange({ search: e.target.value })}
            />
          </div>

          <select
            className="ap-select ap-filter-select"
            value={filters.category}
            onChange={(e) => onFilterChange({ category: e.target.value })}
            aria-label="Filter by category"
          >
            <option value="">All Categories</option>
            {(facets.categories || []).map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          <select
            className="ap-select ap-filter-select"
            value={selectedSupplierValue}
            onChange={(e) => {
              const val = e.target.value;
              if (val.startsWith('id:')) {
                onFilterChange({ supplier_id: val.slice(3), vendor_code: '' });
              } else if (val.startsWith('code:')) {
                onFilterChange({ supplier_id: '', vendor_code: val.slice(5) });
              } else {
                onFilterChange({ supplier_id: '', vendor_code: '' });
              }
            }}
            aria-label="Filter by supplier"
          >
            <option value="">All Suppliers</option>
            {(facets.suppliers || []).map((sup) => {
              const supplierId = typeof sup === 'object' ? (sup.supplier_id || sup.id || '') : '';
              const vendorCode = typeof sup === 'object' ? (sup.vendor_code || sup.code || '') : String(sup || '');
              const optionValue = supplierId ? `id:${supplierId}` : vendorCode ? `code:${vendorCode}` : '';
              if (!optionValue) return null;
              const label =
                typeof sup === 'object'
                  ? (sup.partner_name || sup.name || vendorCode || supplierId)
                  : sup;
              return (
                <option key={optionValue} value={optionValue}>{label}</option>
              );
            })}
          </select>

          <select
            className="ap-select ap-filter-select"
            value={filters.fabric}
            onChange={(e) => onFilterChange({ fabric: e.target.value })}
            aria-label="Filter by fabric"
          >
            <option value="">All Fabrics</option>
            {(facets.fabrics || []).map((fab) => (
              <option key={fab} value={fab}>{fab}</option>
            ))}
          </select>

          <select
            className="ap-select ap-filter-select"
            value={filters.weave}
            onChange={(e) => onFilterChange({ weave: e.target.value })}
            aria-label="Filter by weave"
          >
            <option value="">All Weaves</option>
            {(facets.weaves || []).map((w) => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>

          <select
            className="ap-select ap-filter-select"
            value={filters.sort}
            onChange={(e) => onFilterChange({ sort: e.target.value })}
            aria-label="Sort products"
          >
            <option value="updated_desc">Updated (Newest)</option>
            <option value="updated_asc">Updated (Oldest)</option>
            <option value="sku_asc">SKU (Low–High)</option>
            <option value="sku_desc">SKU (High–Low)</option>
            <option value="title_asc">Title (A–Z)</option>
            <option value="price_asc">Price (Low–High)</option>
            <option value="price_desc">Price (High–Low)</option>
          </select>

          <button
            type="button"
            className="ap-btn ap-btn-icon"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh products"
          >
            <RefreshCw size={15} />
          </button>
        </div>

        {/* Table */}
        <div className="ap-table-wrap">
          <table className="ap-table">
            <thead>
              <tr>
                <th style={{ width: '2.5rem' }}>
                  <input
                    type="checkbox"
                    checked={allOnPageSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all products on page"
                  />
                </th>
                <th>Product</th>
                <th>Status</th>
                <th>Inventory</th>
                <th>Category</th>
                <th>Price (INR)</th>
                <th>Supplier</th>
                <th>Updated</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && products.length === 0 ? (
                <tr>
                  <td colSpan={9}>
                    <div className="ap-empty-state">Loading catalog products…</div>
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={9}>
                    <div className="ap-empty-state">
                      No products match the current filters.
                    </div>
                  </td>
                </tr>
              ) : (
                products.map((product) => {
                  const isSelected = selectedIds.includes(product.id);
                  const thumb = resolveThumbnail(product);
                  const totalStock = computeTotalStock(product);
                  const normStatus = normalizeProductStatus(product);
                  const normStockStatus = normalizeStockStatus(product);
                  const catSlug =
                    product.category_slug ||
                    product.slug ||
                    getProductCategorySlug(product.legacy_id || product.id || product.sku, product.category);
                  const liveUrl = `/${catSlug}/${encodeURIComponent(product.legacy_id || product.sku || product.id)}`;
                  const rawUpdated = product.updated_at || product.updatedAt;
                  const updatedStr = rawUpdated
                    ? new Date(rawUpdated).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: '2-digit',
                      })
                    : '—';
                  const supplierLabel =
                    product.partner_name ||
                    product.partner ||
                    product.supplier_name ||
                    product.vendor_code ||
                    product.vendorCode ||
                    '—';
                  const basePrice = product.base_price_inr ?? product.base_price ?? product.price;
                  const resellerPrice = product.reseller_price_inr ?? product.reseller_price ?? product.resellerPrice;

                  return (
                    <tr key={product.id} className={isSelected ? 'selected' : ''}>
                      <td>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(product.id)}
                          aria-label={`Select ${product.title || product.sku}`}
                        />
                      </td>
                      <td>
                        <div className="ap-product-cell">
                          <img
                            src={thumb}
                            alt={product.title || product.sku || 'Product'}
                            className="ap-thumb"
                            onError={(e) => {
                              e.target.src = fallbackProductImage;
                            }}
                          />
                          <div>
                            <button
                              type="button"
                              className="ap-product-title-btn"
                              onClick={() => onEditProduct(product.id)}
                            >
                              {product.title || 'Untitled Product'}
                            </button>
                            <div className="ap-product-sub">
                              <span>SKU: {product.sku || '—'}</span>
                              {product.legacy_id && product.legacy_id !== product.sku && (
                                <span>· ID: {product.legacy_id}</span>
                              )}
                              {(product.cod_enabled === false || product.codEnabled === false) && (
                                <span
                                  style={{
                                    marginLeft: '6px',
                                    padding: '1px 6px',
                                    borderRadius: 'var(--admin-radius-xs)',
                                    background: 'var(--slate-100)',
                                    color: 'var(--slate-700)',
                                    border: '1px solid var(--slate-200)',
                                    fontSize: 'var(--text-xs)',
                                    fontWeight: 600,
                                  }}
                                >
                                  No COD
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`ap-pill ap-pill-${normStatus}`}>
                          {normStatus}
                        </span>
                      </td>
                      <td className="ap-stock-cell">
                        <button
                          type="button"
                          className="ap-stock-trigger"
                          onClick={() =>
                            stockPopoverId === product.id
                              ? setStockPopoverId(null)
                              : openStockPopover(product)
                          }
                          title="Click for quick stock edit"
                        >
                          <span className={`ap-pill ap-pill-${normStockStatus}`}>
                            {normStockStatus.replace(/_/g, ' ')}
                          </span>
                          <span className="ap-stock-qty">{totalStock} in stock</span>
                        </button>

                        {stockPopoverId === product.id && (
                          <div className="ap-popover" onClick={(e) => e.stopPropagation()}>
                            <div className="ap-field">
                              <label className="ap-label">Stock Status</label>
                              <select
                                className="ap-select"
                                value={quickStockStatus}
                                onChange={(e) => setQuickStockStatus(e.target.value)}
                              >
                                <option value="in_stock">In Stock</option>
                                <option value="low_stock">Low Stock</option>
                                <option value="out_of_stock">Out of Stock</option>
                                <option value="made_to_order">Made to Order</option>
                              </select>
                            </div>
                            <div className="ap-field">
                              <label className="ap-label">Quantity</label>
                              <input
                                type="number"
                                min="0"
                                className="ap-input"
                                value={quickStockQty}
                                onChange={(e) => setQuickStockQty(Math.max(0, Number(e.target.value || 0)))}
                              />
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--admin-space-2)' }}>
                              <button
                                type="button"
                                className="ap-btn ap-btn-sm"
                                onClick={() => setStockPopoverId(null)}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                className="ap-btn ap-btn-primary ap-btn-sm"
                                disabled={savingRowId === product.id}
                                onClick={() => handleSaveQuickStock(product)}
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                      <td>{product.category || '—'}</td>
                      <td>
                        <div>{formatInr(basePrice)}</div>
                        {resellerPrice != null && (
                          <div className="ap-helper">
                            Reseller: {formatInr(resellerPrice)}
                          </div>
                        )}
                      </td>
                      <td>{supplierLabel}</td>
                      <td>{updatedStr}</td>
                      <td>
                        <div className="ap-row-actions">
                          <button
                            type="button"
                            className="ap-btn ap-btn-icon"
                            onClick={() => onEditProduct(product.id)}
                            title="Edit product"
                          >
                            <PencilSquareIcon size={15} />
                          </button>
                          <button
                            type="button"
                            className="ap-btn ap-btn-icon"
                            disabled={savingRowId === product.id}
                            onClick={() => handleDuplicate(product)}
                            title="Duplicate product"
                          >
                            <DocumentDuplicateIcon size={15} />
                          </button>
                          <a
                            href={liveUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="ap-btn ap-btn-icon"
                            title="View live on storefront"
                          >
                            <ExternalLink size={15} />
                          </a>
                          {normStatus !== 'archived' && (
                            <button
                              type="button"
                              className="ap-btn ap-btn-icon"
                              disabled={savingRowId === product.id}
                              onClick={() => handleArchive(product)}
                              title="Archive product"
                            >
                              <ArchiveBoxIcon size={15} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="ap-btn ap-btn-icon ap-btn-danger"
                            disabled={savingRowId === product.id}
                            onClick={() => handleDelete(product)}
                            title="Delete product permanently"
                            aria-label={`Delete ${product.title || product.sku || 'product'}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="ap-pagination">
          <span>
            Showing {products.length === 0 ? 0 : (page - 1) * limit + 1}–
            {Math.min(page * limit, total)} of {total} products
          </span>
          <div className="ap-pagination-controls">
            <button
              type="button"
              className="ap-btn ap-btn-sm"
              disabled={page <= 1 || loading}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft size={14} />
              <span>Prev</span>
            </button>
            <span>
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              className="ap-btn ap-btn-sm"
              disabled={page >= totalPages || loading}
              onClick={() => onPageChange(page + 1)}
            >
              <span>Next</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      <ProductBulkActionBar
        selectedIds={selectedIds}
        onClear={() => setSelectedIds([])}
        onSuccess={(msg) => {
          setSelectedIds([]);
          onNotify?.('success', msg);
          onRefresh?.();
        }}
        onError={(msg) => onNotify?.('error', msg)}
      />
    </>
  );
}

function resolveThumbnail(product) {
  if (product.featured_image_url) return product.featured_image_url;
  if (Array.isArray(product.images) && product.images.length > 0) {
    const first = product.images[0];
    return typeof first === 'string' ? first : first?.url || fallbackProductImage;
  }
  return fallbackProductImage;
}

function computeTotalStock(product) {
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    return product.variants.reduce((sum, v) => sum + Number(v.stock_qty ?? v.stock ?? 0), 0);
  }
  return Number(product.stock_qty ?? product.stock ?? 0);
}

function normalizeProductStatus(product) {
  const raw = String(product?.status || '').toLowerCase().trim();
  if (raw === 'active' || raw === 'ready stock' || raw === 'in_stock') return 'active';
  if (raw === 'archived') return 'archived';
  if (raw === 'draft') return 'draft';
  return product?.stock_status === 'archived' ? 'archived' : 'active';
}

function normalizeStockStatus(product) {
  if (product?.stock_status) return product.stock_status;
  if (product?.stockStatusOverride) return product.stockStatusOverride;
  const st = String(product?.status || '').toLowerCase().trim();
  if (st === 'out of stock' || st === 'out_of_stock') return 'out_of_stock';
  if (st === 'made to order' || st === 'made_to_order') return 'made_to_order';
  if (st === 'low stock' || st === 'low_stock') return 'low_stock';
  return 'in_stock';
}
