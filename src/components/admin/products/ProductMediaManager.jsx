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
} from '../../icons.jsx';
import { COLOR_OPTIONS } from '../../../constants/sellerProductOptions.js';
import { getAdminAuthHeaders } from './apiClient.js';

export default function ProductMediaManager({
  images = [],
  onChange,
  folder = 'products',
}) {
  const [uploading, setUploading] = useState(false);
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

  return (
    <div className="ap-card ap-card-padded">
      <div className="ap-card-header" style={{ padding: '0 0 var(--admin-space-3)', marginBottom: 'var(--admin-space-3)' }}>
        <h3 className="ap-card-title">Media</h3>
        <span className="ap-helper">First image is the Featured Cover</span>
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
          {normalizedImages.map((img, idx) => (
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
          ))}
        </div>
      )}
    </div>
  );
}
