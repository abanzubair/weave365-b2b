'use client';

/**
 * CartDrawer Component & CartView Page
 * Purpose: A minimalist, elegant slide-out B2B cart drawer plus a reusable full-page /cart view.
 * Displays grouped items, hybrid pricing status, interactive color swatch additions,
 * quantity steppers, and seamless links to Checkout.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, ArrowRight, Plus, Minus, Trash2, ShoppingBag, ChevronRight } from './icons.jsx';
import {
  calculateLocalizedHybridCartTotals,
  customerPrice,
  fallbackProductImage,
  formatMoney,
  getLocalizedPrice,
} from '../storefrontShared.jsx';
import { useCountryCurrency } from '../store/useCountryCurrency.js';
import { getOptimizedImageUrl, getOriginalImageUrl } from '../utils/imageOptimizer.js';
import { getBuyerAccess, priceNoticeForAccess } from '../utils/buyerAccess.js';
import {
  changeCartColor,
  parseCartVariantCode,
  persistCart,
  resolveItemVariant,
  upsertCartSelections,
} from '../utils/cartHelpers.js';
import { useAppNavigate } from '../hooks/useAppNavigate.js';
import { useStorefront } from '../store/useStorefront.js';
import '../styles/cartDrawer.css';

function HorizontalScrollRow({ className, children, ...props }) {
  const scrollRef = useRef(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const handleWheel = (e) => {
      if (e.deltaY !== 0) {
        if (el.scrollWidth > el.clientWidth) {
          const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
          const atEnd = Math.ceil(el.scrollLeft + el.clientWidth) >= el.scrollWidth && e.deltaY > 0;

          if (!atStart && !atEnd) {
            e.preventDefault();
            e.stopPropagation();
            el.scrollLeft += e.deltaY;
          }
        }
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  return (
    <div ref={scrollRef} className={className} {...props}>
      {children}
    </div>
  );
}

function groupCartItems(items) {
  const groups = new Map();

  items.forEach((item) => {
    const key = item.productGroupKey;
    const group = groups.get(key) || {
      key,
      product: item.product,
      variant: item.variant,
      colorOptions: item.colorOptions || [],
      items: [],
    };

    group.items.push(item);
    groups.set(key, group);
  });

  return Array.from(groups.values()).map((group) => {
    const activeItems = group.items.map((item) => ({
      ...item,
      selectedColorName:
        !item.selectedColorName || item.selectedColorName === 'Select Color'
          ? group.colorOptions?.[0]?.name || 'Standard'
          : item.selectedColorName,
    }));
    return {
      ...group,
      items: activeItems,
      selectedColorNames: new Set(activeItems.map((item) => item.selectedColorName).filter(Boolean)),
      totalQuantity: activeItems.reduce((sum, item) => sum + item.quantity, 0),
      selectedColorsCount: activeItems.length,
    };
  });
}

function CartItemCard({
  group,
  hybridInfo,
  canViewPrices,
  priceAccess,
  currentCountry,
  exchangeRates,
  updateQuantity,
  removeProduct,
  addCartColor,
  onOpenProduct,
}) {
  const isUnder999 = String(group.product?.category || '').toLowerCase() === 'under 999';
  const rawImg = group.items[0]?.selectedColorImage || group.product.images?.[0] || fallbackProductImage;

  return (
    <article className="cart-item-card" key={group.key}>
      <div className="cart-item-header">
        <img
          className="cart-item-thumb"
          src={getOptimizedImageUrl(rawImg, 'thumbnail')}
          alt={group.product.title}
          loading="lazy"
          decoding="async"
          onError={(e) => {
            const fallback = getOriginalImageUrl(rawImg);
            if (e.target.src !== fallback && fallback) {
              e.target.src = fallback;
            } else {
              e.target.src = fallbackProductImage;
            }
          }}
        />

        <div className="cart-item-info">
          <div className="cart-item-top-row">
            {onOpenProduct ? (
              <button
                type="button"
                className="cart-item-title-btn"
                onClick={() => onOpenProduct(group.product)}
              >
                {group.product.title}
              </button>
            ) : (
              <h4 className="cart-item-title">{group.product.title}</h4>
            )}
            <button
              type="button"
              className="cart-item-delete-btn"
              onClick={() => removeProduct(group.key)}
              aria-label={`Remove ${group.product.title}`}
            >
              <Trash2 size={16} />
            </button>
          </div>

          <span className="cart-item-code-tag">Code: {group.variant.code}</span>

          {!isUnder999 && hybridInfo && hybridInfo.setSize > 1 && (
            <div className="cart-tier-indicator">
              {hybridInfo.completeSets > 0 && hybridInfo.extraPieces === 0 ? (
                <span className="tier-tag tier-tag-wholesale">
                  {hybridInfo.completeSets} Full Set{hybridInfo.completeSets > 1 ? 's' : ''} ({group.totalQuantity} pcs) · Wholesale Rate
                </span>
              ) : hybridInfo.completeSets > 0 && hybridInfo.extraPieces > 0 ? (
                <span className="tier-tag tier-tag-hybrid">
                  {hybridInfo.completeSets} Set @ Wholesale + {hybridInfo.extraPieces} extra @ Reseller
                </span>
              ) : (
                <span className="tier-tag tier-tag-reseller">
                  {group.totalQuantity} pcs · Add {hybridInfo.setSize - group.totalQuantity} more for Set Wholesale Price
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="cart-variants-list">
        {group.items.map((item) => {
          const unitPrice =
            !isUnder999 && hybridInfo && group.totalQuantity >= hybridInfo.setSize
              ? hybridInfo.wholesalePrice
              : hybridInfo?.resellerPrice ||
                getLocalizedPrice(customerPrice(item.variant.prices, priceAccess), currentCountry, exchangeRates).finalPrice;

          return (
            <div className="cart-variant-row" key={item.variantCode}>
              <div className="variant-color-info">
                {item.selectedColorImage && (
                  <img
                    src={getOptimizedImageUrl(item.selectedColorImage, 'thumbnail') || item.selectedColorImage}
                    alt={item.selectedColorName || 'Color'}
                    className="variant-swatch-img"
                    onError={(e) => {
                      const fallback = getOriginalImageUrl(item.selectedColorImage);
                      if (e.target.src !== fallback && fallback) {
                        e.target.src = fallback;
                      } else {
                        e.target.style.display = 'none';
                      }
                    }}
                  />
                )}
                <div className="variant-labels">
                  <span className="variant-name">
                    {!item.selectedColorName || item.selectedColorName === 'Select Color'
                      ? 'Standard / As Shown'
                      : item.selectedColorName}
                  </span>
                  <span className="variant-price">
                    {canViewPrices
                      ? `${formatMoney(unitPrice, { currency: currentCountry?.currency })} / pc`
                      : priceNoticeForAccess(priceAccess)}
                  </span>
                </div>
              </div>

              <div className="cart-qty-stepper">
                <button
                  type="button"
                  className="stepper-btn"
                  onClick={() => updateQuantity(item, item.quantity - 1)}
                  aria-label="Decrease quantity"
                >
                  <Minus size={14} />
                </button>
                <span className="stepper-count">{item.quantity}</span>
                <button
                  type="button"
                  className="stepper-btn"
                  onClick={() => updateQuantity(item, item.quantity + 1)}
                  aria-label="Increase quantity"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {group.colorOptions.length > 1 && (
        <div className="cart-color-add-row">
          <span className="add-color-label">Add Colors:</span>
          <HorizontalScrollRow className="add-swatches-scroll">
            {group.colorOptions.map((color) => {
              const isAlreadySelected = group.selectedColorNames.has(color.name);
              return (
                <button
                  key={`${color.name}-${color.image}`}
                  type="button"
                  className={`swatch-add-pill ${isAlreadySelected ? 'is-selected' : ''}`}
                  onClick={() => addCartColor(group.items[0], color)}
                  title={isAlreadySelected ? `${color.name} already in bag` : `Add ${color.name}`}
                >
                  <img
                    src={getOptimizedImageUrl(color.image, 'thumbnail') || fallbackProductImage}
                    alt={color.name || 'Color option'}
                    loading="lazy"
                    onError={(e) => {
                      const fallback = getOriginalImageUrl(color.image);
                      if (e.target.src !== fallback && fallback) {
                        e.target.src = fallback;
                      } else {
                        e.target.src = fallbackProductImage;
                      }
                    }}
                  />
                  <span>{color.name}</span>
                  {!isAlreadySelected && <Plus size={13} className="plus-icon" />}
                </button>
              );
            })}
          </HorizontalScrollRow>
        </div>
      )}
    </article>
  );
}

export function CartDrawer(props) {
  const store = useStorefront();

  const open = props.open ?? store.cartOpen;
  const onClose = props.onClose || (() => store.setCartOpen(false));
  const items = props.items || [];
  const updateQuantity = props.updateQuantity;
  const removeProduct = props.removeProduct;
  const addCartColor = props.addCartColor;
  const pincode = props.pincode ?? store.pincode;
  const codStatus = props.codStatus ?? store.codStatus;
  const priceAccess = props.priceAccess;
  const navigate = props.navigate;
  const drawerBodyRef = useRef(null);

  const canViewPrices = priceAccess?.canViewPrices !== false;
  const { currentCountry, exchangeRates } = useCountryCurrency();

  const { subtotal, discount, total, productPricing } = useMemo(() => {
    if (!canViewPrices) return { subtotal: null, discount: 0, total: null, productPricing: {} };
    const totals = calculateLocalizedHybridCartTotals(items, priceAccess, currentCountry, exchangeRates);
    return {
      subtotal: totals.subtotal,
      discount: totals.discount,
      total: totals.total,
      productPricing: totals.productPricing || {},
    };
  }, [canViewPrices, items, priceAccess, currentCountry, exchangeRates]);

  const totalItemsCount = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  }, [items]);

  const hasUnselectedColors = false;

  const groupedItems = useMemo(() => groupCartItems(items), [items]);

  const handleGoToCheckout = () => {
    items.forEach((item) => {
      if ((!item.selectedColorName || item.selectedColorName === 'Select Color') && typeof addCartColor === 'function') {
        const defaultColor = item.colorOptions?.[0] || { name: 'Standard' };
        addCartColor(item, defaultColor);
      }
    });
    if (onClose) onClose();
    if (navigate) navigate('checkout');
  };

  const handleBrowseCatalog = () => {
    if (onClose) onClose();
    if (navigate) navigate('catalogue');
  };

  // Prevent background scrolling and avoid layout shift when drawer is open
  useEffect(() => {
    if (!open) return;

    const scrollbarWidth = typeof window !== 'undefined'
      ? window.innerWidth - document.documentElement.clientWidth
      : 0;
    const originalOverflow = document.body.style.overflow;
    const originalPaddingRight = document.body.style.paddingRight;

    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.paddingRight = originalPaddingRight;
    };
  }, [open]);

  return (
    <div className={`cart-drawer-shell ${open ? 'open' : ''}`} onMouseDown={onClose}>
      <aside
        className={`cart-drawer ${open ? 'open' : ''}`}
        aria-hidden={!open}
        inert={!open}
        hidden={!open}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="drawer-head">
          <div className="drawer-title-group">
            <h2>Shopping Bag</h2>
            {totalItemsCount > 0 && (
              <span className="drawer-item-count-badge">
                {totalItemsCount} {totalItemsCount === 1 ? 'item' : 'items'}
              </span>
            )}
          </div>
          <button
            type="button"
            className="drawer-close-btn"
            onClick={onClose}
            aria-label="Close bag"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="drawer-body" ref={drawerBodyRef}>
          {items.length === 0 ? (
            <div className="cart-empty-view">
              <div className="empty-icon-circle">
                <ShoppingBag size={28} strokeWidth={1.5} />
              </div>
              <h3 className="empty-title">Your bag is empty</h3>
              <p className="empty-subtitle">
                Explore our authentic Banarasi silk sarees, suits, and handwoven textiles.
              </p>
              <button
                type="button"
                className="empty-browse-btn"
                onClick={handleBrowseCatalog}
              >
                Browse Catalog <ChevronRight size={16} />
              </button>
            </div>
          ) : (
            <div className="cart-items-container">
              {groupedItems.map((group) => (
                <CartItemCard
                  key={group.key}
                  group={group}
                  hybridInfo={productPricing[group.product.id]}
                  canViewPrices={canViewPrices}
                  priceAccess={priceAccess}
                  currentCountry={currentCountry}
                  exchangeRates={exchangeRates}
                  updateQuantity={updateQuantity}
                  removeProduct={removeProduct}
                  addCartColor={addCartColor}
                />
              ))}
            </div>
          )}
        </div>

        {/* Footer with Summary & Actions */}
        {items.length > 0 && (
          <div className="drawer-foot">
            <div className="cart-totals-summary">
              {discount > 0 && (
                <>
                  <div className="totals-line subtotal-line">
                    <span>Subtotal</span>
                    <span>{formatMoney(subtotal, { currency: currentCountry?.currency })}</span>
                  </div>
                  <div className="totals-line discount-line">
                    <span>Set Wholesale Savings</span>
                    <span>-{formatMoney(discount, { currency: currentCountry?.currency })}</span>
                  </div>
                </>
              )}

              <div className="totals-line main-total-line">
                <div>
                  <span className="total-label">Estimated Total</span>
                  <span className="total-tax-note">
                    {currentCountry?.code === 'IN'
                      ? 'GST Included • Free Shipping Across India'
                      : `Converted to ${currentCountry?.currency} • Standard Shipping Included`}
                  </span>
                </div>
                <strong className="total-value">
                  {total != null
                    ? formatMoney(total, {
                        currency: currentCountry?.currency,
                        fractionDigits: currentCountry?.currency === 'INR' ? 0 : 2,
                      })
                    : priceNoticeForAccess(priceAccess)}
                </strong>
              </div>
            </div>

            <div className="cart-actions-column">
              <button
                type="button"
                className="cart-checkout-btn-primary"
                onClick={handleGoToCheckout}
              >
                <span>Proceed to Checkout</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

export function CartView() {
  const navigate = useAppNavigate();
  const {
    user,
    buyerProfile,
    products,
    setProducts,
    isCatalogHydrated,
    cart,
    setCart,
    isCartHydrated,
  } = useStorefront();
  const { currentCountry, exchangeRates } = useCountryCurrency();

  const [mounted, setMounted] = useState(false);
  const [isFetchingCatalog, setIsFetchingCatalog] = useState(false);
  const [catalogFetchDone, setCatalogFetchDone] = useState(false);
  const hasAttemptedCatalogFetch = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted || hasAttemptedCatalogFetch.current) return;
    if (!isCatalogHydrated || !products || products.length === 0) {
      hasAttemptedCatalogFetch.current = true;
      setIsFetchingCatalog(true);
      import('../productData.js')
        .then((m) => m.fetchProducts())
        .then((fetched) => {
          if (Array.isArray(fetched) && fetched.length > 0) {
            setProducts(fetched, true);
          }
        })
        .catch((err) => {
          console.error('[CartView] Failed to load catalog products:', err);
        })
        .finally(() => {
          setIsFetchingCatalog(false);
          setCatalogFetchDone(true);
        });
    } else {
      setCatalogFetchDone(true);
    }
  }, [mounted, isCatalogHydrated, products, setProducts]);

  const priceAccess = useMemo(() => getBuyerAccess(user, buyerProfile), [user, buyerProfile]);
  const canViewPrices = priceAccess?.canViewPrices !== false;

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
    if (!mounted) return [];
    return (cart || [])
      .map((item) => {
        const product =
          productsById.get(item.productGroupKey) ||
          productsById.get(String(item.productGroupKey)) ||
          productsById.get(Number(item.productGroupKey));
        const { baseVariantCode, colorName } = parseCartVariantCode(item.variantCode);
        const variant =
          resolveItemVariant(product, item.variantCode, colorName) ||
          product?.variants?.find((entry) => entry.code === baseVariantCode);
        const colorOptions = product?.colorOptions || [];
        const selectedColorName = colorName || variant?.color || colorOptions[0]?.name || '';
        const selectedColor = colorOptions.find((entry) => entry.name === selectedColorName);
        const w = Number(product?.weight ?? item.weight);
        const resolvedWeight = !isNaN(w) && w > 0 ? w : 1.2;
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
              selectedColorImage: selectedColor?.image || variant.image || product.images?.[0],
              colorOptions,
              weight: resolvedWeight,
            }
          : null;
      })
      .filter(Boolean);
  }, [mounted, cart, productsById]);

  const updateQuantity = useCallback(
    (item, quantity) => {
      setCart((currentCart) => {
        const next =
          quantity <= 0
            ? currentCart.filter(
                (entry) =>
                  !(
                    entry.productGroupKey === item.productGroupKey &&
                    entry.variantCode === item.variantCode
                  )
              )
            : currentCart.map((entry) =>
                entry.productGroupKey === item.productGroupKey &&
                entry.variantCode === item.variantCode
                  ? { ...entry, quantity }
                  : entry
              );
        if (user) {
          void persistCart(next, user.id);
        } else {
          try {
            localStorage.setItem('cart_guest', JSON.stringify(next));
          } catch {}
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
          try {
            localStorage.setItem('cart_guest', JSON.stringify(next));
          } catch {}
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
            try {
              localStorage.setItem('cart_guest', JSON.stringify(next));
            } catch {}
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
            try {
              localStorage.setItem('cart_guest', JSON.stringify(next));
            } catch {}
          }
          return next;
        });
      }
    },
    [cartProducts, user, setCart]
  );

  const groupedItems = useMemo(() => groupCartItems(cartProducts), [cartProducts]);

  const totalItemsCount = useMemo(
    () => cartProducts.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
    [cartProducts]
  );

  const { subtotal, discount, total, productPricing } = useMemo(() => {
    if (!canViewPrices) return { subtotal: null, discount: 0, total: null, productPricing: {} };
    const totals = calculateLocalizedHybridCartTotals(
      cartProducts,
      priceAccess,
      currentCountry,
      exchangeRates
    );
    return {
      subtotal: totals.subtotal,
      discount: totals.discount,
      total: totals.total,
      productPricing: totals.productPricing || {},
    };
  }, [canViewPrices, cartProducts, priceAccess, currentCountry, exchangeRates]);

  const isHydrating =
    !mounted ||
    !isCartHydrated ||
    (cart.length > 0 && cartProducts.length === 0 && (isFetchingCatalog || !catalogFetchDone));

  return (
    <section className="cart-page-shell" aria-labelledby="cart-page-heading">
      <div className="cart-page-container">
        <div className="cart-page-header">
          <div className="drawer-title-group">
            <h1 id="cart-page-heading">Shopping Bag</h1>
            {!isHydrating && totalItemsCount > 0 && (
              <span className="drawer-item-count-badge">
                {totalItemsCount} {totalItemsCount === 1 ? 'item' : 'items'}
              </span>
            )}
          </div>
          {!isHydrating && cartProducts.length > 0 && (
            <button
              type="button"
              className="cart-page-continue-link"
              onClick={() => navigate('catalogue')}
            >
              Continue Shopping <ChevronRight size={15} />
            </button>
          )}
        </div>

        {isHydrating ? (
          <div className="cart-page-loading" role="status" aria-live="polite">
            <div className="empty-icon-circle">
              <ShoppingBag size={28} strokeWidth={1.5} />
            </div>
            <p className="empty-subtitle">Loading your shopping bag...</p>
          </div>
        ) : cartProducts.length === 0 ? (
          <div className="cart-page-empty-card">
            <div className="cart-empty-view">
              <div className="empty-icon-circle">
                <ShoppingBag size={28} strokeWidth={1.5} />
              </div>
              <h2 className="empty-title">Your bag is empty</h2>
              <p className="empty-subtitle">
                Explore our authentic Banarasi silk sarees, suits, and handwoven textiles.
              </p>
              <button
                type="button"
                className="empty-browse-btn"
                onClick={() => navigate('catalogue')}
              >
                Browse Catalog <ChevronRight size={16} />
              </button>
            </div>
          </div>
        ) : (
          <div className="cart-page-layout">
            <div className="cart-items-container">
              {groupedItems.map((group) => (
                <CartItemCard
                  key={group.key}
                  group={group}
                  hybridInfo={productPricing[group.product.id]}
                  canViewPrices={canViewPrices}
                  priceAccess={priceAccess}
                  currentCountry={currentCountry}
                  exchangeRates={exchangeRates}
                  updateQuantity={updateQuantity}
                  removeProduct={removeProduct}
                  addCartColor={addCartColor}
                  onOpenProduct={(prod) => navigate('product', prod.id)}
                />
              ))}
            </div>

            <aside className="cart-page-summary" aria-label="Order summary">
              <h2 className="cart-page-summary-title">Order Summary</h2>
              <div className="cart-totals-summary">
                <div className="totals-line">
                  <span>Items ({totalItemsCount})</span>
                  <span>
                    {subtotal != null
                      ? formatMoney(subtotal, { currency: currentCountry?.currency })
                      : priceNoticeForAccess(priceAccess)}
                  </span>
                </div>
                {discount > 0 && (
                  <div className="totals-line discount-line">
                    <span>Set Wholesale Savings</span>
                    <span>-{formatMoney(discount, { currency: currentCountry?.currency })}</span>
                  </div>
                )}

                <div className="totals-line main-total-line">
                  <div>
                    <span className="total-label">Estimated Total</span>
                    <span className="total-tax-note">
                      {currentCountry?.code === 'IN'
                        ? 'GST Included • Free Shipping Across India'
                        : `Converted to ${currentCountry?.currency} • Standard Shipping Included`}
                    </span>
                  </div>
                  <strong className="total-value">
                    {total != null
                      ? formatMoney(total, {
                          currency: currentCountry?.currency,
                          fractionDigits: currentCountry?.currency === 'INR' ? 0 : 2,
                        })
                      : priceNoticeForAccess(priceAccess)}
                  </strong>
                </div>
              </div>

              <div className="cart-actions-column">
                <button
                  type="button"
                  className="cart-checkout-btn-primary"
                  onClick={() => navigate('checkout')}
                >
                  <span>Proceed to Checkout</span>
                  <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className="cart-page-secondary-btn"
                  onClick={() => navigate('catalogue')}
                >
                  Continue Shopping
                </button>
              </div>
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}
