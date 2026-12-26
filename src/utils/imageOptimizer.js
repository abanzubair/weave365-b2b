/**
 * @file imageOptimizer.js
 * @description Centralized single source of truth for Cloudflare Image Transformations.
 * 
 * Architecture:
 * - Keeps high-quality master JPEGs in Cloudflare R2 (bucket: weave365image).
 * - Dynamically requests optimized WebP/AVIF versions on-demand via Cloudflare's
 *   Image Transformation layer:
 *   https://<CDN_DOMAIN>/cdn-cgi/image/<OPTIONS>/<ORIGINAL_PATH>
 * - Constrains transformations to a small, predictable set of presets (400px, 800px, 1400px, 2400px)
 *   to maximize edge caching and strictly control transformation costs.
 * - Guarantees aspect ratio preservation (fit=scale-down).
 * - Provides graceful fallback to the original R2 JPEG URL if transformations are disabled or fail.
 */

// 1. Standard transformation presets (Deterministic & Edge-Cached)
export const IMAGE_PRESETS = {
  thumbnail: { width: 120, quality: 70, format: 'auto', fit: 'scale-down' },
  card: { width: 320, quality: 70, format: 'auto', fit: 'scale-down' },
  listing: { width: 700, quality: 70, format: 'auto', fit: 'scale-down' },
  detail: { width: 1200, quality: 78, format: 'auto', fit: 'scale-down' },
  zoom: { width: 2400, quality: 85, format: 'auto', fit: 'scale-down' },
  og: { width: 800, quality: 75, format: 'jpeg', fit: 'scale-down' },
};

/**
 * Returns the configured base CDN domain for Cloudflare image delivery.
 * Defaults to NEXT_PUBLIC_R2_URL or 'https://assets.weave365.com'.
 */
export function getImageBaseUrl() {
  const envVal =
    (typeof process !== 'undefined' && process.env && (
      process.env.NEXT_PUBLIC_CLOUDFLARE_IMAGE_BASE_URL ||
      process.env.CLOUDFLARE_IMAGE_BASE_URL ||
      process.env.NEXT_PUBLIC_R2_URL
    ));
  if (typeof envVal === 'string' && envVal.trim() !== '') {
    return envVal.trim().replace(/\/+$/, '');
  }
  return 'https://assets.weave365.com';
}

/**
 * Checks whether Cloudflare Image Transformations are active in the current environment.
 * Can be explicitly disabled by setting NEXT_PUBLIC_ENABLE_IMAGE_TRANSFORM=false.
 */
export function isTransformationEnabled() {
  if (typeof process === 'undefined' || !process.env) return true;
  if (process.env.NEXT_PUBLIC_ENABLE_IMAGE_TRANSFORM === 'false') return false;
  if (process.env.NEXT_PUBLIC_CLOUDFLARE_TRANSFORM_ENABLED === 'false') return false;
  return true;
}

/**
 * Checks if a given asset URL or path is eligible for transformation.
 * Returns false for empty strings, data URIs, SVGs, and non-image media.
 */
export function isTransformableImage(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;

  // Do not transform data URIs or blob URLs
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return false;

  // Do not transform SVGs (vector graphics should remain vector)
  const cleanPath = trimmed.split('?')[0].toLowerCase();
  if (cleanPath.endsWith('.svg')) return false;

  // Do not transform video embeds or video files
  if (
    cleanPath.endsWith('.mp4') ||
    cleanPath.endsWith('.webm') ||
    cleanPath.endsWith('.ogg') ||
    trimmed.includes('youtube.com') ||
    trimmed.includes('youtu.be')
  ) {
    return false;
  }

  return true;
}

function getSiteBaseUrl() {
  const configuredSiteUrl =
    (typeof process !== 'undefined' && process.env && (
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.SITE_URL
    )) || 'https://www.weave365.com';
  return configuredSiteUrl.trim().replace(/\/+$/, '');
}

const LOCAL_STATIC_PATH_RE = /^\/(assets|images|downloads|fonts)\//i;
const LOCAL_ROOT_ASSET_RE = /^\/[^/]+\.(png|jpe?g|webp|gif|ico|svg)$/i;

function isLocalSiteAsset(trimmed, cleanSiteUrl) {
  if (!trimmed) return false;
  if (
    trimmed.includes('assets.weave365.com') ||
    trimmed.includes('images.weave365.in') ||
    trimmed.includes('r2.cloudflarestorage.com')
  ) {
    return false;
  }
  if (trimmed.includes('www.weave365.com') || trimmed.startsWith(cleanSiteUrl)) {
    return true;
  }
  return LOCAL_STATIC_PATH_RE.test(trimmed) || LOCAL_ROOT_ASSET_RE.test(trimmed);
}

function stripCdnCgiPrefixes(raw) {
  let val = String(raw || '').trim();
  let passes = 0;
  while (passes < 5) {
    const match = val.match(/(?:^|\/)cdn-cgi\/image\//);
    if (!match) break;
    const afterCdnCgi = val.slice(match.index + match[0].length);
    const slashIdx = afterCdnCgi.indexOf('/');
    if (slashIdx === -1) break;
    val = afterCdnCgi.slice(slashIdx + 1).trim();
    passes += 1;
  }
  return val;
}

function encodePathPreservingEscapes(path) {
  if (!path) return '';
  const qIdx = path.indexOf('?');
  const rawPathname = qIdx === -1 ? path : path.slice(0, qIdx);
  const search = qIdx === -1 ? '' : path.slice(qIdx);
  const normalized = rawPathname
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => {
      if (!segment) return '';
      // Avoid double-encoding existing %XX escapes while encoding raw spaces/special chars
      return segment.replace(/[\s<>"{}|\\^`]/g, (ch) => encodeURIComponent(ch));
    })
    .join('/');
  return normalized + search;
}

/**
 * Parses the raw image path/key from any URL (relative, absolute CDN, S3 R2 endpoint,
 * or an existing /cdn-cgi/image/ transformed URL).
 * 
 * @param {string} sourceUrl 
 * @returns {string} Clean relative path (e.g. "saree/111001/0.jpg" or "products/kan-001.jpg")
 */
export function extractImagePath(sourceUrl) {
  if (!sourceUrl || typeof sourceUrl !== 'string') return '';
  let val = stripCdnCgiPrefixes(sourceUrl);

  // Handle direct Cloudflare R2 S3 storage endpoints
  if (val.includes('.r2.cloudflarestorage.com/')) {
    const parts = val.split('.r2.cloudflarestorage.com/');
    if (parts[1]) {
      const pathParts = parts[1].split('/');
      // Remove bucket name if present as first path segment
      const bucket = (typeof process !== 'undefined' && process.env?.R2_BUCKET_NAME) || 'weave365image';
      if (pathParts[0] === bucket) {
        pathParts.shift();
      }
      return encodePathPreservingEscapes(pathParts.join('/'));
    }
  }

  // Handle absolute URLs on known domains
  const domainMatches = [
    'assets.weave365.com/',
    'weave365.com/',
    'weave365.in/',
  ];

  for (const domain of domainMatches) {
    if (val.includes(domain)) {
      const parts = val.split(domain);
      return encodePathPreservingEscapes(parts[1] || '');
    }
  }

  // If it's a full URL on another domain (e.g. Supabase storage or Drive)
  if (/^https?:\/\//i.test(val)) {
    try {
      const parsed = new URL(val);
      const configuredBase = getImageBaseUrl();
      if (configuredBase) {
        const configuredHost = new URL(configuredBase).host;
        if (parsed.host === configuredHost) {
          return encodePathPreservingEscapes(parsed.pathname.replace(/^\/+/, '') + parsed.search);
        }
      }
      // External origin - return as-is
      return val;
    } catch {
      return val;
    }
  }

  // Relative path - strip leading slashes and safely encode spaces
  return encodePathPreservingEscapes(val);
}

/**
 * Reconstructs the canonical original (raw/untransformed) image URL in R2.
 * Used for high-res photo downloads and runtime onError fallback.
 * 
 * @param {string} url - Any image URL or transformed URL
 * @returns {string} The raw source URL (e.g. "https://assets.weave365.com/saree/111001/0.jpg")
 */
export function getOriginalImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!isTransformableImage(trimmed)) return trimmed;

  const path = extractImagePath(trimmed);
  if (!path) return trimmed;

  // If path is still a full external URL, return it
  if (/^https?:\/\//i.test(path)) return path;

  const cleanSiteUrl = getSiteBaseUrl();
  const baseUrl = isLocalSiteAsset(stripCdnCgiPrefixes(trimmed), cleanSiteUrl)
    ? cleanSiteUrl
    : (getImageBaseUrl() || 'https://assets.weave365.com');
  return `${baseUrl}/${path.replace(/^\/+/, '')}`;
}

/**
 * Serializes transformation options into Cloudflare's comma-separated options string.
 * Example: "width=800,quality=85,format=auto,fit=scale-down"
 * 
 * @param {Object} options 
 * @returns {string}
 */
export function formatCloudflareOptions(options = {}) {
  const parts = [];

  if (options.width) parts.push(`width=${Math.round(options.width)}`);
  if (options.height) parts.push(`height=${Math.round(options.height)}`);
  if (options.quality) parts.push(`quality=${Math.round(options.quality)}`);

  // Default format to 'auto' for modern browser negotiation (WebP / AVIF)
  const format = options.format || 'auto';
  if (format) parts.push(`format=${format}`);

  // Default fit to 'scale-down' to preserve aspect ratio and avoid enlarging
  const fit = options.fit || 'scale-down';
  if (fit) parts.push(`fit=${fit}`);

  if (options.metadata) parts.push(`metadata=${options.metadata}`);

  return parts.join(',');
}

/**
 * Main URL Transformation Utility.
 * Converts any source image into a Cloudflare Image Transformation URL.
 * 
 * @param {string} sourceUrl - The source JPEG URL or relative path in R2
 * @param {string|Object} [presetOrOptions='listing'] - Preset name ('listing' | 'detail' | 'zoom' | 'thumbnail') or custom options
 * @returns {string} The transformed URL or original URL fallback
 * 
 * @example
 * getOptimizedImageUrl('saree/111001/0.jpg', 'listing')
 * // => "https://assets.weave365.com/cdn-cgi/image/width=800,quality=85,format=auto,fit=scale-down/saree/111001/0.jpg"
 * 
 * getOptimizedImageUrl('https://assets.weave365.com/products/kan-001.jpg', 'detail')
 * // => "https://assets.weave365.com/cdn-cgi/image/width=1400,quality=88,format=auto,fit=scale-down/products/kan-001.jpg"
 */
export function getOptimizedImageUrl(sourceUrl, presetOrOptions = 'listing') {
  if (!sourceUrl || typeof sourceUrl !== 'string') return '';
  const trimmed = sourceUrl.trim();
  if (!trimmed) return '';

  // Return non-transformable assets untouched
  if (!isTransformableImage(trimmed)) {
    return trimmed;
  }

  // Resolve options from preset or custom object
  let options;
  if (typeof presetOrOptions === 'string') {
    options = IMAGE_PRESETS[presetOrOptions] || IMAGE_PRESETS.listing;
  } else if (presetOrOptions && typeof presetOrOptions === 'object') {
    const basePreset = presetOrOptions.preset ? IMAGE_PRESETS[presetOrOptions.preset] : IMAGE_PRESETS.listing;
    options = { ...basePreset, ...presetOrOptions };
  } else {
    options = IMAGE_PRESETS.listing;
  }

  // Check if transformations are enabled (either via options override or environment)
  const isEnabled = options.enabled !== undefined ? Boolean(options.enabled) : isTransformationEnabled();
  if (!isEnabled) {
    return getOriginalImageUrl(trimmed);
  }

  const rawPath = extractImagePath(trimmed);
  if (!rawPath) return trimmed;

  const defaultBaseUrl = getImageBaseUrl();
  const cleanSiteUrl = getSiteBaseUrl();

  // Determine base host domain:
  // - Only genuine local static assets (www.weave365.com or /assets, /images, /og-image.png, etc.)
  //   use siteUrl so Cloudflare fetches them from Next.js public directory.
  // - All R2 keys (even with a leading slash like /03/103009/...) use R2 assets domain
  //   (https://assets.weave365.com) to avoid 404 cf-resized err=9404 on www.weave365.com.
  const unwrapped = stripCdnCgiPrefixes(trimmed);
  const baseUrl = isLocalSiteAsset(unwrapped, cleanSiteUrl) ? cleanSiteUrl : defaultBaseUrl;

  const optionsString = formatCloudflareOptions(options);

  // If the path is a full external URL (e.g. https://...), only transform if explicitly allowed
  if (/^https?:\/\//i.test(rawPath)) {
    try {
      const parsed = new URL(rawPath);
      const baseHost = baseUrl ? new URL(baseUrl).host : 'assets.weave365.com';
      if (parsed.host === baseHost || parsed.host === 'assets.weave365.com' || parsed.host.includes('weave365.com')) {
        // Path on the CDN domain
        const cleanInner = parsed.pathname.replace(/^\/+/, '') + parsed.search;
        return `${baseUrl}/cdn-cgi/image/${optionsString}/${cleanInner}`;
      }
    } catch {
      return rawPath;
    }
    // External host — return original URL unless transformExternal is set
    if (!options.transformExternal) {
      return rawPath;
    }
    return `${baseUrl}/cdn-cgi/image/${optionsString}/${rawPath}`;
  }

  // Canonical transformed URL on the appropriate domain
  return `${baseUrl}/cdn-cgi/image/${optionsString}/${rawPath.replace(/^\/+/, '')}`;
}

/**
 * Generates a responsive srcset string using predictable, edge-cached presets.
 * 
 * @param {string} sourceUrl - Source image path or URL
 * @param {Array<string>} [presetNames=['thumbnail', 'listing']] - Ordered array of preset names
 * @returns {string|undefined} Formatted srcset string (e.g. "... 400w, ... 800w") or undefined if disabled
 * 
 * @example
 * getImageSrcSet(image, ['thumbnail', 'listing'])
 * // => "https://assets.weave365.com/cdn-cgi/image/width=400... 400w, https://assets.weave365.com/cdn-cgi/image/width=800... 800w"
 */
export function getImageSrcSet(sourceUrl, presetNames = ['thumbnail', 'listing']) {
  if (!sourceUrl || !isTransformableImage(sourceUrl) || !isTransformationEnabled()) {
    return undefined;
  }

  const entries = presetNames
    .map((name) => {
      const preset = IMAGE_PRESETS[name];
      if (!preset || !preset.width) return null;
      const url = getOptimizedImageUrl(sourceUrl, name);
      return `${url} ${preset.width}w`;
    })
    .filter(Boolean);

  return entries.length > 0 ? entries.join(', ') : undefined;
}

/**
 * Resolves an optimal, lightweight JPEG Open Graph image URL specifically
 * designed for WhatsApp, Twitter, and Facebook link preview crawlers.
 * 
 * Strict constraints handled:
 * 1. WhatsApp hard limit: image MUST be < 300 KB (target: 30KB - 80KB).
 * 2. WhatsApp crawler compatibility: format MUST be JPEG or PNG (WebP is rejected/inconsistent).
 * 3. Cloudflare transformation quota: skips images that are already tiny (e.g. og-image.png < 25KB),
 *    and uses a single deterministic preset (width=800, quality=75, format=jpeg) so all results
 *    are edge-cached on Cloudflare CDN, strictly preserving Free Tier limits.
 * 
 * @param {string} sourceUrl
 * @returns {string} Transformed lightweight JPEG URL or original if already tiny/external
 */
export function getSocialOgImageUrl(sourceUrl) {
  if (!sourceUrl || typeof sourceUrl !== 'string') return '';
  const trimmed = sourceUrl.trim();
  if (!trimmed) return '';

  if (!isTransformableImage(trimmed)) return trimmed;

  const cleanLower = trimmed.split('?')[0].toLowerCase();

  // If it's already a tiny brand icon/logo (e.g. og-image.png or favicon), don't waste Cloudflare quota
  if (
    cleanLower.endsWith('og-image.png') ||
    cleanLower.endsWith('favicon.png') ||
    cleanLower.endsWith('favicon-32.png') ||
    cleanLower.endsWith('apple-touch-icon.png')
  ) {
    return trimmed;
  }

  // If transformations are disabled in env, return canonical URL
  if (!isTransformationEnabled()) {
    return trimmed;
  }

  const opt = getOptimizedImageUrl(trimmed, 'og');
  if (opt.startsWith('/')) {
    return `https://assets.weave365.com${opt}`;
  }
  return opt;
}

/**
 * Generates an ultra-lightweight client-side thumbnail File from an image File.
 * Downscales image using HTML5 Canvas to max dimension (default 180px) and compresses to WebP (~4KB - 10KB).
 * Falls back to JPEG if WebP is unsupported or larger.
 * 
 * @param {File} file - Original high-res image file
 * @param {number} [maxDimension=180] - Maximum width or height
 * @param {number} [quality=0.72] - Compression quality (0 to 1)
 * @returns {Promise<File>} The lightweight thumbnail File
 */
export async function createClientThumbnail(file, maxDimension = 180, quality = 0.72) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !file) {
    return file;
  }
  return new Promise((resolve) => {
    try {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        let { width, height } = img;
        if (!width || !height) return resolve(file);

        if (width > height) {
          if (width > maxDimension) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          }
        } else {
          if (height > maxDimension) {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(file);

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'medium';
        ctx.drawImage(img, 0, 0, width, height);

        const baseName = file.name ? file.name.replace(/\.[^/.]+$/, '') : 'photo';

        // Attempt WebP compression first
        canvas.toBlob(
          (blob) => {
            if (blob && blob.size < file.size) {
              resolve(new File([blob], `${baseName}-thumb.webp`, { type: 'image/webp' }));
            } else {
              // Fallback to JPEG
              canvas.toBlob(
                (jpegBlob) => {
                  if (jpegBlob && jpegBlob.size < file.size) {
                    resolve(new File([jpegBlob], `${baseName}-thumb.jpg`, { type: 'image/jpeg' }));
                  } else {
                    resolve(file);
                  }
                },
                'image/jpeg',
                quality
              );
            }
          },
          'image/webp',
          quality
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      };
      img.src = objectUrl;
    } catch {
      resolve(file);
    }
  });
}

/**
 * Resolves a review photo entry (JSON string, delimited string 'full|||thumb', object, or legacy URL)
 * into separate high-resolution master and lightweight thumbnail URLs.
 * 
 * Ensures the thumbnail shown in the page is ultra-lightweight (~5KB-10KB),
 * and the large master photo is only loaded when the user opens the lightbox.
 * 
 * @param {string|object} entry 
 * @returns {{ full: string, thumb: string }}
 */
export function resolveReviewPhoto(entry) {
  if (!entry) return { full: '', thumb: '' };

  if (typeof entry === 'object') {
    const full = entry.full || entry.url || entry.src || '';
    const thumb = entry.thumb || entry.thumbnail || full;
    return { full, thumb };
  }

  const str = String(entry).trim();
  if (!str) return { full: '', thumb: '' };

  // Format 1: JSON encoded { full, thumb }
  if (str.startsWith('{') && str.endsWith('}')) {
    try {
      const obj = JSON.parse(str);
      const full = obj.full || obj.url || '';
      const thumb = obj.thumb || obj.thumbnail || full;
      return { full, thumb };
    } catch {
      // ignore
    }
  }

  // Format 2: fullUrl|||thumbUrl delimiter
  if (str.includes('|||')) {
    const [full, thumb] = str.split('|||');
    return { full: full.trim(), thumb: (thumb || full).trim() };
  }

  // Format 3: Legacy single URL string
  // If it's a Cloudflare R2 review asset without -thumb, infer the -thumb.webp counterpart
  let inferredThumb = str;
  if (!str.includes('-thumb.') && !str.includes('_thumb.') && str.includes('/reviews/')) {
    inferredThumb = str.replace(/(\.[a-zA-Z0-9]+)$/, '-thumb.webp');
  }

  return { full: str, thumb: inferredThumb };
}

/**
 * Compresses a high-resolution user upload in the browser before sending it over the network.
 * Constrains dimensions to max 1920px (Full HD) and target file size under 500 KB using modern WebP/JPEG.
 * 
 * Performance:
 * - Runs with hardware acceleration in the browser canvas (~40ms - 80ms).
 * - Avoids uploading 5MB-10MB raw camera files over slow mobile networks.
 * - Zero server CPU strain on Cloudflare Edge workers.
 * 
 * @param {File} file - Original user-selected image file
 * @param {Object} [options]
 * @param {number} [options.maxDimension=1920]
 * @param {number} [options.maxSizeBytes=500 * 1024] - Target max size (500KB)
 * @param {number} [options.quality=0.82]
 * @returns {Promise<File>}
 */
export async function compressImageForUpload(
  file,
  { maxDimension = 1920, maxSizeBytes = 500 * 1024, quality = 0.82 } = {}
) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !file) {
    return file;
  }

  // If already under target size and is WebP/JPEG, return directly
  if (file.size <= maxSizeBytes && (file.type === 'image/webp' || file.type === 'image/jpeg')) {
    return file;
  }

  return new Promise((resolve) => {
    try {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);

      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        let { width, height } = img;
        if (!width || !height) return resolve(file);

        // Scale down if larger than maxDimension
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(file);

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        const baseName = file.name ? file.name.replace(/\.[^/.]+$/, '') : 'photo';

        function exportBlob(mimeType, q) {
          return new Promise((res) => {
            canvas.toBlob((blob) => res(blob), mimeType, q);
          });
        }

        (async () => {
          // Attempt WebP first
          let blob = await exportBlob('image/webp', quality);
          let mime = 'image/webp';
          let ext = 'webp';

          // If still over maxSizeBytes, adjust quality
          if (blob && blob.size > maxSizeBytes) {
            blob = await exportBlob('image/webp', 0.74);
          }

          // Fallback to JPEG if WebP isn't produced or larger
          if (!blob) {
            blob = await exportBlob('image/jpeg', quality);
            mime = 'image/jpeg';
            ext = 'jpg';
            if (blob && blob.size > maxSizeBytes) {
              blob = await exportBlob('image/jpeg', 0.74);
            }
          }

          if (blob && blob.size < file.size) {
            resolve(new File([blob], `${baseName}.${ext}`, { type: mime }));
          } else {
            resolve(file);
          }
        })();
      };

      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      };

      img.src = objectUrl;
    } catch {
      resolve(file);
    }
  });
}



