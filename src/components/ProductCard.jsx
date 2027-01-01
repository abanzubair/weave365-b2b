/**
 * ProductCard Component
 * Purpose: The core visual catalog card displaying individual sarees/suits.
 * Handles interactive zoom, swatch color selection, price locks, user bookmarks (favorites),
 * and links to bulk enquiry or reseller markup WhatsApp share modals.
 */
import { memo, useMemo, useState, useEffect, useRef } from 'react';
import '../styles/productCard.css';

import Image from 'next/image';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  ChevronRight,
  ChevronDown,
  Download,
  LockKeyhole,
  PackageCheck,
  Palette,
  Plus,
  Share2,
  ShoppingBag,
  Store,
  X,
} from './icons.jsx';
import { AppLink } from './AppLink.jsx';
import {
  fallbackProductImage,
  buildSingleProductWhatsappUrl,
  customerPrice,
  formatMoney,
  getLocalizedPrice,
  roundCurrency,
  isSareeProduct,
} from '../storefrontShared.jsx';
import { useCountryCurrency } from '../store/useCountryCurrency.js';
import { useStorefront } from '../store/useStorefront.js';
import {
  getOptimizedImageUrl,
  getImageSrcSet,
  getOriginalImageUrl
} from '../utils/imageOptimizer.js';
import { WhatsappIcon } from './WhatsappIcon.jsx';
import { ResellerWhatsappShare } from './ResellerWhatsappShare.jsx';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';
import { ResellerShareModal } from './ResellerShareModal.jsx';
import { EnquiryPopup } from './EnquiryPopup.jsx';
import { trackAddToCart, trackWhatsAppClick } from '../utils/analytics.js';

export const ProductCard = memo(function ProductCard({
  product,
  variant,
  navigate,
  addToCart,
  toggleFavorite,
  isFavorite,
  priceAccess,
  openAuth,
  priority = false,
  inInitialViewport = false,
}) {
  const selectedVariant = variant || product.variants[0];
  const { currentCountry, exchangeRates } = useCountryCurrency();
  const rawImage = product.images[0] || fallbackProductImage;
  const optimizedImage = useMemo(() => getOptimizedImageUrl(rawImage, 'card'), [rawImage]);
  const cardSrcSet = useMemo(() => getImageSrcSet(rawImage, ['thumbnail', 'card', 'listing']), [rawImage]);
  const image = optimizedImage;
  const wholesalePrice = Number(selectedVariant?.prices?.mrp || selectedVariant?.prices?.offer || 0);
  const resellerPrice = Number(selectedVariant?.prices?.b2r || selectedVariant?.prices?.single || wholesalePrice);
  const canViewPrice = wholesalePrice > 0 || resellerPrice > 0;
  const colorCount = product.totalColors || product.variants?.length || 1;
  const setPrice = wholesalePrice * colorCount;
  const isOutOfStock = Boolean(product.isOutOfStock || product.stockStatusOverride === 'out-of-stock');

  const localizedReseller = useMemo(() => {
    return getLocalizedPrice(resellerPrice, currentCountry, exchangeRates);
  }, [resellerPrice, currentCountry, exchangeRates]);

  const localizedWholesale = useMemo(() => {
    return getLocalizedPrice(wholesalePrice, currentCountry, exchangeRates);
  }, [wholesalePrice, currentCountry, exchangeRates]);

  const localizedSetPrice = useMemo(() => {
    const currency = localizedWholesale.currency || currentCountry?.currency || 'INR';
    const finalPrice = roundCurrency(localizedWholesale.finalPrice * colorCount, currency);
    return {
      ...localizedWholesale,
      basePrice: setPrice,
      markedUpBasePrice: roundCurrency(localizedWholesale.markedUpBasePrice * colorCount, 'INR'),
      finalPrice,
      formatted: formatMoney(finalPrice, { currency, currencySymbol: localizedWholesale.currencySymbol }),
    };
  }, [localizedWholesale, colorCount, setPrice, currentCountry]);

  const descriptiveAlt = useMemo(() => {
    const parts = [];
    const color = selectedVariant?.color || (product.colorOptions && product.colorOptions[0]?.name) || '';
    if (color) parts.push(color);
    if (product.purity) parts.push(product.purity);
    if (product.fabric) parts.push(product.fabric);
    if (product.work) parts.push(product.work);
    parts.push(product.category || 'Saree');
    parts.push('Wholesale');
    return parts.filter(Boolean).join(' ');
  }, [product, selectedVariant]);

  const [enquiryState, setEnquiryState] = useState('idle');
  const [popupOpen, setPopupOpen] = useState(false);
  const whatsappUrl = buildSingleProductWhatsappUrl(product, selectedVariant, 1, undefined, undefined, priceAccess, currentCountry, exchangeRates);
  const { user: storeUser, buyerProfile: storeBuyerProfile } = useStorefront();
  const canResellerShare = priceAccess?.canViewPrices !== false;
  const isCustomer = Boolean(priceAccess?.isCustomer && !priceAccess?.isAffiliate);
  const isAdmin = Boolean(priceAccess?.isAdmin);
  const isProfileIncomplete = useMemo(() => {
    if (!priceAccess?.isLoggedIn || isAdmin) return false;
    if (storeUser) {
      return !calculateProfileCompletion(storeUser, storeBuyerProfile).isComplete;
    }
    return Boolean(
      priceAccess?.isProfileIncomplete ||
      priceAccess?.isDropOff ||
      priceAccess?.isProfileComplete === false
    );
  }, [priceAccess, isAdmin, storeUser, storeBuyerProfile]);
  const isLocked = Boolean(priceAccess?.accountLocked || priceAccess?.isLocked);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showResellerWhatsapp, setShowResellerWhatsapp] = useState(false);
  const [showBuyPanel, setShowBuyPanel] = useState(false);
  const [showSellPanel, setShowSellPanel] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [shakingPill, setShakingPill] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const triggerToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };
  const triggerShake = (key) => {
    setShakingPill(null);
    requestAnimationFrame(() => setShakingPill(key));
    setTimeout(() => setShakingPill((prev) => (prev === key ? null : prev)), 420);
  };

  const isUnder999 = String(product.category || '').toLowerCase() === 'under 999';
  const filteredStatusTags = useMemo(() => {
    let tags = (product.statusTags || []).map((tag) => {
      if (tag && tag.key === 'new-arrivals') {
        return { key: 'new-arrival', label: 'New Arrival' };
      }
      return tag;
    });

    if (product.isNew && !tags.some((t) => t.key === 'new-arrival')) {
      tags = [{ key: 'new-arrival', label: 'New Arrival' }, ...tags];
    }

    return tags.filter((tag) => {
      if (tag.key === 'bestseller') return false;
      if (tag.key === 'ready-stock') return false;
      if (tag.key === 'low-moq' && isUnder999) return false;
      if (!canViewPrice && tag.key === 'low-moq') return false;
      return true;
    });
  }, [product.statusTags, product.isNew, canViewPrice, isUnder999]);

  const showColorBadge = colorCount > 1;
  const showRightInfo = showColorBadge;


  const cardRef = useRef(null);
  const sheetRef = useRef(null);
  const imgRef = useRef(null);
  const [isVisible, setIsVisible] = useState(priority || inInitialViewport);

  const [imgFallback, setImgFallback] = useState({ url: '', stage: 0 });
  const fallbackStage = imgFallback.url === rawImage ? imgFallback.stage : 0;
  const originalImage = useMemo(() => getOriginalImageUrl(rawImage), [rawImage]);
  const displaySrc =
    fallbackStage === 2
      ? fallbackProductImage
      : fallbackStage === 1
        ? (originalImage || fallbackProductImage)
        : optimizedImage;
  const displaySrcSet = fallbackStage === 0 ? cardSrcSet : undefined;

  const applyCardImageFallback = (el) => {
    if (!el) return;
    if (fallbackStage === 0 && originalImage && el.currentSrc !== originalImage && el.src !== originalImage) {
      el.removeAttribute('srcset');
      el.src = originalImage;
      setImgFallback({ url: rawImage, stage: 1 });
    } else if (fallbackStage < 2) {
      el.removeAttribute('srcset');
      el.src = fallbackProductImage;
      setImgFallback({ url: rawImage, stage: 2 });
    }
  };

  useEffect(() => {
    if (!isVisible) return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth === 0) {
      applyCardImageFallback(el);
    }
  }, [isVisible, rawImage, fallbackStage]);

  useEffect(() => {
    if (priority || inInitialViewport || isVisible) return;
    const el = cardRef.current;
    if (!el) return;

    if (!('IntersectionObserver' in window)) {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [priority, inInitialViewport, isVisible]);


  useEffect(() => {
    const mql = window.matchMedia('(max-width: 820px)');
    const handler = (e) => setIsMobile(e.matches);
    setIsMobile(mql.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      setShowBuyPanel(false);
      setShowSellPanel(false);
      setIsClosing(false);
    }, 250); // Match CSS animation duration
  };

  useEffect(() => {
    if (!showBuyPanel && !showSellPanel) return;

    const handleOutsideClick = (e) => {
      // If click is inside the sheet itself, don't close
      if (sheetRef.current && sheetRef.current.contains(e.target)) {
        return;
      }
      // On desktop, if click is outside the product card, close options
      if (!isMobile && cardRef.current && !cardRef.current.contains(e.target)) {
        handleClose();
        return;
      }
      // On mobile portal, if click is outside the sheet, close options
      if (isMobile && sheetRef.current && !sheetRef.current.contains(e.target)) {
        handleClose();
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showBuyPanel, showSellPanel, isMobile]);

  const handleDownloadPhotos = async () => {
    const userId = priceAccess?.userId;
    const productId = product.id;
    if (!priceAccess?.isLoggedIn || !userId) {
      handleClose();
      triggerToast('Only logged in users can download catalogue photos');
      return;
    }

    if (isLocked) {
      handleClose();
      triggerToast('Account locked: Contact support to download photos');
      return;
    }

    if (isProfileIncomplete) {
      handleClose();
      triggerToast('Complete profile to download photos');
      return;
    }

    if (isCustomer) {
      handleClose();
      triggerToast('A Business account is required to download catalogue photos.');
      return;
    }

    const todayStr = new Date().toLocaleDateString('en-CA');
    const localKey = `weave365_dl_${userId}_${productId}_${todayStr}`;

    if (localStorage.getItem(localKey)) {
      handleClose();
      triggerToast('Limit reached: 1 download per product per day');
      return;
    }

    try {
      setIsDownloading(true);

      const { supabase, isSupabaseConfigured } = await import('../supabaseClient.js');
      if (isSupabaseConfigured && supabase) {
        // Enforce 10 downloads per 24 hours per user
        if (!priceAccess?.isAdmin) {
          const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
          const { count, error: countErr } = await supabase
            .from('download_logs')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', userId)
            .gte('downloaded_at', since24h);

          if (!countErr && typeof count === 'number' && count >= 10) {
            handleClose();
            triggerToast('Daily limit reached: Maximum 10 catalogue downloads per 24 hours');
            return;
          }
        }

        const { error } = await supabase.from('download_logs').insert({
          user_id: userId,
          product_id: productId
        });

        if (error) {
          console.warn('Database rate limit blocked download:', error);
          const isDailyCap =
            String(error.message || '').toLowerCase().includes('daily download limit') ||
            String(error.details || '').toLowerCase().includes('daily download limit') ||
            String(error.message || '').includes('10');
          const limitMsg = isDailyCap
            ? 'Daily limit reached: Maximum 10 catalogue downloads per 24 hours'
            : 'Limit reached: 1 download per product per day';
          localStorage.setItem(localKey, 'true');
          handleClose();
          triggerToast(limitMsg);
          return;
        }
      }

      const [{ default: JSZip }, fileSaverModule] = await Promise.all([
        import('jszip'),
        import('file-saver'),
      ]);
      const saveAs = fileSaverModule?.saveAs || fileSaverModule?.default || fileSaverModule;
      const zip = new JSZip();

      const isSaree = isSareeProduct(product);
      const lengthText = isSaree ? '6.3m (including 85cm Blouse)' : (product.length || 'Standard');
      const isWholesaler = priceAccess?.priceGroup === 'wholesale';
      const shippingLine = isWholesaler ? 'Included: GST (Free Shipping in India)' : 'Included: Free Shipping in India (Including GST)';
      let priceText = 'On request';
      if (resellerPrice > 0) {
        priceText = `${localizedReseller.formatted} /pc`;
      }

      const detailsLines = [
        `Code: ${selectedVariant?.code || 'N/A'}`,
        `Price: ${priceText}`,
        shippingLine,
        '',
        `${product.title}`,
        '',
        `Description:`,
        product.description || product.summary || 'No description available.',
        '',
        `Specifications:`,
        `- Fabric: ${product.fabric || ''}`,
        `- Work: ${product.work || ''}`,
        `- Pattern: ${product.pattern || ''}`,
        `- Occasion: ${product.occasion || ''}`,
        `- Weave: ${product.weave || ''}`,
        `- Purity: ${product.purity || ''}`,
        `- Type: ${product.type || ''}`,
        `- Length: ${lengthText}`,
        '',
        `Disclaimer: Slight variations in color, fabric, and weaving are possible. Model images are for reference only.`
      ];
      zip.file('product-details.txt', detailsLines.join('\n'));

      const safeTitle = product.title.replace(/[^a-z0-9]/gi, '-').toLowerCase();
      const validImages = Array.from(new Set(product.images || [])).filter(Boolean);
      let successCount = 0;

      await Promise.allSettled(
        validImages.map(async (url, index) => {
          try {
            const rawUrl = getOriginalImageUrl(url) || url;
            let blob = null;
            if (rawUrl.startsWith('http')) {
              try {
                const proxyRes = await fetch(`/api/image?url=${encodeURIComponent(rawUrl)}`);
                if (proxyRes.ok) {
                  blob = await proxyRes.blob();
                }
              } catch (proxyErr) {
                console.warn(`Proxy fetch failed for image ${index + 1}:`, proxyErr);
              }
            }

            if (!blob) {
              const directRes = await fetch(rawUrl);
              if (directRes.ok) {
                blob = await directRes.blob();
              }
            }

            if (blob) {
              const ext = blob.type?.includes('png') ? 'png' : blob.type?.includes('webp') ? 'webp' : 'jpg';
              const filename = `${safeTitle}-${index + 1}.${ext}`;
              zip.file(filename, blob);
              successCount++;
            }
          } catch (imgErr) {
            console.warn(`Failed to process image ${index + 1}:`, imgErr);
          }
        })
      );

      if (successCount === 0 && validImages.length > 0) {
        throw new Error('Failed to download image assets');
      }

      const content = await zip.generateAsync({ type: 'blob' });
      const filename = `${product.title.replace(/\s+/g, '-').toLowerCase()}-catalogue.zip`;
      if (typeof saveAs === 'function') {
        saveAs(content, filename);
      } else {
        const url = URL.createObjectURL(content);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 40000);
      }
      // Log download locally
      localStorage.setItem(localKey, 'true');
      handleClose();
      triggerToast('Catalogue downloaded successfully');
    } catch (error) {
      console.error('Error downloading images:', error);
      triggerToast('Failed to download images. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  const emitCardAddToCart = (defaultColor) => {
    const unitPrice = Number(
      selectedVariant?.prices?.wholesale ||
        selectedVariant?.prices?.b2b ||
        selectedVariant?.prices?.b2r ||
        selectedVariant?.prices?.single ||
        selectedVariant?.prices?.reseller ||
        selectedVariant?.prices?.mrp ||
        selectedVariant?.prices?.offer ||
        product?.price ||
        0
    );
    trackAddToCart({
      currency: 'INR',
      value: unitPrice,
      items: [
        {
          item_id: String(selectedVariant?.code || product?.sku || product?.id || ''),
          item_name: product?.title || '',
          item_category: product?.category || undefined,
          item_variant: defaultColor || undefined,
          price: unitPrice,
          quantity: 1,
        },
      ],
    });
  };

  const handleBuyNowDirect = (e) => {
    if (e) e.stopPropagation();
    handleClose();
    if (isOutOfStock) {
      handleEnquiryClick(e);
      return;
    }
    if (typeof addToCart === 'function') {
      const defaultColor = selectedVariant?.color || product?.colorOptions?.[0]?.name || 'Standard';
      addToCart(product, selectedVariant, 1, { colorName: defaultColor });
      emitCardAddToCart(defaultColor);
    }
    useStorefront.getState().setCartOpen(false);
    if (typeof navigate === 'function') {
      navigate('checkout');
    } else if (typeof window !== 'undefined') {
      window.location.href = '/checkout';
    }
  };

  const handleAddToCartOnly = (e) => {
    if (e) e.stopPropagation();
    handleClose();
    if (isOutOfStock) {
      handleEnquiryClick(e);
      return;
    }
    if (typeof addToCart === 'function') {
      const defaultColor = selectedVariant?.color || product?.colorOptions?.[0]?.name || 'Standard';
      addToCart(product, selectedVariant, 1, { colorName: defaultColor });
      emitCardAddToCart(defaultColor);
    }
    useStorefront.getState().setCartOpen(false);
    if (typeof navigate === 'function') {
      navigate('checkout');
    } else if (typeof window !== 'undefined') {
      window.location.href = '/checkout';
    }
  };

  const handleBuyNowClick = (e) => {
    if (e) e.stopPropagation();
    if (isOutOfStock) {
      handleEnquiryClick(e);
      return;
    }
    if (typeof addToCart === 'function') {
      const defaultColor = selectedVariant?.color || product?.colorOptions?.[0]?.name || 'Standard';
      addToCart(product, selectedVariant, 1, { colorName: defaultColor });
      emitCardAddToCart(defaultColor);
    }
    useStorefront.getState().setCartOpen(false);
    if (typeof navigate === 'function') {
      navigate('checkout');
    } else if (typeof window !== 'undefined') {
      window.location.href = '/checkout';
    }
  };

  const handleEnquiryClick = (e) => {
    e.stopPropagation();
    trackWhatsAppClick({
      source: 'product_card_enquiry',
      sku: String(selectedVariant?.code || product?.sku || product?.id || '') || undefined,
      label: product?.title || undefined,
    });
    if (typeof window !== 'undefined' && !window.open(whatsappUrl, '_blank')) {
      setPopupOpen(true);
    }
    setEnquiryState('sent');
    setTimeout(() => setEnquiryState('idle'), 3000);
  };

  return (
    <article className="product-card" ref={cardRef}>
      <div className="card-media" onContextMenu={(e) => e.preventDefault()}>

        <AppLink
          to="product"
          productId={product.id}
          navigate={navigate}
          className="image-button"
          aria-label={`View details for ${product.title}`}
          onContextMenu={(e) => e.preventDefault()}
        >
          {isVisible ? (
            <img
              ref={imgRef}
              src={displaySrc}
              srcSet={displaySrcSet}
              sizes="(max-width: 640px) 130px, (max-width: 1024px) 280px, 320px"
              alt={descriptiveAlt}
              loading={priority ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : 'low'}
              decoding="async"
              width={300}
              height={400}
              draggable={false}
              data-protect-image="true"
              onContextMenu={(e) => e.preventDefault()}
              onError={(e) => applyCardImageFallback(e.currentTarget)}
            />
          ) : (
            <img
              src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 400'%3E%3C/svg%3E"
              alt={descriptiveAlt}
              loading="lazy"
              fetchPriority="low"
              decoding="async"
              width={300}
              height={400}
              draggable={false}
              data-protect-image="true"
            />
          )}
          <noscript>
            <img
              src={optimizedImage}
              alt={descriptiveAlt}
              loading="lazy"
              decoding="async"
              width={300}
              height={400}
              draggable={false}
              data-protect-image="true"
            />
          </noscript>
        </AppLink>

        {filteredStatusTags.length > 0 && (
          <div className="card-status-badges">
            {filteredStatusTags.slice(0, 2).map((tag) => (
              <span key={tag.key} className={`status-badge tag-${tag.key}`}>
                {tag.label}
              </span>
            ))}
          </div>
        )}

        <button
          type="button"
          className="save-btn-circle"
          onClick={() => toggleFavorite(product)}
          data-selected={isFavorite || undefined}
          aria-label={isFavorite ? "Remove from saved" : "Save for later"}
        >
          <Bookmark size={15} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
      </div>


      <div className="product-card-copy">
        <h3 className="card-title" style={{ cursor: 'pointer' }}>
          <AppLink
            to="product"
            productId={product.id}
            navigate={navigate}
            style={{ color: 'inherit', textDecoration: 'none', display: 'block' }}
          >
            {product.title}
          </AppLink>
        </h3>

        <div className={`card-info-grid ${(!canViewPrice || !showRightInfo) ? 'price-locked' : ''}`}>
          <div className="info-left">
            {canViewPrice && (
              <strong>{localizedReseller.formatted} <span className="price-unit">/pc</span></strong>
            )}
          </div>

          {canViewPrice && showRightInfo && (
            <div className="info-right">
              {showColorBadge && (
                <div className="info-item">
                  <Palette size={15} /> {colorCount} Colors
                </div>
              )}
            </div>
          )}

        </div>

        <div className="card-actions-new has-reseller-share">
          <button type="button"
            className="add-to-bag-btn buy-trigger-btn"
            onClick={handleBuyNowDirect}
          >
            BUY NOW
          </button>
          <div className="plus-menu-anchor">
            {showSellPanel && (
              <div
                className="plus-menu-stack"
                ref={sheetRef}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className={`sheet-item reseller-primary ${shakingPill === 'share' ? 'pill-shake' : ''}`}
                  onClick={() => {
                    if (!priceAccess?.isLoggedIn) {
                      triggerShake('share');
                      triggerToast('Only logged in users can share catalogue details');
                      return;
                    }
                    if (isLocked) {
                      triggerShake('share');
                      triggerToast('Account locked: Contact support to share products');
                      return;
                    }
                    if (isProfileIncomplete) {
                      triggerShake('share');
                      triggerToast('Complete profile to share products');
                      return;
                    }
                    if (isCustomer) {
                      triggerShake('share');
                      triggerToast('A Business account is required to share catalogue products.');
                      return;
                    }
                    handleClose();
                    setShowResellerWhatsapp(true);
                  }}
                >
                  <div className="item-icon share"><Share2 size={18} /></div>
                  <div className="item-copy">
                    <strong>{isMobile ? 'Share' : 'Share on Social Media'}</strong>
                  </div>
                </button>

                <button
                  type="button"
                  className="sheet-item"
                  onClick={(e) => {
                    handleClose();
                    handleEnquiryClick(e);
                  }}
                >
                  <div className="item-icon whatsapp"><WhatsappIcon size={18} /></div>
                  <div className="item-copy">
                    <strong>{isMobile ? 'Enquiry' : 'WhatsApp Enquiry'}</strong>
                  </div>
                </button>

                <button
                  type="button"
                  className={`sheet-item reseller-secondary ${shakingPill === 'download' ? 'pill-shake' : ''}`}
                  onClick={() => {
                    if (!priceAccess?.isLoggedIn) {
                      triggerShake('download');
                      triggerToast('Only logged in users can download product photos');
                      return;
                    }
                    if (isLocked) {
                      triggerShake('download');
                      triggerToast('Account locked: Contact support to download photos');
                      return;
                    }
                    if (isProfileIncomplete) {
                      triggerShake('download');
                      triggerToast('Complete profile to download product photos');
                      return;
                    }
                    if (isCustomer) {
                      triggerShake('download');
                      triggerToast('A Business account is required to download product photos.');
                      return;
                    }
                    handleClose();
                    setShowPhotoSelector(true);
                  }}
                >
                  <div className="item-icon download"><Download size={18} /></div>
                  <div className="item-copy">
                    <strong>{isMobile ? 'Download' : 'Download Photos'}</strong>
                  </div>
                </button>

                <button
                  type="button"
                  className={`sheet-item ${isOutOfStock ? 'disabled' : ''}`}
                  onClick={handleAddToCartOnly}
                  disabled={isOutOfStock}
                >
                  <div className="item-icon bag"><ShoppingBag size={18} /></div>
                  <div className="item-copy">
                    <strong>Add to Cart</strong>
                  </div>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowBuyPanel(false);
                setShowSellPanel((prev) => !prev);
              }}
              className={`buy-card-btn sell-card-btn sell-circle-btn ${showSellPanel ? 'is-open' : ''}`}
              aria-label={showSellPanel ? 'Close options' : 'More options'}
              aria-expanded={showSellPanel}
              title={showSellPanel ? 'Close options' : 'More options'}
            >
              <Plus size={18} strokeWidth={2.2} />
            </button>
          </div>
        </div>

      </div>


      {showBuyPanel && (() => {
        const content = (
          <div className={`card-options-overlay ${isClosing ? 'closing' : ''}`} onClick={handleClose}>
            <div className={`card-options-sheet ${isClosing ? 'closing' : ''}`} ref={sheetRef} onClick={e => e.stopPropagation()}>
              <div className="sheet-header">
                <div className="sheet-handle" />
                <span className="sheet-title">Buy Options</span>
                <button type="button" className="sheet-close" onClick={handleClose} aria-label="Close panel">
                  <X size={16} strokeWidth={2.5} />
                </button>
              </div>

              <div className="sheet-list">
                <button
                  type="button"
                  className={`sheet-item ${isOutOfStock ? 'disabled' : ''}`}
                  onClick={handleBuyNowDirect}
                  disabled={isOutOfStock}
                >
                  <div className="item-icon package"><PackageCheck size={20} /></div>
                  <div className="item-copy">
                    <strong>Buy Now</strong>
                  </div>
                  <ChevronRight size={18} className="item-chevron" />
                </button>

                <button
                  type="button"
                  className={`sheet-item ${isOutOfStock ? 'disabled' : ''}`}
                  onClick={handleAddToCartOnly}
                  disabled={isOutOfStock}
                >
                  <div className="item-icon bag"><ShoppingBag size={20} /></div>
                  <div className="item-copy">
                    <strong>Add to Cart</strong>
                  </div>
                  <ChevronRight size={18} className="item-chevron" />
                </button>

                <button
                  type="button"
                  className="sheet-item"
                  onClick={(e) => {
                    handleClose();
                    handleEnquiryClick(e);
                  }}
                >
                  <div className="item-icon whatsapp"><WhatsappIcon size={20} /></div>
                  <div className="item-copy">
                    <strong>{isMobile ? 'Enquiry' : 'WhatsApp Enquiry'}</strong>
                  </div>
                  <ChevronRight size={18} className="item-chevron" />
                </button>
              </div>
            </div>
          </div>
        );

        return isMobile ? createPortal(content, document.body) : content;
      })()}

      {popupOpen && (
        <EnquiryPopup
          open={popupOpen}
          onClose={() => setPopupOpen(false)}
          whatsappUrl={whatsappUrl}
        />
      )}

      {showShareModal && (
        <ResellerShareModal
          product={product}
          variant={selectedVariant}
          user={{ id: priceAccess?.userId }}
          priceAccess={priceAccess}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {priceAccess?.isLoggedIn && showResellerWhatsapp && (
        <ResellerWhatsappShare
          product={product}
          variant={selectedVariant}
          quantity={colorCount}
          priceAccess={priceAccess}
          open={showResellerWhatsapp}
          onClose={() => setShowResellerWhatsapp(false)}
          showTrigger={false}
        />
      )}

      {toastMessage && typeof document !== 'undefined' && createPortal(
        <div
          className="elegant-toast show"
          style={{ zIndex: 9999, cursor: toastMessage.toLowerCase().includes('complete profile') ? 'pointer' : 'default' }}
          onClick={() => {
            if (toastMessage.toLowerCase().includes('complete profile') && navigate) {
              navigate('account', null, null, { tab: 'profile' });
            }
          }}
        >
          <LockKeyhole size={16} />
          {toastMessage}
        </div>,
        document.body
      )}
    </article>
  );
});
