/**
 * @file src/services/internationalShippingService.js
 * @description Shared pure JS international shipping rate engine usable across
 * Cloudflare Edge runtime, Next.js browser clients, and Node test suites.
 *
 * Implements:
 * - Multi-partner zone-country lookups (with ISO & country-name alias fallback)
 * - 0.5 kg ceiling weight slab rounding (billedSlabKg)
 * - Custom weight slabs + extra-per-kg overage calculation above max slab
 * - Partner-level markup / price manipulation percentage
 * - Domestic India ('IN') guard (leaves Indian domestic shipping untouched)
 * - Unquoted / rate <= 0 protection (never quotes ₹0 free international shipping)
 * - Default seed configuration (Aramex Zone 1–13 + Partner 2)
 */

import { ALL_EXISTING_COUNTRIES } from '../constants/allCountries.js';
import { DEFAULT_BASELINE_RATES } from '../constants/currencyRates.js';
import { roundCurrency } from './pricingService.js';
import { getCachedSheetDataRow, getOrFetchEdgeCached, isRealSupabaseClient } from '../utils/edgeDataCache.js';

export const DEFAULT_WEIGHT_SLABS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

const COUNTRY_NAME_BY_CODE = new Map(
  ALL_EXISTING_COUNTRIES.map((c) => [String(c.code || '').trim().toUpperCase(), String(c.name || '').trim()])
);

const COUNTRY_CODE_BY_NAME = new Map(
  ALL_EXISTING_COUNTRIES.map((c) => [String(c.name || '').trim().toLowerCase(), String(c.code || '').trim().toUpperCase()])
);

export const COUNTRY_ALIASES = {
  IN: 'IN',
  IND: 'IN',
  INDIA: 'IN',
  UK: 'GB',
  GBR: 'GB',
  'UNITED KINGDOM': 'GB',
  'GREAT BRITAIN': 'GB',
  ENGLAND: 'GB',
  SCOTLAND: 'GB',
  WALES: 'GB',
  USA: 'US',
  'U.S.A.': 'US',
  'U.S.': 'US',
  'UNITED STATES': 'US',
  'UNITED STATES OF AMERICA': 'US',
  UAE: 'AE',
  'U.A.E.': 'AE',
  'UNITED ARAB EMIRATES': 'AE',
  DUBAI: 'AE',
  'ABU DHABI': 'AE',
  KSA: 'SA',
  'SAUDI ARABIA': 'SA',
  SGP: 'SG',
  SINGAPORE: 'SG',
  MYS: 'MY',
  MALAYSIA: 'MY',
  AUS: 'AU',
  AUSTRALIA: 'AU',
  CAN: 'CA',
  CANADA: 'CA',
  NZL: 'NZ',
  'NEW ZEALAND': 'NZ',
  DEU: 'DE',
  GERMANY: 'DE',
  FRA: 'FR',
  FRANCE: 'FR',
  CHE: 'CH',
  SWITZERLAND: 'CH',
  SWE: 'SE',
  SWEDEN: 'SE',
  NPL: 'NP',
  NEPAL: 'NP',
  BGD: 'BD',
  BANGLADESH: 'BD',
  LKA: 'LK',
  'SRI LANKA': 'LK',
  QAT: 'QA',
  QATAR: 'QA',
  KWT: 'KW',
  KUWAIT: 'KW',
  OMN: 'OM',
  OMAN: 'OM',
  BHR: 'BH',
  BAHRAIN: 'BH',
  MUS: 'MU',
  MAURITIUS: 'MU',
  ZAF: 'ZA',
  'SOUTH AFRICA': 'ZA',
  TURKIYE: 'TR',
  'KOREA, REPUBLIC OF': 'KR',
  'REPUBLIC OF KOREA': 'KR',
  'VIET NAM': 'VN',
};

function createEmptyRates(slabs = DEFAULT_WEIGHT_SLABS) {
  const rates = {};
  for (const w of slabs) {
    rates[formatWeightSlabKey(w)] = 0;
  }
  return rates;
}

function buildCountryEntries(codes = []) {
  return codes.map((code) => {
    const upper = String(code || '').trim().toUpperCase();
    return {
      code: upper,
      name: COUNTRY_NAME_BY_CODE.get(upper) || upper,
    };
  });
}

export const DEFAULT_SHIPPING_PARTNERS = [
  {
    id: 'partner-aramex',
    slug: 'aramex',
    name: 'Aramex',
    transitEstimate: '5-7 Business Days',
    markupPercent: 0,
    enabled: true,
    sortOrder: 1,
    weightSlabs: [...DEFAULT_WEIGHT_SLABS],
    zones: [
      {
        id: 'aramex-zone-1',
        zoneKey: 'Zone 1',
        zoneLabel: 'Zone 1',
        extraPerKgInr: 0,
        sortOrder: 1,
        countries: buildCountryEntries(['BD', 'LK', 'AE']),
        rates: {
          '0.5': 1100,
          '1': 1320,
          '1.5': 1580,
          '2': 1820,
          '2.5': 2080,
          '3': 2360,
          '3.5': 2620,
          '4': 2860,
          '4.5': 3120,
          '5': 3320,
        },
      },
      {
        id: 'aramex-zone-2',
        zoneKey: 'Zone 2',
        zoneLabel: 'Zone 2',
        extraPerKgInr: 0,
        sortOrder: 2,
        countries: buildCountryEntries(['MY', 'SG']),
        rates: createEmptyRates(),
      },
      {
        id: 'aramex-zone-3',
        zoneKey: 'Zone 3',
        zoneLabel: 'Zone 3',
        extraPerKgInr: 0,
        sortOrder: 3,
        countries: buildCountryEntries(['NP']),
        rates: createEmptyRates(),
      },
      {
        id: 'aramex-zone-4',
        zoneKey: 'Zone 4',
        zoneLabel: 'Zone 4',
        extraPerKgInr: 0,
        sortOrder: 4,
        countries: buildCountryEntries(['BH', 'KW', 'OM', 'QA', 'SA']),
        rates: createEmptyRates(),
      },
      {
        id: 'aramex-zone-6',
        zoneKey: 'Zone 6',
        zoneLabel: 'Zone 6',
        extraPerKgInr: 0,
        sortOrder: 5,
        countries: buildCountryEntries(['AU']),
        rates: createEmptyRates(),
      },
      {
        id: 'aramex-zone-7',
        zoneKey: 'Zone 7',
        zoneLabel: 'Zone 7',
        extraPerKgInr: 0,
        sortOrder: 6,
        countries: buildCountryEntries(['FR', 'DE', 'SE', 'CH', 'GB']),
        rates: createEmptyRates(),
      },
      {
        id: 'aramex-zone-11',
        zoneKey: 'Zone 11',
        zoneLabel: 'Zone 11',
        extraPerKgInr: 0,
        sortOrder: 7,
        countries: buildCountryEntries(['NZ']),
        rates: createEmptyRates(),
      },
      {
        id: 'aramex-zone-12',
        zoneKey: 'Zone 12',
        zoneLabel: 'Zone 12',
        extraPerKgInr: 0,
        sortOrder: 8,
        countries: buildCountryEntries(['US', 'CA']),
        rates: createEmptyRates(),
      },
      {
        id: 'aramex-zone-13',
        zoneKey: 'Zone 13',
        zoneLabel: 'Zone 13',
        extraPerKgInr: 0,
        sortOrder: 9,
        countries: buildCountryEntries(['MU', 'ZA']),
        rates: createEmptyRates(),
      },
    ],
  },
  {
    id: 'partner-2',
    slug: 'partner-2',
    name: 'Partner 2',
    transitEstimate: '4-6 Business Days',
    markupPercent: 0,
    enabled: true,
    sortOrder: 2,
    weightSlabs: [...DEFAULT_WEIGHT_SLABS],
    zones: [
      {
        id: 'partner-2-zone-1',
        zoneKey: 'Zone 1',
        zoneLabel: 'Zone 1',
        extraPerKgInr: 0,
        sortOrder: 1,
        countries: [],
        rates: createEmptyRates(),
      },
      {
        id: 'partner-2-zone-2',
        zoneKey: 'Zone 2',
        zoneLabel: 'Zone 2',
        extraPerKgInr: 0,
        sortOrder: 2,
        countries: [],
        rates: createEmptyRates(),
      },
      {
        id: 'partner-2-zone-3',
        zoneKey: 'Zone 3',
        zoneLabel: 'Zone 3',
        extraPerKgInr: 0,
        sortOrder: 3,
        countries: [],
        rates: createEmptyRates(),
      },
      {
        id: 'partner-2-zone-4',
        zoneKey: 'Zone 4',
        zoneLabel: 'Zone 4',
        extraPerKgInr: 0,
        sortOrder: 4,
        countries: [],
        rates: createEmptyRates(),
      },
      {
        id: 'partner-2-zone-5',
        zoneKey: 'Zone 5',
        zoneLabel: 'Zone 5',
        extraPerKgInr: 0,
        sortOrder: 5,
        countries: [],
        rates: createEmptyRates(),
      },
    ],
  },
];

function cloneValue(val) {
  if (typeof structuredClone === 'function') {
    return structuredClone(val);
  }
  return JSON.parse(JSON.stringify(val));
}

/**
 * Returns a fresh clone of the default 2-partner seed configuration (Aramex + Partner 2).
 */
export function getDefaultShippingPartners() {
  return cloneValue(DEFAULT_SHIPPING_PARTNERS);
}

/**
 * Formats a numeric slab weight (e.g. 0.5, 1.0, 2.500) to its canonical key ('0.5', '1', '2.5').
 */
export function formatWeightSlabKey(weightKg) {
  const num = Number(weightKg);
  if (!Number.isFinite(num) || num <= 0) return '';
  return String(Math.round(num * 1000) / 1000);
}

/**
 * Creates a clean URL/DB-safe slug from a partner name.
 */
export function slugifyPartnerName(name = '') {
  const clean = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'courier-partner';
}

/**
 * Resolves a country code or country name (including common aliases UK->GB, USA->US, UAE->AE)
 * into a 2-letter uppercase ISO code.
 */
export function normalizeCountryCode(countryCode = '', countryName = '') {
  const rawCode = String(countryCode || '').trim().toUpperCase();
  if (rawCode) {
    if (COUNTRY_ALIASES[rawCode]) return COUNTRY_ALIASES[rawCode];
    if (/^[A-Z]{2}$/.test(rawCode)) return rawCode;
  }

  const rawName = String(countryName || '').trim();
  if (rawName) {
    const upperName = rawName.toUpperCase();
    if (COUNTRY_ALIASES[upperName]) return COUNTRY_ALIASES[upperName];
    const lowerName = rawName.toLowerCase();
    if (COUNTRY_CODE_BY_NAME.has(lowerName)) {
      return COUNTRY_CODE_BY_NAME.get(lowerName);
    }
    if (/^[A-Z]{2}$/.test(upperName)) return upperName;
  }

  return '';
}

/**
 * Returns a human-readable country name for a 2-letter ISO code.
 */
export function getCountryDisplayName(countryCode = '', fallbackName = '') {
  const code = normalizeCountryCode(countryCode, fallbackName);
  if (code && COUNTRY_NAME_BY_CODE.has(code)) {
    return COUNTRY_NAME_BY_CODE.get(code);
  }
  const cleanFallback = String(fallbackName || '').trim();
  return cleanFallback || code || '';
}

/**
 * Checks whether the destination represents domestic India ('IN') or empty/unspecified domestic.
 */
export function isDomesticIndiaDestination(countryCode = '', countryName = '') {
  const rawCode = String(countryCode || '').trim();
  const rawName = String(countryName || '').trim();
  if (!rawCode && !rawName) return true;

  const resolved = normalizeCountryCode(rawCode, rawName);
  if (resolved === 'IN') return true;
  if (!resolved && /^(in|ind|india)$/i.test(rawName)) return true;
  return false;
}

/**
 * Computes actual kg, 0.5 kg ceiling slab weight (billedSlabKg), and 1 kg integer ceiling weight (billedWeightKg).
 */
export function computeBilledWeights(totalGrams = 0) {
  const rawGrams = Math.max(0, Number(totalGrams) || 0);
  const safeGrams = Math.round(rawGrams * 1000) / 1000;
  const actualKg = Math.round((safeGrams / 1000) * 1000) / 1000;
  const billedSlabKg = safeGrams <= 0 ? 0.5 : Math.max(0.5, Math.ceil(safeGrams / 500) * 0.5);
  const billedWeightKg = safeGrams <= 0 ? 1 : Math.max(1, Math.ceil(safeGrams / 1000));
  return {
    totalGrams: safeGrams,
    actualKg,
    billedSlabKg,
    billedWeightKg,
  };
}

function normalizeZoneRates(rawRates, fallbackSlabs = []) {
  const rateMap = {};
  if (Array.isArray(rawRates)) {
    for (const row of rawRates) {
      const wKey = formatWeightSlabKey(row?.weight_kg ?? row?.weightKg ?? row?.weight);
      if (!wKey) continue;
      const val = Number(row?.rate_inr ?? row?.rateInr ?? row?.rate ?? 0);
      rateMap[wKey] = Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : 0;
    }
  } else if (rawRates && typeof rawRates === 'object') {
    for (const [rawKey, rawVal] of Object.entries(rawRates)) {
      const wKey = formatWeightSlabKey(rawKey);
      if (!wKey) continue;
      const val = Number(rawVal);
      rateMap[wKey] = Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : 0;
    }
  }
  for (const slab of fallbackSlabs) {
    const wKey = formatWeightSlabKey(slab);
    if (wKey && rateMap[wKey] === undefined) {
      rateMap[wKey] = 0;
    }
  }
  return rateMap;
}

function collectPartnerWeightSlabs(rawSlabs = [], zones = []) {
  const weights = new Set();
  if (Array.isArray(rawSlabs)) {
    for (const w of rawSlabs) {
      const num = Number(w);
      if (Number.isFinite(num) && num > 0) {
        weights.add(Math.round(num * 1000) / 1000);
      }
    }
  }
  for (const z of zones) {
    for (const key of Object.keys(z.rates || {})) {
      const num = Number(key);
      if (Number.isFinite(num) && num > 0) {
        weights.add(Math.round(num * 1000) / 1000);
      }
    }
  }
  if (weights.size === 0) {
    return [...DEFAULT_WEIGHT_SLABS];
  }
  return Array.from(weights).sort((a, b) => a - b);
}

/**
 * Hydrates normalized partner objects from raw Supabase 4-table query results.
 */
export function hydratePartnersFromDbRows({
  partners = [],
  zones = [],
  countries = [],
  slabs = [],
} = {}) {
  const zonesByPartner = new Map();
  for (const z of Array.isArray(zones) ? zones : []) {
    const pid = String(z.partner_id || '');
    if (!zonesByPartner.has(pid)) zonesByPartner.set(pid, []);
    zonesByPartner.get(pid).push(z);
  }

  const countriesByZone = new Map();
  for (const c of Array.isArray(countries) ? countries : []) {
    const zid = String(c.zone_id || '');
    if (!countriesByZone.has(zid)) countriesByZone.set(zid, []);
    countriesByZone.get(zid).push(c);
  }

  const slabsByZone = new Map();
  for (const s of Array.isArray(slabs) ? slabs : []) {
    const zid = String(s.zone_id || '');
    if (!slabsByZone.has(zid)) slabsByZone.set(zid, []);
    slabsByZone.get(zid).push(s);
  }

  const sortedPartners = [...(Array.isArray(partners) ? partners : [])].sort(
    (a, b) => (Number(a.sort_order ?? a.sortOrder ?? 0) - Number(b.sort_order ?? b.sortOrder ?? 0))
  );

  return sortedPartners.map((p, pIdx) => {
    const pid = String(p.id || p.slug || `partner-${pIdx + 1}`);
    const pZones = [...(zonesByPartner.get(pid) || [])].sort(
      (a, b) => (Number(a.sort_order ?? a.sortOrder ?? 0) - Number(b.sort_order ?? b.sortOrder ?? 0))
    );

    const mappedZones = pZones.map((z, zIdx) => {
      const zid = String(z.id || `${pid}-zone-${zIdx + 1}`);
      const zCountries = (countriesByZone.get(zid) || [])
        .map((c) => {
          const code = normalizeCountryCode(c.country_code ?? c.code, c.country_name ?? c.name);
          if (!code || code === 'IN') return null;
          return {
            code,
            name: getCountryDisplayName(code, c.country_name ?? c.name),
          };
        })
        .filter(Boolean);

      const zRates = normalizeZoneRates(slabsByZone.get(zid) || []);
      const zoneKey = String(z.zone_key || z.zoneKey || `Zone ${zIdx + 1}`).trim();
      return {
        id: zid,
        zoneKey,
        zoneLabel: String(z.zone_label || z.zoneLabel || zoneKey).trim(),
        extraPerKgInr: Math.max(0, Number(z.extra_per_kg_inr ?? z.extraPerKgInr ?? 0) || 0),
        sortOrder: Number(z.sort_order ?? z.sortOrder ?? zIdx + 1),
        countries: zCountries,
        rates: zRates,
      };
    });

    const weightSlabs = collectPartnerWeightSlabs([], mappedZones);
    for (const z of mappedZones) {
      z.rates = normalizeZoneRates(z.rates, weightSlabs);
    }

    const name = String(p.name || p.slug || `Partner ${pIdx + 1}`).trim();
    const slug = slugifyPartnerName(p.slug || name);
    return {
      id: pid,
      slug,
      name,
      transitEstimate: String(p.transit_estimate ?? p.transitEstimate ?? '5-7 Business Days').trim(),
      markupPercent: Number(p.markup_percent ?? p.markupPercent ?? 0) || 0,
      enabled: p.enabled !== false,
      sortOrder: Number(p.sort_order ?? p.sortOrder ?? pIdx + 1),
      weightSlabs,
      zones: mappedZones,
    };
  });
}

/**
 * Normalizes an array of partners (canonical or snake_case) OR a 4-table DB bundle
 * into canonical partner objects.
 */
export function normalizeShippingPartners(rawInput) {
  if (!rawInput) return [];

  if (!Array.isArray(rawInput) && typeof rawInput === 'object' && Array.isArray(rawInput.partners)) {
    return hydratePartnersFromDbRows(rawInput);
  }

  if (!Array.isArray(rawInput)) return [];

  return [...rawInput]
    .map((p, pIdx) => {
      if (!p || typeof p !== 'object') return null;
      const name = String(p.name || p.slug || `Partner ${pIdx + 1}`).trim();
      const slug = slugifyPartnerName(p.slug || name);
      const id = String(p.id || `partner-${slug}`).trim();

      const rawZones = Array.isArray(p.zones) ? p.zones : [];
      const mappedZones = rawZones
        .map((z, zIdx) => {
          if (!z || typeof z !== 'object') return null;
          const zoneKey = String(z.zoneKey ?? z.zone_key ?? `Zone ${zIdx + 1}`).trim();
          const zoneLabel = String(z.zoneLabel ?? z.zone_label ?? zoneKey).trim();

          const rawCountries = Array.isArray(z.countries) ? z.countries : [];
          const seenCountry = new Set();
          const countries = [];
          for (const c of rawCountries) {
            const rawCode = typeof c === 'string' ? c : (c?.code ?? c?.country_code ?? '');
            const rawName = typeof c === 'string' ? '' : (c?.name ?? c?.country_name ?? '');
            const code = normalizeCountryCode(rawCode, rawName);
            if (!code || code === 'IN' || seenCountry.has(code)) continue;
            seenCountry.add(code);
            countries.push({
              code,
              name: getCountryDisplayName(code, rawName),
            });
          }

          const rawRates = z.rates ?? z.slabs ?? {};
          const rates = normalizeZoneRates(rawRates);
          const extraVal = Number(z.extraPerKgInr ?? z.extra_per_kg_inr ?? 0);

          return {
            id: String(z.id || `${id}-${slugifyPartnerName(zoneKey)}`).trim(),
            zoneKey,
            zoneLabel,
            extraPerKgInr: Number.isFinite(extraVal) && extraVal > 0 ? Math.round(extraVal * 100) / 100 : 0,
            sortOrder: Number(z.sortOrder ?? z.sort_order ?? zIdx + 1),
            countries,
            rates,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.sortOrder - b.sortOrder);

      const weightSlabs = collectPartnerWeightSlabs(p.weightSlabs ?? p.weight_slabs ?? [], mappedZones);
      for (const z of mappedZones) {
        z.rates = normalizeZoneRates(z.rates, weightSlabs);
      }

      const markupVal = Number(p.markupPercent ?? p.markup_percent ?? 0);
      return {
        id,
        slug,
        name,
        transitEstimate: String(p.transitEstimate ?? p.transit_estimate ?? '5-7 Business Days').trim(),
        markupPercent: Number.isFinite(markupVal) ? Math.round(markupVal * 100) / 100 : 0,
        enabled: p.enabled !== false,
        sortOrder: Number(p.sortOrder ?? p.sort_order ?? pIdx + 1),
        weightSlabs,
        zones: mappedZones,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Strictly validates an incoming admin shipping partner matrix payload before persistence.
 * Enforces:
 * - Valid array of partners with unique non-empty slugs
 * - Unique zone keys within each partner
 * - No India ('IN') country codes in international zones
 * - No duplicate country_code across zones within the same partner
 * - Non-negative numeric rates, extraPerKgInr >= 0, positive weight slabs, finite markupPercent
 */
export function validateShippingPartnersPayload(partnersInput) {
  if (!Array.isArray(partnersInput)) {
    return {
      ok: false,
      code: 'INVALID_PAYLOAD',
      error: 'Expected a "partners" array.',
    };
  }

  const seenPartnerSlugs = new Set();
  const normalizedPartners = [];

  for (let pIdx = 0; pIdx < partnersInput.length; pIdx++) {
    const rawPartner = partnersInput[pIdx];
    if (!rawPartner || typeof rawPartner !== 'object') {
      return {
        ok: false,
        code: 'INVALID_PARTNER',
        error: `Partner at index ${pIdx} must be an object.`,
      };
    }

    const name = String(rawPartner.name || '').trim();
    if (!name) {
      return {
        ok: false,
        code: 'INVALID_PARTNER_NAME',
        error: `Partner at position ${pIdx + 1} requires a non-empty name.`,
      };
    }

    const slug = slugifyPartnerName(rawPartner.slug || name);
    if (seenPartnerSlugs.has(slug)) {
      return {
        ok: false,
        code: 'DUPLICATE_PARTNER_SLUG',
        error: `Duplicate logistics partner slug "${slug}". Each partner must have a unique name/slug.`,
      };
    }
    seenPartnerSlugs.add(slug);

    const markupPercent = Number(rawPartner.markupPercent ?? rawPartner.markup_percent ?? 0);
    if (!Number.isFinite(markupPercent) || markupPercent < -90 || markupPercent > 1000) {
      return {
        ok: false,
        code: 'INVALID_MARKUP_PERCENT',
        error: `Partner "${name}" markupPercent must be between -90 and 1000.`,
      };
    }

    const rawZones = Array.isArray(rawPartner.zones) ? rawPartner.zones : [];
    const seenZoneKeys = new Set();
    const countryToZone = new Map();
    const validatedZones = [];

    for (let zIdx = 0; zIdx < rawZones.length; zIdx++) {
      const rawZone = rawZones[zIdx];
      if (!rawZone || typeof rawZone !== 'object') {
        return {
          ok: false,
          code: 'INVALID_ZONE',
          error: `Zone at index ${zIdx} in partner "${name}" is invalid.`,
        };
      }

      const zoneKey = String(rawZone.zoneKey ?? rawZone.zone_key ?? '').trim();
      if (!zoneKey) {
        return {
          ok: false,
          code: 'INVALID_ZONE_KEY',
          error: `Zone ${zIdx + 1} in partner "${name}" requires a non-empty zone name (e.g. "Zone 1").`,
        };
      }

      const zoneKeyLower = zoneKey.toLowerCase();
      if (seenZoneKeys.has(zoneKeyLower)) {
        return {
          ok: false,
          code: 'DUPLICATE_ZONE_KEY',
          error: `Partner "${name}" contains duplicate zone "${zoneKey}".`,
        };
      }
      seenZoneKeys.add(zoneKeyLower);

      const extraPerKgInr = Number(rawZone.extraPerKgInr ?? rawZone.extra_per_kg_inr ?? 0);
      if (!Number.isFinite(extraPerKgInr) || extraPerKgInr < 0) {
        return {
          ok: false,
          code: 'INVALID_EXTRA_PER_KG',
          error: `Extra per kg rate for "${name}" -> "${zoneKey}" must be a non-negative number.`,
        };
      }

      const rawCountries = Array.isArray(rawZone.countries) ? rawZone.countries : [];
      const zoneCountries = [];
      for (const c of rawCountries) {
        const rawCode = typeof c === 'string' ? c : (c?.code ?? c?.country_code ?? '');
        const rawName = typeof c === 'string' ? '' : (c?.name ?? c?.country_name ?? '');
        const code = normalizeCountryCode(rawCode, rawName);
        if (!code || !/^[A-Z]{2}$/.test(code)) {
          return {
            ok: false,
            code: 'INVALID_COUNTRY_CODE',
            error: `Invalid country code "${rawCode || rawName}" in "${name}" -> "${zoneKey}".`,
          };
        }
        if (code === 'IN') {
          return {
            ok: false,
            code: 'INDIA_NOT_ALLOWED_IN_INTERNATIONAL_ZONES',
            error: `India (IN) cannot be added to international zone "${zoneKey}" in "${name}". Domestic shipping is managed separately.`,
          };
        }
        if (countryToZone.has(code)) {
          const prevZone = countryToZone.get(code);
          return {
            ok: false,
            code: 'DUPLICATE_COUNTRY_IN_PARTNER',
            error: `Country "${code}" in "${name}" cannot belong to both "${prevZone}" and "${zoneKey}".`,
            details: { partnerSlug: slug, countryCode: code, zones: [prevZone, zoneKey] },
          };
        }
        countryToZone.set(code, zoneKey);
        zoneCountries.push({
          code,
          name: getCountryDisplayName(code, rawName),
        });
      }

      const rawRates = rawZone.rates ?? rawZone.slabs ?? {};
      const rateEntries = Array.isArray(rawRates)
        ? rawRates.map((r) => [r?.weight_kg ?? r?.weightKg ?? r?.weight, r?.rate_inr ?? r?.rateInr ?? r?.rate])
        : Object.entries(rawRates || {});

      const zoneRates = {};
      for (const [rawWeight, rawRate] of rateEntries) {
        const wKey = formatWeightSlabKey(rawWeight);
        if (!wKey) {
          return {
            ok: false,
            code: 'INVALID_WEIGHT_SLAB',
            error: `Invalid weight slab "${rawWeight}" in "${name}" -> "${zoneKey}". Weights must be > 0 kg.`,
          };
        }
        const rateNum = (rawRate === '' || rawRate === null || rawRate === undefined) ? 0 : Number(rawRate);
        if (!Number.isFinite(rateNum) || rateNum < 0) {
          return {
            ok: false,
            code: 'INVALID_RATE_VALUE',
            error: `Invalid rate "${rawRate}" for ${wKey} kg in "${name}" -> "${zoneKey}". Rates must be >= 0.`,
          };
        }
        zoneRates[wKey] = Math.round(rateNum * 100) / 100;
      }

      validatedZones.push({
        id: String(rawZone.id || `partner-${slug}-${slugifyPartnerName(zoneKey)}`).trim(),
        zoneKey,
        zoneLabel: String(rawZone.zoneLabel ?? rawZone.zone_label ?? zoneKey).trim(),
        extraPerKgInr: Math.round(extraPerKgInr * 100) / 100,
        sortOrder: zIdx + 1,
        countries: zoneCountries,
        rates: zoneRates,
      });
    }

    const weightSlabs = collectPartnerWeightSlabs(rawPartner.weightSlabs ?? rawPartner.weight_slabs ?? [], validatedZones);
    for (const z of validatedZones) {
      z.rates = normalizeZoneRates(z.rates, weightSlabs);
    }

    normalizedPartners.push({
      id: String(rawPartner.id || `partner-${slug}`).trim(),
      slug,
      name,
      transitEstimate: String(rawPartner.transitEstimate ?? rawPartner.transit_estimate ?? '5-7 Business Days').trim(),
      markupPercent: Math.round(markupPercent * 100) / 100,
      enabled: rawPartner.enabled !== false,
      sortOrder: pIdx + 1,
      weightSlabs,
      zones: validatedZones,
    });
  }

  return {
    ok: true,
    partners: normalizedPartners,
  };
}

/**
 * Matches a buyer-supplied shippingPartner identifier (slug, id, or name) against computed quotes.
 */
export function findMatchingShippingQuote(quotes = [], requestedPartner = null) {
  if (!Array.isArray(quotes) || quotes.length === 0) return null;
  const target = String(requestedPartner || '').trim().toLowerCase();
  if (!target) return quotes[0];

  const targetSlug = slugifyPartnerName(target);
  return (
    quotes.find((q) => {
      const qSlug = String(q.partnerSlug || '').trim().toLowerCase();
      const qId = String(q.partnerId || '').trim().toLowerCase();
      const qName = String(q.partnerName || '').trim().toLowerCase();
      return qSlug === target || qSlug === targetSlug || qId === target || qName === target;
    }) || null
  );
}

/**
 * Pure multi-partner international shipping quote resolver.
 *
 * @param {Object} params
 * @param {string} [params.countryCode] - 2-letter ISO code or common alias (UK, USA, UAE)
 * @param {string} [params.countryName] - Optional full country name fallback
 * @param {number} [params.totalGrams] - Total shipment weight in grams
 * @param {Array<Object>|Object|null} [params.partners] - Normalized partners array or DB bundle; null uses default seed
 * @param {string|null} [params.shippingPartner] - Optional buyer-selected partner slug/id/name
 * @returns {Object} Resolution result including quotes sorted cheapest-first and awaitingQuote flag
 */
export function calculateInternationalShippingQuotes({
  countryCode = '',
  countryName = '',
  totalGrams = 0,
  partners = null,
  shippingPartner = null,
} = {}) {
  if (isDomesticIndiaDestination(countryCode, countryName)) {
    const { totalGrams: safeGrams, actualKg } = computeBilledWeights(totalGrams);
    return {
      isInternational: false,
      countryCode: 'IN',
      countryName: 'India',
      totalGrams: safeGrams,
      actualKg,
      billedSlabKg: 0,
      billedWeightKg: 0,
      quotes: [],
      cheapestQuote: null,
      selectedQuote: null,
      requestedPartner: null,
      requestedPartnerValid: true,
      awaitingQuote: false,
    };
  }

  const normalizedCountryCode = normalizeCountryCode(countryCode, countryName);
  const resolvedCountryName = getCountryDisplayName(normalizedCountryCode, countryName);
  const { totalGrams: safeGrams, actualKg, billedSlabKg, billedWeightKg } = computeBilledWeights(totalGrams);

  const partnerList = partners == null
    ? getDefaultShippingPartners()
    : normalizeShippingPartners(partners);

  const quotes = [];
  const lowerCountryName = String(countryName || '').trim().toLowerCase();

  for (const partner of partnerList) {
    if (!partner || partner.enabled === false) continue;

    const matchedZone = (partner.zones || []).find((zone) =>
      (zone.countries || []).some((c) => {
        const cCode = normalizeCountryCode(c.code, c.name);
        if (normalizedCountryCode && cCode) return cCode === normalizedCountryCode;
        return Boolean(lowerCountryName && String(c.name || '').trim().toLowerCase() === lowerCountryName);
      })
    );

    if (!matchedZone) continue;

    const positiveSlabs = Object.entries(matchedZone.rates || {})
      .map(([wKey, rate]) => ({
        weightKg: Number(wKey),
        rateInr: Number(rate),
      }))
      .filter((s) => Number.isFinite(s.weightKg) && s.weightKg > 0 && Number.isFinite(s.rateInr) && s.rateInr > 0)
      .sort((a, b) => a.weightKg - b.weightKg);

    // Rate <= 0 or no positive slabs in this zone means unquoted (never quote ₹0 free international shipping)
    if (positiveSlabs.length === 0) continue;

    const directSlab = positiveSlabs.find((s) => s.weightKg >= billedSlabKg);
    let baseRateInr = 0;
    let matchedSlabKg = 0;
    let extraKgCharged = 0;
    let usedExtraPerKg = false;
    const maxSlab = positiveSlabs[positiveSlabs.length - 1];
    const extraPerKgInr = Math.max(0, Number(matchedZone.extraPerKgInr) || 0);

    if (directSlab) {
      baseRateInr = directSlab.rateInr;
      matchedSlabKg = directSlab.weightKg;
    } else if (billedSlabKg > maxSlab.weightKg && extraPerKgInr > 0 && maxSlab.rateInr > 0) {
      const overageKg = Math.round((billedSlabKg - maxSlab.weightKg) * 1000) / 1000;
      extraKgCharged = Math.ceil(overageKg);
      baseRateInr = maxSlab.rateInr + extraKgCharged * extraPerKgInr;
      matchedSlabKg = maxSlab.weightKg;
      usedExtraPerKg = true;
    } else {
      continue;
    }

    if (!Number.isFinite(baseRateInr) || baseRateInr <= 0) continue;

    const markupPercent = Number(partner.markupPercent) || 0;
    const finalRateInr = Math.round(baseRateInr * (1 + markupPercent / 100));
    if (!Number.isFinite(finalRateInr) || finalRateInr <= 0) continue;

    quotes.push({
      partnerId: partner.id,
      partnerSlug: partner.slug,
      partnerName: partner.name,
      transitEstimate: partner.transitEstimate || '5-7 Business Days',
      zoneKey: matchedZone.zoneKey,
      zoneLabel: matchedZone.zoneLabel || matchedZone.zoneKey,
      baseRateInr: Math.round(baseRateInr * 100) / 100,
      markupPercent,
      finalRateInr,
      billedSlabKg,
      matchedSlabKg,
      extraKgCharged,
      extraPerKgInr,
      usedExtraPerKg,
      sortOrder: Number(partner.sortOrder) || 0,
    });
  }

  quotes.sort((a, b) => {
    if (a.finalRateInr !== b.finalRateInr) return a.finalRateInr - b.finalRateInr;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.partnerName.localeCompare(b.partnerName);
  });

  const cheapestQuote = quotes[0] || null;
  const requestedPartnerClean = shippingPartner ? String(shippingPartner).trim() : null;
  const selectedQuote = requestedPartnerClean
    ? findMatchingShippingQuote(quotes, requestedPartnerClean)
    : cheapestQuote;

  return {
    isInternational: true,
    countryCode: normalizedCountryCode,
    countryName: resolvedCountryName,
    totalGrams: safeGrams,
    actualKg,
    billedSlabKg,
    billedWeightKg,
    quotes,
    cheapestQuote,
    selectedQuote,
    requestedPartner: requestedPartnerClean,
    requestedPartnerValid: requestedPartnerClean ? Boolean(selectedQuote) : quotes.length > 0,
    awaitingQuote: quotes.length === 0,
  };
}

/**
 * Converts an INR shipping fee into a target currency using the supplied exchangeRates map or baseline fallback.
 */
export function convertShippingInrToCurrency(rateInr = 0, currency = 'INR', exchangeRates = null) {
  const inr = Math.max(0, Number(rateInr) || 0);
  const curr = String(currency || 'INR').trim().toUpperCase() || 'INR';
  if (curr === 'INR') return Math.round(inr);

  let fx = 0;
  if (typeof exchangeRates === 'number' && Number.isFinite(exchangeRates) && exchangeRates > 0) {
    fx = exchangeRates;
  } else if (exchangeRates && typeof exchangeRates === 'object') {
    fx = Number(exchangeRates[curr]) || 0;
  }
  if (fx <= 0) {
    fx = Number(DEFAULT_BASELINE_RATES[curr]) || 0;
  }
  if (fx <= 0) {
    return Math.round(inr);
  }
  return roundCurrency(inr * fx, curr);
}

async function safeSelectAll(supabase, table, orderCol = null) {
  try {
    const baseQuery = supabase.from(table).select('*');
    if (!baseQuery) return { data: null, error: { message: 'Invalid query builder' } };
    if (orderCol && typeof baseQuery.order === 'function') {
      return await baseQuery.order(orderCol, { ascending: true });
    }
    if (typeof baseQuery.then === 'function') {
      return await baseQuery;
    }
    return { data: null, error: { message: `Mock query builder for ${table} is not thenable` } };
  } catch (err) {
    return { data: null, error: { message: err?.message || String(err) } };
  }
}

/**
 * Loads shipping partner rate cards from Supabase (normalized 4 tables first,
 * then `sheet_data` id='international_shipping_rates' backup, then optional seed fallback).
 *
 * @param {Object|null} supabase
 * @param {Object} [options]
 * @param {boolean} [options.fallbackToSeed=true] - Set false in backend/test verification to distinguish unconfigured mock DBs from configured partners
 * @param {boolean} [options.activeOnly=false] - Filter returned partners to enabled !== false
 * @returns {Promise<{ partners: Array<Object>, source: 'database'|'sheet_data'|'seed'|'empty', hasConfiguredPartners: boolean }>}
 */
export async function loadShippingPartnersFromSupabase(
  supabase,
  { fallbackToSeed = true, activeOnly = false, bypassCache = false } = {}
) {
  const applyFilter = (list) => (activeOnly ? list.filter((p) => p.enabled !== false) : list);

  if (!supabase || typeof supabase.from !== 'function') {
    const seed = fallbackToSeed ? getDefaultShippingPartners() : [];
    return {
      partners: applyFilter(seed),
      source: fallbackToSeed ? 'seed' : 'empty',
      hasConfiguredPartners: false,
    };
  }

  // 1. Try normalized shipping_* tables (cached via L1 -> L2 -> L3 R2)
  try {
    const useEdgeCache = !bypassCache && isRealSupabaseClient(supabase);
    const hydrated = await getOrFetchEdgeCached(
      'table:shipping_partners_hydrated',
      async () => {
        const partnersRes = await safeSelectAll(supabase, 'shipping_partners', 'sort_order');
        if (!partnersRes?.error && Array.isArray(partnersRes?.data) && partnersRes.data.length > 0) {
          const [zonesRes, countriesRes, slabsRes] = await Promise.all([
            safeSelectAll(supabase, 'shipping_partner_zones', 'sort_order'),
            safeSelectAll(supabase, 'shipping_zone_countries', 'country_code'),
            safeSelectAll(supabase, 'shipping_rate_slabs', 'weight_kg'),
          ]);

          if (!zonesRes?.error && !countriesRes?.error && !slabsRes?.error) {
            return hydratePartnersFromDbRows({
              partners: partnersRes.data,
              zones: zonesRes?.data || [],
              countries: countriesRes?.data || [],
              slabs: slabsRes?.data || [],
            });
          }
        }
        return null;
      },
      { ttlSeconds: 1800, r2TtlSeconds: 21600, bypass: !useEdgeCache }
    );

    if (Array.isArray(hydrated) && hydrated.length > 0) {
      return {
        partners: applyFilter(hydrated),
        source: 'database',
        hasConfiguredPartners: true,
      };
    }
  } catch {
    // Fall through to sheet_data backup
  }

  // 2. Try sheet_data backup (id = 'international_shipping_rates') via Edge Cache
  try {
    const sheetRow = await getCachedSheetDataRow(supabase, 'international_shipping_rates');

    if (sheetRow?.csv_data) {
      const parsed = typeof sheetRow.csv_data === 'string'
        ? JSON.parse(sheetRow.csv_data)
        : sheetRow.csv_data;
      if (Array.isArray(parsed)) {
        const normalized = normalizeShippingPartners(parsed);
        return {
          partners: applyFilter(normalized),
          source: 'sheet_data',
          hasConfiguredPartners: true,
        };
      }
    }
  } catch {
    // Fall through to seed/empty
  }

  const fallback = fallbackToSeed ? getDefaultShippingPartners() : [];
  return {
    partners: applyFilter(fallback),
    source: fallbackToSeed ? 'seed' : 'empty',
    hasConfiguredPartners: false,
  };
}

/**
 * Formats a dispatch or transit duration string with en-dashes and consistent
 * "business days" wording (e.g. "4-5" -> "4–5 business days", "7-15 Business Days" -> "7–15 business days").
 */
export function formatDeliveryTimelineText(rawValue, fallback = '') {
  const cleaned = String(rawValue || '').trim();
  if (!cleaned) return fallback;

  const withEnDash = cleaned.replace(/(\d+)\s*[-–—]\s*(\d+)/g, '$1\u2013$2');
  if (/\b(business\s+days?|working\s+days?|days?|hours?|hrs?|weeks?|wks?)\b/i.test(withEnDash)) {
    return withEnDash
      .replace(/\bbusiness\s+days?\b/gi, (m) => m.toLowerCase())
      .replace(/\bworking\s+days?\b/gi, (m) => m.toLowerCase())
      .replace(/\bdays?\b/gi, (m) => m.toLowerCase());
  }

  const unit = withEnDash === '1' ? 'business day' : 'business days';
  return `${withEnDash} ${unit}`;
}

/**
 * Resolves the international transit estimate from admin-configured shipping partners.
 * Uses the selected country's matching quote when viewing an international storefront,
 * or falls back to the primary active partner with configured international rates.
 */
export function resolveInternationalTransitEstimate({
  shippingPartners = null,
  currentCountry = null,
  weightKg = 1.2,
  fallback = '5\u20137 business days',
} = {}) {
  const partners = Array.isArray(shippingPartners) ? shippingPartners : [];
  const countryCode = String(currentCountry?.code || '').trim().toUpperCase();

  if (countryCode && countryCode !== 'IN' && partners.length > 0) {
    const grams = Math.max(100, Math.round((Number(weightKg) || 1.2) * 1000));
    const quoteRes = calculateInternationalShippingQuotes({
      countryCode,
      countryName: currentCountry?.name || '',
      totalGrams: grams,
      partners,
    });
    if (quoteRes?.cheapestQuote?.transitEstimate) {
      return formatDeliveryTimelineText(quoteRes.cheapestQuote.transitEstimate, fallback);
    }
  }

  const activeWithTransit = partners.filter(
    (p) => p && p.enabled !== false && String(p.transitEstimate || '').trim()
  );
  if (activeWithTransit.length === 0) return fallback;

  const hasCountriesAndRates = (p) =>
    Array.isArray(p.zones) &&
    p.zones.some(
      (z) =>
        Array.isArray(z?.countries) &&
        z.countries.length > 0 &&
        Object.values(z.rates || {}).some((r) => Number(r) > 0)
    );
  const hasCountries = (p) =>
    Array.isArray(p.zones) &&
    p.zones.some((z) => Array.isArray(z?.countries) && z.countries.length > 0);

  const primary =
    activeWithTransit.find(hasCountriesAndRates) ||
    activeWithTransit.find(hasCountries) ||
    activeWithTransit[0];

  return formatDeliveryTimelineText(primary?.transitEstimate, fallback);
}
