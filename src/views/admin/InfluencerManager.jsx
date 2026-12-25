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
import { isVendorProfile } from '../../utils/buyerAccess.js';
import AdminLoadingScreen from './AdminLoadingScreen.jsx';

/**
 * Parses user agent and referrer string to detect origin social media & device type
 */
export function parseClickMetadata(referrer, userAgent) {
  let source = 'Direct / App Link';
  let sourceBadgeBg = 'var(--admin-surface-muted)';
  let sourceBadgeColor = 'var(--admin-text-secondary)';
  let sourceIcon = '🔗';

  if (referrer) {
    const refLower = referrer.toLowerCase();
    if (refLower.includes('instagram')) {
      source = 'Instagram';
      sourceBadgeBg = 'var(--admin-metric-pink-bg)';
      sourceBadgeColor = 'var(--admin-metric-pink)';
      sourceIcon = '📷';
    } else if (refLower.includes('facebook') || refLower.includes('fb.')) {
      source = 'Facebook';
      sourceBadgeBg = 'var(--admin-info-bg)';
      sourceBadgeColor = 'var(--admin-info)';
      sourceIcon = '📘';
    } else if (refLower.includes('youtube') || refLower.includes('youtu.be')) {
      source = 'YouTube';
      sourceBadgeBg = 'var(--admin-danger-bg)';
      sourceBadgeColor = 'var(--admin-danger)';
      sourceIcon = '▶️';
    } else if (refLower.includes('twitter') || refLower.includes('t.co') || refLower.includes('x.com')) {
      source = 'X (Twitter)';
      sourceBadgeBg = 'var(--admin-surface-subtle)';
      sourceBadgeColor = 'var(--admin-text-heading)';
      sourceIcon = '🐦';
    } else if (refLower.includes('google')) {
      source = 'Google Search';
      sourceBadgeBg = 'var(--admin-success-bg)';
      sourceBadgeColor = 'var(--admin-success)';
      sourceIcon = '🔍';
    } else if (refLower.includes('whatsapp')) {
      source = 'WhatsApp';
      sourceBadgeBg = 'var(--admin-success-bg)';
      sourceBadgeColor = 'var(--admin-success-hover)';
      sourceIcon = '💬';
    } else {
      try {
        const host = new URL(referrer).hostname.replace('www.', '');
        source = host;
        sourceBadgeBg = 'var(--admin-surface-muted)';
        sourceBadgeColor = 'var(--admin-text-secondary)';
        sourceIcon = '🌐';
      } catch (e) {
        source = 'Website Link';
        sourceBadgeBg = 'var(--admin-surface-muted)';
        sourceBadgeColor = 'var(--admin-text-secondary)';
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

export default function InfluencerManager({ loading: propsLoading = false, loadAdminData } = {}) {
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

        // Promote the account's primary profile to Affiliate everywhere (except vendors)
        const { data: existingProfile, error: profFetchErr } = await supabase
          .from('profiles')
          .select('user_type, role, buyer_type, buyer_subtype, vendor_code, qualification')
          .eq('id', influencerId)
          .maybeSingle();

        if (profFetchErr) throw profFetchErr;

        const isVendorAccount =
          existingProfile &&
          (isVendorProfile(existingProfile) ||
            existingProfile.user_type === 'vendor' ||
            existingProfile.user_type === 'supplier' ||
            existingProfile.role === 'vendor' ||
            existingProfile.role === 'supplier' ||
            existingProfile.buyer_type === 'vendor' ||
            existingProfile.buyer_type === 'supplier');

        if (existingProfile && !isVendorAccount) {
          const existingQual =
            typeof existingProfile.qualification === 'object' && existingProfile.qualification
              ? existingProfile.qualification
              : {};
          const { error: profUpdateErr } = await supabase
            .from('profiles')
            .update({
              user_type: 'affiliate',
              role: existingProfile.role === 'admin' ? 'admin' : 'customer',
              buyer_type: 'customer',
              buyer_subtype: 'Affiliate',
              qualification: {
                ...existingQual,
                user_type: 'affiliate',
                business_type: null,
                business_type_label: null,
              },
              updated_at: new Date().toISOString(),
            })
            .eq('id', influencerId);

          if (profUpdateErr) throw profUpdateErr;
        }
        if (loadAdminData) await loadAdminData();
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
          <Users size={24} style={{ color: 'var(--admin-accent)' }} />
          <div>
            <h2 className="admin-ea-title" style={{ fontSize: 'var(--text-lg)', fontWeight: 'var(--fw-bold)', color: 'var(--admin-text-heading)' }}>Affiliate Program Management</h2>
            <p className="admin-ea-subtitle" style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>
              Track referred customer traffic, social origins, device breakdowns, moderate applications, and manage commission payouts.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="admin-ea-refresh-btn"
          onClick={loadData}
          disabled={loading}
          style={{ display: 'flex', gap: '6px', alignItems: 'center', background: 'var(--admin-surface)', border: '1px solid var(--admin-border)', padding: '6px 12px', borderRadius: 'var(--radius-btn)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', cursor: 'pointer' }}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <div className="admin-dashboard-stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div style={{ background: 'var(--admin-surface-subtle)', border: '1px solid var(--admin-border)', borderRadius: 'var(--radius-btn)', padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', flexShrink: 0, background: 'var(--admin-accent-subtle)', color: 'var(--admin-accent)' }}>
            <Users size={20} />
          </div>
          <div>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', display: 'block' }}>Active Affiliates</span>
            <strong style={{ fontSize: 'var(--text-lg)', color: 'var(--admin-text-heading)' }}>{stats.activeInfluencers}</strong>
            {stats.pendingApps > 0 && <small style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--admin-accent)', fontWeight: 'var(--fw-semibold)' }}>{stats.pendingApps} Pending Apps</small>}
          </div>
        </div>

        <div style={{ background: 'var(--admin-surface-subtle)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-md)', padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', flexShrink: 0, background: 'var(--admin-info-bg)', color: 'var(--admin-info)' }}>
            <Eye size={20} />
          </div>
          <div>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', display: 'block' }}>Total Link Visits</span>
            <strong style={{ fontSize: 'var(--text-lg)', color: 'var(--admin-info)' }}>{stats.totalVisits}</strong>
            <small style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>{trafficOverview.mobilePercent}% Mobile</small>
          </div>
        </div>

        <div style={{ background: 'var(--admin-surface-subtle)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-md)', padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', flexShrink: 0, background: 'var(--admin-metric-teal-bg)', color: 'var(--admin-metric-teal)' }}>
            <TrendingUp size={20} />
          </div>
          <div>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', display: 'block' }}>Referred Sales Revenue</span>
            <strong style={{ fontSize: 'var(--text-lg)', color: 'var(--admin-text-heading)' }}>{formatMoney(stats.totalSales)}</strong>
          </div>
        </div>

        <div style={{ background: 'var(--admin-surface-subtle)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-md)', padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', flexShrink: 0, background: 'var(--admin-metric-blue-bg)', color: 'var(--admin-metric-blue)' }}>
            <DollarSign size={20} />
          </div>
          <div>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', display: 'block' }}>Total Commissions</span>
            <strong style={{ fontSize: 'var(--text-lg)', color: 'var(--admin-text-heading)' }}>{formatMoney(stats.totalCommission)}</strong>
          </div>
        </div>

        <div style={{ background: 'var(--admin-surface-subtle)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-md)', padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', flexShrink: 0, background: 'var(--admin-danger-bg)', color: 'var(--admin-danger)' }}>
            <CreditCard size={20} />
          </div>
          <div>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)', display: 'block' }}>Unpaid / Pending Payouts</span>
            <strong style={{ fontSize: 'var(--text-lg)', color: 'var(--admin-danger)' }}>{formatMoney(stats.pendingCommission)}</strong>
          </div>
        </div>
      </div>

      {/* 3. Navigation Sub-Tabs */}
      <div className="admin-ea-status-filter" style={{ marginBottom: '16px', display: 'flex', borderBottom: '1px solid var(--admin-border)', paddingBottom: '1px', gap: '4px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`admin-ea-filter-btn ${activeSubTab === 'applications' ? 'active' : ''}`}
          onClick={() => { setActiveSubTab('applications'); setSearchQuery(''); }}
          style={{ padding: '8px 16px', borderBottom: activeSubTab === 'applications' ? '2px solid var(--admin-accent)' : 'none', fontWeight: activeSubTab === 'applications' ? 'var(--fw-semibold)' : 'var(--fw-small)', color: activeSubTab === 'applications' ? 'var(--admin-accent)' : 'var(--admin-text-muted)', background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none', cursor: 'pointer' }}
        >
          Applications ({profiles.filter(p => !p.is_approved).length})
        </button>
        <button
          type="button"
          className={`admin-ea-filter-btn ${activeSubTab === 'influencers' ? 'active' : ''}`}
          onClick={() => { setActiveSubTab('influencers'); setSearchQuery(''); }}
          style={{ padding: '8px 16px', borderBottom: activeSubTab === 'influencers' ? '2px solid var(--admin-accent)' : 'none', fontWeight: activeSubTab === 'influencers' ? 'var(--fw-semibold)' : 'var(--fw-small)', color: activeSubTab === 'influencers' ? 'var(--admin-accent)' : 'var(--admin-text-muted)', background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none', cursor: 'pointer' }}
        >
          Active Affiliates ({profiles.filter(p => p.is_approved).length})
        </button>
        <button
          type="button"
          className={`admin-ea-filter-btn ${activeSubTab === 'clicks' ? 'active' : ''}`}
          onClick={() => { setActiveSubTab('clicks'); setSearchQuery(''); }}
          style={{ padding: '8px 16px', borderBottom: activeSubTab === 'clicks' ? '2px solid var(--admin-accent)' : 'none', fontWeight: activeSubTab === 'clicks' ? 'var(--fw-semibold)' : 'var(--fw-small)', color: activeSubTab === 'clicks' ? 'var(--admin-accent)' : 'var(--admin-text-muted)', background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none', cursor: 'pointer' }}
        >
          Link Visits & Traffic ({clicks.length})
        </button>
        <button
          type="button"
          className={`admin-ea-filter-btn ${activeSubTab === 'referrals' ? 'active' : ''}`}
          onClick={() => { setActiveSubTab('referrals'); setSearchQuery(''); }}
          style={{ padding: '8px 16px', borderBottom: activeSubTab === 'referrals' ? '2px solid var(--admin-accent)' : 'none', fontWeight: activeSubTab === 'referrals' ? 'var(--fw-semibold)' : 'var(--fw-small)', color: activeSubTab === 'referrals' ? 'var(--admin-accent)' : 'var(--admin-text-muted)', background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none', cursor: 'pointer' }}
        >
          Referred Sales / Payouts ({referrals.length})
        </button>
      </div>

      {/* 4. Filter & Search Controls */}
      <div className="admin-ea-filters" style={{ display: 'flex', gap: '16px', marginBottom: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="admin-ea-search-wrap" style={{ flex: 1, minWidth: '250px', position: 'relative' }}>
          <Search size={14} className="admin-ea-search-icon" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--admin-text-muted)' }} />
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
            style={{ width: '100%', padding: '8px 12px 8px 32px', borderRadius: 'var(--admin-radius-sm)', border: '1px solid var(--admin-border)', background: 'var(--admin-surface-subtle)', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}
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
                style={{ padding: '6px 12px', borderRadius: 'var(--admin-radius-full)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', cursor: 'pointer', border: '1px solid var(--admin-border)', background: statusFilter === s ? 'var(--admin-accent)' : 'var(--admin-surface)', color: statusFilter === s ? 'var(--admin-surface)' : 'var(--admin-text-heading)' }}
              >
                {s === 'all' ? 'All Status' : s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5. Error alerts */}
      {error && (
        <div className="admin-ea-error" style={{ background: 'var(--admin-danger-bg)', border: '1px solid var(--admin-danger-border)', padding: '12px', borderRadius: 'var(--admin-radius-sm)', color: 'var(--admin-danger)', display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '16px', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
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
            <div style={{ background: 'var(--admin-surface)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-md)', padding: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', color: 'var(--admin-text-heading)', fontWeight: 'var(--fw-bold)', fontSize: 'var(--text-sm)' }}>
                <Globe size={18} style={{ color: 'var(--admin-info)' }} /> Top Traffic / Social Channels
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {trafficOverview.topSources.length === 0 ? (
                  <span style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-dim)' }}>No traffic logs recorded yet.</span>
                ) : (
                  trafficOverview.topSources.map(([sourceName, cnt]) => (
                    <div key={sourceName} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
                      <span style={{ fontWeight: 'var(--fw-medium)', color: 'var(--admin-text-secondary)' }}>{sourceName}</span>
                      <strong style={{ color: 'var(--admin-text-heading)', background: 'var(--admin-surface-muted)', padding: '2px 8px', borderRadius: 'var(--admin-radius-lg)', fontSize: 'var(--text-xs)' }}>{cnt} visits</strong>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div style={{ background: 'var(--admin-surface)', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-md)', padding: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', color: 'var(--admin-text-heading)', fontWeight: 'var(--fw-bold)', fontSize: 'var(--text-sm)' }}>
                <Smartphone size={18} style={{ color: 'var(--admin-success)' }} /> Device Split Ratio
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', marginBottom: '4px' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--admin-text-secondary)' }}><Smartphone size={14} /> Mobile Phones</span>
                    <strong>{trafficOverview.mobileCount} ({trafficOverview.mobilePercent}%)</strong>
                  </div>
                  <div style={{ height: '8px', background: 'var(--admin-border)', borderRadius: 'var(--admin-radius-xs)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${trafficOverview.mobilePercent}%`, background: 'var(--admin-success)', borderRadius: 'var(--admin-radius-xs)' }} />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', marginBottom: '4px' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--admin-text-secondary)' }}><Laptop size={14} /> Desktops & Laptops</span>
                    <strong>{trafficOverview.desktopCount} ({trafficOverview.desktopPercent}%)</strong>
                  </div>
                  <div style={{ height: '8px', background: 'var(--admin-border)', borderRadius: 'var(--admin-radius-xs)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${trafficOverview.desktopPercent}%`, background: 'var(--admin-info)', borderRadius: 'var(--admin-radius-xs)' }} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Visits Table */}
          {filteredClicks.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', background: 'var(--admin-surface-subtle)', borderRadius: 'var(--admin-radius-md)', border: '1px dashed var(--admin-border)', color: 'var(--admin-text-muted)' }}>
              No visit records found matching your search.
            </div>
          ) : (
            <div className="admin-table-wrap-scroller" style={{ overflowX: 'auto', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-md)', background: 'var(--admin-surface)' }}>
              <table className="admin-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
                <thead>
                  <tr style={{ background: 'var(--admin-surface-subtle)', borderBottom: '1px solid var(--admin-border)' }}>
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
                      <tr key={c.id} style={{ borderBottom: '1px solid var(--admin-border)' }}>
                        <td style={{ padding: '12px', whiteSpace: 'nowrap', color: 'var(--admin-text-muted)' }}>{dateStr}</td>
                        <td style={{ padding: '12px' }}><code style={{ fontWeight: 'var(--fw-bold)', color: 'var(--admin-accent)', fontSize: 'var(--text-sm)' }}>{c.influencer?.referral_code || 'N/A'}</code></td>
                        <td style={{ padding: '12px' }}>
                          <strong>{c.influencer?.profiles?.full_name || 'N/A'}</strong>
                          <span style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>{c.influencer?.profiles?.email || ''}</span>
                        </td>
                        <td style={{ padding: '12px' }}>
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '4px 10px',
                            borderRadius: 'var(--admin-radius-lg)',
                            fontSize: 'var(--text-xs)',
                            fontWeight: 'var(--fw-semibold)',
                            background: meta.sourceBadgeBg,
                            color: meta.sourceBadgeColor
                          }}>
                            <span>{meta.sourceIcon}</span> {meta.source}
                          </span>
                        </td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: 'var(--text-sm)', color: 'var(--admin-text-primary)', fontWeight: 'var(--fw-medium)' }}>
                            {meta.deviceType === 'mobile' || meta.deviceType === 'tablet' ? <Smartphone size={14} style={{ color: 'var(--admin-success)' }} /> : <Laptop size={14} style={{ color: 'var(--admin-info)' }} />}
                            <span>{meta.device} ({meta.os})</span>
                          </div>
                        </td>
                        <td style={{ padding: '12px', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {c.referrer ? (
                            <a href={c.referrer} target="_blank" rel="noreferrer" style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-info)', textDecoration: 'none' }} title={c.referrer}>
                              {c.referrer}
                            </a>
                          ) : (
                            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-dim)', fontStyle: 'italic' }}>Direct Link / App</span>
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
          <div style={{ textAlign: 'center', padding: '40px', background: 'var(--admin-surface-subtle)', borderRadius: 'var(--admin-radius-md)', border: '1px dashed var(--admin-border)', color: 'var(--admin-text-muted)' }}>
            No referrals record found.
          </div>
        ) : (
          <div className="admin-table-wrap-scroller" style={{ overflowX: 'auto', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-md)' }}>
            <table className="admin-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
              <thead>
                <tr style={{ background: 'var(--admin-surface-subtle)', borderBottom: '1px solid var(--admin-border)' }}>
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

                  let statusBg = 'var(--admin-surface-muted)';
                  let statusColor = 'var(--admin-text-muted)';
                  if (ref.status === 'paid') {
                    statusBg = 'var(--admin-success-bg)';
                    statusColor = 'var(--admin-success-text)';
                  } else if (ref.status === 'cancelled') {
                    statusBg = 'var(--admin-danger-bg)';
                    statusColor = 'var(--admin-danger-text)';
                  } else if (ref.status === 'pending') {
                    statusBg = 'var(--admin-warning-bg)';
                    statusColor = 'var(--admin-warning-text)';
                  }

                  return (
                    <tr key={ref.id} style={{ borderBottom: '1px solid var(--admin-border)', opacity: isActioning ? 0.6 : 1 }}>
                      <td style={{ padding: '12px' }}>{dateStr}</td>
                      <td style={{ padding: '12px' }}><code style={{ fontWeight: 'var(--fw-bold)', color: 'var(--admin-accent)' }}>{ref.influencer?.referral_code || 'N/A'}</code></td>
                      <td style={{ padding: '12px' }}>
                        <div>
                          <strong>{ref.influencer?.profiles?.full_name || 'N/A'}</strong>
                          <span style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>{ref.influencer?.profiles?.email || ''}</span>
                        </div>
                      </td>
                      <td style={{ padding: '12px' }}><code style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)' }}>{ref.order_id || ref.inquiry_id || 'N/A'}</code></td>
                      <td style={{ padding: '12px' }}>{ref.buyer_name || 'Guest Buyer'}</td>
                      <td style={{ padding: '12px', fontWeight: 'var(--fw-semibold)' }}>{formatMoney(ref.sale_amount)}</td>
                      <td style={{ padding: '12px', fontWeight: 'var(--fw-bold)', color: 'var(--admin-accent)' }}>{formatMoney(ref.commission_amount)}</td>
                      <td style={{ padding: '12px' }}>
                        <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 'var(--admin-radius-xs)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', background: statusBg, color: statusColor }}>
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
                              style={{ padding: '4px 8px', background: 'var(--admin-success)', color: 'var(--admin-surface)', border: 'none', borderRadius: 'var(--radius-btn)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                            >
                              <Check size={12} /> Mark Paid
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReferralStatus(ref.id, 'cancelled')}
                              disabled={isActioning}
                              style={{ padding: '4px 8px', background: 'var(--admin-danger)', color: 'var(--admin-surface)', border: 'none', borderRadius: 'var(--radius-btn)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                            >
                              <X size={12} /> Cancel
                            </button>
                          </>
                        )}
                        {ref.status === 'paid' && (
                          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>Paid / Settled</span>
                        )}
                        {ref.status === 'cancelled' && (
                          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>Void / Cancelled</span>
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
          <div style={{ textAlign: 'center', padding: '40px', background: 'var(--admin-surface-subtle)', borderRadius: 'var(--admin-radius-md)', border: '1px dashed var(--admin-border)', color: 'var(--admin-text-muted)' }}>
            No influencer profiles found.
          </div>
        ) : (
          <div className="admin-table-wrap-scroller" style={{ overflowX: 'auto', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-md)' }}>
            <table className="admin-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)' }}>
              <thead>
                <tr style={{ background: 'var(--admin-surface-subtle)', borderBottom: '1px solid var(--admin-border)' }}>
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
                    <tr key={inf.id} style={{ borderBottom: '1px solid var(--admin-border)', opacity: isActioning ? 0.6 : 1 }}>
                      <td style={{ padding: '12px' }}><code style={{ fontWeight: 'var(--fw-bold)', color: 'var(--admin-accent)', fontSize: 'var(--text-sm)' }}>{inf.referral_code}</code></td>
                      <td style={{ padding: '12px' }}>
                        <div>
                          <strong style={{ fontSize: 'var(--text-sm)' }}>{appPersonal.full_name || u.full_name || 'N/A'}</strong>
                          <span style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>{appPersonal.email || u.email || ''}</span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                            {u.business_name && <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', background: 'var(--admin-border)', padding: '1px 5px', borderRadius: 'var(--admin-radius-xs)' }}>{u.business_name}</span>}
                            {appPersonal.country && <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', background: 'var(--admin-surface-muted)', color: 'var(--admin-text-secondary)', padding: '1px 5px', borderRadius: 'var(--admin-radius-xs)' }}>{appPersonal.country}</span>}
                            {appMarketing.primary_channel && <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', background: 'var(--admin-accent-subtle)', color: 'var(--slate-900)', border: '1px solid var(--admin-accent-border)', padding: '1px 5px', borderRadius: 'var(--admin-radius-xs)' }}>{appMarketing.primary_channel}</span>}
                            {appMarketing.audience_size && <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', background: 'var(--admin-info-bg)', color: 'var(--admin-info-text)', padding: '1px 5px', borderRadius: 'var(--admin-radius-xs)' }}>{appMarketing.audience_size}</span>}
                          </div>
                          {appDetails && (
                            <button
                              type="button"
                              onClick={() => setInspectAffiliate(inf)}
                              style={{ marginTop: '6px', background: 'none', border: 'none', padding: 0, color: 'var(--admin-accent)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)', textDecoration: 'underline', cursor: 'pointer' }}
                            >
                              View Application Details
                            </button>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Eye size={14} style={{ color: 'var(--admin-info)' }} />
                            <strong style={{ fontSize: 'var(--text-sm)', color: 'var(--admin-text-heading)' }}>{infClicks.total}</strong>
                            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-muted)' }}>visits</span>
                          </div>
                          {infClicks.total > 0 && (
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
                              {topSourceList.map(([src, count]) => (
                                <span key={src} style={{ fontSize: 'var(--text-xs)', background: 'var(--admin-surface-muted)', color: 'var(--admin-text-secondary)', padding: '1px 6px', borderRadius: 'var(--admin-radius-xs)', fontWeight: 'var(--fw-medium)' }}>
                                  {src}: {count}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '12px' }}>
                        {u.whatsapp ? (
                          <a href={`https://wa.me/${u.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', color: 'var(--admin-success)', fontWeight: 'var(--fw-semibold)' }}>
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
                              style={{ width: '60px', padding: '4px', border: '1px solid var(--admin-border)', borderRadius: 'var(--admin-radius-xs)' }}
                            />
                            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)' }}>%</span>
                            <button
                              type="button"
                              onClick={() => handleUpdateCommission(inf.id)}
                              style={{ padding: '4px 8px', background: 'var(--admin-accent)', color: 'var(--admin-surface)', border: 'none', borderRadius: 'var(--radius-btn)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', cursor: 'pointer' }}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditCommissionId(null)}
                              style={{ padding: '4px 8px', background: 'var(--admin-border)', color: 'var(--admin-text-heading)', border: 'none', borderRadius: 'var(--radius-btn)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', cursor: 'pointer' }}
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
                              style={{ background: 'none', border: 'none', color: 'var(--admin-accent)', textDecoration: 'underline', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', cursor: 'pointer', padding: 0 }}
                            >
                              Edit
                            </button>
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '12px', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)' }}>
                        {inf.payment_details?.payout_method === 'upi' ? (
                          <div>
                            <span style={{ fontWeight: 'var(--fw-semibold)', display: 'block' }}>UPI Payout</span>
                            <code>{inf.payment_details?.upi_id}</code>
                          </div>
                        ) : inf.payment_details?.bank_name ? (
                          <div>
                            <span style={{ fontWeight: 'var(--fw-semibold)', display: 'block' }}>Bank: {inf.payment_details?.bank_name}</span>
                            <span>A/C: {inf.payment_details?.account_number}</span>
                            <span style={{ display: 'block' }}>IFSC: {inf.payment_details?.ifsc}</span>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--admin-text-muted)' }}>No payment details submitted</span>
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
                              style={{ padding: '6px 12px', background: 'var(--admin-accent)', color: 'var(--admin-surface)', border: 'none', borderRadius: 'var(--radius-btn)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)' }}
                            >
                              <Check size={14} /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStatusChange(inf.id, false)}
                              disabled={isActioning}
                              style={{ padding: '6px 12px', background: 'var(--admin-danger)', color: 'var(--admin-surface)', border: 'none', borderRadius: 'var(--radius-btn)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)' }}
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
                            style={{ padding: '6px 12px', background: 'var(--admin-danger)', color: 'var(--admin-surface)', border: 'none', borderRadius: 'var(--admin-radius-xs)', cursor: 'pointer', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-semibold)' }}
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
                background: 'var(--admin-surface)',
                borderRadius: 'var(--admin-radius-lg)',
                border: '1px solid var(--admin-border)',
                padding: '20px 22px',
                boxShadow: 'var(--admin-shadow-modal)',
                display: 'grid',
                gap: '16px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--admin-border)', paddingBottom: '12px' }}>
                <div>
                  <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-bold)', textTransform: 'uppercase', color: 'var(--slate-900)' }}>Affiliate Application</span>
                  <h3 style={{ margin: '2px 0 0', fontSize: 'var(--text-md)', color: 'var(--admin-text-heading)' }}>
                    {p.full_name || inspectAffiliate.profiles?.full_name || 'Applicant'} · <code>{inspectAffiliate.referral_code}</code>
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectAffiliate(null)}
                  aria-label="Close application details"
                  style={{ background: 'var(--admin-surface-muted)', border: 'none', borderRadius: 'var(--radius-btn)', padding: '6px', cursor: 'pointer', color: 'var(--admin-text-secondary)' }}
                >
                  <X size={16} />
                </button>
              </div>

              <div style={{ display: 'grid', gap: '12px', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--admin-text-secondary)' }}>
                <div style={{ background: 'var(--admin-surface-subtle)', padding: '12px', borderRadius: 'var(--radius-btn)', border: '1px solid var(--admin-border)' }}>
                  <strong style={{ display: 'block', marginBottom: '6px', color: 'var(--admin-text-heading)' }}>Step 1 · Personal Information</strong>
                  <div>Name: <strong>{p.full_name || 'N/A'}</strong></div>
                  <div>Email: <strong>{p.email || 'N/A'}</strong></div>
                  <div>Country: <strong>{p.country || 'N/A'}</strong></div>
                </div>

                <div style={{ background: 'var(--admin-surface-subtle)', padding: '12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)' }}>
                  <strong style={{ display: 'block', marginBottom: '6px', color: 'var(--admin-text-heading)' }}>Step 2 · Marketing Profile</strong>
                  <div>Primary Channel: <strong>{m.primary_channel || 'N/A'}{m.other_channel_note ? ` (${m.other_channel_note})` : ''}</strong></div>
                  <div>
                    Primary URL:{' '}
                    {m.primary_url ? (
                      <a href={m.primary_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--admin-info)' }}>{m.primary_url}</a>
                    ) : 'N/A'}
                  </div>
                  <div>Approximate Audience Size: <strong>{m.audience_size || 'N/A'}</strong></div>
                </div>

                <div style={{ background: 'var(--admin-surface-subtle)', padding: '12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-border)', display: 'grid', gap: '4px' }}>
                  <strong style={{ display: 'block', marginBottom: '2px', color: 'var(--admin-text-heading)' }}>Step 3 · Affiliate Experience</strong>
                  <div>Experience: <strong>{ex.experience_level || 'N/A'}</strong></div>
                  <div>
                    Promotion Methods:{' '}
                    <strong>{Array.isArray(ex.promotion_methods) && ex.promotion_methods.length > 0 ? ex.promotion_methods.join(', ') : 'N/A'}</strong>
                  </div>
                  {ex.additional_link && (
                    <div>
                      Additional Link:{' '}
                      <a href={ex.additional_link} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--admin-info)' }}>{ex.additional_link}</a>
                    </div>
                  )}
                  <div style={{ marginTop: '4px' }}>
                    <span>Why become a Weave 365 Affiliate:</span>
                    <p style={{ margin: '4px 0 0', background: 'var(--admin-surface)', padding: '8px 10px', borderRadius: 'var(--admin-radius-sm)', border: '1px solid var(--admin-border)', whiteSpace: 'pre-wrap' }}>
                      {ex.motivation || 'N/A'}
                    </p>
                  </div>
                </div>

                <div style={{ background: 'var(--admin-accent-subtle)', padding: '10px 12px', borderRadius: 'var(--admin-radius-md)', border: '1px solid var(--admin-accent-border)', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--admin-warning-text)' }}>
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
