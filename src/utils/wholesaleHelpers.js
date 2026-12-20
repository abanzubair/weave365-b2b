/**
 * @file wholesaleHelpers.js
 * @description Pure, environment-agnostic helper functions for wholesale products.
 * Safe to import from BOTH Next.js Server Components and Client Components
 * (never add `'use client'` to this file).
 */

/**
 * Extracts canonical short product code / SKU.
 * @param {Object} product
 * @returns {string}
 */
export function getWholesaleProductCode(product) {
  if (!product) return '';
  return String(
    product.sku ||
      product.code ||
      product.styleCode ||
      product.style_code ||
      product.id ||
      ''
  ).trim();
}

/**
 * Extracts numeric wholesale INR price from a normalized wholesale product.
 * @param {Object} product
 * @returns {number}
 */
export function getWholesaleProductPrice(product) {
  if (!product) return 0;
  const raw =
    product.price ??
    product.wholesalePrice ??
    product.wholesale_price ??
    product.variants?.[0]?.prices?.mrp ??
    product.variants?.[0]?.prices?.offer ??
    0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

/**
 * Formats an INR price cleanly with rupee symbol (e.g. `₹1,850`).
 * @param {number} amount
 * @returns {string}
 */
export function formatWholesaleInr(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return '₹—';
  return `₹${Math.round(num).toLocaleString('en-IN')}`;
}

/**
 * Formats a concise MOQ label (e.g. `MOQ 4 pcs` or `Set of 4`).
 * @param {Object} product
 * @returns {string}
 */
export function getWholesaleMoqLabel(product) {
  if (!product) return '';
  const specs = product.specs && typeof product.specs === 'object' ? product.specs : {};
  const rawMoq = String(product.moq ?? specs.moq ?? '').trim();
  const rawSetSize = Number(product.setSize ?? product.set_size ?? specs.set_size ?? 0);

  if (rawMoq) {
    if (/^(moq|set|min)/i.test(rawMoq)) return rawMoq;
    if (/^\d+$/.test(rawMoq)) return `MOQ ${rawMoq} pcs`;
    return `MOQ ${rawMoq}`;
  }
  if (Number.isFinite(rawSetSize) && rawSetSize > 1) {
    return `Set of ${rawSetSize}`;
  }
  return '';
}

/**
 * Builds clean, unique, descriptive alt text per wholesale lot
 * (fabric + motif/title + weave + color + SKU code + "Banarasi wholesale").
 * @param {Object} product
 * @returns {string}
 */
export function buildWholesaleAltText(product) {
  if (!product) return 'Banarasi wholesale saree lot';
  const specs = product.specs && typeof product.specs === 'object' ? product.specs : {};
  const title = String(product.title || product.name || '').trim();
  const fabric = String(product.fabric || specs.fabric || '').trim();
  const weave = String(product.weave || product.work || specs.weave || specs.work || '').trim();
  const color = String(
    product.color ||
      specs.color ||
      product.variants?.[0]?.color ||
      product.colorOptions?.[0]?.name ||
      ''
  ).trim();
  const code = getWholesaleProductCode(product);

  const primary = [];
  if (title) {
    primary.push(title);
  } else {
    const category = String(product.categoryLabel || product.category || 'Saree').trim();
    const safeCategory = category.toLowerCase() === 'wholesale' ? 'Saree' : category;
    primary.push([fabric, weave, color, safeCategory].filter(Boolean).join(' ') || 'Wholesale saree');
  }

  const baseLower = primary[0].toLowerCase();
  const extras = [];
  if (fabric && !baseLower.includes(fabric.toLowerCase())) {
    extras.push(fabric);
  }
  if (weave && !baseLower.includes(weave.toLowerCase())) {
    extras.push(weave);
  }
  if (color && !baseLower.includes(color.toLowerCase())) {
    extras.push(color);
  }

  const parts = [primary[0]];
  if (extras.length > 0) {
    parts.push(extras.join(', '));
  }
  parts.push(code ? `SKU ${code}` : '');
  if (!baseLower.includes('banarasi wholesale')) {
    parts.push('Banarasi wholesale');
  }

  return parts.filter(Boolean).join(' – ');
}
