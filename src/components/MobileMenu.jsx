/**
 * MobileMenu Component
 * Clean editorial slide-over drawer for mobile devices.
 * Statically imported and always mounted with GPU translate3d + solid white surface
 * (no backdrop-filter on mobile) for instant, jank-free opening.
 */
import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import {
  User,
  Bookmark,
  ShoppingBag,
  ChevronRight,
  ChevronLeft,
  LogOut,
  Shield,
  Store,
  ArrowRight,
} from './icons.jsx';

import { storeConfig, adminEmails } from '../config.js';
import { AppLink } from './AppLink.jsx';
import { CountrySelector } from './CountrySelector.jsx';
import { useStorefront } from '../store/useStorefront.js';
import { isVendorProfile, detectAccountCategory } from '../utils/buyerAccess.js';
import { NAV_MENUS, isNavLinkCurrent } from '../data/navigationConfig.js';

export function MobileMenu(props) {
  const store = useStorefront();
  const pathname = usePathname() || '/';

  const isOpen = props.isOpen ?? true;
  const onClose = props.onClose || (() => store.setMenuOpen(false));
  const navigate = props.navigate;
  const user = props.user ?? store.user;
  const buyerProfile = props.buyerProfile ?? store.buyerProfile;
  const priceAccess = props.priceAccess;
  const setCartOpen = props.setCartOpen || store.setCartOpen;
  const cartCount = props.cartCount ?? store.cart.length;
  const favoritesCount = props.favoritesCount ?? store.favorites.length;
  const onSignOut = props.onSignOut;
  const vendorOnboarding = props.vendorOnboarding ?? store.vendorOnboarding;
  const userEmail = (user?.email || '').toLowerCase().trim();
  const isAdmin = props.isAdmin ?? Boolean(
    (userEmail && adminEmails.includes(userEmail)) ||
    user?.role === 'admin' ||
    user?.user_metadata?.role === 'admin' ||
    buyerProfile?.role === 'admin'
  );
  const isProfileIncomplete = Boolean(props.isProfileIncomplete);

  const isSupplier = Boolean(
    !isAdmin && (
      priceAccess?.isVendor ||
      isVendorProfile(buyerProfile) ||
      isVendorProfile(user?.user_metadata?.buyer_profile) ||
      isVendorProfile(user?.buyer_profile) ||
      (user && detectAccountCategory(user, buyerProfile) === 'supplier') ||
      vendorOnboarding?.status === 'approved' ||
      buyerProfile?.role === 'vendor' ||
      buyerProfile?.role === 'supplier' ||
      buyerProfile?.user_type === 'supplier' ||
      buyerProfile?.user_type === 'vendor' ||
      buyerProfile?.buyer_type === 'vendor' ||
      buyerProfile?.buyer_type === 'supplier' ||
      user?.user_metadata?.user_type === 'supplier' ||
      user?.user_metadata?.user_type === 'vendor' ||
      user?.user_metadata?.role === 'supplier' ||
      user?.user_metadata?.role === 'vendor'
    )
  );

  const accountCategory = user ? detectAccountCategory(user, buyerProfile) : 'guest';
  const isCustomer = !isAdmin && !isSupplier && (accountCategory === 'customer' || priceAccess?.isCustomer);
  const isBusiness = !isAdmin && !isSupplier && (
    accountCategory === 'reseller' ||
    buyerProfile?.user_type === 'business' ||
    user?.user_metadata?.user_type === 'business' ||
    buyerProfile?.buyer_type === 'business' ||
    buyerProfile?.buyer_type === 'reseller' ||
    buyerProfile?.role === 'reseller' ||
    buyerProfile?.role === 'business'
  );

  const showCartAndFavorites = !isAdmin && !isSupplier && (!user || isCustomer || isBusiness);

  const [activeSubpanel, setActiveSubpanel] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      const timer = setTimeout(() => setActiveSubpanel(null), 240);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const accountItems = [
    ...(isAdmin ? [
      {
        icon: <Shield size={18} />,
        label: 'Admin Panel',
        action: () => {
          window.open('/admin', '_blank');
          onClose();
        },
      },
    ] : []),
    ...(showCartAndFavorites ? [
      {
        icon: <ShoppingBag size={18} />,
        label: 'My Cart',
        badge: cartCount,
        action: () => {
          onClose();
          setCartOpen(true);
        },
      },
      {
        icon: <Bookmark size={18} />,
        label: 'Favorites',
        badge: favoritesCount,
        action: () => {
          navigate('favorites');
          onClose();
        },
      },
    ] : []),
    ...(vendorOnboarding?.status === 'approved' && vendorOnboarding?.drive_folder_url ? [
      {
        icon: <Store size={18} />,
        label: 'Product Listing',
        action: () => {
          window.open(vendorOnboarding.drive_folder_url, '_blank');
          onClose();
        },
      },
    ] : []),
    ...(user ? [
      isProfileIncomplete
        ? {
            icon: <User size={18} />,
            label: 'Complete Profile',
            accent: 'warning',
            action: () => {
              navigate('account', null, null, { tab: 'profile' });
              onClose();
            },
          }
        : {
            icon: <User size={18} />,
            label: 'Account Details',
            action: () => {
              navigate('account');
              onClose();
            },
          },
      {
        icon: <LogOut size={18} />,
        label: isProfileIncomplete ? 'Logout & Browse as Guest' : 'Logout',
        action: () => {
          onSignOut?.();
          onClose();
        },
      },
    ] : [
      {
        icon: <User size={18} />,
        label: 'Login / Register',
        action: () => {
          navigate('signup');
          onClose();
        },
      },
    ]),
  ];

  const subpanelTitles = {
    ...Object.fromEntries(NAV_MENUS.map((menu) => [menu.id, menu.title || menu.label])),
    account: 'My Account',
  };

  const formattedPhone =
    storeConfig.phone === '9919101369'
      ? '+91 9919 101369'
      : storeConfig.phone.length === 10 && !storeConfig.phone.startsWith('+')
        ? `+91 ${storeConfig.phone.slice(0, 4)} ${storeConfig.phone.slice(4)}`
        : storeConfig.phone;

  const renderSubpanelContent = () => {
    const activeMenu = NAV_MENUS.find((menu) => menu.id === activeSubpanel);
    if (activeMenu) {
      return (
        <div className="mobile-drawer-groups">
          {activeMenu.columns.map((col) => (
            <div key={col.heading} className="mobile-drawer-group">
              <div className="mobile-drawer-group-label">{col.heading}</div>
              <div className="mobile-drawer-group-links">
                {col.links.map((link) => {
                  const isCurrent = isNavLinkCurrent(link.href, pathname);
                  return (
                    <AppLink
                      key={link.href}
                      to={link.to}
                      href={link.href}
                      navigate={navigate}
                      aria-current={isCurrent ? 'page' : undefined}
                      className={`mobile-drawer-sublink${isCurrent ? ' is-current' : ''}`}
                      onClick={onClose}
                    >
                      {link.label}
                    </AppLink>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (activeSubpanel === 'account') {
      return (
        <div className="mobile-drawer-account-list">
          {accountItems.map((item, idx) => (
            <button
              type="button"
              key={idx}
              className={`mobile-drawer-account-row${item.accent === 'warning' ? ' is-warning' : ''}`}
              onClick={item.action}
            >
              <span className="mobile-drawer-account-icon">{item.icon}</span>
              <span className="mobile-drawer-account-label">{item.label}</span>
              {item.badge > 0 && <span className="mobile-drawer-badge">{item.badge}</span>}
            </button>
          ))}
        </div>
      );
    }

    return null;
  };

  return (
    <>
      <div
        className={`mobile-menu-backdrop ${isOpen ? 'is-open' : ''}`}
        aria-hidden="true"
        onClick={onClose}
      />
      <aside
        className={`mobile-menu ${isOpen ? 'is-open' : ''}`}
        aria-hidden={!isOpen}
        inert={!isOpen}
      >
        <div className="mobile-panels-viewport">
          <div className={`mobile-panels-track ${activeSubpanel ? 'is-subpanel' : ''}`}>

            {/* PANEL 1: Clean Editorial Root Menu */}
            <div className="mobile-panel mobile-panel-root" aria-hidden={activeSubpanel !== null}>
              <nav className="mobile-drawer-primary" aria-label="Mobile Navigation">
                {NAV_MENUS.map((menu) => (
                  <button
                    key={menu.id}
                    type="button"
                    className="mobile-drawer-root-item"
                    onClick={() => setActiveSubpanel(menu.id)}
                  >
                    <span>{menu.title || menu.label}</span>
                    <ChevronRight size={20} strokeWidth={1.6} className="mobile-drawer-root-chevron" />
                  </button>
                ))}

                {isAdmin && (
                  <button
                    type="button"
                    className="mobile-drawer-root-item is-admin"
                    onClick={() => {
                      window.open('/admin', '_blank');
                      onClose();
                    }}
                  >
                    <span className="mobile-drawer-admin-label">
                      <Shield size={18} />
                      Admin Panel
                    </span>
                    <ArrowRight size={18} strokeWidth={1.6} className="mobile-drawer-root-chevron" />
                  </button>
                )}
              </nav>

              <div className="mobile-drawer-dock">
                <div className="mobile-drawer-dock-actions">
                  <button
                    type="button"
                    className="mobile-drawer-account-pill"
                    onClick={() => setActiveSubpanel('account')}
                  >
                    <User size={16} strokeWidth={1.8} />
                    <span>My Account</span>
                    {favoritesCount + cartCount > 0 && (
                      <span className="mobile-drawer-pill-badge">{favoritesCount + cartCount}</span>
                    )}
                  </button>

                  <CountrySelector variant="mobile" onClose={onClose} />
                </div>

                <div className="mobile-drawer-contact">
                  <a href={storeConfig.phone.startsWith('+') ? `tel:${storeConfig.phone}` : `tel:+91${storeConfig.phone}`}>
                    {formattedPhone}
                  </a>
                  <span className="mobile-drawer-contact-dot" aria-hidden="true">·</span>
                  <a href={`mailto:${storeConfig.email || 'support@weave365.com'}`}>
                    {storeConfig.email || 'support@weave365.com'}
                  </a>
                </div>
              </div>
            </div>

            {/* PANEL 2: Clean Editorial Sub-Panel */}
            <div className="mobile-panel mobile-panel-sub" aria-hidden={activeSubpanel === null}>
              <div className="mobile-drawer-subhead">
                <button
                  type="button"
                  className="mobile-drawer-back"
                  onClick={() => setActiveSubpanel(null)}
                  aria-label="Back to menu"
                >
                  <ChevronLeft size={18} strokeWidth={1.75} />
                  <span>Menu</span>
                </button>
              </div>

              <div className="mobile-drawer-subbody">
                {activeSubpanel && (
                  <h2 className="mobile-drawer-subtitle">{subpanelTitles[activeSubpanel] || ''}</h2>
                )}
                {renderSubpanelContent()}
              </div>
            </div>

          </div>
        </div>
      </aside>
    </>
  );
}
