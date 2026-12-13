/**
 * @file ShippingRatesManager.jsx
 * @description Admin Panel Management for Multi-Partner International Shipping Rates.
 * Features:
 * - Partner switcher tabs (+ Add Partner, rename, enable/disable, transit estimate, markup %)
 * - Synchronized Spreadsheet Matrix:
 *   1. Top Matrix: Zones -> Countries (editable zone names, multi-select country picker, IN blocked, no duplicates)
 *   2. Bottom Matrix: Weight Slabs x Zones (0.5..5 kg + custom weights + Extra / kg overage row, keyboard nav, TSV paste)
 * - Bulk Rate Manipulation toolbar (+/- % or +/- ₹) & CSV/Excel Paste Import modal
 * - Live International Quote Simulator (INR & local currency preview across all active partners)
 * - Debounced auto-save & manual Save Changes to /api/admin/shipping-rates
 */

import { useState, useEffect, useMemo, useRef, useCallback, useId } from 'react';
import {
  Globe,
  Plus,
  Trash2,
  Check,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Calculator,
  X,
  Search,
  FileSpreadsheet,
  SlidersHorizontal,
  RotateCcw,
  Truck,
} from '../../components/icons.jsx';
import { ALL_EXISTING_COUNTRIES } from '../../constants/allCountries.js';
import 'flag-icons/css/flag-icons.min.css';
import {
  DEFAULT_WEIGHT_SLABS,
  getDefaultShippingPartners,
  formatWeightSlabKey,
  slugifyPartnerName,
  normalizeShippingPartners,
  validateShippingPartnersPayload,
  calculateInternationalShippingQuotes,
  convertShippingInrToCurrency,
  computeBilledWeights,
} from '../../services/internationalShippingService.js';
import { formatCurrency } from '../../services/pricingService.js';
import { useCountryCurrency } from '../../store/useCountryCurrency.js';
import { supabase } from '../../supabaseClient.js';
import AdminLoadingScreen from './AdminLoadingScreen.jsx';
import '../../styles/shippingRatesAdmin.css';

const INTERNATIONAL_COUNTRIES = ALL_EXISTING_COUNTRIES.filter(
  (c) => !c.isBase && String(c.code || '').toUpperCase() !== 'IN'
);

const COUNTRY_META_BY_CODE = new Map(
  ALL_EXISTING_COUNTRIES.map((c) => [String(c.code || '').toUpperCase(), c])
);

const QUICK_WEIGHT_PRESETS = [6, 7.5, 10, 12, 15, 20];

function serializePartnersForDiff(partners) {
  if (!Array.isArray(partners)) return '';
  return JSON.stringify(
    partners.map((p) => ({
      id: p.id,
      slug: p.slug,
      name: String(p.name || '').trim(),
      transitEstimate: String(p.transitEstimate || '').trim(),
      markupPercent: Number(p.markupPercent) || 0,
      enabled: p.enabled !== false,
      weightSlabs: (p.weightSlabs || []).map((w) => Number(w)),
      zones: (p.zones || []).map((z) => ({
        id: z.id,
        zoneKey: String(z.zoneKey || '').trim(),
        extraPerKgInr: Number(z.extraPerKgInr) || 0,
        countries: (z.countries || []).map((c) => String(c.code || '').toUpperCase()).sort(),
        rates: z.rates || {},
      })),
    }))
  );
}

function sanitizeDecimalInput(raw) {
  const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

function splitDelimitedLine(line, delimiter) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseNumericRateCell(raw) {
  const cleaned = String(raw || '')
    .replace(/[₹,\s]/g, '')
    .replace(/^INR/i, '')
    .trim();
  if (!cleaned || cleaned === '-' || cleaned === '—') return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0;
}

function parseSpreadsheetImport(rawText, existingZones = []) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { error: 'Paste tab-separated (Excel/Sheets) or comma-separated (CSV) rows first.' };
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const rows = lines.map((line) => splitDelimitedLine(line, delimiter));
  if (rows.length < 2) {
    return { error: 'Need at least a header row and one weight rate row.' };
  }

  const firstRow = rows[0];
  const firstCellLower = String(firstRow[0] || '').toLowerCase();
  const hasHeaderRow =
    firstCellLower.includes('weight') ||
    firstCellLower.includes('kg') ||
    firstRow.slice(1).some((cell) => /zone|z\d/i.test(String(cell || '')));

  let zoneHeaders = [];
  let dataRows = rows;

  if (hasHeaderRow) {
    zoneHeaders = firstRow.slice(1).map((h, idx) => String(h || `Zone ${idx + 1}`).trim());
    dataRows = rows.slice(1);
  } else {
    zoneHeaders = existingZones.map((z) => z.zoneKey);
  }

  if (zoneHeaders.length === 0) {
    return { error: 'No zone columns detected in the pasted data.' };
  }

  const weightRows = [];
  let extraRow = null;

  for (const row of dataRows) {
    const label = String(row[0] || '').trim();
    const labelLower = label.toLowerCase();
    if (!label) continue;

    if (labelLower.includes('extra') || labelLower.includes('above') || labelLower.includes('overage')) {
      extraRow = zoneHeaders.map((_, idx) => parseNumericRateCell(row[idx + 1]));
      continue;
    }

    const weightNum = Number(label.replace(/kg/i, '').trim());
    if (!Number.isFinite(weightNum) || weightNum <= 0) continue;

    weightRows.push({
      weightKg: Math.round(weightNum * 1000) / 1000,
      values: zoneHeaders.map((_, idx) => parseNumericRateCell(row[idx + 1])),
    });
  }

  if (weightRows.length === 0 && !extraRow) {
    return { error: 'Could not find any valid numeric weight rows (e.g. 0.5, 1, 1.5).' };
  }

  return {
    zoneHeaders,
    weightRows: weightRows.sort((a, b) => a.weightKg - b.weightKg),
    extraRow,
    error: null,
  };
}

/**
 * Accessible native <dialog> wrapper following modern-web-guidance:
 * - Uses showModal() for top-layer + inert backdrop + Esc handling
 * - Supports pointerdown/pointerup light-dismiss fallback for browsers without closedby="any"
 */
function NativeDialog({
  open,
  onClose,
  labelledBy,
  className = '',
  closeOnBackdrop = true,
  children,
}) {
  const dialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    onClose?.();
  };

  const handleCancel = (e) => {
    e.preventDefault();
    onClose?.();
  };

  const isOutsideDialog = (e) => {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className={`sra-dialog ${className}`.trim()}
      aria-labelledby={labelledBy}
      closedby={closeOnBackdrop ? 'any' : 'closerequest'}
      onClose={handleClose}
      onCancel={handleCancel}
      onPointerDown={(e) => {
        pressedOutsideRef.current = closeOnBackdrop && isOutsideDialog(e);
      }}
      onPointerUp={(e) => {
        if (closeOnBackdrop && pressedOutsideRef.current && isOutsideDialog(e)) {
          onClose?.();
        }
        pressedOutsideRef.current = false;
      }}
    >
      {open ? children : null}
    </dialog>
  );
}

export default function ShippingRatesManager({ loading = false }) {
  const exchangeRates = useCountryCurrency((s) => s.exchangeRates);
  const initCountryCurrency = useCountryCurrency((s) => s.initCountryCurrency);

  const [partners, setPartners] = useState(() => getDefaultShippingPartners());
  const [activePartnerId, setActivePartnerId] = useState(() => getDefaultShippingPartners()[0]?.id || '');
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  const [isSaving, setIsSaving] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState('saved'); // 'saved' | 'unsaved' | 'saving' | 'error'
  const [lastSavedTime, setLastSavedTime] = useState(null);
  const [notice, setNotice] = useState({ type: '', message: '' });

  // Auto-save lifecycle refs
  const isInitializedRef = useRef(false);
  const isSavingRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const lastSavedHashRef = useRef('');
  const debounceTimerRef = useRef(null);
  const latestPartnersRef = useRef(partners);
  latestPartnersRef.current = partners;

  // Grid & tab refs
  const tabRefs = useRef(new Map());
  const weightGridBodyRef = useRef(null);
  const sheetScrollerRef = useRef(null);

  // Custom Weight Row input
  const [newWeightInput, setNewWeightInput] = useState('');

  // Bulk Manipulation Toolbar state
  const [bulkScope, setBulkScope] = useState('all'); // 'all' | zone.id
  const [bulkMode, setBulkMode] = useState('percent'); // 'percent' | 'flat'
  const [bulkAmount, setBulkAmount] = useState('10');
  const [bulkIncludeExtra, setBulkIncludeExtra] = useState(true);
  const [bulkFeedback, setBulkFeedback] = useState('');

  // Quote Simulator state
  const [simCountryCode, setSimCountryCode] = useState('AE');
  const [simWeightKg, setSimWeightKg] = useState('1.2');

  // Modals state
  const [showAddPartnerModal, setShowAddPartnerModal] = useState(false);
  const [newPartnerForm, setNewPartnerForm] = useState({
    name: '',
    transitEstimate: '5-7 Business Days',
    markupPercent: '0',
    template: 'default', // 'default' | 'copy_active' | 'empty'
  });

  const [countryPickerZoneId, setCountryPickerZoneId] = useState(null);
  const [countrySearch, setCountrySearch] = useState('');
  const [pickerDraftCodes, setPickerDraftCodes] = useState(() => new Set());

  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvRawText, setCsvRawText] = useState('');
  const [csvCreateMissingZones, setCsvCreateMissingZones] = useState(true);
  const [csvOnlyNonZero, setCsvOnlyNonZero] = useState(true);

  const [confirmState, setConfirmState] = useState(null);
  // { title, message, confirmLabel, onConfirm }

  const uid = useId();

  // Load shipping rates + exchange rates on mount
  useEffect(() => {
    let mounted = true;
    initCountryCurrency?.();

    async function loadRates() {
      try {
        const res = await fetch('/api/shipping-rates', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const loaded = Array.isArray(data?.partners) && data.partners.length > 0
            ? normalizeShippingPartners(data.partners)
            : getDefaultShippingPartners();

          if (mounted) {
            setPartners(loaded);
            setActivePartnerId((prev) =>
              loaded.some((p) => p.id === prev) ? prev : (loaded[0]?.id || '')
            );
            latestPartnersRef.current = loaded;
            lastSavedHashRef.current = serializePartnersForDiff(loaded);
          }
        } else {
          const fallback = getDefaultShippingPartners();
          if (mounted) {
            lastSavedHashRef.current = serializePartnersForDiff(fallback);
          }
        }
      } catch (err) {
        console.warn('[ShippingRatesManager] Initial load fallback:', err);
        if (mounted) {
          const fallback = getDefaultShippingPartners();
          lastSavedHashRef.current = serializePartnersForDiff(fallback);
        }
      } finally {
        if (mounted) {
          setIsInitialLoading(false);
          setTimeout(() => {
            isInitializedRef.current = true;
            setAutoSaveStatus('saved');
          }, 250);
        }
      }
    }

    loadRates();
    return () => {
      mounted = false;
    };
  }, [initCountryCurrency]);

  const activePartner = useMemo(
    () => partners.find((p) => p.id === activePartnerId) || partners[0] || null,
    [partners, activePartnerId]
  );

  // Execute Save to POST /api/admin/shipping-rates
  const executeSave = useCallback(async (partnersToSave = latestPartnersRef.current, isAuto = false) => {
    if (!Array.isArray(partnersToSave) || partnersToSave.length === 0) return;

    const validation = validateShippingPartnersPayload(partnersToSave);
    if (!validation.ok) {
      if (!isAuto) {
        setAutoSaveStatus('error');
        setNotice({ type: 'error', message: validation.error });
      }
      return;
    }

    const currentHash = serializePartnersForDiff(validation.partners);
    if (currentHash === lastSavedHashRef.current) {
      setAutoSaveStatus('saved');
      return;
    }

    if (isSavingRef.current) {
      pendingSaveRef.current = true;
      return;
    }

    isSavingRef.current = true;
    setAutoSaveStatus('saving');
    if (!isAuto) {
      setIsSaving(true);
      setNotice({ type: '', message: '' });
    }

    try {
      const session = (await supabase?.auth?.getSession())?.data?.session;
      const token = session?.access_token || '';

      const res = await fetch('/api/admin/shipping-rates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'save_shipping_rates',
          partners: validation.partners,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to save shipping rates.');
      }

      const savedPartners = Array.isArray(data.partners)
        ? normalizeShippingPartners(data.partners)
        : validation.partners;

      lastSavedHashRef.current = serializePartnersForDiff(savedPartners);
      setAutoSaveStatus('saved');
      setLastSavedTime(new Date());

      // Keep Zustand store hydrated if checkout-ui exposes setShippingPartners
      useCountryCurrency.getState?.()?.setShippingPartners?.(savedPartners);

      if (!isAuto) {
        setNotice({ type: 'success', message: 'International shipping rates saved to database.' });
        setTimeout(() => setNotice((n) => (n.type === 'success' ? { type: '', message: '' } : n)), 4000);
      }
    } catch (err) {
      console.error('[ShippingRatesManager] Save error:', err);
      setAutoSaveStatus('error');
      setNotice({ type: 'error', message: err.message || 'Failed to save shipping rates.' });
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        executeSave(latestPartnersRef.current, true);
      }
    }
  }, []);

  // Debounced auto-save watcher
  useEffect(() => {
    if (!isInitializedRef.current) return;

    const currentHash = serializePartnersForDiff(partners);
    if (currentHash === lastSavedHashRef.current) {
      setAutoSaveStatus('saved');
      return;
    }

    setAutoSaveStatus('unsaved');

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Only auto-save when payload is structurally valid (don't error mid-typing)
    const validation = validateShippingPartnersPayload(partners);
    if (!validation.ok) {
      return;
    }

    debounceTimerRef.current = setTimeout(() => {
      executeSave(latestPartnersRef.current, true);
    }, 1000);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [partners, executeSave]);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (autoSaveStatus === 'unsaved' || autoSaveStatus === 'saving') {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [autoSaveStatus]);

  // Translate vertical mouse-wheel scrolling inside the wide matrix into horizontal scroll
  const hasActiveSheet = !loading && !isInitialLoading && Boolean(activePartner);
  useEffect(() => {
    const el = sheetScrollerRef.current;
    if (!el) return;

    const handleWheel = (e) => {
      const maxScrollLeft = el.scrollWidth - el.clientWidth;
      if (maxScrollLeft <= 1 || e.ctrlKey || e.metaKey) return;
      if (e.deltaY === 0 || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;

      let delta = e.deltaY;
      if (e.deltaMode === 1) delta *= 20;
      else if (e.deltaMode === 2) delta *= el.clientWidth * 0.85;

      const atStart = el.scrollLeft <= 0;
      const atEnd = el.scrollLeft >= maxScrollLeft - 1;
      if ((delta < 0 && atStart) || (delta > 0 && atEnd)) return;

      e.preventDefault();
      el.scrollLeft = Math.max(0, Math.min(maxScrollLeft, el.scrollLeft + delta));
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [hasActiveSheet]);

  const handleManualSave = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    executeSave(latestPartnersRef.current, false);
  };

  // Helper to update the currently active partner immutably
  const updateActivePartner = useCallback(
    (updater) => {
      setPartners((prev) =>
        prev.map((p) => (p.id === (activePartner?.id || activePartnerId) ? updater(p) : p))
      );
    },
    [activePartner?.id, activePartnerId]
  );

  // Partner Tab Keyboard Navigation (ArrowLeft / ArrowRight / Home / End)
  const handleTabListKeyDown = (e) => {
    if (!partners.length) return;
    const currentIdx = partners.findIndex((p) => p.id === activePartner?.id);
    let nextIdx = -1;

    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % partners.length;
    else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + partners.length) % partners.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = partners.length - 1;

    if (nextIdx >= 0) {
      e.preventDefault();
      const nextPartner = partners[nextIdx];
      setActivePartnerId(nextPartner.id);
      const tabEl = tabRefs.current.get(nextPartner.id);
      tabEl?.focus();
      tabEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  // Partner Management Handlers
  const handleAddPartnerSubmit = (e) => {
    e.preventDefault();
    const cleanName = newPartnerForm.name.trim();
    if (!cleanName) return;

    const baseSlug = slugifyPartnerName(cleanName);
    let slug = baseSlug;
    let suffix = 2;
    const existingSlugs = new Set(partners.map((p) => p.slug));
    while (existingSlugs.has(slug)) {
      slug = `${baseSlug}-${suffix++}`;
    }

    const newId = `partner-${slug}-${Date.now().toString(36)}`;
    const markupNum = Number(newPartnerForm.markupPercent);
    const markupPercent = Number.isFinite(markupNum) ? markupNum : 0;

    let weightSlabs = [...DEFAULT_WEIGHT_SLABS];
    let zones = [];

    if (newPartnerForm.template === 'copy_active' && activePartner) {
      weightSlabs = [...(activePartner.weightSlabs || DEFAULT_WEIGHT_SLABS)];
      zones = (activePartner.zones || []).map((z, idx) => {
        const emptyRates = {};
        for (const w of weightSlabs) {
          emptyRates[formatWeightSlabKey(w)] = 0;
        }
        return {
          id: `${newId}-zone-${idx + 1}`,
          zoneKey: z.zoneKey,
          zoneLabel: z.zoneLabel || z.zoneKey,
          extraPerKgInr: 0,
          sortOrder: idx + 1,
          countries: [...(z.countries || [])],
          rates: emptyRates,
        };
      });
    } else if (newPartnerForm.template === 'empty') {
      const emptyRates = {};
      for (const w of weightSlabs) {
        emptyRates[formatWeightSlabKey(w)] = 0;
      }
      zones = [
        {
          id: `${newId}-zone-1`,
          zoneKey: 'Zone 1',
          zoneLabel: 'Zone 1',
          extraPerKgInr: 0,
          sortOrder: 1,
          countries: [],
          rates: emptyRates,
        },
      ];
    } else {
      zones = [1, 2, 3, 4, 5].map((num) => {
        const emptyRates = {};
        for (const w of weightSlabs) {
          emptyRates[formatWeightSlabKey(w)] = 0;
        }
        return {
          id: `${newId}-zone-${num}`,
          zoneKey: `Zone ${num}`,
          zoneLabel: `Zone ${num}`,
          extraPerKgInr: 0,
          sortOrder: num,
          countries: [],
          rates: emptyRates,
        };
      });
    }

    const created = {
      id: newId,
      slug,
      name: cleanName,
      transitEstimate: newPartnerForm.transitEstimate.trim() || '5-7 Business Days',
      markupPercent,
      enabled: true,
      sortOrder: partners.length + 1,
      weightSlabs,
      zones,
    };

    setPartners((prev) => [...prev, created]);
    setActivePartnerId(newId);
    setShowAddPartnerModal(false);
    setNewPartnerForm({
      name: '',
      transitEstimate: '5-7 Business Days',
      markupPercent: '0',
      template: 'default',
    });
  };

  const requestDeletePartner = () => {
    if (!activePartner || partners.length <= 1) return;
    setConfirmState({
      title: `Delete "${activePartner.name}"?`,
      message: `This will permanently remove ${activePartner.name} and all its zone mappings and rate slabs.`,
      confirmLabel: 'Delete Partner',
      onConfirm: () => {
        const remaining = partners.filter((p) => p.id !== activePartner.id);
        setPartners(remaining);
        setActivePartnerId(remaining[0]?.id || '');
        setConfirmState(null);
      },
    });
  };

  const requestResetDefaults = () => {
    setConfirmState({
      title: 'Reset to Default Shipping Rates?',
      message: 'This restores the initial Aramex (Zones 1–13) and Partner 2 seed matrices. Unsaved edits will be replaced.',
      confirmLabel: 'Reset Defaults',
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const session = (await supabase?.auth?.getSession())?.data?.session;
          const token = session?.access_token || '';
          const res = await fetch('/api/admin/shipping-rates', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ action: 'reset_default_shipping_rates' }),
          });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.partners)) {
              const normalized = normalizeShippingPartners(data.partners);
              setPartners(normalized);
              setActivePartnerId(normalized[0]?.id || '');
              lastSavedHashRef.current = serializePartnersForDiff(normalized);
              setAutoSaveStatus('saved');
              setNotice({ type: 'success', message: 'Reset to default Aramex & Partner 2 shipping rates.' });
              return;
            }
          }
        } catch (err) {
          console.warn('Reset endpoint fallback:', err);
        }
        const defaults = getDefaultShippingPartners();
        setPartners(defaults);
        setActivePartnerId(defaults[0]?.id || '');
      },
    });
  };

  // Zone Handlers
  const handleAddZone = () => {
    if (!activePartner) return;
    updateActivePartner((p) => {
      const existingKeys = new Set((p.zones || []).map((z) => z.zoneKey.toLowerCase()));
      let n = (p.zones || []).length + 1;
      while (existingKeys.has(`zone ${n}`)) n++;
      const zoneKey = `Zone ${n}`;
      const emptyRates = {};
      for (const w of p.weightSlabs || DEFAULT_WEIGHT_SLABS) {
        emptyRates[formatWeightSlabKey(w)] = 0;
      }
      const newZone = {
        id: `${p.id}-zone-${Date.now().toString(36)}`,
        zoneKey,
        zoneLabel: zoneKey,
        extraPerKgInr: 0,
        sortOrder: (p.zones || []).length + 1,
        countries: [],
        rates: emptyRates,
      };
      return { ...p, zones: [...(p.zones || []), newZone] };
    });
  };

  const handleRenameZone = (zoneId, nextName) => {
    updateActivePartner((p) => ({
      ...p,
      zones: (p.zones || []).map((z) =>
        z.id === zoneId ? { ...z, zoneKey: nextName, zoneLabel: nextName } : z
      ),
    }));
  };

  const handleDeleteZone = (zone) => {
    if (!activePartner || (activePartner.zones || []).length <= 1) return;
    const hasData =
      (zone.countries || []).length > 0 ||
      Number(zone.extraPerKgInr) > 0 ||
      Object.values(zone.rates || {}).some((v) => Number(v) > 0);

    const doDelete = () => {
      updateActivePartner((p) => ({
        ...p,
        zones: (p.zones || []).filter((z) => z.id !== zone.id),
      }));
      if (bulkScope === zone.id) setBulkScope('all');
    };

    if (!hasData) {
      doDelete();
      return;
    }

    setConfirmState({
      title: `Delete "${zone.zoneKey}"?`,
      message: `This zone has ${zone.countries?.length || 0} mapped countries. Deleting it removes those mappings and rates for ${activePartner.name}.`,
      confirmLabel: 'Delete Zone',
      onConfirm: () => {
        doDelete();
        setConfirmState(null);
      },
    });
  };

  const handleRemoveCountryFromZone = (zoneId, countryCode) => {
    updateActivePartner((p) => ({
      ...p,
      zones: (p.zones || []).map((z) =>
        z.id === zoneId
          ? { ...z, countries: (z.countries || []).filter((c) => c.code !== countryCode) }
          : z
      ),
    }));
  };

  // Country Picker Modal Handlers
  const openCountryPicker = (zone) => {
    setCountryPickerZoneId(zone.id);
    setCountrySearch('');
    setPickerDraftCodes(new Set((zone.countries || []).map((c) => c.code.toUpperCase())));
  };

  const pickerZone = useMemo(
    () => activePartner?.zones?.find((z) => z.id === countryPickerZoneId) || null,
    [activePartner, countryPickerZoneId]
  );

  const otherZoneCountryMap = useMemo(() => {
    const map = new Map();
    if (!activePartner) return map;
    for (const z of activePartner.zones || []) {
      if (z.id === countryPickerZoneId) continue;
      for (const c of z.countries || []) {
        map.set(String(c.code || '').toUpperCase(), z.zoneKey);
      }
    }
    return map;
  }, [activePartner, countryPickerZoneId]);

  const filteredInternationalCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return INTERNATIONAL_COUNTRIES;
    return INTERNATIONAL_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.currency.toLowerCase().includes(q)
    );
  }, [countrySearch]);

  const isSearchingIndia = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    return q === 'in' || q === 'ind' || q.includes('india');
  }, [countrySearch]);

  const handleApplyCountryPicker = () => {
    if (!pickerZone) return;
    const selectedCountries = Array.from(pickerDraftCodes)
      .filter((code) => code !== 'IN' && !otherZoneCountryMap.has(code))
      .map((code) => {
        const meta = COUNTRY_META_BY_CODE.get(code);
        return {
          code,
          name: meta?.name || code,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    updateActivePartner((p) => ({
      ...p,
      zones: (p.zones || []).map((z) =>
        z.id === pickerZone.id ? { ...z, countries: selectedCountries } : z
      ),
    }));
    setCountryPickerZoneId(null);
  };

  // Weight Slab Handlers
  const handleAddWeightSlab = (weightVal) => {
    if (!activePartner) return;
    const num = Number(weightVal);
    if (!Number.isFinite(num) || num <= 0) {
      setNotice({ type: 'error', message: 'Enter a valid weight greater than 0 kg (e.g. 6, 7.5, 10).' });
      return;
    }
    const rounded = Math.round(num * 1000) / 1000;
    const key = formatWeightSlabKey(rounded);
    const existing = activePartner.weightSlabs || [];
    if (existing.some((w) => formatWeightSlabKey(w) === key)) {
      setNotice({ type: 'error', message: `Weight slab ${key} kg already exists for ${activePartner.name}.` });
      return;
    }

    updateActivePartner((p) => {
      const nextSlabs = [...(p.weightSlabs || []), rounded].sort((a, b) => a - b);
      const nextZones = (p.zones || []).map((z) => ({
        ...z,
        rates: {
          ...(z.rates || {}),
          [key]: 0,
        },
      }));
      return { ...p, weightSlabs: nextSlabs, zones: nextZones };
    });
    setNewWeightInput('');
  };

  const handleRemoveWeightSlab = (weightVal) => {
    if (!activePartner || (activePartner.weightSlabs || []).length <= 1) return;
    const key = formatWeightSlabKey(weightVal);
    updateActivePartner((p) => {
      const nextSlabs = (p.weightSlabs || []).filter((w) => formatWeightSlabKey(w) !== key);
      const nextZones = (p.zones || []).map((z) => {
        const nextRates = { ...(z.rates || {}) };
        delete nextRates[key];
        return { ...z, rates: nextRates };
      });
      return { ...p, weightSlabs: nextSlabs, zones: nextZones };
    });
  };

  const handleCellRateChange = (zoneId, weightKey, rawValue) => {
    const sanitized = sanitizeDecimalInput(rawValue);
    const num = sanitized === '' ? 0 : Number(sanitized);
    const safeRate = Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;

    updateActivePartner((p) => ({
      ...p,
      zones: (p.zones || []).map((z) =>
        z.id === zoneId
          ? { ...z, rates: { ...(z.rates || {}), [weightKey]: safeRate } }
          : z
      ),
    }));
  };

  const handleExtraPerKgChange = (zoneId, rawValue) => {
    const sanitized = sanitizeDecimalInput(rawValue);
    const num = sanitized === '' ? 0 : Number(sanitized);
    const safeRate = Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;

    updateActivePartner((p) => ({
      ...p,
      zones: (p.zones || []).map((z) =>
        z.id === zoneId ? { ...z, extraPerKgInr: safeRate } : z
      ),
    }));
  };

  // Spreadsheet Keyboard Navigation across weight rows + Extra/kg row
  const handleGridKeyDown = (e, rIdx, cIdx) => {
    if (e.nativeEvent?.isComposing) return;
    const totalRows = (activePartner?.weightSlabs?.length || 0) + 1; // +1 for Extra/kg row
    const totalCols = activePartner?.zones?.length || 0;
    if (!totalCols) return;

    let nextR = rIdx;
    let nextC = cIdx;
    let shouldMove = false;

    if (e.key === 'ArrowUp' && rIdx > 0) {
      nextR = rIdx - 1;
      shouldMove = true;
    } else if ((e.key === 'ArrowDown' || e.key === 'Enter') && rIdx < totalRows - 1) {
      nextR = rIdx + 1;
      shouldMove = true;
    } else if (e.key === 'ArrowLeft') {
      const el = e.currentTarget;
      if (el.selectionStart === 0 && el.selectionEnd === 0 && cIdx > 0) {
        nextC = cIdx - 1;
        shouldMove = true;
      }
    } else if (e.key === 'ArrowRight') {
      const el = e.currentTarget;
      if (el.selectionStart === el.value.length && el.selectionEnd === el.value.length && cIdx < totalCols - 1) {
        nextC = cIdx + 1;
        shouldMove = true;
      }
    }

    if (shouldMove) {
      e.preventDefault();
      const target = weightGridBodyRef.current?.querySelector(
        `[data-grid-row="${nextR}"][data-grid-col="${nextC}"]`
      );
      if (target) {
        target.focus();
        target.select();
      }
    }
  };

  // Multi-cell TSV/CSV Paste directly into a spreadsheet cell
  const handleGridPaste = (e, startRow, startCol) => {
    const pasted = e.clipboardData?.getData('text') || '';
    if (!pasted.includes('\t') && !pasted.includes('\n')) return;
    if (!activePartner) return;

    e.preventDefault();
    const lines = pasted
      .split(/\r?\n/)
      .filter((l) => l.length > 0);
    const delimiter = lines[0]?.includes('\t') ? '\t' : ',';
    const gridRows = lines.map((l) => splitDelimitedLine(l, delimiter));

    const slabs = activePartner.weightSlabs || [];
    const zones = activePartner.zones || [];

    updateActivePartner((p) => {
      const updatedZones = (p.zones || []).map((z) => ({
        ...z,
        rates: { ...(z.rates || {}) },
      }));

      gridRows.forEach((rowVals, rOffset) => {
        const targetRow = startRow + rOffset;
        if (targetRow > slabs.length) return;

        rowVals.forEach((cellVal, cOffset) => {
          const targetCol = startCol + cOffset;
          if (targetCol >= zones.length) return;
          const numericRate = parseNumericRateCell(cellVal);

          if (targetRow === slabs.length) {
            updatedZones[targetCol].extraPerKgInr = numericRate;
          } else {
            const wKey = formatWeightSlabKey(slabs[targetRow]);
            updatedZones[targetCol].rates[wKey] = numericRate;
          }
        });
      });

      return { ...p, zones: updatedZones };
    });
  };

  // Bulk Rate Manipulation
  const handleApplyBulkAdjustment = () => {
    if (!activePartner) return;
    const val = Number(bulkAmount);
    if (!Number.isFinite(val) || val === 0) return;

    let adjustedCells = 0;
    updateActivePartner((p) => ({
      ...p,
      zones: (p.zones || []).map((z) => {
        if (bulkScope !== 'all' && z.id !== bulkScope) return z;
        const nextRates = { ...(z.rates || {}) };
        for (const [k, rate] of Object.entries(nextRates)) {
          const num = Number(rate);
          if (num > 0) {
            const nextVal =
              bulkMode === 'percent'
                ? Math.round(num * (1 + val / 100))
                : Math.round(num + val);
            nextRates[k] = Math.max(1, nextVal);
            adjustedCells++;
          }
        }
        let nextExtra = Number(z.extraPerKgInr) || 0;
        if (bulkIncludeExtra && nextExtra > 0) {
          const computedExtra =
            bulkMode === 'percent'
              ? Math.round(nextExtra * (1 + val / 100))
              : Math.round(nextExtra + val);
          nextExtra = Math.max(1, computedExtra);
          adjustedCells++;
        }
        return { ...z, rates: nextRates, extraPerKgInr: nextExtra };
      }),
    }));

    const scopeLabel =
      bulkScope === 'all'
        ? 'all zones'
        : activePartner.zones?.find((z) => z.id === bulkScope)?.zoneKey || 'zone';
    const sign = val > 0 ? '+' : '';
    const unitLabel = bulkMode === 'percent' ? `${sign}${val}%` : `${sign}₹${val}`;
    setBulkFeedback(`Adjusted ${adjustedCells} quoted cells in ${scopeLabel} (${unitLabel})`);
    setTimeout(() => setBulkFeedback(''), 4000);
  };

  // CSV / Excel Import Preview & Apply
  const csvPreview = useMemo(() => {
    if (!csvRawText.trim()) return null;
    return parseSpreadsheetImport(csvRawText, activePartner?.zones || []);
  }, [csvRawText, activePartner?.zones]);

  const handleApplyCsvImport = () => {
    if (!activePartner || !csvPreview || csvPreview.error) return;

    updateActivePartner((p) => {
      const nextZones = (p.zones || []).map((z) => ({
        ...z,
        rates: { ...(z.rates || {}) },
      }));

      const zoneIndexByHeader = csvPreview.zoneHeaders.map((header) => {
        const lower = header.toLowerCase();
        const existingIdx = nextZones.findIndex(
          (z) => z.zoneKey.toLowerCase() === lower || z.zoneLabel.toLowerCase() === lower
        );
        if (existingIdx >= 0) return existingIdx;
        if (!csvCreateMissingZones) return -1;

        const emptyRates = {};
        for (const w of p.weightSlabs || DEFAULT_WEIGHT_SLABS) {
          emptyRates[formatWeightSlabKey(w)] = 0;
        }
        nextZones.push({
          id: `${p.id}-zone-${Date.now().toString(36)}-${nextZones.length + 1}`,
          zoneKey: header,
          zoneLabel: header,
          extraPerKgInr: 0,
          sortOrder: nextZones.length + 1,
          countries: [],
          rates: emptyRates,
        });
        return nextZones.length - 1;
      });

      const slabSet = new Set(p.weightSlabs || []);
      for (const row of csvPreview.weightRows) {
        slabSet.add(row.weightKg);
        const wKey = formatWeightSlabKey(row.weightKg);
        row.values.forEach((rateVal, colIdx) => {
          const zIdx = zoneIndexByHeader[colIdx];
          if (zIdx < 0) return;
          if (csvOnlyNonZero && rateVal <= 0) return;
          nextZones[zIdx].rates[wKey] = rateVal;
        });
      }

      if (csvPreview.extraRow) {
        csvPreview.extraRow.forEach((extraVal, colIdx) => {
          const zIdx = zoneIndexByHeader[colIdx];
          if (zIdx < 0) return;
          if (csvOnlyNonZero && extraVal <= 0) return;
          nextZones[zIdx].extraPerKgInr = extraVal;
        });
      }

      const nextSlabs = Array.from(slabSet).sort((a, b) => a - b);
      for (const z of nextZones) {
        for (const w of nextSlabs) {
          const wk = formatWeightSlabKey(w);
          if (z.rates[wk] === undefined) z.rates[wk] = 0;
        }
      }

      return { ...p, weightSlabs: nextSlabs, zones: nextZones };
    });

    setShowCsvModal(false);
    setCsvRawText('');
    setNotice({ type: 'success', message: `Imported rates into ${activePartner.name}.` });
  };

  // Live International Quote Simulator calculation
  const simulatorResult = useMemo(() => {
    const weightNum = Math.max(0.01, Number(simWeightKg) || 0.5);
    const totalGrams = Math.round(weightNum * 1000);
    const countryMeta = COUNTRY_META_BY_CODE.get(simCountryCode) || INTERNATIONAL_COUNTRIES[0];
    const resolution = calculateInternationalShippingQuotes({
      countryCode: simCountryCode,
      countryName: countryMeta?.name || simCountryCode,
      totalGrams,
      partners,
    });
    const weights = computeBilledWeights(totalGrams);
    return {
      countryMeta,
      weights,
      resolution,
    };
  }, [simCountryCode, simWeightKg, partners]);

  if (loading || isInitialLoading) {
    return (
      <AdminLoadingScreen
        title="Loading International Shipping Rates..."
        subtitle="Fetching courier partner zone matrices, weight slabs, and markup rules…"
      />
    );
  }

  const activeZones = activePartner?.zones || [];
  const activeSlabs = activePartner?.weightSlabs || DEFAULT_WEIGHT_SLABS;
  const maxSlabKg = activeSlabs[activeSlabs.length - 1] || 5;
  const activeMappedCount = activeZones.reduce((acc, z) => acc + (z.countries?.length || 0), 0);

  return (
    <div className="sra-container">
      {/* 1. Header */}
      <header className="sra-header">
        <div className="sra-header-info">
          <h1 className="sra-title">
            <Globe size={20} className="sra-title-icon" /> International Shipping Rates
          </h1>
          <p className="sra-subtitle">
            Configure multi-partner zone mappings, 0.5 kg weight slabs, extra-per-kg overages, and markup buffers. Domestic India (IN) shipping remains in Country Pricing.
          </p>
        </div>

        <div className="sra-header-actions">
          <div
            className={`sra-autosave-indicator sra-autosave-${autoSaveStatus}`}
            role="status"
            aria-live="polite"
          >
            {autoSaveStatus === 'saving' && (
              <>
                <Loader2 size={13} className="sra-spin" />
                <span>Saving...</span>
              </>
            )}
            {autoSaveStatus === 'unsaved' && (
              <>
                <span className="sra-autosave-dot" />
                <span>Unsaved changes</span>
              </>
            )}
            {autoSaveStatus === 'saved' && (
              <>
                <CheckCircle2 size={13} />
                <span>{lastSavedTime ? 'Saved' : 'Auto-save active'}</span>
              </>
            )}
            {autoSaveStatus === 'error' && (
              <>
                <AlertCircle size={13} />
                <span>Save failed</span>
              </>
            )}
          </div>

          <button
            type="button"
            className="sra-btn sra-btn-secondary"
            onClick={requestResetDefaults}
            title="Restore default Aramex & Partner 2 rate sheets"
          >
            <RotateCcw size={14} />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            className={`sra-btn ${
              autoSaveStatus === 'unsaved' || autoSaveStatus === 'error'
                ? 'sra-btn-primary'
                : 'sra-btn-secondary'
            }`}
            onClick={handleManualSave}
            disabled={isSaving}
          >
            {isSaving ? (
              <>
                <Loader2 size={14} className="sra-spin" />
                <span>Saving...</span>
              </>
            ) : autoSaveStatus === 'saved' ? (
              <>
                <Check size={14} />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Check size={14} />
                <span>Save Changes</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Status Notice */}
      {notice.message && (
        <div
          className={`sra-notice ${notice.type === 'error' ? 'sra-notice-error' : 'sra-notice-success'}`}
          role={notice.type === 'error' ? 'alert' : 'status'}
        >
          <span className="sra-notice-content">
            {notice.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            <span>{notice.message}</span>
          </span>
          <button
            type="button"
            className="sra-notice-close"
            onClick={() => setNotice({ type: '', message: '' })}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* 2. Partner Switcher Bar */}
      <div className="sra-partner-bar">
        <div
          role="tablist"
          aria-label="Logistics shipping partners"
          className="sra-partner-tablist"
          onKeyDown={handleTabListKeyDown}
        >
          {partners.map((partner) => {
            const isSelected = partner.id === activePartner?.id;
            const mappedCount = (partner.zones || []).reduce(
              (acc, z) => acc + (z.countries?.length || 0),
              0
            );
            const markupVal = Number(partner.markupPercent) || 0;
            return (
              <button
                key={partner.id}
                ref={(el) => {
                  if (el) tabRefs.current.set(partner.id, el);
                  else tabRefs.current.delete(partner.id);
                }}
                type="button"
                role="tab"
                id={`${uid}-tab-${partner.id}`}
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                className="sra-partner-tab"
                onClick={() => {
                  setActivePartnerId(partner.id);
                  setBulkScope('all');
                }}
              >
                <span
                  className={`sra-tab-status-dot ${partner.enabled !== false ? 'is-active' : 'is-disabled'}`}
                  aria-hidden="true"
                />
                <span>{partner.name || 'Unnamed Partner'}</span>
                <span className="sra-tab-count" title={`${mappedCount} countries mapped`}>
                  {mappedCount}
                </span>
                {markupVal !== 0 && (
                  <span className="sra-tab-markup-badge">
                    {markupVal > 0 ? `+${markupVal}%` : `${markupVal}%`}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="sra-partner-bar-actions">
          <button
            type="button"
            className="sra-btn sra-btn-primary sra-btn-sm"
            onClick={() => setShowAddPartnerModal(true)}
          >
            <Plus size={14} />
            <span>Add Partner</span>
          </button>
        </div>
      </div>

      {/* 3. Active Partner Tab Panel */}
      {activePartner && (
        <div
          role="tabpanel"
          aria-labelledby={`${uid}-tab-${activePartner.id}`}
          className="sra-sheet-card"
        >
          {/* Partner Settings Strip */}
          <div className="sra-settings-strip">
            <div className="sra-settings-fields">
              <div className="sra-field">
                <label htmlFor={`${uid}-partner-name`} className="sra-label">
                  Partner Name
                </label>
                <input
                  id={`${uid}-partner-name`}
                  type="text"
                  className="sra-input"
                  value={activePartner.name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    updateActivePartner((p) => ({
                      ...p,
                      name: nextName,
                      slug: nextName.trim() ? slugifyPartnerName(nextName) : p.slug,
                    }));
                  }}
                  placeholder="e.g. Aramex"
                />
              </div>

              <div className="sra-field">
                <label htmlFor={`${uid}-partner-transit`} className="sra-label">
                  Transit Estimate
                </label>
                <input
                  id={`${uid}-partner-transit`}
                  type="text"
                  className="sra-input"
                  value={activePartner.transitEstimate || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateActivePartner((p) => ({ ...p, transitEstimate: val }));
                  }}
                  placeholder="5-7 Business Days"
                />
              </div>

              <div className="sra-field">
                <label htmlFor={`${uid}-partner-markup`} className="sra-label">
                  Price Manipulation / Markup
                </label>
                <div className="sra-input-suffix-wrap">
                  <input
                    id={`${uid}-partner-markup`}
                    type="number"
                    className="sra-input"
                    value={activePartner.markupPercent ?? 0}
                    onChange={(e) => {
                      const num = parseFloat(e.target.value);
                      updateActivePartner((p) => ({
                        ...p,
                        markupPercent: Number.isFinite(num) ? num : 0,
                      }));
                    }}
                    step="0.5"
                    min="-90"
                    max="1000"
                  />
                  <span className="sra-input-suffix">%</span>
                </div>
              </div>
            </div>

            <div className="sra-settings-controls">
              <div className="sra-switch-wrap">
                <button
                  type="button"
                  role="switch"
                  aria-checked={activePartner.enabled !== false}
                  className={`sra-switch ${activePartner.enabled !== false ? 'active' : ''}`}
                  onClick={() =>
                    updateActivePartner((p) => ({ ...p, enabled: !(p.enabled !== false) }))
                  }
                  aria-label={`Toggle ${activePartner.name} active status`}
                >
                  <span className="sra-switch-thumb" />
                </button>
                <span className={`sra-switch-label ${activePartner.enabled !== false ? 'active' : ''}`}>
                  {activePartner.enabled !== false ? 'Active' : 'Disabled'}
                </span>
              </div>

              <button
                type="button"
                className="sra-btn sra-btn-danger-ghost sra-btn-sm"
                onClick={requestDeletePartner}
                disabled={partners.length <= 1}
                title={
                  partners.length <= 1
                    ? 'At least one logistics partner is required'
                    : `Delete ${activePartner.name}`
                }
              >
                <Trash2 size={13} />
                <span>Delete Partner</span>
              </button>
            </div>
          </div>

          {/* Matrix Actions & Bulk Rate Manipulation Toolbar */}
          <div className="sra-toolbar">
            <div className="sra-toolbar-group">
              <button
                type="button"
                className="sra-btn sra-btn-secondary sra-btn-sm"
                onClick={handleAddZone}
              >
                <Plus size={13} />
                <span>Add Zone</span>
              </button>

              <button
                type="button"
                className="sra-btn sra-btn-secondary sra-btn-sm"
                onClick={() => setShowCsvModal(true)}
              >
                <FileSpreadsheet size={13} />
                <span>Import CSV / Excel</span>
              </button>
            </div>

            <div className="sra-toolbar-group">
              <span className="sra-toolbar-label">
                <SlidersHorizontal size={13} /> Bulk Adjust:
              </span>
              <div className="sra-bulk-bar">
                <select
                  className="sra-select-sm"
                  value={bulkScope}
                  onChange={(e) => setBulkScope(e.target.value)}
                  aria-label="Bulk adjustment target zone"
                >
                  <option value="all">All Zones</option>
                  {activeZones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.zoneKey}
                    </option>
                  ))}
                </select>

                <select
                  className="sra-select-sm"
                  value={bulkMode}
                  onChange={(e) => setBulkMode(e.target.value)}
                  aria-label="Bulk adjustment type"
                >
                  <option value="percent">% Adjust</option>
                  <option value="flat">₹ Flat</option>
                </select>

                <input
                  type="number"
                  className="sra-input sra-input-sm"
                  style={{ width: '74px', textAlign: 'right' }}
                  value={bulkAmount}
                  onChange={(e) => setBulkAmount(e.target.value)}
                  aria-label="Bulk adjustment value"
                  placeholder="10"
                />

                <label className="sra-bulk-checkbox">
                  <input
                    type="checkbox"
                    checked={bulkIncludeExtra}
                    onChange={(e) => setBulkIncludeExtra(e.target.checked)}
                  />
                  <span>+Extra/kg</span>
                </label>

                <button
                  type="button"
                  className="sra-btn sra-btn-primary sra-btn-sm"
                  onClick={handleApplyBulkAdjustment}
                >
                  Apply
                </button>
              </div>
              {bulkFeedback && <span className="sra-bulk-feedback">{bulkFeedback}</span>}
            </div>
          </div>

          {/* 4. Synchronized Spreadsheet Matrices */}
          <div
            ref={sheetScrollerRef}
            tabIndex={0}
            role="region"
            aria-label={`${activePartner.name} international shipping zone and weight rate matrix`}
            className="sra-sheet-scroller"
          >
            {/* TOP MATRIX: Zones -> Countries */}
            <table className="sra-matrix-table sra-zones-table">
              <caption className="sra-visually-hidden">
                {activePartner.name} Zone to Country Mappings
              </caption>
              <colgroup>
                <col className="sra-col-label" />
                {activeZones.map((z) => (
                  <col key={z.id} className="sra-col-zone" />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="sra-sticky-col sra-partner-corner">
                    <span className="sra-partner-corner-name">{activePartner.name}</span>
                    <span className="sra-partner-corner-meta">
                      {activeMappedCount} countries · {activeZones.length} zones
                    </span>
                  </th>
                  {activeZones.map((zone, zIdx) => (
                    <th key={zone.id} scope="col" className="sra-zone-header-cell">
                      <div className="sra-zone-header-inner">
                        <input
                          type="text"
                          className="sra-zone-name-input"
                          value={zone.zoneKey}
                          onChange={(e) => handleRenameZone(zone.id, e.target.value)}
                          aria-label={`Zone ${zIdx + 1} name`}
                          placeholder={`Zone ${zIdx + 1}`}
                        />
                        <button
                          type="button"
                          className="sra-icon-btn"
                          onClick={() => handleDeleteZone(zone)}
                          disabled={activeZones.length <= 1}
                          title={
                            activeZones.length <= 1
                              ? 'At least one zone is required'
                              : `Delete ${zone.zoneKey}`
                          }
                          aria-label={`Delete ${zone.zoneKey}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="sra-countries-row">
                  <th scope="row" className="sra-sticky-col sra-countries-row-label">
                    <span className="sra-row-label-title">Zone Countries</span>
                    <span className="sra-row-label-hint">
                      International only. Each country maps to at most one zone per partner.
                    </span>
                  </th>
                  {activeZones.map((zone) => {
                    const countriesList = zone.countries || [];
                    return (
                      <td key={zone.id} className="sra-zone-countries-cell">
                        <div className="sra-country-stack">
                          {countriesList.length > 0 ? (
                            <ul className="sra-country-list" role="list">
                              {countriesList.map((c) => {
                                const meta = COUNTRY_META_BY_CODE.get(c.code);
                                return (
                                  <li key={c.code} className="sra-country-chip">
                                    <span className="sra-country-chip-main" title={`${c.name} (${c.code})`}>
                                      {/^[a-z]{2}$/i.test(c.code || '') ? (
                                        <span
                                          className={`sra-country-flag fi fi-${String(c.code).trim().toLowerCase()}`}
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <span aria-hidden="true">{meta?.flag || '🌐'}</span>
                                      )}
                                      <span className="sra-country-chip-name">{c.name}</span>
                                      <span className="sra-country-chip-code">{c.code}</span>
                                    </span>
                                    <button
                                      type="button"
                                      className="sra-chip-remove"
                                      onClick={() => handleRemoveCountryFromZone(zone.id, c.code)}
                                      aria-label={`Remove ${c.name} from ${zone.zoneKey}`}
                                    >
                                      <X size={12} />
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          ) : (
                            <span className="sra-zone-empty">No countries mapped</span>
                          )}

                          <button
                            type="button"
                            className="sra-pick-countries-btn"
                            onClick={() => openCountryPicker(zone)}
                            aria-label={`Pick countries for ${zone.zoneKey}`}
                          >
                            <Plus size={12} />
                            <span>Pick Countries</span>
                          </button>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>

            {/* Divider Strip */}
            <div className="sra-matrix-divider">
              <span>
                <strong>Weight Slabs × Zones (INR ₹)</strong> — Billed weight rounds up to nearest 0.5 kg slab
              </span>
              <span>
                Arrow keys / Enter navigate cells · Blank cells = unquoted (Awaiting Quote)
              </span>
            </div>

            {/* BOTTOM MATRIX: Weight Slabs x Zones */}
            <table className="sra-matrix-table sra-weights-table">
              <caption className="sra-visually-hidden">
                {activePartner.name} Weight Slab Rates in INR
              </caption>
              <colgroup>
                <col className="sra-col-label" />
                {activeZones.map((z) => (
                  <col key={z.id} className="sra-col-zone" />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="sra-sticky-col">
                    Weight (kg)
                  </th>
                  {activeZones.map((zone) => (
                    <th key={zone.id} scope="col">
                      <div className="sra-weight-zone-colhead">
                        <span className="sra-weight-zone-title">{zone.zoneKey}</span>
                        <span className="sra-weight-zone-count">
                          {zone.countries?.length || 0}c
                        </span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody ref={weightGridBodyRef}>
                {activeSlabs.map((slabWeight, rIdx) => {
                  const wKey = formatWeightSlabKey(slabWeight);
                  return (
                    <tr key={wKey}>
                      <th scope="row" className="sra-sticky-col sra-weight-label-cell">
                        <div className="sra-weight-label-inner">
                          <span className="sra-weight-badge">{wKey} kg</span>
                          <button
                            type="button"
                            className="sra-icon-btn"
                            onClick={() => handleRemoveWeightSlab(slabWeight)}
                            disabled={activeSlabs.length <= 1}
                            title={
                              activeSlabs.length <= 1
                                ? 'At least one weight slab is required'
                                : `Remove ${wKey} kg row`
                            }
                            aria-label={`Remove ${wKey} kg weight row`}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </th>
                      {activeZones.map((zone, cIdx) => {
                        const rateVal = Number(zone.rates?.[wKey] || 0);
                        const isQuoted = rateVal > 0;
                        return (
                          <td key={`${zone.id}-${wKey}`}>
                            <div className={`sra-rate-cell ${isQuoted ? 'is-quoted' : 'is-unquoted'}`}>
                              <span className="sra-cell-currency" aria-hidden="true">₹</span>
                              <input
                                type="text"
                                inputMode="decimal"
                                className="sra-cell-input"
                                data-grid-row={rIdx}
                                data-grid-col={cIdx}
                                value={isQuoted ? String(rateVal) : ''}
                                placeholder="—"
                                aria-label={`${activePartner.name} ${zone.zoneKey} ${wKey} kg rate in INR`}
                                onChange={(e) => handleCellRateChange(zone.id, wKey, e.target.value)}
                                onKeyDown={(e) => handleGridKeyDown(e, rIdx, cIdx)}
                                onPaste={(e) => handleGridPaste(e, rIdx, cIdx)}
                              />
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}

                {/* Extra / kg (above max slab) Row */}
                <tr className="sra-extra-row">
                  <th scope="row" className="sra-sticky-col sra-weight-label-cell">
                    <div className="sra-extra-row-label">
                      <span className="sra-extra-title">Extra / kg</span>
                      <span className="sra-extra-sub">Above {maxSlabKg} kg max slab</span>
                    </div>
                  </th>
                  {activeZones.map((zone, cIdx) => {
                    const extraVal = Number(zone.extraPerKgInr || 0);
                    const isQuoted = extraVal > 0;
                    const extraRowIdx = activeSlabs.length;
                    return (
                      <td key={`${zone.id}-extra`}>
                        <div className={`sra-rate-cell ${isQuoted ? 'is-quoted' : 'is-unquoted'}`}>
                          <span className="sra-cell-currency" aria-hidden="true">₹</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="sra-cell-input"
                            data-grid-row={extraRowIdx}
                            data-grid-col={cIdx}
                            value={isQuoted ? String(extraVal) : ''}
                            placeholder="—"
                            aria-label={`${activePartner.name} ${zone.zoneKey} extra per kg rate in INR`}
                            onChange={(e) => handleExtraPerKgChange(zone.id, e.target.value)}
                            onKeyDown={(e) => handleGridKeyDown(e, extraRowIdx, cIdx)}
                            onPaste={(e) => handleGridPaste(e, extraRowIdx, cIdx)}
                          />
                          {isQuoted && <span className="sra-cell-unit">/kg</span>}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Custom Weight Row Footer Bar */}
          <div className="sra-weight-footer">
            <div className="sra-add-weight-group">
              <label htmlFor={`${uid}-new-weight`} className="sra-label">
                Add Weight Slab (kg):
              </label>
              <input
                id={`${uid}-new-weight`}
                type="number"
                className="sra-input sra-input-sm"
                style={{ width: '92px' }}
                value={newWeightInput}
                onChange={(e) => setNewWeightInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddWeightSlab(newWeightInput);
                  }
                }}
                placeholder="e.g. 7.5"
                min="0.1"
                step="0.5"
              />
              <button
                type="button"
                className="sra-btn sra-btn-secondary sra-btn-sm"
                onClick={() => handleAddWeightSlab(newWeightInput)}
                disabled={!newWeightInput}
              >
                <Plus size={13} />
                <span>Add Row</span>
              </button>

              {QUICK_WEIGHT_PRESETS.filter(
                (w) => !activeSlabs.some((s) => formatWeightSlabKey(s) === formatWeightSlabKey(w))
              )
                .slice(0, 4)
                .map((presetW) => (
                  <button
                    key={presetW}
                    type="button"
                    className="sra-preset-chip"
                    onClick={() => handleAddWeightSlab(presetW)}
                  >
                    + {presetW} kg
                  </button>
                ))}
            </div>

            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>
              Tip: Paste directly from Excel/Google Sheets into any rate cell to fill multiple rows &amp; columns.
            </span>
          </div>
        </div>
      )}

      {/* 5. Live International Quote Simulator */}
      <section className="sra-simulator-card" aria-labelledby={`${uid}-sim-title`}>
        <div className="sra-sim-header">
          <h2 id={`${uid}-sim-title`} className="sra-sim-title">
            <Calculator size={16} className="sra-title-icon" /> Live International Quote Simulator
          </h2>
          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>
            Tests live unsaved edits across all enabled logistics partners
          </span>
        </div>

        <div className="sra-sim-controls">
          <div className="sra-field">
            <label htmlFor={`${uid}-sim-country`} className="sra-label">
              Destination Country (International)
            </label>
            <select
              id={`${uid}-sim-country`}
              className="sra-input"
              value={simCountryCode}
              onChange={(e) => setSimCountryCode(e.target.value)}
            >
              {INTERNATIONAL_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name} ({c.code} · {c.currency})
                </option>
              ))}
            </select>
          </div>

          <div className="sra-field">
            <label htmlFor={`${uid}-sim-weight`} className="sra-label">
              Parcel Weight (kg)
            </label>
            <input
              id={`${uid}-sim-weight`}
              type="number"
              className="sra-input"
              value={simWeightKg}
              onChange={(e) => setSimWeightKg(e.target.value)}
              min="0.1"
              step="0.1"
            />
          </div>

          <div className="sra-slab-pill">
            <Truck size={14} />
            <span>
              Billed Slab: <strong>{simulatorResult.weights.billedSlabKg} kg</strong> (Actual:{' '}
              {simulatorResult.weights.actualKg} kg)
            </span>
          </div>
        </div>

        {simulatorResult.resolution.awaitingQuote ? (
          <div className="sra-awaiting-box" role="status">
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <div>
              <strong>Awaiting Quote:</strong> No active logistics partner currently quotes{' '}
              <strong>
                {simulatorResult.countryMeta?.name} ({simCountryCode})
              </strong>{' '}
              at <strong>{simulatorResult.weights.billedSlabKg} kg</strong>. Buyers at checkout will be routed to the{' '}
              <code>awaiting_shipping_quote</code> request flow.
            </div>
          </div>
        ) : (
          <div className="sra-sim-quotes-grid">
            {simulatorResult.resolution.quotes.map((quote, idx) => {
              const localCurrency = simulatorResult.countryMeta?.currency || 'USD';
              const localAmount = convertShippingInrToCurrency(
                quote.finalRateInr,
                localCurrency,
                exchangeRates
              );
              const localFormatted = formatCurrency(localAmount, localCurrency, {
                currencySymbol: simulatorResult.countryMeta?.currencySymbol,
              });
              const isCheapest = idx === 0;

              return (
                <div
                  key={quote.partnerId}
                  className={`sra-quote-card ${isCheapest ? 'is-cheapest' : ''}`}
                >
                  <div className="sra-quote-top">
                    <span className="sra-quote-partner">{quote.partnerName}</span>
                    <span className="sra-quote-badge">
                      {isCheapest ? 'Cheapest · ' : ''}
                      {quote.zoneKey}
                    </span>
                  </div>

                  <div className="sra-quote-price-row">
                    <span className="sra-quote-inr">
                      ₹{quote.finalRateInr.toLocaleString('en-IN')}
                    </span>
                    <span className="sra-quote-local">≈ {localFormatted}</span>
                  </div>

                  <div className="sra-quote-meta">
                    <div>Transit: {quote.transitEstimate}</div>
                    <div>
                      {quote.usedExtraPerKg
                        ? `Max slab ${quote.matchedSlabKg} kg + ${quote.extraKgCharged} extra kg × ₹${quote.extraPerKgInr}`
                        : `Slab ${quote.matchedSlabKg} kg`}
                      {' · '}Base ₹{quote.baseRateInr.toLocaleString('en-IN')}
                      {quote.markupPercent !== 0
                        ? ` (${quote.markupPercent > 0 ? `+${quote.markupPercent}%` : `${quote.markupPercent}%`} markup)`
                        : ''}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal 1: Add Logistics Partner */}
      <NativeDialog
        open={showAddPartnerModal}
        onClose={() => setShowAddPartnerModal(false)}
        labelledBy={`${uid}-add-partner-title`}
      >
        <div className="sra-dialog-header">
          <h1 id={`${uid}-add-partner-title`} className="sra-dialog-title">
            Add Logistics Partner
          </h1>
          <button
            type="button"
            className="sra-icon-btn"
            onClick={() => setShowAddPartnerModal(false)}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleAddPartnerSubmit}>
          <div className="sra-dialog-body">
            <div className="sra-field">
              <label htmlFor={`${uid}-new-p-name`} className="sra-label">
                Partner Name
              </label>
              <input
                id={`${uid}-new-p-name`}
                type="text"
                className="sra-input"
                required
                autoFocus
                value={newPartnerForm.name}
                onChange={(e) => setNewPartnerForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. DHL Express or FedEx Priority"
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 0.7fr', gap: '0.75rem' }}>
              <div className="sra-field">
                <label htmlFor={`${uid}-new-p-transit`} className="sra-label">
                  Transit Estimate
                </label>
                <input
                  id={`${uid}-new-p-transit`}
                  type="text"
                  className="sra-input"
                  value={newPartnerForm.transitEstimate}
                  onChange={(e) =>
                    setNewPartnerForm((f) => ({ ...f, transitEstimate: e.target.value }))
                  }
                  placeholder="3-5 Business Days"
                />
              </div>

              <div className="sra-field">
                <label htmlFor={`${uid}-new-p-markup`} className="sra-label">
                  Markup Buffer (%)
                </label>
                <input
                  id={`${uid}-new-p-markup`}
                  type="number"
                  className="sra-input"
                  value={newPartnerForm.markupPercent}
                  onChange={(e) =>
                    setNewPartnerForm((f) => ({ ...f, markupPercent: e.target.value }))
                  }
                  step="0.5"
                />
              </div>
            </div>

            <div className="sra-field">
              <label htmlFor={`${uid}-new-p-template`} className="sra-label">
                Initial Zone Structure
              </label>
              <select
                id={`${uid}-new-p-template`}
                className="sra-input"
                value={newPartnerForm.template}
                onChange={(e) => setNewPartnerForm((f) => ({ ...f, template: e.target.value }))}
              >
                <option value="default">Standard 5 Empty Zones (0.5–5 kg)</option>
                {activePartner && (
                  <option value="copy_active">
                    Copy Zones &amp; Country Mappings from {activePartner.name} (blank rates)
                  </option>
                )}
                <option value="empty">Single Empty Zone (Zone 1)</option>
              </select>
            </div>
          </div>

          <div className="sra-dialog-footer">
            <button
              type="button"
              className="sra-btn sra-btn-secondary"
              onClick={() => setShowAddPartnerModal(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="sra-btn sra-btn-primary"
              disabled={!newPartnerForm.name.trim()}
            >
              Create Partner
            </button>
          </div>
        </form>
      </NativeDialog>

      {/* Modal 2: Multi-Select Country Picker for Zone */}
      <NativeDialog
        open={Boolean(pickerZone)}
        onClose={() => setCountryPickerZoneId(null)}
        labelledBy={`${uid}-picker-title`}
        className="sra-dialog-wide"
      >
        <div className="sra-dialog-header">
          <h1 id={`${uid}-picker-title`} className="sra-dialog-title">
            Assign Countries — {activePartner?.name} · {pickerZone?.zoneKey}
          </h1>
          <button
            type="button"
            className="sra-icon-btn"
            onClick={() => setCountryPickerZoneId(null)}
            aria-label="Close country picker"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sra-dialog-body">
          <div className="sra-picker-search-wrap">
            <Search size={15} className="sra-picker-search-icon" />
            <input
              type="search"
              className="sra-input sra-picker-search-input"
              placeholder="Search country name, ISO code (US, GB, AE), or currency..."
              autoFocus
              value={countrySearch}
              onChange={(e) => setCountrySearch(e.target.value)}
              aria-label="Search international countries"
            />
          </div>

          {isSearchingIndia && (
            <div className="sra-notice sra-notice-error" role="status">
              <span className="sra-notice-content">
                <AlertCircle size={15} />
                <span>
                  India (IN) is domestic-only and excluded from international shipping zones.
                </span>
              </span>
            </div>
          )}

          <div className="sra-picker-grid">
            {filteredInternationalCountries.map((c) => {
              const code = c.code.toUpperCase();
              const assignedElsewhere = otherZoneCountryMap.get(code);
              const isChecked = pickerDraftCodes.has(code);
              const isDisabled = Boolean(assignedElsewhere);

              return (
                <label
                  key={code}
                  className={`sra-picker-option ${isChecked ? 'is-selected' : ''} ${
                    isDisabled ? 'is-disabled' : ''
                  }`}
                >
                  <span className="sra-picker-check-label">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={isDisabled}
                      onChange={() => {
                        setPickerDraftCodes((prev) => {
                          const next = new Set(prev);
                          if (next.has(code)) next.delete(code);
                          else next.add(code);
                          return next;
                        });
                      }}
                    />
                    {/^[a-z]{2}$/i.test(code || '') ? (
                      <span
                        className={`sra-country-flag fi fi-${String(code).trim().toLowerCase()}`}
                        aria-hidden="true"
                      />
                    ) : (
                      <span aria-hidden="true">{c.flag}</span>
                    )}
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.name} ({code})
                    </span>
                  </span>
                  {assignedElsewhere && (
                    <span className="sra-picker-other-badge">{assignedElsewhere}</span>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        <div className="sra-dialog-footer">
          <span style={{ marginRight: 'auto', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>
            {pickerDraftCodes.size} selected for {pickerZone?.zoneKey}
          </span>
          <button
            type="button"
            className="sra-btn sra-btn-secondary"
            onClick={() => setCountryPickerZoneId(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="sra-btn sra-btn-primary"
            onClick={handleApplyCountryPicker}
          >
            Apply Countries
          </button>
        </div>
      </NativeDialog>

      {/* Modal 3: CSV / Excel Paste Import */}
      <NativeDialog
        open={showCsvModal}
        onClose={() => setShowCsvModal(false)}
        labelledBy={`${uid}-csv-title`}
        className="sra-dialog-wide"
      >
        <div className="sra-dialog-header">
          <h1 id={`${uid}-csv-title`} className="sra-dialog-title">
            Import CSV / Excel Rate Matrix — {activePartner?.name}
          </h1>
          <button
            type="button"
            className="sra-icon-btn"
            onClick={() => setShowCsvModal(false)}
            aria-label="Close import dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sra-dialog-body">
          <div className="sra-field">
            <label htmlFor={`${uid}-csv-input`} className="sra-label">
              Paste rows from Excel, Google Sheets, or CSV (first column = Weight kg or Extra/kg)
            </label>
            <textarea
              id={`${uid}-csv-input`}
              className="sra-csv-textarea"
              autoFocus
              value={csvRawText}
              onChange={(e) => setCsvRawText(e.target.value)}
              placeholder={`Weight (kg)\tZone 1\tZone 2\tZone 3\n0.5\t1100\t1250\t980\n1\t1320\t1500\t1200\nExtra / kg\t420\t480\t350`}
            />
          </div>

          <div style={{ display: 'flex', gap: 'var(--space-4)', flexWrap: 'wrap', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={csvCreateMissingZones}
                onChange={(e) => setCsvCreateMissingZones(e.target.checked)}
              />
              <span>Create missing zones from column headers</span>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={csvOnlyNonZero}
                onChange={(e) => setCsvOnlyNonZero(e.target.checked)}
              />
              <span>Only overwrite cells with positive rates</span>
            </label>
          </div>

          {csvPreview?.error && (
            <div className="sra-notice sra-notice-error" role="status">
              <span className="sra-notice-content">
                <AlertCircle size={15} />
                <span>{csvPreview.error}</span>
              </span>
            </div>
          )}

          {csvPreview && !csvPreview.error && (
            <div className="sra-preview-scroll">
              <table className="sra-preview-table">
                <thead>
                  <tr>
                    <th>Weight</th>
                    {csvPreview.zoneHeaders.map((h, i) => (
                      <th key={`${h}-${i}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {csvPreview.weightRows.slice(0, 8).map((r) => (
                    <tr key={r.weightKg}>
                      <td>{r.weightKg} kg</td>
                      {r.values.map((v, i) => (
                        <td key={i}>{v > 0 ? `₹${v}` : '—'}</td>
                      ))}
                    </tr>
                  ))}
                  {csvPreview.extraRow && (
                    <tr>
                      <td>Extra / kg</td>
                      {csvPreview.extraRow.map((v, i) => (
                        <td key={i}>{v > 0 ? `₹${v}/kg` : '—'}</td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="sra-dialog-footer">
          <button
            type="button"
            className="sra-btn sra-btn-secondary"
            onClick={() => setShowCsvModal(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="sra-btn sra-btn-primary"
            disabled={!csvPreview || Boolean(csvPreview.error)}
            onClick={handleApplyCsvImport}
          >
            Apply Imported Rates
          </button>
        </div>
      </NativeDialog>

      {/* Modal 4: Destructive Action Confirmation */}
      <NativeDialog
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        labelledBy={`${uid}-confirm-title`}
      >
        <div className="sra-dialog-header">
          <h1 id={`${uid}-confirm-title`} className="sra-dialog-title">
            {confirmState?.title}
          </h1>
          <button
            type="button"
            className="sra-icon-btn"
            onClick={() => setConfirmState(null)}
            aria-label="Close confirmation dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sra-dialog-body">
          <p style={{ margin: 0, fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-secondary)', lineHeight: 1.5 }}>
            {confirmState?.message}
          </p>
        </div>

        <div className="sra-dialog-footer">
          <button
            type="button"
            className="sra-btn sra-btn-danger-ghost"
            onClick={() => confirmState?.onConfirm?.()}
          >
            {confirmState?.confirmLabel || 'Confirm'}
          </button>
          <button
            type="button"
            autoFocus
            className="sra-btn sra-btn-secondary"
            onClick={() => setConfirmState(null)}
          >
            Cancel
          </button>
        </div>
      </NativeDialog>
    </div>
  );
}
