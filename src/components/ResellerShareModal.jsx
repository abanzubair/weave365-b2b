import React, { useState, useMemo, useEffect } from 'react';
import '../styles/resellerShareModal.css';
import { createPortal } from 'react-dom';
import { X, Copy, Check, Calculator, IndianRupee, Percent, ExternalLink, Store, Globe } from './icons.jsx';
import { resellerService, normalizeWebsiteUrl } from '../services/resellerService';
import { supabase } from '../supabaseClient';
import { formatMoney, customerPrice } from '../utils/priceUtils';
import { storeConfig } from '../config.js';
import { WhatsappIcon } from './WhatsappIcon.jsx';
import { trackWhatsAppClick } from '../utils/analytics.js';

/**
 * Modal for resellers to add a product to their external website catalog.
 */
export function ResellerShareModal({ product, variant, user, priceAccess, onClose }) {
  const [markupType, setMarkupType] = useState('percentage');
  const [markupValue, setMarkupValue] = useState(20);
  const [isCreating, setIsCreating] = useState(false);
  const [done, setDone] = useState(false);
  const [storeSlug, setStoreSlug] = useState(null);
  const [copied, setCopied] = useState(false);
  const [customDomain, setCustomDomain] = useState(null);

  // Load the reseller's storefront settings
  useEffect(() => {
    async function loadStorefront() {
      let uid = user?.id;
      if (!uid) {
        const { data: { session } } = await supabase.auth.getSession();
        uid = session?.user?.id;
      }
      if (!uid) return;

      const { data } = await resellerService.getStorefront(uid);
      if (data?.slug) {
        setStoreSlug(data.slug);
      }
      if (data?.custom_domain) {
        setCustomDomain(data.custom_domain);
      }
    }
    loadStorefront();
  }, [user?.id]);

  const basePrice = useMemo(() => {
    const prices = variant?.prices || product?.variants?.[0]?.prices || {};
    const wholesalePrice = Number(prices.mrp || prices.offer || 0);
    return Number(prices.b2r || prices.single || prices.reseller || wholesalePrice || product?.resellerPrice || product?.mrp || product?.price || 0);
  }, [product, variant]);

  const calculatedCustomerPrice = useMemo(() => {
    if (markupType === 'percentage') return Math.round(basePrice * (1 + markupValue / 100));
    if (markupType === 'fixed_amount') return Math.round(basePrice + Number(markupValue));
    return Math.round(Number(markupValue));
  }, [basePrice, markupType, markupValue]);

  const siteOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://www.weave365.com';
  const rawWebsiteUrl = customDomain || (storeSlug ? `${siteOrigin}/store/${encodeURIComponent(storeSlug)}` : '');
  const externalWebsiteUrl = rawWebsiteUrl ? normalizeWebsiteUrl(rawWebsiteUrl) : '';

  const handleAdd = async () => {
    if (priceAccess?.isDropOff || priceAccess?.isLocked || priceAccess?.accountLocked) {
      alert('Please complete your profile to add products to your boutique website.');
      return;
    }
    let uid = user?.id;
    if (!uid) {
      const { data: { session } } = await supabase.auth.getSession();
      uid = session?.user?.id;
    }
    if (!uid) {
      alert('Please log in to add products to your boutique website.');
      return;
    }

    setIsCreating(true);
    try {
      const { error } = await resellerService.addToCatalog(uid, {
        title: product.title,
        markupType,
        markupValue: Number(markupValue),
        productId: product.id,
        variantCode: variant?.code || product.variants?.[0]?.code,
        basePrice,
        customerPrice: calculatedCustomerPrice,
        images: product.images || (product.image ? [product.image] : []),
        category: product.category || 'Saree',
        fabric: product.fabric || 'Pure Silk',
      });
      if (error) throw error;
      setDone(true);
    } catch (err) {
      console.error('Error adding to catalog:', err);
      alert('Failed to add product: ' + (err.message || 'Please try again.'));
    } finally {
      setIsCreating(false);
    }
  };

  const copyToClipboard = () => {
    if (!externalWebsiteUrl) return;
    navigator.clipboard.writeText(externalWebsiteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const modal = (
    <div className="reseller-modal-overlay" onClick={onClose}>
      <div className="reseller-modal" onClick={e => e.stopPropagation()}>
        
        <div className="reseller-modal-header">
          <h2><Store size={18} /> Add to My Website</h2>
          <button type="button" onClick={onClose} className="reseller-modal-close" aria-label="Close modal"><X size={18} /></button>
        </div>

        <div className="reseller-modal-content">
          {!priceAccess?.resellerDashboardEnabled ? (
            <div className="reseller-activation-card">
              <div className="reseller-activation-icon">
                <Store size={22} />
              </div>
              <h3 className="reseller-activation-title">
                Activate Website Builder
              </h3>
              <p className="reseller-activation-desc">
                Publish curated catalogs to your website with custom profit margins. Connect with our team on WhatsApp to activate.
              </p>
              <a
                href={`https://wa.me/${storeConfig.whatsapp || ''}?text=${encodeURIComponent('Hi Weave 365, I would like to inquire about activating my website builder.')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="reseller-activation-btn"
                onClick={() => trackWhatsAppClick({ source: 'reseller_share_modal_activate' })}
              >
                <WhatsappIcon size={18} />
                <span>Inquire & Activate</span>
              </a>
            </div>
          ) : !done ? (
            <>
              <div className="reseller-price-preview">
                <div className="reseller-price-box base">
                  <span>Your Base Price</span>
                  <strong>{formatMoney(basePrice)}</strong>
                </div>
                <div className="reseller-price-box customer">
                  <span>Customer Price</span>
                  <strong>{formatMoney(calculatedCustomerPrice)}</strong>
                </div>
              </div>

              <div className="reseller-form-group">
                <label>Pricing Markup</label>
                <div className="reseller-markup-selector">
                  <button type="button" onClick={() => setMarkupType('percentage')} className={`reseller-markup-btn ${markupType === 'percentage' ? 'active' : ''}`}>
                    <Percent size={14} /> Percentage
                  </button>
                  <button type="button" onClick={() => setMarkupType('fixed_amount')} className={`reseller-markup-btn ${markupType === 'fixed_amount' ? 'active' : ''}`}>
                    <IndianRupee size={14} /> Fixed
                  </button>
                  <button type="button" onClick={() => setMarkupType('exact_price')} className={`reseller-markup-btn ${markupType === 'exact_price' ? 'active' : ''}`}>
                    <Calculator size={14} /> Exact
                  </button>
                </div>

                <div className="reseller-input-with-icon" style={{ marginTop: '0.5rem' }}>
                  <div className="reseller-input-icon">
                    {markupType === 'percentage' ? <Percent size={14} /> : <IndianRupee size={14} />}
                  </div>
                  <input type="number" value={markupValue} onChange={e => setMarkupValue(e.target.value)} placeholder="Enter value" />
                </div>
                <p className="reseller-form-hint">
                  {markupType === 'percentage' && `Adds ${markupValue}% profit to your base cost.`}
                  {markupType === 'fixed_amount' && `Adds ${formatMoney(markupValue)} profit to your base cost.`}
                  {markupType === 'exact_price' && `Customer price set to ${formatMoney(markupValue)}.`}
                </p>
              </div>

              <button type="button" onClick={handleAdd} disabled={isCreating} className="reseller-btn-primary" style={{ width: '100%' }}>
                {isCreating ? 'Adding Product…' : `Publish to My Website — ${formatMoney(calculatedCustomerPrice)}`}
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="reseller-success-box">
                <div className="reseller-success-icon"><Check size={20} strokeWidth={3} /></div>
                <h3>Product Added Successfully!</h3>
                <p>This product is now active in your reseller catalog with your custom markup price of <strong>{formatMoney(calculatedCustomerPrice)}</strong>.</p>
              </div>

              {externalWebsiteUrl ? (
                <>
                  <div className="reseller-form-group">
                    <label>Your Connected Website</label>
                    <div className="reseller-copy-row">
                      <input type="text" readOnly value={externalWebsiteUrl} />
                      <button type="button" onClick={copyToClipboard} className="reseller-btn-primary" style={{ padding: '0.5rem 0.75rem', whiteSpace: 'nowrap' }}>
                        {copied ? <><Check size={16} /> Copied</> : <><Copy size={16} /> Copy</>}
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <a 
                      href={`https://wa.me/?text=${encodeURIComponent(`Check out our new collection at: ${externalWebsiteUrl}`)}`}
                      target="_blank" rel="noopener noreferrer"
                      className="reseller-btn-whatsapp"
                    >
                      WhatsApp
                    </a>
                    <a href={externalWebsiteUrl} target="_blank" rel="noopener noreferrer" className="reseller-btn-outline" style={{ justifyContent: 'center' }}>
                      <ExternalLink size={16} /> Visit Website
                    </a>
                  </div>
                </>
              ) : (
                <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--slate-200)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--slate-600)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', fontWeight: 600, color: 'var(--slate-900)' }}>
                    <Globe size={16} /> Set Your Website Link
                  </div>
                  <p style={{ margin: 0, fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', lineHeight: '1.4' }}>
                    You can link your external store in <strong>Account → Build Your Own Website</strong> to enable instant website previews and automatic share links.
                  </p>
                </div>
              )}
              
              <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--slate-500)', fontWeight: '600', cursor: 'pointer', fontSize: 'var(--button-size)', marginTop: '0.5rem' }}>
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
