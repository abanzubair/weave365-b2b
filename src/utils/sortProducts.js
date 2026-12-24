/**
 * @file sortProducts.js
 * @description Shared product sorting utility.
 * Sorts products by stockInDate descending with tie-breaking by original sheet order.
 *
 * @module utils/sortProducts
 */

/**
 * Sorts an array of products by stockInDate descending.
 * Tie-breaker: reverse sheet order (latest _originalIndex first).
 *
 * @param {Array} products - Array of product objects with optional `stockInDate` and `_originalIndex` fields.
 * @returns {Array} A new sorted array (does not mutate the original).
 */
export function sortByStockDateDesc(products) {
  if (!Array.isArray(products) || products.length <= 1) return products || [];

  const withIdx = products.map((p, idx) => (p._originalIndex !== undefined ? p : { ...p, _originalIndex: idx }));
  return withIdx.toSorted((a, b) => {
    const dateA =
      a._stockTimestamp !== undefined
        ? a._stockTimestamp
        : a.stockInDate
        ? new Date(a.stockInDate).getTime()
        : 0;
    const dateB =
      b._stockTimestamp !== undefined
        ? b._stockTimestamp
        : b.stockInDate
        ? new Date(b.stockInDate).getTime()
        : 0;

    if (dateA !== dateB) {
      return dateB - dateA;
    }
    return (b._originalIndex ?? 0) - (a._originalIndex ?? 0);
  });
}

/**
 * Fast 32-bit string hash (FNV-1a mixed with Murmur3 finalizer) for
 * deterministic, uniform per-product pseudo-random ranking.
 */
function hashToUint32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Returns a new array of products in pseudo-random order (never mutates input).
 *
 * When `seed` is provided (string or number), each product receives a stable
 * hash rank derived from `(seed, product.id || product.sku || product.code)`.
 * That keeps relative order stable while filtering, searching, or paginating,
 * while producing a fresh arrangement for each different seed.
 * When `seed` is omitted, uses a standard Fisher-Yates shuffle.
 *
 * @param {Array} products
 * @param {string|number} [seed]
 * @returns {Array}
 */
export function shuffleProducts(products, seed) {
  if (!Array.isArray(products) || products.length <= 1) return Array.isArray(products) ? products.slice() : [];

  if (seed !== undefined && seed !== null && seed !== '') {
    const seedStr = String(seed);
    return products
      .map((product, idx) => {
        const key = product?.id ?? product?.sku ?? product?.code ?? idx;
        return {
          product,
          rank: hashToUint32(`${seedStr}::${key}`),
        };
      })
      .sort((a, b) => a.rank - b.rank)
      .map((entry) => entry.product);
  }

  const copy = products.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

import { isProductMatchingCategory } from './categoryHelpers.js';

/**
 * Fast O(N) lookup for the top active product in a specific category.
 * Matches the first product rendered on the frontend grid.
 *
 * @param {Array} products
 * @param {string} categoryName
 * @returns {Object|null}
 */
export function getTopProductForCategory(products, categoryName) {
  if (!Array.isArray(products) || !categoryName) return null;
  const categoryProducts = products.filter((p) => {
    if (p.isArchived) return false;
    return isProductMatchingCategory(p, categoryName);
  });
  if (categoryProducts.length === 0) return null;
  const sorted = sortByStockDateDesc(categoryProducts);
  return sorted[0] || null;
}

/**
 * Fast O(N) lookup for the top active product across the entire catalogue.
 * Matches the first product rendered on the catalogue grid.
 *
 * @param {Array} products
 * @returns {Object|null}
 */
export function getTopProductForCatalogue(products) {
  if (!Array.isArray(products) || products.length === 0) return null;
  const active = products.filter((p) => !p.isArchived);
  if (active.length === 0) return null;
  const sorted = sortByStockDateDesc(active);
  return sorted[0] || null;
}
