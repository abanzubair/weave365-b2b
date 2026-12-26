/**
 * ProductPage View / ProductDetailWrapper
 * Purpose: Displays comprehensive details for individual catalog designs (sarees, suits, dupattas).
 * Integrates image zoom preview grids, interactive color swatches, dynamic wholesale pricing tiers,
 * volume-based B2B order calculators, shipping/FAQ accordions, and WhatsApp inquiry triggers.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { trackAddToCart, trackViewItem, trackWhatsAppClick } from './utils/analytics.js';
import {
  Award,
  Bookmark,
  CheckCircle2,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Cube,
  Download,
  Gift,
  Globe,
  Heart,
  Layers,
  LockKeyhole,
  PackageCheck,
  Share2,
  ShoppingBag,
  Store,
  Palette,
  Star,
  TrendingUp,
  ZoomIn,
  Plus,
  Minus,
  X,
  Check,
  PhotoIcon,
  Upload,
} from './components/icons.jsx';
import { storeConfig, getProductCategorySlug, getCategorySlug, siteUrl } from './config.js';
import './styles/productDetail.css';
import { VariationQuantityDrawer } from './components/VariationQuantityDrawer.jsx';
import { ResellerShareModal } from './components/ResellerShareModal.jsx';
import { EnquiryPopup } from './components/EnquiryPopup.jsx';
import SliderCaptcha from './components/SliderCaptcha.jsx';
import {
  buildSingleProductWhatsappUrl,
  customerPrice,
  expandedProductCards,
  fallbackProductImage,
  formatMoney,
  formatWeight,
  getLocalizedPrice,
  roundCurrency,
  isSareeProduct,
} from './storefrontShared.jsx';
import { useCountryCurrency } from './store/useCountryCurrency.js';
import { useStorefront } from './store/useStorefront.js';
import {
  formatDeliveryTimelineText,
  resolveInternationalTransitEstimate,
} from './services/internationalShippingService.js';
import { Newsletter } from './components/Newsletter.jsx';
import { ProductCard } from './components/ProductCard.jsx';
import { ResellerWhatsappShare } from './components/ResellerWhatsappShare.jsx';
import { SectionTitle } from './components/SectionTitle.jsx';
import { WhatsappIcon } from './components/WhatsappIcon.jsx';
import { priceNoticeForAccess, detectAccountCategory, isAccountLocked, isAffiliateProfile } from './utils/buyerAccess.js';
import { calculateProfileCompletion } from './utils/profileCompletion.js';
import {
  getOptimizedImageUrl,
  getImageSrcSet,
  getOriginalImageUrl,
  createClientThumbnail,
  compressImageForUpload,
  resolveReviewPhoto
} from './utils/imageOptimizer.js';
import { usePageSeo } from './hooks/usePageSeo.js';
import { getStoredReferralCode, getOwnAffiliateCode } from './utils/influencerHelpers.js';
import Breadcrumb from './components/Breadcrumb.jsx';
import { SharpStar } from './components/icons.jsx';
import ProductPageSkeleton from './components/ProductPageSkeleton.jsx';

export function ProductDetailWrapper(props) {
  let product = props.productsById?.get(props.productId);
  if (props.initialProduct && props.initialProduct.id === props.productId) {
    if (!product || (props.initialProduct.images?.length || 0) > (product.images?.length || 0)) {
      product = props.initialProduct;
    }
  }
  if (!product) {
    const targetLower = String(props.productId || '').toLowerCase();
    product = (props.products && props.products.length > 0
      ? props.products.find(
          (p) =>
            p.id === props.productId ||
            p.sku === props.productId ||
            (p.seoSlug && p.seoSlug.toLowerCase() === targetLower)
        ) || (!props.productId ? props.products[0] : null)
      : null);
  }
  let resolvedColorName = props.initialColorName;
  let resolvedVariantCode = props.initialVariantCode;

  if (!product && props.products && props.products.length > 0 && props.productId) {
    product = props.products.find((p) => p.variants?.some((v) => v.code === props.productId));
    if (product) {
      resolvedVariantCode = props.productId;
      const matchedVariant = product.variants.find((v) => v.code === props.productId);
      if (!resolvedColorName && matchedVariant?.color) {
        resolvedColorName = matchedVariant.color;
      }
    }
  }

  const isFavorite = product ? props.favoriteKeys?.has(product.id) : false;

  useEffect(() => {
    if (!product && props.onReady) {
      props.onReady();
    }
  }, [product, props.onReady]);

  if (!product) return <ProductPageSkeleton />;

  return (
    <ProductDetail
      {...props}
      product={product}
      isFavorite={isFavorite}
      initialColorName={resolvedColorName}
      initialVariantCode={resolvedVariantCode}
    />
  );
}

const scrollProductRail = (rowId, direction) => {
  const rail = document.getElementById(rowId);
  if (!rail) return;

  const card = rail.querySelector('.product-card');
  const styles = window.getComputedStyle(rail);
  const gap = parseFloat(styles.columnGap || styles.gap) || 0;
  const distance = card ? card.getBoundingClientRect().width + gap : rail.clientWidth;

  rail.scrollBy({ left: direction * distance, behavior: 'smooth' });
};

export function ProductDetail({
  product,
  products,
  navigate,
  addToCart,
  addCartSelections,
  toggleFavorite,
  isFavorite,
  favoriteKeys,
  priceAccess,
  pincode,
  setPincode,
  codStatus,
  checkPincode,
  openAuth,
  user,
  buyerProfile,
  onReady,
  initialColorName = null,
  initialVariantCode = null,
  initialReviews = [],
}) {
  const isAffiliate = Boolean(
    !priceAccess?.isVendor &&
    (priceAccess?.isAffiliate || (user && isAffiliateProfile(buyerProfile, user)))
  );
  const isCustomer = Boolean(
    !isAffiliate && (
      priceAccess?.isCustomer ||
      (user && !priceAccess?.isVendor && detectAccountCategory(user, buyerProfile) === 'customer')
    )
  );
  const activeUser = user || (priceAccess?.userId ? { id: priceAccess.userId, phone: priceAccess.buyerPhone, city: priceAccess.buyerCity, user_metadata: { full_name: priceAccess.buyerName || '' } } : null);
  const activeProfile = buyerProfile || user?.user_metadata?.buyer_profile || user?.buyer_profile || null;
  const isAdmin = Boolean(
    priceAccess?.isAdmin ||
    activeUser?.role === 'admin' ||
    activeUser?.user_metadata?.role === 'admin' ||
    activeProfile?.role === 'admin'
  );
  const isProfileDone = useMemo(() => {
    if (!activeUser && !priceAccess?.isLoggedIn) return false;
    if (isAdmin) return true;
    if (activeUser && user) {
      return calculateProfileCompletion(activeUser, activeProfile).isComplete;
    }
    return Boolean(priceAccess?.isProfileComplete && !priceAccess?.isProfileIncomplete);
  }, [activeUser, activeProfile, user, priceAccess, isAdmin]);
  const isProfileIncomplete = Boolean((priceAccess?.isLoggedIn || activeUser) && !isAdmin && !isProfileDone);
  const isLocked = Boolean(
    priceAccess?.accountLocked ||
    priceAccess?.isLocked ||
    (activeUser && isAccountLocked(activeProfile, activeUser))
  );

  const resolvedInitial = useMemo(() => {
    let colorQuery = initialColorName;
    let variantQuery = initialVariantCode;

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (!colorQuery) colorQuery = params.get('color');
      if (!variantQuery) variantQuery = params.get('variant');
    }

    if (colorQuery) {
      const targetColor = String(colorQuery).trim().toLowerCase();
      const matchedColorOpt = (product.colorOptions || []).find(
        (c) => String(c.name || '').trim().toLowerCase() === targetColor
      );
      const matchedVariant = (product.variants || []).find(
        (v) => String(v.color || '').trim().toLowerCase() === targetColor
      );

      if (matchedColorOpt || matchedVariant) {
        const foundColorName = matchedColorOpt?.name || matchedVariant?.color;
        const foundImage = matchedColorOpt?.image || matchedVariant?.image || product.images[0];
        const foundVariantCode = matchedVariant?.code || product.variants[0]?.code;
        return {
          colorName: foundColorName,
          image: foundImage,
          variantCode: foundVariantCode,
        };
      }
    }

    if (variantQuery) {
      const targetCode = String(variantQuery).trim().toLowerCase();
      const matchedVariant = (product.variants || []).find(
        (v) => String(v.code || '').trim().toLowerCase() === targetCode
      );
      if (matchedVariant) {
        const foundColorName = matchedVariant.color || product.colorOptions?.[0]?.name || '';
        const foundImage = matchedVariant.image || product.images[0];
        return {
          colorName: foundColorName,
          image: foundImage,
          variantCode: matchedVariant.code,
        };
      }
    }

    const defaultColorName = product.colorOptions?.[0]?.name || product.variants[0]?.color || '';
    return {
      colorName: defaultColorName,
      image: product.images[0],
      variantCode: product.variants[0]?.code,
    };
  }, [initialColorName, initialVariantCode, product]);

  const [selectedImage, setSelectedImage] = useState(resolvedInitial.image);
  const [selectedColorName, setSelectedColorName] = useState(resolvedInitial.colorName);
  const [variantCode, setVariantCode] = useState(resolvedInitial.variantCode);
  const [isDownloading, setIsDownloading] = useState(false);
  const [galleryHeight, setGalleryHeight] = useState(null);
  const [zoomImage, setZoomImage] = useState(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomPosition, setZoomPosition] = useState({ x: 0, y: 0 });
  const [isZoomDragging, setIsZoomDragging] = useState(false);
  const [zoomDragStart, setZoomDragStart] = useState({ x: 0, y: 0 });
  const zoomStageRef = useRef(null);
  const [variationDrawerOpen, setVariationDrawerOpen] = useState(false);
  const [enquiryState, setEnquiryState] = useState('idle');
  const [enquiryPopupOpen, setEnquiryPopupOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [cartToast, setCartToast] = useState(null);
  const cartToastTimerRef = useRef(null);
  useEffect(() => {
    return () => {
      if (cartToastTimerRef.current) clearTimeout(cartToastTimerRef.current);
    };
  }, []);
  const [mounted, setMounted] = useState(false);
  const [heroLoaded, setHeroLoaded] = useState(false);
  const [showRelated, setShowRelated] = useState(false);
  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      const handleIdle = () => {
        setHeroLoaded(true);
        setShowRelated(true);
      };
      // Defer background thumbnails and below-fold rails after the critical vitals window
      const timer = setTimeout(() => {
        if ('requestIdleCallback' in window) {
          window.requestIdleCallback(handleIdle, { timeout: 4000 });
        } else {
          handleIdle();
        }
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, []);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [whatsappShareOpen, setWhatsappShareOpen] = useState(false);
  const shareMenuRef = useRef(null);

  useEffect(() => {
    if (resolvedInitial.colorName) {
      setSelectedColorName(resolvedInitial.colorName);
    }
    if (resolvedInitial.image) {
      setSelectedImage(resolvedInitial.image);
    }
    if (resolvedInitial.variantCode) {
      setVariantCode(resolvedInitial.variantCode);
    }
  }, [resolvedInitial]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const colorQuery = params.get('color');
      const variantQuery = params.get('variant');
      if (!colorQuery && !variantQuery) return;

      if (colorQuery) {
        const targetColor = String(colorQuery).trim().toLowerCase();
        const matched = (product.colorOptions || []).find(
          (c) => String(c.name || '').trim().toLowerCase() === targetColor
        ) || (product.variants || []).find(
          (v) => String(v.color || '').trim().toLowerCase() === targetColor
        );
        if (matched) {
          const colorName = matched.name || matched.color;
          setSelectedColorName(colorName);
          if (matched.image) setSelectedImage(matched.image);
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [product]);

  const updateUrlForColor = useCallback((colorName, code) => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (colorName) {
        url.searchParams.set('color', colorName);
      } else {
        url.searchParams.delete('color');
      }
      if (code && code.includes('-')) {
        url.searchParams.set('variant', code);
      } else {
        url.searchParams.delete('variant');
      }
      window.history.replaceState(window.history.state, '', url.pathname + url.search);
    } catch (e) {}
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.scrollY > 0 && !window.location.hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [product?.id]);

  useEffect(() => {
    if (product && onReady) {
      const timer = setTimeout(() => {
        onReady();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [product?.id, onReady]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (shareMenuRef.current && !shareMenuRef.current.contains(event.target)) {
        setShareMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  const closeZoomModal = useCallback(() => {
    setZoomImage(null);
    setZoomScale(1);
    setZoomPosition({ x: 0, y: 0 });
    setIsZoomDragging(false);
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoomScale((prev) => Math.min(4, Math.round((prev + 0.5) * 10) / 10));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomScale((prev) => {
      const next = Math.max(1, Math.round((prev - 0.5) * 10) / 10);
      if (next === 1) setZoomPosition({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const handleZoomReset = useCallback(() => {
    setZoomScale(1);
    setZoomPosition({ x: 0, y: 0 });
  }, []);

  const handleStageMouseDown = (e) => {
    if (zoomScale <= 1) return;
    e.preventDefault();
    setIsZoomDragging(true);
    setZoomDragStart({
      x: e.clientX - zoomPosition.x,
      y: e.clientY - zoomPosition.y,
    });
  };

  const handleStageTouchStart = (e) => {
    if (zoomScale <= 1 || e.touches.length !== 1) return;
    setIsZoomDragging(true);
    setZoomDragStart({
      x: e.touches[0].clientX - zoomPosition.x,
      y: e.touches[0].clientY - zoomPosition.y,
    });
  };

  const handleStageTouchMove = (e) => {
    if (!isZoomDragging || zoomScale <= 1 || e.touches.length !== 1) return;
    setZoomPosition({
      x: e.touches[0].clientX - zoomDragStart.x,
      y: e.touches[0].clientY - zoomDragStart.y,
    });
  };

  const handleStageTouchEnd = () => {
    setIsZoomDragging(false);
  };

  const handleStageDoubleClick = (e) => {
    e.stopPropagation();
    if (zoomScale > 1) {
      handleZoomReset();
    } else {
      setZoomScale(2);
    }
  };

  useEffect(() => {
    if (!isZoomDragging) return;

    const handleWindowMouseMove = (e) => {
      setZoomPosition({
        x: e.clientX - zoomDragStart.x,
        y: e.clientY - zoomDragStart.y,
      });
    };

    const handleWindowMouseUp = () => {
      setIsZoomDragging(false);
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [isZoomDragging, zoomDragStart]);

  useEffect(() => {
    const el = zoomStageRef.current;
    if (!el || !zoomImage) return;

    const onWheel = (e) => {
      e.preventDefault();
      if (e.deltaY < 0) {
        setZoomScale((prev) => Math.min(4, Math.round((prev + 0.25) * 100) / 100));
      } else if (e.deltaY > 0) {
        setZoomScale((prev) => {
          const next = Math.max(1, Math.round((prev - 0.25) * 100) / 100);
          if (next === 1) setZoomPosition({ x: 0, y: 0 });
          return next;
        });
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [zoomImage]);

  useEffect(() => {
    if (!zoomImage) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        closeZoomModal();
      } else if (event.key === 'ArrowRight' || event.key === 'Right') {
        const currentIndex = product.images.indexOf(zoomImage);
        if (currentIndex !== -1 && product.images.length > 1) {
          const nextIdx = (currentIndex + 1) % product.images.length;
          setZoomImage(product.images[nextIdx]);
          handleZoomReset();
        }
      } else if (event.key === 'ArrowLeft' || event.key === 'Left') {
        const currentIndex = product.images.indexOf(zoomImage);
        if (currentIndex !== -1 && product.images.length > 1) {
          const prevIdx = (currentIndex - 1 + product.images.length) % product.images.length;
          setZoomImage(product.images[prevIdx]);
          handleZoomReset();
        }
      } else if (event.key === '+' || event.key === '=') {
        handleZoomIn();
      } else if (event.key === '-' || event.key === '_') {
        handleZoomOut();
      } else if (event.key === '0') {
        handleZoomReset();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [zoomImage, product.images, closeZoomModal, handleZoomIn, handleZoomOut, handleZoomReset]);

  const [openFaqIndex, setOpenFaqIndex] = useState(null);
  const [activeAccordion, setActiveAccordion] = useState(null);
  const toggleFaq = (index) => setOpenFaqIndex(openFaqIndex === index ? null : index);
  const mainImageRef = useRef(null);

  // Product Reviews states
  const [dbReviews, setDbReviews] = useState(initialReviews);
  const [reviewsStatus, setReviewsStatus] = useState('ready');
  const [reviewsError, setReviewsError] = useState('');

  // Submit Form states
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewFilter, setReviewFilter] = useState('all'); // 'all', 'photos', 5, 4, 3, 2, 1
  const [selectedReviewFiles, setSelectedReviewFiles] = useState([]); // [{ file, previewUrl, name, size }]
  const [uploadingReviewImages, setUploadingReviewImages] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState(null); // { url, reviewer_name, business_name, rating, comment, title, created_at, photoIndex, totalPhotos, allPhotos }
  const reviewFileInputRef = useRef(null);

  const [reviewForm, setReviewForm] = useState({
    reviewer_name: '',
    business_name: '',
    rating: 5,
    title: '',
    comment: '',
  });
  const [isCaptchaVerified, setIsCaptchaVerified] = useState(false);
  const [isCaptchaReset, setIsCaptchaReset] = useState(false);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewSubmitSuccess, setReviewSubmitSuccess] = useState(false);
  const [reviewSubmitError, setReviewSubmitError] = useState('');
  const [hoveredRating, setHoveredRating] = useState(0);

  // Sync dbReviews when initialReviews props change
  useEffect(() => {
    if (initialReviews && initialReviews.length > 0) {
      setDbReviews(initialReviews);
    }
  }, [initialReviews]);

  // Client-side fetch of approved reviews for this product
  useEffect(() => {
    let isMounted = true;
    async function loadProductReviews() {
      if (!product?.id) return;
      try {
        const { supabase, isSupabaseConfigured } = await import('./supabaseClient.js');
        if (isSupabaseConfigured && supabase) {
          const { data, error } = await supabase
            .from('product_reviews')
            .select('id, product_id, reviewer_name, business_name, rating, comment, title, images, verified_buyer, created_at, status')
            .eq('product_id', product.id)
            .eq('status', 'approved')
            .order('created_at', { ascending: false });

          if (!error && data && isMounted) {
            setDbReviews(data);
          }
        }
      } catch (err) {
        console.warn('Could not fetch product reviews from Supabase:', err);
      }
    }
    void loadProductReviews();
    return () => { isMounted = false; };
  }, [product?.id]);

  // Pre-fill reviewer name inline during render if user/priceAccess changes
  const userObj = user || (priceAccess?.userId ? { id: priceAccess.userId, user_metadata: { full_name: priceAccess.userFullName || '', business_name: priceAccess.businessName || '' } } : null);
  const [prevUserObj, setPrevUserObj] = useState(userObj);
  if (userObj !== prevUserObj) {
    setPrevUserObj(userObj);
    if (userObj) {
      setReviewForm(prev => ({
        ...prev,
        reviewer_name: userObj.user_metadata?.full_name || userObj.email?.split('@')[0] || '',
        business_name: userObj.user_metadata?.business_name || '',
      }));
    }
  }

  // Combine database reviews with local storage reviews
  const localReviews = useMemo(() => {
    if (typeof window === 'undefined' || !product?.id) return [];
    try {
      const localStr = localStorage.getItem(`weave365_local_product_reviews_${product.id}`);
      return localStr ? JSON.parse(localStr) : [];
    } catch {
      return [];
    }
  }, [product, dbReviews]); // reload when dbReviews updates

  const activeReviews = useMemo(() => {
    const combined = [...localReviews, ...dbReviews];
    const uniqueReviews = [];
    const seenIds = new Set();
    for (const r of combined) {
      const rid = r.id || `${r.reviewer_name}-${r.created_at}`;
      if (!seenIds.has(rid)) {
        seenIds.add(rid);
        uniqueReviews.push(r);
      }
    }
    return uniqueReviews;
  }, [dbReviews, localReviews]);

  // Collect all photos from active reviews for the customer photo gallery reel
  const allCustomerPhotos = useMemo(() => {
    const photos = [];
    activeReviews.forEach(r => {
      const imgs = Array.isArray(r.images) ? r.images : [];
      imgs.forEach((imgItem, imgIndex) => {
        const { full, thumb } = resolveReviewPhoto(imgItem);
        if (full) {
          photos.push({
            url: full,
            thumbUrl: thumb || full,
            review: r,
            index: imgIndex,
            id: `${r.id || r.created_at || 'photo'}-${imgIndex}`
          });
        }
      });
    });
    return photos;
  }, [activeReviews]);

  // Filter reviews based on user selection ('all', 'photos', or star rating)
  const filteredReviews = useMemo(() => {
    if (reviewFilter === 'photos') {
      return activeReviews.filter(r => Array.isArray(r.images) && r.images.length > 0);
    }
    if (typeof reviewFilter === 'number') {
      return activeReviews.filter(r => Math.round(Number(r.rating)) === reviewFilter);
    }
    return activeReviews;
  }, [activeReviews, reviewFilter]);

  // Handle keyboard navigation for Lightbox
  useEffect(() => {
    if (!lightboxPhoto) return;

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setLightboxPhoto(null);
      } else if (e.key === 'ArrowRight' && lightboxPhoto.allPhotos?.length > 1) {
        const nextIdx = (lightboxPhoto.photoIndex + 1) % lightboxPhoto.allPhotos.length;
        const nextItem = lightboxPhoto.allPhotos[nextIdx];
        setLightboxPhoto({
          ...lightboxPhoto,
          url: nextItem.url,
          thumbUrl: nextItem.thumbUrl || nextItem.url,
          photoIndex: nextIdx,
          review: nextItem.review || lightboxPhoto.review
        });
      } else if (e.key === 'ArrowLeft' && lightboxPhoto.allPhotos?.length > 1) {
        const prevIdx = (lightboxPhoto.photoIndex - 1 + lightboxPhoto.allPhotos.length) % lightboxPhoto.allPhotos.length;
        const prevItem = lightboxPhoto.allPhotos[prevIdx];
        setLightboxPhoto({
          ...lightboxPhoto,
          url: prevItem.url,
          thumbUrl: prevItem.thumbUrl || prevItem.url,
          photoIndex: prevIdx,
          review: prevItem.review || lightboxPhoto.review
        });
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxPhoto]);

  // Lock background scroll when review photo lightbox is open
  useEffect(() => {
    if (!lightboxPhoto) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [Boolean(lightboxPhoto)]);

  // Calculate rating stats
  const stats = useMemo(() => {
    if (activeReviews.length === 0) return { avg: '5.0', count: 0, distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } };
    const total = activeReviews.reduce((acc, r) => acc + r.rating, 0);
    const count = activeReviews.length;
    const avg = (total / count).toFixed(1);

    const dist = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    activeReviews.forEach(r => {
      const ratingVal = Math.max(1, Math.min(5, Number(r.rating || 5)));
      dist[ratingVal] = (dist[ratingVal] || 0) + 1;
    });

    return { avg, count, distribution: dist };
  }, [activeReviews]);

  const [visibleCount, setVisibleCount] = useState(5);

  const starPercentages = useMemo(() => {
    const total = activeReviews.length;
    const percentages = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    if (total === 0) return percentages;
    for (let i = 1; i <= 5; i++) {
      const count = stats.distribution[i] || 0;
      percentages[i] = Math.round((count / total) * 100);
    }
    return percentages;
  }, [activeReviews, stats]);

  const sourcingMetrics = useMemo(() => {
    const avgScore = Number(stats.avg) || 5.0;
    const fabric = Math.min(5.0, avgScore + 0.05);
    const weave = Math.min(5.0, avgScore - 0.05);
    const speed = Math.min(5.0, avgScore + 0.1);
    return {
      fabric: fabric.toFixed(1),
      weave: weave.toFixed(1),
      speed: speed.toFixed(1),
      fabricPct: (fabric / 5) * 100,
      weavePct: (weave / 5) * 100,
      speedPct: (speed / 5) * 100,
    };
  }, [stats.avg]);

  const handleRatingChange = (newRating) => {
    setReviewForm(prev => ({ ...prev, rating: newRating }));
  };

  const handleReviewFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const remainingSlots = 4 - selectedReviewFiles.length;
    if (remainingSlots <= 0) {
      setReviewSubmitError('You can upload a maximum of 4 photos.');
      return;
    }

    const validNewFiles = [];
    for (const f of files.slice(0, remainingSlots)) {
      if (!f.type.startsWith('image/')) {
        setReviewSubmitError('Please select valid image files (JPG, PNG, WEBP).');
        continue;
      }
      if (f.size > 5 * 1024 * 1024) {
        setReviewSubmitError('Each photo must be smaller than 5MB.');
        continue;
      }
      validNewFiles.push({
        file: f,
        previewUrl: URL.createObjectURL(f),
        name: f.name,
        size: f.size
      });
    }

    if (validNewFiles.length > 0) {
      setReviewSubmitError('');
      setSelectedReviewFiles(prev => [...prev, ...validNewFiles]);
    }

    if (reviewFileInputRef.current) {
      reviewFileInputRef.current.value = '';
    }
  };

  const handleRemoveReviewFile = (indexToRemove) => {
    setSelectedReviewFiles(prev => {
      const target = prev[indexToRemove];
      if (target?.previewUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((_, idx) => idx !== indexToRemove);
    });
  };

  const uploadReviewImagesToServer = async (fileItems) => {
    if (!fileItems || fileItems.length === 0) return [];
    const uploadedUrls = [];

    const productSku = variantCode || product?.variants?.[0]?.code || product?.sku || product?.id || 'product';
    const uploaderName = (reviewForm.reviewer_name || 'customer').trim();

    for (let i = 0; i < fileItems.length; i++) {
      const item = fileItems[i];
      try {
        // 1. Compress master photo to under 500KB (max 1920px Full HD, crisp WebP/JPEG)
        const compressedMasterFile = await compressImageForUpload(item.file, {
          maxDimension: 1920,
          maxSizeBytes: 500 * 1024,
          quality: 0.82
        });

        // 2. Generate ultra-lightweight thumbnail (~5-10KB) client-side before uploading
        const thumbFile = await createClientThumbnail(compressedMasterFile, 180, 0.72);

        const formData = new FormData();
        formData.append('file', compressedMasterFile);
        if (thumbFile && thumbFile !== compressedMasterFile) {
          formData.append('thumbnail', thumbFile);
        }
        formData.append('sku', productSku);
        formData.append('uploader', uploaderName);
        formData.append('index', String(i + 1));

        const res = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        });
        if (res.ok) {
          const json = await res.json();
          if (json.status === 'success' && json.url) {
            // Save both full-resolution master and lightweight thumbnail URL
            const fullUrl = json.url;
            const thumbUrl = json.thumbUrl || json.url;
            uploadedUrls.push(`${fullUrl}|||${thumbUrl}`);
            continue;
          }
        }
      } catch (err) {
        console.warn('API upload failed, falling back to data URL:', err);
      }

      // Local fallback to base64 data URL
      try {
        const base64Url = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(item.file);
        });
        uploadedUrls.push(base64Url);
      } catch (base64Err) {
        console.error('Failed to convert image to base64:', base64Err);
      }
    }

    return uploadedUrls;
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!reviewForm.reviewer_name || !reviewForm.comment) {
      setReviewSubmitError('Please fill in all required fields (Name and Comment).');
      return;
    }
    if (!isCaptchaVerified) {
      setReviewSubmitError('Please complete the verification slider.');
      return;
    }

    const trimmedName = reviewForm.reviewer_name.trim().slice(0, 100);
    const trimmedBusiness = (reviewForm.business_name || '').trim().slice(0, 200);
    const trimmedTitle = (reviewForm.title || 'Product Review').trim().slice(0, 200);
    const trimmedComment = reviewForm.comment.trim().slice(0, 2000);

    if (trimmedName.length < 2) {
      setReviewSubmitError('Name must be at least 2 characters.');
      return;
    }
    if (trimmedComment.length < 10) {
      setReviewSubmitError('Comment must be at least 10 characters.');
      return;
    }

    setReviewSubmitting(true);
    setReviewSubmitError('');
    if (selectedReviewFiles.length > 0) {
      setUploadingReviewImages(true);
    }

    let uploadedImageUrls = [];
    try {
      uploadedImageUrls = await uploadReviewImagesToServer(selectedReviewFiles);
    } catch (uploadErr) {
      console.warn('Error during image upload:', uploadErr);
    } finally {
      setUploadingReviewImages(false);
    }

    const userObj = user || null;
    const isGuest = !userObj;

    const newReview = {
      product_id: product.id,
      reviewer_name: trimmedName,
      business_name: trimmedBusiness || null,
      rating: reviewForm.rating,
      title: trimmedTitle,
      comment: trimmedComment,
      images: uploadedImageUrls,
      verified_buyer: false,
      status: isGuest ? 'pending' : 'approved',
      created_at: new Date().toISOString(),
    };

    if (!isGuest && userObj.id) {
      newReview.user_id = userObj.id;
    }

    try {
      const { supabase, isSupabaseConfigured } = await import('./supabaseClient.js');
      if (isSupabaseConfigured && supabase) {
        let query = supabase
          .from('product_reviews')
          .insert([newReview]);

        if (!isGuest) {
          query = query.select();
        }

        const { data, error: insertError } = await query;

        if (insertError) {
          throw new Error(insertError.message || 'Database insert failed');
        }

        if (!isGuest) {
          if (data && data[0]) {
            setDbReviews(prev => [data[0], ...prev]);
          } else {
            setDbReviews(prev => [newReview, ...prev]);
          }
        }
      } else {
        const localStr = localStorage.getItem(`weave365_local_product_reviews_${product.id}`);
        const localReviews = localStr ? JSON.parse(localStr) : [];
        const addedReview = { id: `local-${Date.now()}`, ...newReview };
        const updatedLocal = [addedReview, ...localReviews];
        localStorage.setItem(`weave365_local_product_reviews_${product.id}`, JSON.stringify(updatedLocal));
        setDbReviews(prev => [addedReview, ...prev]);
      }

      // Cleanup preview URLs
      selectedReviewFiles.forEach(item => {
        if (item.previewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(item.previewUrl);
        }
      });
      setSelectedReviewFiles([]);

      setReviewSubmitSuccess(true);
      setReviewForm({
        reviewer_name: userObj?.user_metadata?.full_name || '',
        business_name: userObj?.user_metadata?.business_name || '',
        rating: 5,
        title: '',
        comment: '',
      });
      setIsCaptchaVerified(false);
      setIsCaptchaReset(true);
      setTimeout(() => setIsCaptchaReset(false), 200);

      setTimeout(() => {
        setReviewSubmitSuccess(false);
        setShowReviewForm(false);
      }, 3000);

    } catch (err) {
      console.error('Error submitting product review:', err);
      setReviewSubmitError(err.message || 'Failed to submit review. Please try again.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  // Dynamic Tab Title, Meta Description & Canonical Link SEO injection for Product Detail page
  usePageSeo({
    title: product.metaTitle || product.title || `${storeConfig.name} Product`,
    description: product.metaDescription || product.summary || product.description || `View ${product.metaTitle || product.title} in the ${storeConfig.name} wholesale catalogue.`,
    canonical: product.id ? `${siteUrl}/${getProductCategorySlug(product.id, product.category)}/${encodeURIComponent(product.id)}` : undefined
  });

  const handleRestrictedAction = useCallback((actionName, actionFn) => {
    if (!priceAccess?.isLoggedIn) {
      setToastMessage(`Only logged in users can ${actionName.toLowerCase()}`);
      setTimeout(() => setToastMessage(''), 3500);
      return;
    }
    if (isLocked) {
      setToastMessage('Account locked: Contact support to continue');
      setTimeout(() => setToastMessage(''), 3500);
      return;
    }
    if (isProfileIncomplete) {
      setToastMessage('Complete profile to use this feature');
      setTimeout(() => setToastMessage(''), 3500);
      return;
    }
    actionFn();
  }, [priceAccess?.isLoggedIn, isLocked, isProfileIncomplete]);

  const totalColors = useMemo(
    () => product.totalColors ?? (product.variants.length > 1 ? product.variants.length : Math.max(1, Math.min(product.images.length, 4))),
    [product.images.length, product.variants.length, product.totalColors],
  );
  const singleWeight = useMemo(() => Number(product.weight || 1), [product.weight]);
  const catalogWeight = useMemo(() => singleWeight * totalColors, [totalColors, singleWeight]);
  const variant = useMemo(
    () => product.variants.find((item) => item.code === variantCode) || product.variants[0],
    [product.variants, variantCode],
  );
  const { currentCountry, exchangeRates, shippingPartners } = useCountryCurrency();
  const dispatchTimeDisplay = useMemo(
    () =>
      formatDeliveryTimelineText(
        product.dispatchTime || product.raw?.Dispatch || product.raw?.dispatch,
        '4\u20135 business days'
      ),
    [product.dispatchTime, product.raw]
  );
  const internationalTransitDisplay = useMemo(
    () =>
      resolveInternationalTransitEstimate({
        shippingPartners,
        currentCountry,
        weightKg: singleWeight,
      }),
    [shippingPartners, currentCountry, singleWeight]
  );
  const wholesalePrice = Number(variant?.prices?.mrp || variant?.prices?.offer || 0);
  const resellerPrice = Number(variant?.prices?.b2r || variant?.prices?.single || wholesalePrice);

  const localizedWholesale = useMemo(() => {
    return getLocalizedPrice(wholesalePrice, currentCountry, exchangeRates);
  }, [wholesalePrice, currentCountry, exchangeRates]);

  const localizedReseller = useMemo(() => {
    return getLocalizedPrice(resellerPrice, currentCountry, exchangeRates);
  }, [resellerPrice, currentCountry, exchangeRates]);

  const localizedSetPrice = useMemo(() => {
    const currency = localizedWholesale.currency || currentCountry?.currency || 'INR';
    const finalPrice = roundCurrency(localizedWholesale.finalPrice * totalColors, currency);
    return {
      ...localizedWholesale,
      basePrice: wholesalePrice * totalColors,
      markedUpBasePrice: roundCurrency(localizedWholesale.markedUpBasePrice * totalColors, 'INR'),
      finalPrice,
      formatted: formatMoney(finalPrice, { currency, currencySymbol: localizedWholesale.currencySymbol }),
    };
  }, [localizedWholesale, wholesalePrice, totalColors, currentCountry]);

  const displayPrice = localizedReseller.finalPrice;
  const canViewPrice = (wholesalePrice > 0 || resellerPrice > 0) && priceAccess?.canViewPrices !== false;
  const setPrice = localizedSetPrice.finalPrice;

  const setSavingsAmount = localizedReseller.finalPrice > localizedWholesale.finalPrice && totalColors > 1
    ? roundCurrency((localizedReseller.finalPrice - localizedWholesale.finalPrice) * totalColors, currentCountry?.currency)
    : 0;

  const setSavingsPercent = resellerPrice > wholesalePrice
    ? Math.round(((resellerPrice - wholesalePrice) / resellerPrice) * 100)
    : 0;

  const pcSetVal = useMemo(() => {
    const rawVal = String(product.pcSet || product.raw?.['Pc / Set'] || '').trim().toLowerCase();
    if (rawVal) return rawVal;

    // Fallback to defaults based on category
    const category = String(product.category || '').trim().toLowerCase();
    if (category === 'saree' || category === 'fabric' || category === 'under 999') {
      return 'pc';
    }
    return 'set';
  }, [product.pcSet, product.raw, product.category]);
  const isSoldAsPc = useMemo(() => pcSetVal === 'pc', [pcSetVal]);
  const isSoldAsBoth = useMemo(() => pcSetVal === 'pc, set' || pcSetVal === 'set, pc', [pcSetVal]);
  const isSoldAsSet = useMemo(() => pcSetVal === 'set', [pcSetVal]);

  const moqUnit = isSoldAsPc ? 'Piece' : 'Set';
  const moqUnitShort = isSoldAsPc ? 'pc' : 'Set';
  const moqUnitPlural = isSoldAsPc ? 'Pieces' : 'Sets';
  const moqMultiplier = isSoldAsPc ? 1 : totalColors;

  const isSaree = isSareeProduct(product);
  const isUnder999 = String(product.category || '').toLowerCase() === 'under 999';
  const longDescriptionSections = useMemo(() => {
    const sections = [

      {
        id: 'fabric',
        label: 'Fabric Details',
        content: `Crafted from premium ${product.fabric || 'silk'} (${product.purity || 'Faux'} purity grade) chosen for its luxurious texture, durability, and classic weight.`
      },
      {
        id: 'weave',
        label: 'Weaving Technique',
        content: `Meticulously woven using the traditional ${product.weave || 'weaving'} process in Varanasi. This time-honored technique ensures optimal structural integrity and design definition.`
      },
      {
        id: 'zari',
        label: 'Zari Details',
        content: `Adorned with intricate ${product.work || 'zari'} motifs in a beautiful ${product.pattern || 'designer'} pattern, offering a classic metallic luster and premium feel.`
      },
      {
        id: 'blouse',
        label: 'Blouse Information',
        content: isSaree
          ? 'Includes a matching uncut blouse piece (total saree length 6.3m including blouse).'
          : 'Includes matching salwar/bottom and dupatta cut piece fabric set matching the design motif.'
      },
      {
        id: 'occasion',
        label: 'Occasion Suitability',
        content: `Ideally suited for ${product.occasion || 'weddings, festivals,'} and formal ceremonies, aligning with traditional and contemporary ${product.style || 'timeless'} design aesthetics.`
      },
      {
        id: 'wholesale',
        label: 'Wholesale & B2B Options',
        content: `Weave 365 offers complete boutique support, certified artisan direct pricing, global customs documentation, and seamless bulk ordering services.`
      },
      {
        id: 'moq',
        label: 'Minimum Order Quantity',
        content: priceAccess?.priceGroup === 'wholesale'
          ? `This product has a minimum order requirement of just 1 ${moqUnit}. Boutiques can order single sample packages with guaranteed quality.`
          : (isSoldAsBoth
            ? 'Highly flexible MOQ options. You can purchase this design as individual selected pieces or save more by ordering full color matching sets.'
            : `This product has a low minimum order requirement of just 1 ${moqUnit}. Boutiques can order single sample packages with guaranteed quality.`)
      },
      {
        id: 'care',
        label: 'Care Instructions',
        content: `Dry clean only is highly recommended to preserve the metallic luster of the zari motifs, structural density of the fabric, and original color vibrance.`
      },
      {
        id: 'shipping',
        label: 'Shipping & Delivery',
        content: 'Expedited worldwide air cargo shipping. Direct customs clearances and documentation are handled by our export division, providing fast delivery timelines to our global buyers in the USA, UK, UAE, Canada, and Europe.'
      }
    ];
    if (isUnder999) {
      return sections.filter(sec => sec.id !== 'moq');
    }
    return sections;
  }, [product, totalColors, isSoldAsBoth, moqUnit, isSaree, priceAccess]);

  const colorOptions = useMemo(() => {
    if (product.colorOptions?.length) return product.colorOptions;

    const seen = new Set();
    return product.variants.reduce((acc, item) => {
      if (item.color || item.image) {
        const key = `${item.color}|${item.image}`;
        if (!seen.has(key)) {
          seen.add(key);
          acc.push({
            name: item.color,
            image: item.image,
          });
        }
      }
      return acc;
    }, []);
  }, [product.colorOptions, product.variants]);

  // Handle color/variant query parameter initialization on page load
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlColor = params.get('color');
    const urlVariant = params.get('variant');

    if (urlVariant) {
      const matchingVariant = product.variants?.find(
        (v) => String(v.code).toLowerCase() === urlVariant.toLowerCase()
      );
      if (matchingVariant) {
        setVariantCode(matchingVariant.code);
        if (matchingVariant.color) {
          setSelectedColorName(matchingVariant.color);
        }
        if (matchingVariant.image) {
          setSelectedImage(matchingVariant.image);
        }
        return;
      }
    }

    if (urlColor) {
      const matchingColorOpt = colorOptions.find(
        (c) => String(c.name).toLowerCase() === urlColor.toLowerCase()
      );
      const matchingVariant = product.variants?.find(
        (v) => String(v.color).toLowerCase() === urlColor.toLowerCase()
      );
      if (matchingColorOpt || matchingVariant) {
        const targetColor = matchingColorOpt?.name || matchingVariant?.color;
        setSelectedColorName(targetColor);
        const targetImage = matchingColorOpt?.image || matchingVariant?.image;
        if (targetImage) {
          setSelectedImage(targetImage);
        }
        const targetCode = matchingVariant?.code || product.variants?.find(v => v.color === targetColor)?.code;
        if (targetCode) {
          setVariantCode(targetCode);
        }
      }
    }
  }, [product.id, colorOptions, product.variants]);
  const productStatusTags = useMemo(() => {
    let tags = (product.statusTags || []).map((tag) => {
      if (tag && tag.key === 'new-arrivals') {
        return { key: 'new-arrival', label: 'New Arrival' };
      }
      return tag;
    });

    if (product.isNew && !tags.some((t) => t.key === 'new-arrival')) {
      tags = [{ key: 'new-arrival', label: 'New Arrival' }, ...tags];
    }

    const isUnder999 = String(product.category || '').toLowerCase() === 'under 999';
    const inventoryStockKeys = new Set(['out-of-stock', 'ready-stock', 'pre-order', 'back-soon']);
    return tags.filter((tag) => {
      if (tag.key === 'bestseller') return false;
      if (inventoryStockKeys.has(tag.key)) return false;
      if (tag.key === 'low-moq' && isUnder999) return false;
      if (!canViewPrice && tag.key === 'low-moq') return false;
      if (tag.key === 'low-moq' && priceAccess?.priceGroup === 'reseller' && priceAccess?.canViewPrices) return false;
      return true;
    });
  }, [product.statusTags, product.isNew, canViewPrice, priceAccess, product.category]);
  const related = useMemo(() => {
    let others = products.filter((item) => item.id !== product.id && item.category === product.category && !item.isArchived);

    // Fall back to all products if the same-category list is too small (e.g. less than 5)
    if (others.length < 5) {
      others = products.filter((item) => item.id !== product.id && !item.isArchived);
    }

    const productPattern = product.pattern?.trim().toLowerCase();
    const productFabric = product.fabric?.trim().toLowerCase();

    // Tier 1: both pattern AND fabric match
    const bothMatch = others.filter((item) => {
      const samePattern = productPattern && item.pattern?.trim().toLowerCase() === productPattern;
      const sameFabric = productFabric && item.fabric?.trim().toLowerCase() === productFabric;
      return samePattern && sameFabric;
    });
    if (bothMatch.length >= 3) return bothMatch.slice(0, 5);

    // Tier 2: either pattern OR fabric match
    const eitherMatch = others.filter((item) => {
      const samePattern = productPattern && item.pattern?.trim().toLowerCase() === productPattern;
      const sameFabric = productFabric && item.fabric?.trim().toLowerCase() === productFabric;
      return samePattern || sameFabric;
    });
    if (eitherMatch.length >= 3) return eitherMatch.slice(0, 5);

    // Tier 3: fallback — any other products
    return others.slice(0, 5);
  }, [product.id, product.pattern, product.fabric, product.category, products]);
  const recommendationItems = useMemo(
    () =>
      related.length
        ? related
        : expandedProductCards([product]).slice(1, 6).map((item) => ({
          ...item.product,
          images: [item.image, ...item.product.images],
        })),
    [product, related],
  );


  const explorationData = useMemo(() => {
    const currentFabric = (product.fabric || '').trim();
    const currentCategory = (product.category || 'Saree').trim();

    // 1. Gather all unique fabrics & categories from all loaded products
    const allFabrics = new Set();
    const allCategories = new Set();

    products.forEach(p => {
      if (p.fabric) allFabrics.add(p.fabric.trim());
      if (p.category) allCategories.add(p.category.trim());
    });

    // 2. Generate related collections
    const collectionsList = [];

    // Add current category collections
    if (currentFabric) {
      collectionsList.push({
        label: `${currentFabric} ${currentCategory}s`,
        url: `catalog?category=${encodeURIComponent(currentCategory)}&fabric=${encodeURIComponent(currentFabric)}`
      });
    }

    // Add some premium standard SEO collections
    if (currentCategory === 'Saree') {
      collectionsList.push(
        { label: 'Bridal Banarasi Sarees', url: 'catalog?category=Saree&fabric=Katan Silk' },
        { label: 'Organza Banarasi Sarees', url: 'catalog?category=Saree&fabric=Organza' },
        { label: 'Meenakari Silk Sarees', url: 'catalog?category=Saree&fabric=Katan Silk' },
        { label: 'Soft Silk Sarees', url: 'catalog?category=Saree&fabric=Soft Silk' },
        { label: 'Katan Silk Sarees', url: 'catalog?category=Saree&fabric=Katan Silk' }
      );
    } else if (currentCategory === 'Suit') {
      collectionsList.push(
        { label: 'Banarasi Suits', url: 'catalog?category=Suit' },
        { label: 'Katan Silk Suits', url: 'catalog?category=Suit&fabric=Katan Silk' },
        { label: 'Organza Banarasi Suits', url: 'catalog?category=Suit&fabric=Organza' },
        { label: 'Georgette Suits', url: 'catalog?category=Suit&fabric=Georgette' }
      );
    } else {
      collectionsList.push(
        { label: 'Banarasi Dupattas', url: 'catalog?category=Dupatta' },
        { label: 'Katan Silk Collection', url: 'catalog?fabric=Katan Silk' },
        { label: 'Organza Collections', url: 'catalog?fabric=Organza' }
      );
    }

    // Filter out duplicate labels
    const uniqueCollections = [];
    const seenLabels = new Set();

    collectionsList.forEach(item => {
      if (!seenLabels.has(item.label.toLowerCase())) {
        seenLabels.add(item.label.toLowerCase());
        uniqueCollections.push(item);
      }
    });

    // 3. Similar fabrics
    const fabricList = [];
    const mainFabrics = ['Katan Silk', 'Organza', 'Georgette', 'Chiniya Silk', 'Tissue Silk', 'Soft Silk'];
    const seenFabrics = new Set();

    // Add current fabric first
    if (currentFabric) {
      fabricList.push({
        label: `${currentFabric}`,
        url: `catalog?fabric=${encodeURIComponent(currentFabric)}`,
        isCurrent: true
      });
      seenFabrics.add(currentFabric.toLowerCase());
    }

    // Add other premium fabrics
    mainFabrics.forEach(fab => {
      if (fab !== currentFabric && allFabrics.has(fab) && !seenFabrics.has(fab.toLowerCase())) {
        fabricList.push({
          label: fab,
          url: `catalog?fabric=${encodeURIComponent(fab)}`,
          isCurrent: false
        });
        seenFabrics.add(fab.toLowerCase());
      }
    });

    // Fallback to whatever fabrics exist in data if none of mainFabrics match
    if (fabricList.length < 3) {
      Array.from(allFabrics).forEach(fab => {
        if (fab !== currentFabric && !seenFabrics.has(fab.toLowerCase()) && fabricList.length < 5) {
          fabricList.push({
            label: fab,
            url: `catalog?fabric=${encodeURIComponent(fab)}`,
            isCurrent: false
          });
          seenFabrics.add(fab.toLowerCase());
        }
      });
    }

    return {
      collections: uniqueCollections.slice(0, 5),
      fabrics: fabricList.slice(0, 5)
    };
  }, [product, products]);

  const galleryStyle = useMemo(
    () => (galleryHeight ? { '--gallery-height': `${galleryHeight}px` } : undefined),
    [galleryHeight],
  );

  const [showSellPanel, setShowSellPanel] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const sheetRef = useRef(null);
  const popoverWrapperRef = useRef(null);

  const handleClosePanel = useCallback(() => {
    setIsClosing(true);
    setTimeout(() => {
      setShowSellPanel(false);
      setIsClosing(false);
    }, 180);
  }, []);

  useEffect(() => {
    if (!showSellPanel) return;
    const handleClickOutside = (e) => {
      if (popoverWrapperRef.current && !popoverWrapperRef.current.contains(e.target)) {
        handleClosePanel();
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') handleClosePanel();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showSellPanel, handleClosePanel]);

  const getUnitInrPrice = useCallback(
    (targetVariant) =>
      Number(
        targetVariant?.prices?.wholesale ||
          targetVariant?.prices?.b2b ||
          targetVariant?.prices?.b2r ||
          targetVariant?.prices?.single ||
          targetVariant?.prices?.reseller ||
          targetVariant?.prices?.mrp ||
          targetVariant?.prices?.offer ||
          product?.price ||
          0
      ),
    [product?.price]
  );

  // Fire GA4 view_item once per product load (never re-fires on color swatch changes)
  const viewItemTrackedRef = useRef('');
  useEffect(() => {
    const productKey = String(product?.sku || product?.id || '');
    if (!productKey || viewItemTrackedRef.current === productKey) return;
    viewItemTrackedRef.current = productKey;
    const itemVariant = variant || product?.variants?.[0] || null;
    const unitPrice = getUnitInrPrice(itemVariant);
    const colorLabel =
      selectedColorName ||
      itemVariant?.color ||
      product?.colorOptions?.[0]?.name ||
      undefined;
    trackViewItem({
      currency: 'INR',
      value: unitPrice,
      items: [
        {
          item_id: String(itemVariant?.code || product?.sku || product?.id || ''),
          item_name: product?.title || '',
          item_category: product?.category || undefined,
          item_variant: colorLabel || undefined,
          price: unitPrice,
          quantity: 1,
        },
      ],
    });
  }, [product, variant, selectedColorName, getUnitInrPrice]);

  function handleBuyNow() {
    if (product.isOutOfStock) return;
    const colorToUse = selectedColorName || variant?.color || product.colorOptions?.[0]?.name || product.variants?.[0]?.color || 'Standard';
    if (colorToUse) {
      addToCart(product, variant, 1, { colorName: colorToUse });
    } else {
      addToCart(product, variant, 1);
    }
    const unitPrice = getUnitInrPrice(variant);
    trackAddToCart({
      currency: 'INR',
      value: unitPrice,
      items: [
        {
          item_id: String(variant?.code || product?.sku || product?.id || ''),
          item_name: product?.title || '',
          item_category: product?.category || undefined,
          item_variant: colorToUse || undefined,
          price: unitPrice,
          quantity: 1,
        },
      ],
    });
  }

  const handleVariationAddToCart = useCallback(
    (selections) => {
      const selectedRows = (selections || []).filter(
        (selection) => selection?.variant && Number(selection.quantity) > 0
      );
      if (!selectedRows.length) return;

      addCartSelections(product, selectedRows);
      setVariationDrawerOpen(false);

      const gaItems = selectedRows.map((selection) => {
        const itemPrice = getUnitInrPrice(selection.variant);
        const qty = Number(selection.quantity) || 1;
        const colorLabel =
          selection.colorName ||
          selection.variant?.color ||
          selectedColorName ||
          product.colorOptions?.[0]?.name ||
          undefined;
        return {
          item_id: String(selection.variant?.code || product?.sku || product?.id || ''),
          item_name: product?.title || '',
          item_category: product?.category || undefined,
          item_variant: colorLabel || undefined,
          price: itemPrice,
          quantity: qty,
        };
      });
      const totalAddedQty = gaItems.reduce((sum, item) => sum + item.quantity, 0);
      const totalValue = gaItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

      trackAddToCart({
        currency: 'INR',
        value: totalValue,
        items: gaItems,
      });

      setCartToast({ count: totalAddedQty });
      if (cartToastTimerRef.current) clearTimeout(cartToastTimerRef.current);
      cartToastTimerRef.current = setTimeout(() => {
        setCartToast(null);
      }, 6000);
    },
    [addCartSelections, getUnitInrPrice, product, selectedColorName]
  );

  const downloadImagesAsZip = useCallback(async () => {
    const userId = priceAccess?.userId;
    const productId = product.id;
    if (!priceAccess?.isLoggedIn || !userId) {
      setToastMessage('Only logged in users can download catalogue photos');
      setTimeout(() => setToastMessage(''), 3500);
      return;
    }

    if (isLocked) {
      setToastMessage('Account locked: Contact support to download photos');
      setTimeout(() => setToastMessage(''), 3500);
      return;
    }

    if (isProfileIncomplete) {
      setToastMessage('Complete profile to download photos');
      setTimeout(() => setToastMessage(''), 3500);
      return;
    }

    if (isCustomer) {
      setToastMessage('A Business account is required to download catalogue photos.');
      setTimeout(() => setToastMessage(''), 3500);
      return;
    }

    const todayStr = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
    const localKey = `weave365_dl_${userId}_${productId}_${todayStr}`;

    // 1. Fast client-side localStorage check
    if (localStorage.getItem(localKey)) {
      setToastMessage('Limit reached: 1 download per product per day');
      setTimeout(() => setToastMessage(''), 4000);
      return;
    }

    try {
      setIsDownloading(true);

      // 2. Try Database Insert FIRST to act as a lock
      const { supabase, isSupabaseConfigured } = await import('./supabaseClient.js');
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
            setToastMessage('Daily limit reached: Maximum 10 catalogue downloads per 24 hours');
            setTimeout(() => setToastMessage(''), 4000);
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
          localStorage.setItem(localKey, 'true'); // Sync local storage
          setToastMessage(limitMsg);
          setTimeout(() => setToastMessage(''), 4000);
          return; // Finally block will set isDownloading(false)
        }
      }

      // 3. Proceed with actual download
      const [{ default: JSZip }, fileSaverModule] = await Promise.all([
        import('jszip'),
        import('file-saver'),
      ]);
      const saveAs = fileSaverModule?.saveAs || fileSaverModule?.default || fileSaverModule;
      const zip = new JSZip();

      // Construct and add the product details text file
      const isSaree = isSareeProduct(product);
      const isUnder999 = String(product.category || '').toLowerCase() === 'under 999';
      const lengthText = isSaree ? '6.3m (including 85cm Blouse)' : (product.length || 'Standard');

      const isWholesaler = priceAccess?.priceGroup === 'wholesale';
      const shippingLine = isWholesaler ? 'Included: GST (Free Shipping in India)' : 'Included: Free Shipping in India (Including GST)';
      let priceText = 'On request';
      if (displayPrice != null && displayPrice > 0) {
        if (isWholesaler && totalColors > 1 && !isSoldAsPc && !isUnder999) {
          priceText = `${localizedSetPrice.formatted} /Set (${localizedWholesale.formatted} /pc)`;
        } else {
          priceText = `${localizedReseller.formatted} /pc`;
        }
      }

      const detailsLines = [
        `Code: ${variant?.code || 'N/A'}`,
        `Price: ${priceText}`,
        shippingLine,
        '',
        `${product.title}`,
        '',
        `Description:`,
        product.description || 'No description available.',
        '',
        `Specifications:`,
        `- Color:`,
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
                console.warn(`Proxy fetch failed for image ${index + 1}, trying direct:`, proxyErr);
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

      // 4. Log download locally
      localStorage.setItem(localKey, 'true');
      setToastMessage('Catalogue downloaded successfully');
      setTimeout(() => setToastMessage(''), 3000);
    } catch (error) {
      console.error('Error downloading images:', error);
      alert('Failed to download images. They might be hosted on a server that restricts direct downloads.');
    } finally {
      setIsDownloading(false);
    }
  }, [product.id, product.images, product.title, priceAccess, variant, displayPrice, totalColors, isSoldAsPc]);

  const shareProductPage = useCallback(async () => {
    let shareUrl = typeof window !== 'undefined' ? window.location.href : `${siteUrl}/${getProductCategorySlug(product.id, product.category)}/${product.id}`;
    if (typeof window !== 'undefined') {
      const refCode = getOwnAffiliateCode() || getStoredReferralCode();
      if (refCode) {
        try {
          const urlObj = new URL(shareUrl);
          if (!urlObj.searchParams.has('ref') && !urlObj.searchParams.has('influencer') && !urlObj.searchParams.has('affiliate')) {
            urlObj.searchParams.set('ref', refCode);
            shareUrl = urlObj.toString();
          }
        } catch (e) {
          console.error('[Share] Invalid share URL format:', e);
        }
      }
    }
    const shareText = `Check out ${product.title} on Weave 365`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: product.title,
          text: shareText,
          url: shareUrl,
        });
      } catch (error) {
        console.error('Error sharing:', error);
      }
    } else {
      try {
        await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
        alert('Product link copied to clipboard!');
      } catch (err) {
        alert('Sharing is not supported on this device.');
      }
    }
  }, [product.id, product.title, product.category]);

  const [prevProduct, setPrevProduct] = useState(product);
  if (product !== prevProduct) {
    setPrevProduct(product);
    if (product?.id !== prevProduct?.id) {
      setSelectedImage(product.images[0]);
      setSelectedColorName(product.colorOptions?.[0]?.name || product.variants[0]?.color || '');
      setVariantCode(product.variants[0]?.code);
      setVariationDrawerOpen(false);
    } else if (selectedImage && !product.images.includes(selectedImage)) {
      setSelectedImage(product.images[0]);
    }
  }

  useEffect(() => {
    // Gallery height matching is desktop-only (>1024px) where vertical-thumbs is scrollable alongside the main image
    if (typeof window === 'undefined' || window.innerWidth <= 1024) return undefined;
    const mainImageElement = mainImageRef.current;
    if (!mainImageElement || typeof ResizeObserver === 'undefined') return undefined;

    const syncGalleryHeight = (height) => {
      const nextHeight = Math.round(height);
      setGalleryHeight((currentHeight) => (currentHeight === nextHeight ? currentHeight : nextHeight));
    };

    // Defer measurement to avoid synchronous reflow during initial hydration
    const timer = setTimeout(() => {
      if (mainImageElement) syncGalleryHeight(mainImageElement.getBoundingClientRect().height);
    }, 150);

    const observer = new ResizeObserver((entries) => {
      const [entry] = entries;
      if (entry) {
        syncGalleryHeight(entry.contentRect.height);
      }
    });

    observer.observe(mainImageElement);

    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [product.id]);

  const handleVariantChange = useCallback((nextVariantCode) => {
    setVariantCode(nextVariantCode);
    const nextVariant = product.variants.find((item) => item.code === nextVariantCode);
    if (!nextVariant) return;

    if (nextVariant.color) {
      setSelectedColorName(nextVariant.color);
    }
    if (nextVariant.image) {
      setSelectedImage(nextVariant.image);
    }
  }, [product.variants]);

  const handleColorChange = useCallback((nextColorName) => {
    setSelectedColorName(nextColorName);
    const nextColor = colorOptions.find((item) => item.name === nextColorName);
    if (nextColor?.image) {
      setSelectedImage(nextColor.image);
    }

    const hasSubVariants = product.variants.some((v) => v.code && v.code.includes('-'));
    const matchingVariant = product.variants.find((item) => {
      if (hasSubVariants && item.code && !item.code.includes('-')) return false;
      return item.color === nextColorName;
    }) || product.variants.find((item) => item.color === nextColorName);

    if (matchingVariant?.code) {
      setVariantCode(matchingVariant.code);
    }

    updateUrlForColor(nextColorName, matchingVariant?.code);
  }, [colorOptions, product.variants, updateUrlForColor]);

  const handleImageChange = useCallback((nextImage) => {
    setSelectedImage(nextImage);

    const matchingColor = colorOptions.find((item) => item.image === nextImage);
    const matchingVariant = product.variants.find((item) => item.image === nextImage)
      || product.variants.find((item) => matchingColor?.name && item.color === matchingColor.name);

    if (matchingVariant?.code) {
      setVariantCode(matchingVariant.code);
    }

    if (!matchingVariant && product.variants[0]?.code) {
      setVariantCode(product.variants[0].code);
    }

    const nextColorName = matchingVariant?.color || matchingColor?.name || product.colorOptions?.[0]?.name || product.variants[0]?.color;
    if (nextColorName) {
      setSelectedColorName(nextColorName);
      updateUrlForColor(nextColorName, matchingVariant?.code);
    }
  }, [colorOptions, product.colorOptions, product.variants, updateUrlForColor]);

  const thumbsRef = useRef(null);
  const isDraggingThumbs = useRef(false);
  const dragStartX = useRef(0);
  const scrollStartX = useRef(0);
  const hasDraggedThumbs = useRef(false);
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);

  // Auto-scroll active thumbnail into view smoothly within thumbnail container
  useEffect(() => {
    if (!thumbsRef.current) return;
    const timer = setTimeout(() => {
      const container = thumbsRef.current;
      if (!container) return;
      const activeThumb = container.querySelector('button.active');
      if (activeThumb) {
        const scrollLeft = activeThumb.offsetLeft - (container.clientWidth / 2) + (activeThumb.offsetWidth / 2);
        const scrollTop = activeThumb.offsetTop - (container.clientHeight / 2) + (activeThumb.offsetHeight / 2);
        container.scrollTo({
          left: scrollLeft,
          top: scrollTop,
          behavior: 'smooth',
        });
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [selectedImage]);

  const goToNextImage = useCallback(() => {
    if (!product.images || product.images.length <= 1) return;
    const currentIndex = product.images.indexOf(selectedImage);
    const nextIdx = currentIndex === -1 ? 0 : (currentIndex + 1) % product.images.length;
    handleImageChange(product.images[nextIdx]);
  }, [product.images, selectedImage, handleImageChange]);

  const goToPrevImage = useCallback(() => {
    if (!product.images || product.images.length <= 1) return;
    const currentIndex = product.images.indexOf(selectedImage);
    const prevIdx = currentIndex === -1 ? 0 : (currentIndex - 1 + product.images.length) % product.images.length;
    handleImageChange(product.images[prevIdx]);
  }, [product.images, selectedImage, handleImageChange]);

  // Mouse drag-to-scroll for horizontal thumbnail rail
  const handleThumbsMouseDown = (e) => {
    if (!thumbsRef.current) return;
    isDraggingThumbs.current = true;
    hasDraggedThumbs.current = false;
    dragStartX.current = e.pageX - thumbsRef.current.offsetLeft;
    scrollStartX.current = thumbsRef.current.scrollLeft;
  };

  const handleThumbsMouseMove = (e) => {
    if (!isDraggingThumbs.current || !thumbsRef.current) return;
    const x = e.pageX - thumbsRef.current.offsetLeft;
    const walk = x - dragStartX.current;
    if (Math.abs(walk) > 5) {
      hasDraggedThumbs.current = true;
    }
    thumbsRef.current.scrollLeft = scrollStartX.current - walk;
  };

  const handleThumbsMouseUp = () => {
    isDraggingThumbs.current = false;
  };

  // Touch swipe handlers on the main image
  const handleMainTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleMainTouchEnd = (e) => {
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    const deltaY = e.changedTouches[0].clientY - touchStartY.current;
    if (Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY) * 1.3) {
      if (deltaX < 0) {
        goToNextImage();
      } else {
        goToPrevImage();
      }
    }
  };

  const breadcrumbItems = [
    { name: 'Home', url: '/', route: 'home' },
    { name: 'Catalogue', url: '/catalogue', route: 'catalogue', routeOptions: { category: 'All', fabric: 'All', weave: 'All', search: '' } },
    ...(product.category ? [{ name: product.category, url: `/${getCategorySlug(product.category)}`, route: getCategorySlug(product.category), routeOptions: { category: product.category, fabric: 'All', weave: 'All', search: '' } }] : []),
    { name: product.title }
  ];

  return (
    <>
      <section className="product-view">
        <Breadcrumb items={breadcrumbItems} navigate={navigate} />

        <div className="product-hero-grid">
          <div className="product-media">
            <div
              className="catalog-main-image"
              ref={mainImageRef}
              onContextMenu={(e) => e.preventDefault()}
              onTouchStart={handleMainTouchStart}
              onTouchEnd={handleMainTouchEnd}
            >
              {selectedImage && (selectedImage.startsWith('https://www.youtube.com/embed') || selectedImage.startsWith('https://www.youtube-nocookie.com/embed')) ? (
                <div className="video-container">
                  <iframe
                    src={`${selectedImage}${selectedImage.includes('?') ? '&' : '?'}autoplay=1&mute=1&rel=0&modestbranding=1`}
                    title="Product Video"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    loading="lazy"
                  ></iframe>
                </div>
              ) : (
                <>
                  <img
                    src={getOptimizedImageUrl(selectedImage || product.images[0], 'card') || fallbackProductImage}
                    srcSet={getImageSrcSet(selectedImage || product.images[0], ['card', 'listing', 'detail'])}
                    sizes="(max-width: 640px) 100vw, 600px"
                    alt={product.title}
                    loading="eager"
                    fetchPriority="high"
                    decoding="sync"
                    width={600}
                    height={800}
                    draggable={false}
                    data-protect-image="true"
                    onContextMenu={(e) => e.preventDefault()}
                    onError={(e) => {
                      const raw = getOriginalImageUrl(selectedImage || product.images[0]);
                      if (e.target.src !== raw && raw) {
                        e.target.removeAttribute('srcset');
                        e.target.src = raw;
                      } else {
                        e.target.style.opacity = '0';
                      }
                    }}
                  />
                  {product.images && product.images.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="main-image-nav-btn prev"
                        aria-label="Previous image"
                        onClick={(e) => {
                          e.stopPropagation();
                          goToPrevImage();
                        }}
                      >
                        <ChevronLeft size={20} />
                      </button>
                      <button
                        type="button"
                        className="main-image-nav-btn next"
                        aria-label="Next image"
                        onClick={(e) => {
                          e.stopPropagation();
                          goToNextImage();
                        }}
                      >
                        <ChevronRight size={20} />
                      </button>
                      <div className="main-image-counter">
                        {Math.max(1, product.images.indexOf(selectedImage) + 1)} / {product.images.length}
                      </div>
                    </>
                  )}
                  <button type="button" className="zoom-button" aria-label="View larger image" onClick={() => setZoomImage(selectedImage || product.images[0] || fallbackProductImage)}>
                    <ZoomIn size={18} />
                  </button>
                </>
              )}
            </div>

            <div
              className="vertical-thumbs"
              ref={thumbsRef}
              style={galleryStyle}
              onContextMenu={(e) => e.preventDefault()}
              onMouseEnter={() => setHeroLoaded(true)}
              onTouchStart={() => setHeroLoaded(true)}
              onMouseDown={handleThumbsMouseDown}
              onMouseMove={handleThumbsMouseMove}
              onMouseUp={handleThumbsMouseUp}
              onMouseLeave={handleThumbsMouseUp}
            >
              {product.images.map((image, index) => (
                <button type="button"
                  key={image}
                  className={selectedImage === image ? 'active' : ''}
                  onClick={() => {
                    if (hasDraggedThumbs.current) return;
                    handleImageChange(image);
                  }}
                >
                  <img
                    src={
                      selectedImage === image
                        ? (getOptimizedImageUrl(image, 'card') || fallbackProductImage)
                        : (index < 5 || (mounted && heroLoaded))
                        ? (getOptimizedImageUrl(image, 'thumbnail') || fallbackProductImage)
                        : 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 85"%3E%3C/svg%3E'
                    }
                    alt={`${product.title} view ${index + 1}`}
                    loading="lazy"
                    decoding="async"
                    fetchPriority="low"
                    width={64}
                    height={85}
                    draggable={false}
                    data-protect-image="true"
                    onContextMenu={(e) => e.preventDefault()}
                    onError={(e) => {
                      const raw = getOriginalImageUrl(image);
                      if (e.target.src !== raw && raw) {
                        e.target.src = raw;
                      } else {
                        e.target.style.opacity = '0';
                      }
                    }}
                  />
                </button>
              ))}
              {product.video && (
                <button type="button"
                  className={selectedImage === product.video ? 'active video-thumb' : 'video-thumb'}
                  onClick={() => {
                    if (hasDraggedThumbs.current) return;
                    setSelectedImage(product.video);
                  }}
                >
                  <div className="video-thumb-container">
                    <img
                      src={`https://img.youtube.com/vi/${product.video.split('/').pop().split('?')[0]}/mqdefault.jpg`}
                      alt="Product Video Thumbnail"
                      loading="lazy"
                      width={64}
                      height={85}
                    />
                    <div className="play-overlay">
                      <svg viewBox="0 0 24 24" width="24" height="24" fill="white">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </div>
                  </div>
                </button>
              )}
            </div>

            <div className="product-specs-panel">
              <div className="specs-grid">
                {[
                  ['Style', product.style],
                  ['Occasion', product.occasion],
                  ['Fabric', product.fabric],
                  ['Fabric Top', product.fabricTop],
                  ['Fabric Bottom', product.fabricBottom],
                  ['Fabric Dupatta', product.fabricDupatta],
                  ['Work', product.work],
                  ['Pattern', product.pattern],
                  ['Weave', product.weave],
                  ['Purity', product.purity],
                  ['Type', product.type],
                  ['Weight per piece', singleWeight ? formatWeight(singleWeight) : null],
                  [isSaree ? 'Saree Length' : 'Length', isSaree ? (product.sareeLength || product.length || '6.3m (incl. 85cm blouse)') : (product.length || null)],
                ].map(([label, value]) => value && (
                  <div key={label} className={`spec-item ${label.toLowerCase().includes('length') ? 'spec-item-span2' : ''}`}>
                    <span className="spec-label">{label}</span>
                    <span className="spec-value">{value}</span>
                  </div>
                ))}
              </div>

              <div className="specs-panel-divider" />

              <div className="specs-sourcing-block">
                <div className="sourcing-head">
                  <Globe size={18} className="sourcing-icon" />
                  <h4>Global B2B Sourcing</h4>
                </div>
                <p className="sourcing-desc">
                  {product.metaDescription || product.summary || "Source bulk Banarasi sarees and suits direct from Varanasi. Weave 365 is a wholesale supplier providing international shipping to the USA, UK, UAE, Canada, Australia and more. Fast WhatsApp ordering is available for India and global B2B orders."}
                </p>
                <div className="sourcing-badges">
                  <span>✓ {product.partner ? 'Artisan Partner' : 'Verified Supplier'}</span>
                  <span>✓ {product.purity && product.purity.toLowerCase() !== 'faux' ? `${product.purity} Quality` : 'Customs Handled'}</span>
                  {String(product.category || '').toLowerCase() !== 'under 999' && (
                    <span>✓ {priceAccess?.priceGroup === 'wholesale' ? `MOQ: 1 ${moqUnit}` : (isSoldAsBoth ? 'Piece & Set MOQ' : `MOQ 1 ${moqUnit}`)}</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <aside className="product-info-panel">
            {productStatusTags.length > 0 && (
              <div className="panel-topline">
                <div className="panel-status-tags">
                  {productStatusTags.map((tag) => (
                    <span key={tag.key} className={`status-badge tag-${tag.key}`}>
                      {tag.label}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <button type="button" className="info-fav" onClick={() => toggleFavorite(product)} aria-label="Save for later">
              <Bookmark size={24} fill={isFavorite ? 'currentColor' : 'none'} />
            </button>
            <h1 className="product-title-serif">{product.title}</h1>
            {/* 
            {product.partner && (
              <div
                className="trusted-partner-card-v2"
                onClick={() => navigate('partner', product.partner)}
                title={`View all products by ${product.partner}`}
                style={{ marginTop: '12px', marginBottom: '12px' }}
              >
                <div className="partner-card-accent-bar" />
                <Award size={18} className="partner-award-icon" />
                <div className="partner-card-info">
                  <span className="partner-label-v2">Weaver Partner</span>
                  <span className="partner-dot">•</span>
                  <span className="partner-name-v2">{product.partner}</span>
                </div>
              </div>
            )} */}

            <div className="product-meta-header">
              <span className="sku-badge">CODE: {variant.code}</span>
              {product.isOutOfStock || product.stockStatusOverride === 'out-of-stock' ? (
                <span className="stock-badge out-of-stock">Out of Stock</span>
              ) : product.isPreOrder || product.stockStatusOverride === 'pre-order' ? (
                <span className="stock-badge pre-order">Pre-Order</span>
              ) : product.isBackSoon || product.stockStatusOverride === 'back-soon' ? (
                <span className="stock-badge back-soon">Back Soon</span>
              ) : (
                <span className="stock-badge ready-stock">Ready to Ship</span>
              )}
            </div>

            <div className="price-moq-row">
              <div className="main-price-wrap">
                {canViewPrice ? (
                  <div className="b2b-pricing-grid">
                    {totalColors > 1 && !isUnder999 ? (
                      <>
                        <div className="b2b-price-card single-piece">
                          <div className="price-card-header">
                            <span className="price-card-tag">Single Piece</span>
                          </div>
                          <div className="price-card-main">
                            {localizedReseller.formatted} <span className="unit">/pc</span>
                          </div>
                          <div className="price-card-sub">MOQ: 1 pc</div>
                        </div>

                        <div className="b2b-price-card wholesale-highlight">
                          <div className="price-card-header">
                            <span className="price-card-tag">Full Set</span>
                            {setSavingsPercent > 0 && (
                              <span className="savings-badge-pill">{setSavingsPercent}% OFF</span>
                            )}
                          </div>
                          <div className="price-card-main">
                            {localizedWholesale.formatted} <span className="unit">/pc</span>
                          </div>
                          <div className="price-card-sub">
                            MOQ: {totalColors} pcs · {localizedSetPrice.formatted}/set
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="b2b-price-card single-piece full-width">
                        <div className="price-card-header">
                          <span className="price-card-tag">Wholesale Price</span>
                          <span className="moq-badge-pill">MOQ: 1 {moqUnit}</span>
                        </div>
                        <div className="price-card-main">
                          {localizedReseller.formatted} <span className="unit">/pc</span>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <button type="button" className="guest-price-notice" onClick={() => navigate ? navigate('signup') : openAuth && openAuth()}>
                    <LockKeyhole size={18} /> {priceNoticeForAccess(priceAccess)}
                  </button>
                )}
              </div>
            </div>

            <div className="product-middle-details">
              <div className="product-logistics-info">
                <div className="tax-shipping-line">
                  <span>GST Included</span>
                  <span className="logistics-sep" aria-hidden="true">·</span>
                  <span>Free Shipping Across India</span>
                </div>
                <div className="delivery-time-info">
                  <span className="delivery-time-label">Dispatch:</span>
                  <span className="delivery-time-value">{dispatchTimeDisplay}</span>
                </div>
                <div className="delivery-time-info transit-time-info">
                  <span className="delivery-time-label">Transit:</span>
                  <span className="delivery-time-value">India 3–5 business days</span>
                  <span className="logistics-sep" aria-hidden="true">|</span>
                  <span className="delivery-time-value">International {internationalTransitDisplay}</span>
                </div>
              </div>

              {colorOptions.length > 0 && (
                <section className="product-variation-card" aria-labelledby="product-variation-heading">
                  <div className="variation-card-head">
                    <div className="variation-header-top">
                      <div className="variation-title-group">
                        <h2 id="product-variation-heading">Color</h2>
                        <span className="color-count-pill">{colorOptions.length} Colors</span>
                      </div>
                      <button type="button" className="view-drawer-link" onClick={() => setVariationDrawerOpen(true)}>
                        <span>View Color Grid</span>
                        <span className="view-drawer-arrow" aria-hidden="true">↗</span>
                      </button>
                    </div>
                    <div className="active-color-name">
                      {selectedColorName || 'Selected'}
                    </div>
                  </div>
                  <div className="color-swatch-row clean-scroll" role="group" aria-label="Available colors">
                    {colorOptions.map((option, index) => {
                      const optionName = option.name || `Color ${index + 1}`;
                      const isSelected = selectedColorName === option.name || selectedImage === option.image;

                      return (
                        <button
                          key={`${optionName}-${option.image || index}`}
                          type="button"
                          className={`swatch-btn ${isSelected ? 'active' : ''}`}
                          onClick={() => handleColorChange(option.name)}
                          aria-label={`Select ${optionName}`}
                          title={optionName}
                        >
                          <img
                            src={getOptimizedImageUrl(option.image, 'thumbnail') || fallbackProductImage}
                            alt={optionName}
                            loading="lazy"
                            decoding="async"
                            fetchPriority="low"
                            width={48}
                            height={48}
                            onError={(e) => {
                              const raw = getOriginalImageUrl(option.image);
                              if (e.target.src !== raw && raw) {
                                e.target.src = raw;
                              } else {
                                e.target.style.opacity = '0';
                              }
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>

            <div className="product-main-actions">
              <div className={`product-primary-cta-row ${showSellPanel && !isClosing ? 'blurred-under-popup' : ''}`}>
                <button
                  type="button"
                  className="product-btn-buy-now"
                  onClick={handleBuyNow}
                  disabled={product.isOutOfStock}
                >
                  <Cube size={18} strokeWidth={2} />
                  <span>Buy Now</span>
                </button>

                <button
                  type="button"
                  className="product-btn-add-cart"
                  onClick={() => setVariationDrawerOpen(true)}
                  disabled={product.isOutOfStock}
                >
                  <ShoppingBag size={18} strokeWidth={2} />
                  <span>Add to Cart</span>
                </button>
              </div>

              <div className="reseller-callout-card">
                <div className={`reseller-callout-copy ${showSellPanel && !isClosing ? 'blurred-under-popup' : ''}`}>
                  <h3 className="reseller-callout-heading">Are you a reseller?</h3>
                  <p className="reseller-callout-text">
                    Add your own profit margin, share our white-label catalogue on social media, and sell to your customers. Download product images and details, or list the products on your own website.
                  </p>
                </div>

                <div className="reseller-callout-actions">
                  <div className={`reseller-sell-wrapper ${showSellPanel ? 'has-popover' : ''}`} ref={popoverWrapperRef}>
                    <button
                      type="button"
                      className={`reseller-sell-btn ${showSellPanel ? 'is-open' : ''}`}
                      onClick={() => {
                        if (showSellPanel) {
                          handleClosePanel();
                        } else {
                          setShowSellPanel(true);
                        }
                      }}
                    >
                      <TrendingUp size={18} strokeWidth={2} />
                      <span>Sell This Product</span>
                    </button>

                    {showSellPanel && (
                      <div className={`product-page-popover sell-popover ${isClosing ? 'closing' : ''}`} ref={sheetRef}>
                        <div className="sheet-header">
                          <span className="sheet-title">Reseller Tools</span>
                          <button type="button" className="sheet-close" onClick={handleClosePanel} aria-label="Close panel">
                            <X size={16} strokeWidth={2.5} />
                          </button>
                        </div>

                        <div className="sheet-list">
                          <button
                            type="button"
                            className="sheet-item reseller-primary"
                            onClick={() => {
                              handleClosePanel();
                              if (!priceAccess?.isLoggedIn) {
                                handleRestrictedAction('share catalogue details', () => setWhatsappShareOpen(true));
                                return;
                              }
                              if (isLocked) {
                                setToastMessage('Account locked: Contact support to share products');
                                setTimeout(() => setToastMessage(''), 3500);
                                return;
                              }
                              if (isProfileIncomplete) {
                                setToastMessage('Complete profile to share products');
                                setTimeout(() => setToastMessage(''), 3500);
                                return;
                              }
                              if (isCustomer) {
                                setToastMessage('A Business account is required to share catalogue products.');
                                setTimeout(() => setToastMessage(''), 3500);
                                return;
                              }
                              setWhatsappShareOpen(true);
                            }}
                          >
                            <div className="item-icon share"><Share2 size={20} /></div>
                            <div className="item-copy">
                              <strong>Share on Social Media</strong>
                              {!priceAccess?.isLoggedIn ? (
                                <span className="item-restricted-hint"><LockKeyhole size={13} style={{ flexShrink: 0 }} /><span className="hint-text">Login required</span></span>
                              ) : isLocked ? (
                                <span className="item-restricted-hint"><LockKeyhole size={13} style={{ flexShrink: 0 }} /><span className="hint-text">Account locked</span></span>
                              ) : isProfileIncomplete ? (
                                <span className="item-restricted-hint"><LockKeyhole size={13} style={{ flexShrink: 0 }} /><span className="hint-text">Complete profile required</span></span>
                              ) : isCustomer ? (
                                <span className="item-restricted-hint"><LockKeyhole size={13} style={{ flexShrink: 0 }} /><span className="hint-text">Business account required</span></span>
                              ) : (
                                <span>Custom margin & unbranded specs</span>
                              )}
                            </div>
                            <ChevronRight size={18} className="item-chevron" />
                          </button>

                          <button
                            type="button"
                            className="sheet-item"
                            onClick={async () => {
                              if (isDownloading) return;
                              handleClosePanel();
                              if (!priceAccess?.isLoggedIn) {
                                handleRestrictedAction('download catalogue photos', downloadImagesAsZip);
                                return;
                              }
                              if (isLocked) {
                                setToastMessage('Account locked: Contact support to download photos');
                                setTimeout(() => setToastMessage(''), 3500);
                                return;
                              }
                              if (isProfileIncomplete) {
                                setToastMessage('Complete profile to download photos');
                                setTimeout(() => setToastMessage(''), 3500);
                                return;
                              }
                              if (isCustomer) {
                                setToastMessage('A Business account is required to download catalogue photos.');
                                setTimeout(() => setToastMessage(''), 3500);
                                return;
                              }
                              handleRestrictedAction('download catalogue photos', downloadImagesAsZip);
                            }}
                            disabled={isDownloading}
                          >
                            <div className="item-icon download"><Download size={20} /></div>
                            <div className="item-copy">
                              <strong>{isDownloading ? 'Downloading...' : 'Download Photos'}</strong>
                              {!priceAccess?.isLoggedIn ? (
                                <span className="item-restricted-hint"><LockKeyhole size={13} style={{ flexShrink: 0 }} /><span className="hint-text">Login required</span></span>
                              ) : isLocked ? (
                                <span className="item-restricted-hint"><LockKeyhole size={13} style={{ flexShrink: 0 }} /><span className="hint-text">Account locked</span></span>
                              ) : isProfileIncomplete ? (
                                <span className="item-restricted-hint"><LockKeyhole size={13} style={{ flexShrink: 0 }} /><span className="hint-text">Complete profile required</span></span>
                              ) : isCustomer ? (
                                <span className="item-restricted-hint"><LockKeyhole size={13} style={{ flexShrink: 0 }} /><span className="hint-text">Business account required</span></span>
                              ) : (
                                <span>HD images & spec details</span>
                              )}
                            </div>
                            <ChevronRight size={18} className="item-chevron" />
                          </button>

                          {priceAccess?.resellerDashboardEnabled && (
                            <button
                              type="button"
                              className="sheet-item"
                              onClick={() => {
                                handleClosePanel();
                                if (isLocked) {
                                  setToastMessage('Account locked: Contact support to access website');
                                  setTimeout(() => setToastMessage(''), 3500);
                                  return;
                                }
                                if (isProfileIncomplete) {
                                  setToastMessage('Complete profile to access website');
                                  setTimeout(() => setToastMessage(''), 3500);
                                  return;
                                }
                                setShowShareModal(true);
                              }}
                            >
                              <div className="item-icon link"><Store size={20} /></div>
                              <div className="item-copy">
                                <strong>Add to My Website</strong>
                                {isLocked ? (
                                  <span className="item-restricted-hint"><LockKeyhole size={13} style={{ flexShrink: 0 }} /><span className="hint-text">Account locked</span></span>
                                ) : isProfileIncomplete && (
                                  <span className="item-restricted-hint"><LockKeyhole size={13} style={{ flexShrink: 0 }} /><span className="hint-text">Complete profile required</span></span>
                                )}
                              </div>
                              <ChevronRight size={18} className="item-chevron" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="reseller-whatsapp-btn"
                    onClick={() => {
                      trackWhatsAppClick({
                        source: 'product_page',
                        page_path: typeof window !== 'undefined' ? window.location.pathname : '/',
                        sku: variant?.code || product?.sku || product?.id || undefined,
                        label: 'Ask on WhatsApp',
                      });
                      const url = buildSingleProductWhatsappUrl(product, variant, totalColors, pincode, codStatus, priceAccess);
                      window.open(url, '_blank');
                    }}
                  >
                    <WhatsappIcon size={18} className="reseller-whatsapp-icon" />
                    <span>Ask on WhatsApp</span>
                  </button>
                </div>

                <div className="product-quality-terms-note">
                  <ShieldCheck size={16} className="spec-icon" />
                  <strong>
                    <a
                      href="https://www.weave365.com/terms-conditions"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="policy-link"
                    >
                      View Policies ↗
                    </a>
                  </strong>
                  <span className="note-sep">·</span>
                  <strong>
                    <a
                      href="https://www.weave365.com/reseller-faqs"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="policy-link"
                    >
                      Reseller FAQs ↗
                    </a>
                  </strong>
                </div>
              </div>
            </div>

            {product.description && (
              <div className="product-summary-block">
                <p className="product-summary-text">{product.description}</p>
              </div>
            )}

            <div className="product-disclaimer-block" role="note" aria-label="Product Disclaimer">
              <p className="product-disclaimer-title">
                <strong>Disclaimer</strong>
              </p>
              <ul className="product-disclaimer-list">
                <li>Cover image is for reference only.</li>
                <li>Slight variations in colour, fabric, and weaving may occur.</li>
                <li>Minor marks along saree edges are natural during weaving and will be concealed by fall and pico stitching.</li>
              </ul>
              <p className="product-disclaimer-link-row">
                For complete details on disclaimers, washing, and care, please read our{' '}
                <a
                  href="https://www.weave365.com/disclaimer"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="product-disclaimer-link"
                >
                  Full Disclaimer ↗
                </a>.
              </p>
              <p className="product-disclaimer-consent">
                <strong>By making a payment, you agree to the above terms.</strong>
              </p>
            </div>




          </aside>
        </div>


        {/* Dynamic Long Description Accordions Grid */}
        <section className="product-long-details-section">
          <div className="long-details-grid">
            <div className="editorial-col">
              <div className="editorial-sticky-card">
                <h2 className="editorial-title">Direct from Varanasi Looms</h2>
                <p className="editorial-copy">
                  {product.description || `Enhance your boutique collections with our curated Banarasi products. Direct loom-to-store transparency ensures fair prices for artisans and pristine material quality for global buyers.`}
                  {String(product.category || '').toLowerCase() === 'saree' && (
                    <span className="saree-length-display" style={{ display: 'block', marginTop: '12px', fontWeight: '600', color: 'var(--brown-900)' }}>
                      Saree Length: 6.3m (including 85cm Blouse piece)
                    </span>
                  )}
                </p>
                <div className="editorial-divider" />
                <div className="editorial-support">
                  <strong>Need custom weave?</strong>
                  <p>Our sourcing team can assist with fabric selection, dye matching, and export documentation.</p>
                </div>
              </div>
            </div>

            <div className="accordions-col">
              <h3 className="accordions-section-title">Product Specifications</h3>
              {longDescriptionSections.map((sec, index) => {
                const isOpen = activeAccordion === sec.id;
                return (
                  <div key={sec.id} className={`accordion-row ${isOpen ? 'open' : ''}`}>
                    <button type="button"
                      className="accordion-header"
                      onClick={() => setActiveAccordion(isOpen ? null : sec.id)}
                      aria-expanded={isOpen}
                    >
                      <span className="header-label-wrap">
                        {sec.id === 'fabric' && <Layers size={20} className="accordion-icon" />}
                        {sec.id === 'weave' && <Palette size={20} className="accordion-icon" />}
                        {sec.id === 'zari' && <Award size={20} className="accordion-icon" />}
                        {sec.id === 'blouse' && <Gift size={20} className="accordion-icon" />}
                        {sec.id === 'occasion' && <Star size={20} className="accordion-icon" />}
                        {sec.id === 'wholesale' && <ShoppingBag size={20} className="accordion-icon" />}
                        {sec.id === 'moq' && <PackageCheck size={20} className="accordion-icon" />}
                        {sec.id === 'care' && <CheckCircle2 size={20} className="accordion-icon" />}
                        {sec.id === 'shipping' && <Globe size={20} className="accordion-icon" />}
                        <span className="accordion-row-title">{sec.label}</span>
                      </span>
                      <ChevronDown size={20} className="chevron-icon" />
                    </button>
                    <div className="accordion-content">
                      <div className="accordion-content-inner">
                        <p>{sec.content}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="product-highlight-showcase">
          <div className="showcase-image-col">
            <div className="showcase-image-frame">
              <img
                src={getOptimizedImageUrl(product.images[1] || product.images[0], 'detail') || fallbackProductImage}
                srcSet={getImageSrcSet(product.images[1] || product.images[0], ['listing', 'detail'])}
                sizes="(max-width: 768px) 100vw, 500px"
                alt={`${product.title} fabric close-up`}
                loading="lazy"
                decoding="async"
                width={500}
                height={600}
                onError={(e) => {
                  const raw1 = getOriginalImageUrl(product.images[1]);
                  const raw0 = getOriginalImageUrl(product.images[0]);
                  if (raw1 && e.target.src !== raw1 && e.target.src !== raw0) {
                    e.target.src = raw1;
                    e.target.removeAttribute('srcset');
                  } else if (raw0 && e.target.src !== raw0) {
                    e.target.src = raw0;
                    e.target.removeAttribute('srcset');
                  } else {
                    e.target.style.opacity = '0';
                  }
                }}
              />
            </div>
          </div>

          <div className="showcase-content-col">
            <div className="showcase-header">
              <h2 className="showcase-title">Product Highlights</h2>
              <p className="showcase-description">
                Every Weave 365 creation is crafted with meticulous attention to detail, pairing heritage weaving traditions with contemporary drape and comfort.
              </p>
            </div>

            <div className="showcase-highlights-grid">
              <div className="highlight-item">
                <div className="highlight-body">
                  <h3 className="highlight-label">Weave Technique</h3>
                  <p className="highlight-text">
                    {product.weave
                      ? (product.weave.toLowerCase().includes('powerloom')
                          ? `Precision ${product.weave} weaving technique`
                          : `Authentic ${product.weave} weaving technique`)
                      : 'Authentic Banarasi weaving technique'}
                  </p>
                </div>
              </div>

              <div className="highlight-item">
                <div className="highlight-body">
                  <h3 className="highlight-label">Heritage Fabric</h3>
                  <p className="highlight-text">
                    Premium {product.fabric || 'saree'} with {product.work || 'designer'} work
                  </p>
                </div>
              </div>

              <div className="highlight-item">
                <div className="highlight-body">
                  <h3 className="highlight-label">Lightweight Feel</h3>
                  <p className="highlight-text">
                    Smooth texture and lightweight comfortable drape all day
                  </p>
                </div>
              </div>

              <div className="highlight-item">
                <div className="highlight-body">
                  <h3 className="highlight-label">Intricate Detailing</h3>
                  <p className="highlight-text">
                    Refined border finish with precise artisan detail work
                  </p>
                </div>
              </div>

              <div className="highlight-item">
                <div className="highlight-body">
                  <h3 className="highlight-label">Full Set</h3>
                  <p className="highlight-text">
                    Includes matching unstitched designer blouse piece
                  </p>
                </div>
              </div>

              <div className="highlight-item">
                <div className="highlight-body">
                  <h3 className="highlight-label">Quality Assured</h3>
                  <p className="highlight-text">
                    Loom-inspected standard with direct B2B batch dispatch
                  </p>
                </div>
              </div>
            </div>

            <div className="showcase-occasions">
              <span className="occasions-heading">Ideal Occasions</span>
              <div className="occasions-chips-row">
                <span className="occasion-chip"><PackageCheck size={18} /> Casual Wear</span>
                <span className="occasion-chip"><Heart size={18} /> Daily Wear</span>
                <span className="occasion-chip"><ShoppingBag size={18} /> Office Wear</span>
                <span className="occasion-chip"><Award size={18} /> Small Gatherings</span>
              </div>
            </div>
          </div>
        </section>

        {/* Related Collections & Fabrics Exploration Network */}
        <section className="product-exploration-section">
          <div className="exploration-header">
            <h2 className="exploration-title">Explore Related Collections & Fabrics</h2>
            <p className="exploration-lead">
              Direct loom-to-store sourcing pathways across sister catalogs and complementary weave structures.
            </p>
          </div>
          <div className="exploration-grid">
            <div className="exploration-column">
              <div className="exploration-column-head">
                <h3 className="exploration-column-title">Related Collections</h3>
                <span className="exploration-column-count">{explorationData.collections.length} pathways</span>
              </div>
              <div className="exploration-tags-row">
                {explorationData.collections.map((col) => (
                  <button
                    key={col.label}
                    type="button"
                    className="exploration-chip"
                    onClick={() => navigate(col.url)}
                  >
                    <span className="chip-label">{col.label}</span>
                    <ArrowRight size={13} className="chip-arrow" />
                  </button>
                ))}
              </div>
            </div>

            <div className="exploration-column">
              <div className="exploration-column-head">
                <h3 className="exploration-column-title">Similar Fabrics</h3>
                <span className="exploration-column-count">{explorationData.fabrics.length} weaves</span>
              </div>
              <div className="exploration-tags-row">
                {explorationData.fabrics.map((fab) => (
                  <button
                    key={fab.label}
                    type="button"
                    className="exploration-chip"
                    onClick={() => navigate(fab.url)}
                  >
                    <span className="chip-label">{fab.label}</span>
                    <ArrowRight size={13} className="chip-arrow" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="w365-faq">
          <div className="w365-faq-inner">
            <div className="w365-faq-header">
              <span className="w365-faq-eyebrow">B2B Sourcing Support</span>
              <h2 className="w365-faq-title">Frequently Asked Questions</h2>
            </div>
            <div className="w365-faq-list">
              {[
                {
                  question: "What is the Minimum Order Quantity (MOQ) for wholesale?",
                  answer: String(product.category || '').toLowerCase() === 'under 999'
                    ? "For retailers and boutique owners, our MOQ starts at just 1 piece. This allows you to test our premium Banarasi collection with minimal upfront capital."
                    : "For retailers and boutique owners, our MOQ starts at just 1 set (which typically contains all available color variants of the design). This allows you to test our premium Banarasi collection with minimal upfront capital."
                },
                {
                  question: "Are these Banarasi sarees authentically sourced?",
                  answer: "Yes, all Weave 365 sarees and suits are crafted directly in Varanasi by expert weavers. We use premium pure katan silk, organza, and georgette with authentic gold and silver zari work, preserving the heritage weaving tradition."
                },
                {
                  question: "Do you support resellers, boutiques, and dropshipping?",
                  answer: "Absolutely! We support boutiques, resellers, and global export partners. Registered resellers get access to our white-labeled marketing toolkit, live catalog links, and dedicated support for direct boutique dispatch."
                },
                {
                  question: "Is international shipping available for wholesale orders?",
                  answer: "Yes, we ship worldwide to over 50 countries, including the USA, UK, Canada, UAE, and Australia. We handle complete B2B customs documentation and provide competitive air and sea freight rates."
                }
              ].map((item, index) => {
                const isOpen = openFaqIndex === index;
                return (
                  <div
                    key={index}
                    className={`w365-faq-item ${isOpen ? 'is-open' : ''}`}
                  >
                    <button
                      type="button"
                      className="w365-faq-trigger"
                      onClick={() => toggleFaq(index)}
                      aria-expanded={isOpen}
                    >
                      <span className="w365-faq-q-wrap">
                        <h3 className="w365-faq-question">{item.question}</h3>
                      </span>
                      <ChevronDown size={18} className="w365-faq-icon" aria-hidden="true" />
                    </button>
                    <div className="w365-faq-panel">
                      <div className="w365-faq-answer">
                        <p>{item.answer}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Product Reviews Section (Minimal & Clean Editorial Design) */}
        <section className="clean-reviews-section animate-fade-in">
          {/* Header & Score Bar */}
          <div className="clean-reviews-header">
            <div className="clean-reviews-header-info">
              <h2 className="clean-reviews-heading">Client Sourcing Reviews</h2>
              <div className="clean-reviews-summary-line">
                <span className="clean-reviews-score">{stats.avg}</span>
                <div className="clean-reviews-stars">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <SharpStar
                      key={s}
                      size={14}
                      fill={s <= Math.round(Number(stats.avg || 5)) ? 'var(--gold)' : 'none'}
                      stroke="var(--gold)"
                    />
                  ))}
                </div>
                <span className="clean-reviews-dot">•</span>
                <span className="clean-reviews-count-label">
                  {stats.count === 0 ? 'Be the first to review' : `Based on ${stats.count} review${stats.count === 1 ? '' : 's'}`}
                </span>
              </div>
            </div>

            <button
              type="button"
              className={`clean-reviews-toggle-btn ${showReviewForm ? 'is-active' : ''}`}
              onClick={() => {
                if (!user && !priceAccess?.userId) {
                  if (navigate) navigate('signup');
                  else if (openAuth) openAuth();
                } else {
                  setShowReviewForm(!showReviewForm);
                }
              }}
            >
              {showReviewForm ? '✕ Close Form' : '+ Write a Review'}
            </button>
          </div>

          {/* Minimal Sourcing Review Form */}
          {showReviewForm && (
            <div className="clean-reviews-form-wrap animate-fade-in">
              {reviewSubmitSuccess ? (
                <div className="clean-reviews-success-card animate-scale-up">
                  <div className="clean-success-icon-wrap">
                    <Check size={22} className="clean-success-icon" />
                  </div>
                  <h4 className="clean-success-heading">Review Submitted Successfully</h4>
                  <p className="clean-success-desc">
                    Thank you for sharing your sourcing feedback. Your verified review supports artisan weavers in Varanasi and helps other boutique owners source with confidence.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleReviewSubmit} className="clean-reviews-form">
                  <div className="clean-form-header">
                    <h3 className="clean-form-title">Submit Sourcing Feedback</h3>
                    <p className="clean-form-subtitle">
                      Share notes on fabric weight, zari lustre, drape quality, or customer reception.
                    </p>
                  </div>

                  <div className="clean-form-grid-2">
                    <div className="clean-form-field">
                      <label htmlFor="prod_reviewer_name">Your Name *</label>
                      <input
                        type="text"
                        id="prod_reviewer_name"
                        required
                        value={reviewForm.reviewer_name}
                        onChange={(e) => setReviewForm(prev => ({ ...prev, reviewer_name: e.target.value }))}
                        placeholder="e.g. Ananya Rao"
                      />
                    </div>
                    <div className="clean-form-field">
                      <label htmlFor="prod_business_name">Boutique / Business (Optional)</label>
                      <input
                        type="text"
                        id="prod_business_name"
                        value={reviewForm.business_name}
                        onChange={(e) => setReviewForm(prev => ({ ...prev, business_name: e.target.value }))}
                        placeholder="e.g. Aura Silks, Chennai"
                      />
                    </div>
                  </div>

                  {/* Rating Selector */}
                  <div className="clean-form-field">
                    <label>Overall Sourcing Rating *</label>
                    <div className="clean-stars-selector">
                      <div className="clean-stars-row">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            type="button"
                            key={star}
                            onClick={() => handleRatingChange(star)}
                            onMouseEnter={() => setHoveredRating(star)}
                            onMouseLeave={() => setHoveredRating(0)}
                            className="clean-star-btn"
                            aria-label={`Rate ${star} stars`}
                          >
                            <SharpStar
                              size={22}
                              fill={star <= (hoveredRating || reviewForm.rating) ? 'var(--gold)' : 'none'}
                              stroke="var(--gold)"
                              className="clean-star-svg"
                            />
                          </button>
                        ))}
                      </div>
                      <span className="clean-stars-descriptor">
                        {(hoveredRating || reviewForm.rating) === 5 && '5.0 — Outstanding Heritage Weave'}
                        {(hoveredRating || reviewForm.rating) === 4 && '4.0 — Premium Retail Grade'}
                        {(hoveredRating || reviewForm.rating) === 3 && '3.0 — Standard Commercial Fabric'}
                        {(hoveredRating || reviewForm.rating) === 2 && '2.0 — Needs Improvement'}
                        {(hoveredRating || reviewForm.rating) === 1 && '1.0 — Unsatisfactory'}
                      </span>
                    </div>
                  </div>

                  <div className="clean-form-field">
                    <label htmlFor="prod_review_title">Headline</label>
                    <input
                      type="text"
                      id="prod_review_title"
                      value={reviewForm.title}
                      onChange={(e) => setReviewForm(prev => ({ ...prev, title: e.target.value }))}
                      placeholder="e.g. Exceptional zari sheen and soft drape"
                    />
                  </div>

                  <div className="clean-form-field">
                    <label htmlFor="prod_review_comment">Detailed Review *</label>
                    <textarea
                      id="prod_review_comment"
                      required
                      rows={4}
                      value={reviewForm.comment}
                      onChange={(e) => setReviewForm(prev => ({ ...prev, comment: e.target.value }))}
                      placeholder="Describe the fabric weight, weaving density, color vibrancy, or customer response..."
                    />
                  </div>

                  {/* Clean Photo Uploader */}
                  <div className="clean-form-field">
                    <label>Photos (Optional)</label>
                    <div className="clean-photo-upload-bar">
                      <input
                        type="file"
                        ref={reviewFileInputRef}
                        onChange={handleReviewFileChange}
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        style={{ display: 'none' }}
                      />
                      <button
                        type="button"
                        className="clean-photo-add-btn"
                        onClick={() => reviewFileInputRef.current?.click()}
                        disabled={selectedReviewFiles.length >= 4}
                      >
                        <PhotoIcon size={16} />
                        <span>{selectedReviewFiles.length > 0 ? 'Add More Photos' : 'Add Photos'}</span>
                        <span className="clean-photo-badge">{selectedReviewFiles.length}/4</span>
                      </button>
                      <span className="clean-photo-hint">
                        Attach swatches, zari detail, or boutique drape (max 5MB each)
                      </span>
                    </div>

                    {selectedReviewFiles.length > 0 && (
                      <div className="clean-photo-previews">
                        {selectedReviewFiles.map((item, idx) => (
                          <div key={idx} className="clean-photo-thumb-card">
                            <img src={item.previewUrl} alt={`Review preview ${idx + 1}`} className="clean-photo-thumb-img" />
                            <button
                              type="button"
                              className="clean-photo-remove-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveReviewFile(idx);
                              }}
                              aria-label="Remove image"
                            >
                              <X size={11} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="clean-captcha-wrap">
                    <SliderCaptcha onVerify={setIsCaptchaVerified} isReset={isCaptchaReset} />
                  </div>

                  {reviewSubmitError && <p className="clean-form-error">{reviewSubmitError}</p>}

                  <div className="clean-form-actions">
                    <button
                      type="submit"
                      disabled={reviewSubmitting || !isCaptchaVerified}
                      className="clean-form-submit-btn"
                    >
                      {reviewSubmitting
                        ? (uploadingReviewImages ? 'Uploading Photos...' : 'Submitting Review...')
                        : 'Submit Review'}
                    </button>
                    <button
                      type="button"
                      className="clean-form-cancel-btn"
                      onClick={() => setShowReviewForm(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Customer Photos Reel (if photos exist) */}
          {allCustomerPhotos.length > 0 && (
            <div className="clean-customer-photos animate-fade-in">
              <div className="clean-customer-photos-head">
                <span className="clean-customer-photos-title">Customer Sourcing Photos</span>
                <span className="clean-customer-photos-count">
                  {allCustomerPhotos.length} {allCustomerPhotos.length === 1 ? 'photo' : 'photos'}
                </span>
              </div>
              <div className="clean-customer-photos-rail">
                {allCustomerPhotos.map((photoItem, pIdx) => (
                  <button
                    type="button"
                    key={photoItem.id || pIdx}
                    className="clean-customer-photo-thumb"
                    onClick={() => {
                      setLightboxPhoto({
                        url: photoItem.url,
                        thumbUrl: photoItem.thumbUrl || photoItem.url,
                        photoIndex: pIdx,
                        totalPhotos: allCustomerPhotos.length,
                        allPhotos: allCustomerPhotos,
                        review: photoItem.review,
                      });
                    }}
                    aria-label={`Enlarge photo ${pIdx + 1}`}
                  >
                    <img
                      src={photoItem.thumbUrl || photoItem.url}
                      alt={`Photo by ${photoItem.review?.reviewer_name || 'Customer'}`}
                      loading="lazy"
                      width="76"
                      height="76"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (!target.dataset.fallbackTried && photoItem.url && !target.src.endsWith(photoItem.url)) {
                          target.dataset.fallbackTried = 'true';
                          target.src = photoItem.url;
                        } else {
                          target.onerror = null;
                          const parentThumb = target.closest('.clean-customer-photo-thumb');
                          if (parentThumb) {
                            parentThumb.style.display = 'none';
                            const rail = parentThumb.closest('.clean-customer-photos-rail');
                            if (rail) {
                              const remaining = Array.from(rail.querySelectorAll('.clean-customer-photo-thumb')).filter(el => el.style.display !== 'none');
                              if (remaining.length === 0) {
                                const section = rail.closest('.clean-customer-photos');
                                if (section) section.style.display = 'none';
                              }
                            }
                          } else {
                            target.style.display = 'none';
                          }
                        }
                      }}
                    />
                    <div className="clean-photo-hover-icon">
                      <ZoomIn size={14} />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Review Filter Bar */}
          {activeReviews.length > 0 && (
            <div className="clean-filter-bar">
              <button
                type="button"
                className={`clean-filter-pill ${reviewFilter === 'all' ? 'active' : ''}`}
                onClick={() => setReviewFilter('all')}
              >
                All ({activeReviews.length})
              </button>
              {allCustomerPhotos.length > 0 && (
                <button
                  type="button"
                  className={`clean-filter-pill ${reviewFilter === 'photos' ? 'active' : ''}`}
                  onClick={() => setReviewFilter('photos')}
                >
                  <PhotoIcon size={13} /> With Photos ({activeReviews.filter(r => Array.isArray(r.images) && r.images.length > 0).length})
                </button>
              )}
              {[5, 4, 3, 2, 1].map((stars) => {
                const count = stats.distribution[stars] || 0;
                if (count === 0 && activeReviews.length < 4) return null;
                return (
                  <button
                    key={stars}
                    type="button"
                    className={`clean-filter-pill ${reviewFilter === stars ? 'active' : ''}`}
                    onClick={() => setReviewFilter(reviewFilter === stars ? 'all' : stars)}
                  >
                    {stars} ★ ({count})
                  </button>
                );
              })}
            </div>
          )}

          {/* Empty State */}
          {filteredReviews.length === 0 && !showReviewForm && (
            <div className="clean-empty-state">
              <p className="clean-empty-title">
                {activeReviews.length === 0
                  ? 'No client reviews yet for this design'
                  : reviewFilter === 'photos'
                  ? 'No reviews with photos yet'
                  : 'No reviews found for this rating'}
              </p>
              <p className="clean-empty-subtitle">
                {activeReviews.length === 0
                  ? 'Be the first boutique partner to share feedback on weave density, zari lustre, and customer reception.'
                  : 'Try selecting "All Reviews" or submit a new sourcing review.'}
              </p>
              {activeReviews.length === 0 && (
                <button
                  type="button"
                  className="clean-empty-action-btn"
                  onClick={() => {
                    if (!user && !priceAccess?.userId) {
                      if (navigate) navigate('signup');
                      else if (openAuth) openAuth();
                    } else {
                      setShowReviewForm(true);
                    }
                  }}
                >
                  Write the First Review
                </button>
              )}
            </div>
          )}

          {/* Review Items List */}
          {filteredReviews.length > 0 && (
            <div className="clean-reviews-feed">
              {filteredReviews.slice(0, visibleCount).map((review, index) => {
                const reviewImages = Array.isArray(review.images) ? review.images.filter(Boolean) : [];
                return (
                  <article className="clean-review-card animate-fade-in" key={review.id || index}>
                    <div className="clean-review-meta-line">
                      <div className="clean-review-stars">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <SharpStar
                            key={star}
                            size={12}
                            fill={star <= review.rating ? 'var(--gold)' : 'none'}
                            stroke="var(--gold)"
                          />
                        ))}
                      </div>
                      <span className="clean-review-author">{review.reviewer_name}</span>
                      {review.business_name && review.business_name.trim().toLowerCase() !== 'b2b client' && (
                        <>
                          <span className="clean-review-dot">•</span>
                          <span className="clean-review-business">{review.business_name}</span>
                        </>
                      )}
                      <span className="clean-review-dot">•</span>
                      <span className="clean-review-date">
                        {new Date(review.created_at).toLocaleDateString('en-IN', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>

                    {review.title && <h4 className="clean-review-title">{review.title}</h4>}
                    <p className="clean-review-comment">{review.comment}</p>

                    {/* Customer Photo Attachments */}
                    {reviewImages.length > 0 && (
                      <div className="clean-review-photos-grid">
                        {reviewImages.map((imgItem, imgIdx) => {
                          const photo = resolveReviewPhoto(imgItem);
                          return (
                            <button
                              type="button"
                              key={imgIdx}
                              className="clean-review-photo-btn"
                              onClick={() => {
                                const reviewPhotoItems = reviewImages.map((u, i) => {
                                  const resolved = resolveReviewPhoto(u);
                                  return {
                                    url: resolved.full,
                                    thumbUrl: resolved.thumb || resolved.full,
                                    review,
                                    index: i
                                  };
                                });
                                setLightboxPhoto({
                                  url: photo.full,
                                  thumbUrl: photo.thumb || photo.full,
                                  photoIndex: imgIdx,
                                  totalPhotos: reviewImages.length,
                                  allPhotos: reviewPhotoItems,
                                  review,
                                });
                              }}
                              aria-label={`Enlarge photo ${imgIdx + 1}`}
                            >
                              <img
                                src={photo.thumb || photo.full}
                                alt="Review photo"
                                loading="lazy"
                                width="68"
                                height="68"
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  if (!target.dataset.fallbackTried && photo.full && !target.src.endsWith(photo.full)) {
                                    target.dataset.fallbackTried = 'true';
                                    target.src = photo.full;
                                  } else {
                                    target.onerror = null;
                                    const parentBtn = target.closest('.clean-review-photo-btn');
                                    if (parentBtn) {
                                      parentBtn.style.display = 'none';
                                      const grid = parentBtn.closest('.clean-review-photos-grid');
                                      if (grid) {
                                        const remaining = Array.from(grid.querySelectorAll('.clean-review-photo-btn')).filter(el => el.style.display !== 'none');
                                        if (remaining.length === 0) grid.style.display = 'none';
                                      }
                                    } else {
                                      target.style.display = 'none';
                                    }
                                  }
                                }}
                              />
                              <div className="clean-review-photo-hover">
                                <ZoomIn size={14} />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })}

              {filteredReviews.length > visibleCount && (
                <div className="clean-load-more-wrap">
                  <button
                    type="button"
                    className="clean-load-more-btn"
                    onClick={() => setVisibleCount(prev => prev + 5)}
                  >
                    Load More Reviews
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Lightbox Modal for Customer Photos */}
          {lightboxPhoto && typeof document !== 'undefined' ? createPortal(
            <div
              className="clean-lightbox-overlay animate-fade-in"
              onClick={() => setLightboxPhoto(null)}
              role="dialog"
              aria-modal="true"
              aria-label="Review photo viewer"
            >
              <div className="clean-lightbox-modal" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="clean-lightbox-close"
                  onClick={() => setLightboxPhoto(null)}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>

                <div className="clean-lightbox-body">
                  <div className="clean-lightbox-stage">
                    {lightboxPhoto.allPhotos?.length > 1 && (
                      <button
                        type="button"
                        className="clean-lightbox-nav prev"
                        onClick={(e) => {
                          e.stopPropagation();
                          const prevIdx = (lightboxPhoto.photoIndex - 1 + lightboxPhoto.allPhotos.length) % lightboxPhoto.allPhotos.length;
                          const prevItem = lightboxPhoto.allPhotos[prevIdx];
                          setLightboxPhoto({
                            ...lightboxPhoto,
                            url: prevItem.url,
                            thumbUrl: prevItem.thumbUrl || prevItem.url,
                            photoIndex: prevIdx,
                            review: prevItem.review || lightboxPhoto.review
                          });
                        }}
                        aria-label="Previous"
                      >
                        <ChevronLeft size={22} />
                      </button>
                    )}

                    <img
                      src={lightboxPhoto.url}
                      alt="Customer photo"
                      className="clean-lightbox-img"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (!target.dataset.fallbackTried && lightboxPhoto.thumbUrl && !target.src.endsWith(lightboxPhoto.thumbUrl)) {
                          target.dataset.fallbackTried = 'true';
                          target.src = lightboxPhoto.thumbUrl;
                        }
                      }}
                    />

                    {lightboxPhoto.allPhotos?.length > 1 && (
                      <button
                        type="button"
                        className="clean-lightbox-nav next"
                        onClick={(e) => {
                          e.stopPropagation();
                          const nextIdx = (lightboxPhoto.photoIndex + 1) % lightboxPhoto.allPhotos.length;
                          const nextItem = lightboxPhoto.allPhotos[nextIdx];
                          setLightboxPhoto({
                            ...lightboxPhoto,
                            url: nextItem.url,
                            thumbUrl: nextItem.thumbUrl || nextItem.url,
                            photoIndex: nextIdx,
                            review: nextItem.review || lightboxPhoto.review
                          });
                        }}
                        aria-label="Next"
                      >
                        <ChevronRight size={22} />
                      </button>
                    )}
                  </div>

                  {lightboxPhoto.review && (
                    <div className="clean-lightbox-details">
                      <div className="clean-lightbox-author-row">
                        <div>
                          <strong className="clean-lightbox-name">{lightboxPhoto.review.reviewer_name}</strong>
                          {lightboxPhoto.review.business_name && lightboxPhoto.review.business_name.trim().toLowerCase() !== 'b2b client' && (
                            <span className="clean-lightbox-business"> • {lightboxPhoto.review.business_name}</span>
                          )}
                        </div>
                      </div>

                      <div className="clean-lightbox-rating-row">
                        <div className="clean-lightbox-stars">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <SharpStar
                              key={s}
                              size={13}
                              fill={s <= Number(lightboxPhoto.review.rating || 5) ? 'var(--gold)' : 'none'}
                              stroke="var(--gold)"
                            />
                          ))}
                        </div>
                        <span className="clean-lightbox-date">
                          {new Date(lightboxPhoto.review.created_at).toLocaleDateString('en-IN', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric'
                          })}
                        </span>
                      </div>

                      {lightboxPhoto.review.title && (
                        <h5 className="clean-lightbox-title">{lightboxPhoto.review.title}</h5>
                      )}
                      <p className="clean-lightbox-comment">{lightboxPhoto.review.comment}</p>

                      {lightboxPhoto.allPhotos?.length > 1 && (
                        <div className="clean-lightbox-counter">
                          Photo {lightboxPhoto.photoIndex + 1} of {lightboxPhoto.allPhotos.length}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>,
            document.body
          ) : null}
        </section>

        <section className="you-may-like home-product-section">
          <div className="section-heading-row">
            <SectionTitle title="You May Also Like" align="left" />
          </div>
          <div className="scroll-wrapper">
            <button type="button"
              className="scroll-arrow left"
              onClick={() => scrollProductRail('recommendations-row', -1)}
              aria-label="Scroll left"
            >
              <ChevronLeft size={24} />
            </button>

            <div className="product-row scrollable-row" id="recommendations-row">
              {showRelated ? (
                recommendationItems.slice(0, 10).map((item, index) => (
                  <ProductCard
                    key={`${item.id}-${index}`}
                    product={item}
                    variant={item.variants[0]}
                    navigate={navigate}
                    addToCart={addToCart}
                    toggleFavorite={toggleFavorite}
                    isFavorite={favoriteKeys.has(item.id)}
                    priceAccess={priceAccess}
                    openAuth={openAuth}
                  />
                ))
              ) : (
                <div style={{ minHeight: '360px', width: '100%' }} />
              )}
            </div>

            <button type="button"
              className="scroll-arrow right"
              onClick={() => scrollProductRail('recommendations-row', 1)}
              aria-label="Scroll right"
            >
              <ChevronRight size={24} />
            </button>
          </div>
        </section>

        <EnquiryPopup
          open={enquiryPopupOpen}
          onClose={() => setEnquiryPopupOpen(false)}
          whatsappUrl={buildSingleProductWhatsappUrl(product, variant, totalColors, pincode, codStatus, priceAccess)}
        />
      </section>

      <Newsletter />

      {zoomImage && (
        <div
          className="modal-backdrop zoom-backdrop"
          onClick={closeZoomModal}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            className="icon-button modal-close zoom-close-btn"
            onClick={closeZoomModal}
            aria-label="Close zoom view"
            title="Close (Esc)"
          >
            <X size={24} />
          </button>

          {product.images && product.images.length > 1 && (
            <>
              <button
                type="button"
                className="zoom-nav-btn prev"
                onClick={(e) => {
                  e.stopPropagation();
                  const currentIndex = product.images.indexOf(zoomImage);
                  if (currentIndex !== -1) {
                    const prevIdx = (currentIndex - 1 + product.images.length) % product.images.length;
                    setZoomImage(product.images[prevIdx]);
                    handleZoomReset();
                  }
                }}
                aria-label="Previous image"
              >
                <ChevronLeft size={36} />
              </button>
              <button
                type="button"
                className="zoom-nav-btn next"
                onClick={(e) => {
                  e.stopPropagation();
                  const currentIndex = product.images.indexOf(zoomImage);
                  if (currentIndex !== -1) {
                    const nextIdx = (currentIndex + 1) % product.images.length;
                    setZoomImage(product.images[nextIdx]);
                    handleZoomReset();
                  }
                }}
                aria-label="Next image"
              >
                <ChevronRight size={36} />
              </button>
            </>
          )}

          <div
            ref={zoomStageRef}
            className="zoom-image-stage"
            onMouseDown={handleStageMouseDown}
            onTouchStart={handleStageTouchStart}
            onTouchMove={handleStageTouchMove}
            onTouchEnd={handleStageTouchEnd}
            onDoubleClick={handleStageDoubleClick}
            style={{
              cursor: zoomScale > 1 ? (isZoomDragging ? 'grabbing' : 'grab') : 'zoom-in',
              touchAction: zoomScale > 1 ? 'none' : 'auto',
            }}
            onClick={(e) => {
              if (zoomScale > 1) {
                e.stopPropagation();
              }
            }}
          >
            <img
              src={getOptimizedImageUrl(zoomImage, 'zoom')}
              alt="Zoomed view"
              className="zoom-modal-img"
              style={{
                transform: `translate3d(${zoomPosition.x}px, ${zoomPosition.y}px, 0) scale(${zoomScale})`,
                transition: isZoomDragging ? 'none' : 'transform 0.22s cubic-bezier(0.25, 1, 0.5, 1)',
                transformOrigin: 'center center',
              }}
              draggable={false}
              data-protect-image="true"
              onContextMenu={(e) => e.preventDefault()}
              onError={(e) => {
                const raw = getOriginalImageUrl(zoomImage);
                if (e.target.src !== raw && raw) {
                  e.target.src = raw;
                }
              }}
            />
          </div>

          {/* Floating Zoom Controls (+ / - / %) */}
          <div className="zoom-controls-bar" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="zoom-ctrl-btn"
              onClick={handleZoomOut}
              disabled={zoomScale <= 1}
              aria-label="Zoom out"
              title="Zoom out (-)"
            >
              <Minus size={20} />
            </button>

            <button
              type="button"
              className="zoom-level-indicator"
              onClick={handleZoomReset}
              title={zoomScale > 1 ? "Click to reset zoom (100%)" : "Zoom level"}
              aria-label={`Zoom level ${Math.round(zoomScale * 100)}%`}
            >
              {Math.round(zoomScale * 100)}%
            </button>

            <button
              type="button"
              className="zoom-ctrl-btn"
              onClick={handleZoomIn}
              disabled={zoomScale >= 4}
              aria-label="Zoom in"
              title="Zoom in (+)"
            >
              <Plus size={20} />
            </button>
          </div>
        </div>
      )}

      <VariationQuantityDrawer
        open={variationDrawerOpen}
        product={product}
        colorOptions={colorOptions}
        selectedColorName={selectedColorName}
        selectedImage={selectedImage}
        onClose={() => setVariationDrawerOpen(false)}
        onSelectColor={handleColorChange}
        onAddToCart={handleVariationAddToCart}
        priceAccess={priceAccess}
        isSoldAsPc={isSoldAsPc}
      />

      {cartToast && (
        <div className="cart-confirm-toast show" role="status" aria-live="polite">
          <span className="cart-confirm-toast-text">
            <CheckCircle2 size={16} />
            <span>
              Added {cartToast.count} {cartToast.count === 1 ? 'item' : 'items'} to cart
            </span>
          </span>
          <div className="cart-confirm-toast-actions">
            <button
              type="button"
              className="cart-confirm-toast-cta"
              onClick={() => {
                if (cartToastTimerRef.current) clearTimeout(cartToastTimerRef.current);
                setCartToast(null);
                useStorefront.getState().setCartOpen(false);
                if (navigate) navigate('checkout');
                else window.location.href = '/checkout';
              }}
            >
              View Cart &amp; Checkout
            </button>
            <button
              type="button"
              className="cart-confirm-toast-close"
              aria-label="Dismiss notification"
              onClick={() => {
                if (cartToastTimerRef.current) clearTimeout(cartToastTimerRef.current);
                setCartToast(null);
              }}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      <div
        className={`elegant-toast ${toastMessage ? 'show' : ''}`}
        onClick={() => {
          if (toastMessage.toLowerCase().includes('complete profile') && navigate) {
            navigate('account', null, null, { tab: 'profile' });
          }
        }}
        style={{ cursor: toastMessage.toLowerCase().includes('complete profile') ? 'pointer' : 'default' }}
      >
        <LockKeyhole size={16} />
        {toastMessage}
      </div>

      {showShareModal && (
        <ResellerShareModal
          product={product}
          variant={variant}
          user={{ id: priceAccess?.userId }}
          priceAccess={priceAccess}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {priceAccess?.isLoggedIn && (
        <ResellerWhatsappShare
          showTrigger={false}
          open={whatsappShareOpen}
          onClose={() => setWhatsappShareOpen(false)}
          product={product}
          variant={variant}
          quantity={totalColors}
          selectedColorName={selectedColorName}
          imageUrl={selectedImage}
          priceAccess={priceAccess}
        />
      )}

    </>
  );
}
