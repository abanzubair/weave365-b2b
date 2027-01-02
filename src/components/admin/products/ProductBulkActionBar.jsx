/**
 * @file ProductBulkActionBar.jsx
 * @description Floating Shopify-style bulk action bar when products are selected.
 */
import { useState } from 'react';
import { X } from '../../icons.jsx';
import { adminProductsFetch } from './apiClient.js';
import { clearProductDataCache } from '../../../productData.js';

const BULK_CATEGORY_OPTIONS = [
  'Saree',
  'Suit',
  'Dupatta',
  'Lehenga',
  'Gharara',
  'Under 999',
  'Fabric',
  'Stole',
  'Wholesale',
];

export default function ProductBulkActionBar({
  selectedIds = [],
  onClear,
  onSuccess,
  onError,
}) {
  const [busy, setBusy] = useState(false);
  const [activeTool, setActiveTool] = useState(null); // 'price' | 'tags' | 'stock' | 'category' | null
  const [priceMode, setPriceMode] = useState('percent'); // 'percent' | 'fixed'
  const [priceDelta, setPriceDelta] = useState('');
  const [tagAction, setTagAction] = useState('add'); // 'add' | 'remove'
  const [tagValue, setTagValue] = useState('');
  const [stockStatus, setStockStatus] = useState('in_stock');
  const [bulkCategory, setBulkCategory] = useState('Wholesale');

  if (!selectedIds || selectedIds.length === 0) return null;

  const runBulk = async (action, payload) => {
    setBusy(true);
    try {
      await adminProductsFetch('/api/admin/products/bulk', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedIds, action, payload }),
      });
      clearProductDataCache();
      setActiveTool(null);
      setPriceDelta('');
      setTagValue('');
      onSuccess?.(
        action === 'delete'
          ? `Deleted ${selectedIds.length} product(s).`
          : `Updated ${selectedIds.length} product(s).`
      );
    } catch (err) {
      onError?.(err.message || 'Bulk update failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ap-bulk-bar" role="region" aria-label="Bulk actions">
      <span className="ap-bulk-count">{selectedIds.length} selected</span>

      <button
        type="button"
        className="ap-bulk-btn"
        disabled={busy}
        onClick={() => runBulk('set_status', { status: 'active' })}
      >
        Set Active
      </button>
      <button
        type="button"
        className="ap-bulk-btn"
        disabled={busy}
        onClick={() => runBulk('set_status', { status: 'draft' })}
      >
        Set Draft
      </button>
      <button
        type="button"
        className="ap-bulk-btn"
        disabled={busy}
        onClick={() => runBulk('set_status', { status: 'archived' })}
      >
        Archive
      </button>
      <button
        type="button"
        className="ap-bulk-btn"
        style={{ background: 'var(--admin-danger)', borderColor: 'var(--admin-danger)' }}
        disabled={busy}
        onClick={() => {
          if (window.confirm(`Permanently delete ${selectedIds.length} selected product(s)? This cannot be undone.`)) {
            void runBulk('delete', {});
          }
        }}
      >
        Delete
      </button>

      <button
        type="button"
        className="ap-bulk-btn"
        disabled={busy}
        onClick={() => setActiveTool(activeTool === 'price' ? null : 'price')}
      >
        Adjust Price
      </button>
      <button
        type="button"
        className="ap-bulk-btn"
        disabled={busy}
        onClick={() => setActiveTool(activeTool === 'tags' ? null : 'tags')}
      >
        Tags
      </button>
      <button
        type="button"
        className="ap-bulk-btn"
        disabled={busy}
        onClick={() => setActiveTool(activeTool === 'stock' ? null : 'stock')}
      >
        Stock Status
      </button>
      <button
        type="button"
        className="ap-bulk-btn"
        disabled={busy}
        onClick={() => setActiveTool(activeTool === 'category' ? null : 'category')}
      >
        Category
      </button>
      <button
        type="button"
        className="ap-bulk-btn"
        disabled={busy}
        onClick={() => runBulk('set_cod', { cod_enabled: false })}
      >
        Disable COD
      </button>
      <button
        type="button"
        className="ap-bulk-btn"
        disabled={busy}
        onClick={() => runBulk('set_cod', { cod_enabled: true })}
      >
        Enable COD
      </button>

      {activeTool === 'price' && (
        <div className="ap-bulk-inline-form">
          <select
            className="ap-select"
            style={{ width: 'auto', padding: '2px 6px' }}
            value={priceMode}
            onChange={(e) => setPriceMode(e.target.value)}
          >
            <option value="percent">% Change</option>
            <option value="fixed">Fixed ₹</option>
          </select>
          <input
            type="number"
            className="ap-input"
            style={{ width: '85px', padding: '2px 6px' }}
            placeholder={priceMode === 'percent' ? '+10 / -10' : '+100'}
            value={priceDelta}
            onChange={(e) => setPriceDelta(e.target.value)}
          />
          <button
            type="button"
            className="ap-btn ap-btn-primary ap-btn-sm"
            disabled={busy || !priceDelta}
            onClick={() =>
              runBulk('adjust_price', {
                mode: priceMode,
                value: Number(priceDelta),
              })
            }
          >
            Apply
          </button>
        </div>
      )}

      {activeTool === 'tags' && (
        <div className="ap-bulk-inline-form">
          <select
            className="ap-select"
            style={{ width: 'auto', padding: '2px 6px' }}
            value={tagAction}
            onChange={(e) => setTagAction(e.target.value)}
          >
            <option value="add">Add tags</option>
            <option value="remove">Remove tags</option>
          </select>
          <input
            type="text"
            className="ap-input"
            style={{ width: '130px', padding: '2px 6px' }}
            placeholder="bridal, festive"
            value={tagValue}
            onChange={(e) => setTagValue(e.target.value)}
          />
          <button
            type="button"
            className="ap-btn ap-btn-primary ap-btn-sm"
            disabled={busy || !tagValue.trim()}
            onClick={() => {
              const tags = tagValue
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean);
              runBulk('update_tags', {
                mode: tagAction,
                tags,
              });
            }}
          >
            Apply
          </button>
        </div>
      )}

      {activeTool === 'stock' && (
        <div className="ap-bulk-inline-form">
          <select
            className="ap-select"
            style={{ width: 'auto', padding: '2px 6px' }}
            value={stockStatus}
            onChange={(e) => setStockStatus(e.target.value)}
          >
            <option value="in_stock">In Stock</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
            <option value="made_to_order">Made to Order</option>
          </select>
          <button
            type="button"
            className="ap-btn ap-btn-primary ap-btn-sm"
            disabled={busy}
            onClick={() => runBulk('update_stock', { stock_status: stockStatus })}
          >
            Apply
          </button>
        </div>
      )}

      {activeTool === 'category' && (
        <div className="ap-bulk-inline-form">
          <select
            className="ap-select"
            style={{ width: 'auto', padding: '2px 6px' }}
            value={bulkCategory}
            onChange={(e) => setBulkCategory(e.target.value)}
            aria-label="Bulk set category"
          >
            {BULK_CATEGORY_OPTIONS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button
            type="button"
            className="ap-btn ap-btn-primary ap-btn-sm"
            disabled={busy}
            onClick={() => runBulk('set_category', { category: bulkCategory })}
          >
            Apply
          </button>
        </div>
      )}

      <button
        type="button"
        className="ap-bulk-btn"
        onClick={onClear}
        title="Clear selection"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
      >
        <X size={13} />
        <span>Clear</span>
      </button>
    </div>
  );
}
