/**
 * @file VendorApplications.jsx
 * @description Modern Vendor Onboarding & Loom Management Portal for Weave365 Admin.
 * Displays all registered artisan weavers & vendor partners, assigns unique Loom Codes (V01, V02...),
 * inspects contact & location data, coordinates inventory catalog sync, and allows bulk toggling
 * (enable / disable) of all products belonging to a vendor.
 *
 * @module views/admin/VendorApplications
 */

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Store,
  Users,
  Boxes,
  Copy,
  Check,
  Search,
  RefreshCw,
  Phone,
  MapPin,
  Tag,
  ExternalLink,
  Plus,
  Edit3,
  FileSpreadsheet,
  PackageCheck,
  Layers,
  Eye,
  EyeOff,
  Power,
} from '../../components/icons.jsx';
import { PRICE_GROUPS, isVendorProfile } from '../../utils/buyerAccess.js';
import {
  getVendorStockLocal,
  batchSaveVendorStock,
  VENDOR_STOCK_UPDATED_EVENT,
} from '../../utils/vendorStockService.js';
import { fallbackProductImage, formatMoney } from '../../storefrontShared.jsx';
import { isSupabaseConfigured, supabase } from '../../supabaseClient.js';
import { SellerUploadsModeration } from './SellerUploadsModeration.jsx';
import AdminLoadingScreen from './AdminLoadingScreen.jsx';

const EMPTY_VENDOR_PRODUCTS_INFO = {
  products: [],
  total: 0,
  hiddenCount: 0,
  archivedCount: 0,
  draftCount: 0,
  visibleCount: 0,
  allHidden: false,
  allDraft: false,
  allVisible: false,
};

function mapDbStockStatusToOverride(stockStatus) {
  if (stockStatus === 'out_of_stock') return 'out-of-stock';
  if (stockStatus === 'made_to_order') return 'pre-order';
  return 'ready-stock';
}

function getProductKey(product) {
  return product?.legacy_id || product?.sku || product?.id || product?.groupKey || '';
}

function extractCoverImage(images) {
  if (!Array.isArray(images) || images.length === 0) return '';
  const cover = images.find((img) => img && typeof img === 'object' && img.is_cover) || images[0];
  if (typeof cover === 'string') return cover.trim();
  if (cover && typeof cover === 'object') return String(cover.url || cover.src || '').trim();
  return '';
}

function isProductHidden(product, stockOverrides) {
  const key = getProductKey(product);
  const ov =
    (key && stockOverrides[key]) ||
    (product?.id && stockOverrides[product.id]) ||
    (product?.groupKey && stockOverrides[product.groupKey]) ||
    null;
  if (ov) return ov.stockStatus === 'archived';
  if (product?.status !== undefined) {
    return product.status === 'archived' || product.status === 'draft';
  }
  return Boolean(product?.isArchived);
}

function toTitleCase(str) {
  if (!str) return '';
  return String(str)
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function formatDate(dateInput) {
  if (!dateInput) return 'N/A';
  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return 'N/A';
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'N/A';
  }
}

function formatTime(dateInput) {
  if (!dateInput) return '';
  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

function cleanPhoneDigits(phone) {
  return String(phone || '').replace(/\D/g, '').slice(-10);
}

function normalizeVendorCode(vid) {
  if (!vid || vid === 'all' || vid === 'N/A') return '';
  const clean = String(vid).trim();
  const digits = clean.replace(/\D/g, '');
  if (!digits) return clean.toUpperCase();
  return `V${digits.padStart(2, '0')}`;
}

export default function VendorApplications({
  adminData,
  loadAdminData,
  updateVendorProfile,
  products = [],
  user,
  setActiveTab,
  loading = false,
}) {
  // Local state
  const [subTab, setSubTab] = useState('vendors'); // 'vendors' | 'uploads'
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [codeFilter, setCodeFilter] = useState('all'); // 'all' | 'assigned' | 'unassigned'
  const [sortField, setSortField] = useState('date'); // 'date' | 'name' | 'business' | 'city' | 'code'
  const [sortOrder, setSortOrder] = useState('desc'); // 'desc' | 'asc'
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  // Live stock overrides map
  const [stockOverrides, setStockOverrides] = useState(() => getVendorStockLocal());
  const [togglingVendorId, setTogglingVendorId] = useState(null);

  // Selected vendor for full inspector modal
  const [inspectVendor, setInspectVendor] = useState(null);

  // Quick Code Assign Popover / Modal state
  const [quickCodeVendor, setQuickCodeVendor] = useState(null);
  const [quickCodeInput, setQuickCodeInput] = useState('');

  // Editing state inside inspector
  const [editingCode, setEditingCode] = useState('');
  const [editingPartnerName, setEditingPartnerName] = useState('');
  const [savingAction, setSavingAction] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState({});
  const [refreshing, setRefreshing] = useState(false);

  // Sync live stock updates
  useEffect(() => {
    const handleStockUpdate = (e) => {
      if (e.detail) setStockOverrides(e.detail);
      else setStockOverrides(getVendorStockLocal());
    };
    window.addEventListener(VENDOR_STOCK_UPDATED_EVENT, handleStockUpdate);
    return () => window.removeEventListener(VENDOR_STOCK_UPDATED_EVENT, handleStockUpdate);
  }, []);

  // Extract all vendor profiles
  const allVendors = useMemo(() => {
    const profiles = adminData?.profiles || [];
    return profiles.filter(isVendorProfile);
  }, [adminData?.profiles]);

  // Lightweight admin-scoped product summary from public.products (includes active, draft & archived)
  const [vendorCatalogRows, setVendorCatalogRows] = useState(null);
  const [catalogLoading, setCatalogLoading] = useState(() => Boolean(isSupabaseConfigured && supabase));
  const [inspectorThumbsByCode, setInspectorThumbsByCode] = useState({});
  const fetchSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadVendorCatalogSummary = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setCatalogLoading(false);
      return;
    }
    const seq = ++fetchSeqRef.current;
    setCatalogLoading(true);
    try {
      const PAGE_SIZE = 1000;
      const rows = [];
      let from = 0;

      while (true) {
        const { data, error } = await supabase
          .from('products')
          .select('id, legacy_id, sku, vendor_code, status, stock_status, title')
          .not('vendor_code', 'is', null)
          .neq('vendor_code', '')
          .order('sku', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (error) throw error;
        const batch = Array.isArray(data) ? data : [];
        rows.push(...batch);
        if (batch.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }

      if (mountedRef.current && seq === fetchSeqRef.current) {
        setVendorCatalogRows(rows);
      }
    } catch (err) {
      console.warn('[VendorApplications] Failed to load product summary:', err?.message || err);
    } finally {
      if (mountedRef.current && seq === fetchSeqRef.current) {
        setCatalogLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadVendorCatalogSummary();
  }, [loadVendorCatalogSummary]);

  // Single O(N) pass to index products by normalized vendor code for O(1) lookups
  const vendorProductsMap = useMemo(() => {
    const source = vendorCatalogRows !== null ? vendorCatalogRows : (products || []);
    const grouped = new Map();

    for (const p of source) {
      const pVid = normalizeVendorCode(
        p?.vendor_code || p?.vendorCode || p?.raw?.VID || p?.raw?.vid || p?.vendor || ''
      );
      if (!pVid) continue;

      let entry = grouped.get(pVid);
      if (!entry) {
        entry = {
          products: [],
          total: 0,
          hiddenCount: 0,
          archivedCount: 0,
          draftCount: 0,
          visibleCount: 0,
          allHidden: false,
          allDraft: false,
          allVisible: false,
        };
        grouped.set(pVid, entry);
      }

      entry.products.push(p);
      entry.total += 1;
      const hidden = isProductHidden(p, stockOverrides);
      if (hidden) {
        entry.hiddenCount += 1;
        if (p?.status === 'draft') entry.draftCount += 1;
        else entry.archivedCount += 1;
      }
    }

    for (const entry of grouped.values()) {
      entry.visibleCount = entry.total - entry.hiddenCount;
      entry.allHidden = entry.total > 0 && entry.hiddenCount === entry.total;
      entry.allDraft = entry.total > 0 && entry.draftCount === entry.total;
      entry.allVisible = entry.total > 0 && entry.hiddenCount === 0;
    }

    return grouped;
  }, [vendorCatalogRows, products, stockOverrides]);

  // O(1) helper to fetch vendor product visibility status & counts
  const getVendorProductsInfo = useCallback(
    (vendorCode) => {
      if (!vendorCode) return EMPTY_VENDOR_PRODUCTS_INFO;
      const code = normalizeVendorCode(vendorCode);
      if (!code) return EMPTY_VENDOR_PRODUCTS_INFO;
      return vendorProductsMap.get(code) || EMPTY_VENDOR_PRODUCTS_INFO;
    },
    [vendorProductsMap]
  );

  // Lazy-load up to 8 cover thumbnails only when inspecting a vendor that has products
  useEffect(() => {
    const code = normalizeVendorCode(inspectVendor?.vendor_code);
    const hasProducts = Boolean(code && vendorProductsMap.get(code)?.total > 0);
    if (!hasProducts || !isSupabaseConfigured || !supabase || inspectorThumbsByCode[code]) {
      return undefined;
    }

    let cancelled = false;
    supabase
      .from('products')
      .select('id, legacy_id, sku, title, images')
      .ilike('vendor_code', code)
      .order('sku', { ascending: true })
      .limit(8)
      .then(({ data, error }) => {
        if (cancelled || error || !Array.isArray(data)) return;
        const thumbMap = {};
        for (const row of data) {
          const url = extractCoverImage(row.images);
          if (url) {
            if (row.id) thumbMap[row.id] = url;
            if (row.legacy_id) thumbMap[row.legacy_id] = url;
            if (row.sku) thumbMap[row.sku] = url;
          }
        }
        setInspectorThumbsByCode((prev) => (prev[code] ? prev : { ...prev, [code]: thumbMap }));
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [inspectVendor?.vendor_code, vendorProductsMap, inspectorThumbsByCode]);

  // Toggle all products for a vendor between Visible and Hidden (preserving individual stock status)
  const handleToggleAllVendorProducts = async (vendor) => {
    if (!vendor?.vendor_code || togglingVendorId) return;
    const info = getVendorProductsInfo(vendor.vendor_code);
    if (info.total === 0) {
      alert(`No catalog products currently found with Vendor Code ${vendor.vendor_code}.`);
      return;
    }

    const shouldHide = !info.allHidden;
    const vendorName = vendor.business_name || vendor.full_name || 'Vendor';

    const confirmMsg = shouldHide
      ? `Are you sure you want to HIDE all ${info.total} products for "${vendorName}"?\n\nThey will be archived and completely hidden from the website. Individual Out of Stock and Pre-Order statuses will be preserved.`
      : `Are you sure you want to PUBLISH all ${info.total} products for "${vendorName}"?\n\nThey will become visible on the website while keeping any Out of Stock or Pre-Order statuses previously set by the vendor.`;

    if (!window.confirm(confirmMsg)) return;

    setTogglingVendorId(vendor.id);
    try {
      let items;
      if (shouldHide) {
        // Hiding: archive all products, remembering each product's current stock status
        items = info.products.map((p) => {
          const key = getProductKey(p);
          const currentOverride = stockOverrides[key];
          const currentStatus = currentOverride
            ? currentOverride.stockStatus
            : p.stockStatus || (p.stock_status ? mapDbStockStatusToOverride(p.stock_status) : (p.isOutOfStock ? 'out-of-stock' : p.isPreOrder ? 'pre-order' : 'ready-stock'));

          return {
            productId: key,
            vendorCode: vendor.vendor_code,
            vendorName: vendor.business_name || vendor.full_name || '',
            stockStatus: 'archived',
            prevStockStatus: currentStatus !== 'archived' ? currentStatus : 'ready-stock',
          };
        });
      } else {
        // Publishing: restore each product's individual previous status (out-of-stock, pre-order, ready-stock)
        items = info.products.map((p) => {
          const key = getProductKey(p);
          const currentOverride = stockOverrides[key];
          let restoredStatus = currentOverride?.prevStockStatus;
          if (!restoredStatus || restoredStatus === 'archived') {
            restoredStatus = p.stock_status
              ? mapDbStockStatusToOverride(p.stock_status)
              : (p.isOutOfStock ? 'out-of-stock' : p.isPreOrder ? 'pre-order' : 'ready-stock');
          }

          return {
            productId: key,
            vendorCode: vendor.vendor_code,
            vendorName: vendor.business_name || vendor.full_name || '',
            stockStatus: restoredStatus,
            prevStockStatus: null,
          };
        });
      }

      const res = await batchSaveVendorStock({
        items,
        userId: user?.id,
        userName: user?.email || 'Admin',
      });

      if (res?.success) {
        setStockOverrides(getVendorStockLocal());
        handleCopy(
          `✓ ${shouldHide ? 'Hidden' : 'Published'} all ${info.total} products!`,
          `toggle_${vendor.id}`
        );
      }
    } catch (err) {
      console.error('Error toggling vendor products:', err);
      alert('Failed to update product visibility.');
    } finally {
      setTogglingVendorId(null);
    }
  };

  // Extract distinct category options across all registered vendors
  const allCategoryOptions = useMemo(() => {
    const set = new Set();
    allVendors.forEach((v) => {
      if (Array.isArray(v.interested_categories)) {
        v.interested_categories.forEach((cat) => {
          if (cat && typeof cat === 'string') set.add(cat.trim());
        });
      } else if (typeof v.interested_categories === 'string' && v.interested_categories) {
        v.interested_categories.split(',').forEach((cat) => {
          if (cat) set.add(cat.trim());
        });
      }
    });
    return Array.from(set).sort();
  }, [allVendors]);

  // Metrics KPI calculations
  const metrics = useMemo(() => {
    const total = allVendors.length;
    let withCode = 0;
    let withoutCode = 0;

    allVendors.forEach((v) => {
      if (v.vendor_code && v.vendor_code.trim()) {
        withCode += 1;
      } else {
        withoutCode += 1;
      }
    });

    return { total, withCode, withoutCode };
  }, [allVendors]);

  // Filtered and Sorted Vendors
  const filteredVendors = useMemo(() => {
    let list = [...allVendors];

    // Category filter
    if (categoryFilter !== 'all') {
      list = list.filter((v) => {
        const cats = Array.isArray(v.interested_categories)
          ? v.interested_categories
          : String(v.interested_categories || '').split(',');
        return cats.some((c) => String(c).trim().toLowerCase() === categoryFilter.toLowerCase());
      });
    }

    // Vendor Code filter
    if (codeFilter === 'assigned') {
      list = list.filter((v) => Boolean(v.vendor_code && v.vendor_code.trim()));
    } else if (codeFilter === 'unassigned') {
      list = list.filter((v) => !v.vendor_code || !v.vendor_code.trim());
    }

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((v) => {
        const name = String(v.full_name || '').toLowerCase();
        const bName = String(v.business_name || '').toLowerCase();
        const email = String(v.email || '').toLowerCase();
        const phone = String(v.whatsapp || v.whatsapp_number || '').toLowerCase();
        const city = String(v.city || '').toLowerCase();
        const state = String(v.state || '').toLowerCase();
        const pin = String(v.pincode || '').toLowerCase();
        const code = String(v.vendor_code || '').toLowerCase();
        const partner = String(v.partner_name || '').toLowerCase();
        const cats = Array.isArray(v.interested_categories)
          ? v.interested_categories.join(' ').toLowerCase()
          : String(v.interested_categories || '').toLowerCase();

        return (
          name.includes(q) ||
          bName.includes(q) ||
          email.includes(q) ||
          phone.includes(q) ||
          city.includes(q) ||
          state.includes(q) ||
          pin.includes(q) ||
          code.includes(q) ||
          partner.includes(q) ||
          cats.includes(q)
        );
      });
    }

    // Sorting
    return list.sort((a, b) => {
      let valA, valB;
      if (sortField === 'name') {
        valA = String(a.full_name || '').toLowerCase();
        valB = String(b.full_name || '').toLowerCase();
      } else if (sortField === 'business') {
        valA = String(a.business_name || a.full_name || '').toLowerCase();
        valB = String(b.business_name || b.full_name || '').toLowerCase();
      } else if (sortField === 'city') {
        valA = String(a.city || '').toLowerCase();
        valB = String(b.city || '').toLowerCase();
      } else if (sortField === 'code') {
        valA = String(a.vendor_code || '').toLowerCase();
        valB = String(b.vendor_code || '').toLowerCase();
      } else {
        // 'date'
        valA = new Date(a.created_at || a.updated_at || 0).getTime();
        valB = new Date(b.created_at || b.updated_at || 0).getTime();
      }

      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [allVendors, categoryFilter, codeFilter, searchQuery, sortField, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredVendors.length / itemsPerPage));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [categoryFilter, codeFilter, searchQuery, sortField, sortOrder]);

  const paginatedVendors = useMemo(() => {
    const startIdx = (safeCurrentPage - 1) * itemsPerPage;
    return filteredVendors.slice(startIdx, startIdx + itemsPerPage);
  }, [filteredVendors, safeCurrentPage, itemsPerPage]);

  // Handle Refresh
  const handleRefresh = async () => {
    setRefreshing(true);
    setInspectorThumbsByCode({});
    await Promise.all([
      loadAdminData ? loadAdminData() : Promise.resolve(),
      loadVendorCatalogSummary(),
    ]);
    setRefreshing(false);
  };

  // Handle copy text with toast feedback
  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopyFeedback((prev) => ({ ...prev, [key]: true }));
    setTimeout(() => {
      setCopyFeedback((prev) => ({ ...prev, [key]: false }));
    }, 2000);
  };

  // Handle Copy Vendor Signup Link
  const handleCopySignupLink = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.weave365.com';
    const link = `${origin}/signup?type=vendor`;
    handleCopy(link, 'signup_link');
  };

  // Export Vendors to CSV
  const handleExportCSV = () => {
    if (!filteredVendors || filteredVendors.length === 0) {
      alert('No vendors available to export.');
      return;
    }

    const headers = [
      'Registration Date',
      'Proprietor Name',
      'Business / Workshop Name',
      'Email',
      'WhatsApp Phone',
      'City',
      'State',
      'Pincode',
      'Specialties',
      'Sourcing Model',
      'Vendor Code',
      'Partner Label',
      'Total Products',
      'Visible Products',
      'Hidden Products',
    ];

    const rows = filteredVendors.map((v) => {
      const cats = Array.isArray(v.interested_categories)
        ? v.interested_categories.join(', ')
        : String(v.interested_categories || '');
      const prodInfo = getVendorProductsInfo(v.vendor_code);
      return [
        v.created_at || v.updated_at || '',
        toTitleCase(v.full_name),
        v.business_name || '',
        v.email || '',
        v.whatsapp || v.whatsapp_number || '',
        v.city || '',
        v.state || '',
        v.pincode || '',
        `"${cats.replace(/"/g, '""')}"`,
        v.buying_behavior || '',
        v.vendor_code || '',
        v.partner_name || '',
        prodInfo.total,
        prodInfo.visibleCount,
        prodInfo.hiddenCount,
      ];
    });

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Weave365_Vendors_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Open full details modal for a vendor
  const handleInspectVendor = (vendor) => {
    setInspectVendor(vendor);
    setEditingCode(vendor.vendor_code || '');
    setEditingPartnerName(vendor.partner_name || '');
  };

  // Save Code & Partner Name inside Inspector
  const handleSaveInspectorDetails = async () => {
    if (!inspectVendor || savingAction) return;
    setSavingAction(true);
    try {
      const cleanCode = editingCode.trim().toUpperCase();
      const cleanPartner = editingPartnerName.trim();

      const success = await updateVendorProfile(inspectVendor.id, {
        vendor_code: cleanCode,
        partner_name: cleanPartner,
      });

      if (success) {
        setInspectVendor((prev) => ({
          ...prev,
          vendor_code: cleanCode,
          partner_name: cleanPartner,
        }));
        handleCopy('Saved successfully!', 'inspector_save');
      }
    } catch (err) {
      console.error('Error saving vendor details:', err);
    } finally {
      setSavingAction(false);
    }
  };

  // Quick Code Assign save
  const handleSaveQuickCode = async () => {
    if (!quickCodeVendor || savingAction) return;
    setSavingAction(true);
    try {
      const cleanCode = quickCodeInput.trim().toUpperCase();
      const success = await updateVendorProfile(quickCodeVendor.id, {
        vendor_code: cleanCode,
      });
      if (success) {
        setQuickCodeVendor(null);
        setQuickCodeInput('');
      }
    } catch (err) {
      console.error('Error saving quick code:', err);
    } finally {
      setSavingAction(false);
    }
  };

  // Linked products info for currently inspected vendor
  const inspectedVendorProductsInfo = useMemo(() => {
    if (!inspectVendor?.vendor_code) return EMPTY_VENDOR_PRODUCTS_INFO;
    return getVendorProductsInfo(inspectVendor.vendor_code);
  }, [inspectVendor?.vendor_code, getVendorProductsInfo]);

  if (loading) {
    return (
      <AdminLoadingScreen
        title="Loading Vendor Partners..."
        subtitle="Fetching artisan weavers, loom codes, and onboarding applications…"
      />
    );
  }

  return (
    <div className="admin-partners-tab">
      {/* 1. Minimal Header */}
      <div className="admin-partners-banner">
        <div className="admin-sync-content">
          <h2 className="admin-partners-banner-title">Vendors</h2>
        </div>

        <div className="admin-partners-banner-actions">
          <button
            type="button"
            className={`admin-btn-copy-signup ${copyFeedback.signup_link ? 'copied' : ''}`}
            onClick={handleCopySignupLink}
            title="Copy link to vendor registration form"
            aria-label="Copy vendor signup link"
          >
            {copyFeedback.signup_link ? <Check size={14} style={{ color: 'var(--admin-success)' }} /> : <Copy size={14} />}
            <span>{copyFeedback.signup_link ? 'Copied' : 'Copy Link'}</span>
          </button>

          <button
            type="button"
            className="admin-btn-refresh-vendors admin-btn-icon-only"
            onClick={handleRefresh}
            disabled={refreshing}
            title="Refresh vendor partners list"
            aria-label="Refresh vendor partners list"
          >
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {/* 1.5 Minimal Sub-view Switcher */}
      <div className="admin-partners-subtab-container" role="tablist" aria-label="Vendor views">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'vendors'}
          onClick={() => setSubTab('vendors')}
          className={`admin-partners-subtab-item ${subTab === 'vendors' ? 'active' : ''}`}
        >
          <Users size={14} />
          <span>Vendors</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'uploads'}
          onClick={() => setSubTab('uploads')}
          className={`admin-partners-subtab-item ${subTab === 'uploads' ? 'active' : ''}`}
        >
          <Boxes size={14} />
          <span>Uploads</span>
        </button>
      </div>

      {subTab === 'uploads' ? (
        <SellerUploadsModeration />
      ) : (
        <>
      {/* 2. Minimal 4-up Stats Strip */}
      <div className="admin-partners-stats-strip" role="group" aria-label="Vendor summary">
        <div className="admin-partners-stat">
          <strong>{metrics.total}</strong>
          <span>Total</span>
        </div>
        <div className="admin-partners-stat">
          <strong>{metrics.withCode}</strong>
          <span>Assigned</span>
        </div>
        <div className="admin-partners-stat">
          <strong>{metrics.withoutCode}</strong>
          <span>Pending</span>
        </div>
        <div className="admin-partners-stat">
          <strong>{allCategoryOptions.length}</strong>
          <span>Specialties</span>
        </div>
      </div>

      {/* 3. Filtering & Search Toolbar */}
      <div className="admin-partners-filter-strip">
        <div className="admin-partners-filter-left">
          {/* Search Box (Row 1 on mobile) */}
          <div className="admin-search-wrapper">
            <Search size={15} className="admin-search-icon" />
            <input
              type="text"
              placeholder="Search vendor, phone, vendor code, city..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="admin-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                className="admin-search-clear"
                onClick={() => setSearchQuery('')}
              >
                ×
              </button>
            )}
          </div>

          {/* Category & Vendor Code Dropdowns (Row 2: 50/50 2-col grid on mobile) */}
          <div className="admin-partners-filter-selects">
            {allCategoryOptions.length > 0 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="admin-select-input"
                aria-label="Filter by specialty"
              >
                <option value="all">All Specialties ({allCategoryOptions.length})</option>
                {allCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}

            <select
              value={codeFilter}
              onChange={(e) => setCodeFilter(e.target.value)}
              className="admin-select-input"
              aria-label="Filter by vendor code"
            >
              <option value="all">All Vendor Codes</option>
              <option value="assigned">Assigned Code (V01, V02...)</option>
              <option value="unassigned">Unassigned Code</option>
            </select>
          </div>

          {/* Sort Controls & Export CSV (Row 3 on mobile) */}
          <div className="admin-partners-sort-row">
            <div className="admin-partners-sort-group">
              <span className="admin-partner-sort-label">Sort:</span>
              <select
                value={sortField}
                onChange={(e) => setSortField(e.target.value)}
                className="admin-select-input admin-partners-sort-select"
                aria-label="Sort by field"
              >
                <option value="date">Date Registered</option>
                <option value="name">Vendor Name</option>
                <option value="business">Business Name</option>
                <option value="city">City / Location</option>
                <option value="code">Vendor Code</option>
              </select>

              <button
                type="button"
                onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                className="admin-btn-toggle"
                title={`Sort order: ${sortOrder === 'asc' ? 'Ascending' : 'Descending'}`}
              >
                {sortOrder === 'asc' ? '▲ Asc' : '▼ Desc'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCSV}
              className="admin-btn-export-csv"
              title="Download complete vendor directory as CSV"
            >
              <FileSpreadsheet size={14} />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4. Vendors Directory Table */}
      <div className="pipeline-table-container admin-partners-table-container">
        <div
          className="admin-table-wrap admin-partners-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Registered vendors directory"
        >
          <table className="admin-table pipeline-table admin-partners-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Vendor</th>
                <th>Contact</th>
                <th>Location</th>
                <th>Specialty & Model</th>
                <th>Vendor Code</th>
                <th style={{ textAlign: 'center' }}>Products</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredVendors.length === 0 ? (
                <tr className="ap-empty-row">
                  <td colSpan={8} style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--admin-text-muted)' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                      <Store size={36} style={{ color: 'var(--admin-border-strong)' }} />
                      <strong style={{ fontSize: 'var(--text-base)', color: 'var(--admin-text-secondary)' }}>No vendor partners found</strong>
                      <span style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
                        {searchQuery || categoryFilter !== 'all' || codeFilter !== 'all'
                          ? 'Try adjusting your search criteria or filters.'
                          : 'Vendors who sign up on the registration page will automatically appear here.'}
                      </span>
                      {(searchQuery || categoryFilter !== 'all' || codeFilter !== 'all') && (
                        <button
                          type="button"
                          className="admin-btn-inspect"
                          onClick={() => {
                            setSearchQuery('');
                            setCategoryFilter('all');
                            setCodeFilter('all');
                          }}
                          style={{ marginTop: '8px' }}
                        >
                          Reset Filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedVendors.map((vendor) => {
                  const cleanPhone = cleanPhoneDigits(vendor.whatsapp || vendor.whatsapp_number);
                  const waUrl = cleanPhone
                    ? `https://wa.me/${cleanPhone.length === 10 ? '91' + cleanPhone : cleanPhone}?text=${encodeURIComponent(
                        `Hello ${vendor.full_name || 'Partner'}, greetings from Weave365 Admin team!`
                      )}`
                    : null;

                  const cats = Array.isArray(vendor.interested_categories)
                    ? vendor.interested_categories
                    : String(vendor.interested_categories || '')
                        .split(',')
                        .filter(Boolean);

                  const prodInfo = getVendorProductsInfo(vendor.vendor_code);

                  return (
                    <tr key={vendor.id} className="admin-partner-row">
                      {/* Date & Time */}
                      <td className="admin-partner-cell admin-partner-cell--date">
                        <div className="admin-partner-date-stack">
                          <strong className="admin-partner-date">
                            {formatDate(vendor.created_at || vendor.updated_at)}
                          </strong>
                          <span className="admin-partner-time">
                            {formatTime(vendor.created_at || vendor.updated_at)}
                          </span>
                        </div>
                      </td>

                      {/* Vendor & Workshop */}
                      <td className="admin-partner-cell admin-partner-cell--vendor">
                        <div className="admin-partner-vendor-stack">
                          <strong className="admin-partner-name">
                            {toTitleCase(vendor.full_name) || 'Unnamed Partner'}
                          </strong>
                          {vendor.business_name && (
                            <span className="admin-partner-business">
                              {vendor.business_name}
                            </span>
                          )}
                          {vendor.email && (
                            <a
                              href={`mailto:${vendor.email}`}
                              className="admin-partner-email"
                              title="Send Email"
                            >
                              {vendor.email}
                            </a>
                          )}
                        </div>
                      </td>

                      {/* WhatsApp Contact */}
                      <td className="admin-partner-cell admin-partner-cell--contact">
                        <div className="admin-partner-contact-row">
                          {cleanPhone ? (
                            <>
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="admin-wa-icon-link"
                                title="Chat on WhatsApp"
                              >
                                <Phone size={13} />
                              </a>
                              <span className="admin-partner-phone">
                                +91 {cleanPhone}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy(cleanPhone, `phone_${vendor.id}`)}
                                className="admin-partner-icon-btn"
                                title="Copy Phone Number"
                                aria-label="Copy phone number"
                              >
                                {copyFeedback[`phone_${vendor.id}`] ? (
                                  <Check size={13} style={{ color: 'var(--admin-success)' }} />
                                ) : (
                                  <Copy size={13} />
                                )}
                              </button>
                            </>
                          ) : (
                            <span style={{ color: 'var(--admin-text-dim)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)' }}>No Phone</span>
                          )}
                        </div>
                      </td>

                      {/* Location */}
                      <td className="admin-partner-cell admin-partner-cell--location">
                        <div className="admin-partner-location-stack">
                          <span className="admin-partner-city">
                            <MapPin size={12} style={{ color: 'var(--admin-text-muted)', flexShrink: 0 }} />
                            <span>{vendor.city || 'N/A'}{vendor.state ? `, ${vendor.state}` : ''}</span>
                          </span>
                          {vendor.pincode && (
                            <span className="admin-partner-pin">
                              PIN: {vendor.pincode}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Specialty & Model */}
                      <td className="admin-partner-cell admin-partner-cell--spec">
                        <div className="admin-partner-spec-stack">
                          <div className="admin-partner-chips">
                            {cats.length > 0 ? (
                              cats.slice(0, 3).map((cat) => (
                                <span
                                  key={cat}
                                  className="admin-partner-chip"
                                >
                                  {cat}
                                </span>
                              ))
                            ) : (
                              <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-dim)' }}>General Handloom</span>
                            )}
                            {cats.length > 3 && (
                              <span className="admin-partner-chip-more">
                                +{cats.length - 3} more
                              </span>
                            )}
                          </div>
                          {vendor.buying_behavior && (
                            <span className="admin-partner-model">
                              Model: {vendor.buying_behavior === 'instant' ? 'Immediate' : toTitleCase(vendor.buying_behavior)}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Vendor Code */}
                      <td className="admin-partner-cell admin-partner-cell--code">
                        {vendor.vendor_code ? (
                          <div className="admin-partner-code-row">
                            <span className="admin-partner-code-badge">
                              {vendor.vendor_code}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setQuickCodeVendor(vendor);
                                setQuickCodeInput(vendor.vendor_code || '');
                              }}
                              className="admin-partner-icon-btn"
                              title="Edit Vendor Code"
                              aria-label="Edit vendor code"
                            >
                              <Edit3 size={13} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setQuickCodeVendor(vendor);
                              setQuickCodeInput('');
                            }}
                            className="admin-partner-assign-btn"
                            title="Assign Vendor Code (e.g. V01)"
                          >
                            <Plus size={11} />
                            <span>Assign Code</span>
                          </button>
                        )}
                      </td>

                      {/* Products Visibility Toggle */}
                      <td className="admin-partner-cell admin-partner-cell--products">
                        {vendor.vendor_code && prodInfo.total > 0 ? (
                          <div className="admin-partner-products-stack">
                            <button
                              type="button"
                              onClick={() => handleToggleAllVendorProducts(vendor)}
                              disabled={togglingVendorId === vendor.id}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '5px 12px',
                                borderRadius: 'var(--admin-radius-full)',
                                fontSize: 'var(--text-xs)',
                                fontWeight: 'var(--fw-bold)',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                                whiteSpace: 'nowrap',
                                background: prodInfo.allHidden ? 'var(--admin-danger-bg)' : prodInfo.hiddenCount > 0 ? 'var(--admin-warning-bg)' : 'var(--admin-success-bg)',
                                color: prodInfo.allHidden ? 'var(--admin-danger)' : prodInfo.hiddenCount > 0 ? 'var(--admin-warning-text)' : 'var(--admin-success-hover)',
                                border: `1px solid ${prodInfo.allHidden ? 'var(--admin-danger-border)' : prodInfo.hiddenCount > 0 ? 'var(--admin-warning-border)' : 'var(--admin-success-border)'}`,
                              }}
                              title={
                                prodInfo.allHidden
                                  ? `Click to PUBLISH all ${prodInfo.total} products on website`
                                  : `Click to HIDE all ${prodInfo.total} products from website`
                              }
                            >
                              {prodInfo.allHidden ? <EyeOff size={13} /> : <Eye size={13} />}
                              <span>
                                {togglingVendorId === vendor.id
                                  ? 'Updating...'
                                  : prodInfo.allDraft
                                  ? `Draft (${prodInfo.total})`
                                  : prodInfo.allHidden
                                  ? `Hidden (${prodInfo.total})`
                                  : prodInfo.hiddenCount > 0
                                  ? `${prodInfo.visibleCount} Vis / ${prodInfo.hiddenCount} Hid`
                                  : `Visible (${prodInfo.total})`}
                              </span>
                            </button>
                            {copyFeedback[`toggle_${vendor.id}`] && (
                              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--admin-success)', fontWeight: 'var(--fw-semibold)' }}>
                                {copyFeedback[`toggle_${vendor.id}`]}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--admin-text-dim)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)' }}>
                            {!vendor.vendor_code ? 'No Code' : catalogLoading && vendorCatalogRows === null ? 'Loading…' : '0 Items'}
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="admin-partner-cell admin-partner-cell--actions">
                        <button
                          type="button"
                          onClick={() => handleInspectVendor(vendor)}
                          className="admin-btn-inspect"
                        >
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredVendors.length > itemsPerPage && (
          <div className="pipeline-pagination-bar">
            <span className="pipeline-pagination-info">
              Showing <strong>{(safeCurrentPage - 1) * itemsPerPage + 1}</strong>–<strong>{Math.min(safeCurrentPage * itemsPerPage, filteredVendors.length)}</strong> of <strong>{filteredVendors.length}</strong> partners
            </span>
            <div className="pipeline-pagination-controls">
              <button
                type="button"
                className="pagination-btn"
                disabled={safeCurrentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </button>
              <span className="pagination-number-btn active">
                Page {safeCurrentPage} of {totalPages}
              </span>
              <button
                type="button"
                className="pagination-btn"
                disabled={safeCurrentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
      </>
      )}

      {/* 5. Quick Code Assign Dialog */}
      {quickCodeVendor && (
        <div className="admin-modal-overlay" onClick={() => setQuickCodeVendor(null)}>
          <div
            className="admin-review-modal"
            style={{ maxWidth: '420px', padding: '24px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 'var(--text-md)', color: 'var(--admin-text-heading)', fontWeight: 'var(--fw-bold)' }}>
                  Assign Loom / Vendor Code
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>
                  Vendor: <strong>{quickCodeVendor.business_name || quickCodeVendor.full_name}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickCodeVendor(null)}
                style={{ background: 'none', border: 'none', color: 'var(--admin-text-dim)', cursor: 'pointer', fontSize: 'var(--text-md)' }}
              >
                ×
              </button>
            </div>

            <div style={{ marginTop: '16px' }}>
              <label style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-secondary)', marginBottom: '6px' }}>
                Vendor Code Prefix (e.g. V01, V02, V03):
              </label>
              <input
                type="text"
                placeholder="V01"
                value={quickCodeInput}
                onChange={(e) => setQuickCodeInput(e.target.value.toUpperCase())}
                className="admin-search-input"
                style={{ width: '100%', paddingLeft: '12px', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-bold)', letterSpacing: '0.05em' }}
                autoFocus
              />
              <span style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', marginTop: '6px' }}>
                This prefix links products in the wholesale inventory catalog directly to this vendor.
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '20px' }}>
              <button
                type="button"
                onClick={() => setQuickCodeVendor(null)}
                className="admin-btn-inspect"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveQuickCode}
                disabled={savingAction}
                className="admin-btn-save-drive"
              >
                {savingAction ? 'Saving...' : 'Save Code'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Full Vendor Details Inspector Modal */}
      {inspectVendor && (
        <div className="admin-modal-overlay admin-partners-modal-overlay" onClick={() => setInspectVendor(null)}>
          <div
            className="admin-onboarding-modal admin-partners-inspector-modal"
            style={{ maxWidth: '840px', borderRadius: 'var(--admin-radius-xl)', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="admin-modal-header admin-partners-inspector-header" style={{ background: 'var(--admin-surface-subtle)', borderBottom: '1px solid var(--admin-border)' }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="admin-partners-inspector-title-row">
                  <h3 style={{ margin: 0, fontSize: 'var(--text-lg)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-heading)' }}>
                    {toTitleCase(inspectVendor.full_name) || 'Vendor Details'}
                  </h3>
                  {inspectVendor.business_name && (
                    <span style={{ padding: '3px 10px', background: 'var(--admin-metric-purple-bg)', color: 'var(--admin-metric-purple)', borderRadius: 'var(--admin-radius-sm)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-semibold)' }}>
                      {inspectVendor.business_name}
                    </span>
                  )}
                  {inspectVendor.vendor_code && (
                    <span style={{ padding: '3px 10px', background: 'var(--admin-info-bg)', color: 'var(--admin-info-text)', borderRadius: 'var(--admin-radius-sm)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-bold)', letterSpacing: '0.04em' }}>
                      Code: {inspectVendor.vendor_code}
                    </span>
                  )}
                </div>
                <span style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', marginTop: '4px' }}>
                  Registered: {formatDate(inspectVendor.created_at || inspectVendor.updated_at)} at {formatTime(inspectVendor.created_at || inspectVendor.updated_at)} • Email: {inspectVendor.email || 'N/A'}
                </span>
              </div>
              <button
                type="button"
                className="admin-modal-close-btn"
                onClick={() => setInspectVendor(null)}
                style={{ fontSize: 'var(--text-xl)', color: 'var(--admin-text-dim)', background: 'none', border: 'none', cursor: 'pointer', padding: '4px 8px' }}
              >
                ×
              </button>
            </div>

            {/* Modal Body */}
            <div className="admin-modal-body admin-partners-inspector-body">
              
              {/* Quick Actions Bar */}
              <div className="admin-partners-inspector-actions">
                {cleanPhoneDigits(inspectVendor.whatsapp || inspectVendor.whatsapp_number) && (
                  <a
                    href={`https://wa.me/${cleanPhoneDigits(inspectVendor.whatsapp || inspectVendor.whatsapp_number)}?text=${encodeURIComponent(`Hello ${inspectVendor.full_name || 'Partner'}, greetings from Weave365!`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="admin-btn-save-drive"
                    style={{
                      background: 'var(--admin-success)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      textDecoration: 'none',
                      padding: '10px 18px',
                      borderRadius: 'var(--admin-radius-md)',
                      fontWeight: 'var(--fw-semibold)',
                      fontSize: 'var(--text-sm)',
                    }}
                  >
                    <Phone size={15} />
                    <span>WhatsApp Chat (+91 {cleanPhoneDigits(inspectVendor.whatsapp || inspectVendor.whatsapp_number)})</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const summary = `VENDOR SUMMARY\nName: ${inspectVendor.full_name}\nFirm: ${inspectVendor.business_name || 'N/A'}\nPhone: ${inspectVendor.whatsapp || inspectVendor.whatsapp_number || 'N/A'}\nEmail: ${inspectVendor.email || 'N/A'}\nLocation: ${inspectVendor.city || ''} ${inspectVendor.state || ''} (${inspectVendor.pincode || ''})\nVendor Code: ${inspectVendor.vendor_code || 'Unassigned'}\nCategories: ${Array.isArray(inspectVendor.interested_categories) ? inspectVendor.interested_categories.join(', ') : inspectVendor.interested_categories || 'N/A'}`;
                    handleCopy(summary, 'vendor_summary');
                  }}
                  className="admin-btn-inspect"
                  style={{ padding: '10px 16px', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', justifyContent: 'center' }}
                >
                  {copyFeedback.vendor_summary ? <Check size={14} style={{ color: 'var(--admin-success)' }} /> : <Copy size={14} />}
                  <span>{copyFeedback.vendor_summary ? 'Summary Copied!' : 'Copy Summary'}</span>
                </button>
              </div>

              {/* Main Content: 2 Columns on desktop, stacked on mobile */}
              <div className="admin-partners-inspector-grid">
                
                {/* Left Card: Vendor Information */}
                <div style={{ background: 'var(--admin-surface-subtle)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-lg)', padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
                  <h4 style={{ margin: 0, fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Users size={16} style={{ color: 'var(--admin-metric-purple)' }} />
                    Contact & Vendor Info
                  </h4>

                  <div className="admin-partners-kv-list">
                    <div className="admin-partners-kv-row">
                      <span>Proprietor:</span>
                      <strong>{toTitleCase(inspectVendor.full_name) || 'N/A'}</strong>
                    </div>

                    <div className="admin-partners-kv-row">
                      <span>Business / Firm:</span>
                      <strong>{inspectVendor.business_name || '—'}</strong>
                    </div>

                    <div className="admin-partners-kv-row">
                      <span>Email:</span>
                      <strong>{inspectVendor.email || 'N/A'}</strong>
                    </div>

                    <div className="admin-partners-kv-row">
                      <span>WhatsApp:</span>
                      <strong>{inspectVendor.whatsapp || inspectVendor.whatsapp_number || 'N/A'}</strong>
                    </div>

                    <div className="admin-partners-kv-row">
                      <span>Location:</span>
                      <strong>
                        {inspectVendor.city || ''}{inspectVendor.state ? `, ${inspectVendor.state}` : ''}
                        {inspectVendor.pincode ? ` (${inspectVendor.pincode})` : ''}
                      </strong>
                    </div>

                    <div className="admin-partners-kv-row">
                      <span>Sourcing Model:</span>
                      <strong style={{ color: 'var(--admin-metric-purple)' }}>
                        {inspectVendor.buying_behavior === 'instant' ? 'Immediate Stock' : 'Order Basis / Custom Woven'}
                      </strong>
                    </div>
                  </div>

                  {/* Specialties */}
                  <div style={{ borderTop: '1px solid var(--admin-border)', paddingTop: '12px' }}>
                    <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-muted)', display: 'block', marginBottom: '6px' }}>
                      Specialties & Categories:
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {Array.isArray(inspectVendor.interested_categories) && inspectVendor.interested_categories.length > 0 ? (
                        inspectVendor.interested_categories.map((c) => (
                          <span
                            key={c}
                            style={{
                              padding: '3px 8px',
                              background: 'var(--admin-metric-purple-bg)',
                              color: 'var(--admin-metric-purple)',
                              borderRadius: 'var(--admin-radius-xs)',
                              fontSize: 'var(--text-xs)',
                              fontWeight: 'var(--fw-semibold)',
                            }}
                          >
                            {c}
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-dim)' }}>General Handloom</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Column: Vendor Code & Products Toggle */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  
                  {/* Vendor Code Box */}
                  <div style={{ background: 'var(--admin-surface-subtle)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-lg)', padding: '18px' }}>
                    <h4 style={{ margin: 0, fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Tag size={16} style={{ color: 'var(--admin-info)' }} />
                      Vendor Code (Catalog Link)
                    </h4>
                    <p style={{ margin: '4px 0 12px', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>
                      Set a short code (e.g. <strong>V01</strong>, <strong>V02</strong>) to link this vendor to their catalog products.
                    </p>

                    <div className="admin-partners-code-edit-row">
                      <input
                        type="text"
                        placeholder="e.g. V01"
                        value={editingCode}
                        onChange={(e) => setEditingCode(e.target.value.toUpperCase())}
                        className="admin-search-input"
                        style={{ flex: '1 1 110px', maxWidth: '140px', paddingLeft: '12px', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-bold)', letterSpacing: '0.05em', textAlign: 'center' }}
                      />
                      <button
                        type="button"
                        onClick={handleSaveInspectorDetails}
                        disabled={savingAction}
                        className="admin-btn-save-drive"
                        style={{ padding: '8px 18px', whiteSpace: 'nowrap' }}
                      >
                        {savingAction ? 'Saving...' : 'Save Code'}
                      </button>
                    </div>

                    {copyFeedback.inspector_save && (
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-success)', fontWeight: 'var(--fw-semibold)', marginTop: '6px' }}>
                        ✓ Vendor code saved successfully!
                      </span>
                    )}
                  </div>

                  {/* Linked Products & Bulk Toggle Box */}
                  <div style={{ background: 'var(--admin-surface-subtle)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-lg)', padding: '18px', flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                      <h4 style={{ margin: 0, fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Boxes size={16} style={{ color: 'var(--admin-metric-purple)' }} />
                        Linked Products ({inspectedVendorProductsInfo.total})
                      </h4>

                      {/* Bulk Product Toggle Button */}
                      {inspectedVendorProductsInfo.total > 0 && (
                        <button
                          type="button"
                          onClick={() => handleToggleAllVendorProducts(inspectVendor)}
                          disabled={togglingVendorId === inspectVendor.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '6px 14px',
                            borderRadius: 'var(--admin-radius-md)',
                            fontSize: 'var(--text-xs)',
                            fontWeight: 'var(--fw-bold)',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                            background: inspectedVendorProductsInfo.allHidden ? 'var(--admin-success)' : 'var(--admin-danger)',
                            color: 'var(--admin-surface)',
                            border: 'none',
                          }}
                          title={
                            inspectedVendorProductsInfo.allHidden
                              ? `Click to Publish all ${inspectedVendorProductsInfo.total} products on website`
                              : `Click to Hide all ${inspectedVendorProductsInfo.total} products from website`
                          }
                        >
                          {inspectedVendorProductsInfo.allHidden ? <Eye size={14} /> : <EyeOff size={14} />}
                          <span>
                            {togglingVendorId === inspectVendor.id
                              ? 'Updating...'
                              : inspectedVendorProductsInfo.allHidden
                              ? `Publish All (${inspectedVendorProductsInfo.total})`
                              : `Hide All (${inspectedVendorProductsInfo.total})`}
                          </span>
                        </button>
                      )}
                    </div>

                    {inspectedVendorProductsInfo.total > 0 && (
                      <div style={{ marginBottom: '8px' }}>
                        <span
                          style={{
                            fontSize: 'var(--text-xs)',
                            fontWeight: 'var(--fw-semibold)',
                            padding: '2px 8px',
                            borderRadius: 'var(--admin-radius-xs)',
                            background: inspectedVendorProductsInfo.allHidden
                              ? 'var(--admin-danger-bg)'
                              : inspectedVendorProductsInfo.hiddenCount > 0
                              ? 'var(--admin-warning-bg)'
                              : 'var(--admin-success-bg)',
                            color: inspectedVendorProductsInfo.allHidden
                              ? 'var(--admin-danger-text)'
                              : inspectedVendorProductsInfo.hiddenCount > 0
                              ? 'var(--admin-warning-text)'
                              : 'var(--admin-success-hover)',
                          }}
                        >
                          Status:{' '}
                          {inspectedVendorProductsInfo.allHidden
                            ? 'All Products Hidden from Website'
                            : inspectedVendorProductsInfo.hiddenCount > 0
                            ? `${inspectedVendorProductsInfo.visibleCount} Visible, ${inspectedVendorProductsInfo.hiddenCount} Hidden`
                            : 'All Products Visible on Website'}
                        </span>
                      </div>
                    )}

                    {inspectedVendorProductsInfo.total > 0 ? (
                      <div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))',
                            gap: '8px',
                            maxHeight: '140px',
                            overflowY: 'auto',
                            padding: '2px',
                          }}
                        >
                          {inspectedVendorProductsInfo.products.slice(0, 8).map((p, idx) => {
                            const pKey = getProductKey(p);
                            const isHidden = isProductHidden(p, stockOverrides);
                            const isDraft = p?.status === 'draft';
                            const vCode = normalizeVendorCode(inspectVendor?.vendor_code);
                            const thumbMap = inspectorThumbsByCode[vCode] || {};
                            const thumbSrc =
                              thumbMap[pKey] ||
                              thumbMap[p?.id] ||
                              thumbMap[p?.sku] ||
                              p.image ||
                              extractCoverImage(p.images) ||
                              fallbackProductImage;

                            return (
                              <div
                                key={pKey || idx}
                                style={{
                                  border: `1px solid ${isHidden ? 'var(--admin-danger-border)' : 'var(--admin-border)'}`,
                                  borderRadius: 'var(--admin-radius-sm)',
                                  padding: '4px',
                                  background: isHidden ? 'var(--admin-danger-bg)' : 'var(--admin-surface)',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '2px',
                                  opacity: isHidden ? 0.65 : 1,
                                }}
                              >
                                <img
                                  src={thumbSrc}
                                  alt={p.name || p.title || 'Product'}
                                  loading="lazy"
                                  style={{ width: '100%', height: '55px', objectFit: 'cover', borderRadius: 'var(--admin-radius-xs)' }}
                                />
                                <span
                                  style={{
                                    fontSize: 'var(--text-xs)',
                                    color: 'var(--admin-text-primary)',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    fontWeight: 'var(--fw-semibold)',
                                  }}
                                >
                                  {p.name || p.title || 'Product'}
                                </span>
                                <span
                                  style={{
                                    fontSize: 'var(--text-xs)',
                                    fontWeight: 'var(--fw-bold)',
                                    color: isHidden ? 'var(--admin-danger)' : 'var(--admin-success)',
                                  }}
                                >
                                  {isDraft ? 'Draft' : isHidden ? 'Hidden' : 'Visible'}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        {setActiveTab && (
                          <button
                            type="button"
                            onClick={() => {
                              setInspectVendor(null);
                              setActiveTab('stock');
                            }}
                            className="admin-btn-inspect"
                            style={{ width: '100%', justifyContent: 'center', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', marginTop: '10px' }}
                          >
                            <ExternalLink size={13} />
                            <span>Manage in Stock Portal</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <p style={{ margin: '8px 0 0', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>
                        {inspectVendor.vendor_code ? (
                          <>No catalog products currently tagged with code <strong>{inspectVendor.vendor_code}</strong>.</>
                        ) : (
                          <>Assign a Vendor Code above (e.g. <strong>V01</strong>) to link products to this vendor.</>
                        )}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Vendor Qualification / Onboarding Details Card (if submitted via onboarding flow) */}
              {inspectVendor.qualification && (
                <div style={{ background: 'var(--admin-surface-subtle)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-lg)', padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <h4 style={{ margin: 0, fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Store size={16} style={{ color: 'var(--admin-metric-purple)' }} />
                    Vendor Onboarding & Capability Profile
                  </h4>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
                    <div style={{ background: 'var(--admin-surface)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase' }}>GST Registration</span>
                      <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectVendor.qualification.has_gst || 'No'}</strong>
                      {inspectVendor.qualification.gstin && (
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--admin-metric-purple)', marginTop: '2px', fontWeight: 'var(--fw-semibold)' }}>
                          GSTIN: {inspectVendor.qualification.gstin}
                        </div>
                      )}
                    </div>

                    <div style={{ background: 'var(--admin-surface)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase' }}>Business Role</span>
                      <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectVendor.qualification.business_type || 'N/A'}</strong>
                    </div>

                    <div style={{ background: 'var(--admin-surface)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase' }}>Years in Business</span>
                      <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectVendor.qualification.business_experience || 'N/A'}</strong>
                    </div>

                    <div style={{ background: 'var(--admin-surface)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase' }}>Wholesale Price Range</span>
                      <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectVendor.qualification.wholesale_price_range || 'N/A'}</strong>
                    </div>

                    <div style={{ background: 'var(--admin-surface)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase' }}>Weaving Specialisation</span>
                      <strong style={{ color: 'var(--admin-text-heading)' }}>
                        {Array.isArray(inspectVendor.qualification.weaving_specialisation)
                          ? inspectVendor.qualification.weaving_specialisation.join(', ')
                          : inspectVendor.qualification.weaving_specialisation || 'N/A'}
                      </strong>
                    </div>

                    <div style={{ background: 'var(--admin-surface)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase' }}>Manufacturing Location</span>
                      <strong style={{ color: 'var(--admin-text-heading)' }}>
                        {inspectVendor.qualification.manufacturing_location || 'N/A'}
                        {inspectVendor.qualification.other_city_name ? ` (${inspectVendor.qualification.other_city_name})` : ''}
                      </strong>
                    </div>

                    <div style={{ background: 'var(--admin-surface)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase' }}>Single-Piece Supply</span>
                      <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectVendor.qualification.single_piece_supply || 'N/A'}</strong>
                    </div>

                    <div style={{ background: 'var(--admin-surface)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase' }}>Repeat Supply Capability</span>
                      <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectVendor.qualification.repeat_supply || 'N/A'}</strong>
                    </div>

                    <div style={{ background: 'var(--admin-surface)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase' }}>Website Catalogue</span>
                      <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectVendor.qualification.has_catalogue || 'N/A'}</strong>
                    </div>

                    <div style={{ background: 'var(--admin-surface)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-text-muted)', fontWeight: 'var(--fw-semibold)', textTransform: 'uppercase' }}>Catalogue Source</span>
                      <strong style={{ color: 'var(--admin-text-heading)' }}>{inspectVendor.qualification.catalogue_source || 'N/A'}</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
