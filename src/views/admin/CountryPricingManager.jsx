/**
 * @file CountryPricingManager.jsx
 * @description Admin Panel Management for Country Pricing, Dynamic Exchange Rates,
 * Markups, and Live Price Simulation.
 * Styled with Impeccable 'distill' & 'quieter' principles.
 */

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  CurrencyDollarIcon,
  RefreshCw,
  Plus,
  Trash2,
  GripVertical,
  Check,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  Calculator,
  Lock,
  X,
  Loader2,
  Globe,
  ArrowRight,
} from '../../components/icons.jsx';
import { useCountryCurrency, PRESET_ADDITIONAL_COUNTRIES } from '../../store/useCountryCurrency.js';
import { ALL_EXISTING_COUNTRIES } from '../../constants/allCountries.js';
import { getLocalizedPrice } from '../../services/pricingService.js';
import { supabase } from '../../supabaseClient.js';
import 'flag-icons/css/flag-icons.min.css';
import '../../styles/countryPricingAdmin.css';
import AdminLoadingScreen from './AdminLoadingScreen.jsx';

// Serializes country configuration into a deterministic string for dirty checking
function serializeCountriesForDiff(list) {
  if (!Array.isArray(list)) return '';
  return JSON.stringify(
    list.map((c) => ({
      code: String(c.code || '').toUpperCase(),
      name: String(c.name || '').trim(),
      currency: String(c.currency || 'INR').toUpperCase(),
      currencySymbol: String(c.currencySymbol || c.currency || ''),
      markupPercent: Number(c.markupPercent) || 0,
      shippingFee: Number(c.shippingRate ?? c.shippingFee ?? 0),
      shippingRate: Number(c.shippingRate ?? c.shippingFee ?? 0),
      shippingUnit: (c.shippingUnit || 'kg').toLowerCase() === 'g' ? 'g' : 'kg',
      enabled: c.enabled !== false,
      flag: c.flag || '🌐',
    }))
  );
}

// Sorts countries alphabetically by name while always keeping India (base country) at 1st position
function sortCountriesIndiaFirst(list) {
  if (!Array.isArray(list)) return [];
  const isIndiaOrBase = (c) => Boolean(c?.isBase) || String(c?.code || '').trim().toUpperCase() === 'IN';
  return [...list]
    .sort((a, b) => {
      const aBase = isIndiaOrBase(a);
      const bBase = isIndiaOrBase(b);
      if (aBase !== bBase) return aBase ? -1 : 1;
      const nameCmp = String(a?.name || '').trim().localeCompare(
        String(b?.name || '').trim(),
        undefined,
        { sensitivity: 'base' }
      );
      if (nameCmp !== 0) return nameCmp;
      return String(a?.code || '').trim().localeCompare(String(b?.code || '').trim());
    })
    .map((item, idx) => ({ ...item, sortOrder: idx + 1 }));
}

export default function CountryPricingManager({
  adminData,
  loading = false,
  onOpenShippingRates = null,
  setActiveTab = null,
}) {
  const {
    countries: storeCountries,
    exchangeRates: storeRates,
    exchangeRateMeta: storeMeta,
    setCountries,
    setExchangeRates,
  } = useCountryCurrency();

  const [countries, setLocalCountries] = useState(storeCountries);
  const [exchangeRates, setLocalRates] = useState(storeRates);
  const [exchangeMeta, setLocalMeta] = useState(storeMeta);

  const [isRefreshingRates, setIsRefreshingRates] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState({ type: '', message: '' });

  // Auto-save state and lifecycle refs
  const [autoSaveStatus, setAutoSaveStatus] = useState('saved'); // 'saved' | 'unsaved' | 'saving' | 'error'
  const [lastSavedTime, setLastSavedTime] = useState(null);

  const isInitializedRef = useRef(false);
  const isSavingRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const lastSavedHashRef = useRef('');
  const debounceTimerRef = useRef(null);
  const saveDelayRef = useRef(850);
  const latestCountriesRef = useRef(countries);
  const tbodyRef = useRef(null);
  const handleRefs = useRef(new Map());
  const dragStateRef = useRef(null);
  const dragCleanupRef = useRef(null);
  const autoScrollRafRef = useRef(null);
  const keyboardGrabStartRef = useRef(null);
  const suppressBlurRef = useRef(false);

  const [draggingCode, setDraggingCode] = useState(null);
  const [dropIndicator, setDropIndicator] = useState(null); // { index, edge: 'before' | 'after' } | null
  const [keyboardGrabCode, setKeyboardGrabCode] = useState(null);
  const [reorderAnnouncement, setReorderAnnouncement] = useState('');

  // Keep latestCountriesRef in sync
  latestCountriesRef.current = countries;

  // Add Country Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [selectedPresetCode, setSelectedPresetCode] = useState('');
  const [customMarkup, setCustomMarkup] = useState('10');
  const [customShippingFee, setCustomShippingFee] = useState('0');
  const [customShippingUnit, setCustomShippingUnit] = useState('kg');
  const [customFields, setCustomFields] = useState({
    code: '',
    name: '',
    currency: '',
    currencySymbol: '',
    flag: '🌐',
  });

  // Price Preview Simulator State
  const [previewBasePrice, setPreviewBasePrice] = useState(1000);
  const [previewCountryCode, setPreviewCountryCode] = useState('US');

  // Fresh load from Supabase on mount
  useEffect(() => {
    async function loadFreshFromDb() {
      try {
        const session = (await supabase?.auth.getSession())?.data?.session;
        const token = session?.access_token;
        const res = await fetch(
          token ? '/api/country-pricing?fresh=1' : '/api/country-pricing',
          token
            ? { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } }
            : { cache: 'no-store' }
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.countries) && data.countries.length > 0) {
            setLocalCountries(data.countries);
            setCountries(data.countries);
            latestCountriesRef.current = data.countries;
            lastSavedHashRef.current = serializeCountriesForDiff(data.countries);
          }
          if (data.exchangeRates) {
            setLocalRates(data.exchangeRates);
            setLocalMeta(data.exchangeRateMeta);
            setExchangeRates(data.exchangeRates, data.exchangeRateMeta);
          }
        }
      } catch (err) {
        console.warn('[CountryPricingManager] Fresh load error:', err);
      } finally {
        setTimeout(() => {
          isInitializedRef.current = true;
          setAutoSaveStatus('saved');
        }, 300);
      }
    }
    loadFreshFromDb();
  }, [setCountries, setExchangeRates]);

  useEffect(() => {
    if (!isInitializedRef.current && storeCountries?.length > 0) {
      setLocalCountries(storeCountries);
      latestCountriesRef.current = storeCountries;
      lastSavedHashRef.current = serializeCountriesForDiff(storeCountries);
    }
  }, [storeCountries]);

  useEffect(() => {
    setLocalRates(storeRates);
    setLocalMeta(storeMeta);
  }, [storeRates, storeMeta]);

  // Debounced auto-save listener on countries changes
  useEffect(() => {
    if (!isInitializedRef.current) return;

    const currentHash = serializeCountriesForDiff(countries);
    if (currentHash === lastSavedHashRef.current) {
      setAutoSaveStatus('saved');
      return;
    }

    setAutoSaveStatus('unsaved');

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Use snappier auto-save after drag/reorder (150ms) vs typing inputs (850ms)
    const delay = saveDelayRef.current;
    saveDelayRef.current = 850;
    debounceTimerRef.current = setTimeout(() => {
      executeSave(latestCountriesRef.current, true);
    }, delay);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [countries]);

  // Warn if leaving tab with pending unsaved edits
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (autoSaveStatus === 'unsaved' || autoSaveStatus === 'saving') {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [autoSaveStatus]);

  // Handle markup input change
  const handleMarkupChange = (code, val) => {
    setLocalCountries((prev) =>
      prev.map((c) => {
        if (c.code === code) {
          const num = parseFloat(val);
          return { ...c, markupPercent: isNaN(num) ? 0 : num };
        }
        return c;
      })
    );
  };

  // Handle shipping / delivery charge input change
  const handleShippingChange = (code, val) => {
    setLocalCountries((prev) =>
      prev.map((c) => {
        if (c.code === code) {
          const num = parseFloat(val);
          const safeNum = isNaN(num) ? 0 : Math.max(0, num);
          return { ...c, shippingFee: safeNum, shippingRate: safeNum };
        }
        return c;
      })
    );
  };

  // Handle shipping weight unit change (kg vs g)
  const handleShippingUnitChange = (code, unit) => {
    setLocalCountries((prev) =>
      prev.map((c) => {
        if (c.code === code) {
          return { ...c, shippingUnit: unit === 'g' ? 'g' : 'kg' };
        }
        return c;
      })
    );
  };

  // Toggle country enabled
  const handleToggleEnabled = (code) => {
    setLocalCountries((prev) =>
      prev.map((c) => {
        if (c.code === code) {
          if (c.isBase) return c; // Cannot disable base country
          return { ...c, enabled: !c.enabled };
        }
        return c;
      })
    );
  };

  // Cleanup active pointer listeners on unmount
  useEffect(() => {
    return () => {
      if (dragCleanupRef.current) {
        dragCleanupRef.current();
      }
    };
  }, []);

  // Helper to move an item in an array and normalize sortOrder (1-based)
  const reorderCountryArray = useCallback((list, fromIndex, toIndex) => {
    if (
      !Array.isArray(list) ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= list.length ||
      toIndex >= list.length ||
      fromIndex === toIndex
    ) {
      return list;
    }
    const next = [...list];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    return next.map((item, idx) => ({ ...item, sortOrder: idx + 1 }));
  }, []);

  const commitCountryReorder = useCallback((nextList, announcement = '') => {
    saveDelayRef.current = 150;
    setLocalCountries(nextList);
    if (announcement) {
      setReorderAnnouncement('');
      requestAnimationFrame(() => setReorderAnnouncement(announcement));
    }
  }, []);

  const focusDragHandle = useCallback((code) => {
    requestAnimationFrame(() => {
      const btn = handleRefs.current.get(code);
      if (btn) {
        const row = btn.closest('tr');
        row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        btn.focus({ preventScroll: true });
      }
      suppressBlurRef.current = false;
    });
  }, []);

  const handleDragPointerDown = useCallback((event, sourceIndex, sourceCode) => {
    if (event.button !== 0 || dragStateRef.current) return;
    const tbody = tbodyRef.current;
    const handleEl = event.currentTarget;
    const rowEl = handleEl.closest('tr');
    if (!tbody || !rowEl) return;

    event.preventDefault();
    setKeyboardGrabCode(null);
    keyboardGrabStartRef.current = null;

    const pointerId = event.pointerId;
    const startY = event.clientY;
    const startScrollY = window.scrollY;

    const state = {
      pointerId,
      sourceIndex,
      sourceCode,
      handleEl,
      rowEl,
      startY,
      startScrollY,
      lastClientY: startY,
      currentDy: 0,
      slot: sourceIndex,
      finished: false,
    };
    dragStateRef.current = state;
    setDraggingCode(sourceCode);

    try {
      handleEl.setPointerCapture(pointerId);
    } catch {}

    const computeDropSlot = (clientY) => {
      const rows = Array.from(tbody.querySelectorAll('tr'));
      if (!rows.length) return state.sourceIndex;

      let firstTop = Infinity;
      let lastBottom = -Infinity;
      const mids = rows.map((r, i) => {
        const rect = r.getBoundingClientRect();
        const dy = i === state.sourceIndex ? state.currentDy : 0;
        const top = rect.top - dy;
        const bottom = top + rect.height;
        if (top < firstTop) firstTop = top;
        if (bottom > lastBottom) lastBottom = bottom;
        return top + rect.height / 2;
      });

      const clampedY = Math.min(Math.max(clientY, firstTop), lastBottom);
      let slot = rows.length;
      for (let i = 0; i < mids.length; i++) {
        if (clampedY < mids[i]) {
          slot = i;
          break;
        }
      }
      state.slot = slot;

      if (slot === state.sourceIndex || slot === state.sourceIndex + 1) {
        setDropIndicator(null);
      } else if (slot < rows.length) {
        setDropIndicator({ index: slot, edge: 'before' });
      } else {
        setDropIndicator({ index: rows.length - 1, edge: 'after' });
      }
      return slot;
    };

    const updateDraggedPosition = (clientY) => {
      const scrollDelta = window.scrollY - state.startScrollY;
      const dy = clientY - state.startY + scrollDelta;
      state.currentDy = dy;
      state.rowEl.style.transform = `translate3d(0, ${dy}px, 0)`;
      computeDropSlot(clientY);
    };

    let lastFrameTime = performance.now();
    const tickAutoScroll = (now) => {
      if (!dragStateRef.current || state.finished) return;
      const dt = Math.min((now - lastFrameTime) / 16.67, 3);
      lastFrameTime = now;

      const edgeZone = 56;
      const vh = window.innerHeight;
      let scrollStep = 0;
      if (state.lastClientY < edgeZone && window.scrollY > 0) {
        const ratio = Math.min(1, (edgeZone - state.lastClientY) / edgeZone);
        scrollStep = -Math.ceil(10 * ratio * dt);
      } else if (state.lastClientY > vh - edgeZone) {
        const ratio = Math.min(1, (state.lastClientY - (vh - edgeZone)) / edgeZone);
        scrollStep = Math.ceil(10 * ratio * dt);
      }

      if (scrollStep !== 0) {
        const prevScrollY = window.scrollY;
        window.scrollBy(0, scrollStep);
        if (window.scrollY !== prevScrollY) {
          updateDraggedPosition(state.lastClientY);
        }
      }
      autoScrollRafRef.current = requestAnimationFrame(tickAutoScroll);
    };
    autoScrollRafRef.current = requestAnimationFrame(tickAutoScroll);

    const cleanupDrag = (commit) => {
      if (state.finished) return;
      state.finished = true;

      if (autoScrollRafRef.current) {
        cancelAnimationFrame(autoScrollRafRef.current);
        autoScrollRafRef.current = null;
      }

      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('keydown', onEscapeKey, true);
      state.handleEl.removeEventListener('lostpointercapture', onLostCapture);
      dragCleanupRef.current = null;
      dragStateRef.current = null;

      try {
        if (state.handleEl.hasPointerCapture?.(state.pointerId)) {
          state.handleEl.releasePointerCapture(state.pointerId);
        }
      } catch {}

      state.rowEl.style.transform = '';
      setDraggingCode(null);
      setDropIndicator(null);

      if (commit) {
        const currentList = latestCountriesRef.current;
        const fromIdx = currentList.findIndex((c) => c.code === state.sourceCode);
        const slot = state.slot;
        if (fromIdx !== -1 && slot !== fromIdx && slot !== fromIdx + 1) {
          const toIdx = slot > fromIdx ? slot - 1 : slot;
          const nextList = reorderCountryArray(currentList, fromIdx, toIdx);
          const movedCountry = nextList[toIdx];
          commitCountryReorder(
            nextList,
            `Moved ${movedCountry?.name || state.sourceCode} to position ${toIdx + 1} of ${nextList.length}. Auto-saving.`
          );
          focusDragHandle(state.sourceCode);
        }
      } else {
        setReorderAnnouncement(`Reordering cancelled for ${state.sourceCode}.`);
      }
    };

    const onPointerMove = (moveEvent) => {
      if (moveEvent.pointerId !== state.pointerId) return;
      state.lastClientY = moveEvent.clientY;
      updateDraggedPosition(moveEvent.clientY);
    };

    const onPointerUp = (upEvent) => {
      if (upEvent.pointerId !== state.pointerId) return;
      updateDraggedPosition(upEvent.clientY);
      cleanupDrag(true);
    };

    const onPointerCancel = (cancelEvent) => {
      if (cancelEvent.pointerId !== state.pointerId) return;
      cleanupDrag(false);
    };

    const onLostCapture = () => {
      cleanupDrag(false);
    };

    const onEscapeKey = (keyEvent) => {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        cleanupDrag(false);
      }
    };

    dragCleanupRef.current = () => cleanupDrag(false);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('keydown', onEscapeKey, true);
    state.handleEl.addEventListener('lostpointercapture', onLostCapture);
  }, [commitCountryReorder, focusDragHandle, reorderCountryArray]);

  const handleDragKeyDown = useCallback((event, index, code) => {
    const list = latestCountriesRef.current;
    const country = list[index];
    if (!country) return;

    const isGrabbed = keyboardGrabCode === code;

    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (isGrabbed) {
        setKeyboardGrabCode(null);
        keyboardGrabStartRef.current = null;
        setReorderAnnouncement(`Dropped ${country.name} at position ${index + 1} of ${list.length}.`);
      } else {
        setKeyboardGrabCode(code);
        keyboardGrabStartRef.current = { code, startList: [...list] };
        setReorderAnnouncement(`Grabbed ${country.name} at position ${index + 1} of ${list.length}. Use Up or Down arrow keys to move, Space to drop, Escape to cancel.`);
      }
      return;
    }

    if (event.key === 'Escape' && isGrabbed) {
      event.preventDefault();
      const snapshot = keyboardGrabStartRef.current;
      setKeyboardGrabCode(null);
      keyboardGrabStartRef.current = null;
      if (snapshot?.code === code && Array.isArray(snapshot.startList)) {
        const restoredIdx = snapshot.startList.findIndex((c) => c.code === code);
        suppressBlurRef.current = true;
        setLocalCountries(snapshot.startList);
        setReorderAnnouncement(`Cancelled reordering. Restored ${country.name} to position ${restoredIdx + 1}.`);
        focusDragHandle(code);
      }
      return;
    }

    if ((isGrabbed || event.altKey) && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      const targetIndex = event.key === 'ArrowUp' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= list.length) return;
      const nextList = reorderCountryArray(list, index, targetIndex);
      suppressBlurRef.current = true;
      commitCountryReorder(
        nextList,
        `Moved ${country.name} to position ${targetIndex + 1} of ${nextList.length}. Auto-saving.`
      );
      focusDragHandle(code);
    }
  }, [commitCountryReorder, focusDragHandle, keyboardGrabCode, reorderCountryArray]);

  const handleHandleBlur = useCallback((code) => {
    if (suppressBlurRef.current) return;
    if (keyboardGrabCode === code) {
      setKeyboardGrabCode(null);
      keyboardGrabStartRef.current = null;
    }
  }, [keyboardGrabCode]);

  // Remove custom country
  const handleRemoveCountry = (code) => {
    setLocalCountries((prev) => prev.filter((c) => c.code !== code || c.isBase));
  };

  // Add country (from presets or custom fields)
  const handleAddCountry = () => {
    let newCountry = null;
    const numMarkup = parseFloat(customMarkup);
    const validMarkup = isNaN(numMarkup) ? 10 : numMarkup;
    const numShipping = parseFloat(customShippingFee);
    const validShipping = isNaN(numShipping) ? 0 : Math.max(0, numShipping);
    const validUnit = customShippingUnit === 'g' ? 'g' : 'kg';

    if (isCustomMode) {
      const code = (customFields.code || '').trim().toUpperCase();
      const name = (customFields.name || '').trim();
      const currency = (customFields.currency || '').trim().toUpperCase();
      const currencySymbol = (customFields.currencySymbol || customFields.currency || '').trim();
      const flag = (customFields.flag || '🌐').trim();

      if (!code || !name || !currency) {
        setSaveStatus({ type: 'error', message: 'Please fill in Country Name, Code (2 letters), and Currency.' });
        setTimeout(() => setSaveStatus({ type: '', message: '' }), 4000);
        return;
      }

      if (countries.some((c) => c.code.toUpperCase() === code)) {
        setSaveStatus({ type: 'error', message: `Country code ${code} is already configured.` });
        setTimeout(() => setSaveStatus({ type: '', message: '' }), 4000);
        return;
      }

      newCountry = {
        code,
        name,
        currency,
        currencySymbol: currencySymbol || currency,
        flag: flag || '🌐',
        markupPercent: validMarkup,
        shippingFee: validShipping,
        shippingRate: validShipping,
        shippingUnit: validUnit,
        enabled: true,
        isBase: false,
      };
    } else {
      if (!selectedPresetCode) return;
      const preset = ALL_EXISTING_COUNTRIES.find((c) => c.code === selectedPresetCode) ||
        PRESET_ADDITIONAL_COUNTRIES.find((c) => c.code === selectedPresetCode);
      if (!preset) return;

      if (countries.some((c) => c.code === preset.code)) {
        setSaveStatus({ type: 'error', message: `${preset.name} is already configured.` });
        setTimeout(() => setSaveStatus({ type: '', message: '' }), 4000);
        return;
      }

      newCountry = {
        ...preset,
        markupPercent: validMarkup,
        shippingFee: validShipping,
        shippingRate: validShipping,
        shippingUnit: validUnit,
        enabled: true,
        isBase: false,
      };
    }

    isInitializedRef.current = true;
    saveDelayRef.current = 150;
    setLocalCountries((prev) => sortCountriesIndiaFirst([...prev, newCountry]));
    setSelectedPresetCode('');
    setCustomFields({ code: '', name: '', currency: '', currencySymbol: '', flag: '🌐' });
    setCustomShippingFee('0');
    setCustomShippingUnit('kg');
    setIsCustomMode(false);
    setShowAddModal(false);
    setSaveStatus({ type: 'success', message: `Added ${newCountry.name} in alphabetical order. Auto-saving...` });
    setTimeout(() => setSaveStatus({ type: '', message: '' }), 4000);
  };

  // Refresh Exchange Rates from server API
  const handleRefreshRates = async () => {
    setIsRefreshingRates(true);
    setSaveStatus({ type: '', message: '' });

    try {
      const session = (await supabase?.auth.getSession())?.data?.session;
      const token = session?.access_token;

      const res = await fetch('/api/admin/country-pricing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action: 'refresh_exchange_rates' }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to refresh rates.');
      }

      setLocalRates(data.exchangeRates);
      setLocalMeta(data.exchangeRateMeta);
      setExchangeRates(data.exchangeRates, data.exchangeRateMeta);
      setSaveStatus({ type: 'success', message: 'Exchange rates refreshed successfully.' });
    } catch (err) {
      console.error('Refresh rates error:', err);
      setSaveStatus({ type: 'error', message: err.message || 'Failed to refresh rates.' });
    } finally {
      setIsRefreshingRates(false);
      setTimeout(() => setSaveStatus({ type: '', message: '' }), 4000);
    }
  };

  // Save country configurations to database (Direct Supabase + API sync)
  const executeSave = async (countriesToSave = latestCountriesRef.current, isAuto = false) => {
    if (!countriesToSave || !countriesToSave.length) return;

    const currentHash = serializeCountriesForDiff(countriesToSave);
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
      setSaveStatus({ type: '', message: '' });
    }

    try {
      let clientDbSaved = false;

      // 1. Direct write from client to Supabase country_pricing_configs
      if (supabase) {
        try {
          const rowsToUpsert = countriesToSave.map((c, index) => ({
            code: c.code.toUpperCase(),
            name: c.name,
            currency: c.currency.toUpperCase(),
            currency_symbol: c.currencySymbol || c.currency,
            markup_percent: Number(c.markupPercent) || 0,
            flag: c.flag || '🌐',
            enabled: c.enabled !== false,
            is_base: Boolean(c.isBase),
            sort_order: index + 1,
            updated_at: new Date().toISOString(),
          }));

          const { error: dbError } = await supabase
            .from('country_pricing_configs')
            .upsert(rowsToUpsert, { onConflict: 'code' });

          if (!dbError) {
            clientDbSaved = true;
            // Clean up removed countries
            const currentCodes = countriesToSave.map((c) => c.code.toUpperCase());
            const { data: existingRows } = await supabase
              .from('country_pricing_configs')
              .select('code, is_base');

            if (Array.isArray(existingRows)) {
              const toDelete = existingRows
                .filter((r) => !r.is_base && !currentCodes.includes(r.code))
                .map((r) => r.code);

              if (toDelete.length > 0) {
                await supabase
                  .from('country_pricing_configs')
                  .delete()
                  .in('code', toDelete);
              }
            }
          }
        } catch (dbErr) {
          console.warn('Client-side Supabase note:', dbErr);
        }
      }

      // 2. Also call the Edge API endpoint with session token (preserves shippingRate, shippingUnit, shippingFee)
      const session = (await supabase?.auth.getSession())?.data?.session;
      const token = session?.access_token;

      const res = await fetch('/api/admin/country-pricing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'save_country_pricing',
          countries: countriesToSave,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        if (!clientDbSaved) {
          throw new Error(data.error || 'Failed to save country pricing in Supabase.');
        }
      }

      lastSavedHashRef.current = serializeCountriesForDiff(countriesToSave);
      setCountries(countriesToSave);
      setAutoSaveStatus('saved');
      setLastSavedTime(new Date());

      if (!isAuto) {
        setSaveStatus({ type: 'success', message: 'Country pricing configuration saved successfully in Supabase.' });
        setTimeout(() => setSaveStatus({ type: '', message: '' }), 4000);
      }
    } catch (err) {
      console.error('Save error:', err);
      setAutoSaveStatus('error');
      setSaveStatus({ type: 'error', message: err.message || 'Failed to save changes.' });
      setTimeout(() => setSaveStatus({ type: '', message: '' }), 5000);
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);

      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        executeSave(latestCountriesRef.current, true);
      }
    }
  };

  // Immediate manual save trigger
  const handleManualSave = async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    await executeSave(latestCountriesRef.current, false);
  };

  // Calculated preview simulation
  const previewCalculation = useMemo(() => {
    const targetCountry = countries.find((c) => c.code === previewCountryCode) || countries[0];
    return getLocalizedPrice(previewBasePrice, targetCountry, exchangeRates);
  }, [previewBasePrice, previewCountryCode, countries, exchangeRates]);

  const availablePresets = useMemo(() => {
    const existingCodes = new Set(countries.map((c) => c.code?.toUpperCase()));
    return ALL_EXISTING_COUNTRIES.filter((c) => !c.isBase && !existingCodes.has(c.code?.toUpperCase()));
  }, [countries]);

  // Clean provider display
  const providerDisplay = useMemo(() => {
    const raw = exchangeMeta?.provider || '';
    if (raw.includes('exchangerate-api')) return 'ExchangeRate-API';
    return raw || 'Live Provider';
  }, [exchangeMeta?.provider]);

  // Formatted last updated
  const formattedLastUpdated = useMemo(() => {
    if (!exchangeMeta?.lastUpdated) return 'Just now';
    try {
      const d = new Date(exchangeMeta.lastUpdated);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' });
    } catch {
      return 'Recently';
    }
  }, [exchangeMeta?.lastUpdated]);

  const handleOpenShippingRates = () => {
    if (typeof onOpenShippingRates === 'function') {
      onOpenShippingRates();
      return;
    }
    if (typeof setActiveTab === 'function') {
      setActiveTab('shipping-rates');
      return;
    }
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('weave365_admin_active_tab', 'shipping-rates');
        const url = new URL(window.location.href);
        url.searchParams.set('tab', 'shipping-rates');
        window.history.pushState({}, '', url.toString());
        window.dispatchEvent(new PopStateEvent('popstate'));
      } catch {}
    }
  };

  if (loading) {
    return (
      <AdminLoadingScreen
        title="Loading Country Pricing..."
        subtitle="Fetching international currency rules and regional markups…"
      />
    );
  }

  return (
    <div className="cpa-container">
      {/* 1. Header */}
      <header className="cpa-header">
        <div className="cpa-header-info">
          <h1 className="cpa-title">
            <CurrencyDollarIcon size={20} className="cpa-title-icon" /> Country Pricing &amp; Currency
          </h1>
          <p className="cpa-subtitle">
            Configure international currencies, dynamic exchange rates, and country-specific markups.
          </p>
        </div>

        <div className="cpa-header-actions">
          {/* Accessible Auto-save Status Indicator */}
          <div
            className={`cpa-autosave-indicator cpa-autosave-${autoSaveStatus}`}
            role="status"
            aria-live="polite"
            title={
              autoSaveStatus === 'saving'
                ? 'Saving changes to database...'
                : autoSaveStatus === 'unsaved'
                ? 'Unsaved changes (will auto-save in a moment)'
                : autoSaveStatus === 'error'
                ? 'Auto-save failed — click Save Changes to retry'
                : 'All changes are automatically saved'
            }
          >
            {autoSaveStatus === 'saving' && (
              <>
                <Loader2 size={13} className="cpa-spin" />
                <span>Saving...</span>
              </>
            )}
            {autoSaveStatus === 'unsaved' && (
              <>
                <span className="cpa-autosave-dot" />
                <span>Unsaved changes</span>
              </>
            )}
            {autoSaveStatus === 'saved' && (
              <>
                <CheckCircle2 size={13} className="cpa-autosave-check" />
                <span>{lastSavedTime ? 'Saved' : 'Auto-save active'}</span>
              </>
            )}
            {autoSaveStatus === 'error' && (
              <>
                <AlertCircle size={13} className="cpa-autosave-alert" />
                <span>Save failed</span>
              </>
            )}
          </div>

          <button
            type="button"
            className="cpa-btn cpa-btn-secondary"
            onClick={handleRefreshRates}
            disabled={isRefreshingRates}
          >
            <RefreshCw size={14} className={isRefreshingRates ? 'cpa-spin' : ''} />
            <span>{isRefreshingRates ? 'Refreshing...' : 'Refresh Rates'}</span>
          </button>

          <button
            type="button"
            className={`cpa-btn ${autoSaveStatus === 'unsaved' || autoSaveStatus === 'error' ? 'cpa-btn-primary' : 'cpa-btn-secondary'}`}
            onClick={handleManualSave}
            disabled={isSaving}
          >
            {isSaving ? (
              <>
                <Loader2 size={14} className="cpa-spin" />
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
      {saveStatus.message && (
        <div className={`cpa-notice ${saveStatus.type === 'error' ? 'cpa-notice-error' : 'cpa-notice-success'}`}>
          {saveStatus.type === 'error' ? <AlertCircle size={16} /> : <Check size={16} />}
          <span>{saveStatus.message}</span>
        </div>
      )}

      {/* 2. Top Two-Column Grid: Exchange Rates & Price Simulator */}
      <div className="cpa-top-grid">
        {/* Exchange Rates Card */}
        <section className="cpa-card">
          <div className="cpa-card-header">
            <h2 className="cpa-card-title">
              <TrendingUp size={16} className="cpa-card-title-icon" /> Live Exchange Rates
            </h2>
            <span className="cpa-badge-subtle">
              {exchangeMeta?.cacheStatus || 'Active'}
            </span>
          </div>

          <div className="cpa-card-meta-inline">
            <span className="cpa-meta-item">
              <span>Provider:</span> <strong className="cpa-meta-strong">{providerDisplay}</strong>
            </span>
            <span className="cpa-meta-sep">·</span>
            <span className="cpa-meta-item">
              <span>Base Currency:</span> <strong className="cpa-meta-strong">INR (₹)</strong>
            </span>
            <span className="cpa-meta-sep">·</span>
            <span className="cpa-meta-item">
              <span>Updated:</span> <span className="cpa-meta-strong">{formattedLastUpdated}</span>
            </span>
            <span className="cpa-meta-sep">·</span>
            <span className="cpa-meta-item">
              <span>TTL:</span> <span className="cpa-meta-strong">6 Hours</span>
            </span>
          </div>

          <div className="cpa-rates-grid">
            {['USD', 'EUR', 'GBP', 'AED', 'SAR', 'QAR'].map((curr) => {
              const rate = exchangeRates?.[curr];
              const reversedRate = typeof rate === 'number' && rate > 0 ? 1 / rate : null;
              return (
                <div key={curr} className="cpa-rate-chip">
                  <span className="cpa-rate-chip-pair">{curr} → INR</span>
                  <span className="cpa-rate-chip-val">
                    {typeof reversedRate === 'number' ? `₹${reversedRate.toFixed(2)}` : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Price Simulator Card */}
        <section className="cpa-card">
          <div className="cpa-card-header">
            <h2 className="cpa-card-title">
              <Calculator size={16} className="cpa-card-title-icon" /> Price Simulator
            </h2>
            <span style={{ fontSize: 'var(--admin-font-size-12, 0.75rem)', color: 'var(--admin-text-dim, #94a3b8)' }}>Preview calculation</span>
          </div>

          <div className="cpa-sim-inputs">
            <div className="cpa-field-group">
              <label htmlFor="cpa-base-price" className="cpa-label">Base Price (INR ₹)</label>
              <input
                id="cpa-base-price"
                type="number"
                className="cpa-input"
                value={previewBasePrice}
                onChange={(e) => setPreviewBasePrice(Math.max(0, Number(e.target.value) || 0))}
                min="0"
                step="100"
              />
            </div>

            <div className="cpa-field-group">
              <label htmlFor="cpa-preview-country" className="cpa-label">Target Country</label>
              <select
                id="cpa-preview-country"
                className="cpa-input cpa-select"
                value={previewCountryCode}
                onChange={(e) => setPreviewCountryCode(e.target.value)}
              >
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name} ({c.currency})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Clean Breakdown without nested card */}
          <div className="cpa-sim-breakdown">
            <div className="cpa-sim-row">
              <span>Base Product Price</span>
              <span className="cpa-sim-val">₹{previewBasePrice.toLocaleString('en-IN')}</span>
            </div>

            <div className="cpa-sim-row">
              <span>
                Country Markup ({previewCalculation.markupPercent > 0 ? `+${previewCalculation.markupPercent}%` : `${previewCalculation.markupPercent}%`})
              </span>
              <span className="cpa-sim-val">₹{previewCalculation.markedUpBasePrice.toLocaleString('en-IN')}</span>
            </div>

            <div className="cpa-sim-row">
              <span>
                Exchange Rate {previewCalculation.currency === 'INR' ? '(1 INR)' : `(1 ${previewCalculation.currency})`}
              </span>
              <span className="cpa-sim-val">
                {previewCalculation.currency === 'INR' 
                  ? '₹1.00' 
                  : (typeof previewCalculation.exchangeRate === 'number' && previewCalculation.exchangeRate > 0
                      ? `₹${(1 / previewCalculation.exchangeRate).toFixed(2)}`
                      : '—'
                    )
                }
              </span>
            </div>

            <div className="cpa-sim-row">
              <span>
                {(() => {
                  const targetCountry = countries.find((c) => c.code === previewCountryCode) || countries[0];
                  const isDomesticIndia = Boolean(targetCountry?.isBase || String(targetCountry?.code || '').toUpperCase() === 'IN');
                  return isDomesticIndia ? 'Standard Delivery / Shipping Fee' : 'International Shipping (Zone Slabs / Fallback)';
                })()}
              </span>
              <span className="cpa-sim-val">
                {(() => {
                  const targetCountry = countries.find((c) => c.code === previewCountryCode) || countries[0];
                  const isDomesticIndia = Boolean(targetCountry?.isBase || String(targetCountry?.code || '').toUpperCase() === 'IN');
                  const fee = Number(targetCountry?.shippingRate ?? targetCountry?.shippingFee ?? 0);
                  const unit = targetCountry?.shippingUnit || 'kg';
                  if (!isDomesticIndia) {
                    if (fee <= 0) return 'Configured in Shipping Rates tab';
                    if (typeof previewCalculation.exchangeRate === 'number' && previewCalculation.exchangeRate > 0) {
                      const loc = (fee * previewCalculation.exchangeRate).toFixed(2);
                      return `Fallback: ₹${fee.toLocaleString('en-IN')} / ${unit} (≈ ${previewCalculation.currencySymbol || previewCalculation.currency} ${loc} / ${unit})`;
                    }
                    return `Fallback: ₹${fee.toLocaleString('en-IN')} / ${unit}`;
                  }
                  if (fee === 0) return 'FREE';
                  if (previewCalculation.currency === 'INR') return `₹${fee.toLocaleString('en-IN')} / ${unit}`;
                  if (typeof previewCalculation.exchangeRate === 'number' && previewCalculation.exchangeRate > 0) {
                    const loc = (fee * previewCalculation.exchangeRate).toFixed(2);
                    return `₹${fee.toLocaleString('en-IN')} / ${unit} (≈ ${previewCalculation.currencySymbol || previewCalculation.currency} ${loc} / ${unit})`;
                  }
                  return `₹${fee.toLocaleString('en-IN')} / ${unit}`;
                })()}
              </span>
            </div>

            <div className="cpa-sim-total">
              <span className="cpa-sim-total-label">Estimated Local Price</span>
              <span className="cpa-sim-total-val">{previewCalculation.formatted}</span>
            </div>
          </div>

          <p className="cpa-sim-footnote">
            Base product prices in the database remain unchanged.
          </p>
        </section>
      </div>

      {/* 3. Country Markup & Currency Table Card */}
      <section className={`cpa-table-card${draggingCode ? ' cpa-is-dragging' : ''}`}>
        <div className="cpa-sr-only" role="status" aria-live="polite" aria-atomic="true">
          {reorderAnnouncement}
        </div>
        <div className="cpa-table-card-header">
          <div className="cpa-table-card-info">
            <h2 className="cpa-table-title">Country Configurations</h2>
            <p className="cpa-table-subtitle">
              Set country-specific markups, India domestic delivery rates, and localized storefront availability. Drag the handle in Actions to reorder rows.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="cpa-btn cpa-btn-secondary"
              onClick={handleOpenShippingRates}
            >
              <Globe size={14} />
              <span>Shipping Rates</span>
              <ArrowRight size={13} />
            </button>

            {availablePresets.length > 0 && (
              <button
                type="button"
                className="cpa-btn cpa-btn-secondary"
                onClick={() => setShowAddModal(true)}
              >
                <Plus size={14} />
                <span>Add Country</span>
              </button>
            )}
          </div>
        </div>

        <div className="cpa-table-wrap">
          <table className="cpa-table">
            <thead>
              <tr>
                <th className="cpa-col-serial">#</th>
                <th>Country</th>
                <th>Currency</th>
                <th>Price Markup</th>
                <th>Delivery / Shipping</th>
                <th>Exchange Rate</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody ref={tbodyRef}>
              {countries.map((country, index) => {
                const currentRate = exchangeRates?.[country.currency] || (country.currency === 'INR' ? 1 : null);
                const isDragging = draggingCode === country.code;
                const isKeyboardGrabbed = keyboardGrabCode === country.code;
                const dropEdge = dropIndicator?.index === index ? dropIndicator.edge : null;

                return (
                  <tr
                    key={country.code}
                    className={[
                      isDragging ? 'cpa-row-dragging' : '',
                      isKeyboardGrabbed ? 'cpa-row-grabbed' : '',
                    ].filter(Boolean).join(' ')}
                    data-drop-edge={dropEdge || undefined}
                  >
                    {/* Serial Number Cell */}
                    <td className="cpa-serial-cell">{index + 1}</td>

                    {/* Country Cell: Flag · 2-Letter Code · Country Name */}
                    <td>
                      <div className="cpa-country-cell">
                        <span
                          className={`cpa-flag-icon fi fi-${String(country.code || '').trim().toLowerCase()}`}
                          role="img"
                          aria-label={`${country.name} flag`}
                        />
                        <span className="cpa-country-code">{country.code}</span>
                        <span className="cpa-country-name">{country.name}</span>
                      </div>
                    </td>

                    {/* Currency Cell */}
                    <td>
                      <div className="cpa-curr-wrap">
                        <span className="cpa-curr-name">{country.currency} ({country.currencySymbol})</span>
                        {country.isBase && (
                          <span className="cpa-base-badge">
                            <Lock size={10} /> Base
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Markup Percentage Suffix Input */}
                    <td>
                      <div className="cpa-markup-input-wrap">
                        <input
                          type="number"
                          className="cpa-markup-input"
                          value={country.markupPercent}
                          onChange={(e) => handleMarkupChange(country.code, e.target.value)}
                          step="1"
                          disabled={country.isBase}
                          aria-label={`Markup for ${country.name}`}
                        />
                        <span className="cpa-markup-suffix">%</span>
                      </div>
                    </td>

                    {/* Delivery / Shipping Fee */}
                    <td>
                      {(() => {
                        const isDomesticIndia = Boolean(country.isBase || String(country.code || '').toUpperCase() === 'IN');
                        const fee = Number(country.shippingRate ?? country.shippingFee ?? 0);
                        const unit = country.shippingUnit || 'kg';
                        const rate = exchangeRates?.[country.currency];
                        const converted = typeof rate === 'number' && rate > 0 ? (fee * rate).toFixed(2) : null;

                        if (isDomesticIndia) {
                          return (
                            <div className="cpa-shipping-cell-wrap">
                              <div className="cpa-shipping-controls-row">
                                <div className="cpa-shipping-input-wrap">
                                  <span className="cpa-shipping-prefix">₹</span>
                                  <input
                                    type="number"
                                    className="cpa-shipping-input"
                                    value={country.shippingRate ?? country.shippingFee ?? 0}
                                    onChange={(e) => handleShippingChange(country.code, e.target.value)}
                                    placeholder="0 (Free)"
                                    min="0"
                                    step={unit === 'g' ? '0.1' : '50'}
                                    aria-label={`Delivery rate for ${country.name}`}
                                  />
                                </div>
                                <select
                                  className="cpa-shipping-unit-select"
                                  value={unit}
                                  onChange={(e) => handleShippingUnitChange(country.code, e.target.value)}
                                  aria-label={`Shipping unit for ${country.name}`}
                                >
                                  <option value="kg">/ kg</option>
                                  <option value="g">/ g</option>
                                </select>
                              </div>
                              <span className="cpa-shipping-converted">
                                {fee === 0 ? 'Free Delivery' : `₹${fee} / ${unit}`}
                              </span>
                            </div>
                          );
                        }

                        return (
                          <div className="cpa-shipping-cell-wrap">
                            <button
                              type="button"
                              onClick={handleOpenShippingRates}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '2px 8px',
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                color: 'var(--admin-info-text, #1e40af)',
                                background: 'var(--admin-info-bg, #eff6ff)',
                                border: '1px solid var(--admin-info-border, #bfdbfe)',
                                borderRadius: 'var(--admin-radius-full, 9999px)',
                                cursor: 'pointer',
                                width: 'fit-content',
                                fontFamily: 'inherit',
                                lineHeight: 1.35,
                              }}
                              title={`Manage ${country.name} courier zones & weight slabs in Shipping Rates`}
                            >
                              <Globe size={11} />
                              <span>Shipping Rates</span>
                              <ArrowRight size={11} />
                            </button>

                            <div className="cpa-shipping-controls-row">
                              <div className="cpa-shipping-input-wrap" title="Optional legacy fallback rate when no partner zone slab applies">
                                <span className="cpa-shipping-prefix">₹</span>
                                <input
                                  type="number"
                                  className="cpa-shipping-input"
                                  value={country.shippingRate ?? country.shippingFee ?? ''}
                                  onChange={(e) => handleShippingChange(country.code, e.target.value)}
                                  placeholder="Fallback"
                                  min="0"
                                  step={unit === 'g' ? '0.1' : '50'}
                                  aria-label={`Fallback shipping rate for ${country.name}`}
                                />
                              </div>
                              <select
                                className="cpa-shipping-unit-select"
                                value={unit}
                                onChange={(e) => handleShippingUnitChange(country.code, e.target.value)}
                                aria-label={`Fallback shipping unit for ${country.name}`}
                              >
                                <option value="kg">/ kg</option>
                                <option value="g">/ g</option>
                              </select>
                            </div>
                            <span className="cpa-shipping-converted">
                              {fee === 0
                                ? 'Zone Slabs / Quote Required'
                                : converted
                                  ? `Fallback: ₹${fee} / ${unit} (≈ ${country.currencySymbol || country.currency} ${converted} / ${unit})`
                                  : `Fallback: ₹${fee} / ${unit}`}
                            </span>
                          </div>
                        );
                      })()}
                    </td>

                    {/* Exchange Rate */}
                    <td>
                      <div className="cpa-fx-rate-cell">
                        {country.currency === 'INR' ? (
                          <span className="cpa-fx-rate-val">Base (₹1.00)</span>
                        ) : (
                          <>
                            <span className="cpa-fx-rate-base">1 {country.currency} = </span>
                            <span className="cpa-fx-rate-val">
                              {typeof currentRate === 'number' && currentRate > 0 
                                ? `₹${(1 / currentRate).toFixed(2)}` 
                                : '—'}
                            </span>
                          </>
                        )}
                      </div>
                    </td>

                    {/* Switch Toggle (Replaces ugly HTML checkbox) */}
                    <td>
                      <div className="cpa-switch-wrap">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={country.enabled}
                          className={`cpa-switch ${country.enabled ? 'active' : ''}`}
                          onClick={() => handleToggleEnabled(country.code)}
                          disabled={country.isBase}
                          title={
                            country.isBase
                              ? 'Base country is permanently active'
                              : (country.enabled ? 'Click to disable' : 'Click to enable')
                          }
                        >
                          <span className="cpa-switch-thumb" />
                        </button>
                        <span className={`cpa-switch-label ${country.enabled ? 'active' : ''}`}>
                          {country.enabled ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="cpa-actions-td">
                      <div className="cpa-actions-wrap">
                        <button
                          type="button"
                          ref={(el) => {
                            if (el) handleRefs.current.set(country.code, el);
                            else handleRefs.current.delete(country.code);
                          }}
                          className={`cpa-drag-handle${isKeyboardGrabbed ? ' is-grabbed' : ''}`}
                          onPointerDown={(e) => handleDragPointerDown(e, index, country.code)}
                          onKeyDown={(e) => handleDragKeyDown(e, index, country.code)}
                          onBlur={() => handleHandleBlur(country.code)}
                          aria-label={`Reorder ${country.name} (row ${index + 1} of ${countries.length}). Press Space to grab, Arrow Up or Down to move, or drag vertically.`}
                          aria-pressed={isKeyboardGrabbed}
                          title="Drag to reorder (or Space + Arrow Up/Down)"
                        >
                          <GripVertical size={15} aria-hidden="true" />
                        </button>
                        {!country.isBase ? (
                          <button
                            type="button"
                            className="cpa-icon-btn"
                            onClick={() => handleRemoveCountry(country.code)}
                            title={`Remove ${country.name}`}
                            aria-label={`Remove ${country.name}`}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        ) : (
                          <span className="cpa-action-spacer" aria-hidden="true" />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Add Supported Country Modal */}
      {showAddModal && (
        <div className="cpa-modal-overlay" onClick={() => setShowAddModal(false)}>
          <div className="cpa-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="cpa-modal-header">
              <h3 className="cpa-modal-title">Add Supported Country</h3>
              <button
                type="button"
                className="cpa-modal-close"
                onClick={() => setShowAddModal(false)}
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>

            <div className="cpa-modal-body">
              {/* Toggle Mode: Preset vs Custom */}
              <div style={{ display: 'flex', gap: 'var(--admin-space-2, 8px)', borderBottom: '1px solid var(--admin-border, #e2e8f0)', paddingBottom: 'var(--admin-space-2, 10px)' }}>
                <button
                  type="button"
                  className={`cpa-btn ${!isCustomMode ? 'cpa-btn-primary' : 'cpa-btn-secondary'}`}
                  style={{ fontSize: 'var(--admin-font-size-12, 0.75rem)', padding: 'var(--admin-space-1, 4px) var(--admin-space-2, 10px)' }}
                  onClick={() => setIsCustomMode(false)}
                >
                  Quick Presets
                </button>
                <button
                  type="button"
                  className={`cpa-btn ${isCustomMode ? 'cpa-btn-primary' : 'cpa-btn-secondary'}`}
                  style={{ fontSize: 'var(--admin-font-size-12, 0.75rem)', padding: 'var(--admin-space-1, 4px) var(--admin-space-2, 10px)' }}
                  onClick={() => setIsCustomMode(true)}
                >
                  Custom Country
                </button>
              </div>

              {!isCustomMode ? (
                <div className="cpa-field-group">
                  <label htmlFor="cpa-select-country" className="cpa-label">Select Country</label>
                  <select
                    id="cpa-select-country"
                    className="cpa-input cpa-select"
                    value={selectedPresetCode}
                    onChange={(e) => setSelectedPresetCode(e.target.value)}
                  >
                    <option value="">Choose a country...</option>
                    {availablePresets.map((preset) => (
                      <option key={preset.code} value={preset.code}>
                        {preset.flag} {preset.name} ({preset.currency} {preset.currencySymbol})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px', gap: 'var(--admin-space-2, 8px)' }}>
                    <div className="cpa-field-group">
                      <label className="cpa-label">Country Name</label>
                      <input
                        type="text"
                        className="cpa-input"
                        placeholder="e.g. Germany"
                        value={customFields.name}
                        onChange={(e) => setCustomFields({ ...customFields, name: e.target.value })}
                      />
                    </div>
                    <div className="cpa-field-group">
                      <label className="cpa-label">Code (ISO)</label>
                      <input
                        type="text"
                        className="cpa-input"
                        placeholder="DE"
                        maxLength="3"
                        style={{ textTransform: 'uppercase' }}
                        value={customFields.code}
                        onChange={(e) => setCustomFields({ ...customFields, code: e.target.value.toUpperCase() })}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 70px 60px', gap: 'var(--admin-space-2, 8px)' }}>
                    <div className="cpa-field-group">
                      <label className="cpa-label">Currency Code</label>
                      <input
                        type="text"
                        className="cpa-input"
                        placeholder="EUR"
                        maxLength="4"
                        style={{ textTransform: 'uppercase' }}
                        value={customFields.currency}
                        onChange={(e) => setCustomFields({ ...customFields, currency: e.target.value.toUpperCase() })}
                      />
                    </div>
                    <div className="cpa-field-group">
                      <label className="cpa-label">Symbol</label>
                      <input
                        type="text"
                        className="cpa-input"
                        placeholder="€"
                        value={customFields.currencySymbol}
                        onChange={(e) => setCustomFields({ ...customFields, currencySymbol: e.target.value })}
                      />
                    </div>
                    <div className="cpa-field-group">
                      <label className="cpa-label">Flag</label>
                      <input
                        type="text"
                        className="cpa-input"
                        placeholder="🇩🇪"
                        value={customFields.flag}
                        onChange={(e) => setCustomFields({ ...customFields, flag: e.target.value })}
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="cpa-field-group">
                <label htmlFor="cpa-markup-percentage" className="cpa-label">Markup Percentage (%)</label>
                <div className="cpa-markup-input-wrap" style={{ width: '100%' }}>
                  <input
                    id="cpa-markup-percentage"
                    type="number"
                    className="cpa-markup-input"
                    value={customMarkup}
                    onChange={(e) => setCustomMarkup(e.target.value)}
                    placeholder="10"
                    style={{ textAlign: 'left', paddingRight: 'var(--admin-space-8, 2rem)' }}
                  />
                  <span className="cpa-markup-suffix">%</span>
                </div>
                <span style={{ fontSize: 'var(--admin-font-size-12, 0.75rem)', color: 'var(--admin-text-dim, #94a3b8)' }}>
                  Applied to the base INR product price before currency conversion.
                </span>
              </div>

              <div className="cpa-field-group">
                <label htmlFor="cpa-shipping-charge" className="cpa-label">Fallback Shipping Charge (Optional Rate & Unit)</label>
                <div className="cpa-shipping-controls-row" style={{ width: '100%', gap: '8px' }}>
                  <div className="cpa-shipping-input-wrap" style={{ flex: 1 }}>
                    <span className="cpa-shipping-prefix">₹</span>
                    <input
                      id="cpa-shipping-charge"
                      type="number"
                      className="cpa-shipping-input"
                      value={customShippingFee}
                      onChange={(e) => setCustomShippingFee(e.target.value)}
                      placeholder="0 (Use Shipping Rates Tab / Quote)"
                      min="0"
                      step={customShippingUnit === 'g' ? '0.1' : '50'}
                      style={{ textAlign: 'left', paddingLeft: '1.75rem' }}
                    />
                  </div>
                  <select
                    className="cpa-shipping-unit-select"
                    value={customShippingUnit}
                    onChange={(e) => setCustomShippingUnit(e.target.value)}
                    style={{ height: '38px', padding: '0.45rem 1.75rem 0.45rem 0.75rem' }}
                    aria-label="Shipping weight unit"
                  >
                    <option value="kg">per kilogram (/ kg)</option>
                    <option value="g">per gram (/ g)</option>
                  </select>
                </div>
                <span style={{ fontSize: 'var(--admin-font-size-12, 0.75rem)', color: 'var(--admin-text-dim, #94a3b8)' }}>
                  International shipping uses partner zone slabs in the Shipping Rates tab. Leave 0 to require a manual quote if unmapped.
                </span>
              </div>
            </div>

            <div className="cpa-modal-footer">
              <button
                type="button"
                className="cpa-btn cpa-btn-secondary"
                onClick={() => {
                  setShowAddModal(false);
                  setIsCustomMode(false);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="cpa-btn cpa-btn-primary"
                disabled={!isCustomMode ? !selectedPresetCode : (!customFields.code || !customFields.name || !customFields.currency)}
                onClick={handleAddCountry}
              >
                Add Country
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

