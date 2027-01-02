/**
 * @file catalogSanitizer.js
 * @description Compact serializer and spec/filter normalizer for catalogue and category SSR payloads.
 * Strips verbose descriptions, unused variant image arrays, and internal vendor/cost data
 * while preserving 100% of filtering, sorting, pricing, and visual card attributes.
 */

const UPPERCASE_WORDS = new Set(['zari', 'silk', 'b2b', 'b2c', 'd2c', 'cod', 'gsm', 'usa', 'uk', 'uae']);
const LOWERCASE_CONNECTORS = new Set(['and', 'or', 'of', 'in', 'with', 'on', 'for', 'the', 'to', 'by']);

/**
 * Normalizes a spec/filter string (e.g. "  katan   silk " -> "Katan Silk")
 * so case/whitespace differences do not fragment catalogue filter facets.
 *
 * @param {string} value
 * @returns {string}
 */
export function normalizeSpecValue(value) {
  if (value === null || value === undefined) return '';
  const collapsed = String(value).trim().replace(/\s+/g, ' ');
  if (!collapsed) return '';

  return collapsed
    .split(' ')
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && LOWERCASE_CONNECTORS.has(lower)) {
        return lower;
      }
      if (lower.includes('/')) {
        return lower
          .split('/')
          .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
          .join('/');
      }
      if (lower.includes('-')) {
        return lower
          .split('-')
          .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
          .join('-');
      }
      if (UPPERCASE_WORDS.has(lower) && lower.length <= 3 && lower !== 'and') {
        return lower.toUpperCase();
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Normalizes an array or comma/pipe-delimited list of spec values and deduplicates case-insensitively.
 *
 * @param {string|string[]} value
 * @returns {string[]}
 */
export function normalizeSpecList(value) {
  const items = Array.isArray(value)
    ? value
    : String(value || '').split(/[,|]+/);

  const seen = new Map();
  for (const item of items) {
    const normalized = normalizeSpecValue(item);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, normalized);
    }
  }
  return Array.from(seen.values());
}

/**
 * Strips cost_price_inr / cost fields from a product or array of products
 * before returning from public endpoints.
 *
 * @param {Object|Array<Object>} input
 * @returns {Object|Array<Object>}
 */
export function stripCostFromCatalog(input) {
  const stripOne = (p) => {
    if (!p || typeof p !== 'object') return p;
    const {
      cost: _c,
      cost_price_inr: _cp,
      costPrice: _cpr,
      ...rest
    } = p;

    if (Array.isArray(rest.variants)) {
      rest.variants = rest.variants.map((v) => {
        if (!v || typeof v !== 'object') return v;
        const { cost: _vc, ...vRest } = v;
        if (vRest.prices && typeof vRest.prices === 'object') {
          const { cost: _vpc, ...pricesRest } = vRest.prices;
          vRest.prices = pricesRest;
        }
        return vRest;
      });
    }

    if (rest.raw && typeof rest.raw === 'object') {
      const { cost: _rc, Cost: _rC, cost_price_inr: _rcp, ...rawRest } = rest.raw;
      rest.raw = rawRest;
    }

    return rest;
  };

  if (Array.isArray(input)) {
    return input.map(stripOne);
  }
  return stripOne(input);
}

export function sanitizeCatalogProducts(products) {
  if (!Array.isArray(products)) return [];

  return products
    .filter((p) => !p?.isArchived)
    .map((p, idx) => {
      const csvColors = [
        p.raw?.Color,
        p.raw?.Col,
        p.raw?.Colors,
        p.raw?.['Colors Name List'],
      ].filter(Boolean);

      const o = {
        id: p.id,
        title: p.title || '',
      };

      if (p.category) o.category = normalizeSpecValue(p.category);
      if (p.subCategory) o.subCategory = normalizeSpecValue(p.subCategory);
      if (p.fabric) o.fabric = normalizeSpecValue(p.fabric);
      if (p.weave) o.weave = normalizeSpecValue(p.weave);
      if (p.work) o.work = normalizeSpecValue(p.work);
      if (p.purity) o.purity = normalizeSpecValue(p.purity);
      if (p.occasion) o.occasion = normalizeSpecValue(p.occasion);
      if (p.pattern) o.pattern = normalizeSpecValue(p.pattern);
      if (p.style) o.style = normalizeSpecValue(p.style);
      if (p.partner) o.partner = String(p.partner).trim();
      if (p.slug) o.slug = p.slug;
      if (p.seoSlug) o.seoSlug = p.seoSlug;
      if (p.groupKey && p.groupKey !== p.id) o.groupKey = p.groupKey;
      if (p.priceRange) o.priceRange = p.priceRange;

      const tc = p.totalColors || p.variants?.length || 1;
      if (tc > 1) o.totalColors = tc;

      if (p.statusTags?.length) o.statusTags = p.statusTags;
      if (p.isNew) o.isNew = true;
      if (p.isTopSeller) o.isTopSeller = true;
      if (p.isDealOfDay) o.isDealOfDay = true;
      if (p.isOutOfStock) o.isOutOfStock = true;
      if (p.isPreOrder) o.isPreOrder = true;
      if (p.isFastMoving) o.isFastMoving = true;
      if (p.isLowMoq) o.isLowMoq = true;
      if (p.isReadyStock) o.isReadyStock = true;
      if (p.codEnabled === false || p.cod_enabled === false) o.codEnabled = false;
      if (p.stockStatusOverride) o.stockStatusOverride = p.stockStatusOverride;
      if (p.stockStatusLabel) o.stockStatusLabel = p.stockStatusLabel;
      if (p.stockInDate) o.stockInDate = p.stockInDate;
      if (p._stockTimestamp) o._stockTimestamp = p._stockTimestamp;
      o._originalIndex = p._originalIndex !== undefined ? p._originalIndex : idx;

      o.images = Array.isArray(p.images) && p.images[0] ? [p.images[0]] : [];
      o.colorOptions = p.colorOptions?.[0]?.name ? [{ name: normalizeSpecValue(p.colorOptions[0].name) }] : [];
      o.variants = (p.variants || []).slice(0, 1).map((v) => ({
        code: v.code || '',
        color: normalizeSpecValue(v.color || ''),
        prices: {
          mrp: v.prices?.mrp || 0,
          b2r: v.prices?.b2r || 0,
          offer: v.prices?.offer || 0,
          single: v.prices?.single || 0,
        },
        ...(v.stock !== undefined ? { stock: v.stock } : {}),
      }));

      if (csvColors.length > 0) o.csvColors = csvColors;
      return o;
    });
}
