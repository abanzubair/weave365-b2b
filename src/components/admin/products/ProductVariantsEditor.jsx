/**
 * @file ProductVariantsEditor.jsx
 * @description Color/size variant matrix editor with per-variant SKU, price override,
 * optional per-tier pricing, stock quantity, active toggle, and image picker.
 */
import { useState } from 'react';
import { Plus, Trash2, ChevronDown, ChevronUp } from '../../icons.jsx';
import { COLOR_OPTIONS } from '../../../constants/sellerProductOptions.js';

export default function ProductVariantsEditor({
  variants = [],
  images = [],
  baseSku = '',
  onChange,
}) {
  const [expandedTierIdx, setExpandedTierIdx] = useState(null);

  const handleAddVariant = () => {
    const nextIdx = variants.length + 1;
    const defaultSku = baseSku ? `${baseSku}-V${nextIdx}` : '';
    onChange([
      ...variants,
      {
        sku: defaultSku,
        color: '',
        size: '',
        price_override_inr: '',
        prices: null,
        stock_qty: 1,
        is_active: true,
        image_url: images[0]?.url || '',
      },
    ]);
  };

  const handleUpdate = (idx, field, value) => {
    const next = variants.map((v, i) => (i === idx ? { ...v, [field]: value } : v));
    onChange(next);
  };

  const handleToggleTierPrices = (idx) => {
    const target = variants[idx];
    if (target.prices) {
      handleUpdate(idx, 'prices', null);
      if (expandedTierIdx === idx) setExpandedTierIdx(null);
    } else {
      handleUpdate(idx, 'prices', { reseller: '', single: '', cod: '', offer: '' });
      setExpandedTierIdx(idx);
    }
  };

  const handleTierPriceChange = (idx, tierKey, val) => {
    const target = variants[idx];
    const nextPrices = { ...(target.prices || {}), [tierKey]: val };
    handleUpdate(idx, 'prices', nextPrices);
  };

  const handleRemove = (idx) => {
    onChange(variants.filter((_, i) => i !== idx));
  };

  const imageUrls = (images || []).map((img) => (typeof img === 'string' ? img : img?.url)).filter(Boolean);

  return (
    <div className="ap-card ap-card-padded">
      <div className="ap-card-header" style={{ padding: '0 0 var(--admin-space-3)', marginBottom: 'var(--admin-space-3)' }}>
        <div>
          <h3 className="ap-card-title">Variants ({variants.length})</h3>
          <span className="ap-helper">Color / size combinations, SKUs, and per-variant inventory</span>
        </div>
        <button type="button" className="ap-btn ap-btn-sm" onClick={handleAddVariant}>
          <Plus size={14} />
          <span>Add Variant</span>
        </button>
      </div>

      {variants.length === 0 ? (
        <div className="ap-empty-state" style={{ padding: 'var(--admin-space-5) var(--admin-space-2)' }}>
          No variants configured. Click &ldquo;Add Variant&rdquo; to track color/size SKUs and stock.
        </div>
      ) : (
        <div className="ap-table-wrap">
          <table className="ap-table">
            <thead>
              <tr>
                <th>Image</th>
                <th>SKU</th>
                <th>Color</th>
                <th>Size</th>
                <th>Price Override (₹)</th>
                <th>Stock Qty</th>
                <th>Active</th>
                <th>Tiers</th>
                <th style={{ width: '3rem' }} />
              </tr>
            </thead>
            <tbody>
              {variants.map((variant, idx) => {
                const hasTiers = Boolean(variant.prices);
                const isExpanded = expandedTierIdx === idx && hasTiers;
                return (
                  <FragmentRow
                    key={variant.id || `var-${idx}`}
                    variant={variant}
                    idx={idx}
                    imageUrls={imageUrls}
                    hasTiers={hasTiers}
                    isExpanded={isExpanded}
                    onUpdate={handleUpdate}
                    onToggleTierPrices={handleToggleTierPrices}
                    onToggleExpand={() => setExpandedTierIdx(isExpanded ? null : idx)}
                    onTierPriceChange={handleTierPriceChange}
                    onRemove={handleRemove}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <datalist id="ap-color-datalist">
        {COLOR_OPTIONS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </div>
  );
}

function FragmentRow({
  variant,
  idx,
  imageUrls,
  hasTiers,
  isExpanded,
  onUpdate,
  onToggleTierPrices,
  onToggleExpand,
  onTierPriceChange,
  onRemove,
}) {
  return (
    <>
      <tr>
        <td>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--admin-space-2)' }}>
            {variant.image_url && (
              <img
                src={variant.image_url}
                alt={variant.color || 'Variant'}
                className="ap-thumb"
                style={{ width: '2rem', height: '2rem' }}
              />
            )}
            <select
              className="ap-select"
              style={{ minWidth: '110px' }}
              value={variant.image_url || ''}
              onChange={(e) => onUpdate(idx, 'image_url', e.target.value)}
            >
              <option value="">Default</option>
              {imageUrls.map((url, i) => (
                <option key={`${url}-${i}`} value={url}>
                  Image #{i + 1}
                </option>
              ))}
            </select>
          </div>
        </td>
        <td>
          <input
            type="text"
            className="ap-input"
            style={{ minWidth: '110px' }}
            placeholder="SKU"
            value={variant.sku ?? variant.variant_sku ?? ''}
            onChange={(e) => onUpdate(idx, 'sku', e.target.value)}
          />
        </td>
        <td>
          <input
            type="text"
            list="ap-color-datalist"
            className="ap-input"
            style={{ minWidth: '110px' }}
            placeholder="Color"
            value={variant.color || ''}
            onChange={(e) => onUpdate(idx, 'color', e.target.value)}
          />
        </td>
        <td>
          <input
            type="text"
            className="ap-input"
            style={{ minWidth: '80px' }}
            placeholder="Free / M / L"
            value={variant.size || ''}
            onChange={(e) => onUpdate(idx, 'size', e.target.value)}
          />
        </td>
        <td>
          <input
            type="number"
            min="0"
            className="ap-input"
            style={{ minWidth: '95px' }}
            placeholder="Inherit"
            value={variant.price_override_inr ?? ''}
            onChange={(e) => onUpdate(idx, 'price_override_inr', e.target.value)}
          />
        </td>
        <td>
          <input
            type="number"
            min="0"
            className="ap-input"
            style={{ minWidth: '75px' }}
            value={variant.stock_qty ?? variant.stock ?? 0}
            onChange={(e) => onUpdate(idx, 'stock_qty', Math.max(0, Number(e.target.value || 0)))}
          />
        </td>
        <td>
          <input
            type="checkbox"
            checked={variant.is_active !== false}
            onChange={(e) => onUpdate(idx, 'is_active', e.target.checked)}
            aria-label="Variant active"
          />
        </td>
        <td style={{ whiteSpace: 'nowrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--admin-space-1)' }}>
            <button
              type="button"
              className="ap-btn ap-btn-sm"
              onClick={() => onToggleTierPrices(idx)}
            >
              {hasTiers ? 'Custom' : '+ Tiers'}
            </button>
            {hasTiers && (
              <button
                type="button"
                className="ap-btn ap-btn-icon-sm"
                onClick={onToggleExpand}
                title={isExpanded ? 'Collapse tier prices' : 'Expand tier prices'}
                aria-label={isExpanded ? 'Collapse tier prices' : 'Expand tier prices'}
              >
                {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
            )}
          </div>
        </td>
        <td style={{ whiteSpace: 'nowrap' }}>
          <button
            type="button"
            className="ap-btn ap-btn-icon-sm ap-btn-danger"
            onClick={() => onRemove(idx)}
            title="Remove variant"
            aria-label="Remove variant"
          >
            <Trash2 size={15} />
          </button>
        </td>
      </tr>
      {isExpanded && (
        <tr>
          <td colSpan={9} style={{ background: 'var(--admin-surface-subtle)' }}>
            <div className="ap-form-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
              {['reseller', 'single', 'cod', 'offer'].map((tier) => (
                <div key={tier} className="ap-field">
                  <label className="ap-label" style={{ textTransform: 'capitalize' }}>{tier} Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    className="ap-input"
                    placeholder="Inherit"
                    value={variant.prices?.[tier] ?? ''}
                    onChange={(e) => onTierPriceChange(idx, tier, e.target.value)}
                  />
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
