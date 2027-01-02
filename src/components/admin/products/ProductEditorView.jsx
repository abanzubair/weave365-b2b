/**
 * @file ProductEditorView.jsx
 * @description Shopify-style 2-column Product Create / Edit view with unsaved-changes
 * protection, R2 media manager, pricing & shipping slabs, textile specs, variants,
 * and live Google SERP preview.
 */
import { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  AlertCircle,
  Inbox,
  Info,
  Plus,
  X,
  Trash2,
} from '../../icons.jsx';
import {
  FABRIC_OPTIONS,
  WORK_OPTIONS,
  PATTERN_OPTIONS,
  WEAVE_OPTIONS,
  PURITY_OPTIONS,
  TYPE_OPTIONS,
  SUIT_TOP_FABRICS,
  SUIT_BOTTOM_FABRICS,
  SUIT_DUPATTA_FABRICS,
} from '../../../constants/sellerProductOptions.js';
import { adminProductsFetch, slugifyText } from './apiClient.js';
import { clearProductDataCache } from '../../../productData.js';
import ProductMediaManager from './ProductMediaManager.jsx';
import ProductVariantsEditor from './ProductVariantsEditor.jsx';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CATEGORY_OPTIONS = [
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

function buildInitialForm(product) {
  const raw = product?.rawRow || product || {};
  const specs = { ...(product?.specs || {}), ...(raw?.specs || {}) };
  const rawVars = Array.isArray(product?.rawVariants)
    ? product.rawVariants
    : Array.isArray(product?.variants)
      ? product.variants
      : [];

  const normalizedVariants = rawVars.map((v) => ({
    ...v,
    sku: v.variant_sku || v.sku || v.code || '',
    stock_qty: v.stock_qty ?? v.stock ?? 0,
    prices: v.prices
      ? { ...v.prices, reseller: v.prices.reseller ?? v.prices.b2r ?? '' }
      : null,
  }));

  const rawStatus = String(raw?.status || product?.status || 'draft').toLowerCase().trim();
  const normalizedStatus =
    rawStatus === 'ready stock' || rawStatus === 'active'
      ? 'active'
      : rawStatus === 'archived'
        ? 'archived'
        : 'draft';

  return {
    title: raw?.title || product?.title || '',
    subtitle: raw?.subtitle || product?.subtitle || '',
    summary: raw?.summary || product?.summary || '',
    description: raw?.description || product?.description || '',
    sku: raw?.sku || product?.sku || '',
    legacy_id: raw?.legacy_id || product?.legacy_id || product?.id || '',
    status: normalizedStatus,
    stock_status: raw?.stock_status || product?.stock_status || product?.stockStatusOverride || 'in_stock',
    category: raw?.category || product?.category || 'Saree',
    subcategory: raw?.subcategory || product?.subcategory || '',
    supplier_id: raw?.supplier_id || product?.supplier_id || '',
    seller_product_id: raw?.seller_product_id || product?.sellerProductId || '',
    vendor_code: raw?.vendor_code || product?.vendor_code || product?.vendorCode || '',
    partner_name: raw?.partner_name || product?.partner_name || product?.partner || '',
    tags: Array.isArray(raw?.tags) ? raw.tags : Array.isArray(product?.tags) ? product.tags : [],
    images: Array.isArray(raw?.images) ? raw.images : Array.isArray(product?.images) ? product.images : [],
    variants: normalizedVariants,
    base_price_inr: raw?.base_price_inr ?? product?.base_price ?? product?.price ?? '',
    compare_at_price_inr: raw?.compare_at_price_inr ?? product?.compare_at_price_inr ?? '',
    reseller_price_inr: raw?.reseller_price_inr ?? product?.reseller_price ?? product?.resellerPrice ?? '',
    single_price_inr: raw?.single_price_inr ?? product?.single_price ?? '',
    cod_price_inr: raw?.cod_price_inr ?? product?.cod_price ?? '',
    cod_enabled: raw?.cod_enabled !== false && product?.codEnabled !== false && product?.cod_enabled !== false,
    offer_price_inr: raw?.offer_price_inr ?? product?.offer_price ?? '',
    cost_price_inr: raw?.cost_price_inr ?? '',
    combo_discount_inr: raw?.combo_discount_inr ?? raw?.combo_discount ?? '',
    weight_grams: raw?.weight_grams ?? (product?.weightKg ? Math.round(Number(product.weightKg) * 1000) : ''),
    slug: raw?.slug || product?.seoSlug || '',
    seo_title: raw?.seo_title || product?.seo_title || '',
    seo_description: raw?.seo_description || product?.seo_description || '',
    specs: {
      ...specs,
      fabric: specs.fabric || '',
      fabric_top: specs.fabric_top || specs.fabricTop || '',
      fabric_bottom: specs.fabric_bottom || specs.fabricBottom || '',
      fabric_dupatta: specs.fabric_dupatta || specs.fabricDupatta || '',
      weave: specs.weave || '',
      work: specs.work || '',
      pattern: specs.pattern || '',
      purity: specs.purity || '',
      type: specs.type || '',
      style: specs.style || '',
      occasion: specs.occasion || '',
      pc_set: specs.pc_set || specs.pcSet || '',
      length: specs.length || '',
      dispatch_time: specs.dispatch_time || specs.dispatchTime || '',
      gi_tag: Boolean(specs.gi_tag ?? specs.giTag),
      handloom_mark: Boolean(specs.handloom_mark ?? specs.handloomMark),
      moq: specs.moq ?? '',
      set_size: specs.set_size ?? '',
      wholesale_unit: specs.wholesale_unit ?? '',
      wholesale_note: specs.wholesale_note ?? '',
    },
  };
}

export default function ProductEditorView({
  productId = null, // null = create mode
  suppliers = [],
  pendingSubmissionsCount = 0,
  onBack,
  onSaved,
  onDeleted,
  onOpenSubmissions,
  onNotify,
}) {
  const isEdit = Boolean(productId);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState(() => buildInitialForm(null));
  const [initialSnapshot, setInitialSnapshot] = useState(() => JSON.stringify(buildInitialForm(null)));
  const [originalSlug, setOriginalSlug] = useState('');
  const [tagInput, setTagInput] = useState('');

  useEffect(() => {
    if (!productId) {
      const fresh = buildInitialForm(null);
      setForm(fresh);
      setInitialSnapshot(JSON.stringify(fresh));
      setOriginalSlug('');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    adminProductsFetch(`/api/admin/products/${productId}`)
      .then((data) => {
        if (cancelled) return;
        const p = data?.product || data;
        const mapped = buildInitialForm(p);
        setForm(mapped);
        setInitialSnapshot(JSON.stringify(mapped));
        setOriginalSlug(mapped.slug || '');
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Failed to load product');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [productId]);

  const isDirty = useMemo(() => JSON.stringify(form) !== initialSnapshot, [form, initialSnapshot]);

  // Browser tab / reload unsaved-changes guard
  useEffect(() => {
    if (!isDirty || typeof window === 'undefined') return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const confirmLeaveIfDirty = () => {
    if (!isDirty) return true;
    return window.confirm('You have unsaved changes. Discard them and leave this editor?');
  };

  const handleBack = () => {
    if (confirmLeaveIfDirty()) {
      onBack?.();
    }
  };

  const handleDiscard = () => {
    if (!isDirty) return;
    if (window.confirm('Discard all unsaved changes?')) {
      setForm(JSON.parse(initialSnapshot));
    }
  };

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateSpec = (key, value) => {
    setForm((prev) => ({
      ...prev,
      specs: { ...prev.specs, [key]: value },
    }));
  };

  const handleAddTag = () => {
    const cleaned = tagInput.trim();
    if (!cleaned) return;
    if (!form.tags.includes(cleaned)) {
      updateField('tags', [...form.tags, cleaned]);
    }
    setTagInput('');
  };

  const saveWithStatus = async (overrideStatus = null) => {
    if (!form.title.trim()) {
      setError('Product title is required.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const nextStatus = overrideStatus || form.status;
      const prevSpecs = (() => {
        try {
          return JSON.parse(initialSnapshot)?.specs || {};
        } catch {
          return {};
        }
      })();
      const nextSpecs = {
        ...form.specs,
        set_size: toNullableNumber(form.specs.set_size),
      };
      const hadValue = (key) =>
        prevSpecs[key] !== undefined && prevSpecs[key] !== null && String(prevSpecs[key]).trim() !== '';
      if (nextSpecs.set_size === null) {
        if (hadValue('set_size')) nextSpecs.set_size = null;
        else delete nextSpecs.set_size;
      }
      for (const wKey of ['moq', 'wholesale_unit', 'wholesale_note']) {
        const trimmed = String(nextSpecs[wKey] ?? '').trim();
        if (trimmed) {
          nextSpecs[wKey] = trimmed;
        } else if (hadValue(wKey)) {
          nextSpecs[wKey] = null;
        } else {
          delete nextSpecs[wKey];
        }
      }

      const payload = {
        ...form,
        specs: nextSpecs,
        status: nextStatus,
        supplier_id: UUID_RE.test(String(form.supplier_id || '').trim())
          ? String(form.supplier_id).trim()
          : null,
        slug: form.slug.trim() || slugifyText(form.title),
        base_price_inr: toNullableNumber(form.base_price_inr),
        compare_at_price_inr: toNullableNumber(form.compare_at_price_inr),
        reseller_price_inr: toNullableNumber(form.reseller_price_inr),
        single_price_inr: toNullableNumber(form.single_price_inr),
        cod_price_inr: toNullableNumber(form.cod_price_inr),
        cod_enabled: Boolean(form.cod_enabled),
        offer_price_inr: toNullableNumber(form.offer_price_inr),
        cost_price_inr: toNullableNumber(form.cost_price_inr),
        combo_discount_inr: toNullableNumber(form.combo_discount_inr),
        weight_grams: toNullableNumber(form.weight_grams),
        variants: form.variants.map((v) => ({
          ...v,
          price_override_inr: toNullableNumber(v.price_override_inr),
          stock_qty: Math.max(0, Number(v.stock_qty || 0)),
        })),
      };

      const data = isEdit
        ? await adminProductsFetch(`/api/admin/products/${productId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await adminProductsFetch('/api/admin/products', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      clearProductDataCache();
      const savedProduct = data?.product || payload;
      const nextForm = buildInitialForm(savedProduct);
      setForm(nextForm);
      setInitialSnapshot(JSON.stringify(nextForm));
      setOriginalSlug(nextForm.slug || '');

      const redirectNote = data?.slugChanged
        ? ' (Previous slug preserved with automatic 301 redirect)'
        : '';
      const actionMsg = overrideStatus === 'active'
        ? `Published "${savedProduct.title}"${redirectNote}`
        : `Saved "${savedProduct.title}"${redirectNote}`;
      onNotify?.('success', actionMsg);
      onSaved?.(savedProduct);
    } catch (err) {
      setError(err.message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    await saveWithStatus(null);
  };

  const handleDelete = async () => {
    if (!isEdit) return;
    if (!window.confirm(`Permanently delete "${form.title}"? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await adminProductsFetch(`/api/admin/products/${productId}?hard=true`, {
        method: 'DELETE',
      });
      clearProductDataCache();
      onNotify?.('success', `Deleted "${form.title}"`);
      onDeleted?.();
    } catch (err) {
      setError(err.message || 'Failed to delete product');
      setDeleting(false);
    }
  };

  // Live weight & 0.5 kg shipping slab calculation
  const weightGramsNum = Number(form.weight_grams || 0);
  const weightKg = weightGramsNum > 0 ? (weightGramsNum / 1000).toFixed(2) : '0.00';
  const shippingSlabKg =
    weightGramsNum > 0 ? (Math.ceil(weightGramsNum / 500) * 0.5).toFixed(1) : '0.5';

  const slugChangedWarning =
    isEdit && originalSlug && form.slug.trim() && form.slug.trim() !== originalSlug;

  const previewSlug = form.slug.trim() || slugifyText(form.title) || 'product-slug';
  const previewTitle = form.seo_title.trim() || form.title || 'Product Title — Weave365';
  const previewDesc =
    form.seo_description.trim() ||
    form.summary.trim() ||
    'Handcrafted Banarasi & Indian handloom textiles direct from weavers.';

  if (loading) {
    return (
      <div className="ap-card ap-empty-state">
        Loading product details…
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--admin-space-4)' }}>
      {/* Sticky Top Bar */}
      <div className="ap-editor-topbar">
        <div className="ap-editor-breadcrumb">
          <button type="button" className="ap-btn ap-btn-sm" onClick={handleBack}>
            <ArrowLeft size={14} />
            <span>Products</span>
          </button>
          <h2 className="ap-editor-title">
            {isEdit ? form.title || 'Edit Product' : 'Add Product'}
          </h2>
          <span className={`ap-pill ap-pill-${form.status}`}>{form.status}</span>
          {isDirty && (
            <span className="ap-unsaved-pill">
              <AlertCircle size={12} />
              <span>Unsaved changes</span>
            </span>
          )}
        </div>

        <div className="ap-header-actions">
          {isEdit && (
            <button
              type="button"
              className="ap-btn ap-btn-danger ap-btn-sm"
              disabled={deleting || saving}
              onClick={handleDelete}
            >
              <Trash2 size={14} />
              <span>{deleting ? 'Deleting…' : 'Delete'}</span>
            </button>
          )}
          <button
            type="button"
            className="ap-btn"
            disabled={!isDirty || saving}
            onClick={handleDiscard}
          >
            Discard
          </button>
          <button
            type="submit"
            className={form.status === 'active' ? 'ap-btn ap-btn-primary' : 'ap-btn'}
            disabled={saving}
          >
            {saving ? 'Saving…' : 'Save Product'}
          </button>
          {form.status !== 'active' && (
            <button
              type="button"
              className="ap-btn ap-btn-primary"
              disabled={saving || deleting}
              onClick={() => void saveWithStatus('active')}
            >
              {saving ? 'Publishing…' : form.seller_product_id ? 'Approve & Publish' : 'Publish Product'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="ap-banner-error">
          <span>{error}</span>
          <button type="button" className="ap-tag-remove" onClick={() => setError('')}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* 2-Column Layout */}
      <div className="ap-editor-grid">
        {/* LEFT COLUMN (MAIN) */}
        <div className="ap-editor-col">
          {/* Basic Details */}
          <div className="ap-card ap-card-padded">
            <div className="ap-form-grid">
              <div className="ap-field ap-field-full">
                <label className="ap-label">Title *</label>
                <input
                  type="text"
                  className="ap-input"
                  required
                  placeholder="e.g. Pure Katan Silk Banarasi Handloom Saree"
                  value={form.title}
                  onChange={(e) => updateField('title', e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label className="ap-label">Subtitle</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="e.g. Kadwa Meenakari Zari Border"
                  value={form.subtitle}
                  onChange={(e) => updateField('subtitle', e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label className="ap-label">Master SKU / Legacy ID</label>
                <div style={{ display: 'flex', gap: 'var(--admin-space-2)' }}>
                  <input
                    type="text"
                    className="ap-input"
                    placeholder="SKU (e.g. 102001)"
                    value={form.sku}
                    onChange={(e) => updateField('sku', e.target.value)}
                  />
                  <input
                    type="text"
                    className="ap-input"
                    placeholder="Legacy ID"
                    value={form.legacy_id}
                    onChange={(e) => updateField('legacy_id', e.target.value)}
                  />
                </div>
              </div>

              <div className="ap-field ap-field-full">
                <label className="ap-label">Summary</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="Short one-line highlight for cards and SERP fallback"
                  value={form.summary}
                  onChange={(e) => updateField('summary', e.target.value)}
                />
              </div>

              <div className="ap-field ap-field-full">
                <label className="ap-label">Description</label>
                <textarea
                  className="ap-textarea"
                  rows={5}
                  placeholder="Full weave story, craftsmanship details, blouse piece & care instructions…"
                  value={form.description}
                  onChange={(e) => updateField('description', e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Media Manager */}
          <ProductMediaManager
            images={form.images}
            variants={form.variants}
            sku={form.sku}
            vendorCode={form.vendor_code}
            productTitle={form.title}
            onChange={(nextImages) => updateField('images', nextImages)}
          />

          {/* Pricing & Shipping */}
          <div className="ap-card ap-card-padded">
            <div className="ap-card-header" style={{ padding: '0 0 var(--admin-space-3)', marginBottom: 'var(--admin-space-3)' }}>
              <h3 className="ap-card-title">Pricing & Shipping</h3>
            </div>

            <div className="ap-form-grid-3">
              <div className="ap-field">
                <label className="ap-label">Base / Wholesale Price (₹)</label>
                <input
                  type="number"
                  min="0"
                  className="ap-input"
                  value={form.base_price_inr}
                  onChange={(e) => updateField('base_price_inr', e.target.value)}
                />
              </div>
              <div className="ap-field">
                <label className="ap-label">Compare-at Price (₹)</label>
                <input
                  type="number"
                  min="0"
                  className="ap-input"
                  value={form.compare_at_price_inr}
                  onChange={(e) => updateField('compare_at_price_inr', e.target.value)}
                />
              </div>
              <div className="ap-field">
                <label className="ap-label">Reseller (B2R) Price (₹)</label>
                <input
                  type="number"
                  min="0"
                  className="ap-input"
                  value={form.reseller_price_inr}
                  onChange={(e) => updateField('reseller_price_inr', e.target.value)}
                />
              </div>
              <div className="ap-field">
                <label className="ap-label">Single (D2C) Price (₹)</label>
                <input
                  type="number"
                  min="0"
                  className="ap-input"
                  value={form.single_price_inr}
                  onChange={(e) => updateField('single_price_inr', e.target.value)}
                />
              </div>
              <div className="ap-field">
                <label className="ap-label">COD Price (₹)</label>
                <input
                  type="number"
                  min="0"
                  className="ap-input"
                  value={form.cod_price_inr}
                  onChange={(e) => updateField('cod_price_inr', e.target.value)}
                />
              </div>
              <div className="ap-field" style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--admin-text-heading)' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(form.cod_enabled)}
                    onChange={(e) => updateField('cod_enabled', e.target.checked)}
                  />
                  <span>Allow Cash on Delivery (Partial COD)</span>
                </label>
                <span className="ap-helper">
                  Uncheck to opt this product out of Partial COD and require full online prepayment at checkout.
                </span>
              </div>
              <div className="ap-field">
                <label className="ap-label">Offer Price (₹)</label>
                <input
                  type="number"
                  min="0"
                  className="ap-input"
                  value={form.offer_price_inr}
                  onChange={(e) => updateField('offer_price_inr', e.target.value)}
                />
              </div>
              <div className="ap-field">
                <label className="ap-label">Cost Price (Admin-only ₹)</label>
                <input
                  type="number"
                  min="0"
                  className="ap-input"
                  value={form.cost_price_inr}
                  onChange={(e) => updateField('cost_price_inr', e.target.value)}
                />
              </div>
              <div className="ap-field">
                <label className="ap-label">Combo Discount (₹)</label>
                <input
                  type="number"
                  min="0"
                  className="ap-input"
                  value={form.combo_discount_inr}
                  onChange={(e) => updateField('combo_discount_inr', e.target.value)}
                />
              </div>
              <div className="ap-field">
                <label className="ap-label">Weight (grams)</label>
                <input
                  type="number"
                  min="0"
                  className="ap-input"
                  placeholder="e.g. 650"
                  value={form.weight_grams}
                  onChange={(e) => updateField('weight_grams', e.target.value)}
                />
                <span className="ap-helper">
                  {weightKg} kg · Intl shipping slab: {shippingSlabKg} kg
                </span>
              </div>
            </div>
          </div>

          {/* Textile Specifications */}
          <div className="ap-card ap-card-padded">
            <div className="ap-card-header" style={{ padding: '0 0 var(--admin-space-3)', marginBottom: 'var(--admin-space-3)' }}>
              <h3 className="ap-card-title">Textile Specifications</h3>
            </div>

            <div className="ap-form-grid-3">
              <div className="ap-field">
                <label className="ap-label">Fabric</label>
                <select
                  className="ap-select"
                  value={form.specs.fabric}
                  onChange={(e) => updateSpec('fabric', e.target.value)}
                >
                  <option value="">Select fabric…</option>
                  {FABRIC_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              {form.category === 'Suit' && (
                <>
                  <div className="ap-field">
                    <label className="ap-label">Suit Top Fabric</label>
                    <select
                      className="ap-select"
                      value={form.specs.fabric_top}
                      onChange={(e) => updateSpec('fabric_top', e.target.value)}
                    >
                      <option value="">Select top fabric…</option>
                      {SUIT_TOP_FABRICS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div className="ap-field">
                    <label className="ap-label">Suit Bottom Fabric</label>
                    <select
                      className="ap-select"
                      value={form.specs.fabric_bottom}
                      onChange={(e) => updateSpec('fabric_bottom', e.target.value)}
                    >
                      <option value="">Select bottom fabric…</option>
                      {SUIT_BOTTOM_FABRICS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div className="ap-field">
                    <label className="ap-label">Suit Dupatta Fabric</label>
                    <select
                      className="ap-select"
                      value={form.specs.fabric_dupatta}
                      onChange={(e) => updateSpec('fabric_dupatta', e.target.value)}
                    >
                      <option value="">Select dupatta fabric…</option>
                      {SUIT_DUPATTA_FABRICS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div className="ap-field">
                <label className="ap-label">Weave Type</label>
                <select
                  className="ap-select"
                  value={form.specs.weave}
                  onChange={(e) => updateSpec('weave', e.target.value)}
                >
                  <option value="">Select weave…</option>
                  {WEAVE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div className="ap-field">
                <label className="ap-label">Zari / Work</label>
                <select
                  className="ap-select"
                  value={form.specs.work}
                  onChange={(e) => updateSpec('work', e.target.value)}
                >
                  <option value="">Select work…</option>
                  {WORK_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div className="ap-field">
                <label className="ap-label">Pattern</label>
                <select
                  className="ap-select"
                  value={form.specs.pattern}
                  onChange={(e) => updateSpec('pattern', e.target.value)}
                >
                  <option value="">Select pattern…</option>
                  {PATTERN_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div className="ap-field">
                <label className="ap-label">Purity</label>
                <select
                  className="ap-select"
                  value={form.specs.purity}
                  onChange={(e) => updateSpec('purity', e.target.value)}
                >
                  <option value="">Select purity…</option>
                  {PURITY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div className="ap-field">
                <label className="ap-label">Type</label>
                <select
                  className="ap-select"
                  value={form.specs.type}
                  onChange={(e) => updateSpec('type', e.target.value)}
                >
                  <option value="">Select type…</option>
                  {TYPE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div className="ap-field">
                <label className="ap-label">Style</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="e.g. Traditional Banarasi"
                  value={form.specs.style}
                  onChange={(e) => updateSpec('style', e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label className="ap-label">Occasion</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="e.g. Bridal, Festive"
                  value={form.specs.occasion}
                  onChange={(e) => updateSpec('occasion', e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label className="ap-label">Pc / Set</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="e.g. 1 Saree + Blouse"
                  value={form.specs.pc_set}
                  onChange={(e) => updateSpec('pc_set', e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label className="ap-label">Length</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="e.g. 6.5m (incl. blouse)"
                  value={form.specs.length}
                  onChange={(e) => updateSpec('length', e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label className="ap-label">Dispatch Time</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="e.g. 24-48 hours"
                  value={form.specs.dispatch_time}
                  onChange={(e) => updateSpec('dispatch_time', e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 'var(--admin-space-6)', marginTop: 'var(--admin-space-4)', flexWrap: 'wrap' }}>
              <label className="ap-checkbox-row">
                <input
                  type="checkbox"
                  checked={form.specs.gi_tag}
                  onChange={(e) => updateSpec('gi_tag', e.target.checked)}
                />
                <span>GI Tagged Craft</span>
              </label>
              <label className="ap-checkbox-row">
                <input
                  type="checkbox"
                  checked={form.specs.handloom_mark}
                  onChange={(e) => updateSpec('handloom_mark', e.target.checked)}
                />
                <span>Handloom Mark Certified</span>
              </label>
            </div>
          </div>

          {/* Wholesale Settings (optional specs stored in specs JSONB) */}
          {form.category === 'Wholesale' && (
            <div className="ap-card ap-card-padded">
              <div className="ap-card-header" style={{ padding: '0 0 var(--admin-space-3)', marginBottom: 'var(--admin-space-3)' }}>
                <h3 className="ap-card-title">Wholesale Details</h3>
              </div>

              <div className="ap-form-grid-3">
                <div className="ap-field">
                  <label className="ap-label">MOQ (Minimum Order Qty)</label>
                  <input
                    type="text"
                    className="ap-input"
                    placeholder="e.g. 1 Set (4 pcs) or 4 pcs"
                    value={form.specs.moq}
                    onChange={(e) => updateSpec('moq', e.target.value)}
                  />
                </div>

                <div className="ap-field">
                  <label className="ap-label">Set Size (Optional)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    className="ap-input"
                    placeholder="e.g. 4"
                    value={form.specs.set_size}
                    onChange={(e) => updateSpec('set_size', e.target.value)}
                  />
                </div>

                <div className="ap-field">
                  <label className="ap-label">Wholesale Unit</label>
                  <input
                    type="text"
                    className="ap-input"
                    placeholder="e.g. per piece or per set"
                    value={form.specs.wholesale_unit}
                    onChange={(e) => updateSpec('wholesale_unit', e.target.value)}
                  />
                </div>

                <div className="ap-field ap-field-full">
                  <label className="ap-label">Wholesale Note</label>
                  <input
                    type="text"
                    className="ap-input"
                    placeholder="Short 1-line note shown inside fullscreen viewer"
                    value={form.specs.wholesale_note}
                    onChange={(e) => updateSpec('wholesale_note', e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Variants Editor */}
          <ProductVariantsEditor
            variants={form.variants}
            images={form.images}
            baseSku={form.sku}
            onChange={(nextVariants) => updateField('variants', nextVariants)}
          />

          {/* Search Engine Listing Preview */}
          <div className="ap-card ap-card-padded">
            <div className="ap-card-header" style={{ padding: '0 0 var(--admin-space-3)', marginBottom: 'var(--admin-space-3)' }}>
              <h3 className="ap-card-title">Search Engine Listing Preview</h3>
            </div>

            <div className="ap-serp-box">
              <div className="ap-serp-url">
                https://www.weave365.com/{slugifyText(form.category || 'catalogue')}/{previewSlug}
              </div>
              <div className="ap-serp-title">{previewTitle}</div>
              <p className="ap-serp-desc">{previewDesc}</p>
            </div>

            {slugChangedWarning && (
              <div className="ap-banner-warn" style={{ marginBottom: 'var(--admin-space-3)' }}>
                <AlertCircle size={16} />
                <span>
                  Changing the URL slug of an existing product will automatically preserve the old
                  slug with a 301 redirect so existing links & SEO rankings do not break.
                </span>
              </div>
            )}

            <div className="ap-form-grid">
              <div className="ap-field ap-field-full">
                <label className="ap-label">URL Slug</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="auto-generated-from-title"
                  value={form.slug}
                  onChange={(e) => updateField('slug', e.target.value)}
                />
              </div>

              <div className="ap-field ap-field-full">
                <label className="ap-label">
                  <span>SEO Title</span>
                  <span>{form.seo_title.length} / 60</span>
                </label>
                <input
                  type="text"
                  className="ap-input"
                  maxLength={120}
                  value={form.seo_title}
                  onChange={(e) => updateField('seo_title', e.target.value)}
                />
              </div>

              <div className="ap-field ap-field-full">
                <label className="ap-label">
                  <span>SEO Meta Description</span>
                  <span>{form.seo_description.length} / 160</span>
                </label>
                <textarea
                  className="ap-textarea"
                  rows={3}
                  maxLength={320}
                  value={form.seo_description}
                  onChange={(e) => updateField('seo_description', e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (SIDEBAR) */}
        <div className="ap-editor-col">
          {/* Status & Inventory */}
          <div className="ap-card ap-card-padded">
            <div className="ap-card-header" style={{ padding: '0 0 var(--admin-space-3)', marginBottom: 'var(--admin-space-3)' }}>
              <h3 className="ap-card-title">Status</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--admin-space-3)' }}>
              <div className="ap-field">
                <label className="ap-label">Product Status</label>
                <select
                  className="ap-select"
                  value={form.status}
                  onChange={(e) => updateField('status', e.target.value)}
                >
                  <option value="active">Active (Published)</option>
                  <option value="draft">Draft (Hidden)</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div className="ap-field">
                <label className="ap-label">Stock Availability</label>
                <select
                  className="ap-select"
                  value={form.stock_status}
                  onChange={(e) => updateField('stock_status', e.target.value)}
                >
                  <option value="in_stock">In Stock</option>
                  <option value="low_stock">Low Stock</option>
                  <option value="out_of_stock">Out of Stock</option>
                  <option value="made_to_order">Made to Order</option>
                </select>
              </div>
            </div>
          </div>

          {/* Product Organization */}
          <div className="ap-card ap-card-padded">
            <div className="ap-card-header" style={{ padding: '0 0 var(--admin-space-3)', marginBottom: 'var(--admin-space-3)' }}>
              <h3 className="ap-card-title">Product Organization</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--admin-space-3)' }}>
              <div className="ap-field">
                <label className="ap-label">Category</label>
                <select
                  className="ap-select"
                  value={form.category}
                  onChange={(e) => updateField('category', e.target.value)}
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                {form.category === 'Wholesale' && (
                  <div
                    role="note"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 'var(--admin-space-2)',
                      marginTop: 'var(--admin-space-2)',
                      padding: 'var(--admin-space-3)',
                      borderRadius: 'var(--admin-radius-md)',
                      background: 'var(--admin-info-bg)',
                      border: '1px solid var(--admin-info-border)',
                      color: 'var(--admin-info-text)',
                      fontSize: 'var(--admin-text-xs)',
                      fontWeight: 'var(--admin-font-semibold)',
                    }}
                  >
                    <Info size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
                    <span>
                      Hidden from Developer API, public /api/catalog &amp; direct Supabase anon reads — displayed on /wholesale only.
                    </span>
                  </div>
                )}
              </div>

              <div className="ap-field">
                <label className="ap-label">Subcategory</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="e.g. Katan Silk, Bridal"
                  value={form.subcategory}
                  onChange={(e) => updateField('subcategory', e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label className="ap-label">Supplier / Vendor</label>
                <select
                  className="ap-select"
                  value={
                    UUID_RE.test(String(form.supplier_id || '').trim())
                      ? String(form.supplier_id).trim()
                      : form.vendor_code
                        ? `code:${form.vendor_code}`
                        : ''
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      updateField('supplier_id', '');
                      return;
                    }
                    if (val.startsWith('code:')) {
                      const vCode = val.slice(5);
                      const matched = suppliers.find(
                        (s) => (typeof s === 'object' ? (s.vendor_code || s.code) : s) === vCode
                      );
                      setForm((prev) => ({
                        ...prev,
                        supplier_id: '',
                        vendor_code: vCode,
                        partner_name:
                          prev.partner_name ||
                          (typeof matched === 'object' ? matched.partner_name || matched.name || '' : ''),
                      }));
                      return;
                    }
                    const matched = suppliers.find((s) => {
                      if (typeof s !== 'object') return false;
                      const rawId = String(s.supplier_id || s.id || '').trim();
                      return rawId === val;
                    });
                    setForm((prev) => ({
                      ...prev,
                      supplier_id: val,
                      vendor_code: prev.vendor_code || (matched?.vendor_code || matched?.code || ''),
                      partner_name: prev.partner_name || (matched?.partner_name || matched?.name || ''),
                    }));
                  }}
                >
                  <option value="">Select supplier…</option>
                  {suppliers.map((sup) => {
                    const rawUuid = typeof sup === 'object' ? String(sup.supplier_id || sup.id || '').trim() : '';
                    const validUuid = UUID_RE.test(rawUuid) ? rawUuid : '';
                    const vCode = typeof sup === 'object' ? (sup.vendor_code || sup.code || '') : String(sup || '');
                    const optionVal = validUuid || (vCode ? `code:${vCode}` : '');
                    if (!optionVal) return null;
                    const label =
                      typeof sup === 'object'
                        ? (sup.partner_name || sup.name || sup.vendor_code || sup.code || optionVal)
                        : sup;
                    return (
                      <option key={optionVal} value={optionVal}>{label}</option>
                    );
                  })}
                </select>
              </div>

              <div className="ap-field">
                <label className="ap-label">Vendor Code</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="e.g. V02"
                  value={form.vendor_code}
                  onChange={(e) => updateField('vendor_code', e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label className="ap-label">Partner / Loom Name</label>
                <input
                  type="text"
                  className="ap-input"
                  placeholder="e.g. Banaras Weavers Co-op"
                  value={form.partner_name}
                  onChange={(e) => updateField('partner_name', e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label className="ap-label">Tags</label>
                <div style={{ display: 'flex', gap: 'var(--admin-space-2)' }}>
                  <input
                    type="text"
                    className="ap-input"
                    placeholder="Add tag & press Enter"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                  />
                  <button type="button" className="ap-btn ap-btn-sm" onClick={handleAddTag}>
                    <Plus size={14} />
                  </button>
                </div>
                {form.tags.length > 0 && (
                  <div className="ap-tags-wrap">
                    {form.tags.map((tag) => (
                      <span key={tag} className="ap-tag-chip">
                        <span>{tag}</span>
                        <button
                          type="button"
                          className="ap-tag-remove"
                          onClick={() =>
                            updateField(
                              'tags',
                              form.tags.filter((t) => t !== tag)
                            )
                          }
                          aria-label={`Remove ${tag}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Seller Submissions Shortcut */}
          <div className="ap-card ap-card-padded">
            <div className="ap-card-header" style={{ padding: '0 0 var(--admin-space-2)', marginBottom: 'var(--admin-space-2)' }}>
              <h3 className="ap-card-title">Seller Submissions</h3>
              {pendingSubmissionsCount > 0 && (
                <span className="ap-badge-count">{pendingSubmissionsCount}</span>
              )}
            </div>
            <p className="ap-helper" style={{ margin: '0 0 var(--admin-space-3)' }}>
              Import approved or pending artisan uploads directly into the master catalog.
            </p>
            <button
              type="button"
              className="ap-btn"
              style={{ width: '100%' }}
              onClick={onOpenSubmissions}
            >
              <Inbox size={15} />
              <span>Review & Import to Catalog</span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

function toNullableNumber(val) {
  if (val === '' || val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}
