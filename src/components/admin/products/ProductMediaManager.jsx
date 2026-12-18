/**
 * @file ProductMediaManager.jsx
 * @description Drag-and-drop R2 image uploader, reordering, alt text & color tag editor.
 */
import { useState, useRef } from 'react';
import {
  ArrowUpTrayIcon,
  ArrowLeft,
  ArrowRight,
  Trash2,
  PhotoIcon,
  Download,
} from '../../icons.jsx';
import { COLOR_OPTIONS, getVendorDigits } from '../../../constants/sellerProductOptions.js';
import { extractImagePath, getOriginalImageUrl } from '../../../utils/imageOptimizer.js';
import { getAdminAuthHeaders } from './apiClient.js';

function resolveTargetR2Prefix(folder, sku, vendorCode) {
  const cleanSku = String(sku || '').trim().toLowerCase().replace(/[^a-z0-9.-]/g, '-').replace(/-+/g, '-');
  const rawVendor = String(vendorCode || '').trim();
  if (cleanSku && rawVendor) {
    const vendorFolder = /\d/.test(rawVendor)
      ? getVendorDigits(rawVendor)
      : rawVendor.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^[-_]+|[-_]+$/g, '') || '00';
    return `${vendorFolder}/${cleanSku}`;
  }
  return `${folder}/${cleanSku || 'general'}`;
}

export default function ProductMediaManager({
  images = [],
  variants = [],
  onChange,
  folder = 'products',
  sku = '',
  vendorCode = '',
  productTitle = '',
}) {
  const targetR2Prefix = resolveTargetR2Prefix(folder, sku, vendorCode);
  const [uploading, setUploading] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);
  const fileInputRef = useRef(null);

  const normalizedImages = (images || []).map((img, idx) =>
    typeof img === 'string'
      ? { url: img, alt: '', color: '', sort_order: idx, is_primary: idx === 0 }
      : {
          url: img.url || '',
          alt: img.alt || '',
          color: img.color || '',
          sort_order: idx,
          is_primary: idx === 0,
        }
  );

  const emitChange = (nextList) => {
    const updated = nextList.map((item, idx) => ({
      ...item,
      sort_order: idx,
      is_primary: idx === 0,
    }));
    onChange(updated);
  };

  const uploadFiles = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f && f.type?.startsWith('image/'));
    if (files.length === 0) {
      setUploadError('Please select valid image files (JPEG, PNG, WebP).');
      return;
    }

    setUploading(true);
    setUploadError('');

    try {
      const headers = await getAdminAuthHeaders();
      const uploadedItems = [];

      for (const file of files) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('folder', folder);
        if (sku) formData.append('sku', sku);
        if (vendorCode) formData.append('vendorCode', vendorCode);

        const res = await fetch('/api/upload', {
          method: 'POST',
          headers,
          body: formData,
        });
        const data = await res.json();
        if (!res.ok || !data?.url) {
          throw new Error(data?.error || `Failed to upload ${file.name}`);
        }
        uploadedItems.push({
          url: data.url,
          alt: '',
          color: '',
        });
      }

      emitChange([...normalizedImages, ...uploadedItems]);
    } catch (err) {
      setUploadError(err.message || 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDropZone = (e) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer?.files?.length) {
      void uploadFiles(e.dataTransfer.files);
    }
  };

  const handleMove = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= normalizedImages.length || fromIdx === toIdx) return;
    const next = [...normalizedImages];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    emitChange(next);
  };

  const handleFieldChange = (idx, field, value) => {
    const next = normalizedImages.map((img, i) =>
      i === idx ? { ...img, [field]: value } : img
    );
    emitChange(next);
  };

  const handleRemove = (idx) => {
    const next = normalizedImages.filter((_, i) => i !== idx);
    emitChange(next);
  };

  // Collect all unique downloadable image entries (gallery + any variant-specific images)
  const downloadableEntries = (() => {
    const seen = new Set();
    const list = [];
    const variantColorByUrl = new Map();
    for (const v of Array.isArray(variants) ? variants : []) {
      const vUrl = String(v?.image_url || v?.image || '').trim();
      if (vUrl && v?.color && !variantColorByUrl.has(vUrl)) {
        variantColorByUrl.set(vUrl, String(v.color).trim());
      }
    }

    for (const img of normalizedImages) {
      const u = String(img?.url || '').trim();
      if (!u || seen.has(u)) continue;
      seen.add(u);
      list.push({
        url: u,
        label: img.color || variantColorByUrl.get(u) || '',
      });
    }

    for (const v of Array.isArray(variants) ? variants : []) {
      const u = String(v?.image_url || v?.image || '').trim();
      if (!u || seen.has(u)) continue;
      seen.add(u);
      list.push({
        url: u,
        label: v?.color ? String(v.color).trim() : '',
      });
    }

    return list;
  })();

  const handleDownloadAllZip = async () => {
    if (downloadingZip || downloadableEntries.length === 0) return;
    setDownloadingZip(true);
    setUploadError('');
    setDownloadProgress(`0/${downloadableEntries.length}`);

    try {
      const [{ default: JSZip }, fileSaverModule] = await Promise.all([
        import('jszip'),
        import('file-saver'),
      ]);
      const saveAs = fileSaverModule?.saveAs || fileSaverModule?.default || fileSaverModule;

      const baseSlug = String(sku || productTitle || 'product')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'product';

      const zip = new JSZip();
      const zipFolder = zip.folder(baseSlug);
      let completed = 0;
      let successCount = 0;

      await Promise.all(
        downloadableEntries.map(async (entry, idx) => {
          try {
            const rawUrl = getOriginalImageUrl(entry.url) || entry.url;
            let blob = null;

            if (/^https?:\/\//i.test(rawUrl)) {
              try {
                const proxyRes = await fetch(`/api/image?url=${encodeURIComponent(rawUrl)}`);
                if (proxyRes.ok) {
                  blob = await proxyRes.blob();
                }
              } catch {
                // Fallback to direct fetch below
              }
            }

            if (!blob) {
              const directRes = await fetch(rawUrl);
              if (directRes.ok) {
                blob = await directRes.blob();
              }
            }

            if (blob && blob.size > 0) {
              const mime = String(blob.type || '').toLowerCase();
              let ext = 'jpg';
              if (mime.includes('webp')) ext = 'webp';
              else if (mime.includes('png')) ext = 'png';
              else if (mime.includes('avif')) ext = 'avif';
              else if (mime.includes('jpeg') || mime.includes('jpg')) ext = 'jpg';
              else {
                const urlExt = rawUrl.split('?')[0].split('.').pop()?.toLowerCase();
                if (['jpg', 'jpeg', 'png', 'webp', 'avif'].includes(urlExt)) {
                  ext = urlExt;
                }
              }

              const padIdx = String(idx + 1).padStart(2, '0');
              const colorSlug = entry.label
                ? `-${entry.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`
                : '';
              const fileName = `${padIdx}${colorSlug || '-image'}.${ext}`;
              zipFolder.file(fileName, blob);
              successCount += 1;
            }
          } catch (err) {
            console.warn(`[ProductMediaManager] Failed to fetch image ${idx + 1}:`, err);
          } finally {
            completed += 1;
            setDownloadProgress(`${completed}/${downloadableEntries.length}`);
          }
        })
      );

      if (successCount === 0) {
        throw new Error('Unable to download image files. Please verify image URLs.');
      }

      setDownloadProgress('Zipping…');
      const content = await zip.generateAsync({ type: 'blob' });
      const zipFilename = `${baseSlug}-images.zip`;

      if (typeof saveAs === 'function') {
        saveAs(content, zipFilename);
      } else {
        const blobUrl = URL.createObjectURL(content);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = zipFilename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
      }
    } catch (err) {
      setUploadError(err.message || 'Failed to create ZIP of images');
    } finally {
      setDownloadingZip(false);
      setDownloadProgress('');
    }
  };

  return (
    <div className="ap-card ap-card-padded">
      <div className="ap-card-header" style={{ padding: '0 0 var(--admin-space-3)', marginBottom: 'var(--admin-space-3)', flexWrap: 'wrap', gap: 'var(--admin-space-2)' }}>
        <div>
          <h3 className="ap-card-title">Media</h3>
          <span className="ap-helper">First image is the Featured Cover</span>
        </div>
        {downloadableEntries.length > 0 && (
          <button
            type="button"
            className="ap-btn ap-btn-sm"
            disabled={downloadingZip || uploading}
            onClick={handleDownloadAllZip}
            title={`Download all ${downloadableEntries.length} image(s) as a ZIP folder`}
          >
            <Download size={14} />
            <span>
              {downloadingZip
                ? `Downloading (${downloadProgress || '…'})`
                : `Download All (${downloadableEntries.length}) ZIP`}
            </span>
          </button>
        )}
      </div>

      <div
        className={`ap-dropzone ${isDraggingOver ? 'dragging' : ''}`}
        onClick={() => !uploading && fileInputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={handleDropZone}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files?.length) {
              void uploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <ArrowUpTrayIcon size={24} />
        <div style={{ marginTop: 'var(--admin-space-2)', fontWeight: 'var(--admin-font-semibold)', fontSize: 'var(--admin-text-sm)' }}>
          {uploading ? 'Uploading to Cloudflare R2…' : 'Drag & drop product images or click to browse'}
        </div>
        <div className="ap-helper" style={{ marginTop: 'var(--admin-space-1)' }}>
          Supports multiple images · Stored on R2 CDN
        </div>
        <div
          className="ap-helper"
          style={{
            marginTop: 'var(--admin-space-1)',
            fontFamily: 'monospace',
            wordBreak: 'break-all',
          }}
        >
          R2 Path: <strong>{targetR2Prefix}/</strong>
        </div>
      </div>

      {uploadError && (
        <div className="ap-banner-error" style={{ marginTop: 'var(--admin-space-3)' }}>
          <span>{uploadError}</span>
        </div>
      )}

      {normalizedImages.length === 0 ? (
        <div className="ap-empty-state" style={{ padding: 'var(--admin-space-5) var(--admin-space-2)' }}>
          <PhotoIcon size={24} />
          <div style={{ marginTop: 'var(--admin-space-1)' }}>No images uploaded yet</div>
        </div>
      ) : (
        <div className="ap-media-grid">
          {normalizedImages.map((img, idx) => {
            const storedPath = extractImagePath(img.url) || img.url;
            return (
              <div
                key={`${img.url}-${idx}`}
                className="ap-media-card"
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null && dragIndex !== idx) {
                    handleMove(dragIndex, idx);
                  }
                  setDragIndex(null);
                }}
              >
                <div className="ap-media-thumb-wrap">
                  <img src={img.url} alt={img.alt || `Product image ${idx + 1}`} className="ap-media-thumb" />
                  {idx === 0 && <span className="ap-media-cover-badge">Cover</span>}
                </div>
                <div className="ap-media-meta">
                  {storedPath && (
                    <div
                      title={storedPath}
                      style={{
                        fontFamily: 'monospace',
                        fontSize: 'var(--admin-text-xs)',
                        color: 'var(--admin-text-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {storedPath}
                    </div>
                  )}
                  <input
                  type="text"
                  className="ap-input"
                  placeholder="Alt text (SEO)"
                  value={img.alt}
                  onChange={(e) => handleFieldChange(idx, 'alt', e.target.value)}
                />
                <select
                  className="ap-select"
                  value={img.color}
                  onChange={(e) => handleFieldChange(idx, 'color', e.target.value)}
                >
                  <option value="">Color tag (optional)</option>
                  {COLOR_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <div className="ap-media-actions">
                  <div style={{ display: 'flex', gap: 'var(--admin-space-1)' }}>
                    <button
                      type="button"
                      className="ap-btn ap-btn-icon-sm"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, idx - 1)}
                      title="Move left"
                      aria-label="Move image left"
                    >
                      <ArrowLeft size={14} />
                    </button>
                    <button
                      type="button"
                      className="ap-btn ap-btn-icon-sm"
                      disabled={idx === normalizedImages.length - 1}
                      onClick={() => handleMove(idx, idx + 1)}
                      title="Move right"
                      aria-label="Move image right"
                    >
                      <ArrowRight size={14} />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="ap-btn ap-btn-icon-sm ap-btn-danger"
                    onClick={() => handleRemove(idx)}
                    title="Delete image"
                    aria-label="Delete image"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
