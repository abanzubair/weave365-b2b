import { getRequestContext } from '@cloudflare/next-on-pages';
import { getVendorDigits } from '../../../src/constants/sellerProductOptions.js';

export const runtime = 'edge';

// Global in-memory cache for local development upload testing without S3 credentials or R2 bindings
globalThis.__localUploads = globalThis.__localUploads || new Map();

const R2_CONFIG = {
  endpoint: 'https://19495a554f7e8aee993d4f48a274a030.r2.cloudflarestorage.com',
  bucket: 'weave365image',
  accessKeyId: '28ac0a09db010b6ca8b739ed713c14f8',
  secretAccessKey: '4fafc48aec3ea2c083aa9deb52868c7f40a58ecadcc5dab23f3edc0b28da46a9',
  publicUrl: 'https://assets.weave365.com',
};

/**
 * Direct S3 API PUT to Cloudflare R2 using Web Crypto (SigV4)
 * Enables uploading directly to R2 in local dev or outside Cloudflare Pages bindings.
 */
async function sendR2S3Request(method, key, { buffer = null, contentType = null, env = {} } = {}) {
  const endpoint = (env?.R2_ENDPOINT || process.env.R2_ENDPOINT || R2_CONFIG.endpoint)?.replace(/\/$/, '');
  const bucket = env?.R2_BUCKET_NAME || process.env.R2_BUCKET_NAME || R2_CONFIG.bucket;
  const accessKeyId = env?.R2_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID || R2_CONFIG.accessKeyId;
  const secretAccessKey = env?.R2_SECRET_ACCESS_KEY || process.env.R2_SECRET_ACCESS_KEY || R2_CONFIG.secretAccessKey;

  if (!endpoint || !accessKeyId || !secretAccessKey) return null;

  const url = new URL(`${endpoint}/${bucket}/${key}`);
  const host = url.host;
  const path = url.pathname;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const payloadBytes = buffer || new Uint8Array(0);
  const hashBuffer = await crypto.subtle.digest('SHA-256', payloadBytes);
  const payloadHash = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = `${method}\n${path}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

  const canonicalReqHashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalRequest));
  const canonicalReqHash = Array.from(new Uint8Array(canonicalReqHashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${canonicalReqHash}`;

  async function hmac(keyBytes, data) {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const signature = await crypto.subtle.sign(
      'HMAC',
      cryptoKey,
      typeof data === 'string' ? new TextEncoder().encode(data) : data
    );
    return new Uint8Array(signature);
  }

  const kSecret = new TextEncoder().encode('AWS4' + secretAccessKey);
  const kDate = await hmac(kSecret, dateStamp);
  const kRegion = await hmac(kDate, region);
  const kService = await hmac(kRegion, service);
  const kSigning = await hmac(kService, 'aws4_request');
  const signatureBytes = await hmac(kSigning, stringToSign);
  const signatureHex = Array.from(signatureBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const authHeader = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signatureHex}`;
  const headers = {
    Host: host,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
    Authorization: authHeader,
  };
  if (contentType) headers['Content-Type'] = contentType;

  return fetch(url, {
    method,
    headers,
    ...(buffer ? { body: buffer } : {}),
  });
}

async function uploadToR2ViaS3(key, buffer, contentType, env = {}) {
  try {
    const res = await sendR2S3Request('PUT', key, {
      buffer,
      contentType: contentType || 'image/jpeg',
      env,
    });
    if (!res) return null;
    if (res.ok) {
      const baseUrl = env?.NEXT_PUBLIC_R2_URL || process.env.NEXT_PUBLIC_R2_URL || R2_CONFIG.publicUrl || 'https://assets.weave365.com';
      return `${baseUrl.replace(/\/$/, '')}/${key}`;
    }
    const errText = await res.text().catch(() => '');
    console.error(`[R2 S3 Upload Failed] HTTP ${res.status}:`, errText);
  } catch (err) {
    console.error('[R2 S3 Upload Exception]', err);
  }
  return null;
}

async function deleteFromR2ViaS3(key, env = {}) {
  try {
    const res = await sendR2S3Request('DELETE', key, { env });
    if (!res) return { deleted: false, reason: 's3_unconfigured' };
    if (res.ok || res.status === 204 || res.status === 404) {
      return { deleted: true, key };
    }
    const errText = await res.text().catch(() => '');
    return { deleted: false, key, reason: `s3_http_${res.status}: ${errText}` };
  } catch (err) {
    return { deleted: false, key, reason: err?.message || 's3_delete_error' };
  }
}

function sanitizePathSegment(val, fallback = 'item') {
  const cleaned = String(val || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '');
  return cleaned || fallback;
}

export async function POST(request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!file || typeof file === 'string') {
      return Response.json(
        { status: 'error', error: 'No file provided in the upload request' },
        { status: 400 }
      );
    }

    // Security: Validate file size (max 10MB)
    const MAX_SIZE_BYTES = 10 * 1024 * 1024;
    if (file.size > MAX_SIZE_BYTES) {
      return Response.json(
        { status: 'error', error: 'File size exceeds the 10MB limit.' },
        { status: 400 }
      );
    }

    const folderRaw = String(formData.get('folder') || formData.get('type') || '').trim().toLowerCase();
    const isVendorUpload =
      folderRaw === 'vendor_uploads' ||
      folderRaw === 'vendor-uploads' ||
      folderRaw === 'vendor_upload';
    const isProduct = folderRaw === 'products' || folderRaw === 'product' || isVendorUpload;
    const folder = isVendorUpload ? 'vendor_uploads' : isProduct ? 'products' : 'reviews';

    // Security: Validate MIME type
    // For product designs: strictly image files only (no PDFs, documents, or archives)
    const ALLOWED_MIME_TYPES = isProduct
      ? ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif']
      : ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif', 'application/pdf'];

    const fileMime = String(file.type || '').toLowerCase();
    if (fileMime && !ALLOWED_MIME_TYPES.includes(fileMime)) {
      return Response.json(
        {
          status: 'error',
          error: isProduct
            ? 'Invalid file type. Only image files (JPEG, PNG, WEBP, AVIF) can be uploaded for product designs.'
            : 'Invalid file type. Only JPEG, PNG, WEBP, AVIF, and PDF files are allowed.',
        },
        { status: 400 }
      );
    }

    const buffer = await file.arrayBuffer();

    const skuRaw = formData.get('sku') || formData.get('productId') || '';
    const uploaderRaw = formData.get('uploader') || formData.get('reviewerName') || formData.get('color') || '';
    const indexRaw = formData.get('index') || '';

    // Sanitize and create an organized bucket key:
    // For vendor uploads: vendor_uploads/{customer_name}_{vendor_id}/{design_folder}/{color}-{timestamp}[-{index}].{ext}
    // For products:       products/{sku}/{color}-{timestamp}[-{index}].{ext}
    // For reviews:        reviews/{sku}/{uploader}-{timestamp}[-{index}].{ext}
    const timestamp = Date.now();
    const cleanSku = String(skuRaw).trim().toLowerCase().replace(/[^a-z0-9.-]/g, '-').replace(/-+/g, '-') || 'general';
    const cleanUploader = String(uploaderRaw).trim().toLowerCase().replace(/[^a-z0-9.-]/g, '-').replace(/-+/g, '-') || (isProduct ? 'variant' : 'buyer');
    const cleanFileName = (file.name || 'photo.jpg').toLowerCase().replace(/[^a-z0-9.-]/g, '-').replace(/-+/g, '-');
    const ext = cleanFileName.split('.').pop() || 'jpg';
    const indexSuffix = indexRaw ? `-${indexRaw}` : '';

    let keyPrefix = `${folder}/${cleanSku}`;
    if (isVendorUpload) {
      const vendorNameRaw =
        formData.get('vendorName') ||
        formData.get('customerName') ||
        formData.get('sellerName') ||
        '';
      const vendorIdRaw =
        formData.get('vendorId') ||
        formData.get('vendorCode') ||
        formData.get('sellerCode') ||
        '';
      const designFolderRaw =
        formData.get('designFolder') ||
        formData.get('designKey') ||
        skuRaw ||
        '';

      const cleanVendorName = sanitizePathSegment(vendorNameRaw, 'vendor');
      const cleanVendorId = sanitizePathSegment(vendorIdRaw, 'unknown');
      const vendorFolder =
        cleanVendorId !== 'unknown' && cleanVendorName !== cleanVendorId
          ? `${cleanVendorName}_${cleanVendorId}`
          : cleanVendorId !== 'unknown'
            ? cleanVendorId
            : cleanVendorName;
      const cleanDesignFolder = sanitizePathSegment(designFolderRaw, `design-${timestamp}`);
      keyPrefix = `vendor_uploads/${vendorFolder}/${cleanDesignFolder}`;
    } else if (isProduct && skuRaw) {
      const vendorCodeRaw = String(
        formData.get('vendorCode') ||
        formData.get('vendorId') ||
        ''
      ).trim();
      if (vendorCodeRaw) {
        const vendorFolder = /\d/.test(vendorCodeRaw)
          ? getVendorDigits(vendorCodeRaw)
          : sanitizePathSegment(vendorCodeRaw, '00');
        keyPrefix = `${vendorFolder}/${cleanSku}`;
      }
    }

    // Key format in Cloudflare R2 bucket:
    const key = `${keyPrefix}/${cleanUploader}-${timestamp}${indexSuffix}.${ext}`;

    // Optional lightweight thumbnail file uploaded alongside
    const thumbFile = formData.get('thumbnail') || formData.get('thumb');
    let thumbBuffer = null;
    let thumbKey = '';
    let thumbContentType = 'image/webp';

    if (thumbFile && typeof thumbFile !== 'string') {
      try {
        thumbBuffer = await thumbFile.arrayBuffer();
        const thumbCleanName = (thumbFile.name || 'thumb.webp').toLowerCase().replace(/[^a-z0-9.-]/g, '-');
        const thumbExt = thumbCleanName.split('.').pop() || 'webp';
        thumbContentType = thumbFile.type || (thumbExt === 'webp' ? 'image/webp' : 'image/jpeg');
        thumbKey = `${keyPrefix}/${cleanUploader}-${timestamp}${indexSuffix}-thumb.${thumbExt}`;
      } catch (tErr) {
        console.warn('[Upload Route] Failed to read thumbnail buffer:', tErr);
      }
    }

    let isBindingUsed = false;
    let context = null;

    // Check if Cloudflare native bindings are available
    try {
      context = getRequestContext();
    } catch (e) {
      // not in Cloudflare Pages worker runtime
    }

    let storageProvider = 'none';
    let publicUrl = '';
    let publicThumbUrl = '';

    // 1. Try Cloudflare Pages native R2 binding if active
    if (context && context.env && context.env.R2_BUCKET) {
      try {
        await context.env.R2_BUCKET.put(key, buffer, {
          httpMetadata: {
            contentType: file.type || 'image/jpeg',
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });
        const baseUrl = context.env.NEXT_PUBLIC_R2_URL || process.env.NEXT_PUBLIC_R2_URL || R2_CONFIG.publicUrl || 'https://assets.weave365.com';
        publicUrl = `${baseUrl.replace(/\/$/, '')}/${key}`;
        storageProvider = 'cloudflare-r2-binding';

        // Also save thumbnail if present
        if (thumbBuffer && thumbKey) {
          try {
            await context.env.R2_BUCKET.put(thumbKey, thumbBuffer, {
              httpMetadata: {
                contentType: thumbContentType,
                cacheControl: 'public, max-age=31536000, immutable',
              },
            });
            publicThumbUrl = `${baseUrl.replace(/\/$/, '')}/${thumbKey}`;
          } catch (tBindErr) {
            console.warn('[Upload Route] Native R2 thumbnail upload failed:', tBindErr);
          }
        }
      } catch (bindErr) {
        console.warn('[Upload Route] Native R2 binding upload failed:', bindErr);
      }
    }

    // 2. Try direct Cloudflare R2 S3 API upload (via env or R2_CONFIG credentials)
    if (!publicUrl) {
      try {
        const r2Url = await uploadToR2ViaS3(key, buffer, file.type || 'image/jpeg', context?.env);
        if (r2Url) {
          publicUrl = r2Url;
          storageProvider = 'cloudflare-r2-s3';
        }

        // Also upload thumbnail via S3 if present
        if (thumbBuffer && thumbKey) {
          try {
            const r2ThumbUrl = await uploadToR2ViaS3(thumbKey, thumbBuffer, thumbContentType, context?.env);
            if (r2ThumbUrl) {
              publicThumbUrl = r2ThumbUrl;
            }
          } catch (tS3Err) {
            console.warn('[Upload Route] Direct R2 S3 thumbnail upload error:', tS3Err);
          }
        }
      } catch (r2S3Err) {
        console.warn('[Upload Route] Direct R2 S3 upload error:', r2S3Err);
      }
    }

    // 3. Fallback: Local dev in-memory (only when Cloudflare R2 is offline in local dev)
    if (!publicUrl) {
      console.warn(`[Upload Route] R2 upload unavailable, falling back to local in-memory storage for key: ${key}`);
      globalThis.__localUploads.set(key, {
        buffer: new Uint8Array(buffer),
        type: file.type || 'image/jpeg'
      });
      publicUrl = `/api/image?key=${key}`;
      storageProvider = 'local-in-memory';

      if (thumbBuffer && thumbKey) {
        globalThis.__localUploads.set(thumbKey, {
          buffer: new Uint8Array(thumbBuffer),
          type: thumbContentType,
        });
        publicThumbUrl = `/api/image?key=${thumbKey}`;
      }
    }

    return Response.json({
      status: 'success',
      url: publicUrl,
      thumbUrl: publicThumbUrl || publicUrl,
      key,
      thumbKey: thumbKey || key,
      via: storageProvider,
    });
  } catch (err) {
    console.error('[Upload API Route Error]:', err);
    return Response.json(
      {
        status: 'error',
        error: err.message || 'An error occurred during file upload.',
      },
      { status: 500 }
    );
  }
}

function inferMimeTypeFromKey(key) {
  const ext = String(key || '').split('?')[0].split('.').pop()?.toLowerCase() || '';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'png') return 'image/png';
  if (ext === 'avif') return 'image/avif';
  if (ext === 'gif') return 'image/gif';
  return 'image/jpeg';
}

export function extractR2KeyFromUrl(imageUrl) {
  const urlStr = String(imageUrl || '').trim();
  if (!urlStr) return '';

  if (urlStr.startsWith('/api/image')) {
    try {
      const parsed = new URL(urlStr, 'https://www.weave365.com');
      return String(parsed.searchParams.get('key') || '').replace(/^\/+/, '');
    } catch {
      return '';
    }
  }

  if (urlStr.includes('assets.weave365.com/')) {
    try {
      const parsed = new URL(urlStr);
      return parsed.pathname.replace(/^\/+/, '');
    } catch {
      const parts = urlStr.split('assets.weave365.com/');
      return (parts[1] || '').split('?')[0].replace(/^\/+/, '');
    }
  }

  if (urlStr.includes('.r2.cloudflarestorage.com/')) {
    const parts = urlStr.split('.r2.cloudflarestorage.com/');
    if (parts[1]) {
      const pathParts = parts[1].split('/').filter(Boolean);
      const bucket = process.env.R2_BUCKET_NAME || R2_CONFIG.bucket;
      if (pathParts[0] === bucket) pathParts.shift();
      return pathParts.join('/').split('?')[0];
    }
  }

  return '';
}

/**
 * Safely deletes an R2 object by its public URL (`https://assets.weave365.com/...`)
 * using the native Cloudflare R2 binding if available, or logs/skips safely.
 *
 * @param {string} imageUrl
 * @returns {Promise<{ deleted: boolean, key?: string, reason?: string }>}
 */
export async function deleteFromR2ByUrl(imageUrl) {
  const urlStr = String(imageUrl || '').trim();
  if (!urlStr || !urlStr.includes('assets.weave365.com/')) {
    return { deleted: false, reason: 'not_r2_url' };
  }

  const key = extractR2KeyFromUrl(urlStr);
  if (!key) {
    return { deleted: false, reason: 'empty_key' };
  }

  let context = null;
  try {
    context = getRequestContext();
  } catch {
    // Outside Cloudflare Pages request context
  }

  const r2Bucket = context?.env?.R2_BUCKET;
  if (r2Bucket && typeof r2Bucket.delete === 'function') {
    try {
      await r2Bucket.delete(key);
      return { deleted: true, key };
    } catch (err) {
      console.warn(`[R2 Delete] Failed to delete ${key}:`, err?.message || err);
      return { deleted: false, key, reason: err?.message || 'r2_delete_error' };
    }
  }

  const s3Res = await deleteFromR2ViaS3(key, context?.env);
  if (s3Res.deleted) {
    return s3Res;
  }

  console.info(`[R2 Delete] Unable to delete key ${key}: ${s3Res.reason || 'r2_binding_unavailable'}`);
  return { deleted: false, key, reason: s3Res.reason || 'r2_binding_unavailable' };
}

/**
 * Transfers an R2 object from its current key (e.g. `vendor_uploads/...`) to `destKey`
 * (e.g. `02/102046/rani-satin-silk-saree-102046-0.webp`) and removes the source object.
 *
 * @param {string} sourceUrl
 * @param {string} destKey
 * @returns {Promise<{ moved: boolean, url: string, key?: string, via?: string, reason?: string }>}
 */
export async function moveR2ObjectByUrl(sourceUrl, destKey) {
  const cleanDestKey = String(destKey || '').trim().replace(/^\/+/, '');
  const sourceKey = extractR2KeyFromUrl(sourceUrl);

  if (!sourceKey || !cleanDestKey || sourceKey === cleanDestKey) {
    return { moved: false, url: sourceUrl, reason: sourceKey === cleanDestKey ? 'same_key' : 'invalid_key' };
  }

  let context = null;
  try {
    context = getRequestContext();
  } catch {
    // Outside Cloudflare Pages request context
  }

  const env = context?.env || {};
  const r2Bucket = env?.R2_BUCKET;

  // 1. Try Cloudflare Pages native R2 binding
  if (r2Bucket && typeof r2Bucket.get === 'function' && typeof r2Bucket.put === 'function') {
    try {
      const obj = await r2Bucket.get(sourceKey);
      if (obj) {
        const buffer = await obj.arrayBuffer();
        const contentType = obj.httpMetadata?.contentType || inferMimeTypeFromKey(cleanDestKey);
        await r2Bucket.put(cleanDestKey, buffer, {
          httpMetadata: {
            contentType,
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });
        await r2Bucket.delete(sourceKey).catch((delErr) => {
          console.warn(`[R2 Move] Failed to delete source ${sourceKey} after binding copy:`, delErr?.message || delErr);
        });
        const baseUrl = env?.NEXT_PUBLIC_R2_URL || process.env.NEXT_PUBLIC_R2_URL || R2_CONFIG.publicUrl || 'https://assets.weave365.com';
        return {
          moved: true,
          url: `${baseUrl.replace(/\/$/, '')}/${cleanDestKey}`,
          key: cleanDestKey,
          via: 'cloudflare-r2-binding',
        };
      }
    } catch (err) {
      console.warn(`[R2 Move] Binding move failed for ${sourceKey}:`, err?.message || err);
    }
  }

  // 2. Try direct R2 S3 API (local dev or outside Pages binding)
  try {
    const getRes = await sendR2S3Request('GET', sourceKey, { env });
    if (getRes && getRes.ok) {
      const buffer = await getRes.arrayBuffer();
      const contentType = getRes.headers.get('content-type') || inferMimeTypeFromKey(cleanDestKey);
      const putUrl = await uploadToR2ViaS3(cleanDestKey, buffer, contentType, env);
      if (putUrl) {
        await deleteFromR2ViaS3(sourceKey, env).catch((delErr) => {
          console.warn(`[R2 Move] Failed to delete source ${sourceKey} after S3 copy:`, delErr?.message || delErr);
        });
        return {
          moved: true,
          url: putUrl,
          key: cleanDestKey,
          via: 'cloudflare-r2-s3',
        };
      }
    }
  } catch (s3Err) {
    console.warn(`[R2 Move] S3 move failed for ${sourceKey}:`, s3Err?.message || s3Err);
  }

  // 3. Fallback: local dev in-memory map
  if (globalThis.__localUploads.has(sourceKey)) {
    const entry = globalThis.__localUploads.get(sourceKey);
    globalThis.__localUploads.set(cleanDestKey, entry);
    globalThis.__localUploads.delete(sourceKey);
    return {
      moved: true,
      url: `/api/image?key=${cleanDestKey}`,
      key: cleanDestKey,
      via: 'local-in-memory',
    };
  }

  return { moved: false, url: sourceUrl, reason: 'source_not_found' };
}