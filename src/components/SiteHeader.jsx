import { useRef, useState, useEffect, useMemo } from 'react';
import { ChevronDown, Search, User, X, Bars2Icon } from './icons.jsx';
import { WhatsappIcon } from './WhatsappIcon.jsx';
import { DropdownPortal } from './DropdownPortal.jsx';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';
import { AppLink } from './AppLink.jsx';
import { CountrySelector } from './CountrySelector.jsx';
import { storeConfig, getCategorySlug, adminEmails } from '../config.js';
import { useStorefront } from '../store/useStorefront.js';
import { isVendorProfile, detectAccountCategory } from '../utils/buyerAccess.js';

const defaultCategoryNames = ['All', 'Saree', 'Suit', 'Dupatta', 'Lehenga', 'Gharara', 'Under 999'];

export const pluralizeCategory = (cat) => {
  if (!cat) return '';
  const lower = cat.toLowerCase();
  if (lower === 'all') return cat;
  if (lower === 'under 999') return cat;
  if (lower === 'saree') return 'Sarees';
  if (lower === 'suit') return 'Suits';
  if (lower === 'lehenga') return 'Lehengas';
  if (lower === 'dupatta') return 'Dupattas';
  if (lower === 'gharara') return 'Ghararas';
  if (lower.endsWith('s')) return cat;
  return cat + 's';
};

export function SiteHeader(props) {
  const store = useStorefront();

  const internalWholesaleRef = useRef(null);
  const internalResellRef = useRef(null);
  const internalCustomWovenRef = useRef(null);
  const internalCategoriesRef = useRef(null);
  const internalCompanyRef = useRef(null);
  const internalProfileRef = useRef(null);

  const [internalScrolled, setInternalScrolled] = useState(false);
  const [internalPastHero, setInternalPastHero] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const scrollPos = window.scrollY || document.documentElement.scrollTop;
      const scrollThreshold = props.route === 'home' ? Math.max(window.innerHeight * 0.05, 36) : 20;
      const isScrolled = scrollPos > scrollThreshold;
      const heroThreshold = Math.max(window.innerHeight - 90, 480);
      const isPastHero = scrollPos > heroThreshold;
      setInternalScrolled(isScrolled);
      setInternalPastHero(isPastHero);
      if (store.setScrolled && store.scrolled !== isScrolled) {
        store.setScrolled(isScrolled);
      }
      if (store.setPastHero && store.pastHero !== isPastHero) {
        store.setPastHero(isPastHero);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, [store]);

  const dropdownOpen = props.dropdownOpen ?? store.dropdownOpen;
  const setDropdownOpen = props.setDropdownOpen ?? store.setDropdownOpen;

  useEffect(() => {
    if (!dropdownOpen) return;

    const handleClickOutside = (e) => {
      if (!e.target.closest('.nav-item-dropdown')) {
        setDropdownOpen(null);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        const refMap = {
          wholesale: wholesaleRef,
          resell: resellRef,
          'custom-woven': customWovenRef,
          categories: categoriesRef,
          company: companyRef,
          account: profileRef,
        };
        const activeRef = refMap[dropdownOpen];
        setDropdownOpen(null);
        const trigger = activeRef?.current?.querySelector('button');
        if (trigger && typeof trigger.focus === 'function') {
          trigger.focus();
        }
      }
    };

    document.addEventListener('click', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [dropdownOpen, setDropdownOpen]);

  const route = props.route;
  const scrolled = props.scrolled !== undefined ? props.scrolled : (store.scrolled || internalScrolled);
  const pastHero = props.pastHero !== undefined ? props.pastHero : (store.pastHero || internalPastHero);
  const menuOpen = props.menuOpen ?? store.menuOpen;
  const setMenuOpen = props.setMenuOpen ?? store.setMenuOpen;
  const brandLogoSrc = props.brandLogoSrc || null;
  const navigate = props.navigate;
  const wholesaleRef = props.wholesaleRef || internalWholesaleRef;
  const resellRef = props.resellRef || internalResellRef;
  const customWovenRef = props.customWovenRef || internalCustomWovenRef;
  const categoriesRef = props.categoriesRef || internalCategoriesRef;
  const companyRef = props.companyRef || internalCompanyRef;

  const setCategory = props.setCategory;
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);

  const searchActive = props.searchActive ?? store.searchActive;
  const setSearchActive = props.setSearchActive ?? store.setSearchActive;
  const profileRef = props.profileRef || internalProfileRef;
  const activeUser = isMounted ? (props.user ?? store.user) : null;
  const activeBuyerProfile = isMounted ? (props.buyerProfile ?? store.buyerProfile) : null;
  const userDisplayName = activeUser
    ? (() => {
        const rawName =
          activeBuyerProfile?.full_name ||
          activeUser.user_metadata?.buyer_profile?.full_name ||
          activeUser.user_metadata?.full_name ||
          activeUser.user_metadata?.name ||
          activeBuyerProfile?.business_name ||
          activeUser.user_metadata?.buyer_profile?.business_name ||
          activeUser.email?.split('@')[0] ||
          'Account';
        return rawName.trim().split(/\s+/)[0] || 'Account';
      })()
    : 'Log In';
  const vendorOnboarding = props.vendorOnboarding ?? store.vendorOnboarding;
  const userEmail = (activeUser?.email || '').toLowerCase().trim();
  const isAdmin = props.isAdmin ?? Boolean(
    (userEmail && adminEmails.includes(userEmail)) ||
    activeUser?.role === 'admin' ||
    activeUser?.user_metadata?.role === 'admin' ||
    activeBuyerProfile?.role === 'admin'
  );
  const profileCompletion = useMemo(
    () => (activeUser ? calculateProfileCompletion(activeUser, activeBuyerProfile) : null),
    [activeUser, activeBuyerProfile]
  );
  const isProfileIncomplete = props.isProfileIncomplete !== undefined
    ? Boolean(props.isProfileIncomplete)
    : Boolean(activeUser && !isAdmin && !profileCompletion?.isComplete);
  const favoritesCount = props.favoritesCount ?? store.favorites.length;
  const handleSignOut = props.handleSignOut;
  const setCartOpen = props.setCartOpen ?? store.setCartOpen;
  const cartProducts = props.cartProducts || [];

  const isSupplier = Boolean(
    !isAdmin && (
      props.priceAccess?.isVendor ||
      isVendorProfile(activeBuyerProfile) ||
      isVendorProfile(activeUser?.user_metadata?.buyer_profile) ||
      isVendorProfile(activeUser?.buyer_profile) ||
      detectAccountCategory(activeUser, activeBuyerProfile) === 'supplier' ||
      vendorOnboarding?.status === 'approved' ||
      activeBuyerProfile?.role === 'vendor' ||
      activeBuyerProfile?.role === 'supplier' ||
      activeBuyerProfile?.user_type === 'supplier' ||
      activeBuyerProfile?.user_type === 'vendor' ||
      activeBuyerProfile?.buyer_type === 'vendor' ||
      activeBuyerProfile?.buyer_type === 'supplier' ||
      activeUser?.user_metadata?.user_type === 'supplier' ||
      activeUser?.user_metadata?.user_type === 'vendor' ||
      activeUser?.user_metadata?.role === 'supplier' ||
      activeUser?.user_metadata?.role === 'vendor'
    )
  );

  const accountCategory = detectAccountCategory(activeUser, activeBuyerProfile);
  const isCustomer = !isAdmin && !isSupplier && (accountCategory === 'customer' || props.priceAccess?.isCustomer);
  const isBusiness = !isAdmin && !isSupplier && (
    accountCategory === 'reseller' ||
    activeBuyerProfile?.user_type === 'business' ||
    activeUser?.user_metadata?.user_type === 'business' ||
    activeBuyerProfile?.buyer_type === 'business' ||
    activeBuyerProfile?.buyer_type === 'reseller' ||
    activeBuyerProfile?.role === 'reseller' ||
    activeBuyerProfile?.role === 'business'
  );

  const showCartAndFavorites = !isAdmin && !isSupplier && (isCustomer || isBusiness);

  const whatsappPhone = String(storeConfig.whatsapp || storeConfig.phone || '9919101369').replace(/\D/g, '');
  const fullPhone = whatsappPhone.length === 10 ? `91${whatsappPhone}` : whatsappPhone;
  const wholesaleWaLink = `https://wa.me/${fullPhone}?text=${encodeURIComponent('Hi Weave 365, I would like to talk to the Wholesale Team regarding bulk sourcing.')}`;
  const resellWaLink = `https://wa.me/${fullPhone}?text=${encodeURIComponent('Hi Weave 365, I would like to talk to Reseller Support regarding selling without inventory.')}`;
  const customWovenWaLink = `https://wa.me/${fullPhone}?text=${encodeURIComponent('Hi Weave 365, I would like to discuss a custom woven / private label saree requirement.')}`;

  const isWholesaleActive = ['wholesale', 'wholesale/products', 'catalogue', 'sarees', 'suits', 'bulk-inquiry', 'sourcing-partners', 'wholesale-banarasi-sarees'].includes(route);
  const isResellActive = ['resell-sarees-online', 'dropshipping', 'white-label', 'reseller-faqs', 'reseller-dashboard'].includes(route);
  const isCustomWovenActive = ['custom-weaving', 'custom-woven', 'handloom-vs-powerloom-guide'].includes(route);
  const isCollectionsActive = ['new-arrivals', 'lehengas', 'dupattas', 'under-999', 'katan-silk-sarees', 'organza-banarasi-sarees', 'pure-handloom-banarasi-silk-sarees'].includes(route);
  const isCompanyActive = ['about', 'contact', 'affiliate-program', 'collaboration', 'sell-banarasi-sarees', 'become-a-supplier', 'shipping-delivery', 'returns-cancellation', 'payment-policy'].includes(route);

  return (
    <header className={`site-header ${route === 'home' ? 'home-header' : ''} ${scrolled ? 'scrolled' : ''} ${pastHero ? 'past-hero' : ''} ${menuOpen ? 'menu-open' : ''}`}>
      <a
        href="/"
        className="brand"
        onClick={(e) => {
          if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) {
            e.preventDefault();
            if (navigate) navigate('home');
          }
        }}
      >
        {brandLogoSrc ? (
          <img src={brandLogoSrc} alt={storeConfig.name} className="brand-logo" width={151} height={28} />
        ) : (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 539.39 100"
            role="img"
            aria-label={storeConfig.name}
            className="brand-logo"
            width={151}
            height={28}
          >
            <g fill="currentColor">
              <path d="M159.15,23.87v1.69c-1.35.11-2.31.44-2.87.97-.56.54-.83,1.3-.8,2.28.03.99.3,2.27.8,3.84l13.09,39.1-2.2,2.45,11.49-35.73,1.27,2.11-13.77,43.41h-2.87l-18.24-53.04c-.73-2.14-1.63-3.56-2.7-4.27-1.07-.7-2.06-1.08-2.96-1.14v-1.69c1.35.06,2.96.11,4.81.17,1.86.06,3.66.08,5.41.08,2.03,0,3.87-.03,5.53-.08,1.66-.06,3-.11,4.01-.17ZM218.61,23.87v1.69c-1.13.28-2.34,1.03-3.63,2.24-1.3,1.21-2.39,3.22-3.29,6.04l-15.54,50.17h-2.87l-17.91-53.29c-.68-2.08-1.45-3.45-2.32-4.1-.87-.65-1.7-1-2.49-1.06v-1.69c1.18.06,2.65.11,4.39.17,1.74.06,3.43.08,5.07.08,2.31,0,4.46-.03,6.46-.08,2-.06,3.59-.11,4.77-.17v1.69c-1.69.06-3.03.24-4.01.55-.99.31-1.55.94-1.69,1.9-.14.96.13,2.51.8,4.65l12.42,38.18-1.44,1.86,10.64-33.53c1.13-3.49,1.65-6.21,1.56-8.15-.08-1.94-.73-3.32-1.94-4.14-1.21-.82-2.97-1.25-5.28-1.31v-1.69c1.69.06,3.38.11,5.07.17,1.69.06,3.32.08,4.9.08,1.41,0,2.6-.03,3.59-.08.98-.06,1.9-.11,2.74-.17Z" />
              <path d="M239.98,38.06c4.95,0,8.84,1.49,11.65,4.48,2.82,2.99,4.22,7.71,4.22,14.19h-29.14l-.17-1.6h20.35c.06-2.76-.17-5.31-.68-7.64-.51-2.34-1.3-4.21-2.36-5.62-1.07-1.41-2.48-2.11-4.22-2.11-2.42,0-4.52,1.28-6.29,3.84-1.77,2.56-2.86,6.66-3.25,12.29l.25.42c-.06.79-.11,1.65-.17,2.58-.06.93-.08,1.84-.08,2.74,0,3.89.59,7.15,1.77,9.8,1.18,2.65,2.73,4.63,4.65,5.95,1.91,1.32,3.86,1.98,5.83,1.98,1.52,0,3-.24,4.43-.72,1.44-.48,2.8-1.29,4.1-2.45,1.29-1.15,2.45-2.74,3.46-4.77l1.69.68c-.68,1.92-1.72,3.8-3.13,5.66-1.41,1.86-3.21,3.36-5.41,4.52s-4.76,1.73-7.69,1.73c-3.94,0-7.38-.89-10.3-2.66-2.93-1.77-5.18-4.32-6.76-7.64-1.58-3.32-2.36-7.26-2.36-11.82,0-5.01.82-9.29,2.45-12.84,1.63-3.55,3.93-6.26,6.88-8.15,2.96-1.89,6.38-2.83,10.26-2.83Z" />
              <path d="M277.82,84.01c-2.36,0-4.39-.45-6.08-1.35-1.69-.9-2.96-2.14-3.8-3.72-.84-1.58-1.27-3.38-1.27-5.41,0-2.48.56-4.49,1.69-6.04,1.13-1.55,2.58-2.8,4.35-3.76,1.77-.96,3.66-1.76,5.66-2.41,2-.65,3.88-1.27,5.66-1.86,1.77-.59,3.24-1.28,4.39-2.07,1.15-.79,1.73-1.83,1.73-3.12v-5.74c0-2.03-.32-3.65-.97-4.86-.65-1.21-1.52-2.07-2.62-2.58s-2.41-.76-3.93-.76c-1.3,0-2.68.18-4.14.55-1.46.37-2.62,1.08-3.46,2.15,1.24.34,2.27,1,3.08,1.98.82.99,1.22,2.21,1.22,3.67,0,1.58-.52,2.82-1.56,3.72-1.04.9-2.35,1.35-3.93,1.35-1.75,0-3.04-.55-3.89-1.65-.84-1.1-1.27-2.38-1.27-3.84s.38-2.76,1.14-3.72c.76-.96,1.76-1.86,3-2.7,1.35-.9,3.08-1.66,5.19-2.28,2.11-.62,4.46-.93,7.05-.93,2.42,0,4.52.27,6.29.8,1.77.54,3.25,1.39,4.43,2.58,1.41,1.3,2.34,2.91,2.79,4.86.45,1.94.68,4.29.68,7.05v23.31c0,1.41.18,2.41.55,3,.37.59.97.89,1.82.89.56,0,1.11-.14,1.65-.42.53-.28,1.17-.7,1.9-1.27l.84,1.44c-1.18.96-2.38,1.72-3.59,2.28-1.21.56-2.74.84-4.6.84s-3.27-.28-4.39-.84c-1.13-.56-1.96-1.38-2.49-2.45-.54-1.07-.8-2.39-.8-3.97-1.47,2.36-3.21,4.17-5.24,5.41-2.03,1.24-4.39,1.86-7.09,1.86ZM281.87,79.95c1.58,0,3.05-.45,4.43-1.35,1.38-.9,2.66-2.25,3.84-4.05v-16.81c-.62.9-1.52,1.68-2.7,2.32-1.18.65-2.45,1.31-3.8,1.98s-2.63,1.45-3.84,2.32c-1.21.87-2.21,1.98-3,3.34-.79,1.35-1.18,3.07-1.18,5.15,0,2.2.56,3.93,1.69,5.19s2.65,1.9,4.56,1.9Z" />
              <path d="M351.55,40.09v1.69c-1.07.17-2.07.72-3,1.65-.93.93-1.79,2.52-2.58,4.77l-13.34,35.81h-2.79l-15.37-37.42c-.9-2.2-1.79-3.53-2.66-4.01-.87-.48-1.62-.72-2.24-.72v-1.77c1.35.11,2.74.21,4.18.3s3.03.13,4.77.13,3.59-.04,5.53-.13c1.94-.08,3.76-.18,5.45-.3v1.77c-1.35,0-2.55.08-3.59.25-1.04.17-1.72.66-2.03,1.48-.31.82-.13,2.21.55,4.18l10.39,26.18-.68.68,8.7-23.06c.84-2.25,1.18-4.07,1.01-5.45-.17-1.38-.76-2.42-1.77-3.13-1.01-.7-2.48-1.11-4.39-1.22v-1.69c.96.06,1.84.1,2.66.13.82.03,1.6.06,2.36.08.76.03,1.56.04,2.41.04,1.24,0,2.41-.03,3.51-.08,1.1-.06,2.07-.11,2.91-.17Z" />
              <path d="M378.24,38.06c4.95,0,8.84,1.49,11.66,4.48,2.81,2.99,4.22,7.71,4.22,14.19h-29.14l-.17-1.6h20.36c.05-2.76-.17-5.31-.68-7.64-.51-2.34-1.3-4.21-2.36-5.62-1.07-1.41-2.48-2.11-4.22-2.11-2.42,0-4.52,1.28-6.29,3.84-1.77,2.56-2.86,6.66-3.25,12.29l.25.42c-.06.79-.11,1.65-.17,2.58-.06.93-.08,1.84-.08,2.74,0,3.89.59,7.15,1.77,9.8,1.18,2.65,2.73,4.63,4.65,5.95,1.91,1.32,3.86,1.98,5.83,1.98,1.52,0,3-.24,4.43-.72,1.44-.48,2.8-1.29,4.1-2.45,1.29-1.15,2.45-2.74,3.46-4.77l1.69.68c-.68,1.92-1.72,3.8-3.12,5.66-1.41,1.86-3.21,3.36-5.41,4.52s-4.76,1.73-7.69,1.73c-3.94,0-7.38-.89-10.3-2.66-2.93-1.77-5.18-4.32-6.76-7.64-1.58-3.32-2.36-7.26-2.36-11.82,0-5.01.82-9.29,2.45-12.84,1.63-3.55,3.93-6.26,6.88-8.15,2.96-1.89,6.38-2.83,10.26-2.83Z" />
              <path d="M437.7,26.49c2.53,0,4.77.38,6.72,1.14,1.94.76,3.46,1.86,4.56,3.29s1.65,3.2,1.65,5.28-.63,4.14-1.9,6c-1.27,1.86-2.96,3.45-5.07,4.77-2.11,1.32-4.49,2.38-7.14,3.17,3.04-.06,5.86.39,8.45,1.35,2.59.96,4.69,2.38,6.29,4.27,1.6,1.89,2.41,4.29,2.41,7.22,0,2.59-.63,4.97-1.9,7.14-1.27,2.17-3,4.11-5.2,5.83-2.2,1.72-4.72,3.18-7.56,4.39-2.84,1.21-5.81,2.12-8.91,2.74-3.1.62-6.17.93-9.21.93v-1.6c2.82-.06,5.6-.52,8.36-1.39,2.76-.87,5.25-2.11,7.47-3.72,2.22-1.6,4.01-3.62,5.36-6.04s2.03-5.18,2.03-8.28c0-3.32-.79-6.07-2.36-8.23-1.58-2.17-3.74-3.36-6.5-3.59-.84.39-1.6.72-2.28.97-.68.25-1.3.38-1.86.38-.45,0-.8-.1-1.06-.3-.25-.2-.38-.49-.38-.89,0-.56.25-.98.76-1.27.51-.28,1.04-.42,1.6-.42.45,0,.91.04,1.39.13.48.08,1,.16,1.56.21,2.36-1.69,4.04-3.56,5.03-5.62.98-2.05,1.48-4.12,1.48-6.21,0-2.65-.66-4.57-1.98-5.79-1.32-1.21-3.11-1.82-5.36-1.82s-4.42.61-6.33,1.82c-1.91,1.21-3.52,3.03-4.81,5.45l-1.52-.76c.9-1.86,2.05-3.59,3.46-5.19,1.41-1.6,3.15-2.9,5.24-3.89,2.08-.98,4.59-1.48,7.52-1.48Z" />
              <path d="M495.6,21.76l.34,1.69c-1.92.62-3.86,1.41-5.83,2.36-1.97.96-3.86,2.28-5.66,3.97-1.8,1.69-3.41,3.84-4.81,6.46-1.41,2.62-2.53,5.87-3.38,9.76-.84,3.88-1.27,8.56-1.27,14.02,0,5.8.48,10.32,1.44,13.56.96,3.24,2.15,5.5,3.59,6.8,1.44,1.3,2.86,1.94,4.26,1.94,1.52,0,2.96-.58,4.31-1.73,1.35-1.15,2.43-3.03,3.25-5.62.82-2.59,1.22-6,1.22-10.22s-.38-7.29-1.14-9.71c-.76-2.42-1.77-4.17-3.04-5.24-1.27-1.07-2.69-1.6-4.27-1.6-1.13,0-2.38.28-3.76.84-1.38.56-2.65,1.49-3.8,2.79-1.15,1.3-2.01,3.12-2.58,5.49l-.76.25c.34-2.98,1.25-5.33,2.74-7.05,1.49-1.72,3.22-2.94,5.19-3.67,1.97-.73,3.8-1.1,5.49-1.1,2.76,0,5.32.73,7.69,2.2,2.36,1.46,4.28,3.55,5.74,6.25,1.46,2.7,2.2,6.03,2.2,9.97,0,4.22-.87,7.83-2.62,10.81-1.75,2.99-4.1,5.24-7.05,6.76-2.96,1.52-6.18,2.28-9.67,2.28-5.63,0-10.07-2.1-13.3-6.29-3.24-4.19-4.86-10.09-4.86-17.69,0-5.12.66-9.66,1.98-13.6,1.32-3.94,3.07-7.36,5.24-10.26,2.17-2.9,4.59-5.33,7.26-7.31,2.67-1.97,5.39-3.53,8.15-4.69,2.76-1.15,5.32-1.96,7.69-2.41Z" />
              <path d="M535.93,24.04c0,3.38.03,6.01.08,7.9.06,1.89.14,3.59.25,5.11-.45-.11-1.31-.2-2.58-.25-1.27-.06-2.72-.1-4.35-.13-1.63-.03-3.24-.04-4.81-.04h-10.3l-1.1,15.62c1.24-.73,2.72-1.38,4.43-1.94,1.72-.56,3.84-.84,6.38-.84,3.55,0,6.46.58,8.74,1.73,2.28,1.15,3.97,2.72,5.07,4.69,1.1,1.97,1.65,4.2,1.65,6.67,0,3.27-.87,6.22-2.62,8.87-1.75,2.65-4.07,4.9-6.97,6.76-2.9,1.86-6.1,3.29-9.59,4.31-3.49,1.01-7.01,1.52-10.56,1.52v-1.52c2.53,0,5-.41,7.39-1.22,2.39-.82,4.55-2.04,6.46-3.67,1.91-1.63,3.45-3.63,4.6-6,1.15-2.36,1.73-5.12,1.73-8.28,0-3.55-.89-6.31-2.66-8.28-1.77-1.97-4.32-2.96-7.64-2.96-1.52,0-2.8.16-3.84.46-1.04.31-2.15.75-3.34,1.31l-.93-.59,1.94-25.59c.62.11,1.34.2,2.15.25.82.06,1.62.08,2.41.08h10.98c2.08,0,3.45-.3,4.1-.89.65-.59,1.06-1.62,1.22-3.08h1.69Z" />
            </g>
            <g>
              <circle fill="#0765ed" cx="45.54" cy="42.67" r="42.67" transform="translate(-6.13 7.67) rotate(-9.02)" />
              <circle fill="#ffaf00" cx="82.29" cy="66.25" r="29.98" />
              <circle fill="#f32120" cx="19.6" cy="80.4" r="19.6" transform="translate(-49.6 35.02) rotate(-43.04)" />
            </g>
          </svg>
        )}
      </a>
      <nav className="main-nav">
        {/* 1. WHOLESALE */}
        <div className="nav-item-dropdown" ref={wholesaleRef}>
          <button
            type="button"
            aria-expanded={dropdownOpen === 'wholesale'}
            aria-haspopup="true"
            className={dropdownOpen === 'wholesale' || isWholesaleActive ? 'active' : ''}
            onClick={(e) => {
              e.stopPropagation();
              setDropdownOpen(dropdownOpen === 'wholesale' ? null : 'wholesale');
            }}
          >
            WHOLESALE <ChevronDown size={14} className={dropdownOpen === 'wholesale' ? 'rotate' : ''} />
          </button>
          <DropdownPortal anchorRef={wholesaleRef} isOpen={dropdownOpen === 'wholesale'} className="dropdown-menu nav-standard-dropdown">
            <AppLink to="wholesale" href="/wholesale" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Wholesale
            </AppLink>
            <AppLink to="wholesale/products" href="/wholesale/products" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Wholesale Catalog
            </AppLink>
            <AppLink to="wholesale-banarasi-sarees" href="/wholesale-banarasi-sarees" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Manufacturer &amp; Export
            </AppLink>
            <AppLink to="sourcing-partners" href="/sourcing-partners" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Wholesale Sourcing
            </AppLink>
            <AppLink to="bulk-inquiry" href="/bulk-inquiry" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Bulk &amp; Export Enquiry
            </AppLink>
            <AppLink to="sarees" href="/sarees" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Banarasi Sarees
            </AppLink>
            <AppLink to="suits" href="/suits" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Banarasi Suits
            </AppLink>
            <div className="nav-dropdown-divider" />
            <a
              href={wholesaleWaLink}
              target="_blank"
              rel="noopener noreferrer"
              className="nav-contextual-action"
              onClick={() => setDropdownOpen(null)}
            >
              <WhatsappIcon size={14} />
              <span>Talk to Wholesale Team</span>
            </a>
          </DropdownPortal>
        </div>

        {/* 2. RESELL */}
        <div className="nav-item-dropdown" ref={resellRef}>
          <button
            type="button"
            className={dropdownOpen === 'resell' || isResellActive ? 'active' : ''}
            onClick={(e) => {
              e.stopPropagation();
              setDropdownOpen(dropdownOpen === 'resell' ? null : 'resell');
            }}
          >
            RESELL <ChevronDown size={14} className={dropdownOpen === 'resell' ? 'rotate' : ''} />
          </button>
          <DropdownPortal anchorRef={resellRef} isOpen={dropdownOpen === 'resell'} className="dropdown-menu nav-standard-dropdown">
            <AppLink to="resell-sarees-online" href="/resell-sarees-online" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Resell Sarees
            </AppLink>
            <AppLink to="dropshipping" href="/dropshipping" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Dropshipping
            </AppLink>
            <AppLink to="white-label" href="/white-label" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              White-Label Fulfilment
            </AppLink>
            <AppLink to="dropshipping" href="/dropshipping" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              How Reselling Works
            </AppLink>
            <AppLink to="reseller-faqs" href="/reseller-faqs" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Reseller FAQs
            </AppLink>
            <div className="nav-dropdown-divider" />
            <a
              href={resellWaLink}
              target="_blank"
              rel="noopener noreferrer"
              className="nav-contextual-action"
              onClick={() => setDropdownOpen(null)}
            >
              <WhatsappIcon size={14} />
              <span>Talk to Reseller Support</span>
            </a>
          </DropdownPortal>
        </div>

        {/* 3. CUSTOM WEAVING */}
        <div className="nav-item-dropdown" ref={customWovenRef}>
          <button
            type="button"
            className={dropdownOpen === 'custom-woven' || isCustomWovenActive ? 'active' : ''}
            onClick={(e) => {
              e.stopPropagation();
              setDropdownOpen(dropdownOpen === 'custom-woven' ? null : 'custom-woven');
            }}
          >
            CUSTOM WEAVING <ChevronDown size={14} className={dropdownOpen === 'custom-woven' ? 'rotate' : ''} />
          </button>
          <DropdownPortal anchorRef={customWovenRef} isOpen={dropdownOpen === 'custom-woven'} className="dropdown-menu nav-standard-dropdown">
            <AppLink to="custom-weaving" href="/custom-weaving" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Custom Weaving Sarees
            </AppLink>
            <AppLink to="white-label" href="/white-label" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Private Label Manufacturing
            </AppLink>
            <AppLink to="bulk-inquiry" href="/bulk-inquiry" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Custom / Bulk Requirement
            </AppLink>
            <AppLink
              to="custom-weaving#weaving-techniques"
              href="/custom-weaving#weaving-techniques"
              navigate={navigate}
              onClick={(e) => {
                setDropdownOpen(null);
                const el = document.getElementById('weaving-techniques');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            >
              Weaving Techniques
            </AppLink>
            <AppLink to="handloom-vs-powerloom-guide" href="/handloom-vs-powerloom-guide" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Handloom vs Powerloom Guide
            </AppLink>
            <div className="nav-dropdown-divider" />
            <a
              href={customWovenWaLink}
              target="_blank"
              rel="noopener noreferrer"
              className="nav-contextual-action"
              onClick={() => setDropdownOpen(null)}
            >
              <WhatsappIcon size={14} />
              <span>Discuss Your Requirement</span>
            </a>
          </DropdownPortal>
        </div>

        {/* 4. COLLECTIONS */}
        <div className="nav-item-dropdown" ref={categoriesRef}>
          <button
            type="button"
            aria-expanded={dropdownOpen === 'categories'}
            aria-haspopup="true"
            className={dropdownOpen === 'categories' || isCollectionsActive ? 'active' : ''}
            onClick={(e) => {
              e.stopPropagation();
              setDropdownOpen(dropdownOpen === 'categories' ? null : 'categories');
            }}
          >
            COLLECTIONS <ChevronDown size={14} className={dropdownOpen === 'categories' ? 'rotate' : ''} />
          </button>
          <DropdownPortal anchorRef={categoriesRef} isOpen={dropdownOpen === 'categories'} className="dropdown-menu nav-standard-dropdown">
            <AppLink
              to="catalogue"
              href="/catalogue"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              All Collections
            </AppLink>
            <AppLink
              to="new-arrivals"
              href="/new-arrivals"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              New Arrivals
            </AppLink>
            <AppLink
              to="sarees"
              href="/sarees"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              Sarees
            </AppLink>
            <AppLink
              to="katan-silk-sarees"
              href="/katan-silk-sarees"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              Katan Silk Sarees
            </AppLink>
            <AppLink
              to="organza-banarasi-sarees"
              href="/organza-banarasi-sarees"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              Organza Banarasi Sarees
            </AppLink>
            <AppLink
              to="pure-handloom-banarasi-silk-sarees"
              href="/pure-handloom-banarasi-silk-sarees"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              Pure Handloom Silk Sarees
            </AppLink>
            <AppLink
              to="suits"
              href="/suits"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              Suits
            </AppLink>
            <AppLink
              to="lehengas"
              href="/lehengas"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              Lehengas
            </AppLink>
            <AppLink
              to="dupattas"
              href="/dupattas"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              Dupattas
            </AppLink>
            <AppLink
              to="ghararas"
              href="/ghararas"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              Ghararas
            </AppLink>
            <AppLink
              to="under-999"
              href="/under-999"
              navigate={navigate}
              onClick={() => setDropdownOpen(null)}
            >
              Under ₹999
            </AppLink>
          </DropdownPortal>
        </div>

        {/* 5. COMPANY */}
        <div className="nav-item-dropdown" ref={companyRef}>
          <button
            type="button"
            className={dropdownOpen === 'company' || isCompanyActive ? 'active' : ''}
            onClick={(e) => {
              e.stopPropagation();
              setDropdownOpen(dropdownOpen === 'company' ? null : 'company');
            }}
          >
            COMPANY <ChevronDown size={14} className={dropdownOpen === 'company' ? 'rotate' : ''} />
          </button>
          <DropdownPortal anchorRef={companyRef} isOpen={dropdownOpen === 'company'} className="dropdown-menu nav-standard-dropdown">
            <AppLink to="about" href="/about" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              About Weave 365
            </AppLink>
            <AppLink to="contact" href="/contact" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Contact Us
            </AppLink>
            <AppLink to="affiliate-program" href="/affiliate-program" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Affiliates
            </AppLink>
            <AppLink to="collaboration" href="/collaboration" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Collaborations
            </AppLink>
            <AppLink to="developer-api" href="/developer-api" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              API Access
            </AppLink>
            <AppLink to="sell-banarasi-sarees" href="/sell-banarasi-sarees" navigate={navigate} onClick={() => setDropdownOpen(null)}>
              Become a Supplier
            </AppLink>
          </DropdownPortal>
        </div>
      </nav>

      <button className="icon-button mobile-search-button" type="button" onClick={() => setSearchActive(true)} aria-label="Search">
        <Search size={20} />
      </button>

      <div className="header-actions-premium">
        <button 
          className={`premium-search-trigger ${searchActive ? 'active' : ''}`}
          type="button" 
          onClick={() => setSearchActive(!searchActive)}
          aria-label="Search"
        >
          <Search size={19} strokeWidth={1.75} />
        </button>

        {/* Country Code & Dropdown of All Existing Countries (Desktop) */}
        <div className="desktop-only-action">
          <CountrySelector variant="desktop" />
        </div>

        {/* 1. Log In / User Name Dropdown Button */}
        <div className="nav-item-dropdown account-dropdown-container" ref={profileRef}>
          {/* Desktop Auth / User Button */}
          {(() => {
            const pct = profileCompletion ? profileCompletion.percentage : 100;
            const isDone = pct >= 100;
            const pageAccentMap = {
              'wholesale-banarasi-sarees': { cls: 'accent-teal', ring: '#1d7874' },
              'resell-sarees-online': { cls: 'accent-blue', ring: 'var(--blue-600)' },
              'sourcing-partners': { cls: 'accent-indigo', ring: 'var(--indigo-600)' },
              'white-label': {
                cls: 'accent-orchid',
                ring: 'color-mix(in srgb, var(--pink-600) 68%, var(--indigo-600))',
              },
              'sell-banarasi-sarees': { cls: 'accent-indigo', ring: 'var(--indigo-600)' },
              'hi/sell-banarasi-sarees': { cls: 'accent-indigo', ring: 'var(--indigo-600)' },
            };
            const pageAccent = pageAccentMap[route] || { cls: 'accent-blue', ring: 'var(--blue-700)' };
            const pillStyle = activeUser
              ? {
                  '--profile-pct': `${pct}%`,
                  '--profile-ring-color': pageAccent.ring,
                }
              : undefined;
            return (
              <button
                type="button"
                className={`${activeUser ? `nav-account-pill-btn${!isDone ? ' is-incomplete' : ''}` : 'nav-auth-pill-btn'} ${pageAccent.cls} desktop-only-action`}
                style={pillStyle}
                title={activeUser ? `Profile ${pct}% complete` : undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  if (activeUser) {
                    setDropdownOpen(dropdownOpen === 'account' ? null : 'account');
                  } else {
                    if (navigate) navigate('signup');
                    else window.location.href = '/signup';
                  }
                }}
              >
                <span>{userDisplayName}</span>
              </button>
            );
          })()}

          {/* Mobile User Icon */}
          <button
            type="button"
            className={`premium-icon-btn mobile-user-trigger mobile-only-action ${dropdownOpen === 'account' ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              if (activeUser) {
                setDropdownOpen(dropdownOpen === 'account' ? null : 'account');
              } else {
                if (navigate) navigate('signup');
                else window.location.href = '/signup';
              }
            }}
            aria-label="Account Menu"
          >
            <User size={20} strokeWidth={1.5} style={{ clipPath: 'inset(0 0 18.5% 0)' }} />
            {cartProducts.length > 0 && (
              <span className="premium-badge mobile-only-badge">{cartProducts.length}</span>
            )}
          </button>

          {activeUser && (
            <DropdownPortal anchorRef={profileRef} isOpen={dropdownOpen === 'account'}>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    if (navigate) navigate('admin');
                    else window.location.href = '/admin';
                    setDropdownOpen(null);
                  }}
                >
                  Admin Panel
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (navigate) navigate('account');
                  else window.location.href = '/account';
                  setDropdownOpen(null);
                }}
              >
                My Account
              </button>
              {isProfileIncomplete && (
                <button
                  type="button"
                  onClick={() => {
                    if (navigate) navigate('account', null, null, { tab: 'profile' });
                    else window.location.href = '/account?tab=profile';
                    setDropdownOpen(null);
                  }}
                  style={{ color: 'var(--amber-700)', fontWeight: 600 }}
                >
                  Complete Profile ({profileCompletion?.percentage ?? 0}%)
                </button>
              )}
              {showCartAndFavorites && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(true);
                      setDropdownOpen(null);
                    }}
                  >
                    My Cart
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (navigate) navigate('favorites');
                      else window.location.href = '/favorites';
                      setDropdownOpen(null);
                    }}
                  >
                    Favorites
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  handleSignOut();
                  setDropdownOpen(null);
                }}
              >
                {isProfileIncomplete ? 'Log Out & Browse as Guest' : 'Log Out'}
              </button>
            </DropdownPortal>
          )}
        </div>

        <button 
          className={`hamburger-btn ${menuOpen ? 'is-active' : ''}`} 
          type="button" 
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
        >
          <span className="hamburger-box" aria-hidden="true">
            <Bars2Icon size={20} strokeWidth={1.5} className="hamburger-icon-bars" />
            <X size={20} strokeWidth={1.5} className="hamburger-icon-cross" />
          </span>
        </button>
      </div>
    </header>
  );
}
