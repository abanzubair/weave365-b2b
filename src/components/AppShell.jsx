'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useStorefront } from '../store/useStorefront.js';
import { useCountryCurrency } from '../store/useCountryCurrency.js';
import { adminEmails, serviceablePincodes, storeConfig } from '../config.js';
import { persistCart, persistFavorites, readLocal, parseCartVariantCode, changeCartColor, upsertCartSelections, resolveItemVariant } from '../utils/cartHelpers.js';
import { loadProfileForUser, syncProfileFromUser } from '../utils/profileHelpers.js';
import { getCachedAuth, clearCachedAuth } from '../utils/authCache.js';
import { getBuyerAccess, isProfileComplete } from '../utils/buyerAccess.js';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';
import { captureFirstTouchAttribution, getStoredAttribution } from '../utils/firstTouchAttribution.js';
import { syncGaAdminOptOut } from '../utils/analytics.js';
import {
  setStoredReferralCode,
  handleIncomingReferral,
  setOwnAffiliateCode,
  clearOwnAffiliateCode,
  clearStoredReferralCode,
} from '../utils/influencerHelpers.js';
import { useAppNavigate } from '../hooks/useAppNavigate.js';
import {
  fetchVendorStockOverrides,
  getVendorStockLocal,
  applyStockOverridesToProducts,
  VENDOR_STOCK_UPDATED_EVENT,
  VENDOR_STOCK_STORAGE_KEY,
} from '../utils/vendorStockService.js';

import dynamic from 'next/dynamic';
import { SiteHeader } from './SiteHeader.jsx';
import { MobileMenu } from './MobileMenu.jsx';

const SearchOverlay = dynamic(
  () => import('./SearchOverlay.jsx').then((m) => m.SearchOverlay),
  { ssr: false }
);
const CartDrawer = dynamic(
  () => import('./CartDrawer.jsx').then((m) => m.CartDrawer),
  { ssr: false }
);
const ChatConciergeWidget = dynamic(
  () => import('./chat/ChatConciergeWidget.jsx').then((m) => m.ChatConciergeWidget),
  { ssr: false }
);
const NewYearOfferModal = dynamic(
  () => import('../features/new-year-offer/NewYearOfferModal.jsx').then((m) => m.NewYearOfferModal),
  { ssr: false }
);
import { ProfileCompletionPopup } from './ProfileCompletionPopup.jsx';
import { InternalLinkNetwork } from './InternalLinkNetwork.jsx';
import { Footer } from './Footer.jsx';

const SKIP_PRODUCT_FETCH_PAGES = [
  '/',
  '/privacy-security',
  '/terms-conditions',
  '/supplier-terms-conditions',
  '/disclaimer',
  '/shipping-delivery',
  '/returns-cancellation',
  '/about',
  '/contact',
  '/bulk-inquiry',
  '/reviews',
  '/faq',
  '/reseller-faqs',
  '/sell-banarasi-sarees',
  '/hi/sell-banarasi-sarees',
];

function isCatalogOrProductOrCheckoutRoute(pathname) {
  const isCategoryOrCatalogue = pathname === '/catalogue' || pathname === '/new-arrivals';
  const isProductPage = /^\/[^/]+\/[^/]+/.test(pathname) && !pathname.startsWith('/hi/') && !pathname.startsWith('/wholesale/');
  const isCheckoutPage = pathname.startsWith('/checkout') || pathname.startsWith('/cart');
  return { isCategoryOrCatalogue, isProductPage, isCheckoutPage };
}

function scheduleIdleTask(task, timeoutMs = 2500) {
  if (typeof window === 'undefined') return () => {};
  let idleId = null;
  let fallbackTimer = null;

  if ('requestIdleCallback' in window) {
    idleId = window.requestIdleCallback(() => {
      task();
    }, { timeout: timeoutMs });
  } else {
    fallbackTimer = setTimeout(() => {
      task();
    }, timeoutMs);
  }

  return () => {
    if (idleId !== null && 'cancelIdleCallback' in window) {
      window.cancelIdleCallback(idleId);
    }
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
    }
  };
}

export function AppShell({ children }) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const navigate = useAppNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  const {
    user,
    setUser,
    buyerProfile,
    setBuyerProfile,
    vendorOnboarding,
    setVendorOnboarding,
    isProfileHydrated,
    setIsProfileHydrated,
    cartOpen,
    setCartOpen,
    menuOpen,
    setMenuOpen,
    searchActive,
    setSearchActive,
    dropdownOpen,
    setDropdownOpen,
    scrolled,
    pastHero,
    cart,
    setCart,
    favorites,
    setFavorites,
    setIsCartHydrated,
    pincode,
    setPincode,
    codStatus,
    setCodStatus,
    products,
    setProducts,
    isCatalogHydrated,
    configOptions,
    setConfigOptions,
  } = useStorefront();

  // Mobile menu opens instantly via CSS transform (no dynamic fetch or mount lag)

  // Expose global navigate for legacy AppLink / window clicks
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.__appNavigate = navigate;
    }
  }, [navigate]);

  // Disable GA4 across SPA navigations onto /admin (or localhost)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isLocalHost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    window['ga-disable-G-4K369BHS5L'] =
      isLocalHost || (typeof pathname === 'string' && pathname.startsWith('/admin'));
  }, [pathname]);

  // Protect catalogue & product imagery from casual right-click saving, drag-saving, and browser selection
  useEffect(() => {
    const handleContextMenu = (e) => {
      const target = e.target;
      if (!target) return;
      const isProtected =
        target.tagName === 'IMG' ||
        target.hasAttribute?.('data-protect-image') ||
        target.closest?.('.product-card') ||
        target.closest?.('.card-media') ||
        target.closest?.('.catalog-main-image') ||
        target.closest?.('.zoom-modal') ||
        target.closest?.('.zoom-backdrop') ||
        target.closest?.('.vertical-thumbs') ||
        target.closest?.('.variation-drawer') ||
        target.closest?.('[data-protect-image="true"]');

      if (isProtected) {
        e.preventDefault();
      }
    };

    const handleDragStart = (e) => {
      const target = e.target;
      if (!target) return;
      if (
        target.tagName === 'IMG' ||
        target.closest?.('.card-media') ||
        target.closest?.('.catalog-main-image') ||
        target.closest?.('.zoom-modal') ||
        target.closest?.('.vertical-thumbs') ||
        target.closest?.('[data-protect-image="true"]')
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', handleContextMenu, { capture: true });
    document.addEventListener('dragstart', handleDragStart, { capture: true });

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu, { capture: true });
      document.removeEventListener('dragstart', handleDragStart, { capture: true });
    };
  }, []);

  // Initialize global country pricing & currency conversion
  useEffect(() => {
    useCountryCurrency.getState().initCountryCurrency();
  }, []);

  // Capture first-touch attribution once on mount (localStorage only, zero network calls)
  useEffect(() => {
    captureFirstTouchAttribution();
  }, []);

  // Inbound affiliate referral detection (?ref=..., ?affiliate=..., ?influencer=...)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      void handleIncomingReferral(window.location.search);
    }
  }, [pathname]);

  // Ensure every route transition cleanly starts at the top of the new page
  useEffect(() => {
    if (typeof window !== 'undefined' && !window.location.hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [pathname]);

  // Lazy-load config options strictly during idle or when shell features require them
  useEffect(() => {
    const { isCategoryOrCatalogue, isProductPage } = isCatalogOrProductOrCheckoutRoute(pathname);

    if (SKIP_PRODUCT_FETCH_PAGES.includes(pathname) || isCategoryOrCatalogue || isProductPage) {
      return;
    }

    let idleId;
    const timer = setTimeout(() => {
      const runFetch = () => {
        if (!configOptions || Object.keys(configOptions).length === 0) {
          import('../productData.js').then((m) => m.fetchConfigOptions()).then(setConfigOptions).catch(() => {});
        }
      };

      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        idleId = window.requestIdleCallback(runFetch, { timeout: 15000 });
      } else {
        runFetch();
      }
    }, 6000);

    return () => {
      clearTimeout(timer);
      if (idleId && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [pathname, configOptions, setConfigOptions]);

  // Listen for vendor stock real-time sync events from developer panel
  useEffect(() => {
    const handleStockUpdate = (event) => {
      const overrides = event.detail || getVendorStockLocal();
      if (overrides && Object.keys(overrides).length > 0) {
        const currentProds = useStorefront.getState().products;
        if (currentProds && currentProds.length > 0) {
          const updated = applyStockOverridesToProducts(currentProds, overrides);
          setProducts(updated);
        }
      }
    };
    window.addEventListener(VENDOR_STOCK_UPDATED_EVENT, handleStockUpdate);

    // Cross-tab synchronization via native storage event
    const handleStorageChange = (e) => {
      if (e.key === VENDOR_STOCK_STORAGE_KEY && e.newValue) {
        try {
          const overrides = JSON.parse(e.newValue);
          if (overrides && Object.keys(overrides).length > 0) {
            const currentProds = useStorefront.getState().products;
            if (currentProds && currentProds.length > 0) {
              const updated = applyStockOverridesToProducts(currentProds, overrides);
              setProducts(updated);
            }
          }
        } catch (err) {
          // Ignore JSON parse errors from concurrent writes
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener(VENDOR_STOCK_UPDATED_EVENT, handleStockUpdate);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [setProducts]);

  // Background fetch to ensure fresh stock status from Supabase after page load settles,
  // skipped on pages where no products are loaded/needed (e.g. homepage '/' and static pages)
  useEffect(() => {
    if (SKIP_PRODUCT_FETCH_PAGES.includes(pathname)) {
      return;
    }

    const { isCategoryOrCatalogue, isProductPage, isCheckoutPage } = isCatalogOrProductOrCheckoutRoute(pathname);
    const isAdminOrAuth = pathname.startsWith('/admin') || pathname.startsWith('/signup') || pathname.startsWith('/login') || pathname.startsWith('/register');
    const needsStockOnRoute = !isAdminOrAuth && (isCategoryOrCatalogue || isProductPage || isCheckoutPage);

    const timer = setTimeout(() => {
      const currentProds = useStorefront.getState().products;
      if ((!currentProds || currentProds.length === 0) && !needsStockOnRoute) {
        return;
      }

      fetchVendorStockOverrides()
        .then((overrides) => {
          if (overrides && Object.keys(overrides).length > 0) {
            const latestProds = useStorefront.getState().products;
            if (latestProds && latestProds.length > 0) {
              const updated = applyStockOverridesToProducts(latestProds, overrides);
              setProducts(updated);
            }
          }
        })
        .catch((err) => console.warn('[AppShell] Vendor stock hydration notice:', err?.message || err));
    }, 500);

    return () => {
      clearTimeout(timer);
    };
  }, [pathname, setProducts]);

  // Supabase Auth Listener (fast local hydration + instant live session resolution)
  useEffect(() => {
    let isMounted = true;
    let authUnsubscribe = null;

    // Immediately restore cached local session if present so user sees their state with zero latency (0ms)
    const { user: cachedUser, buyerProfile: cachedProfile } = getCachedAuth();
    if (cachedUser) {
      setUser(cachedUser);
    }
    if (cachedProfile) {
      setBuyerProfile(cachedProfile);
    }
    setIsProfileHydrated(true);

    import('../supabaseClient.js').then(({ isSupabaseConfigured, supabase }) => {
      if (!isMounted) return;
      if (!isSupabaseConfigured || !supabase) {
        return;
      }

      const syncSession = (sessionUser) => {
        if (!isMounted) return;
        const curUser = useStorefront.getState().user;
        if (!sessionUser) {
          if (curUser) {
            clearCachedAuth();
            setUser(null);
            setBuyerProfile(null);
          }
          return;
        }
        if (curUser?.id !== sessionUser.id || sessionUser.updated_at !== curUser?.updated_at) {
          setUser(sessionUser);
        }
      };

      supabase.auth.getSession().then(({ data, error }) => {
        if (error) {
          const msg = String(error.message || '').toLowerCase();
          if (
            error.status === 400 ||
            error.status === 401 ||
            msg.includes('refresh token') ||
            msg.includes('invalid')
          ) {
            clearCachedAuth();
            if (isMounted) {
              setUser(null);
              setBuyerProfile(null);
            }
            supabase.auth.signOut({ scope: 'local' }).catch(() => {});
            return;
          }
        }
        const sessionUser = data?.session?.user || null;
        syncSession(sessionUser);
        if (sessionUser) {
          supabase.auth.getUser().then(({ data: userRes }) => {
            if (!isMounted || !userRes?.user) return;
            const cur = useStorefront.getState().user;
            if (
              !cur ||
              cur.id !== userRes.user.id ||
              userRes.user.updated_at !== cur.updated_at ||
              JSON.stringify(userRes.user.user_metadata || {}) !== JSON.stringify(cur.user_metadata || {})
            ) {
              setUser(userRes.user);
            }
          }).catch(() => {});
        }
      }).catch(() => {});

      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        syncSession(session?.user || null);
        if (event === 'PASSWORD_RECOVERY') {
          navigateRef.current?.('signup', null, null, { mode: 'reset-password' });
        }
      });

      authUnsubscribe = () => data?.subscription?.unsubscribe();
    }).catch((err) => {
      console.error('Error loading Supabase auth:', err);
    });

    return () => {
      isMounted = false;
      if (authUnsubscribe) authUnsubscribe();
    };
  }, [setUser, setBuyerProfile, setIsProfileHydrated]);

  // Single-round-trip User Bootstrap (Profile, Affiliate, Vendor Onboarding, Cart & Favorites)
  const currentUserId = user?.id;
  useEffect(() => {
    let isActive = true;

    if (!currentUserId) {
      setBuyerProfile(null);
      setVendorOnboarding(null);
      clearOwnAffiliateCode();
      setIsProfileHydrated(true);
      setCart(readLocal('cart_guest'));
      setFavorites(readLocal('favorites_guest'));
      setIsCartHydrated(true);
      return;
    }

    // Immediately seed cart & favorites from local cache to prevent empty flashes on page load/navigation
    const localCachedCart = readLocal(`cart_${currentUserId}`);
    if (localCachedCart && localCachedCart.length > 0) {
      setCart(localCachedCart);
    }
    const localCachedFavs = readLocal(`favorites_${currentUserId}`);
    if (localCachedFavs && localCachedFavs.length > 0) {
      setFavorites(localCachedFavs);
    }

    async function hydrateUserBootstrap() {
      try {
        const currentUser = useStorefront.getState().user;
        if (!currentUser) return;

        const { supabase, isSupabaseConfigured } = await import('../supabaseClient.js');
        if (!isActive) return;

        if (!isSupabaseConfigured || !supabase) {
          setCart(localCachedCart);
          setFavorites(localCachedFavs);
          return;
        }

        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token;
        if (!isActive || !accessToken) {
          return;
        }

        const fetchBootstrap = async () => {
          const g = typeof globalThis !== 'undefined' ? globalThis : {};
          if (g.__w365UserBootstrapInFlight?.userId === currentUserId) {
            return g.__w365UserBootstrapInFlight.promise;
          }
          const reqPromise = fetch('/api/user-bootstrap', {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          })
            .then((res) => (res.ok ? res.json() : null))
            .finally(() => {
              if (g.__w365UserBootstrapInFlight?.promise === reqPromise) {
                g.__w365UserBootstrapInFlight = null;
              }
            });
          g.__w365UserBootstrapInFlight = { userId: currentUserId, promise: reqPromise };
          return reqPromise;
        };

        const payload = await fetchBootstrap();
        if (!isActive || !payload) return;

        const pendingOAuth =
          typeof window !== 'undefined'
            ? localStorage.getItem('oauth_pending_signup') ||
              (localStorage.getItem('pending_b2b_profile') ? 'register' : null)
            : null;
        const onSignupPath =
          typeof window !== 'undefined' && window.location.pathname.startsWith('/signup');

        let syncedProfileNow = false;
        let resolvedProfile = payload.profile || null;
        if (payload.profileExists && payload.profile) {
          setBuyerProfile(payload.profile);
        } else {
          if (payload.profile) {
            setBuyerProfile(payload.profile);
          }
          if (!(onSignupPath && pendingOAuth)) {
            // Only sync/upsert to DB if profile row doesn't exist yet and /signup isn't handling pending OAuth
            syncedProfileNow = true;
            await syncProfileFromUser(currentUser);
            const { profile: createdProfile } = await loadProfileForUser(currentUser);
            if (isActive && createdProfile) {
              resolvedProfile = createdProfile;
              setBuyerProfile(createdProfile);
            }
          }
        }

        if (!isActive) return;

        if (pendingOAuth && !onSignupPath) {
          const effectiveProfile = resolvedProfile || currentUser.user_metadata?.buyer_profile;
          const userIsAdmin = Boolean(
            (currentUser?.email && adminEmails.includes(currentUser.email.toLowerCase().trim())) ||
              currentUser?.user_metadata?.role === 'admin' ||
              effectiveProfile?.role === 'admin'
          );
          if (!userIsAdmin && !isProfileComplete(currentUser, effectiveProfile)) {
            try {
              localStorage.removeItem('oauth_pending_signup');
            } catch {}
            navigateRef.current?.('signup', null, null, { mode: 'complete-profile' });
            return;
          }
          try {
            localStorage.removeItem('oauth_pending_signup');
            localStorage.removeItem('pending_b2b_profile');
          } catch {}
        }

        // Asynchronously sync attribution in background if missing, without blocking profile hydration
        const storedAttr = getStoredAttribution();
        if (!syncedProfileNow && storedAttr && !currentUser.user_metadata?.acquisition) {
          void syncProfileFromUser(currentUser).catch(() => {});
        }

        if (payload.ownAffiliateCode && typeof window !== 'undefined') {
          setOwnAffiliateCode(String(payload.ownAffiliateCode).trim().toUpperCase());
        } else {
          clearOwnAffiliateCode();
        }

        setVendorOnboarding(payload.vendorOnboarding || null);

        const savedCart = Array.isArray(payload.cart) ? payload.cart : [];
        if (savedCart.length > 0) {
          setCart(savedCart);
          try {
            localStorage.setItem(`cart_${currentUserId}`, JSON.stringify(savedCart));
          } catch {}
        } else if (localCachedCart && localCachedCart.length > 0) {
          void persistCart(localCachedCart, currentUserId);
        }

        const savedFavorites = Array.isArray(payload.favorites) ? payload.favorites : [];
        if (savedFavorites.length > 0) {
          setFavorites(savedFavorites);
          try {
            localStorage.setItem(`favorites_${currentUserId}`, JSON.stringify(savedFavorites));
          } catch {}
        } else if (localCachedFavs && localCachedFavs.length > 0) {
          void persistFavorites(localCachedFavs, currentUserId);
        }
      } catch (err) {
        console.error('Error hydrating user bootstrap:', err);
      } finally {
        if (isActive) {
          setIsProfileHydrated(true);
          setIsCartHydrated(true);
        }
      }
    }

    void hydrateUserBootstrap();
    return () => {
      isActive = false;
    };
  }, [
    currentUserId,
    setBuyerProfile,
    setVendorOnboarding,
    setIsProfileHydrated,
    setCart,
    setFavorites,
    setIsCartHydrated,
  ]);

  // Active user online presence heartbeat (throttled every 3 minutes when page is active)
  useEffect(() => {
    if (!currentUserId || typeof window === 'undefined') return;

    const PRESENCE_INTERVAL_MS = 3 * 60 * 1000;
    const presenceKey = `weave365_last_presence_${currentUserId}`;
    let heartbeatTimer = null;
    const sendHeartbeat = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const lastTs = Number(sessionStorage.getItem(presenceKey) || 0);
        if (lastTs && Date.now() - lastTs < PRESENCE_INTERVAL_MS - 5000) {
          return;
        }
        sessionStorage.setItem(presenceKey, String(Date.now()));
        void fetch('/api/presence', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: currentUserId }),
          keepalive: true,
        }).catch(() => {});
      } catch {}
    };

    const cancelInitialHeartbeat = scheduleIdleTask(sendHeartbeat, 2500);
    heartbeatTimer = setInterval(sendHeartbeat, PRESENCE_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelInitialHeartbeat();
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentUserId]);

  // Search lock scroll
  useEffect(() => {
    if (searchActive) {
      document.body.classList.add('search-lock');
    } else {
      document.body.classList.remove('search-lock');
    }
    return () => {
      document.body.classList.remove('search-lock');
    };
  }, [searchActive]);

  const priceAccess = useMemo(() => {
    return getBuyerAccess(user, buyerProfile);
  }, [user, buyerProfile]);

  const isAdmin = useMemo(() => {
    if (!user?.email) return false;
    const isEmailAdmin = adminEmails.includes(user.email.toLowerCase().trim());
    const isRoleAdmin = user?.user_metadata?.role === 'admin' || buyerProfile?.role === 'admin';
    return Boolean(isEmailAdmin || isRoleAdmin);
  }, [user, buyerProfile]);

  // Track whether user profile still has remaining progressive steps
  const isProfileIncomplete = useMemo(() => {
    if (!user || !isProfileHydrated || isAdmin) return false;
    return !calculateProfileCompletion(user, buyerProfile).isComplete;
  }, [user, isProfileHydrated, isAdmin, buyerProfile]);

  const productsById = useMemo(() => {
    const map = new Map();
    (products || []).forEach((p) => {
      if (p.id) {
        map.set(p.id, p);
        map.set(String(p.id), p);
      }
      if (p.groupKey) {
        map.set(p.groupKey, p);
        map.set(String(p.groupKey), p);
      }
    });
    return map;
  }, [products]);

  const cartProducts = useMemo(() => {
    return cart
      .map((item) => {
        const product =
          productsById.get(item.productGroupKey) ||
          productsById.get(String(item.productGroupKey)) ||
          productsById.get(Number(item.productGroupKey));
        const { baseVariantCode, colorName } = parseCartVariantCode(item.variantCode);
        const variant = resolveItemVariant(product, item.variantCode, colorName) || product?.variants?.find((entry) => entry.code === baseVariantCode);
        const colorOptions = product?.colorOptions || [];
        const selectedColorName = colorName || variant?.color || colorOptions[0]?.name || '';
        const selectedColor = colorOptions.find((entry) => entry.name === selectedColorName);
        const resolvedWeight = (function() {
          const w = Number(product?.weight ?? item.weight);
          return (!isNaN(w) && w > 0) ? w : 1.2;
        })();
        return product && variant
          ? {
              ...item,
              product: {
                ...product,
                weight: resolvedWeight,
              },
              variant,
              baseVariantCode,
              selectedColorName,
              selectedColorImage: selectedColor?.image || variant.image || product.images[0],
              colorOptions,
              weight: resolvedWeight,
            }
          : null;
      })
      .filter(Boolean);
  }, [cart, productsById]);

  const favoriteKeySet = useMemo(
    () => new Set(favorites.map((item) => item.productGroupKey)),
    [favorites]
  );

  const cartCount = cartProducts.length > 0 ? cartProducts.length : (!isCatalogHydrated ? cart.length : 0);
  const favoritesCount = favorites.length;

  const updateQuantity = useCallback(
    (item, quantity) => {
      setCart((currentCart) => {
        let next;
        if (quantity <= 0) {
          next = currentCart.filter(
            (entry) =>
              !(
                entry.productGroupKey === item.productGroupKey &&
                entry.variantCode === item.variantCode
              )
          );
        } else {
          next = currentCart.map((entry) => {
            if (
              entry.productGroupKey === item.productGroupKey &&
              entry.variantCode === item.variantCode
            ) {
              return { ...entry, quantity };
            }
            return entry;
          });
        }
        if (user) {
          void persistCart(next, user.id);
        } else {
          try { localStorage.setItem('cart_guest', JSON.stringify(next)); } catch (e) {}
        }
        return next;
      });
    },
    [user, setCart]
  );

  const removeProduct = useCallback(
    (productGroupKey) => {
      setCart((currentCart) => {
        const next = currentCart.filter((entry) => entry.productGroupKey !== productGroupKey);
        if (user) {
          void persistCart(next, user.id);
        } else {
          try { localStorage.setItem('cart_guest', JSON.stringify(next)); } catch (e) {}
        }
        return next;
      });
    },
    [user, setCart]
  );

  const addCartColor = useCallback(
    (item, color) => {
      if (!color?.name) return;
      const unselectedItem = cartProducts.find(
        (entry) =>
          entry.productGroupKey === item.productGroupKey &&
          entry.selectedColorName === 'Select Color'
      );

      if (unselectedItem) {
        setCart((currentCart) => {
          const next = changeCartColor(currentCart, unselectedItem, color.name);
          if (user) {
            void persistCart(next, user.id);
          } else {
            try { localStorage.setItem('cart_guest', JSON.stringify(next)); } catch (e) {}
          }
          return next;
        });
      } else {
        const selectedRows = [
          {
            variant: item.variant,
            quantity: 1,
            colorName: color.name,
            image: color.image,
          },
        ];
        setCart((currentCart) => {
          const next = upsertCartSelections(currentCart, item.product, selectedRows);
          if (user) {
            void persistCart(next, user.id);
          } else {
            try { localStorage.setItem('cart_guest', JSON.stringify(next)); } catch (e) {}
          }
          return next;
        });
      }
    },
    [cartProducts, user, setCart]
  );

  const checkPincode = useCallback(() => {
    const serviceable = serviceablePincodes.includes(pincode.trim());
    setCodStatus(serviceable ? 'available' : 'unavailable');
  }, [pincode, setCodStatus]);

  const handleSignOut = useCallback(async () => {
    try {
      const { supabase, isSupabaseConfigured } = await import('../supabaseClient.js');
      if (isSupabaseConfigured && supabase) {
        await supabase.auth.signOut();
      }
    } catch (e) {
      console.error('Sign out error:', e);
    } finally {
      clearCachedAuth();
      setUser(null);
      setBuyerProfile(null);
      setIsProfileHydrated(true);
      clearStoredReferralCode();
      clearOwnAffiliateCode();
      navigate('home');
    }
  }, [navigate, setUser, setBuyerProfile, setIsProfileHydrated]);

  const scrollToSection = useCallback(
    (sectionId) => {
      if (pathname !== '/') {
        navigate('home');
        setTimeout(() => {
          const el = document.getElementById(sectionId);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 400);
      } else {
        const el = document.getElementById(sectionId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [pathname, navigate]
  );

  const isAdminRoute = pathname.startsWith('/admin');
  const isSharedRoute = pathname.startsWith('/s/') || pathname === '/s';
  const isAuthRoute = pathname.startsWith('/signup') || pathname.startsWith('/login') || pathname.startsWith('/register');
  const isCheckoutRoute = pathname.startsWith('/checkout');
  const hideShellSections = isAdminRoute || isSharedRoute || isAuthRoute;

  // Disable GA4 hits for logged-in admins (including storefront browsing) and /admin SPA routes.
  // Automatically resets to enabled (false) for non-admin customers and after admin sign-out.
  useEffect(() => {
    syncGaAdminOptOut({ isAdmin, isAdminRoute });
  }, [isAdmin, isAdminRoute]);

  const routeName = pathname === '/' ? 'home' : pathname.slice(1);

  return (
    <>
      {!hideShellSections && (
        <SiteHeader
          route={routeName}
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
          navigate={navigate}
          dropdownOpen={dropdownOpen}
          setDropdownOpen={setDropdownOpen}
          setCategory={(cat) => navigate('catalogue', null, null, { category: cat })}
          searchActive={searchActive}
          setSearchActive={setSearchActive}
          user={user}
          buyerProfile={buyerProfile}
          vendorOnboarding={vendorOnboarding}
          isAdmin={isAdmin}
          isProfileIncomplete={isProfileIncomplete}
          favoritesCount={favoritesCount}
          handleSignOut={handleSignOut}
          setCartOpen={setCartOpen}
          cartCount={cartCount}
          cartProducts={cartProducts}
          priceAccess={priceAccess}
        />
      )}

      {!hideShellSections && searchActive && (
        <SearchOverlay
          searchActive={searchActive}
          setSearchActive={setSearchActive}
          navigate={navigate}
          visibleProducts={products}
          priceAccess={priceAccess}
        />
      )}

      {!hideShellSections && (
        <MobileMenu
          isOpen={menuOpen}
          onClose={() => setMenuOpen(false)}
          navigate={navigate}
          user={user}
          buyerProfile={buyerProfile}
          isAdmin={isAdmin}
          isProfileIncomplete={isProfileIncomplete}
          priceAccess={priceAccess}
          openAuth={() => navigate('signup')}
          setCartOpen={setCartOpen}
          cartCount={cartCount}
          favoritesCount={favoritesCount}
          onSignOut={handleSignOut}
          vendorOnboarding={vendorOnboarding}
          setCategory={(cat) => navigate('catalogue', null, null, { category: cat })}
        />
      )}

      <main>
        {children}
      </main>

      {!hideShellSections && !isCheckoutRoute && (
        <InternalLinkNetwork navigate={navigate} />
      )}

      {!hideShellSections && (
        <Footer navigate={navigate} scrollToSection={scrollToSection} />
      )}

      {!hideShellSections && cartOpen && (
        <CartDrawer
          open={cartOpen}
          onClose={() => setCartOpen(false)}
          items={cartProducts}
          updateQuantity={updateQuantity}
          removeProduct={removeProduct}
          addCartColor={addCartColor}
          pincode={pincode}
          setPincode={setPincode}
          codStatus={codStatus}
          checkPincode={checkPincode}
          priceAccess={priceAccess}
          user={user}
          navigate={navigate}
        />
      )}


      {!hideShellSections && <ChatConciergeWidget />}
      {!hideShellSections && (
        <NewYearOfferModal
          pathname={pathname}
          isSuppressed={Boolean(dropdownOpen || menuOpen || searchActive || cartOpen)}
        />
      )}
      {!hideShellSections && !isAdmin && (
        <ProfileCompletionPopup
          user={user}
          buyerProfile={buyerProfile}
          pathname={pathname}
          navigate={navigate}
          isSuppressed={Boolean(dropdownOpen || menuOpen || searchActive || cartOpen)}
        />
      )}
    </>
  );
}
