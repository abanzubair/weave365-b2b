/**
 * ResellerWhatsappShare Component
 * Purpose: Interactive modal enabling wholesale resellers to customize price markups (percentage or flat)
 * and generate copy-paste product specs with pristine images to share with clients via WhatsApp.
 */
import { useState, useEffect, useMemo, useId } from 'react';
import { createPortal } from 'react-dom';
import '../styles/resellerWhatsappShare.css';
import { X, Share2 } from './icons.jsx';
import {
  formatMoney,
  customerPrice,
  buildWhatsappShareUrl,
  uniqueProductShareImages,
  safeFileName,
  fileFromImageUrl,
  calculateCustomerPrice,
  buildCustomerProductMessage
} from '../storefrontShared.jsx';

export function ResellerWhatsappShare({
  product,
  variant,
  quantity = 1,
  selectedColorName = '',
  imageUrl = '',
  priceAccess,
  triggerClassName = 'secondary-action-btn',
  triggerLabel = 'Customer WhatsApp',
  onClick,
  open: controlledOpen,
  onClose: controlledOnClose,
  showTrigger = true,
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const handleClose = () => {
    if (controlledOnClose) {
      controlledOnClose();
    }
    setInternalOpen(false);
  };
  const [mode, setMode] = useState('percentage');
  const [markupValue, setMarkupValue] = useState('20');
  const [customMessage, setCustomMessage] = useState(null);
  const [copyState, setCopyState] = useState('idle');
  const [imageShareState, setImageShareState] = useState('idle');
  const [preparedFiles, setPreparedFiles] = useState([]);
  const [isPreparingImages, setIsPreparingImages] = useState(false);
  const previewTextareaId = useId();

  // Reset image and draft state inline during render when modal reopens (no stale flash)
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setPreparedFiles([]);
      setIsPreparingImages(true);
      setCustomMessage(null);
    }
  }

  const isApprovedReseller = Boolean(priceAccess?.isLoggedIn && priceAccess?.canViewPrices !== false);
  const activeVariant = variant || product?.variants?.[0] || {};
  const prices = activeVariant?.prices || product?.variants?.[0]?.prices || {};
  const wholesalePrice = Number(prices.mrp || prices.offer || 0);
  const resellerPrice = Number(prices.b2r || prices.single || prices.reseller || wholesalePrice || product?.resellerPrice || product?.mrp || product?.price || 0);
  const basePrice = resellerPrice;
  const safeQuantity = Math.max(1, Number(quantity) || 1);
  const shareImages = useMemo(
    () => uniqueProductShareImages(product, activeVariant, imageUrl),
    [
      imageUrl, 
      product?.id, 
      product?.images?.join(','), 
      activeVariant?.code, 
      activeVariant?.image
    ],
  );

  // Serialize array as a primitive string key to prevent infinite useEffect re-render loops
  const shareImagesKey = useMemo(() => shareImages.join(','), [shareImages]);

  const customerPriceValue = useMemo(
    () => calculateCustomerPrice(basePrice || 0, mode, markupValue),
    [basePrice, mode, markupValue],
  );
  const generatedMessage = useMemo(
    () => buildCustomerProductMessage({
      product,
      variant: activeVariant,
      quantity: safeQuantity,
      selectedColorName,
      customerPriceValue,
    }),
    [customerPriceValue, product, safeQuantity, selectedColorName, activeVariant],
  );
  const message = customMessage !== null ? customMessage : generatedMessage;
  const whatsappUrl = useMemo(() => buildWhatsappShareUrl(message), [message]);

  useEffect(() => {
    let isActive = true;
    if (open && priceAccess?.isLoggedIn && isApprovedReseller && shareImages.length > 0) {
      setIsPreparingImages(true);
      setPreparedFiles([]);
      
      void Promise.allSettled(
        shareImages.map((img, i) =>
          fileFromImageUrl(img, safeFileName(`${product?.title || 'product'}-${activeVariant?.code || i + 1}-${i + 1}`)),
        ),
      ).then((results) => {
        if (isActive) {
          const successfulFiles = results.reduce((acc, r) => {
            if (r.status === 'fulfilled') {
              acc.push(r.value);
            }
            return acc;
          }, []);
          setPreparedFiles(successfulFiles);
          setIsPreparingImages(false);
        }
      }).catch((err) => {
        console.warn('Failed to pre-load share images:', err);
        if (isActive) setIsPreparingImages(false);
      });
    } else {
      setPreparedFiles([]);
      setIsPreparingImages(false);
    }
    return () => { isActive = false; };
  }, [open, shareImagesKey, isApprovedReseller, product?.title, activeVariant?.code, priceAccess?.isLoggedIn]);

  const isDropOff = Boolean(priceAccess?.isDropOff);
  const isLocked = Boolean(priceAccess?.accountLocked || priceAccess?.isLocked || isDropOff);
  if (!priceAccess?.isLoggedIn || !isApprovedReseller || isLocked || isDropOff || !product) return null;

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopyState('copied');
      setTimeout(() => setCopyState('idle'), 1800);
    } catch (error) {
      setCopyState('failed');
      setTimeout(() => setCopyState('idle'), 1800);
    }
  }

  async function shareImageAndMessage() {
    if (imageShareState === 'preparing') return;
    
    if (preparedFiles.length === 0) {
      setImageShareState('unsupported');
      window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => setImageShareState('idle'), 2600);
      return;
    }

    setImageShareState('preparing');

    try {
      const basePayload = {
        title: product.title,
        text: message,
      };

      // 1. Try sharing all prepared images (up to 10)
      let currentFiles = preparedFiles;
      if (navigator.canShare && navigator.canShare({ ...basePayload, files: currentFiles }) && navigator.share) {
        await navigator.share({ ...basePayload, files: currentFiles });
        setImageShareState('shared');
        setTimeout(() => setImageShareState('idle'), 1800);
        return;
      }

      // 2. Fallback: Try sharing just the first 3 images
      if (currentFiles.length > 3) {
        currentFiles = currentFiles.slice(0, 3);
        if (navigator.canShare({ ...basePayload, files: currentFiles })) {
          await navigator.share({ ...basePayload, files: currentFiles });
          setImageShareState('shared');
          setTimeout(() => setImageShareState('idle'), 1800);
          return;
        }
      }

      // 3. Last resort fallback: Try sharing just the PRIMARY image (the one the user is looking at)
      if (currentFiles.length > 1) {
        currentFiles = currentFiles.slice(0, 1);
        if (navigator.canShare({ ...basePayload, files: currentFiles })) {
          await navigator.share({ ...basePayload, files: currentFiles });
          setImageShareState('shared');
          setTimeout(() => setImageShareState('idle'), 1800);
          return;
        }
      }

      // 4. Final fallback for browsers that don't support file sharing at all
      setImageShareState('unsupported');
      window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => setImageShareState('idle'), 2600);
    } catch (error) {
      console.error('Web Share API error:', error);
      setImageShareState('failed');
      window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => setImageShareState('idle'), 2600);
    }
  }

  const modal = open ? (
    <div className="modal-backdrop reseller-whatsapp-backdrop" onClick={handleClose}>
      <div className="reseller-share-modal" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="icon-button modal-close" onClick={handleClose} aria-label="Close reseller share">
          <X size={18} />
        </button>

        <div className="reseller-share-head">
          <span>Reseller WhatsApp Share</span>
          <h3>{product.title}</h3>
          <p>Creates a customer message without website links or supplier details.</p>
        </div>

        <div className="reseller-share-summary">
          <div>
            <span>Your price</span>
            <strong>{formatMoney(basePrice)} / pc</strong>
          </div>
          <div>
            <span>Customer price</span>
            <strong>{formatMoney(customerPriceValue)} / pc</strong>
          </div>
          <div>
            <span>{String(product?.category || '').toLowerCase() === 'under 999' ? 'Total' : 'Set total'}</span>
            <strong>{formatMoney(customerPriceValue * safeQuantity)}</strong>
          </div>
        </div>

        <div className="reseller-share-controls">
          <div className="reseller-control-group">
            <span className="reseller-control-label">Markup type</span>
            <div className="reseller-markup-tabs" data-active={mode}>
              <button type="button" className={mode === 'percentage' ? 'active' : ''} onClick={() => { setMode('percentage'); setCustomMessage(null); }}>%</button>
              <button type="button" className={mode === 'amount' ? 'active' : ''} onClick={() => { setMode('amount'); setCustomMessage(null); }}>+ Amount</button>
              <button type="button" className={mode === 'final' ? 'active' : ''} onClick={() => { setMode('final'); setCustomMessage(null); }}>Final</button>
            </div>
          </div>

          <div className="reseller-control-group">
            <span className="reseller-control-label">
              {mode === 'percentage' ? 'Markup percentage' : mode === 'final' ? 'Final customer price' : 'Markup amount'}
            </span>
            <input
              type="number"
              min="0"
              step={mode === 'percentage' ? '1' : '10'}
              value={markupValue}
              onChange={(event) => {
                setMarkupValue(event.target.value);
                setCustomMessage(null);
              }}
            />
          </div>
        </div>

        <div className="reseller-message-preview">
          <div className="reseller-preview-head">
            <label htmlFor={previewTextareaId} className="reseller-control-label">
              WhatsApp message preview
            </label>
            {customMessage !== null && (
              <button
                type="button"
                className="reseller-reset-btn"
                onClick={() => setCustomMessage(null)}
              >
                Reset
              </button>
            )}
          </div>
          <div className="reseller-preview-box">
            <textarea
              id={previewTextareaId}
              rows={10}
              value={message}
              onChange={(event) => setCustomMessage(event.target.value)}
            />
          </div>
        </div>

        <div className="reseller-share-actions">
          <button type="button" className="secondary-button" onClick={copyMessage}>
            {copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy Description'}
          </button>
          <button 
            type="button" 
            className="primary-button" 
            onClick={shareImageAndMessage} 
            disabled={imageShareState === 'preparing' || (isPreparingImages && preparedFiles.length === 0)}
          >
            {imageShareState === 'shared' ? 'Shared!' : 
             imageShareState === 'preparing' ? 'Sharing...' : 
             isPreparingImages ? `Preparing (${preparedFiles.length}/${shareImages.length})` :
             'Share Catalogue'}
          </button>
        </div>
        {isPreparingImages && (
          <p style={{ fontSize: 'var(--small-size)', fontWeight: 'var(--fw-small)', color: 'var(--muted)', marginTop: '8px', textAlign: 'center' }}>
            Fetching {shareImages.length} images for high-quality sharing...
          </p>
        )}
        {(imageShareState === 'unsupported' || imageShareState === 'failed') && (
          <p className="reseller-share-footnote">
            This browser could not attach the image automatically, so WhatsApp opened with the message text.
          </p>
        )}
      </div>
    </div>
  ) : null;

  return (
    <>
      {showTrigger && (
        <button
          type="button"
          className={triggerClassName}
          onClick={(e) => {
            if (onClick) onClick(e);
            setInternalOpen(true);
          }}
        >
          <Share2 size={18} /> {triggerLabel}
        </button>
      )}
      {modal && typeof document !== 'undefined' ? createPortal(modal, document.body) : modal}
    </>
  );
}
