/**
 * @file ProductCsvModal.jsx
 * @description CSV Import & Export modal for bulk catalog management.
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowUpTrayIcon, Download } from '../../icons.jsx';
import { adminProductsFetch, getAdminAuthHeaders } from './apiClient.js';

export default function ProductCsvModal({ open, onClose, onImported }) {
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  if (!open) return null;

  const handleFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setError('');
    setResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
    };
    reader.onerror = () => setError('Failed to read CSV file.');
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!csvText.trim()) {
      setError('Please upload a CSV file or paste CSV content first.');
      return;
    }
    setImporting(true);
    setError('');
    setResult(null);
    try {
      const data = await adminProductsFetch('/api/admin/products/import-csv', {
        method: 'POST',
        body: JSON.stringify({ csv: csvText }),
      });
      setResult(data);
      onImported?.();
    } catch (err) {
      setError(err.message || 'CSV import failed');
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

  return createPortal(
    <div className="ap-overlay" onClick={onClose}>
      <div className="ap-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ap-card-header">
          <h3 className="ap-card-title">Import / Export Products CSV</h3>
          <button type="button" className="ap-btn ap-btn-icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="ap-card-padded" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--admin-space-4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--admin-space-2)' }}>
            <span className="ap-helper">
              Export current catalog or upload a CSV to create/update products by SKU.
            </span>
            <button type="button" className="ap-btn ap-btn-sm" onClick={handleExport} disabled={exporting}>
              <Download size={14} />
              <span>{exporting ? 'Exporting…' : 'Download Current CSV'}</span>
            </button>
          </div>

          <label className="ap-dropzone" style={{ padding: 'var(--admin-space-4)' }}>
            <input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={handleFilePick} />
            <ArrowUpTrayIcon size={20} />
            <div style={{ marginTop: 'var(--admin-space-1)', fontSize: 'var(--admin-text-sm)', fontWeight: 'var(--admin-font-semibold)' }}>
              {fileName ? `Selected: ${fileName}` : 'Click to select a .csv file'}
            </div>
          </label>

          <div className="ap-field">
            <label className="ap-label">Or paste CSV content</label>
            <textarea
              className="ap-textarea"
              rows={7}
              placeholder="sku,title,category,base_price_inr,reseller_price_inr,status..."
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
          </div>

          {error && <div className="ap-banner-error"><span>{error}</span></div>}

          {result && (
            <div className="ap-banner-success">
              <span>
                Import complete: {result.imported ?? 0} product(s) imported/updated
                {Array.isArray(result.errors) && result.errors.length > 0
                  ? `, ${result.errors.length} row error(s)`
                  : '.'}
              </span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--admin-space-2)' }}>
            <button type="button" className="ap-btn" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="ap-btn ap-btn-primary"
              disabled={importing || !csvText.trim()}
              onClick={handleImport}
            >
              {importing ? 'Importing…' : 'Import CSV'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
