import { useState, useEffect, useMemo } from 'react';
import {
  Users,
  RefreshCw,
  Search,
  AlertTriangle,
  Check,
  X,
  CreditCard,
  DollarSign,
  TrendingUp,
  Eye,
  Globe,
  Smartphone,
  Laptop
} from '../../components/icons.jsx';
import { isSupabaseConfigured, supabase } from '../../supabaseClient.js';
import { formatMoney } from '../../storefrontShared.jsx';
import AdminLoadingScreen from './AdminLoadingScreen.jsx';

/**
 * Parses user agent and referrer string to detect origin social media & device type
 */
export function parseClickMetadata(referrer, userAgent) {
  let source = 'Direct / App Link';
  let sourceBadgeBg = '#f1f5f9';
  let sourceBadgeColor = '#475569';
  let sourceIcon = '🔗';

  if (referrer) {
    const refLower = referrer.toLowerCase();
    if (refLower.includes('instagram')) {
      source = 'Instagram';
      sourceBadgeBg = '#fdf2f8';
      sourceBadgeColor = '#db2777';
      sourceIcon = '📷';
    } else if (refLower.includes('facebook') || refLower.includes('fb.')) {
      source = 'Facebook';
      sourceBadgeBg = '#eff6ff';
      sourceBadgeColor = '#2563eb';
      sourceIcon = '📘';
    } else if (refLower.includes('youtube') || refLower.includes('youtu.be')) {
      source = 'YouTube';
      sourceBadgeBg = '#fef2f2';
      sourceBadgeColor = '#dc2626';
      sourceIcon = '▶️';
    } else if (refLower.includes('twitter') || refLower.includes('t.co') || refLower.includes('x.com')) {
      source = 'X (Twitter)';
      sourceBadgeBg = '#f8fafc';
      sourceBadgeColor = '#0f172a';
      sourceIcon = '🐦';
    } else if (refLower.includes('google')) {
      source = 'Google Search';
      sourceBadgeBg = '#f0fdf4';
      sourceBadgeColor = '#16a34a';
      sourceIcon = '🔍';
    } else if (refLower.includes('whatsapp')) {
      source = 'WhatsApp';
      sourceBadgeBg = '#f0fdf4';
      sourceBadgeColor = '#15803d';
      sourceIcon = '💬';
    } else {
      try {
        const host = new URL(referrer).hostname.replace('www.', '');
        source = host;
        sourceBadgeBg = '#f1f5f9';
        sourceBadgeColor = '#334155';
        sourceIcon = '🌐';
      } catch (e) {
        source = 'Website Link';
        sourceBadgeBg = '#f1f5f9';
        sourceBadgeColor = '#334155';
        sourceIcon = '🌐';
      }
    }
  }

  let device = 'Desktop PC';
  let deviceType = 'desktop';
  let os = 'PC / Mac';
  if (userAgent) {
    const ua = userAgent;
    if (/iPhone/i.test(ua)) {
      device = 'iPhone';
      os = 'iOS';
      deviceType = 'mobile';
    } else if (/iPad/i.test(ua)) {
      device = 'iPad';
      os = 'iOS';
      deviceType = 'tablet';
    } else if (/Android/i.test(ua)) {
      deviceType = /Mobile/i.test(ua) ? 'mobile' : 'tablet';
      device = deviceType === 'mobile' ? 'Android Mobile' : 'Android Tablet';
      os = 'Android';
    } else if (/Mobile/i.test(ua)) {
      device = 'Mobile';
      os = 'Mobile OS';
      deviceType = 'mobile';
    } else if (/Macintosh|Mac OS/i.test(ua)) {
      device = 'Mac Desktop';
      os = 'macOS';
      deviceType = 'desktop';
    } else if (/Windows/i.test(ua)) {
      device = 'Windows PC';
      os = 'Windows';
      deviceType = 'desktop';
    } else if (/Linux/i.test(ua)) {
      device = 'Linux PC';
      os = 'Linux';
      deviceType = 'desktop';
    }
  }

  return { source, sourceIcon, sourceBadgeBg, sourceBadgeColor, device, os, deviceType };
}

export default function InfluencerManager({ loading: propsLoading = false } = {}) {
  const [activeSubTab, setActiveSubTab] = useState('applications'); // 'applications' | 'influencers' | 'referrals' | 'clicks'
  const [loading, setLoading] = useState(false);
  const isOverallLoading = loading || propsLoading;
  const [error, setError] = useState('');
  const [profiles, setProfiles] = useState([]);
  const [referrals, setReferrals] = useState([]);
  const [clicks, setClicks] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [editCommissionId, setEditCommissionId] = useState(null);
  const [commissionRateInput, setCommissionRateInput] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [inspectAffiliate, setInspectAffiliate] = useState(null);

  // Load all influencer data
  const loadData = async () => {
    if (!isSupabaseConfigured) {
      setError('Supabase is not configured.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      // 1. Fetch influencer profiles with user profiles joined
      const { data: profileData, error: profileErr } = await supabase
        .from('influencer_profiles')
        .select(`
          *,
          profiles:profiles!id (
            email,
            full_name,
            whatsapp,
            business_name
          )
        `)
        .order('created_at', { ascending: false });

      if (profileErr) throw profileErr;
      setProfiles(profileData || []);

      // 2. Fetch referrals with influencer details joined
      const { data: referralData, error: referralErr } = await supabase
        .from('influencer_referrals')
        .select(`
          *,
          influencer:influencer_profiles!influencer_id (
            referral_code,
            profiles:profiles!id (
              full_name,
              email
            )
          )
        `)
        .order('created_at', { ascending: false });

      if (referralErr) throw referralErr;
      setReferrals(referralData || []);

      // 3. Fetch link clicks with influencer details joined
      const { data: clickData, error: clickErr } = await supabase
        .from('influencer_clicks')
        .select(`
          *,
          influencer:influencer_profiles!influencer_id (
            referral_code,
            profiles:profiles!id (
              full_name,
              email
            )
          )
        `)
        .order('created_at', { ascending: false })
        .limit(1000);

      if (!clickErr) {
        setClicks(clickData || []);
      }
    } catch (err) {
      console.error('[InfluencerManager] Error loading influencer data:', err);
      setError(err.message || 'Failed to load influencer records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  // Handle application approval/rejection or status changes
  const handleStatusChange = async (influencerId, approve) => {
    setActionLoadingId(influencerId);
    try {
      if (approve) {
        // Approve application
        const { error: updateErr } = await supabase
          .from('influencer_profiles')
          .update({ is_approved: true })
          .eq('id', influencerId);

        if (updateErr) throw updateErr;
      } else {
        // Reject / delete profile
        const { error: deleteErr } = await supabase
          .from('influencer_profiles')
          .delete()
          .eq('id', influencerId);

        if (deleteErr) throw deleteErr;
      }
      await loadData();
    } catch (err) {
      console.error('[InfluencerManager] Error changing status:', err);
      alert(err.message || 'Failed to update status.');
    } finally {
      setActionLoadingId(null);
    }
  };

  // Update commission percentage rate
  const handleUpdateCommission = async (influencerId) => {
    const rate = parseFloat(commissionRateInput);
    if (isNaN(rate) || rate < 0 || rate > 100) {
      alert('Please enter a valid percentage between 0 and 100.');
      return;
    }
    setActionLoadingId(influencerId);
    try {
      const { error: updateErr } = await supabase
        .from('influencer_profiles')
        .update({ commission_percentage: rate })
        .eq('id', influencerId);

      if (updateErr) throw updateErr;
      setEditCommissionId(null);
      await loadData();
    } catch (err) {
      console.error('[InfluencerManager] Error updating commission percentage:', err);
      alert(err.message || 'Failed to update commission rate.');
    } finally {
      setActionLoadingId(null);
    }
  };

  // Process referral payout (mark as paid or cancel)
  const handleReferralStatus = async (referralId, status) => {
    setActionLoadingId(referralId);
    try {
      const { error: updateErr } = await supabase
        .from('influencer_referrals')
        .update({ status })
        .eq('id', referralId);

      if (updateErr) throw updateErr;
      await loadData();
    } catch (err) {
      console.error('[InfluencerManager] Error updating referral status:', err);
      alert(err.message || 'Failed to update referral.');
    } finally {
      setActionLoadingId(null);
    }
  };

  // Build aggregated metrics for link clicks per influencer
  const clicksPerInfluencer = useMemo(() => {
    const map = {};
    clicks.forEach((c) => {
      const infId = c.influencer_id;
      if (!infId) return;
      if (!map[infId]) {
        map[infId] = { total: 0, sources: {}, devices: { mobile: 0, desktop: 0 } };
      }
      map[infId].total += 1;
      const meta = parseClickMetadata(c.referrer, c.user_agent);
      map[infId].sources[meta.source] = (map[infId].sources[meta.source] || 0) + 1;
      if (meta.deviceType === 'mobile' || meta.deviceType === 'tablet') {
        map[infId].devices.mobile += 1;
      } else {
        map[infId].devices.desktop += 1;
      }
    });
    return map;
  }, [clicks]);

  // Overall traffic overview summary
  const trafficOverview = useMemo(() => {
    let totalVisits = clicks.length;
    let mobileCount = 0;
    let desktopCount = 0;
    const sources = {};

    clicks.forEach((c) => {
      const meta = parseClickMetadata(c.referrer, c.user_agent);
      sources[meta.source] = (sources[meta.source] || 0) + 1;
      if (meta.deviceType === 'mobile' || meta.deviceType === 'tablet') {
        mobileCount++;
      } else {
        desktopCount++;
      }
    });

    const topSources = Object.entries(sources)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      totalVisits,
      mobileCount,
      desktopCount,
      mobilePercent: totalVisits ? Math.round((mobileCount / totalVisits) * 100) : 0,
      desktopPercent: totalVisits ? Math.round((desktopCount / totalVisits) * 100) : 0,
      topSources,
    };
  }, [clicks]);

  // Calculate high-level statistics
  const stats = useMemo(() => {
    const activeInfluencers = profiles.filter(p => p.is_approved).length;
    const pendingApps = profiles.filter(p => !p.is_approved).length;
    
    // Total sales referred from approved commissions
    const totalSales = referrals
      .filter(r => r.status !== 'cancelled')
      .reduce((sum, r) => sum + (Number(r.sale_amount) || 0), 0);
      
    // Total commission payout (all and pending)
    const totalCommission = referrals
      .filter(r => r.status !== 'cancelled')
      .reduce((sum, r) => sum + (Number(r.commission_amount) || 0), 0);
      
    const pendingCommission = referrals
      .filter(r => r.status === 'pending')
      .reduce((sum, r) => sum + (Number(r.commission_amount) || 0), 0);

    return {
      activeInfluencers,
      pendingApps,
      totalSales,
      totalCommission,
      pendingCommission,
      totalVisits: clicks.length
    };
  }, [profiles, referrals, clicks]);

  // Filters logic
  const query = searchQuery.toLowerCase().trim();
  const filteredProfiles = profiles.filter(p => {
    const isApp = activeSubTab === 'applications' ? !p.is_approved : p.is_approved;
    const userProfile = p.profiles || {};
    const matchesSearch = !query ||
      (p.referral_code || '').toLowerCase().includes(query) ||
      (userProfile.full_name || '').toLowerCase().includes(query) ||
      (userProfile.email || '').toLowerCase().includes(query) ||
      (userProfile.whatsapp || '').includes(query);
    return isApp && matchesSearch;
  });

  const filteredReferrals = referrals.filter(r => {
    const matchesStatus = statusFilter === 'all' || r.status === statusFilter;
    const influencerCode = r.influencer?.referral_code || '';
    const buyerName = r.buyer_name || '';
    const matchesSearch = !query ||
      influencerCode.toLowerCase().includes(query) ||
      buyerName.toLowerCase().includes(query) ||
      (r.order_id || '').toLowerCase().includes(query) ||
      (r.inquiry_id || '').toLowerCase().includes(query);
    return matchesStatus && matchesSearch;
  });

  const filteredClicks = clicks.filter(c => {
    const code = c.influencer?.referral_code || '';
    const name = c.influencer?.profiles?.full_name || '';
    const meta = parseClickMetadata(c.referrer, c.user_agent);
    return !query ||
      code.toLowerCase().includes(query) ||
      name.toLowerCase().includes(query) ||
      meta.source.toLowerCase().includes(query) ||
      meta.device.toLowerCase().includes(query);
  });

  return (
    <div className="admin-influencer-tab" style={{ padding: '8px' }}>
      {/* 1. Header Section */}
      <div className="admin-ea-header" style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="admin-ea-header-left" style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <Users size={24} style={{ color: 'var(--admin-accent, #b78646)' }} />
          <div>
            <h2 className="admin-ea-title" style={{ fontSize: 'var(--admin-font-size-20, 1.25rem)', fontWeight: 700, color: 'var(--admin-text-heading, #0f172a)' }}>Affiliate Program Management</h2>
            <p className="admin-ea-subtitle" style={{ fontSize: 'var(--admin-font-size-14, 0.85rem)', color: 'var(--admin-text-muted, #64748b)' }}>
              Track referred customer traffic, social origins, device breakdowns, moderate applications, and manage commission payouts.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="admin-ea-refresh-btn"
          onClick={loadData}
          disabled={loading}
          style={{ display: 'flex', gap: '6px', alignItems: 'center', background: 'var(--admin-surface, #ffffff)', border: '1px solid var(--admin-border, #e2e8f0)', padding: '6px 12px', borderRadius: 'var(--admin-radius-sm, 6px)', fontSize: 'var(--admin-font-size-14, 0.85rem)', cursor: 'pointer' }}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <div className="admin-dashboard-stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div style={{ background: 'var(--admin-surface-subtle, #f8fafc)', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-md, 8px)', padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', flexShrink: 0, background: 'rgba(183, 134, 70, 0.1)', color: 'var(--admin-accent, #b78646)' }}>
            <Users size={20} />
          </div>
          <div>
            <span style={{ fontSize: 'var(--admin-font-size-12, 0.75rem)', color: 'var(--admin-text-muted, #64748b)', display: 'block' }}>Active Affiliates</span>
            <strong style={{ fontSize: 'var(--admin-font-size-20, 1.25rem)', color: 'var(--admin-text-heading, #0f172a)' }}>{stats.activeInfluencers}</strong>
            {stats.pendingApps > 0 && <small style={{ display: 'block', fontSize: 'var(--admin-font-size-10, 11px)', color: 'var(--admin-accent, #b78646)', fontWeight: 600 }}>{stats.pendingApps} Pending Apps</small>}
          </div>
        </div>

        <div style={{ background: 'var(--admin-surface-subtle, #f8fafc)', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-md, 8px)', padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', flexShrink: 0, background: 'rgba(37, 99, 235, 0.1)', color: 'var(--admin-info, #2563eb)' }}>
            <Eye size={20} />
          </div>
          <div>
            <span style={{ fontSize: 'var(--admin-font-size-12, 0.75rem)', color: 'var(--admin-text-muted, #64748b)', display: 'block' }}>Total Link Visits</span>
            <strong style={{ fontSize: 'var(--admin-font-size-20, 1.25rem)', color: 'var(--admin-info, #2563eb)' }}>{stats.totalVisits}</strong>
            <small style={{ display: 'block', fontSize: 'var(--admin-font-size-10, 11px)', color: 'var(--admin-text-muted, #64748b)' }}>{trafficOverview.mobilePercent}% Mobile</small>
          </div>
        </div>

        <div style={{ background: 'var(--admin-surface-subtle, #f8fafc)', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-md, 8px)', padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', flexShrink: 0, background: 'rgba(38, 166, 154, 0.1)', color: 'var(--admin-metric-teal, #26A69A)' }}>
            <TrendingUp size={20} />
          </div>
          <div>
            <span style={{ fontSize: 'var(--admin-font-size-12, 0.75rem)', color: 'var(--admin-text-muted, #64748b)', display: 'block' }}>Referred Sales Revenue</span>
            <strong style={{ fontSize: 'var(--admin-font-size-20, 1.25rem)', color: 'var(--admin-text-heading, #0f172a)' }}>{formatMoney(stats.totalSales)}</strong>
          </div>
        </div>

        <div style={{ background: 'var(--admin-surface-subtle, #f8fafc)', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-md, 8px)', padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', flexShrink: 0, background: 'rgba(21, 101, 192, 0.1)', color: 'var(--admin-metric-blue, #1565C0)' }}>
            <DollarSign size={20} />
          </div>
          <div>
            <span style={{ fontSize: 'var(--admin-font-size-12, 0.75rem)', color: 'var(--admin-text-muted, #64748b)', display: 'block' }}>Total Commissions</span>
            <strong style={{ fontSize: 'var(--admin-font-size-20, 1.25rem)', color: 'var(--admin-text-heading, #0f172a)' }}>{formatMoney(stats.totalCommission)}</strong>
          </div>
        </div>

        <div style={{ background: 'var(--admin-surface-subtle, #f8fafc)', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-md, 8px)', padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', flexShrink: 0, background: 'rgba(198, 40, 40, 0.1)', color: 'var(--admin-danger, #C62828)' }}>
            <CreditCard size={20} />
          </div>
          <div>
            <span style={{ fontSize: 'var(--admin-font-size-12, 0.75rem)', color: 'var(--admin-text-muted, #64748b)', display: 'block' }}>Unpaid / Pending Payouts</span>
            <strong style={{ fontSize: 'var(--admin-font-size-20, 1.25rem)', color: 'var(--admin-danger, #C62828)' }}>{formatMoney(stats.pendingCommission)}</strong>
          </div>
        </div>
      </div>

      {/* 3. Navigation Sub-Tabs */}
      <div className="admin-ea-status-filter" style={{ marginBottom: '16px', display: 'flex', borderBottom: '1px solid var(--admin-border, #e2e8f0)', paddingBottom: '1px', gap: '4px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`admin-ea-filter-btn ${activeSubTab === 'applications' ? 'active' : ''}`}
          onClick={() => { setActiveSubTab('applications'); setSearchQuery(''); }}
          style={{ padding: '8px 16px', borderBottom: activeSubTab === 'applications' ? '2px solid var(--admin-accent, #b78646)' : 'none', fontWeight: activeSubTab === 'applications' ? 600 : 400, color: activeSubTab === 'applications' ? 'var(--admin-accent, #b78646)' : 'var(--admin-text-muted, #64748b)', background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none', cursor: 'pointer' }}
        >
          Applications ({profiles.filter(p => !p.is_approved).length})
        </button>
        <button
          type="button"
          className={`admin-ea-filter-btn ${activeSubTab === 'influencers' ? 'active' : ''}`}
          onClick={() => { setActiveSubTab('influencers'); setSearchQuery(''); }}
          style={{ padding: '8px 16px', borderBottom: activeSubTab === 'influencers' ? '2px solid var(--admin-accent, #b78646)' : 'none', fontWeight: activeSubTab === 'influencers' ? 600 : 400, color: activeSubTab === 'influencers' ? 'var(--admin-accent, #b78646)' : 'var(--admin-text-muted, #64748b)', background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none', cursor: 'pointer' }}
        >
          Active Affiliates ({profiles.filter(p => p.is_approved).length})
        </button>
        <button
          type="button"
          className={`admin-ea-filter-btn ${activeSubTab === 'clicks' ? 'active' : ''}`}
          onClick={() => { setActiveSubTab('clicks'); setSearchQuery(''); }}
          style={{ padding: '8px 16px', borderBottom: activeSubTab === 'clicks' ? '2px solid var(--admin-accent, #b78646)' : 'none', fontWeight: activeSubTab === 'clicks' ? 600 : 400, color: activeSubTab === 'clicks' ? 'var(--admin-accent, #b78646)' : 'var(--admin-text-muted, #64748b)', background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none', cursor: 'pointer' }}
        >
          Link Visits & Traffic ({clicks.length})
        </button>
        <button
          type="button"
          className={`admin-ea-filter-btn ${activeSubTab === 'referrals' ? 'active' : ''}`}
          onClick={() => { setActiveSubTab('referrals'); setSearchQuery(''); }}
          style={{ padding: '8px 16px', borderBottom: activeSubTab === 'referrals' ? '2px solid var(--admin-accent, #b78646)' : 'none', fontWeight: activeSubTab === 'referrals' ? 600 : 400, color: activeSubTab === 'referrals' ? 'var(--admin-accent, #b78646)' : 'var(--admin-text-muted, #64748b)', background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none', cursor: 'pointer' }}
        >
          Referred Sales / Payouts ({referrals.length})
        </button>
      </div>

      {/* 4. Filter & Search Controls */}
      <div className="admin-ea-filters" style={{ display: 'flex', gap: '16px', marginBottom: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="admin-ea-search-wrap" style={{ flex: 1, minWidth: '250px', position: 'relative' }}>
          <Search size={14} className="admin-ea-search-icon" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--admin-text-muted, #64748b)' }} />
          <input
            type="search"
            className="admin-ea-search-input"
            placeholder={
              activeSubTab === 'clicks' 
                ? 'Search by code, influencer, social source, device…' 
                : activeSubTab === 'referrals' 
                  ? 'Search by code, buyer, order ID…' 
                  : 'Search by name, code, WhatsApp, email…'
            }
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{ width: '100%', padding: '8px 12px 8px 32px', borderRadius: 'var(--admin-radius-sm, 6px)', border: '1px solid var(--admin-border, #e2e8f0)', background: 'var(--admin-surface-subtle, #f8fafc)', fontSize: 'var(--admin-font-size-14, 0.85rem)' }}
          />
        </div>

        {activeSubTab === 'referrals' && (
          <div className="admin-ea-status-filter" style={{ display: 'flex', gap: '6px' }}>
            {['all', 'pending', 'paid', 'cancelled'].map(s => (
              <button
                key={s}
                type="button"
                className={`admin-ea-filter-btn ${statusFilter === s ? 'active' : ''}`}
                onClick={() => setStatusFilter(s)}
                style={{ padding: '6px 12px', borderRadius: 'var(--admin-radius-full, 20px)', fontSize: 'var(--admin-font-size-12, 0.75rem)', cursor: 'pointer', border: '1px solid var(--admin-border, #e2e8f0)', background: statusFilter === s ? 'var(--admin-accent, #b78646)' : 'var(--admin-surface, #ffffff)', color: statusFilter === s ? 'var(--admin-surface, #fff)' : 'var(--admin-text-heading, #0f172a)' }}
              >
                {s === 'all' ? 'All Status' : s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5. Error alerts */}
      {error && (
        <div className="admin-ea-error" style={{ background: 'var(--admin-danger-bg, #FFEBEE)', border: '1px solid rgba(198, 40, 40, 0.2)', padding: '12px', borderRadius: 'var(--admin-radius-sm, 6px)', color: 'var(--admin-danger, #C62828)', display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '16px', fontSize: 'var(--admin-font-size-14, 0.85rem)' }}>
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* 6. List and Table Rendering */}
      {isOverallLoading ? (
        <AdminLoadingScreen
          title="Loading Affiliate & Influencers..."
          subtitle="Fetching partner profiles, referral traffic, and commission stats…"
        />
      ) : activeSubTab === 'clicks' ? (
        /* Link Visits & Traffic Analytics Sub-Tab */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Traffic breakdown summary row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
            <div style={{ background: 'var(--admin-surface, #ffffff)', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-md, 10px)', padding: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', color: 'var(--admin-text-heading, #0f172a)', fontWeight: 700, fontSize: '0.9rem' }}>
                <Globe size={18} style={{ color: 'var(--admin-info, #2563eb)' }} /> Top Traffic / Social Channels
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {trafficOverview.topSources.length === 0 ? (
                  <span style={{ fontSize: 'var(--admin-font-size-14, 13px)', color: 'var(--admin-text-dim, #94a3b8)' }}>No traffic logs recorded yet.</span>
                ) : (
                  trafficOverview.topSources.map(([sourceName, cnt]) => (
                    <div key={sourceName} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 'var(--admin-font-size-14, 13.5px)' }}>
                      <span style={{ fontWeight: 500, color: 'var(--admin-text-secondary, #334155)' }}>{sourceName}</span>
                      <strong style={{ color: 'var(--admin-text-heading, #0f172a)', background: 'var(--admin-surface-muted, #f1f5f9)', padding: '2px 8px', borderRadius: 'var(--admin-radius-lg, 12px)', fontSize: 'var(--admin-font-size-12, 12px)' }}>{cnt} visits</strong>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div style={{ background: 'var(--admin-surface, #ffffff)', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-md, 10px)', padding: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', color: 'var(--admin-text-heading, #0f172a)', fontWeight: 700, fontSize: '0.9rem' }}>
                <Smartphone size={18} style={{ color: 'var(--admin-success, #16a34a)' }} /> Device Split Ratio
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--admin-font-size-14, 13.5px)', marginBottom: '4px' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--admin-text-secondary, #334155)' }}><Smartphone size={14} /> Mobile Phones</span>
                    <strong>{trafficOverview.mobileCount} ({trafficOverview.mobilePercent}%)</strong>
                  </div>
                  <div style={{ height: '8px', background: 'var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-xs, 4px)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${trafficOverview.mobilePercent}%`, background: 'var(--admin-success, #16a34a)', borderRadius: 'var(--admin-radius-xs, 4px)' }} />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--admin-font-size-14, 13.5px)', marginBottom: '4px' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--admin-text-secondary, #334155)' }}><Laptop size={14} /> Desktops & Laptops</span>
                    <strong>{trafficOverview.desktopCount} ({trafficOverview.desktopPercent}%)</strong>
                  </div>
                  <div style={{ height: '8px', background: 'var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-xs, 4px)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${trafficOverview.desktopPercent}%`, background: 'var(--admin-info, #2563eb)', borderRadius: 'var(--admin-radius-xs, 4px)' }} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Visits Table */}
          {filteredClicks.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', background: 'var(--admin-surface-subtle, #f8fafc)', borderRadius: 'var(--admin-radius-md, 8px)', border: '1px dashed var(--admin-border, #e2e8f0)', color: 'var(--admin-text-muted, #64748b)' }}>
              No visit records found matching your search.
            </div>
          ) : (
            <div className="admin-table-wrap-scroller" style={{ overflowX: 'auto', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-md, 8px)', background: 'var(--admin-surface, #fff)' }}>
              <table className="admin-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--admin-font-size-14, 0.875rem)' }}>
                <thead>
                  <tr style={{ background: 'var(--admin-surface-subtle, #f8fafc)', borderBottom: '1px solid var(--admin-border, #e2e8f0)' }}>
                    <th style={{ padding: '12px' }}>Date & Time</th>
                    <th style={{ padding: '12px' }}>Referral Code</th>
                    <th style={{ padding: '12px' }}>Affiliate Name</th>
                    <th style={{ padding: '12px' }}>Social Origin / Channel</th>
                    <th style={{ padding: '12px' }}>Device & OS</th>
                    <th style={{ padding: '12px' }}>Referrer URL</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredClicks.map((c) => {
                    const dateStr = new Date(c.created_at).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    });
                    const meta = parseClickMetadata(c.referrer, c.user_agent);

                    return (
                      <tr key={c.id} style={{ borderBottom: '1px solid var(--admin-border, #e2e8f0)' }}>
                        <td style={{ padding: '12px', whiteSpace: 'nowrap', color: 'var(--admin-text-muted, #64748b)' }}>{dateStr}</td>
                        <td style={{ padding: '12px' }}>
                          <code style={{ fontWeight: 700, color: 'var(--admin-accent, #b78646)', fontSize: 'var(--admin-font-size-14, 13.5px)' }}>
                            {c.influencer?.referral_code || 'N/A'}
                          </code>
                        </td>
                        <td style={{ padding: '12px' }}>
                          <strong>{c.influencer?.profiles?.full_name || 'N/A'}</strong>
                          <span style={{ display: 'block', fontSize: 'var(--admin-font-size-10, 11px)', color: 'var(--admin-text-muted, #64748b)' }}>{c.influencer?.profiles?.email || ''}</span>
                        </td>
                        <td style={{ padding: '12px' }}>
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '4px 10px',
                            borderRadius: 'var(--admin-radius-lg, 12px)',
                            fontSize: 'var(--admin-font-size-12, 12.5px)',
                            fontWeight: 600,
                            background: meta.sourceBadgeBg,
                            color: meta.sourceBadgeColor
                          }}>
                            <span>{meta.sourceIcon}</span> {meta.source}
                          </span>
                        </td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: 'var(--admin-font-size-14, 13px)', color: 'var(--admin-text-primary, #1e293b)', fontWeight: 500 }}>
                            {meta.deviceType === 'mobile' || meta.deviceType === 'tablet' ? <Smartphone size={14} style={{ color: 'var(--admin-success, #16a34a)' }} /> : <Laptop size={14} style={{ color: 'var(--admin-info, #2563eb)' }} />}
                            <span>{meta.device} ({meta.os})</span>
                          </div>
                        </td>
                        <td style={{ padding: '12px', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {c.referrer ? (
                            <a href={c.referrer} target="_blank" rel="noreferrer" style={{ fontSize: 'var(--admin-font-size-12, 12px)', color: 'var(--admin-info, #2563eb)', textDecoration: 'none' }} title={c.referrer}>
                              {c.referrer}
                            </a>
                          ) : (
                            <span style={{ fontSize: 'var(--admin-font-size-12, 12px)', color: 'var(--admin-text-dim, #94a3b8)', fontStyle: 'italic' }}>Direct Link / App</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeSubTab === 'referrals' ? (
        // Referrals and Commissions Table
        filteredReferrals.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', background: 'var(--admin-surface-subtle, #f8fafc)', borderRadius: 'var(--admin-radius-md, 8px)', border: '1px dashed var(--admin-border, #e2e8f0)', color: 'var(--admin-text-muted, #64748b)' }}>
            No referrals record found.
          </div>
        ) : (
          <div className="admin-table-wrap-scroller" style={{ overflowX: 'auto', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-md, 8px)' }}>
            <table className="admin-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--admin-font-size-14, 0.85rem)' }}>
              <thead>
                <tr style={{ background: 'var(--admin-surface-subtle, #f8fafc)', borderBottom: '1px solid var(--admin-border, #e2e8f0)' }}>
                  <th style={{ padding: '12px' }}>Date</th>
                  <th style={{ padding: '12px' }}>Referral Code</th>
                  <th style={{ padding: '12px' }}>Influencer</th>
                  <th style={{ padding: '12px' }}>Order/Inquiry ID</th>
                  <th style={{ padding: '12px' }}>Buyer Name</th>
                  <th style={{ padding: '12px' }}>Total Sale</th>
                  <th style={{ padding: '12px' }}>Commission</th>
                  <th style={{ padding: '12px' }}>Status</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>Payout Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredReferrals.map(ref => {
                  const dateStr = new Date(ref.created_at).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                  });
                  const isActioning = actionLoadingId === ref.id;

                  let statusBg = '#F5F5F5';
                  let statusColor = '#616161';
                  if (ref.status === 'paid') {
                    statusBg = '#EAFAF1';
                    statusColor = '#2E7D32';
                  } else if (ref.status === 'cancelled') {
                    statusBg = '#FFEBEE';
                    statusColor = '#C62828';
                  } else if (ref.status === 'pending') {
                    statusBg = '#FFF8E1';
                    statusColor = '#B78646';
                  }

                  return (
                    <tr key={ref.id} style={{ borderBottom: '1px solid var(--admin-border, #e2e8f0)', opacity: isActioning ? 0.6 : 1 }}>
                      <td style={{ padding: '12px' }}>{dateStr}</td>
                      <td style={{ padding: '12px' }}><code style={{ fontWeight: 700, color: 'var(--admin-accent, #b78646)' }}>{ref.influencer?.referral_code || 'N/A'}</code></td>
                      <td style={{ padding: '12px' }}>
                        <div>
                          <strong>{ref.influencer?.profiles?.full_name || 'N/A'}</strong>
                          <span style={{ display: 'block', fontSize: 'var(--admin-font-size-10, 11px)', color: 'var(--admin-text-muted, #64748b)' }}>{ref.influencer?.profiles?.email || ''}</span>
                        </div>
                      </td>
                      <td style={{ padding: '12px' }}><code style={{ fontSize: 'var(--admin-font-size-10, 11px)' }}>{ref.order_id || ref.inquiry_id || 'N/A'}</code></td>
                      <td style={{ padding: '12px' }}>{ref.buyer_name || 'Guest Buyer'}</td>
                      <td style={{ padding: '12px', fontWeight: 600 }}>{formatMoney(ref.sale_amount)}</td>
                      <td style={{ padding: '12px', fontWeight: 700, color: 'var(--admin-accent, #b78646)' }}>{formatMoney(ref.commission_amount)}</td>
                      <td style={{ padding: '12px' }}>
                        <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 'var(--admin-radius-xs, 4px)', fontSize: 'var(--admin-font-size-10, 11px)', fontWeight: 600, background: statusBg, color: statusColor }}>
                          {ref.status.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding: '12px', display: 'flex', gap: '8px', justifyContent: 'center' }}>
                        {ref.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleReferralStatus(ref.id, 'paid')}
                              disabled={isActioning}
                              style={{ padding: '4px 8px', background: 'var(--admin-success, #2E7D32)', color: 'var(--admin-surface, #fff)', border: 'none', borderRadius: 'var(--admin-radius-xs, 4px)', fontSize: 'var(--admin-font-size-10, 11px)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                            >
                              <Check size={12} /> Mark Paid
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReferralStatus(ref.id, 'cancelled')}
                              disabled={isActioning}
                              style={{ padding: '4px 8px', background: 'var(--admin-danger, #C62828)', color: 'var(--admin-surface, #fff)', border: 'none', borderRadius: 'var(--admin-radius-xs, 4px)', fontSize: 'var(--admin-font-size-10, 11px)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                            >
                              <X size={12} /> Cancel
                            </button>
                          </>
                        )}
                        {ref.status === 'paid' && (
                          <span style={{ fontSize: 'var(--admin-font-size-10, 11px)', color: 'var(--admin-text-muted, #64748b)' }}>Paid / Settled</span>
                        )}
                        {ref.status === 'cancelled' && (
                          <span style={{ fontSize: 'var(--admin-font-size-10, 11px)', color: 'var(--admin-text-muted, #64748b)' }}>Void / Cancelled</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : (
        // Influencer Profiles & Applications lists
        filteredProfiles.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', background: 'var(--admin-surface-subtle, #f8fafc)', borderRadius: 'var(--admin-radius-md, 8px)', border: '1px dashed var(--admin-border, #e2e8f0)', color: 'var(--admin-text-muted, #64748b)' }}>
            No influencer profiles found.
          </div>
        ) : (
          <div className="admin-table-wrap-scroller" style={{ overflowX: 'auto', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-md, 8px)' }}>
            <table className="admin-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--admin-font-size-14, 0.85rem)' }}>
              <thead>
                <tr style={{ background: 'var(--admin-surface-subtle, #f8fafc)', borderBottom: '1px solid var(--admin-border, #e2e8f0)' }}>
                  <th style={{ padding: '12px' }}>Code</th>
                  <th style={{ padding: '12px' }}>Influencer</th>
                  <th style={{ padding: '12px' }}>Visits</th>
                  <th style={{ padding: '12px' }}>WhatsApp</th>
                  <th style={{ padding: '12px' }}>Commission</th>
                  <th style={{ padding: '12px' }}>Payout Info</th>
                  <th style={{ padding: '12px' }}>Applied</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredProfiles.map(inf => {
                  const u = inf.profiles || {};
                  const isActioning = actionLoadingId === inf.id;
                  const dateStr = new Date(inf.created_at).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                  });

                  const infClicks = clicksPerInfluencer[inf.id] || { total: 0, sources: {}, devices: { mobile: 0, desktop: 0 } };
                  const topSourceList = Object.entries(infClicks.sources)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 2);
                  const appDetails = inf.application_details || inf.payment_details?.application_details || null;
                  const appPersonal = appDetails?.personal_info || {};
                  const appMarketing = appDetails?.marketing_profile || {};

                  return (
                    <tr key={inf.id} style={{ borderBottom: '1px solid var(--admin-border, #e2e8f0)', opacity: isActioning ? 0.6 : 1 }}>
                      <td style={{ padding: '12px' }}><code style={{ fontWeight: 700, color: 'var(--admin-accent, #b78646)', fontSize: 'var(--admin-font-size-14, 14px)' }}>{inf.referral_code}</code></td>
                      <td style={{ padding: '12px' }}>
                        <div>
                          <strong style={{ fontSize: 'var(--admin-font-size-14, 14px)' }}>{appPersonal.full_name || u.full_name || 'N/A'}</strong>
                          <span style={{ display: 'block', fontSize: 'var(--admin-font-size-10, 11px)', color: 'var(--admin-text-muted, #64748b)' }}>{appPersonal.email || u.email || ''}</span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                            {u.business_name && <span style={{ fontSize: 'var(--admin-font-size-10, 10px)', background: 'var(--admin-border, #e2e8f0)', padding: '1px 5px', borderRadius: '3px' }}>{u.business_name}</span>}
                            {appPersonal.country && <span style={{ fontSize: 'var(--admin-font-size-10, 10px)', background: '#f1f5f9', color: '#334155', padding: '1px 5px', borderRadius: '3px' }}>{appPersonal.country}</span>}
                            {appMarketing.primary_channel && <span style={{ fontSize: 'var(--admin-font-size-10, 10px)', background: '#fdfaf5', color: '#8c6430', border: '1px solid #ead8b8', padding: '1px 5px', borderRadius: '3px' }}>{appMarketing.primary_channel}</span>}
                            {appMarketing.audience_size && <span style={{ fontSize: 'var(--admin-font-size-10, 10px)', background: '#eff6ff', color: '#1d4ed8', padding: '1px 5px', borderRadius: '3px' }}>{appMarketing.audience_size}</span>}
                          </div>
                          {appDetails && (
                            <button
                              type="button"
                              onClick={() => setInspectAffiliate(inf)}
                              style={{ marginTop: '6px', background: 'none', border: 'none', padding: 0, color: 'var(--admin-accent, #b78646)', fontSize: '11.5px', fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' }}
                            >
                              View Application Details
                            </button>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Eye size={14} style={{ color: 'var(--admin-info, #2563eb)' }} />
                            <strong style={{ fontSize: 'var(--admin-font-size-14, 14px)', color: 'var(--admin-text-heading, #0f172a)' }}>{infClicks.total}</strong>
                            <span style={{ fontSize: 'var(--admin-font-size-12, 12px)', color: 'var(--admin-text-muted, #64748b)' }}>visits</span>
                          </div>
                          {infClicks.total > 0 && (
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
                              {topSourceList.map(([src, count]) => (
                                <span key={src} style={{ fontSize: 'var(--admin-font-size-10, 10.5px)', background: 'var(--admin-surface-muted, #f1f5f9)', color: 'var(--admin-text-secondary, #334155)', padding: '1px 6px', borderRadius: 'var(--admin-radius-xs, 4px)', fontWeight: 500 }}>
                                  {src}: {count}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '12px' }}>
                        {u.whatsapp ? (
                          <a href={`https://wa.me/${u.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', color: 'var(--admin-success, #25D366)', fontWeight: 600 }}>
                            {u.whatsapp}
                          </a>
                        ) : 'N/A'}
                      </td>
                      <td style={{ padding: '12px' }}>
                        {editCommissionId === inf.id ? (
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <input
                              type="number"
                              value={commissionRateInput}
                              onChange={e => setCommissionRateInput(e.target.value)}
                              style={{ width: '60px', padding: '4px', border: '1px solid var(--admin-border, #e2e8f0)', borderRadius: 'var(--admin-radius-xs, 4px)' }}
                            />
                            <span style={{ fontSize: 'var(--admin-font-size-12, 12px)' }}>%</span>
                            <button
                              type="button"
                              onClick={() => handleUpdateCommission(inf.id)}
                              style={{ padding: '4px 8px', background: 'var(--admin-accent, #b78646)', color: 'var(--admin-surface, #fff)', border: 'none', borderRadius: 'var(--admin-radius-xs, 4px)', fontSize: 'var(--admin-font-size-10, 11px)', cursor: 'pointer' }}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditCommissionId(null)}
                              style={{ padding: '4px 8px', background: 'var(--admin-border, #e2e8f0)', color: 'var(--admin-text-heading, #0f172a)', border: 'none', borderRadius: 'var(--admin-radius-xs, 4px)', fontSize: 'var(--admin-font-size-10, 11px)', cursor: 'pointer' }}
                            >
                              X
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                            <strong>{inf.commission_percentage}%</strong>
                            <button
                              type="button"
                              onClick={() => { setEditCommissionId(inf.id); setCommissionRateInput(String(inf.commission_percentage)); }}
                              style={{ background: 'none', border: 'none', color: 'var(--admin-accent, #b78646)', textDecoration: 'underline', fontSize: 'var(--admin-font-size-10, 11px)', cursor: 'pointer', padding: 0 }}
                            >
                              Edit
                            </button>
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '12px', fontSize: 'var(--admin-font-size-10, 11px)' }}>
                        {inf.payment_details?.payout_method === 'upi' ? (
                          <div>
                            <span style={{ fontWeight: 600, display: 'block' }}>UPI Payout</span>
                            <code>{inf.payment_details?.upi_id}</code>
                          </div>
                        ) : inf.payment_details?.bank_name ? (
                          <div>
                            <span style={{ fontWeight: 600, display: 'block' }}>Bank: {inf.payment_details?.bank_name}</span>
                            <span>A/C: {inf.payment_details?.account_number}</span>
                            <span style={{ display: 'block' }}>IFSC: {inf.payment_details?.ifsc}</span>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--admin-text-muted, #64748b)' }}>No payment details submitted</span>
                        )}
                      </td>
                      <td style={{ padding: '12px' }}>{dateStr}</td>
                      <td style={{ padding: '12px', textAlign: 'center' }}>
                        {activeSubTab === 'applications' ? (
                          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleStatusChange(inf.id, true)}
                              disabled={isActioning}
                              style={{ padding: '6px 12px', background: 'var(--admin-accent, #b78646)', color: 'var(--admin-surface, #fff)', border: 'none', borderRadius: 'var(--admin-radius-xs, 4px)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: 'var(--admin-font-size-12, 12px)', fontWeight: 600 }}
                            >
                              <Check size={14} /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStatusChange(inf.id, false)}
                              disabled={isActioning}
                              style={{ padding: '6px 12px', background: 'var(--admin-danger, #C62828)', color: 'var(--admin-surface, #fff)', border: 'none', borderRadius: 'var(--admin-radius-xs, 4px)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: 'var(--admin-font-size-12, 12px)', fontWeight: 600 }}
                            >
                              <X size={14} /> Reject
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm('Are you sure you want to suspend this influencer profile? Their referral links will stop tracking.')) {
                                void handleStatusChange(inf.id, false);
                              }
                            }}
                            disabled={isActioning}
                            style={{ padding: '6px 12px', background: 'var(--admin-danger, #C62828)', color: 'var(--admin-surface, #fff)', border: 'none', borderRadius: 'var(--admin-radius-xs, 4px)', cursor: 'pointer', fontSize: 'var(--admin-font-size-12, 12px)', fontWeight: 600 }}
                          >
                            Suspend
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {inspectAffiliate && (() => {
        const app = inspectAffiliate.application_details || inspectAffiliate.payment_details?.application_details || {};
        const p = app.personal_info || {};
        const m = app.marketing_profile || {};
        const ex = app.affiliate_experience || {};
        const dec = app.declaration || {};
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Affiliate application details"
            onClick={() => setInspectAffiliate(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1200,
              background: 'rgba(15, 23, 42, 0.48)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: 'min(620px, 100%)',
                maxHeight: '88vh',
                overflowY: 'auto',
                background: '#ffffff',
                borderRadius: '12px',
                border: '1px solid var(--admin-border, #e2e8f0)',
                padding: '20px 22px',
                boxShadow: '0 20px 50px rgba(15, 23, 42, 0.22)',
                display: 'grid',
                gap: '16px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
                <div>
                  <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: '#8c6430' }}>Affiliate Application</span>
                  <h3 style={{ margin: '2px 0 0', fontSize: '18px', color: '#0f172a' }}>
                    {p.full_name || inspectAffiliate.profiles?.full_name || 'Applicant'} · <code>{inspectAffiliate.referral_code}</code>
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectAffiliate(null)}
                  aria-label="Close application details"
                  style={{ background: '#f1f5f9', border: 'none', borderRadius: '6px', padding: '6px', cursor: 'pointer', color: '#334155' }}
                >
                  <X size={16} />
                </button>
              </div>

              <div style={{ display: 'grid', gap: '12px', fontSize: '13px', color: '#334155' }}>
                <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <strong style={{ display: 'block', marginBottom: '6px', color: '#0f172a' }}>Step 1 · Personal Information</strong>
                  <div>Name: <strong>{p.full_name || 'N/A'}</strong></div>
                  <div>Email: <strong>{p.email || 'N/A'}</strong></div>
                  <div>Country: <strong>{p.country || 'N/A'}</strong></div>
                </div>

                <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <strong style={{ display: 'block', marginBottom: '6px', color: '#0f172a' }}>Step 2 · Marketing Profile</strong>
                  <div>Primary Channel: <strong>{m.primary_channel || 'N/A'}{m.other_channel_note ? ` (${m.other_channel_note})` : ''}</strong></div>
                  <div>
                    Primary URL:{' '}
                    {m.primary_url ? (
                      <a href={m.primary_url} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb' }}>{m.primary_url}</a>
                    ) : 'N/A'}
                  </div>
                  <div>Approximate Audience Size: <strong>{m.audience_size || 'N/A'}</strong></div>
                </div>

                <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0', display: 'grid', gap: '4px' }}>
                  <strong style={{ display: 'block', marginBottom: '2px', color: '#0f172a' }}>Step 3 · Affiliate Experience</strong>
                  <div>Experience: <strong>{ex.experience_level || 'N/A'}</strong></div>
                  <div>
                    Promotion Methods:{' '}
                    <strong>{Array.isArray(ex.promotion_methods) && ex.promotion_methods.length > 0 ? ex.promotion_methods.join(', ') : 'N/A'}</strong>
                  </div>
                  {ex.additional_link && (
                    <div>
                      Additional Link:{' '}
                      <a href={ex.additional_link} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb' }}>{ex.additional_link}</a>
                    </div>
                  )}
                  <div style={{ marginTop: '4px' }}>
                    <span>Why become a Weave 365 Affiliate:</span>
                    <p style={{ margin: '4px 0 0', background: '#ffffff', padding: '8px 10px', borderRadius: '6px', border: '1px solid #e2e8f0', whiteSpace: 'pre-wrap' }}>
                      {ex.motivation || 'N/A'}
                    </p>
                  </div>
                </div>

                <div style={{ background: '#fdfaf5', padding: '10px 12px', borderRadius: '8px', border: '1px solid #ead8b8', fontSize: '12px', color: '#78350f' }}>
                  Declaration accepted: <strong>{dec.confirmed_accurate_and_terms_agreed ? 'Yes' : 'No'}</strong>
                  {dec.submitted_at ? ` · Submitted ${new Date(dec.submitted_at).toLocaleString('en-IN')}` : ''}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
