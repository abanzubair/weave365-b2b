/**
 * @file ResellerDashboard.jsx
 * @description The reseller business center control view. Integrates external website settings,
 * catalog management, and API endpoints for boutique reseller operations.
 * 
 * @module views/ResellerDashboard
 */

import React, { useState, useEffect } from 'react';
import { 
  ExternalLink, 
  ArrowLeft, 
  ShieldCheck,
  Globe,
  Store
} from '../components/icons.jsx';
import { ResellerTools } from '../components/ResellerTools.jsx';
import { ResellerUpgradeCard } from '../components/ResellerUpgradeCard.jsx';
import { resellerService, normalizeWebsiteUrl } from '../services/resellerService';

export function ResellerDashboard({ user, buyerProfile, navigate }) {
  const [storefront, setStorefront] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStorefront() {
      if (!user?.id) return;
      setLoading(true);
      try {
        const { data } = await resellerService.getStorefront(user.id);
        if (data) setStorefront(data);
      } catch (err) {
        console.error('Error loading storefront:', err);
      } finally {
        setLoading(false);
      }
    }
    loadStorefront();
  }, [user?.id]);

  if (!user) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh', padding: '2rem' }}>
        <div style={{ textAlign: 'center', padding: '3rem', maxWidth: '450px', background: 'var(--color-bg-surface)', borderRadius: '12px', border: '1px solid var(--color-border-default)', boxShadow: 'var(--shadow-sm)' }}>
          <Store size={40} style={{ color: 'var(--brand-primary)', marginBottom: '1rem' }} />
          <h2 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.5rem', color: 'var(--ink)' }}>Login Required</h2>
          <p style={{ color: 'var(--muted)', marginBottom: '1.5rem', fontSize: 'var(--text-base)' }}>Please log in to access your website builder.</p>
          <button type="button" className="primary-button" style={{ width: '100%' }} onClick={() => navigate('account')}>
            Go to Account Login
          </button>
        </div>
      </div>
    );
  }

  const isResellerEnabled = Boolean(
    buyerProfile?.reseller_dashboard_enabled === true ||
    user?.user_metadata?.reseller_dashboard_enabled === true ||
    user?.user_metadata?.buyer_profile?.reseller_dashboard_enabled === true
  );

  if (!isResellerEnabled) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--slate-50)', paddingBottom: '4rem' }}>
        <header style={{ background: 'var(--color-bg-surface)', borderBottom: '1px solid var(--color-border-default)', padding: '1rem 2rem', position: 'sticky', top: 0, zIndex: 50 }}>
          <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button 
              type="button" 
              onClick={() => navigate('account')} 
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'var(--slate-100)', border: '1px solid var(--color-border-default)', borderRadius: 'var(--radius-btn)', padding: '6px 12px', fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--slate-700)', cursor: 'pointer' }}
            >
              <ArrowLeft size={15} /> Back to My Account
            </button>
          </div>
        </header>

        <main style={{ maxWidth: '1000px', margin: '2rem auto', padding: '0 1.5rem' }}>
          <ResellerUpgradeCard user={user} buyerProfile={buyerProfile} />
        </main>
      </div>
    );
  }

  const siteOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://www.weave365.com';
  const rawWebsiteUrl = storefront?.custom_domain || (storefront?.slug ? `${siteOrigin}/store/${encodeURIComponent(storefront.slug)}` : '');
  const externalWebsiteUrl = rawWebsiteUrl ? normalizeWebsiteUrl(rawWebsiteUrl) : '';

  return (
    <div style={{ minHeight: '100vh', background: 'var(--slate-50)', paddingBottom: '4rem' }}>
      {/* Top Breadcrumb & Action Bar */}
      <header style={{ background: 'var(--color-bg-surface)', borderBottom: '1px solid var(--color-border-default)', padding: '1rem 2rem', position: 'sticky', top: 0, zIndex: 50 }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button 
              type="button" 
              onClick={() => navigate('account')} 
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'var(--slate-100)', border: '1px solid var(--color-border-default)', borderRadius: 'var(--radius-btn)', padding: '6px 12px', fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--slate-700)', cursor: 'pointer' }}
            >
              <ArrowLeft size={15} /> Back to My Account
            </button>
            <span style={{ color: 'var(--slate-300)' }}>|</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Globe size={18} style={{ color: 'var(--brand-primary)' }} />
              <strong style={{ color: 'var(--slate-900)', fontSize: 'var(--text-base)' }}>{storefront?.store_name || 'Build Your Own Website'}</strong>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {externalWebsiteUrl && (
              <a 
                href={externalWebsiteUrl} 
                target="_blank" 
                rel="noopener noreferrer" 
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'var(--brand-primary)', color: 'var(--color-text-inverse)', textDecoration: 'none', padding: '6px 14px', borderRadius: '6px', fontSize: 'var(--text-sm)', fontWeight: 600 }}
              >
                <Globe size={14} /> Open Live Website <ExternalLink size={14} />
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main style={{ maxWidth: '1100px', margin: '2rem auto', padding: '0 1.5rem' }}>
        <div style={{ marginBottom: '2rem' }}>
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'var(--h1-size)', fontWeight: 'var(--h1-weight)', color: 'var(--ink)', margin: '0 0 0.25rem 0' }}>
            Build Your Own Website
          </h1>
          <p style={{ color: 'var(--muted)', fontSize: 'var(--text-base)', margin: 0 }}>
            Manage your boutique website template, sync sarees directly from Weave365, and customize retail profit markups.
          </p>
        </div>

        <div style={{ background: 'var(--color-bg-surface)', borderRadius: '12px', boxShadow: 'var(--shadow-sm)', padding: '1.5rem', border: '1px solid var(--color-border-default)' }}>
          <ResellerTools user={user} buyerProfile={buyerProfile} />
        </div>

        <div style={{ marginTop: '3rem', display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--slate-500)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', justifyContent: 'center' }}>
          <ShieldCheck size={18} style={{ color: 'var(--emerald-600)' }} />
          <span>Your business data is secure. Products synced to your external website are served with your customized retail markup.</span>
        </div>
      </main>
    </div>
  );
}

