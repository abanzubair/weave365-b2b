/**
 * @file ProductCsvModal.jsx
 * @description Bulk Import & Export modal for catalog management.
 * Supports direct copy-paste from Google Sheets (headerless TSV/CSV, 42+ cols)
 * with live auto-mapping preview, auto-calculated pricing, and variant/image mapping,
 * plus standard header-based CSV import/export.
 */
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowUpTrayIcon, Download } from '../../icons.jsx';
import { parseBulkProductInput } from '../../../utils/sheetRowParser.js';
import { adminProductsFetch, getAdminAuthHeaders } from './apiClient.js';

function formatInr(val) {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (!Number.isFinite(num)) return '—';
  return `₹${num.toLocaleString('en-IN')}`;
}

export default function ProductCsvModal({ open, onClose, onImported }) {
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [defaultStatus, setDefaultStatus] = useState('active');
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const preview = useMemo(() => {
    if (!rawText.trim()) return { format: 'empty', items: [], errors: [] };
    return parseBulkProductInput(rawText, { defaultStatus });
  }, [rawText, defaultStatus]);

  if (!open) return null;

  const isSheetFormat = preview.format === 'sheet_tsv' || preview.format === 'sheet_csv';
  const totalVariants = preview.items.reduce((sum, item) => sum + (item.variants?.length || 0), 0);
  const totalImages = preview.items.reduce((sum, item) => sum + (item.product?.images?.length || 0), 0);
  const warningCount = preview.items.filter((item) => item.warnings?.length > 0).length;

  const handleFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setError('');
    setResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result || ''));
    };
    reader.onerror = () => setError('Failed to read file.');
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!rawText.trim()) {
      setError('Please paste Google Sheet rows or upload a CSV/TSV file first.');
      return;
    }
    if (preview.items.length === 0) {
      setError(preview.errors[0]?.error || 'No valid product rows detected.');
      return;
    }
    setImporting(true);
    setError('');
    setResult(null);
    try {
      const data = await adminProductsFetch('/api/admin/products/import-csv', {
        method: 'POST',
        body: JSON.stringify({ csv: rawText, defaultStatus }),
      });
      setResult(data);
      onImported?.(data);
    } catch (err) {
      setError(err.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setError('');
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/products/export-csv', { headers });
      if (!res.ok) {
        throw new Error(`Export failed (${res.status})`);
      }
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
      setError(err.message || 'CSV export failed');
    } finally {
      setExporting(false);
    }
  };

  const formatLabel = preview.format === 'sheet_tsv'
    ? 'Google Sheet (TSV auto-mapped)'
    : preview.format === 'sheet_csv'
      ? 'Google Sheet (CSV auto-mapped)'
      : 'Standard CSV';

  const primaryBtnLabel = importing
    ? 'Publishing…'
    : preview.items.length > 0
      ? `${defaultStatus === 'active' ? 'Publish' : 'Import'} ${preview.items.length} Product${preview.items.length === 1 ? '' : 's'}`
      : 'Import Products';

  return createPortal(
    <div className="ap-overlay" onClick={onClose}>
      <div
        className={`ap-modal${preview.items.length > 0 ? ' ap-modal-wide' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ap-card-header">
          <h3 className="ap-card-title">Import / Export Products</h3>
          <button type="button" className="ap-btn ap-btn-icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="ap-card-padded" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--admin-space-4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--admin-space-2)' }}>
            <span className="ap-helper">
              Copy-paste rows straight from Google Sheets (no headers needed) or upload a CSV/TSV file.
            </span>
            <button type="button" className="ap-btn ap-btn-sm" onClick={handleExport} disabled={exporting}>
              <Download size={14} />
              <span>{exporting ? 'Exporting…' : 'Download Current CSV'}</span>
            </button>
          </div>

          <label className="ap-dropzone" style={{ padding: 'var(--admin-space-4)' }}>
            <input
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
              style={{ display: 'none' }}
              onChange={handleFilePick}
            />
            <ArrowUpTrayIcon size={20} />
            <div style={{ marginTop: 'var(--admin-space-1)', fontSize: 'var(--admin-text-sm)', fontWeight: 'var(--admin-font-semibold)' }}>
              {fileName ? `Selected: ${fileName}` : 'Click to select a .csv or .tsv file'}
            </div>
          </label>

          <div className="ap-field">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--admin-space-2)', flexWrap: 'wrap' }}>
              <label className="ap-label" style={{ margin: 0 }}>Or paste directly from Google Sheets / CSV</label>
              {rawText && (
                <button
                  type="button"
                  className="ap-btn ap-btn-sm"
                  onClick={() => {
                    setRawText('');
                    setFileName('');
                    setError('');
                    setResult(null);
                  }}
                >
                  Clear
                </button>
              )}
            </div>
            <textarea
              className="ap-textarea"
              rows={6}
              placeholder={'Paste copied Google Sheet rows directly (e.g. 31\t204021\t20-12-26\t...\thttps://assets.weave365.com/...)\nOr standard CSV: sku,title,category,base_price_inr,reseller_price_inr,status...'}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setError('');
                setResult(null);
              }}
            />
          </div>

          {rawText.trim() && (
            <>
              <div className="ap-import-summary">
                <div className="ap-import-pills">
                  <span className="ap-import-pill ap-import-pill-success">{formatLabel}</span>
                  <span className="ap-import-pill">{preview.items.length} product{preview.items.length === 1 ? '' : 's'}</span>
                  {totalVariants > 0 && (
                    <span className="ap-import-pill">{totalVariants} variant{totalVariants === 1 ? '' : 's'}</span>
                  )}
                  {totalImages > 0 && (
                    <span className="ap-import-pill">{totalImages} image{totalImages === 1 ? '' : 's'}</span>
                  )}
                  {warningCount > 0 && (
                    <span className="ap-import-pill ap-import-pill-warn">{warningCount} warning{warningCount === 1 ? '' : 's'}</span>
                  )}
                  {preview.errors.length > 0 && (
                    <span className="ap-import-pill ap-import-pill-danger">{preview.errors.length} error{preview.errors.length === 1 ? '' : 's'}</span>
                  )}
                </div>

                {isSheetFormat && (
                  <label className="ap-import-status-toggle">
                    <span>Publish as:</span>
                    <select
                      className="ap-select"
                      style={{ width: 'auto', minHeight: 'auto', padding: '4px 8px' }}
                      value={defaultStatus}
                      onChange={(e) => setDefaultStatus(e.target.value)}
                    >
                      <option value="active">Active (Live)</option>
                      <option value="draft">Draft (Review first)</option>
                    </select>
                  </label>
                )}
              </div>

              {preview.items.length > 0 && (
                <div className="ap-import-preview-wrap">
                  <table className="ap-import-preview-table">
                    <thead>
                      <tr>
                        <th>Img</th>
                        <th>SKU</th>
                        <th>Product / Specs</th>
                        <th>Vendor</th>
                        <th>Pricing (INR)</th>
                        <th>Stock</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.items.map((item) => {
                        const p = item.product;
                        const cover = p.images?.[0]?.url || '';
                        const specParts = [
                          p.category,
                          p.subcategory,
                          p.specs?.work,
                          p.specs?.pattern,
                        ].filter(Boolean);
                        return (
                          <tr key={`${p.sku}-${item.rowNumber}`}>
                            <td>
                              {cover ? (
                                <img src={cover} alt={p.sku} className="ap-import-thumb" loading="lazy" />
                              ) : (
                                <span className="ap-import-thumb" aria-hidden="true" />
                              )}
                            </td>
                            <td style={{ fontWeight: 'var(--admin-font-semibold)', whiteSpace: 'nowrap' }}>
                              {p.sku}
                              <span className="ap-import-sub">
                                {item.meta.imageCount} img · {item.variants.length || 0} var
                              </span>
                            </td>
                            <td>
                              <span style={{ fontWeight: 'var(--admin-font-semibold)' }}>{p.title}</span>
                              {specParts.length > 0 && (
                                <span className="ap-import-sub">{specParts.join(' · ')}</span>
                              )}
                              {item.warnings?.length > 0 && (
                                <span className="ap-import-warn-text">{item.warnings.join(' · ')}</span>
                              )}
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              {p.vendor_code || '—'}
                              {p.partner_name && <span className="ap-import-sub">{p.partner_name}</span>}
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              <span>B2B {formatInr(p.base_price_inr)} · B2R {formatInr(p.reseller_price_inr)}</span>
                              <span className="ap-import-sub">
                                {p.cost_price_inr != null ? `Cost ${formatInr(p.cost_price_inr)}` : ''}
                                {p.single_price_inr != null ? `${p.cost_price_inr != null ? ' · ' : ''}Single ${formatInr(p.single_price_inr)}` : ''}
                                {item.meta.autoPriced ? ' (auto)' : ''}
                              </span>
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              {p.specs?.quantity ?? '—'} / var
                              <span className="ap-import-sub">{p.weight_grams}g</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {preview.errors.length > 0 && (
                <div className="ap-banner-warn" style={{ flexDirection: 'column', gap: 'var(--admin-space-1)' }}>
                  <span>Skipped row(s):</span>
                  <ul className="ap-import-errors-list">
                    {preview.errors.map((err, idx) => (
                      <li key={idx}>Row {err.row}: {err.error}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {error && <div className="ap-banner-error"><span>{error}</span></div>}

          {result && (
            <div className="ap-banner-success" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--admin-space-1)' }}>
              <span>
                Import complete: {result.imported ?? 0} product(s) published/updated
                {result.variantsUpserted > 0 ? ` and ${result.variantsUpserted} variant(s) synced` : ''}
                {Array.isArray(result.errors) && result.errors.length > 0
                  ? ` (${result.errors.length} row error(s))`
                  : '.'}
              </span>
              {Array.isArray(result.errors) && result.errors.length > 0 && (
                <ul className="ap-import-errors-list">
                  {result.errors.map((err, idx) => (
                    <li key={idx}>
                      Row {err.row}{err.sku ? ` (${err.sku})` : ''}: {err.error}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--admin-space-2)' }}>
            <button type="button" className="ap-btn" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="ap-btn ap-btn-primary"
              disabled={importing || preview.items.length === 0}
              onClick={handleImport}
            >
              {primaryBtnLabel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
