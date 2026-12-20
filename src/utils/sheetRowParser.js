/**
 * @file sheetRowParser.js
 * @description Shared parser for Weave 365 Admin Catalog bulk import.
 * Supports:
 *  1. Direct copy-paste from the Google Sheet (headerless TSV or CSV, 42+ cols)
 *     including auto-calculated pricing, variants, images, specs, slug, and SEO copy.
 *  2. Standard header-based CSV (matching `/api/admin/products/export-csv`).
 */

import { getProductCategorySlug } from '../config.js';
import { normalizeSpecValue } from './catalogSanitizer.js';

/**
 * Parses a numeric value that may include commas, currency symbols, or whitespace.
 * Returns null if blank or non-numeric.
 */
export function parseNumeric(raw) {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).replace(/[₹$,\s]/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Slugifies arbitrary text for URL slugs.
 */
export function slugifyProductText(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Rounds a number up to the nearest multiple of `step`.
 */
function ceilTo(val, step = 20) {
  return Math.ceil(val / step) * step;
}

/**
 * Calculates Weave 365 B2B / B2R / Single prices (incl. 5% GST) from cost price INR
 * using the exact tiered formula observed across the live catalog.
 */
export function calculateWeave365Prices(costInr, category = 'Suit') {
  const cost = parseNumeric(costInr);
  if (!cost || cost <= 0) {
    return { base: 0, reseller: 0, single: null };
  }

  let mBase = 1.7;
  let mReseller = 1.8;
  if (cost > 5000) {
    mBase = 1.2;
    mReseller = 1.3;
  } else if (cost > 3000) {
    mBase = 1.3;
    mReseller = 1.4;
  } else if (cost > 2000) {
    mBase = 1.4;
    mReseller = 1.5;
  } else if (cost > 1500) {
    mBase = 1.5;
    mReseller = 1.6;
  } else if (cost > 1000) {
    mBase = 1.6;
    mReseller = 1.7;
  }

  const base = Math.round(ceilTo(cost * mBase, 20) * 1.05);
  const reseller = Math.round(ceilTo(cost * mReseller, 20) * 1.05);
  const catLower = String(category || '').toLowerCase();
  const single = catLower === 'saree'
    ? Math.round(ceilTo(cost * 1.6 + 120, 20))
    : Math.round(cost * 2 * 1.05);

  return { base, reseller, single };
}

/**
 * Formats a price bucket label matching existing catalog facets.
 */
export function getPriceRangeLabel(basePriceInr) {
  const b = Number(basePriceInr) || 0;
  if (b <= 0) return null;
  if (b < 1000) return '₹500 – ₹999';
  if (b < 2000) return '₹1,000 – ₹1,999';
  if (b < 3000) return '₹2,000 – ₹2,999';
  if (b < 5000) return '₹3,000 – ₹4,999';
  return '₹10,000+';
}

/**
 * Parses dates like `20-12-26`, `20/12/2026`, or `2026-12-20` into ISO UTC string.
 */
export function parseSheetDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;

  // DD-MM-YY or DD/MM/YY or DD-MM-YYYY
  let m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T00:00:00+00:00`;
    }
  }

  // YYYY-MM-DD
  m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T00:00:00+00:00`;
    }
  }

  return null;
}

/**
 * Splits a single line of text supporting quoted fields for CSV or raw TSV.
 */
function splitDelimitedLine(line, delimiter) {
  if (delimiter === '\t') {
    // Google Sheets TSV copies cells separated by literal tabs; preserve empty cells cleanly.
    const cols = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && (i === 0 || line[i - 1] === '\t' || inQuotes)) {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === '\t' && !inQuotes) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  }

  // Standard RFC-4180 CSV line splitter
  const cols = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

/**
 * Splits raw pasted text into non-empty lines while respecting quoted newlines.
 */
function splitRecords(text) {
  const normalized = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      cur += ch;
    } else if (ch === '\n' && !inQuotes) {
      if (cur.trim() !== '') lines.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim() !== '') lines.push(cur);
  return lines;
}

/**
 * Parses pipe-separated color variant strings like:
 * `204021: Pink | 204021-1: Pink | 204021-2: Peach`
 */
function parseVariantEntries(raw, baseSku) {
  const parts = String(raw || '')
    .split('|')
    .map((p) => p.trim())
    .filter(Boolean);

  return parts.map((part, idx) => {
    const colonIdx = part.indexOf(':');
    if (colonIdx !== -1) {
      const vSku = part.slice(0, colonIdx).trim();
      const color = normalizeSpecValue(part.slice(colonIdx + 1).trim());
      return {
        variant_sku: vSku || (idx === 0 ? baseSku : `${baseSku}-${idx}`),
        color: color || 'Standard',
      };
    }
    return {
      variant_sku: idx === 0 ? baseSku : `${baseSku}-${idx}`,
      color: normalizeSpecValue(part) || 'Standard',
    };
  });
}

/**
 * Parses pipe-separated image URLs from col 41 or scans trailing columns as fallback.
 */
function extractImageUrlsFromCols(cols) {
  const direct = String(cols[41] || '').trim();
  if (direct && /https?:\/\//i.test(direct)) {
    return direct.split('|').map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u));
  }
  // Fallback: scan columns starting from index 31 for the cell containing pipe-separated http URLs
  for (let i = 31; i < cols.length; i++) {
    const val = String(cols[i] || '').trim();
    if (/^https?:\/\//i.test(val)) {
      return val.split('|').map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u));
    }
  }
  return [];
}

/**
 * Generates clean SEO-friendly title, summary, description, seo_title, seo_description
 * matching the existing Weave 365 catalog style.
 */
function generateProductCopy({
  category,
  fabricTop,
  fabricDupatta,
  work,
  pattern,
  occasion,
  style,
}) {
  const cat = category || 'Suit';
  const isSuit = cat.toLowerCase() === 'suit';
  const top = fabricTop || 'Banarasi';
  const wk = work || '';
  const pat = pattern || '';
  const occ = occasion || 'Festive';
  const dup = fabricDupatta || '';

  const skipPatternInTitle = !pat || ['plain', 'all-over', 'designer'].includes(pat.toLowerCase());
  const skipWorkSuffix = !wk || /print/i.test(wk);

  let titleParts = [top];
  if (wk) titleParts.push(wk);
  if (!skipPatternInTitle && (!wk || !wk.toLowerCase().includes(pat.toLowerCase()))) {
    titleParts.push(pat);
  }
  if (!skipWorkSuffix) titleParts.push('Work');
  titleParts.push('Banarasi', cat);
  if (isSuit && dup) {
    const dupLabel = /cotton|silk|dupatta/i.test(dup) ? dup : dup;
    titleParts.push(`${dupLabel} Dupatta`);
  }

  // Collapse accidental repeated adjacent words (e.g. "Cotton Cotton")
  const title = titleParts
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/\bDupatta\s+Dupatta\b/gi, 'Dupatta')
    .trim();

  const summary = isSuit
    ? [wk, pat].filter(Boolean).join(' / ') || `${top} Banarasi ${cat}`
    : [top, wk, pat].filter(Boolean).join(' / ');

  const styleWord = style ? style.toLowerCase() : 'timeless';
  const occPhrase = occ.toLowerCase().includes('wear') || occ.toLowerCase().includes('collection')
    ? occ.toLowerCase()
    : `${occ.toLowerCase()} wear`;

  const description = isSuit
    ? `Crafted in Varanasi, this ${top} ${wk ? wk.toLowerCase() + ' ' : ''}${pat && pat.toLowerCase() !== 'plain' ? pat.toLowerCase() + ' ' : ''}Banarasi suit${dup ? ` includes a matching ${dup.toLowerCase()} dupatta` : ''}, offering ${styleWord} appeal for ${occPhrase}. Sourced directly from local weavers, it delivers reliable quality and strong profit margins for boutiques and resellers. Enjoy low MOQ 1 ordering and Worldwide Shipping from Weave 365.`
    : `Crafted in Varanasi, this ${top} ${wk ? wk.toLowerCase() + ' ' : ''}${pat && pat.toLowerCase() !== 'plain' ? pat.toLowerCase() + ' ' : ''}Banarasi ${cat.toLowerCase()} offers ${styleWord} appeal for ${occPhrase}. Sourced directly from local weavers, it delivers authentic craftsmanship and strong margins for boutiques and resellers. Enjoy low MOQ 1 ordering and Worldwide Shipping from Weave 365.`;

  const seoCore = `Buy Bulk ${top}${wk ? ` ${wk}` : ''} ${cat}`.replace(/\s+/g, ' ').trim();
  const seoTitle = `${seoCore} | Weave 365`.length <= 65
    ? `${seoCore} | Weave 365`
    : `${seoCore.slice(0, 52).trim()} | Weave 365`;

  const seoDescription = isSuit
    ? `Source this ${top}${wk ? ` ${wk.toLowerCase()}` : ''}${pat && pat.toLowerCase() !== 'plain' ? ` ${pat.toLowerCase()}` : ''} Banarasi suit${dup ? ` with ${dup.toLowerCase()} dupatta` : ''}. Benefit from MOQ 1 ordering and Worldwide Shipping today.`
    : `Source this ${top}${wk ? ` ${wk.toLowerCase()}` : ''} Banarasi ${cat.toLowerCase()} directly from Varanasi. Benefit from MOQ 1 ordering and Worldwide Shipping today.`;

  return { title, summary, description, seoTitle, seoDescription };
}

function isLikelySheetHeaderRow(cols) {
  const joined = cols.slice(0, 15).map((c) => c.toLowerCase()).join(' ');
  const hasSkuHeader = /\bsku\b|\bcode\b|\bproduct\s*id\b/.test(joined);
  const hasSheetCols = /\bvendor\b|\bcolor|\bcost\b|\bfabric\b|\bcategory\b|\bimage/.test(
    cols.map((c) => c.toLowerCase()).join(' ')
  );
  return hasSkuHeader && hasSheetCols && !/^\d{5,8}$/.test(String(cols[1] || '').trim());
}

/**
 * Checks whether a parsed row looks like a Google Sheet product row.
 */
function isSheetDataRow(cols) {
  if (!Array.isArray(cols) || cols.length < 18) return false;
  const col1 = String(cols[1] || '').trim();
  const col6 = String(cols[6] || '').trim();
  const looksLikeSku = /^\d{5,10}$/.test(col1);
  const looksLikeVendor = /^V\d{1,3}$/i.test(col6);
  const hasPipeVariants = String(cols[4] || '').includes(':') || String(cols[4] || '').includes('|');
  return looksLikeSku && (looksLikeVendor || hasPipeVariants || cols.length >= 28);
}

/**
 * Detects whether pasted text is direct Google Sheet rows (TSV/CSV) or standard header CSV.
 * Returns `{ format: 'sheet_tsv' | 'sheet_csv' | 'standard_csv' | 'empty', delimiter }`.
 */
export function detectImportFormat(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return { format: 'empty', delimiter: ',' };

  const lines = splitRecords(text);
  if (lines.length === 0) return { format: 'empty', delimiter: ',' };

  const firstLine = lines[0];
  const hasTabs = firstLine.includes('\t');
  const delimiter = hasTabs ? '\t' : ',';
  const firstCols = splitDelimitedLine(firstLine, delimiter);
  const secondCols = lines[1] ? splitDelimitedLine(lines[1], delimiter) : null;

  if (isSheetDataRow(firstCols)) {
    return { format: hasTabs ? 'sheet_tsv' : 'sheet_csv', delimiter };
  }
  if (isLikelySheetHeaderRow(firstCols) && secondCols && isSheetDataRow(secondCols)) {
    return { format: hasTabs ? 'sheet_tsv' : 'sheet_csv', delimiter };
  }

  return { format: 'standard_csv', delimiter };
}

/**
 * Parses a single Google Sheet row array into a normalized product + variants payload.
 */
export function parseSheetRow(cols, rowNumber, options = {}) {
  const defaultStatus = ['active', 'draft', 'archived'].includes(options.defaultStatus)
    ? options.defaultStatus
    : 'active';

  const rowIndexNum = parseNumeric(cols[0]);
  const sku = String(cols[1] || '').trim();
  if (!sku) {
    return { error: 'Missing SKU in column 2', rowNumber };
  }

  const stockInDate = parseSheetDate(cols[2]) || new Date().toISOString().slice(0, 10) + 'T00:00:00+00:00';
  const variantEntries = parseVariantEntries(cols[4], sku);
  const totalColorsRaw = parseNumeric(cols[5]);
  const vendorCode = String(cols[6] || '').trim() || null;
  const partnerName = String(cols[7] || '').trim() || null;
  const vendorPhone = String(cols[8] || '').trim() || null;
  const pcSet = String(cols[9] || '').trim() || 'PC, Set';

  const costPrice = parseNumeric(cols[10]);
  const explicitBase = parseNumeric(cols[11]);
  const explicitReseller = parseNumeric(cols[12]);
  const explicitSingle = parseNumeric(cols[13]);
  const explicitCod = parseNumeric(cols[14]);
  const explicitOffer = parseNumeric(cols[15]);

  const quantity = Math.max(0, Math.round(parseNumeric(cols[16]) ?? 10));
  const rawWeight = parseNumeric(cols[17]);
  const weightGrams = rawWeight && rawWeight > 0
    ? (rawWeight <= 20 ? Math.round(rawWeight * 1000) : Math.round(rawWeight))
    : 900;
  const dispatchTime = String(cols[18] || '').trim() || '4-5';

  const category = normalizeSpecValue(cols[19] || 'Suit') || 'Suit';
  const isSuit = category.toLowerCase() === 'suit';
  const subcategory = normalizeSpecValue(cols[20] || '') || null;
  const style = normalizeSpecValue(cols[21] || '') || null;
  const occasion = String(cols[22] || '').trim()
    ? String(cols[22]).split(',').map((o) => normalizeSpecValue(o)).filter(Boolean).join(', ')
    : null;
  const fabricTop = normalizeSpecValue(cols[23] || '') || null;
  const fabricBottom = normalizeSpecValue(cols[24] || '') || null;
  const fabricDupatta = normalizeSpecValue(cols[25] || '') || null;
  const work = normalizeSpecValue(cols[26] || '') || null;
  const pattern = normalizeSpecValue(cols[27] || '') || null;
  const weave = normalizeSpecValue(cols[28] || '') || null;
  const purity = normalizeSpecValue(cols[29] || '') || null;
  const type = normalizeSpecValue(cols[30] || '') || null;

  const autoPrices = calculateWeave365Prices(costPrice, category);
  const basePrice = explicitBase ?? autoPrices.base;
  const resellerPrice = explicitReseller ?? autoPrices.reseller ?? basePrice;
  const singlePrice = explicitSingle ?? autoPrices.single;
  const codPrice = explicitCod ?? null;
  const offerPrice = explicitOffer ?? null;
  const autoPriced = explicitBase === null && costPrice !== null && costPrice > 0;

  const copy = generateProductCopy({
    category,
    fabricTop,
    fabricDupatta,
    work,
    pattern,
    occasion,
    style,
  });

  const title = copy.title;
  const slug = slugifyProductText(`${title}-${sku}`);
  const imageUrls = extractImageUrlsFromCols(cols);

  const images = imageUrls.map((url, idx) => ({
    alt: title,
    url,
    color: variantEntries[idx]?.color || variantEntries[0]?.color || '',
    is_cover: idx === 0,
    sort_order: idx,
  }));

  // Derive unique colors list (excluding duplicate cover entry when col 4 has cover + numbered variants)
  const colorSource = variantEntries.length > 1 ? variantEntries.slice(1) : variantEntries;
  const uniqueColors = [];
  for (const v of colorSource) {
    if (v.color && !uniqueColors.includes(v.color)) {
      uniqueColors.push(v.color);
    }
  }
  const totalColors = totalColorsRaw !== null && totalColorsRaw > 0
    ? Math.round(totalColorsRaw)
    : uniqueColors.length || variantEntries.length;

  const variants = variantEntries.map((ve, idx) => ({
    variant_sku: ve.variant_sku,
    pre_code: null,
    title: `${title} - ${ve.color}`,
    color: ve.color,
    size: null,
    price_override_inr: basePrice,
    prices: {
      b2r: resellerPrice,
      cod: codPrice,
      mrp: basePrice,
      cost: costPrice,
      offer: offerPrice,
      single: singlePrice,
    },
    stock_qty: quantity,
    image_url: imageUrls[idx] || imageUrls[0] || null,
    sort_order: idx,
    is_active: true,
  }));

  const specs = {
    ...(type ? { type } : {}),
    ...(work ? { work } : {}),
    pcSet,
    ...(style ? { style } : {}),
    ...(weave ? { weave } : {}),
    ...(uniqueColors.length > 0 ? { colors: uniqueColors } : {}),
    ...(purity ? { purity } : {}),
    ...(pattern ? { pattern } : {}),
    ...(occasion ? { occasion } : {}),
    quantity,
    ...(isSuit
      ? {
          ...(fabricTop ? { fabricTop } : {}),
          ...(fabricBottom ? { fabricBottom } : {}),
          ...(fabricDupatta ? { fabricDupatta } : {}),
        }
      : {
          ...(fabricTop ? { fabric: fabricTop } : {}),
          ...(category.toLowerCase() === 'saree' ? { length: '6.3m (incl. 85cm blouse)' } : {}),
        }),
    totalColors,
    dispatchTime,
  };

  const warnings = [];
  if (imageUrls.length === 0) warnings.push('No image URLs found');
  if (variantEntries.length > 0 && imageUrls.length > 0 && variantEntries.length !== imageUrls.length) {
    warnings.push(`${variantEntries.length} variants vs ${imageUrls.length} images`);
  }
  if (!basePrice) warnings.push('Cost/Base price is 0');

  return {
    rowNumber,
    warnings,
    meta: {
      vendorPhone,
      autoPriced,
      imageCount: imageUrls.length,
      variantCount: variants.length,
      colorCount: totalColors,
    },
    product: {
      legacy_id: sku,
      sku,
      slug,
      category_slug: getProductCategorySlug(sku, category),
      title,
      subtitle: title,
      summary: copy.summary,
      description: copy.description,
      category,
      subcategory,
      category_code: /^\d/.test(sku) ? sku[0] : null,
      vendor_code: vendorCode,
      design_code: sku.length >= 3 ? sku.slice(-3) : sku,
      partner_name: partnerName,
      status: defaultStatus,
      base_price_inr: basePrice,
      reseller_price_inr: resellerPrice,
      single_price_inr: singlePrice,
      cod_price_inr: codPrice,
      offer_price_inr: offerPrice,
      compare_at_price_inr: basePrice,
      cost_price_inr: costPrice,
      combo_discount: 0,
      price_range: getPriceRangeLabel(basePrice),
      weight_grams: weightGrams,
      images,
      video_url: null,
      tags: ['new-arrival'],
      seo_title: copy.seoTitle,
      seo_description: copy.seoDescription,
      specs,
      stock_status: quantity > 0 ? 'in_stock' : 'out_of_stock',
      stock_status_label: quantity > 0 ? 'Ready Stock' : 'Out of Stock',
      stock_in_date: stockInDate,
      ...(rowIndexNum !== null && rowIndexNum > 0 ? { sort_order: Math.round(rowIndexNum) - 1 } : {}),
    },
    variants,
  };
}

/**
 * Parses pasted text (either direct Google Sheet rows or standard header CSV)
 * into a structured preview/import result.
 */
export function parseBulkProductInput(rawText, options = {}) {
  const detection = detectImportFormat(rawText);
  if (detection.format === 'empty') {
    return { format: 'empty', items: [], errors: [] };
  }

  if (detection.format === 'sheet_tsv' || detection.format === 'sheet_csv') {
    const lines = splitRecords(rawText);
    const items = [];
    const errors = [];

    for (let i = 0; i < lines.length; i++) {
      const cols = splitDelimitedLine(lines[i], detection.delimiter);
      if (i === 0 && isLikelySheetHeaderRow(cols)) continue;
      if (cols.every((c) => !c)) continue;

      const parsed = parseSheetRow(cols, i + 1, options);
      if (parsed.error) {
        errors.push({ row: parsed.rowNumber, error: parsed.error });
      } else {
        items.push(parsed);
      }
    }
    return { format: detection.format, items, errors };
  }

  // Standard header-based CSV (matching Export CSV)
  const lines = splitRecords(rawText);
  if (lines.length < 2) {
    return {
      format: 'standard_csv',
      items: [],
      errors: [{ row: 1, error: 'CSV requires a header row and at least one data row.' }],
    };
  }

  const headers = splitDelimitedLine(lines[0], detection.delimiter);
  const items = [];
  const errors = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitDelimitedLine(lines[i], detection.delimiter);
    if (cols.every((c) => !c)) continue;
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });

    const sku = String(row.SKU || row.sku || row.Code || '').trim();
    const title = String(row.Title || row.title || row.Name || '').trim();
    if (!sku || !title) {
      errors.push({ row: i + 1, error: 'Missing SKU or Title' });
      continue;
    }

    const category = normalizeSpecValue(row.Category || row.category || 'Saree') || 'Saree';
    const slug = slugifyProductText(row.Slug || row.slug || `${title}-${sku}`);
    const basePrice = parseNumeric(row['Base Price INR'] || row.base_price_inr || row.B2B) ?? 0;
    const resellerPrice = parseNumeric(row['Reseller Price INR'] || row.reseller_price_inr || row.B2C) ?? basePrice;
    const singlePrice = parseNumeric(row['Single Price INR'] || row.single_price_inr);
    const costPrice = parseNumeric(row['Cost Price INR'] || row.cost_price_inr);
    const coverImg = String(row['Cover Image'] || row.cover_image || '').trim();
    const statusRaw = String(row.Status || row.status || '').toLowerCase();
    const stockRaw = String(row['Stock Status'] || row.stock_status || '');

    items.push({
      rowNumber: i + 1,
      warnings: [],
      meta: {
        vendorPhone: null,
        autoPriced: false,
        imageCount: coverImg ? 1 : 0,
        variantCount: 0,
        colorCount: 0,
      },
      product: {
        legacy_id: String(row['Legacy ID'] || row.legacy_id || sku).trim(),
        sku,
        slug,
        category_slug: getProductCategorySlug(sku, category),
        title,
        category,
        status: ['active', 'draft', 'archived'].includes(statusRaw)
          ? statusRaw
          : (options.defaultStatus || 'active'),
        stock_status: ['in_stock', 'low_stock', 'out_of_stock', 'made_to_order'].includes(stockRaw)
          ? stockRaw
          : 'in_stock',
        base_price_inr: basePrice,
        reseller_price_inr: resellerPrice,
        ...(singlePrice !== null ? { single_price_inr: singlePrice } : {}),
        ...(costPrice !== null ? { cost_price_inr: costPrice } : {}),
        weight_grams: Math.max(1, parseInt(row['Weight Grams'] || row.weight_grams || '1200', 10) || 1200),
        vendor_code: String(row['Vendor Code'] || row.vendor_code || '').trim() || null,
        partner_name: String(row['Partner Name'] || row.partner_name || '').trim() || null,
        specs: {
          ...(row.Fabric || row.fabric ? { fabric: normalizeSpecValue(row.Fabric || row.fabric) } : {}),
          ...(row.Weave || row.weave ? { weave: normalizeSpecValue(row.Weave || row.weave) } : {}),
          ...(row.Work || row.work ? { work: normalizeSpecValue(row.Work || row.work) } : {}),
        },
        tags: row.Tags || row.tags
          ? String(row.Tags || row.tags).split('|').map((t) => t.trim()).filter(Boolean)
          : [],
        ...(coverImg ? { images: [{ url: coverImg, alt: title, is_cover: true, sort_order: 0 }] } : {}),
      },
      variants: [],
    });
  }

  return { format: 'standard_csv', items, errors };
}
