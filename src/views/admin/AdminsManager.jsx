/**
 * @file AdminsManager.jsx
 * @description Admin Panel Management View for Administrator Accounts & Roles.
 * Displays authorized admin personnel, email access list, security privileges,
 * and direct Reseller Dashboard & Storefront enablement toggles.
 * 
 * @module views/admin/AdminsManager
 */

import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  UserCheck,
  Mail,
  Shield,
  CheckCircle2,
  Search,
  Copy,
  Check,
  Globe,
  ExternalLink,
} from '../../components/icons.jsx';
import { adminEmails } from '../../config.js';
import { isAdminUser, AdminLoadingScreen } from './AdminShared.jsx';

export default function AdminsManager({ adminData, user, toggleResellerDashboard, loading = false }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(null);

  const storefrontsByReseller = useMemo(() => {
    const list = adminData?.optional?.boutique_tenants || adminData?.optional?.reseller_storefronts || [];
    const map = {};
    list.forEach((sf) => {
      const rid = sf?.reseller_id || sf?.owner_id || sf?.about_text?.match(/"reseller_id":"([^"]+)"/)?.[1];
      if (rid) {
        map[rid] = sf;
      }
    });
    return map;
  }, [adminData?.optional?.boutique_tenants, adminData?.optional?.reseller_storefronts]);

  const adminList = useMemo(() => {
    const configuredEmails = adminEmails.map((e) => String(e).toLowerCase().trim()).filter(Boolean);
    const profiles = adminData.profiles || [];

    // Find profiles that match configured admin emails or have role === 'admin'
    const matchedProfiles = profiles.filter((p) => {
      const pEmail = String(p.email || '').toLowerCase().trim();
      return configuredEmails.includes(pEmail) || p.role === 'admin' || isAdminUser(p);
    });

    // Also include any configured emails that might not have a profile row yet
    const foundEmails = new Set(matchedProfiles.map((p) => String(p.email || '').toLowerCase().trim()));
    const extraAdmins = configuredEmails
      .filter((e) => !foundEmails.has(e))
      .map((email, idx) => ({
        id: `config-admin-${idx}`,
        email,
        full_name: email.split('@')[0],
        business_name: 'Weave365 System Administrator',
        role: 'admin',
        is_configured_only: true,
        reseller_dashboard_enabled: false,
      }));

    const combined = [...matchedProfiles, ...extraAdmins];

    if (!searchQuery.trim()) return combined;
    const q = searchQuery.toLowerCase().trim();
    return combined.filter((adm) => {
      const name = String(adm.full_name || adm.business_name || '').toLowerCase();
      const email = String(adm.email || '').toLowerCase();
      return name.includes(q) || email.includes(q);
    });
  }, [adminData.profiles, searchQuery]);

  const handleCopyEmail = (email) => {
    if (!email) return;
    navigator.clipboard.writeText(email);
    setCopiedEmail(email);
    setTimeout(() => setCopiedEmail(null), 1800);
  };

  if (loading) {
    return (
      <AdminLoadingScreen
        title="Loading Administrator Accounts..."
        subtitle="Fetching admin permissions, roles, and security access…"
      />
    );
  }

  return (
    <div className="admin-page-container" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--admin-space-5)' }}>
      {/* Header Bar */}
      <div className="dashtar-card" style={{ padding: 'var(--admin-space-5) var(--admin-space-6)', background: 'var(--admin-surface)', borderRadius: 'var(--admin-radius-lg)', border: '1px solid var(--admin-border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--admin-space-4)' }}>
          <div>
            <h2 style={{ fontSize: 'clamp(var(--text-lg), 2.5vw, var(--text-xl))', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-heading)', margin: 0, display: 'flex', alignItems: 'center', gap: 'var(--admin-space-2)' }}>
              <ShieldCheck size={22} style={{ color: 'var(--admin-info)' }} />
              Administrator Accounts & Security
            </h2>
            <p style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', margin: 'var(--admin-space-1) 0 0 0' }}>
              Manage privileged admin personnel, security access, and direct Reseller Dashboard / Storefront toggles.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--admin-space-2)' }}>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-success-text)', background: 'var(--admin-success-bg)', padding: 'var(--admin-space-1) var(--admin-space-2)', borderRadius: 'var(--admin-radius-sm)', border: '1px solid var(--admin-success-border)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <CheckCircle2 size={13} /> {adminList.length} Active {adminList.length === 1 ? 'Admin' : 'Admins'}
            </span>
          </div>
        </div>
      </div>

      {/* Admin Stats & Privileges Info */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 'var(--admin-space-4)' }}>
        <div className="dashtar-card" style={{ padding: 'var(--admin-space-4) var(--admin-space-5)', background: 'var(--admin-surface)', borderRadius: 'var(--admin-radius-lg)', border: '1px solid var(--admin-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--admin-space-2)' }}>
            <div style={{ width: 'var(--admin-space-10)', height: 'var(--admin-space-10)', borderRadius: 'var(--admin-radius-md)', background: 'var(--admin-info-bg)', color: 'var(--admin-info)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <UserCheck size={20} />
            </div>
            <div>
              <div style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Logged-In Session</div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-heading)', marginTop: '2px' }}>
                {user?.email || 'Admin'}
              </div>
            </div>
          </div>
        </div>

        <div className="dashtar-card" style={{ padding: 'var(--admin-space-4) var(--admin-space-5)', background: 'var(--admin-surface)', borderRadius: 'var(--admin-radius-lg)', border: '1px solid var(--admin-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--admin-space-2)' }}>
            <div style={{ width: 'var(--admin-space-10)', height: 'var(--admin-space-10)', borderRadius: 'var(--admin-radius-md)', background: 'var(--admin-success-bg)', color: 'var(--admin-success)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Shield size={20} />
            </div>
            <div>
              <div style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Security Privilege</div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-heading)', marginTop: '2px' }}>
                Full Read & Write Master Access
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="dashtar-card" style={{ padding: 'var(--admin-space-3) var(--admin-space-5)', background: 'var(--admin-surface)', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)', display: 'flex', alignItems: 'center', gap: 'var(--admin-space-2)' }}>
        <Search size={16} style={{ color: 'var(--admin-text-dim)', flexShrink: 0 }} />
        <input
          type="text"
          placeholder="Search admin by name or email..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ border: 'none', outline: 'none', width: '100%', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-heading)', background: 'transparent' }}
        />
      </div>

      {/* Admin Table */}
      <div className="dashtar-card" style={{ background: 'var(--admin-surface)', borderRadius: 'var(--admin-radius-lg)', border: '1px solid var(--admin-border)', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: 'var(--admin-surface-subtle)', borderBottom: '1px solid var(--admin-border)' }}>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Admin User</th>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Email Address</th>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Role</th>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Reseller Dashboard</th>
                <th style={{ padding: 'var(--admin-space-3) var(--admin-space-4)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {adminList.map((adm) => {
                const isCurrentUser = String(adm.email || '').toLowerCase() === String(user?.email || '').toLowerCase();
                const isCopied = copiedEmail === adm.email;

                const storefront = storefrontsByReseller[adm.id] || (adm.user_id ? storefrontsByReseller[adm.user_id] : null);
                const storeSlug = storefront?.slug || adm.reseller_slug || adm.store_slug;
                const rawCustomDomain = storefront?.custom_domain || adm.custom_domain;
                const storeUrl = rawCustomDomain
                  ? (rawCustomDomain.startsWith('http') ? rawCustomDomain : `https://${rawCustomDomain}`)
                  : (storeSlug ? `/s/${storeSlug}` : null);
                const storeDisplayName = storefront?.store_name || (storeSlug ? `/s/${storeSlug}` : 'View Store');

                return (
                  <tr key={adm.id || adm.email} style={{ borderBottom: '1px solid var(--admin-surface-muted)' }}>
                    <td style={{ padding: '14px var(--admin-space-4)', verticalAlign: 'middle' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--admin-space-2)' }}>
                        <div style={{ width: '34px', height: '34px', borderRadius: 'var(--admin-radius-full)', background: 'var(--admin-surface-muted)', border: '1px solid var(--admin-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-secondary)', fontSize: 'var(--text-sm)' }}>
                          {(adm.full_name || adm.email || 'A').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontWeight: 'var(--fw-semibold)', color: 'var(--admin-text-heading)', fontSize: 'var(--text-sm)' }}>
                            {adm.full_name || adm.email.split('@')[0]}
                            {isCurrentUser && (
                              <span style={{ marginLeft: 'var(--admin-space-1)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-info)', background: 'var(--admin-info-bg)', padding: '1px var(--admin-space-1)', borderRadius: 'var(--admin-radius-xs)', border: '1px solid var(--admin-info-border)' }}>
                                You
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>
                            {adm.business_name || 'Weave365 Administrator'}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td style={{ padding: '14px var(--admin-space-4)', verticalAlign: 'middle' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--admin-space-1)', color: 'var(--admin-text-secondary)', fontWeight: 'var(--fw-medium)' }}>
                        <Mail size={13} style={{ color: 'var(--admin-text-dim)' }} />
                        <span>{adm.email}</span>
                      </div>
                    </td>

                    <td style={{ padding: '14px var(--admin-space-4)', verticalAlign: 'middle' }}>
                      <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', color: 'var(--admin-metric-purple)', background: 'var(--admin-metric-purple-bg)', padding: '3px var(--admin-space-2)', borderRadius: 'var(--admin-radius-sm)', border: '1px solid var(--admin-metric-purple-border)', display: 'inline-flex', alignItems: 'center', gap: 'var(--admin-space-1)' }}>
                        <Shield size={11} /> Super Admin
                      </span>
                    </td>

                    <td style={{ padding: '14px var(--admin-space-4)', verticalAlign: 'middle' }}>
                      <div className="reseller-dashboard-cell">
                        <div className="reseller-dashboard-status-row">
                          <span className={`reseller-dashboard-status ${adm.reseller_dashboard_enabled ? 'enabled' : 'disabled'}`}>
                            {adm.reseller_dashboard_enabled ? 'Enabled' : 'Disabled'}
                          </span>
                          {toggleResellerDashboard && (
                            <button
                              type="button"
                              onClick={() => toggleResellerDashboard(adm, !adm.reseller_dashboard_enabled)}
                              className={`admin-action-link-btn ${adm.reseller_dashboard_enabled ? 'btn-disable' : 'btn-enable'}`}
                            >
                              {adm.reseller_dashboard_enabled ? 'Disable' : 'Enable'}
                            </button>
                          )}
                        </div>
                        {storeUrl && (
                          <a
                            href={storeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="reseller-website-link"
                            title={`Open reseller storefront: ${storeDisplayName} (${storeUrl})`}
                          >
                            <Globe size={12} className="reseller-website-icon" />
                            <span className="reseller-website-text">{storeDisplayName}</span>
                            <ExternalLink size={11} className="reseller-website-ext-icon" />
                          </a>
                        )}
                      </div>
                    </td>

                    <td style={{ padding: '14px var(--admin-space-4)', verticalAlign: 'middle', textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => handleCopyEmail(adm.email)}
                        style={{ background: 'var(--admin-surface)', border: '1px solid var(--admin-border-strong)', borderRadius: 'var(--admin-radius-sm)', padding: 'var(--admin-space-1) var(--admin-space-2)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-medium)', color: 'var(--admin-text-secondary)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 'var(--admin-space-1)' }}
                        title="Copy Admin Email"
                      >
                        {isCopied ? <Check size={12} style={{ color: 'var(--admin-success)' }} /> : <Copy size={12} />}
                        <span>{isCopied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}

              {adminList.length === 0 && (
                <tr>
                  <td colSpan="5" style={{ padding: 'var(--admin-space-12) var(--admin-space-4)', textAlign: 'center', color: 'var(--admin-text-muted)' }}>
                    No admin accounts found matching "{searchQuery}".
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
