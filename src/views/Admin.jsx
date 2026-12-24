/**
 * @file Admin.jsx
 * @description Master Coordinator Dashboard for Weave365 Admin operations.
 * Coordinates database actions and renders a modern sidebar-based dashboard layout
 * inspired by the Dashtar Admin interface.
 */

import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  Users,
  FileText,
  Search,
  MessageSquareText,
  Award,
  Truck,
  Inbox,
  LockKeyhole,
  RefreshCw,
  LayoutDashboard,
  ShoppingBag,
  Bell,
  Sun,
  ChevronDown,
  Menu,
  Compass,
  ChevronLeft,
  ChevronRight,
  Layers,
  UserPlus,
  Activity,
  Printer,
  Box,
  Code2,
  X,
  ShieldCheck,
  CurrencyDollarIcon,
  Tag,
  Globe,
} from '../components/icons.jsx';
import { isSupabaseConfigured, supabase } from '../supabaseClient.js';
import { getStorefrontSupabase } from '../services/boutiqueSyncService.js';
import { clearProductDataCache } from '../productData.js';
import { useStorefront } from '../store/useStorefront.js';
import { blogPosts } from '../data/blogPosts.js';

// Import split sub-components
import DashboardOverview from './admin/DashboardOverview.jsx';
import AdminsManager from './admin/AdminsManager.jsx';
import '../styles/admin.css';
import BuyerPipeline from './admin/BuyerPipeline.jsx';
import BlogManager from './admin/BlogManager.jsx';
import SeoSettings from './admin/SeoSettings.jsx';
import PageBuilder from './admin/PageBuilder.jsx';
import VendorApplications from './admin/VendorApplications.jsx';
import { ReviewsModeration } from './admin/ReviewsModeration.jsx';
import { AdminTrackingPanel, isNeedsAttentionStatus } from './admin/AdminTrackingPanel.jsx';
import DirectoryManager from './admin/DirectoryManager.jsx';
import EnquiresManager from './admin/EnquiresManager.jsx';
import InfluencerManager from './admin/InfluencerManager.jsx';
import BuyerActivity from './admin/BuyerActivity.jsx';
import { InvoiceCourierManager } from './admin/InvoiceCourierManager.jsx';
import AdminProductsManager from '../components/admin/products/AdminProductsManager.jsx';
import ApiManager from './admin/ApiManager.jsx';
import CountryPricingManager from './admin/CountryPricingManager.jsx';
import ShippingRatesManager from './admin/ShippingRatesManager.jsx';
import CouponsManager from './admin/CouponsManager.jsx';

import { storeConfig } from '../config.js';
import { isVendorProfile } from '../utils/buyerAccess.js';
import brandLogo from '../../assets/Weave365.svg';
import { assetSrc } from '../utils/assetSrc.js';

// Import shared helpers and overlays
import {
  isAdminUser,
  safeSelect,
  joinByUser,
  UserListModal,
  LightboxOverlay,
  AdminLoadingScreen,
} from './admin/AdminShared.jsx';

const ADMIN_SIDEBAR_STORAGE_KEY = 'weave365_admin_sidebar_minimized';

const optionalTables = [
  { key: 'inquiries', label: 'Inquiries' },
  { key: 'orders', label: 'Orders' },
  { key: 'api_orders', label: 'API Orders' },
  { key: 'api_keys', label: 'API Keys' },
  { key: 'addresses', label: 'Addresses' },
  { key: 'download_logs', label: 'Download Logs' },
  { key: 'site_analytics', label: 'Site Analytics' },
  { key: 'blog_posts', label: 'Blog Posts' },
  { key: 'page_seo_settings', label: 'Page SEO Settings' },
  { key: 'influencer_profiles', label: 'Influencer Profiles' },
  { key: 'coupons', label: 'Coupons' },
];

export const TAB_LOADING_METADATA = {
  'dashboard': {
    title: 'Loading Dashboard Overview...',
    subtitle: 'Calculating sales metrics, active orders, and pending B2B activities…',
  },
  'admins': {
    title: 'Loading Administrator Accounts...',
    subtitle: 'Fetching admin permissions, roles, and security access…',
  },
  'pipeline': {
    title: 'Loading Customer Accounts...',
    subtitle: 'Fetching registered buyers, tiers, and purchase intent…',
  },
  'partners': {
    title: 'Loading Vendor Partners...',
    subtitle: 'Fetching artisan weavers, loom codes, and onboarding applications…',
  },
  'stock': {
    title: 'Loading Master Products & Stock...',
    subtitle: 'Syncing master catalog, price groups, and inventory overrides…',
  },
  'buyer-activity': {
    title: 'Loading Buyer Activity & Intent...',
    subtitle: 'Gathering real-time customer carts, wishlist items, and intent data…',
  },
  'enquires': {
    title: 'Loading Customer Enquiries...',
    subtitle: 'Fetching wholesale inquiries and direct quote requests…',
  },
  'tracking': {
    title: 'Loading Orders & Live Tracking...',
    subtitle: 'Syncing dispatches, courier tracking, and order fulfillments…',
  },
  'invoice-slip': {
    title: 'Loading Invoices & Courier Slips...',
    subtitle: 'Preparing print-ready shipping manifests and order receipts…',
  },
  'coupons': {
    title: 'Loading Promotional Coupons...',
    subtitle: 'Fetching discount codes, usage limits, and active promotions…',
  },
  'influencers': {
    title: 'Loading Affiliate & Influencers...',
    subtitle: 'Fetching partner profiles, referral traffic, and commission stats…',
  },
  'reviews': {
    title: 'Loading Customer Reviews...',
    subtitle: 'Fetching product reviews and service testimonials for moderation…',
  },
  'country-pricing': {
    title: 'Loading Country Pricing...',
    subtitle: 'Fetching international currency rules and regional markups…',
  },
  'shipping-rates': {
    title: 'Loading International Shipping Rates...',
    subtitle: 'Fetching courier partner zone matrices, weight slabs, and markup rules…',
  },
  'blogs': {
    title: 'Loading Blog Articles...',
    subtitle: 'Fetching published articles, guides, and drafts…',
  },
  'builder': {
    title: 'Loading Page Builder...',
    subtitle: 'Fetching custom landing pages and visual layouts…',
  },
  'directory': {
    title: 'Loading Internal Link Directory...',
    subtitle: 'Fetching internal links and SEO category connections…',
  },
  'seo': {
    title: 'Loading SEO Configurations...',
    subtitle: 'Fetching page metadata and search engine indexing configurations…',
  },
  'api-manager': {
    title: 'Loading Developer API Manager...',
    subtitle: 'Fetching API credentials, rate limits, and endpoint telemetry…',
  },
};

const emptyAdminData = {
  profiles: [],
  cartItems: [],
  favorites: [],
  userPresence: {},
  optional: {},
  errors: {},
  hasLoaded: false,
};

export function Admin({
  user,
  setUser,
  buyerProfile,
  onProfileChange,
  isProfileHydrated,
  openAuth,
  blogs = [],
  setBlogs,
  products = [],
  landingPages = [],
  setLandingPages,
  navigate
}) {
  const [status, setStatus] = useState('loading');
  const [syncStatus, setSyncStatus] = useState('idle');
  const [adminData, setAdminData] = useState(emptyAdminData);
  const lastFetchTimeRef = useRef(0);
  const hasLoadedRef = useRef(false);

  // Auth checking state: display loading screen while resolving Supabase session
  const [localUser, setLocalUser] = useState(user);
  const [authChecking, setAuthChecking] = useState(() => !user);

  useEffect(() => {
    if (user) {
      setLocalUser(user);
      setAuthChecking(false);
      return;
    }

    let isMounted = true;
    if (!isSupabaseConfigured || !supabase) {
      setAuthChecking(false);
      return;
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!isMounted) return;
      if (session?.user) {
        setLocalUser(session.user);
        if (setUser) setUser(session.user);
      }
      setAuthChecking(false);
    }).catch((err) => {
      console.warn('Admin session check error:', err);
      if (isMounted) setAuthChecking(false);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      if (session?.user) {
        setLocalUser(session.user);
        if (setUser) setUser(session.user);
      }
      setAuthChecking(false);
    });

    return () => {
      isMounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, [user, setUser]);

  const activeUser = user || localUser;
  const allowed = isAdminUser(activeUser) || buyerProfile?.role === 'admin';

  // Tab control with automatic URL query persistence & localStorage cache
  const [activeTab, setActiveTabState] = useState(() => {
    if (typeof window !== 'undefined') {
      const urlTab = new URLSearchParams(window.location.search).get('tab');
      if (urlTab === 'products' || urlTab === 'stock' || urlTab === 'vendor-stock' || urlTab === 'inventory') return 'stock';
      if (urlTab) return urlTab;

      try {
        const savedTab = localStorage.getItem('weave365_admin_active_tab');
        if (savedTab) return savedTab;
      } catch {}
    }
    return 'dashboard';
  });

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const setActiveTab = useCallback((tabKey) => {
    if (!tabKey) return;
    setActiveTabState(tabKey);
    setIsMobileSidebarOpen(false);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('weave365_admin_active_tab', tabKey);
        const url = new URL(window.location.href);
        if (url.searchParams.get('tab') !== tabKey) {
          url.searchParams.set('tab', tabKey);
          url.searchParams.delete('product');
          url.searchParams.delete('mode');
          window.history.pushState({ adminTab: tabKey }, '', url.toString());
        }
      } catch (e) {
        console.warn('Failed to persist active tab:', e);
      }
    }
  }, []);

  // Synchronize on browser Back / Forward navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const urlTab = new URLSearchParams(window.location.search).get('tab');
      if (urlTab === 'products' || urlTab === 'stock' || urlTab === 'vendor-stock' || urlTab === 'inventory') {
        setActiveTabState('stock');
      } else {
        setActiveTabState(urlTab || 'dashboard');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Ensure current active tab is mirrored to URL & localStorage on mount / change
  useEffect(() => {
    if (typeof window !== 'undefined' && activeTab) {
      try {
        localStorage.setItem('weave365_admin_active_tab', activeTab);
        const url = new URL(window.location.href);
        if (url.searchParams.get('tab') !== activeTab) {
          url.searchParams.set('tab', activeTab);
          window.history.replaceState(window.history.state || {}, '', url.toString());
        }
      } catch {}
    }
  }, [activeTab]);

  // Reviews moderation state
  const [pendingReviews, setPendingReviews] = useState([]);
  const [allSiteReviews, setAllSiteReviews] = useState([]);
  const [allProductReviews, setAllProductReviews] = useState([]);
  const [reviewsCategory, setReviewsCategory] = useState('product'); // 'product' | 'service'
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState('');
  const [reviewsFilter, setReviewsFilter] = useState('pending');
  const [reviewActionLoading, setReviewActionLoading] = useState(null);

  const [lightboxImage, setLightboxImage] = useState(null);
  const [selectedUserList, setSelectedUserList] = useState(null);

  // Sidebar toggled for responsive viewports & minimize option
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isSidebarMinimized, setIsSidebarMinimized] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(ADMIN_SIDEBAR_STORAGE_KEY);
        if (saved !== null) {
          return saved === 'true';
        }
      } catch (e) {
        console.warn('Failed to load admin sidebar preference:', e);
      }
    }
    return false;
  });

  const toggleSidebarMinimized = useCallback(() => {
    setIsSidebarMinimized((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(ADMIN_SIDEBAR_STORAGE_KEY, String(next));
        } catch (e) {
          console.warn('Failed to persist admin sidebar preference:', e);
        }
      }
      return next;
    });
  }, []);

  // Sync admin sidebar preference across browser tabs/windows
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorageChange = (e) => {
      if (e.key === ADMIN_SIDEBAR_STORAGE_KEY && e.newValue !== null) {
        setIsSidebarMinimized(e.newValue === 'true');
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // API Call: Fetch all admin database tables
  async function loadAdminData(options = {}) {
    if (!isSupabaseConfigured) {
      setStatus('ready');
      return;
    }
    if (!allowed) {
      // Credentials not resolved yet or user unauthorized; don't mark as ready prematurely
      return;
    }

    const isSilent = Boolean(options?.silent || hasLoadedRef.current);
    if (!isSilent) {
      setStatus('loading');
    }
    lastFetchTimeRef.current = Date.now();
    try {
      const [profiles, cartItems, favorites] = await Promise.all([
        safeSelect('profiles'),
        safeSelect('cart_items'),
        safeSelect('favorites'),
      ]);

      const optionalResults = await Promise.all(
        optionalTables.map(async (table) => {
          const query = table.key === 'orders'
            ? '*, order_delivery_addresses(*), order_dropship_senders(*), order_items(*), order_fulfillments(*)'
            : '*';
          const result = await safeSelect(table.key, query);
          return [table.key, result];
        }),
      );

      const optional = {};
      const errors = {};

      [
        ['profiles', profiles],
        ['cart_items', cartItems],
        ['favorites', favorites],
        ...optionalResults,
      ].forEach(([key, result]) => {
        if (result.error) errors[key] = result.error.message;
      });

      const sfDb = getStorefrontSupabase();
      let secondaryTenants = [];
      if (sfDb) {
        try {
          const { data: tenants } = await sfDb.from('boutique_tenants').select('*');
          if (tenants) {
            secondaryTenants = tenants.map(t => ({
              ...t,
              reseller_id: t.reseller_id || t.owner_id || t.about_text?.match(/"reseller_id":"([^"]+)"/)?.[1] || null,
            }));
          }
        } catch (e) {
          console.warn('Failed to load tenants from secondary DB:', e);
        }
      }

      optionalResults.forEach(([key, result]) => {
        optional[key] = result.data;
      });

      optional.boutique_tenants = secondaryTenants;

      // Fetch administrative auth presence (last_sign_in_at, last_seen_at)
      let userPresence = {};
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token || '';
        if (token) {
          const presRes = await fetch('/api/admin/presence', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (presRes.ok) {
            const presJson = await presRes.json();
            if (presJson?.presence) {
              userPresence = presJson.presence;
            }
          }
        }
      } catch (e) {
        console.warn('[Admin] Could not load user presence data:', e.message);
      }

      const enrichedProfiles = (profiles.data || []).map((p) => {
        const authData = userPresence[p.id];
        if (!authData) return p;
        return {
          ...p,
          acquisition: p.acquisition || authData.acquisition || null,
          last_sign_in_at: p.last_sign_in_at || authData.last_sign_in_at || null,
          last_seen_at: p.last_seen_at || authData.last_seen_at || null,
        };
      });

      hasLoadedRef.current = true;
      setAdminData({
        profiles: enrichedProfiles,
        cartItems: cartItems.data,
        favorites: favorites.data,
        userPresence,
        optional,
        errors,
        hasLoaded: true,
      });
    } catch (err) {
      console.error('[Admin] Error loading admin data:', err);
      hasLoadedRef.current = true;
      setAdminData((prev) => ({
        ...prev,
        hasLoaded: true,
        errors: { ...(prev.errors || {}), load: err.message },
      }));
    } finally {
      setStatus('ready');
    }
  }

  // API Call: Purge edge caches and refresh catalog cache
  async function handleRefreshCatalogCache() {
    if (!isSupabaseConfigured || !allowed || syncStatus === 'loading') return;
    setSyncStatus('loading');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || '';

      const response = await fetch('/api/admin/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ email: activeUser?.email }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Catalog cache refresh failed.');
      }
      clearProductDataCache();
      alert('Successfully refreshed catalog cache!');
      await loadAdminData();
    } catch (err) {
      alert('Cache refresh failed: ' + err.message);
    } finally {
      setSyncStatus('idle');
    }
  }


  // API Call: Enable/Disable white-label reseller dashboard
  async function toggleResellerDashboard(profile, isEnabled) {
    if (!isSupabaseConfigured || !allowed) return;

    const { error } = await supabase
      .from('profiles')
      .update({ reseller_dashboard_enabled: isEnabled, updated_at: new Date().toISOString() })
      .eq('id', profile.id);

    if (error) {
      alert(error.message);
      return;
    }

    setAdminData((current) => ({
      ...current,
      profiles: current.profiles.map((row) => (
        row.id === profile.id ? { ...row, reseller_dashboard_enabled: isEnabled } : row
      )),
    }));

    if (profile.id === activeUser?.id && onProfileChange) {
      onProfileChange({ ...(buyerProfile || profile), reseller_dashboard_enabled: isEnabled });
    }
  }

  // API Call: Update B2B client inquiry status tags
  async function updateInquiryStatus(inquiryId, status) {
    if (!isSupabaseConfigured || !allowed) return;

    const isOrder = (adminData.optional.orders || []).some(row => row.id === inquiryId);
    const sourceTable = isOrder ? 'orders' : 'inquiries';

    const { error } = await supabase
      .from(sourceTable)
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', inquiryId);

    if (error) {
      alert(error.message);
      return;
    }

    setAdminData((current) => ({
      ...current,
      optional: {
        ...current.optional,
        [sourceTable]: (current.optional[sourceTable] || []).map((row) =>
          row.id === inquiryId ? { ...row, status } : row
        ),
      },
    }));
  }

  // API Call: Direct update for vendor profile attributes (vendor_code, approval_status, partner_name, price_group, etc.)
  async function updateVendorProfile(profileId, updateData) {
    if (!isSupabaseConfigured || !allowed || !profileId) return false;

    // Remove fields that do not exist as root columns in the profiles DB schema
    // and store them inside qualification JSONB to avoid PostgREST schema cache errors
    const {
      account_locked,
      locked_reason,
      ...safeUpdate
    } = updateData || {};

    const targetProfile = (adminData.profiles || []).find((p) => p.id === profileId) || {};
    const existingQual = (typeof targetProfile.qualification === 'object' && targetProfile.qualification) ? targetProfile.qualification : {};
    const qualToSet = (typeof safeUpdate.qualification === 'object' && safeUpdate.qualification) ? safeUpdate.qualification : { ...existingQual };

    if (account_locked !== undefined || locked_reason !== undefined) {
      safeUpdate.qualification = {
        ...qualToSet,
        ...(account_locked !== undefined ? { account_locked } : {}),
        ...(locked_reason !== undefined ? { locked_reason } : {}),
      };
    }

    const update = {
      ...safeUpdate,
      updated_at: new Date().toISOString(),
    };

    let { error } = await supabase
      .from('profiles')
      .update(update)
      .eq('id', profileId);

    // If qualification column doesn't exist on public.profiles, retry without it
    if (error && error.message?.includes('qualification')) {
      const { qualification, ...withoutQual } = update;
      const retryResult = await supabase
        .from('profiles')
        .update(withoutQual)
        .eq('id', profileId);
      error = retryResult.error;
    }

    if (error) {
      alert(`Failed to update vendor profile: ${error.message}`);
      return false;
    }

    setAdminData((current) => ({
      ...current,
      profiles: current.profiles.map((row) => (
        row.id === profileId ? { ...row, ...updateData, ...update } : row
      )),
    }));

    if (profileId === activeUser?.id && onProfileChange) {
      onProfileChange({ ...(buyerProfile || {}), ...updateData, ...update });
    }

    return true;
  }

  // API Call: Fetch all service reviews and product reviews for moderation
  async function loadSiteReviews() {
    if (!isSupabaseConfigured) {
      setReviewsError('Supabase is not configured.');
      return;
    }
    setReviewsLoading(true);
    setReviewsError('');
    try {
      const [serviceRes, productRes] = await Promise.all([
        supabase
          .from('service_reviews')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('product_reviews')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
      ]);

      if (serviceRes.error) console.warn('Service reviews fetch warning:', serviceRes.error);
      if (productRes.error) console.warn('Product reviews fetch warning:', productRes.error);

      setAllSiteReviews(serviceRes.data || []);
      setAllProductReviews(productRes.data || []);
      setPendingReviews((serviceRes.data || []).filter(r => r.status === 'pending'));
    } catch (err) {
      console.error('Error loading reviews for moderation:', err);
      setReviewsError(err.message || 'Failed to load reviews.');
    } finally {
      setReviewsLoading(false);
    }
  }

  // API Call: Approve/Delete reviews (service_reviews or product_reviews)
  async function handleReviewAction(reviewId, action, targetTable = 'product') {
    if (!isSupabaseConfigured) return;
    setReviewActionLoading(reviewId);
    try {
      const table = targetTable === 'service' || targetTable === 'service_reviews' ? 'service_reviews' : 'product_reviews';
      if (action === 'approve') {
        const { error } = await supabase
          .from(table)
          .update({ status: 'approved' })
          .eq('id', reviewId);
        if (error) throw error;
      } else if (action === 'delete') {
        const { error } = await supabase
          .from(table)
          .delete()
          .eq('id', reviewId);
        if (error) throw error;
      }
      await loadSiteReviews();
    } catch (err) {
      console.error(`Error ${action} review:`, err);
      setReviewsError(err.message || `Failed to ${action} review.`);
    } finally {
      setReviewActionLoading(null);
    }
  }

  // Lifecycle loading
  useEffect(() => {
    void loadAdminData();
    void loadSiteReviews();
  }, [allowed, activeUser?.id]);

  useEffect(() => {
    if (
      hasLoadedRef.current &&
      (activeTab === 'dashboard' || activeTab === 'pipeline' || activeTab === 'buyer-activity' || activeTab === 'partners' || activeTab === 'enquires' || activeTab === 'tracking' || activeTab === 'api-manager') &&
      allowed
    ) {
      void loadAdminData({ silent: true });
    }
    if (activeTab === 'reviews' && allowed) {
      void loadSiteReviews();
    }
  }, [activeTab, allowed]);

  // Real-time synchronization for new Signups, Developer API requests, Orders, and Inquiries
  useEffect(() => {
    if (!isSupabaseConfigured || !allowed) return;

    const channel = supabase
      .channel('admin-realtime-notifications')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        () => {
          void loadAdminData({ silent: true });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'api_keys' },
        () => {
          void loadAdminData({ silent: true });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'inquiries' },
        () => {
          void loadAdminData({ silent: true });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          void loadAdminData({ silent: true });
        }
      )
      .subscribe();

    const handleWindowFocus = () => {
      // Throttle window focus revalidation to at least 60 seconds interval and always run silently in background
      const now = Date.now();
      if (now - lastFetchTimeRef.current < 60000) {
        return;
      }
      void loadAdminData({ silent: true });
    };
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [allowed]);

  const userCartMap = useMemo(() => joinByUser(adminData.cartItems), [adminData.cartItems]);
  const userFavoriteMap = useMemo(() => joinByUser(adminData.favorites), [adminData.favorites]);

  const enquiryRows = useMemo(() => {
    const profileMap = new Map((adminData.profiles || []).map(p => [p.id, p]));
    const defaultAddressMap = new Map();
    (adminData.optional.addresses || []).forEach(addr => {
      if (addr.is_default || !defaultAddressMap.has(addr.user_id)) {
        defaultAddressMap.set(addr.user_id, addr);
      }
    });

    const rawInquiries = (adminData.optional.inquiries || []).map(i => {
      const p = profileMap.get(i.user_id);
      return {
        ...i,
        _sourceTable: 'inquiries',
        account_email: i.email || p?.email || null,
        account_name: p?.full_name || p?.business_name || null,
      };
    });

    const rawOrders = (adminData.optional.orders || [])
      .filter(o => {
        const s = String(o.status || '').toLowerCase().trim();
        return s !== 'draft' && s !== 'unpaid';
      })
      .map(o => {
        const p = profileMap.get(o.user_id);
        const deliveryAddr = Array.isArray(o.order_delivery_addresses) ? o.order_delivery_addresses[0] : o.order_delivery_addresses;
        const dropshipSender = Array.isArray(o.order_dropship_senders) ? o.order_dropship_senders[0] : o.order_dropship_senders;
        const fulfillments = Array.isArray(o.order_fulfillments) ? o.order_fulfillments : [];
        const latestFulfillment = fulfillments.toSorted((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0];
        const normalizedItems = (Array.isArray(o.order_items) && o.order_items.length > 0)
          ? o.order_items.map(it => ({
              ...it,
              product_title: it.product_title || it.title,
              title: it.product_title || it.title,
              price: it.unit_price ?? it.price,
              unit_price: it.unit_price ?? it.price,
              image: it.thumbnail_url || it.image,
              thumbnail_url: it.thumbnail_url || it.image,
            }))
          : (o.items || []);

        const isApi = Boolean(
          o.isApi ||
          o.api_key_id ||
          o.reseller_order_id ||
          o.platform === 'api' ||
          (typeof o.order_number === 'string' && (o.order_number.startsWith('API-') || o.order_number.startsWith('api-'))) ||
          o.payment_method === 'api_invoice_payment' ||
          (typeof o.message === 'string' && /\[(?:Wholesale API Order|API Dropship Order|API Order)/i.test(o.message))
        );

        const rawCountryCode = String(deliveryAddr?.country_code || o.recipient_country_code || '').trim().toUpperCase();
        const rawCountryName = String(deliveryAddr?.country || o.recipient_country || '').trim();
        const isInternational = Boolean(
          o.is_international ||
          (rawCountryCode && rawCountryCode !== 'IN') ||
          (rawCountryName && !/^(in|ind|india)$/i.test(rawCountryName))
        );
        const resolvedCountry = rawCountryName || (isInternational ? 'International Destination' : 'India');
        const resolvedCountryCode = rawCountryCode || (isInternational ? '' : 'IN');

        return {
          ...o,
          _sourceTable: 'orders',
          isApi,
          is_international: isInternational,
          recipient_country: resolvedCountry,
          recipient_country_code: resolvedCountryCode,
          shipping_fee_inr: Number(o.shipping_fee_inr || 0),
          wholesale_subtotal_inr: Number(o.wholesale_subtotal_inr || 0),
          total_wholesale_inr: Number(o.total_wholesale_inr || 0),
          billed_weight_kg: Number(o.billed_weight_kg || 0),
          order_currency: String(o.order_currency || o.currency || 'INR').trim().toUpperCase() || 'INR',
          customer_shipping_amount: Number(o.customer_shipping_amount || 0),
          customer_shipping_method: o.customer_shipping_method || null,
          account_email: o.email || p?.email || null,
          account_name: p?.full_name || p?.business_name || null,
          order_delivery_addresses: deliveryAddr,
          order_dropship_senders: dropshipSender,
          order_items: normalizedItems,
          items: normalizedItems,
          buyer_name: deliveryAddr?.recipient_name || o.buyer_name,
          phone: deliveryAddr?.phone || o.phone,
          email: deliveryAddr?.email || o.email,
          pincode: deliveryAddr?.pincode || o.pincode,
          dropship_recipient_name: deliveryAddr?.recipient_name || o.dropship_recipient_name,
          dropship_recipient_phone: deliveryAddr?.phone || o.dropship_recipient_phone,
          dropship_recipient_address: deliveryAddr?.address_line1 || o.dropship_recipient_address,
          dropship_recipient_city: deliveryAddr?.city || o.dropship_recipient_city,
          dropship_recipient_state: deliveryAddr?.state || o.dropship_recipient_state,
          dropship_recipient_pincode: deliveryAddr?.pincode || o.dropship_recipient_pincode,
          dropship_recipient_country: resolvedCountry,
          dropship_recipient_country_code: resolvedCountryCode,
          dropship_sender_name: dropshipSender?.sender_name || o.dropship_sender_name,
          dropship_sender_phone: dropshipSender?.sender_phone || o.dropship_sender_phone,
          dropship_sender_address: dropshipSender?.sender_address || o.dropship_sender_address,
          dropship_sender_city: dropshipSender?.sender_city || o.dropship_sender_city,
          dropship_sender_state: dropshipSender?.sender_state || o.dropship_sender_state,
          dropship_sender_pincode: dropshipSender?.sender_pincode || o.dropship_sender_pincode,
          dropship_packing_preference: dropshipSender?.packing_preference || o.dropship_packing_preference,
          tracking_carrier: latestFulfillment?.tracking_carrier || o.tracking_carrier,
          tracking_number: latestFulfillment?.tracking_number || o.tracking_number,
          tracking_message: latestFulfillment?.tracking_message || o.tracking_message,
        };
      });

    const rawApiOrders = (adminData.optional.api_orders || [])
      .filter(a => {
        const s = String(a.status || '').toLowerCase().trim();
        return s !== 'draft' && s !== 'unpaid';
      })
      .map(a => {
        const p = profileMap.get(a.user_id);
        const defaultAddr = a.user_id ? defaultAddressMap.get(a.user_id) : null;
        const customDispatchAddr = p?.qualification?.dispatch_address || null;

        let extractedNoteEmail = null;
        let explicitSenderAddress = null;
        let parsedShippingFeeInr = 0;
        let parsedWholesaleInr = 0;
        let parsedTotalInr = 0;
        let parsedWeightKg = 0;
        let parsedCountryFromNotes = '';
        if (a.shipping_notes) {
          const match = a.shipping_notes.match(/(?:Dispatched to|email[:\s]+)([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
          if (match) extractedNoteEmail = match[1];

          const addrMatch = a.shipping_notes.match(/\[Sender Address:\s*({[^}]+})\]/i);
          if (addrMatch) {
            try {
              explicitSenderAddress = JSON.parse(addrMatch[1]);
            } catch (_) {}
          }

          const intlMatch = a.shipping_notes.match(/International Shipping\s*\(([^,)]+)(?:,\s*([0-9.]+)\s*kg)?\):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
          if (intlMatch) {
            parsedCountryFromNotes = (intlMatch[1] || '').trim();
            if (intlMatch[2]) parsedWeightKg = Number(intlMatch[2]) || 0;
            if (intlMatch[3]) parsedShippingFeeInr = Number(intlMatch[3].replace(/,/g, '')) || 0;
          }

          const subMatch = a.shipping_notes.match(/Wholesale (?:Subtotal|Due):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
          if (subMatch) parsedWholesaleInr = Number(subMatch[1].replace(/,/g, '')) || 0;

          const totMatch = a.shipping_notes.match(/Total Payable \(INR\):\s*₹?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
          if (totMatch) parsedTotalInr = Number(totMatch[1].replace(/,/g, '')) || 0;
        }

        const rawCountryCode = String(a.recipient_country_code || '').trim().toUpperCase();
        const rawCountryName = String(a.recipient_country || parsedCountryFromNotes || '').trim();
        const isInternational = Boolean(
          a.is_international ||
          (rawCountryCode && rawCountryCode !== 'IN') ||
          (rawCountryName && !/^(in|ind|india)$/i.test(rawCountryName))
        );
        const resolvedCountry = rawCountryName || (isInternational ? 'International Destination' : 'India');
        const resolvedCountryCode = rawCountryCode || (isInternational ? '' : 'IN');

        const apiItems = Array.isArray(a.items) ? a.items : [];
        const computedItemsWholesale = apiItems.reduce((sum, it) => {
          const wp = Number(it.wholesale_price || (it.selling_price && it.price && it.price < it.selling_price ? it.price : 0) || it.price || 0);
          return sum + wp * Math.max(1, parseInt(it.quantity || 1, 10));
        }, 0);
        const wholesaleSubtotalInr = Number(a.wholesale_subtotal_inr || 0) || parsedWholesaleInr || computedItemsWholesale;
        const shippingFeeInr = Number(a.shipping_fee_inr || 0) || parsedShippingFeeInr;
        const totalWholesaleInr = Number(a.total_wholesale_inr || 0) || parsedTotalInr || (wholesaleSubtotalInr + shippingFeeInr);
        const billedWeightKg = Number(a.billed_weight_kg || 0) || parsedWeightKg;
        const orderCurrency = String(a.order_currency || 'INR').trim().toUpperCase() || 'INR';
        const customerShippingAmount = Number(a.customer_shipping_amount || 0);
        const customerShippingMethod = a.customer_shipping_method || null;

        const senderName = a.sender_name || customDispatchAddr?.name || customDispatchAddr?.full_name || defaultAddr?.full_name || p?.business_name || p?.full_name || 'Reseller';
        const senderPhone = a.sender_phone || customDispatchAddr?.phone || customDispatchAddr?.phone_number || defaultAddr?.phone_number || p?.whatsapp || p?.phone || '';

        const senderLine1 = explicitSenderAddress?.address || explicitSenderAddress?.address_line1 || customDispatchAddr?.address_line1 || defaultAddr?.address_line1 || '';
        const senderLine2 = explicitSenderAddress?.address_line2 || customDispatchAddr?.address_line2 || defaultAddr?.address_line2 || '';
        const fullSenderStreet = [senderLine1, senderLine2].filter(Boolean).join(', ');

        const senderCity = explicitSenderAddress?.city || customDispatchAddr?.city || defaultAddr?.city || p?.city || '';
        const senderState = explicitSenderAddress?.state || customDispatchAddr?.state || defaultAddr?.state || p?.state || '';
        const senderPincode = explicitSenderAddress?.pincode || customDispatchAddr?.pincode || defaultAddr?.pincode || p?.pincode || '';

        const dropshipSenderObj = {
          sender_name: senderName,
          sender_phone: senderPhone,
          sender_address: fullSenderStreet,
          address_line1: senderLine1,
          address_line2: senderLine2,
          city: senderCity,
          state: senderState,
          pincode: senderPincode,
          packing_preference: a.packing_preference || 'Standard Protective Wholesale Packaging',
        };

        return {
          ...a,
          _sourceTable: 'api_orders',
          isApi: true,
          account_email: p?.email || extractedNoteEmail || a.client_email || a.email || null,
          account_name: p?.full_name || p?.business_name || null,
          is_dropship: true,
          is_international: isInternational,
          recipient_country: resolvedCountry,
          recipient_country_code: resolvedCountryCode,
          shipping_fee_inr: shippingFeeInr,
          wholesale_subtotal_inr: wholesaleSubtotalInr,
          total_wholesale_inr: totalWholesaleInr,
          billed_weight_kg: billedWeightKg,
          order_currency: orderCurrency,
          customer_shipping_amount: customerShippingAmount,
          customer_shipping_method: customerShippingMethod,
          total_amount: Number(a.total_amount || 0) > 0 ? Number(a.total_amount) : (totalWholesaleInr > 0 ? totalWholesaleInr : undefined),
          buyer_name: a.recipient_name || a.buyer_name,
          phone: a.recipient_phone || a.phone,
          email: a.recipient_email || a.email,
          pincode: a.recipient_pincode || a.pincode,
          dropship_sender_name: senderName,
          dropship_sender_phone: senderPhone,
          dropship_sender_address: fullSenderStreet,
          dropship_sender_city: senderCity,
          dropship_sender_state: senderState,
          dropship_sender_pincode: senderPincode,
          order_dropship_senders: dropshipSenderObj,
          dropship_recipient_name: a.recipient_name,
          dropship_recipient_phone: a.recipient_phone,
          dropship_recipient_address: a.recipient_address,
          dropship_recipient_city: a.recipient_city,
          dropship_recipient_state: a.recipient_state,
          dropship_recipient_pincode: a.recipient_pincode,
          dropship_recipient_country: resolvedCountry,
          dropship_recipient_country_code: resolvedCountryCode,
          dropship_packing_preference: a.packing_preference,
          message: a.shipping_notes || a.message,
        };
      });

    const combined = [...rawInquiries, ...rawOrders, ...rawApiOrders];
    combined.sort((a, b) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return timeB - timeA;
    });
    return combined;
  }, [adminData.optional.inquiries, adminData.optional.orders, adminData.optional.api_orders, adminData.optional.addresses, adminData.profiles]);

  const newOrdersCount = useMemo(() => {
    return enquiryRows.filter(i => {
      const isOrder = i._sourceTable === 'orders' ||
        i._sourceTable === 'api_orders' ||
        i.inquiry_type === 'cart_payment' ||
        i.inquiry_type === 'cart_payment_fallback' ||
        i.inquiry_type === 'reseller_api_order';
      const isNew = isNeedsAttentionStatus(i.status);
      return isOrder && isNew;
    }).length;
  }, [enquiryRows]);

  const newEnquiriesCount = useMemo(() => {
    return (adminData.optional.inquiries || []).filter(r => {
      const isNew = (r.status || 'new').toLowerCase() === 'new';
      const isOrderType = r.inquiry_type === 'reseller_api_order' ||
        r.inquiry_type === 'cart_payment' ||
        r.inquiry_type === 'cart_payment_fallback';
      return isNew && !isOrderType;
    }).length;
  }, [adminData.optional.inquiries]);

  const pendingApiRequestsCount = useMemo(() => {
    const keys = adminData?.optional?.api_keys || [];
    const profiles = adminData?.profiles || [];
    const profileMap = new Map(profiles.map(p => [p.id, p]));

    return keys.filter(k => {
      if (k.is_active) return false;
      if (k.approval_status === 'approved' || k.approval_status === 'rejected') return false;
      const p = k.profiles || profileMap.get(k.user_id);
      const hasAccessRequest = k.approval_status === 'pending' ||
        Boolean(p?.qualification?.api_access_request) ||
        Boolean(k.request_details);
      return hasAccessRequest;
    }).length;
  }, [adminData?.optional?.api_keys, adminData?.profiles]);

  const sidebarSections = [
    {
      title: 'General',
      items: [
        { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, badge: null },
        { key: 'admins', label: 'Admins', icon: ShieldCheck, badge: null },
        { key: 'pipeline', label: 'Accounts', icon: Users, badge: null },
        { key: 'partners', label: 'Vendors', icon: Award, badge: null },
        { key: 'stock', label: 'Products', icon: Box, badge: null },
      ],
    },
    {
      title: 'Sales',
      items: [
        { key: 'buyer-activity', label: 'Activity', icon: Activity, badge: null },
        { key: 'enquires', label: 'Enquiry', icon: Inbox, badge: newEnquiriesCount > 0 ? newEnquiriesCount : null },
        { key: 'tracking', label: 'Order', icon: Truck, badge: newOrdersCount > 0 ? newOrdersCount : null },
        { key: 'invoice-slip', label: 'Invoice', icon: Printer, badge: null },
        { key: 'coupons', label: 'Coupons', icon: Tag, badge: null },
        { key: 'influencers', label: 'Affiliate', icon: Users, badge: (adminData.optional.influencer_profiles || []).filter(p => !p.is_approved).length > 0 ? (adminData.optional.influencer_profiles || []).filter(p => !p.is_approved).length : null },
        { key: 'reviews', label: 'Reviews', icon: MessageSquareText, badge: pendingReviews.length > 0 ? pendingReviews.length : null },
      ],
    },
    {
      title: 'Settings',
      items: [
        { key: 'country-pricing', label: 'Country Pricing', icon: CurrencyDollarIcon, badge: null },
        { key: 'shipping-rates', label: 'Shipping Rates', icon: Globe, badge: null },
        { key: 'blogs', label: 'Blog Manager', icon: FileText, badge: null },
        { key: 'builder', label: 'Page Builder', icon: Layers, badge: null },
        { key: 'directory', label: 'Internal Link', icon: Compass, badge: null },
        { key: 'seo', label: 'SEO Setting', icon: Search, badge: null },
        { key: 'api-manager', label: 'Developer API', icon: Code2, badge: pendingApiRequestsCount > 0 ? pendingApiRequestsCount : null },
      ],
    },
  ];

  const activeTabItem = useMemo(() => {
    for (const section of sidebarSections) {
      const item = section.items.find((it) => it.key === activeTab);
      if (item) return item;
    }
    return { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard };
  }, [activeTab, sidebarSections]);

  // Only show the blocking full-page loading screen on initial mount before records are loaded
  const isDataLoading = !adminData?.hasLoaded && status === 'loading';

  if (authChecking) {
    return (
      <section className="admin-loading-screen">
        <AdminLoadingScreen
          title="Weave 365 Admin"
          subtitle="Verifying credentials and loading dashboard..."
        />
      </section>
    );
  }

  if (!activeUser) {
    return (
      <section className="admin-locked-page">
        <LockKeyhole size={34} />
        <h1>Admin Login Required</h1>
        <p>Login with your admin email and password to open the dashboard.</p>
        <button type="button" className="primary-button" onClick={() => navigate ? navigate('signup', null, null, { mode: 'login' }) : openAuth && openAuth()}>Login as Admin</button>
      </section>
    );
  }

  if (!allowed) {
    return (
      <section className="admin-locked-page">
        <LockKeyhole size={34} />
        <h1>Admin Access Only</h1>
        <p>{activeUser.email} is logged in, but this email is not in your admin list.</p>
      </section>
    );
  }

  if (!isSupabaseConfigured) {
    return (
      <section className="admin-locked-page">
        <LockKeyhole size={34} />
        <h1>Supabase Required</h1>
        <p>Configure Supabase environment variables before using the admin dashboard.</p>
      </section>
    );
  }

  const userName = activeUser?.email ? activeUser.email.split('@')[0] : 'admin';
  const notificationCount = pendingReviews.length;

  return (
    <section className="admin-layout-container">
      {/* Mobile Drawer Backdrop Overlay */}
      {isMobileSidebarOpen && (
        <div
          className="admin-mobile-backdrop"
          onClick={() => setIsMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* 1. Sidebar Panel (Desktop & Mobile Drawer) */}
      <aside className={`admin-sidebar-nav ${isSidebarOpen ? 'open' : 'closed'} ${isSidebarMinimized ? 'minimized' : ''} ${isMobileSidebarOpen ? 'mobile-open' : ''}`}>
        <div className="admin-sidebar-header">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="admin-sidebar-brand-link"
            title="Open Weave365 Homepage in new tab"
            tabIndex={isSidebarMinimized ? -1 : undefined}
          >
            <img
              src={assetSrc(brandLogo)}
              alt={storeConfig.name}
              style={{ height: 'var(--admin-space-6)', width: 'auto', objectFit: 'contain' }}
            />
          </a>
          {/* Desktop minimize button */}
          <button
            type="button"
            className="sidebar-toggle-btn admin-desktop-toggle-btn"
            onClick={toggleSidebarMinimized}
            title={isSidebarMinimized ? 'Expand Sidebar' : 'Minimize Sidebar'}
            aria-label={isSidebarMinimized ? 'Expand Sidebar' : 'Minimize Sidebar'}
            aria-expanded={!isSidebarMinimized}
          >
            <ChevronLeft
              size={16}
              className={`admin-toggle-chevron ${isSidebarMinimized ? 'collapsed' : ''}`}
            />
          </button>
          {/* Mobile drawer close button */}
          <button
            type="button"
            className="sidebar-toggle-btn admin-mobile-close-btn"
            onClick={() => setIsMobileSidebarOpen(false)}
            title="Close Menu"
            aria-label="Close Menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="admin-sidebar-menu-wrapper">
          {sidebarSections.map((section) => (
            <div key={section.title} className="sidebar-group-section">
              <span className="sidebar-group-title">{section.title}</span>
              <div className="admin-sidebar-menu">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.key;
                  const isBadgeActive = Boolean(item.badge);
                  const hasBadgeCount = isBadgeActive && typeof item.badge !== 'boolean';
                  const badgeText = hasBadgeCount ? String(item.badge) : '';
                  const isSingleDigit = badgeText.length === 1;

                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={`admin-sidebar-item ${isActive ? 'active' : ''}`}
                      onClick={() => setActiveTab(item.key)}
                      title={isSidebarMinimized ? (isBadgeActive ? `${item.label} (${hasBadgeCount ? badgeText : 'Alert'})` : item.label) : undefined}
                    >
                      <span className="admin-sidebar-item-content">
                        <span className="admin-sidebar-icon-wrap">
                          <Icon size={18} />
                          {isBadgeActive && (
                            <span
                              className={`admin-sidebar-badge-floating ${isSingleDigit ? 'is-single-digit' : ''} ${!hasBadgeCount ? 'is-dot' : ''}`}
                              aria-label={hasBadgeCount ? `${badgeText} notifications` : 'Notification'}
                            >
                              {badgeText}
                            </span>
                          )}
                        </span>
                        <span className="admin-sidebar-item-label">{item.label}</span>
                      </span>
                      {isBadgeActive && (
                        <span
                          className={`admin-sidebar-badge ${isSingleDigit ? 'is-single-digit' : ''} ${!hasBadgeCount ? 'is-dot' : ''}`}
                          aria-label={hasBadgeCount ? `${badgeText} notifications` : 'Notification'}
                        >
                          {badgeText}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

      </aside>

      {/* 2. Main content area */}
      <main className="admin-main-viewport">
        {/* Mobile Top Sticky Navigation Bar */}
        <header className="admin-mobile-top-bar">
          <button
            type="button"
            className="admin-mobile-menu-btn"
            onClick={() => setIsMobileSidebarOpen(true)}
            aria-label="Open Admin Navigation Menu"
          >
            <Menu size={20} />
          </button>

          <div className="admin-mobile-brand">
            <img
              src={assetSrc(brandLogo)}
              alt={storeConfig.name}
              style={{ height: 'var(--text-md)', width: 'auto', objectFit: 'contain' }}
            />
            <span className="admin-mobile-tab-badge">
              {activeTabItem?.label || 'Admin'}
            </span>
          </div>
        </header>

        <div className="admin-page-scrollable-content">
          {isDataLoading ? (
            <AdminLoadingScreen
              title={TAB_LOADING_METADATA[activeTab]?.title || `Loading ${activeTabItem?.label || 'Admin'}...`}
              subtitle={TAB_LOADING_METADATA[activeTab]?.subtitle || 'Fetching real-time records from secure database…'}
            />
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardOverview
                  adminData={adminData}
                  updateInquiryStatus={updateInquiryStatus}
                  loadAdminData={loadAdminData}
                  setSelectedUserList={setSelectedUserList}
                  handleRefreshCatalogCache={handleRefreshCatalogCache}
                  syncStatus={syncStatus}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'admins' && (
                <AdminsManager
                  adminData={adminData}
                  user={activeUser}
                  toggleResellerDashboard={toggleResellerDashboard}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'pipeline' && (
                <BuyerPipeline
                  adminData={adminData}
                  products={products}
                  status={status}
                  syncStatus={syncStatus}
                  loadAdminData={loadAdminData}
                  handleRefreshCatalogCache={handleRefreshCatalogCache}
                  setSelectedUserList={setSelectedUserList}
                  toggleResellerDashboard={toggleResellerDashboard}
                  updateInquiryStatus={updateInquiryStatus}
                  user={activeUser}
                  updateProfile={updateVendorProfile}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'blogs' && (
                <BlogManager
                  blogs={blogs}
                  setBlogs={setBlogs}
                  adminData={adminData}
                  loadAdminData={loadAdminData}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'seo' && (
                <SeoSettings
                  adminData={adminData}
                  loadAdminData={loadAdminData}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'builder' && (
                <PageBuilder
                  landingPages={landingPages}
                  setLandingPages={setLandingPages}
                  adminData={adminData}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'directory' && (
                <DirectoryManager loading={isDataLoading} />
              )}

              {activeTab === 'reviews' && (
                <ReviewsModeration
                  reviewsFilter={reviewsFilter}
                  setReviewsFilter={setReviewsFilter}
                  reviewsCategory={reviewsCategory}
                  setReviewsCategory={setReviewsCategory}
                  allSiteReviews={allSiteReviews}
                  allProductReviews={allProductReviews}
                  reviewsLoading={reviewsLoading}
                  reviewsError={reviewsError}
                  loadSiteReviews={loadSiteReviews}
                  reviewActionLoading={reviewActionLoading}
                  handleReviewAction={handleReviewAction}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'partners' && (
                <VendorApplications
                  adminData={adminData}
                  loadAdminData={loadAdminData}
                  updateVendorProfile={updateVendorProfile}
                  products={products}
                  user={activeUser}
                  buyerProfile={buyerProfile}
                  navigate={navigate}
                  setActiveTab={setActiveTab}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'tracking' && (
                <AdminTrackingPanel
                  inquiries={enquiryRows}
                  profiles={adminData.profiles}
                  products={products}
                  loadAdminData={loadAdminData}
                  loading={isDataLoading}
                />
              )}

              {(activeTab === 'stock' || activeTab === 'products') && (
                <AdminProductsManager
                  products={products}
                  user={activeUser}
                  buyerProfile={buyerProfile}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'influencers' && (
                <InfluencerManager loading={isDataLoading} loadAdminData={loadAdminData} />
              )}

              {activeTab === 'buyer-activity' && (
                <BuyerActivity
                  adminData={adminData}
                  products={products}
                  loadAdminData={loadAdminData}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'invoice-slip' && (
                <InvoiceCourierManager
                  inquiries={enquiryRows}
                  products={products}
                  loadAdminData={loadAdminData}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'enquires' && (
                <EnquiresManager
                  adminData={adminData}
                  loadAdminData={loadAdminData}
                  products={products}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'country-pricing' && (
                <CountryPricingManager
                  adminData={adminData}
                  loading={isDataLoading}
                  onOpenShippingRates={() => setActiveTab('shipping-rates')}
                />
              )}

              {activeTab === 'shipping-rates' && (
                <ShippingRatesManager
                  adminData={adminData}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'api-manager' && (
                <ApiManager
                  adminData={adminData}
                  loadAdminData={loadAdminData}
                  user={activeUser}
                  loading={isDataLoading}
                />
              )}

              {activeTab === 'coupons' && (
                <CouponsManager
                  adminData={adminData}
                  loadAdminData={loadAdminData}
                  user={activeUser}
                  loading={isDataLoading}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* 3. Global Dialog Overlays */}
      <UserListModal
        selectedUserList={selectedUserList}
        setSelectedUserList={setSelectedUserList}
        userCartMap={userCartMap}
        userFavoriteMap={userFavoriteMap}
        products={products}
      />

      <LightboxOverlay
        lightboxImage={lightboxImage}
        setLightboxImage={setLightboxImage}
      />
    </section>
  );
}
