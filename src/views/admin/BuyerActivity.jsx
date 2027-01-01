import { useState, useEffect, useMemo, useCallback, useRef, Fragment } from 'react';
import {
  Activity,
  Search,
  Filter,
  Copy,
  Check,
  MessageSquare,
  Mail,
  User,
  ShoppingBag,
  Heart,
  ChevronDown,
  RefreshCw,
  Clock,
  MapPin,
  Building,
  Phone,
  Globe,
  Bot,
  TrendingUp,
  Download,
  ChevronUp,
  X,
  ExternalLink,
  Zap,
  AlertCircle,
  Info,
  Server,
  ShieldCheck
} from '../../components/icons.jsx';
import { supabase } from '../../supabaseClient.js';
import { resolveBuyerAcquisition } from '../../utils/acquisitionResolver.js';
import {
  buildProfileLookupMap,
  buildProductLookupMap,
  buildAllActivities,
  buildGroupedBuyers,
  getBuyerKey,
  formatActivityTimeClean as formatTimeClean,
  getWhatsAppUrl,
  getGroupedWhatsAppUrl,
  getActivityBadgeClass,
} from '../../utils/buyerActivityUtils.js';
import AdminLoadingScreen from './AdminLoadingScreen.jsx';

/**
 * Formatting helpers for GA4 + Cloudflare RUM analytics dashboard
 */
const RANGE_OPTIONS = [
  { value: '7d', label: '7D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
];

const CONVERSION_EVENT_LABELS = {
  whatsapp_click: 'WhatsApp Clicks',
  generate_lead: 'Lead Enquiries',
  purchase: 'Purchases',
  add_to_cart: 'Add to Cart',
  view_item: 'Product Views',
  sign_up: 'Sign Ups',
};

const CONVERSION_EVENT_ORDER = [
  'whatsapp_click',
  'generate_lead',
  'purchase',
  'add_to_cart',
  'view_item',
  'sign_up',
];

let regionDisplayNames;
function formatCountryLabel(raw) {
  const val = String(raw || '').trim();
  if (!val || val.toLowerCase() === '(not set)' || val.toLowerCase() === 'unknown') {
    return 'Unknown';
  }
  if (/^[A-Za-z]{2}$/.test(val)) {
    try {
      if (!regionDisplayNames && typeof Intl !== 'undefined' && Intl.DisplayNames) {
        regionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
      }
      const resolved = regionDisplayNames?.of(val.toUpperCase());
      if (resolved) return resolved;
    } catch {
      // fall back to code
    }
  }
  return val;
}

function formatNum(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-IN');
}

function normalizeRatePercent(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n <= 1 ? n * 100 : n;
}

function formatDurationSec(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

function formatBytes(bytes) {
  const b = Number(bytes);
  if (!Number.isFinite(b) || b <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  const scaled = b / Math.pow(1024, idx);
  return `${scaled >= 100 || idx === 0 ? Math.round(scaled) : scaled.toFixed(1)} ${units[idx]}`;
}

function formatShortDate(dateStr) {
  const s = String(dateStr || '').trim();
  if (!s) return '';
  let iso = s;
  if (/^\d{8}$/.test(s)) {
    iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function normalizeDateKey(dateStr) {
  const s = String(dateStr || '').trim();
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return s.slice(0, 10);
}

function formatRelativeUpdated(timestampMs, nowMs) {
  if (!timestampMs) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins === 1) return 'Updated 1 min ago';
  if (mins < 60) return `Updated ${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  return hrs === 1 ? 'Updated 1 hr ago' : `Updated ${hrs} hr ago`;
}

function computeDelta(current, previous) {
  const curr = Number(current);
  const prev = Number(previous);
  if (!Number.isFinite(curr) || !Number.isFinite(prev)) return null;
  if (prev === 0) {
    if (curr === 0) return { text: '0%', dir: 'flat' };
    return { text: 'New', dir: 'up' };
  }
  const pct = ((curr - prev) / prev) * 100;
  if (Math.abs(pct) < 0.1) return { text: '0%', dir: 'flat' };
  return {
    text: `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`,
    dir: pct > 0 ? 'up' : 'down',
  };
}

function computePointDelta(currentPct, previousPct) {
  if (!Number.isFinite(currentPct) || !Number.isFinite(previousPct)) return null;
  const diff = currentPct - previousPct;
  if (Math.abs(diff) < 0.1) return { text: '0 pp', dir: 'flat' };
  return {
    text: `${diff > 0 ? '+' : ''}${diff.toFixed(1)} pp`,
    dir: diff > 0 ? 'up' : 'down',
  };
}

/**
 * Clean, responsive inline SVG trend chart comparing GA4 sessions vs Cloudflare visits.
 */
function TrafficTrendChart({ ga4Daily = [], cfDaily = [] }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const series = useMemo(() => {
    const byDate = new Map();

    (Array.isArray(ga4Daily) ? ga4Daily : []).forEach((row) => {
      const key = normalizeDateKey(row?.date);
      if (!key) return;
      const entry = byDate.get(key) || { date: key, ga4Sessions: null, ga4Users: null, cfVisits: null, cfPageViews: null };
      entry.ga4Sessions = Number(row?.sessions) || 0;
      entry.ga4Users = Number(row?.activeUsers) || 0;
      byDate.set(key, entry);
    });

    (Array.isArray(cfDaily) ? cfDaily : []).forEach((row) => {
      const key = normalizeDateKey(row?.date);
      if (!key) return;
      const entry = byDate.get(key) || { date: key, ga4Sessions: null, ga4Users: null, cfVisits: null, cfPageViews: null };
      entry.cfVisits = Number(row?.visits) || 0;
      entry.cfPageViews = Number(row?.pageLoads ?? row?.pageViews) || 0;
      byDate.set(key, entry);
    });

    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [ga4Daily, cfDaily]);

  const hasGa4 = series.some((d) => d.ga4Sessions !== null);
  const hasCf = series.some((d) => d.cfVisits !== null);

  if (series.length === 0 || (!hasGa4 && !hasCf)) {
    return <div className="wa-empty">No daily traffic series available for this period yet.</div>;
  }

  const width = 760;
  const height = 220;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const rawMax = series.reduce((acc, d) => {
    return Math.max(acc, d.ga4Sessions || 0, d.cfVisits || 0);
  }, 0);
  const yMax = rawMax <= 0 ? 10 : Math.ceil(rawMax / 4) * 4;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const getX = (idx) => {
    if (series.length === 1) return padL + plotW / 2;
    return padL + (idx / (series.length - 1)) * plotW;
  };
  const getY = (val) => padT + plotH - (Math.max(0, Number(val) || 0) / yMax) * plotH;

  const buildPolyline = (accessor) => {
    const segments = [];
    let current = [];
    series.forEach((d, idx) => {
      const v = accessor(d);
      if (v === null || v === undefined) {
        if (current.length > 0) {
          segments.push(current);
          current = [];
        }
      } else {
        current.push(`${getX(idx).toFixed(1)},${getY(v).toFixed(1)}`);
      }
    });
    if (current.length > 0) segments.push(current);
    return segments;
  };

  const ga4Segments = hasGa4 ? buildPolyline((d) => d.ga4Sessions) : [];
  const cfSegments = hasCf ? buildPolyline((d) => d.cfVisits) : [];

  const xTickIndices = [];
  const maxLabels = Math.min(7, series.length);
  if (maxLabels === 1) {
    xTickIndices.push(0);
  } else {
    for (let i = 0; i < maxLabels; i++) {
      xTickIndices.push(Math.round((i / (maxLabels - 1)) * (series.length - 1)));
    }
  }
  const uniqueXTickIndices = [...new Set(xTickIndices)];

  const activePoint = hoverIdx !== null ? series[hoverIdx] : null;
  const activeX = hoverIdx !== null ? getX(hoverIdx) : 0;
  const tooltipOnLeft = activeX > width * 0.6;

  return (
    <div className="wa-chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="wa-chart-svg"
        role="img"
        aria-label="Daily traffic trend comparing GA4 sessions and Cloudflare visits"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (!rect.width) return;
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          if (series.length === 1) {
            setHoverIdx(0);
            return;
          }
          const ratio = Math.min(1, Math.max(0, (relX - padL) / plotW));
          const nearest = Math.round(ratio * (series.length - 1));
          setHoverIdx(nearest);
        }}
      >
        {/* Horizontal gridlines + Y labels */}
        {yTicks.map((tick) => {
          const y = getY(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--admin-border-subtle)"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--admin-text-muted)"
              >
                {tick >= 1000 ? `${(tick / 1000).toFixed(tick % 1000 === 0 ? 0 : 1)}k` : tick}
              </text>
            </g>
          );
        })}

        {/* X-axis date labels */}
        {uniqueXTickIndices.map((idx) => (
          <text
            key={series[idx].date}
            x={getX(idx)}
            y={height - 8}
            textAnchor={idx === 0 && uniqueXTickIndices.length > 1 ? 'start' : idx === series.length - 1 && uniqueXTickIndices.length > 1 ? 'end' : 'middle'}
            fontSize="11"
            fill="var(--admin-text-muted)"
          >
            {formatShortDate(series[idx].date)}
          </text>
        ))}

        {/* Cloudflare RUM line */}
        {cfSegments.map((pts, i) => (
          <polyline
            key={`cf-${i}`}
            fill="none"
            stroke="var(--admin-metric-orange)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={pts.join(' ')}
          />
        ))}

        {/* GA4 Sessions line */}
        {ga4Segments.map((pts, i) => (
          <polyline
            key={`ga4-${i}`}
            fill="none"
            stroke="var(--admin-metric-blue)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={pts.join(' ')}
          />
        ))}

        {/* Single-point markers when only 1 day exists */}
        {series.length === 1 && hasCf && series[0].cfVisits !== null && (
          <circle cx={getX(0)} cy={getY(series[0].cfVisits)} r="4" fill="var(--admin-metric-orange)" />
        )}
        {series.length === 1 && hasGa4 && series[0].ga4Sessions !== null && (
          <circle cx={getX(0)} cy={getY(series[0].ga4Sessions)} r="4" fill="var(--admin-metric-blue)" />
        )}

        {/* Active hover guide & markers */}
        {activePoint && (
          <g>
            <line
              x1={activeX}
              y1={padT}
              x2={activeX}
              y2={padT + plotH}
              stroke="var(--admin-border-strong)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            {activePoint.cfVisits !== null && (
              <circle
                cx={activeX}
                cy={getY(activePoint.cfVisits)}
                r="4"
                fill="var(--admin-metric-orange)"
                stroke="var(--admin-surface)"
                strokeWidth="1.5"
              />
            )}
            {activePoint.ga4Sessions !== null && (
              <circle
                cx={activeX}
                cy={getY(activePoint.ga4Sessions)}
                r="4"
                fill="var(--admin-metric-blue)"
                stroke="var(--admin-surface)"
                strokeWidth="1.5"
              />
            )}
          </g>
        )}
      </svg>

      {activePoint && (
        <div
          className="wa-chart-tooltip"
          style={
            tooltipOnLeft
              ? { right: `${Math.max(8, ((width - activeX) / width) * 100 + 2)}%` }
              : { left: `${Math.min(72, (activeX / width) * 100 + 2)}%` }
          }
        >
          <div className="wa-tooltip-date">{formatShortDate(activePoint.date)}</div>
          {activePoint.ga4Sessions !== null && (
            <>
              <div className="wa-tooltip-row">
                <span className="wa-tooltip-row-label">
                  <span className="wa-tooltip-dot is-ga4" />
                  GA4 Sessions
                </span>
                <span className="wa-tooltip-val">{formatNum(activePoint.ga4Sessions)}</span>
              </div>
              <div className="wa-tooltip-row">
                <span className="wa-tooltip-row-label">GA4 Users</span>
                <span className="wa-tooltip-val">{formatNum(activePoint.ga4Users)}</span>
              </div>
            </>
          )}
          {activePoint.cfVisits !== null && (
            <>
              <div className="wa-tooltip-row">
                <span className="wa-tooltip-row-label">
                  <span className="wa-tooltip-dot is-cf" />
                  CF Visits
                </span>
                <span className="wa-tooltip-val">{formatNum(activePoint.cfVisits)}</span>
              </div>
              <div className="wa-tooltip-row">
                <span className="wa-tooltip-row-label">CF Pageviews</span>
                <span className="wa-tooltip-val">{formatNum(activePoint.cfPageViews)}</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Compact setup card displayed when a provider is unconfigured
 */
function ProviderSetupCard({ title, description, envVars = [], optionalVars = [] }) {
  return (
    <div className="wa-setup-card">
      <div className="wa-setup-header">
        <div className="wa-setup-title">
          <Info size={15} style={{ color: 'var(--admin-warning)' }} />
          <span>{title}</span>
        </div>
        <span className="wa-setup-tag">Setup Required</span>
      </div>
      <p className="wa-setup-desc">{description}</p>
      <div className="wa-env-list">
        {envVars.map((name) => (
          <code key={name} className="wa-env-chip">{name}</code>
        ))}
        {optionalVars.map((name) => (
          <code key={name} className="wa-env-chip is-optional" title="Optional">{name} (optional)</code>
        ))}
      </div>
    </div>
  );
}

/**
 * Reusable horizontal proportion list card
 */
function BarList({ items = [], barClass = '', emptyText = 'No data for this period.', maxItems = 10 }) {
  const sliced = items.slice(0, maxItems);
  if (sliced.length === 0) {
    return <div className="wa-empty">{emptyText}</div>;
  }
  const maxVal = Math.max(1, ...sliced.map((it) => Number(it.value) || 0));

  return (
    <div className="wa-list">
      {sliced.map((item) => {
        const val = Number(item.value) || 0;
        const pct = val > 0 ? Math.max(3, Math.round((val / maxVal) * 100)) : 0;
        return (
          <div key={item.key} className="wa-list-row">
            <div className="wa-list-row-top">
              <span className="wa-list-name" title={item.title || item.label}>
                {item.label}
                {item.subLabel ? <span className="wa-list-name-sub">{item.subLabel}</span> : null}
              </span>
              <span className="wa-list-metrics">
                {item.secondary ? <span className="wa-list-secondary">{item.secondary}</span> : null}
                <span className="wa-list-val">{formatNum(val)}</span>
              </span>
            </div>
            <div className="wa-bar-track">
              <div className={`wa-bar-fill ${barClass}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Dedicated GA4 + Cloudflare RUM Analytics View
 * Mounted only when viewMode === 'traffic' so realtime polling cleanly starts/stops.
 */
function WebsiteTrafficDashboard({ refreshNonce = 0 }) {
  const [range, setRange] = useState('30d');
  const [payload, setPayload] = useState(null);
  const [realtime, setRealtime] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [pagesSource, setPagesSource] = useState('ga4');
  const [devicesSource, setDevicesSource] = useState('ga4');
  const [channelsSource, setChannelsSource] = useState('ga4');

  const rangeRef = useRef(range);
  rangeRef.current = range;
  const didMountRef = useRef(false);

  const fetchAnalytics = useCallback(async ({ targetRange, refresh = false, withRealtime = false, realtimeOnly = false } = {}) => {
    const activeRange = targetRange || rangeRef.current;

    if (!realtimeOnly) {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setApiError(null);
    }

    try {
      const { data: sessionData } = (await supabase?.auth?.getSession?.()) || {};
      const token = sessionData?.session?.access_token;
      if (!token) {
        if (!realtimeOnly) {
          setApiError('Admin session expired. Please sign in again to view analytics.');
        }
        return;
      }

      const params = new URLSearchParams({ range: activeRange });
      if (refresh) params.set('refresh', '1');
      if (withRealtime) params.set('realtime', '1');

      const res = await fetch(`/api/admin/analytics?${params.toString()}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = json?.error || `Analytics API returned HTTP ${res.status}`;
        if (!realtimeOnly) setApiError(msg);
        return;
      }

      if (json && typeof json === 'object') {
        if (json.providers?.realtime && json.providers.realtime.status !== 'skipped') {
          setRealtime(json.providers.realtime);
        }
        if (!realtimeOnly) {
          setPayload(json);
          setLastUpdatedAt(Date.now());
          setNowTick(Date.now());
        }
      }
    } catch (err) {
      if (!realtimeOnly) {
        setApiError(err?.message || 'Unable to reach analytics endpoint.');
      }
    } finally {
      if (!realtimeOnly) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // Fetch on mount and whenever range changes
  useEffect(() => {
    void fetchAnalytics({ targetRange: range, withRealtime: true });
  }, [range, fetchAnalytics]);

  // Respond to parent header Refresh button
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (refreshNonce > 0) {
      void fetchAnalytics({ targetRange: rangeRef.current, refresh: true, withRealtime: true });
    }
  }, [refreshNonce, fetchAnalytics]);

  // Relative timestamp ticker (every 30s)
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  // Visibility-aware GA4 realtime polling (60s interval, pauses in background tabs)
  useEffect(() => {
    let intervalId = null;

    const startPolling = () => {
      if (intervalId) return;
      intervalId = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          void fetchAnalytics({ targetRange: rangeRef.current, withRealtime: true, realtimeOnly: true });
        }
      }, 60000);
    };

    const stopPolling = () => {
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchAnalytics({ targetRange: rangeRef.current, withRealtime: true, realtimeOnly: true });
        startPolling();
      } else {
        stopPolling();
      }
    };

    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      startPolling();
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      stopPolling();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [fetchAnalytics]);

  const ga4 = payload?.providers?.ga4 || null;
  const cf = payload?.providers?.cloudflare || null;
  const ga4Ok = ga4?.status === 'ok' && Boolean(ga4?.data);
  const cfOk = cf?.status === 'ok' && Boolean(cf?.data);
  const ga4Unconfigured = ga4?.status === 'unconfigured';
  const cfUnconfigured = cf?.status === 'unconfigured';
  const ga4Error = ga4?.status === 'error' ? (ga4.error || 'GA4 returned an error.') : null;
  const cfError = cf?.status === 'error' ? (cf.error || 'Cloudflare RUM returned an error.') : null;

  const cfMeta = cf?.meta || null;
  const isCfClamped = Boolean(cfMeta?.clampedToDays && cfMeta?.requestedDays && cfMeta.clampedToDays < cfMeta.requestedDays);
  const isCfSampled = Boolean(cfMeta?.isSampled);

  const overview = ga4Ok ? (ga4.data?.overview || {}) : {};
  const prevOverview = overview.previous || {};
  const cfTotalVisits = cfOk ? Number(cf.data?.totalVisits ?? cf.data?.totals?.visits) || 0 : 0;
  const cfTotalPageLoads = cfOk ? Number(cf.data?.totalPageLoads ?? cf.data?.totals?.pageViews) || 0 : 0;
  const cfZone = cfOk ? (cf.data?.zone || null) : null;
  const cfZoneError = cfOk ? (cf.data?.zoneError || cfMeta?.zoneError || null) : null;

  const ga4Daily = ga4Ok && Array.isArray(ga4.data?.daily) ? ga4.data.daily : [];
  const cfDaily = cfOk && Array.isArray(cf.data?.daily) ? cf.data.daily : [];

  const aiReferrals = ga4Ok && Array.isArray(ga4.data?.aiReferrals) ? ga4.data.aiReferrals : [];
  const aiTotalSessions = aiReferrals.reduce((s, r) => s + (Number(r?.sessions) || 0), 0);

  const ga4Channels = ga4Ok && Array.isArray(ga4.data?.channels) ? ga4.data.channels : [];
  const cfReferrers = cfOk && Array.isArray(cf.data?.referrers)
    ? cf.data.referrers
    : (cfOk && Array.isArray(cf.data?.topReferrers) ? cf.data.topReferrers : []);

  const ga4Pages = ga4Ok && Array.isArray(ga4.data?.topPages) ? ga4.data.topPages : [];
  const cfPaths = cfOk && Array.isArray(cf.data?.paths)
    ? cf.data.paths
    : (cfOk && Array.isArray(cf.data?.topPaths) ? cf.data.topPaths : []);

  const ga4Countries = ga4Ok && Array.isArray(ga4.data?.countries) ? ga4.data.countries : [];
  const cfCountries = cfOk && Array.isArray(cf.data?.countries) ? cf.data.countries : [];
  const ga4Cities = ga4Ok && Array.isArray(ga4.data?.cities) ? ga4.data.cities : [];

  const ga4Devices = ga4Ok && Array.isArray(ga4.data?.devices) ? ga4.data.devices : [];
  const cfDevices = cfOk && Array.isArray(cf.data?.devices) ? cf.data.devices : [];

  const ga4Events = ga4Ok && Array.isArray(ga4.data?.events) ? ga4.data.events : [];
  const eventMap = useMemo(() => {
    const map = new Map();
    ga4Events.forEach((ev) => {
      if (!ev?.name) return;
      map.set(ev.name, { count: Number(ev.count) || 0, users: Number(ev.users) || 0 });
    });
    return map;
  }, [ga4Events]);

  const keyConversionsCount =
    (eventMap.get('whatsapp_click')?.count || 0) +
    (eventMap.get('generate_lead')?.count || 0) +
    (eventMap.get('purchase')?.count || 0);

  const currentEngagementPct = normalizeRatePercent(overview.engagementRate);
  const previousEngagementPct = prevOverview.engagementRate != null ? normalizeRatePercent(prevOverview.engagementRate) : NaN;

  const usersDelta = ga4Ok && prevOverview.activeUsers != null ? computeDelta(overview.activeUsers, prevOverview.activeUsers) : null;
  const sessionsDelta = ga4Ok && prevOverview.sessions != null ? computeDelta(overview.sessions, prevOverview.sessions) : null;
  const engagementDelta = ga4Ok && Number.isFinite(previousEngagementPct) ? computePointDelta(currentEngagementPct, previousEngagementPct) : null;

  const effectivePagesSource = (pagesSource === 'cf' && cfOk) || !ga4Ok ? (cfOk ? 'cf' : 'ga4') : 'ga4';
  const effectiveDevicesSource = (devicesSource === 'cf' && cfOk) || !ga4Ok ? (cfOk ? 'cf' : 'ga4') : 'ga4';
  const effectiveChannelsSource = (channelsSource === 'cf' && cfOk) || !ga4Ok ? (cfOk ? 'cf' : 'ga4') : 'ga4';

  const countriesItems = ga4Ok
    ? ga4Countries.map((c) => ({
        key: `ga4-c-${c?.country}`,
        label: formatCountryLabel(c?.country),
        value: Number(c?.sessions) || 0,
        secondary: c?.users != null ? `${formatNum(c.users)} users` : null,
      }))
    : cfCountries.map((c) => {
        const loads = c?.pageLoads ?? c?.pageViews;
        return {
          key: `cf-c-${c?.country}`,
          label: formatCountryLabel(c?.country),
          value: Number(c?.visits) || 0,
          secondary: loads != null ? `${formatNum(loads)} views` : null,
        };
      });

  const cityItems = ga4Cities.map((c, idx) => {
    const cityLabel = !c?.city || String(c.city).toLowerCase() === '(not set)' ? 'Unknown' : c.city;
    const countryLabel = formatCountryLabel(c?.country);
    return {
      key: `city-${cityLabel}-${countryLabel}-${idx}`,
      label: cityLabel,
      subLabel: countryLabel !== 'Unknown' ? countryLabel : '',
      value: Number(c?.sessions) || 0,
      secondary: c?.users != null ? `${formatNum(c.users)} users` : null,
    };
  });

  const deviceRows = effectiveDevicesSource === 'ga4'
    ? ga4Devices.map((d) => ({
        key: String(d?.device || 'other').toLowerCase(),
        label: String(d?.device || 'Unknown').replace(/^\w/, (ch) => ch.toUpperCase()),
        value: Number(d?.sessions) || 0,
        secondary: d?.users != null ? `${formatNum(d.users)} users` : null,
      }))
    : cfDevices.map((d) => {
        const loads = d?.pageLoads ?? d?.pageViews;
        return {
          key: String(d?.device || 'other').toLowerCase(),
          label: String(d?.device || 'Unknown').replace(/^\w/, (ch) => ch.toUpperCase()),
          value: Number(d?.visits) || 0,
          secondary: loads != null ? `${formatNum(loads)} views` : null,
        };
      });
  const totalDeviceVal = deviceRows.reduce((s, r) => s + r.value, 0);

  const orderedEvents = useMemo(() => {
    const seen = new Set();
    const list = [];
    CONVERSION_EVENT_ORDER.forEach((name) => {
      if (eventMap.has(name) || ga4Ok) {
        const entry = eventMap.get(name) || { count: 0, users: 0 };
        list.push({
          key: name,
          label: CONVERSION_EVENT_LABELS[name] || name,
          subLabel: name,
          value: entry.count,
          secondary: entry.users > 0 ? `${formatNum(entry.users)} users` : null,
        });
        seen.add(name);
      }
    });
    ga4Events.forEach((ev) => {
      if (!ev?.name || seen.has(ev.name)) return;
      list.push({
        key: ev.name,
        label: ev.name,
        value: Number(ev.count) || 0,
        secondary: ev.users ? `${formatNum(ev.users)} users` : null,
      });
    });
    return list;
  }, [eventMap, ga4Events, ga4Ok]);

  const rtOk = realtime?.status === 'ok' && realtime?.data;
  const rtActive = rtOk ? Number(realtime.data.activeUsers) || 0 : null;
  const rtTitle = rtOk
    ? `Active right now (GA4 Realtime)${Array.isArray(realtime.data.countries) && realtime.data.countries.length ? ` · Top: ${realtime.data.countries.slice(0, 3).map((c) => `${formatCountryLabel(c.country)} (${c.activeUsers})`).join(', ')}` : ''}`
    : realtime?.status === 'unconfigured'
      ? 'GA4 Realtime not configured'
      : 'Realtime active users unavailable';

  const updatedText = formatRelativeUpdated(lastUpdatedAt, nowTick);

  return (
    <div className="wa-dashboard">
      {/* Controls Bar */}
      <div className="wa-controls-bar">
        <div className="wa-controls-left">
          <div className="wa-range-group" role="tablist" aria-label="Date range">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={range === opt.value}
                className={`wa-range-btn ${range === opt.value ? 'active' : ''}`}
                onClick={() => setRange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <span
            className={`wa-realtime-badge ${rtOk ? '' : 'is-idle'}`}
            title={rtTitle}
          >
            <span className="wa-realtime-dot" />
            {rtOk ? `${formatNum(rtActive)} live now` : 'Live unavailable'}
          </span>

          {isCfClamped && (
            <span
              className="wa-info-pill"
              title={`Requested ${cfMeta.requestedDays}d, Cloudflare Free RUM retains ${cfMeta.clampedToDays}d.`}
            >
              <Info size={12} />
              RUM limited to {cfMeta.clampedToDays}d on Free plan
            </span>
          )}

          {isCfSampled && (
            <span
              className="wa-info-pill is-neutral"
              title={`Cloudflare RUM sample interval: up to ${cfMeta.maxSampleInterval || 'auto'}x`}
            >
              Sampled data
            </span>
          )}
        </div>

        <div className="wa-controls-right">
          {updatedText && (
            <span className="wa-updated-label">
              <Clock size={12} />
              {updatedText}
              {payload?.cached ? ' (cached)' : ''}
            </span>
          )}
          <button
            type="button"
            className="wa-refresh-btn"
            disabled={loading || refreshing}
            onClick={() => void fetchAnalytics({ targetRange: range, refresh: true, withRealtime: true })}
          >
            <RefreshCw size={13} className={(loading || refreshing) ? 'spin' : ''} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Non-blocking error banners */}
      {(apiError || ga4Error || cfError) && (
        <div className="wa-banner-stack">
          {apiError && (
            <div className="wa-banner" role="alert">
              <div className="wa-banner-content">
                <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />
                <div>
                  <span className="wa-banner-title">Analytics error:</span>
                  <span>{apiError}</span>
                </div>
              </div>
              <button
                type="button"
                className="wa-banner-action"
                onClick={() => void fetchAnalytics({ targetRange: range, refresh: true, withRealtime: true })}
              >
                Retry
              </button>
            </div>
          )}
          {ga4Error && (
            <div className="wa-banner is-warning" role="alert">
              <div className="wa-banner-content">
                <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />
                <div>
                  <span className="wa-banner-title">GA4 unavailable:</span>
                  <span>{ga4Error}</span>
                </div>
              </div>
            </div>
          )}
          {cfError && (
            <div className="wa-banner is-warning" role="alert">
              <div className="wa-banner-content">
                <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />
                <div>
                  <span className="wa-banner-title">Cloudflare RUM unavailable:</span>
                  <span>{cfError}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Initial Loading State */}
      {loading && !payload ? (
        <div className="wa-card">
          <AdminLoadingScreen
            compact
            title="Loading Website Traffic & AI Analytics..."
            subtitle="Fetching GA4 and Cloudflare Web Analytics metrics…"
          />
        </div>
      ) : (
        <>
          {/* Setup Cards when either provider is unconfigured */}
          {(ga4Unconfigured || cfUnconfigured) && (
            <div className="wa-setup-grid">
              {ga4Unconfigured && (
                <ProviderSetupCard
                  title="Google Analytics 4 (GA4)"
                  description="Connect a Google Cloud Service Account with Viewer access to enable users, sessions, engagement rate, AI referrals, cities, and conversion events. Use the numeric Property ID (not G-...)."
                  envVars={['GA4_PROPERTY_ID', 'GA_CLIENT_EMAIL', 'GA_PRIVATE_KEY']}
                />
              )}
              {cfUnconfigured && (
                <ProviderSetupCard
                  title="Cloudflare Web Analytics (RUM)"
                  description="Connect Cloudflare GraphQL Analytics for ad-blocker-proof visits, pageviews, top paths, and optional Zone HTTP cache & error health."
                  envVars={['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_RUM_SITE_TAG']}
                  optionalVars={['CLOUDFLARE_ZONE_ID']}
                />
              )}
            </div>
          )}

          {/* Primary KPI Row (GA4 + Cloudflare side-by-side) */}
          {(ga4Ok || cfOk) && (
            <div className="wa-kpi-grid">
              <div className="wa-kpi-card">
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">Active Users</span>
                  <span className="wa-source-chip is-ga4">GA4</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{ga4Ok ? formatNum(overview.activeUsers) : '—'}</span>
                  {usersDelta && <span className={`wa-delta is-${usersDelta.dir}`}>{usersDelta.text}</span>}
                </div>
                <span className="wa-kpi-sub">
                  {ga4Ok ? `${formatNum(overview.screenPageViews)} pageviews` : 'GA4 not connected'}
                </span>
              </div>

              <div className="wa-kpi-card">
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">Sessions</span>
                  <span className="wa-source-chip is-ga4">GA4</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{ga4Ok ? formatNum(overview.sessions) : '—'}</span>
                  {sessionsDelta && <span className={`wa-delta is-${sessionsDelta.dir}`}>{sessionsDelta.text}</span>}
                </div>
                <span className="wa-kpi-sub">
                  {ga4Ok ? `Avg ${formatDurationSec(overview.averageSessionDuration)} · ${formatNum(overview.engagedSessions)} engaged` : 'GA4 not connected'}
                </span>
              </div>

              <div className="wa-kpi-card">
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">Engagement Rate</span>
                  <span className="wa-source-chip is-ga4">GA4</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{ga4Ok ? `${currentEngagementPct.toFixed(1)}%` : '—'}</span>
                  {engagementDelta && <span className={`wa-delta is-${engagementDelta.dir}`}>{engagementDelta.text}</span>}
                </div>
                <span className="wa-kpi-sub">
                  {ga4Ok ? `vs ${Number.isFinite(previousEngagementPct) ? `${previousEngagementPct.toFixed(1)}%` : '—'} prev period` : 'GA4 not connected'}
                </span>
              </div>

              <div className="wa-kpi-card">
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">RUM Visits</span>
                  <span className="wa-source-chip is-cf">Cloudflare</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{cfOk ? formatNum(cfTotalVisits) : '—'}</span>
                </div>
                <span className="wa-kpi-sub">
                  {cfOk
                    ? `${formatNum(cfTotalPageLoads)} page loads${isCfClamped ? ` (${cfMeta.clampedToDays}d)` : ' · Ad-blocker-proof'}`
                    : 'Cloudflare RUM not connected'}
                </span>
              </div>

              <div className="wa-kpi-card">
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">Key Conversions</span>
                  <span className="wa-source-chip is-ga4">GA4</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{ga4Ok ? formatNum(keyConversionsCount) : '—'}</span>
                </div>
                <span className="wa-kpi-sub">
                  {ga4Ok
                    ? `WA ${formatNum(eventMap.get('whatsapp_click')?.count || 0)} · Lead ${formatNum(eventMap.get('generate_lead')?.count || 0)} · Buy ${formatNum(eventMap.get('purchase')?.count || 0)}`
                    : 'whatsapp, lead, purchase'}
                </span>
              </div>
            </div>
          )}

          {/* Daily Traffic Trend Chart */}
          {(ga4Ok || cfOk) && (
            <div className="wa-card">
              <div className="wa-card-header">
                <div className="wa-card-title-group">
                  <h2 className="wa-card-title">Daily Traffic Trend</h2>
                  <span className="wa-card-subtitle">
                    {ga4Ok && cfOk
                      ? 'GA4 sessions vs ad-blocker-proof Cloudflare RUM visits'
                      : ga4Ok
                        ? 'Daily GA4 sessions'
                        : 'Daily Cloudflare RUM visits'}
                  </span>
                </div>
                <div className="wa-chart-legend">
                  {ga4Ok && (
                    <span className="wa-legend-item">
                      <span className="wa-legend-swatch is-ga4" />
                      GA4 Sessions
                    </span>
                  )}
                  {cfOk && (
                    <span className="wa-legend-item">
                      <span className="wa-legend-swatch is-cf" />
                      Cloudflare Visits
                    </span>
                  )}
                </div>
              </div>
              <TrafficTrendChart ga4Daily={ga4Daily} cfDaily={cfDaily} />
            </div>
          )}

          {/* AI Referrals & Channels Breakdown */}
          {(ga4Ok || cfOk) && (
            <div className="wa-grid-2">
              <div className="wa-card">
                <div className="wa-card-header">
                  <div className="wa-card-title-group">
                    <h2 className="wa-card-title">
                      <Bot size={15} style={{ color: 'var(--admin-metric-purple)' }} />
                      AI Traffic &amp; Assistants
                    </h2>
                    <span className="wa-card-subtitle">ChatGPT, Perplexity, Claude, Gemini &amp; more</span>
                  </div>
                  <span className="wa-source-chip is-ai">
                    {ga4Ok ? `${formatNum(aiTotalSessions)} sessions` : 'GA4 required'}
                  </span>
                </div>
                {ga4Ok ? (
                  <BarList
                    barClass="is-ai"
                    emptyText="No AI assistant referrals recorded in this period."
                    items={aiReferrals.map((r) => ({
                      key: String(r?.source || 'unknown'),
                      label: r?.source || 'Unknown',
                      value: Number(r?.sessions) || 0,
                      secondary: r?.users != null ? `${formatNum(r.users)} users` : null,
                    }))}
                  />
                ) : (
                  <div className="wa-empty">Connect GA4 to isolate AI assistant referrals.</div>
                )}
              </div>

              <div className="wa-card">
                <div className="wa-card-header">
                  <div className="wa-card-title-group">
                    <h2 className="wa-card-title">
                      {effectiveChannelsSource === 'ga4' ? 'Acquisition Channels' : 'Top Referrers'}
                    </h2>
                    <span className="wa-card-subtitle">
                      {effectiveChannelsSource === 'ga4'
                        ? 'AI Assistants separated from Search, Social, Direct & Referral'
                        : 'Cloudflare RUM referrer hostnames'}
                    </span>
                  </div>
                  {ga4Ok && cfOk && (
                    <div className="wa-mini-tabs">
                      <button
                        type="button"
                        className={`wa-mini-tab ${effectiveChannelsSource === 'ga4' ? 'active' : ''}`}
                        onClick={() => setChannelsSource('ga4')}
                      >
                        Channels
                      </button>
                      <button
                        type="button"
                        className={`wa-mini-tab ${effectiveChannelsSource === 'cf' ? 'active' : ''}`}
                        onClick={() => setChannelsSource('cf')}
                      >
                        CF Hosts
                      </button>
                    </div>
                  )}
                </div>
                {effectiveChannelsSource === 'ga4' ? (
                  <BarList
                    barClass="is-channel"
                    emptyText="No channel attribution recorded in this period."
                    items={ga4Channels.map((ch) => ({
                      key: String(ch?.name || 'unknown'),
                      label: ch?.name || 'Unknown',
                      value: Number(ch?.sessions) || 0,
                      secondary: ch?.users != null ? `${formatNum(ch.users)} users` : null,
                    }))}
                  />
                ) : (
                  <BarList
                    barClass="is-cf"
                    emptyText="No external referrers recorded by Cloudflare RUM."
                    items={cfReferrers.map((r) => {
                      const loads = r?.pageLoads ?? r?.pageViews;
                      return {
                        key: String(r?.host || 'direct'),
                        label: r?.host || 'Direct',
                        value: Number(r?.visits) || 0,
                        secondary: loads != null ? `${formatNum(loads)} views` : null,
                      };
                    })}
                  />
                )}
              </div>
            </div>
          )}

          {/* Global Geography: Countries + Top Cities */}
          {(ga4Ok || cfOk) && (
            <div className="wa-grid-2">
              <div className="wa-card">
                <div className="wa-card-header">
                  <div className="wa-card-title-group">
                    <h2 className="wa-card-title">
                      <Globe size={15} style={{ color: 'var(--admin-metric-teal)' }} />
                      Countries
                    </h2>
                    <span className="wa-card-subtitle">Global visitor distribution</span>
                  </div>
                  <span className={`wa-source-chip ${ga4Ok ? 'is-ga4' : 'is-cf'}`}>
                    {ga4Ok ? 'GA4' : 'Cloudflare'}
                  </span>
                </div>
                <BarList
                  barClass="is-geo"
                  emptyText="No country data available yet."
                  items={countriesItems}
                />
              </div>

              <div className="wa-card">
                <div className="wa-card-header">
                  <div className="wa-card-title-group">
                    <h2 className="wa-card-title">
                      <MapPin size={15} style={{ color: 'var(--admin-metric-teal)' }} />
                      Top Cities
                    </h2>
                    <span className="wa-card-subtitle">All regions worldwide</span>
                  </div>
                  <span className="wa-source-chip is-ga4">GA4</span>
                </div>
                {ga4Ok ? (
                  <BarList
                    barClass="is-geo"
                    emptyText="No city data available yet."
                    items={cityItems}
                  />
                ) : (
                  <div className="wa-empty">Connect GA4 to view city-level global traffic.</div>
                )}
              </div>
            </div>
          )}

          {/* Top Pages & Optional Cloudflare Zone Edge Health */}
          {(ga4Ok || cfOk) && (
            <div className={cfZone || cfZoneError ? 'wa-grid-asymmetric' : ''}>
              <div className="wa-card">
                <div className="wa-card-header">
                  <div className="wa-card-title-group">
                    <h2 className="wa-card-title">Top Viewed Pages</h2>
                    <span className="wa-card-subtitle">
                      {effectivePagesSource === 'ga4' ? 'GA4 pageviews and active users' : 'Cloudflare RUM visits and pageviews'}
                    </span>
                  </div>
                  {ga4Ok && cfOk && (
                    <div className="wa-mini-tabs">
                      <button
                        type="button"
                        className={`wa-mini-tab ${effectivePagesSource === 'ga4' ? 'active' : ''}`}
                        onClick={() => setPagesSource('ga4')}
                      >
                        GA4
                      </button>
                      <button
                        type="button"
                        className={`wa-mini-tab ${effectivePagesSource === 'cf' ? 'active' : ''}`}
                        onClick={() => setPagesSource('cf')}
                      >
                        Cloudflare
                      </button>
                    </div>
                  )}
                </div>

                {effectivePagesSource === 'ga4' ? (
                  ga4Pages.length === 0 ? (
                    <div className="wa-empty">No pageview data recorded for this period.</div>
                  ) : (
                    <div className="wa-pages-table-wrap">
                      <table className="wa-pages-table">
                        <thead>
                          <tr>
                            <th>Page</th>
                            <th className="is-num">Views</th>
                            <th className="is-num">Users</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ga4Pages.slice(0, 12).map((p, idx) => {
                            const path = p?.path || '/';
                            return (
                              <tr key={`${path}-${idx}`}>
                                <td>
                                  <div className="wa-page-cell">
                                    <span className="wa-page-title">{formatPageTitle(path)}</span>
                                    <a
                                      href={path.startsWith('/') ? path : `/${path}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="wa-page-path-link"
                                    >
                                      <span>{path}</span>
                                      <ExternalLink size={11} />
                                    </a>
                                  </div>
                                </td>
                                <td className="is-num">{formatNum(p?.pageViews)}</td>
                                <td className="is-num">{formatNum(p?.users)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : (
                  cfPaths.length === 0 ? (
                    <div className="wa-empty">No path data recorded by Cloudflare RUM.</div>
                  ) : (
                    <div className="wa-pages-table-wrap">
                      <table className="wa-pages-table">
                        <thead>
                          <tr>
                            <th>Path</th>
                            <th className="is-num">Visits</th>
                            <th className="is-num">Pageviews</th>
                          </tr>
                        </thead>
                        <tbody>
                          {cfPaths.slice(0, 12).map((p, idx) => {
                            const path = p?.path || '/';
                            return (
                              <tr key={`${path}-${idx}`}>
                                <td>
                                  <div className="wa-page-cell">
                                    <span className="wa-page-title">{formatPageTitle(path)}</span>
                                    <a
                                      href={path.startsWith('/') ? path : `/${path}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="wa-page-path-link"
                                    >
                                      <span>{path}</span>
                                      <ExternalLink size={11} />
                                    </a>
                                  </div>
                                </td>
                                <td className="is-num">{formatNum(p?.visits)}</td>
                                <td className="is-num">{formatNum(p?.pageLoads ?? p?.pageViews)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                )}
              </div>

              {(cfZone || cfZoneError) && (
                <div className="wa-card">
                  <div className="wa-card-header">
                    <div className="wa-card-title-group">
                      <h2 className="wa-card-title">
                        <Server size={15} style={{ color: 'var(--admin-metric-orange)' }} />
                        Zone Edge Health
                      </h2>
                      <span className="wa-card-subtitle">
                        {cfZone?.windowDays ? `Cloudflare HTTP · last ${cfZone.windowDays}d` : 'Cloudflare HTTP edge metrics'}
                      </span>
                    </div>
                    <span className="wa-source-chip is-cf">Edge</span>
                  </div>

                  {cfZone ? (
                    <div className="wa-zone-grid">
                      <div className="wa-zone-stat">
                        <span className="wa-zone-label">Total Requests</span>
                        <span className="wa-zone-value">{formatNum(cfZone.requests)}</span>
                      </div>
                      <div className="wa-zone-stat">
                        <span className="wa-zone-label">Cache Hit Ratio</span>
                        <span className="wa-zone-value">{normalizeRatePercent(cfZone.cacheHitRatio).toFixed(1)}%</span>
                      </div>
                      <div className="wa-zone-stat">
                        <span className="wa-zone-label">Bandwidth</span>
                        <span className="wa-zone-value">{formatBytes(cfZone.bytes)}</span>
                      </div>
                      <div className="wa-zone-stat">
                        <span className="wa-zone-label">Cached Requests</span>
                        <span className="wa-zone-value">{formatNum(cfZone.cachedRequests)}</span>
                      </div>
                      <div className="wa-zone-stat">
                        <span className="wa-zone-label">4xx Client Errors</span>
                        <span className={`wa-zone-value ${Number(cfZone.status4xx) > 0 ? 'is-warn' : ''}`}>
                          {formatNum(cfZone.status4xx)}
                        </span>
                      </div>
                      <div className="wa-zone-stat">
                        <span className="wa-zone-label">5xx Server Errors</span>
                        <span className={`wa-zone-value ${Number(cfZone.status5xx) > 0 ? 'is-danger' : ''}`}>
                          {formatNum(cfZone.status5xx)}
                        </span>
                      </div>
                    </div>
                  ) : null}

                  {cfZoneError && (
                    <div className="wa-zone-note">
                      Zone metrics unavailable: {cfZoneError}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Conversion Events & Device Breakdown */}
          {(ga4Ok || cfOk) && (
            <div className="wa-grid-2">
              <div className="wa-card">
                <div className="wa-card-header">
                  <div className="wa-card-title-group">
                    <h2 className="wa-card-title">
                      <ShieldCheck size={15} style={{ color: 'var(--admin-metric-green)' }} />
                      Conversion Events
                    </h2>
                    <span className="wa-card-subtitle">Tracked storefront actions &amp; buyer intent</span>
                  </div>
                  <span className="wa-source-chip is-ga4">GA4</span>
                </div>
                {ga4Ok ? (
                  <BarList
                    barClass="is-event"
                    emptyText="No conversion events recorded yet."
                    items={orderedEvents}
                    maxItems={12}
                  />
                ) : (
                  <div className="wa-empty">Connect GA4 to view conversion events.</div>
                )}
              </div>

              <div className="wa-card">
                <div className="wa-card-header">
                  <div className="wa-card-title-group">
                    <h2 className="wa-card-title">Devices</h2>
                    <span className="wa-card-subtitle">
                      {effectiveDevicesSource === 'ga4' ? 'Sessions by device category' : 'Cloudflare RUM visits by device'}
                    </span>
                  </div>
                  {ga4Ok && cfOk && (
                    <div className="wa-mini-tabs">
                      <button
                        type="button"
                        className={`wa-mini-tab ${effectiveDevicesSource === 'ga4' ? 'active' : ''}`}
                        onClick={() => setDevicesSource('ga4')}
                      >
                        GA4
                      </button>
                      <button
                        type="button"
                        className={`wa-mini-tab ${effectiveDevicesSource === 'cf' ? 'active' : ''}`}
                        onClick={() => setDevicesSource('cf')}
                      >
                        Cloudflare
                      </button>
                    </div>
                  )}
                </div>

                {deviceRows.length === 0 || totalDeviceVal === 0 ? (
                  <div className="wa-empty">No device breakdown recorded for this period.</div>
                ) : (
                  <>
                    <div className="wa-device-seg-bar" aria-hidden="true">
                      {deviceRows.map((d) => {
                        const segClass = d.key.includes('mob')
                          ? 'is-mobile'
                          : d.key.includes('desk')
                            ? 'is-desktop'
                            : d.key.includes('tab')
                              ? 'is-tablet'
                              : 'is-other';
                        return (
                          <div
                            key={d.key}
                            className={`wa-device-seg ${segClass}`}
                            style={{ width: `${(d.value / totalDeviceVal) * 100}%` }}
                            title={`${d.label}: ${Math.round((d.value / totalDeviceVal) * 100)}%`}
                          />
                        );
                      })}
                    </div>
                    <BarList
                      barClass="is-channel"
                      items={deviceRows.map((d) => ({
                        key: d.key,
                        label: d.label,
                        subLabel: `${Math.round((d.value / totalDeviceVal) * 100)}%`,
                        value: d.value,
                        secondary: d.secondary,
                      }))}
                    />
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Human-friendly title resolver for web page paths
 */
function formatPageTitle(path) {
  if (!path || path === '/' || path === '') return 'Home Page';

  const clean = path.split('?')[0].replace(/\/+$/, '');

  if (clean === '/order-tracking' || clean.startsWith('/order-tracking/')) {
    const parts = clean.split('/');
    if (parts.length > 2 && parts[2]) {
      const id = parts[2];
      const shortId = id.length > 10 ? `${id.slice(0, 6)}...${id.slice(-4)}` : id;
      return `Order Tracking #${shortId}`;
    }
    return 'Order Tracking';
  }

  if (clean === '/catalogue') return 'Product Catalogue';
  if (clean === '/wholesale') return 'Wholesale Hub';
  if (clean === '/wholesale/products' || clean === '/wholesale-catalogue') return 'Wholesale Catalogue';
  if (clean === '/cart') return 'Shopping Cart';
  if (clean === '/checkout') return 'Checkout Page';
  if (clean === '/favorites' || clean === '/favourites') return 'Wishlist';
  if (clean === '/account') return 'Customer Account';
  if (clean === '/bulk-inquiry') return 'Bulk Inquiry';
  if (clean === '/reseller-dashboard') return 'Reseller Dashboard';
  if (clean === '/resell') return 'Reseller Hub';
  if (clean === '/sell-banarasi-sarees' || clean === '/sellers') return 'Seller Portal';
  if (clean === '/contact') return 'Contact Us';
  if (clean === '/about') return 'About Weave 365';
  if (clean === '/new-arrivals') return 'New Arrivals';
  if (clean.startsWith('/blog')) return 'Blog Article';

  // Category & Product URL pattern: /[category]/[productId]
  const segments = clean.split('/').filter(Boolean);
  if (segments.length === 2) {
    const catName = segments[0]
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return `${catName} #${segments[1]}`;
  }
  if (segments.length === 1) {
    return segments[0]
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  return clean;
}

/**
 * BuyerActivity Component
 * Dual-Mode Dashboard:
 * 1. Customer Interactions Timeline (Favourites, Quotes/Enquiries, Shopping & Abandoned Carts)
 * 2. Main Website Traffic & AI Referral Analytics (GA4 + Cloudflare Web Analytics)
 */
export default function BuyerActivity({ adminData, products = [], loadAdminData, loading = false }) {
  if (loading) {
    return (
      <AdminLoadingScreen
        title="Loading Buyer Activity & Intent..."
        subtitle="Gathering real-time customer carts, wishlist items, and intent data…"
      />
    );
  }

  const [viewMode, setViewMode] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const sub = params.get('subtab') || params.get('view') || params.get('mode') || params.get('section');
        if (sub === 'traffic' || sub === 'web' || sub === 'website' || sub === 'analytics') return 'traffic';
      } catch {
        // ignore
      }
    }
    return 'interactions';
  });

  const handleSwitchView = (mode) => {
    setViewMode(mode);
    setSearchQuery('');
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        if (mode === 'traffic') {
          url.searchParams.set('subtab', 'traffic');
        } else {
          url.searchParams.delete('subtab');
        }
        window.history.replaceState({}, '', url.toString());
      } catch {
        // ignore
      }
    }
  };

  const [activityFilter, setActivityFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recent'); // 'recent' | 'cart_qty' | 'activity_count' | 'intent'
  const [searchQuery, setSearchQuery] = useState('');
  const [displayMode, setDisplayMode] = useState('grouped'); // 'grouped' | 'feed'
  const [expandedBuyerKey, setExpandedBuyerKey] = useState(null);
  const [openDropdownId, setOpenDropdownId] = useState(null);
  const [copyFeedback, setCopyFeedback] = useState({});

  // Trigger nonce for refreshing WebsiteTrafficDashboard from the top Refresh button
  const [trafficRefreshNonce, setTrafficRefreshNonce] = useState(0);

  // 1. Build map of profiles by ID
  const profileMap = useMemo(
    () => buildProfileLookupMap(adminData.profiles || adminData.optional?.profiles || []),
    [adminData.profiles, adminData.optional]
  );

  // 2. Build product lookup map
  const productMap = useMemo(() => buildProductLookupMap(products), [products]);

  // Combine interaction activities
  const allActivities = useMemo(
    () => buildAllActivities(adminData, profileMap, productMap),
    [adminData, profileMap, productMap]
  );

  // Compile Grouped Buyer Dossiers
  const groupedBuyers = useMemo(() => buildGroupedBuyers(allActivities), [allActivities]);

  const activityCounts = useMemo(() => {
    const counts = {
      all: allActivities.length,
      Favourites: 0,
      Enquiry: 0,
      'Abandoned Carts': 0,
      'Shopping Carts': 0,
      'Catalogue Downloads': 0,
      'High Activity': 0,
    };
    allActivities.forEach((act) => {
      if (counts[act.activityType] !== undefined) counts[act.activityType]++;
    });
    counts['High Activity'] = groupedBuyers.filter((g) => g.isHighActivity).length;
    return counts;
  }, [allActivities, groupedBuyers]);

  // Filter interaction activities for Live Feed
  const filteredActivities = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    let list = allActivities.filter((act) => {
      if (activityFilter !== 'all') {
        if (activityFilter === 'high-activity') {
          const bKey = getBuyerKey(act.buyer);
          const grp = groupedBuyers.find((g) => g.key === bKey);
          if (!grp || !grp.isHighActivity) return false;
        } else if (act.activityType !== activityFilter) {
          return false;
        }
      }
      if (typeFilter !== 'all' && act.buyer.type !== typeFilter) return false;

      if (q) {
        const b = act.buyer;
        const text = `${act.id} ${b.name} ${b.businessName} ${b.email} ${b.phone} ${b.location} ${act.activityType} ${b.type}`.toLowerCase();
        const pMatch = act.products.some((p) => p.title.toLowerCase().includes(q) || p.pid.toLowerCase().includes(q));
        return text.includes(q) || pMatch;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'cart_qty') {
        const qA = a.products.reduce((s, p) => s + (Number(p.qty) || 1), 0);
        const qB = b.products.reduce((s, p) => s + (Number(p.qty) || 1), 0);
        if (qB !== qA) return qB - qA;
      }
      if (sortBy === 'activity_count') {
        const bKeyA = getBuyerKey(a.buyer);
        const bKeyB = getBuyerKey(b.buyer);
        const grpA = groupedBuyers.find((g) => g.key === bKeyA);
        const grpB = groupedBuyers.find((g) => g.key === bKeyB);
        const countDiff = (grpB?.totalActivities || 0) - (grpA?.totalActivities || 0);
        if (countDiff !== 0) return countDiff;
      }
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });
  }, [allActivities, activityFilter, typeFilter, searchQuery, sortBy, groupedBuyers]);

  // Filter and Sort grouped buyers
  const filteredGroupedBuyers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    let result = groupedBuyers.filter((g) => {
      if (activityFilter !== 'all') {
        if (activityFilter === 'high-activity') {
          if (!g.isHighActivity) return false;
        } else if (activityFilter === 'Abandoned Carts' && g.counts.abandoned === 0) return false;
        else if (activityFilter === 'Shopping Carts' && g.counts.cart === 0) return false;
        else if (activityFilter === 'Catalogue Downloads' && g.counts.download === 0) return false;
        else if (activityFilter === 'Favourites' && g.counts.favourites === 0) return false;
        else if (activityFilter === 'Enquiry' && g.counts.enquiry === 0) return false;
      }
      if (typeFilter !== 'all' && g.buyer.type !== typeFilter) return false;

      if (q) {
        const b = g.buyer;
        const text = `${b.name} ${b.businessName} ${b.email} ${b.phone} ${b.location} ${b.type}`.toLowerCase();
        const pMatch = g.products.some((p) => p.title.toLowerCase().includes(q) || (p.pid && p.pid.toLowerCase().includes(q)));
        return text.includes(q) || pMatch;
      }
      return true;
    });

    return result.sort((a, b) => {
      if (sortBy === 'cart_qty') {
        // High volume / 90+ items in cart at the top!
        const diff = (b.totalCartQty || 0) - (a.totalCartQty || 0);
        if (diff !== 0) return diff;
        const totalDiff = (b.totalQty || 0) - (a.totalQty || 0);
        if (totalDiff !== 0) return totalDiff;
        return (b.totalActivities || 0) - (a.totalActivities || 0);
      }
      if (sortBy === 'activity_count') {
        // Most activities at top!
        const diff = (b.totalActivities || 0) - (a.totalActivities || 0);
        if (diff !== 0) return diff;
        return (b.totalCartQty || 0) - (a.totalCartQty || 0);
      }
      if (sortBy === 'intent') {
        const diff = (b.intentScore || 0) - (a.intentScore || 0);
        if (diff !== 0) return diff;
        return new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime();
      }
      // Default: 'recent'
      return new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime();
    });
  }, [groupedBuyers, activityFilter, typeFilter, searchQuery, sortBy]);

  const getFeedWhatsAppUrl = (act) => {
    const b = act.buyer;
    if (!b?.phone) return null;
    const topProd = act.products[0]?.title || 'our collection';
    let msg = '';
    if (act.activityType === 'Abandoned Carts' || act.type === 'abandoned') {
      msg = `Hello ${b.name} (${b.businessName || 'Boutique'}), this is Weave 365 Varanasi Weaver Facility. We noticed you selected ${topProd} on our store. We provide direct weaver wholesale pricing and instant parcel dispatch. Would you like assistance confirming your order?`;
    } else if (act.activityType === 'Catalogue Downloads') {
      msg = `Hello ${b.name}, this is Weave 365 Varanasi Handloom. We noticed you downloaded the catalogue for ${topProd}. Are you looking for wholesale pricing or swatches?`;
    } else if (act.activityType === 'Enquiry') {
      msg = `Hello ${b.name}, this is Weave 365. Regarding your wholesale enquiry on ${topProd}, our sourcing desk is ready to assist you.`;
    } else {
      msg = `Hello ${b.name}, this is Weave 365 Varanasi Handloom. We noticed your interest in ${topProd} on Weave365. How can we assist you?`;
    }
    return getWhatsAppUrl(b.phone, msg);
  };

  const handleCopyActivity = (activity) => {
    const b = activity.buyer;
    const pText = activity.products.map((p) => `- ${p.title} (Qty: ${p.qty}) [${p.url}]`).join('\n');
    const text = `Activity ID: ${activity.id}\nDate: ${new Date(activity.date).toLocaleString('en-IN')}\nBuyer: ${b.name} (${b.businessName})\nType: ${b.type}\nActivity: ${activity.activityType}\nLocation: ${b.location}\nEmail: ${b.email}\nPhone: ${b.phone}\nProducts:\n${pText}`;

    navigator.clipboard.writeText(text);
    setCopyFeedback((prev) => ({ ...prev, [activity.id]: true }));
    setTimeout(() => {
      setCopyFeedback((prev) => ({ ...prev, [activity.id]: false }));
    }, 2000);
  };

  const handleCopyGroup = (group) => {
    const b = group.buyer;
    const text = `Weave 365 Buyer Lead Summary:\n` +
      `Name: ${b.name} (${b.businessName})\n` +
      `Tier: ${b.type}\n` +
      `Phone: ${b.phone || 'N/A'}\n` +
      `Email: ${b.email || 'N/A'}\n` +
      `Location: ${b.location}\n` +
      `Last Active: ${new Date(group.lastActive).toLocaleString('en-IN')}\n` +
      `Summary: ${group.counts.abandoned ? `Abandoned Carts: ${group.counts.abandoned}, ` : ''}` +
      `${group.counts.download ? `Downloads: ${group.counts.download}, ` : ''}` +
      `${group.counts.favourites ? `Favourites: ${group.counts.favourites}, ` : ''}` +
      `${group.counts.enquiry ? `Enquiries: ${group.counts.enquiry}` : ''}\n` +
      `Products of Interest:\n` +
      group.products.map((p) => `- ${p.title} (Qty: ${p.qty || 1}, ID: ${p.pid || 'N/A'})`).join('\n');

    navigator.clipboard.writeText(text);
    setCopyFeedback((prev) => ({ ...prev, [group.key]: true }));
    setTimeout(() => {
      setCopyFeedback((prev) => ({ ...prev, [group.key]: false }));
    }, 2000);
  };

  return (
    <div className="buyer-activity-container">
      {/* 1. Header & Mode Switcher */}
      <div className="buyer-activity-header" style={{ marginBottom: 'var(--admin-space-4, 16px)' }}>
        <div>
          <h1 className="admin-page-title">
            {viewMode === 'interactions' ? 'Buyer Activity & Intent' : 'Main Website Traffic & AI Referral Analytics'}
          </h1>
          <p className="admin-page-subtitle">
            {viewMode === 'interactions'
              ? 'Real-time stream of customer intent, shopping carts, enquiries, wishlist interactions, and catalogue downloads.'
              : 'Live GA4 and Cloudflare Web Analytics overview: traffic trends, AI referrals, global geography, and conversion events.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 'var(--admin-space-2, 10px)', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', background: 'var(--admin-surface-muted)', padding: 'var(--admin-space-1)', borderRadius: 'var(--radius-btn)', border: '1px solid var(--admin-border-strong)' }}>
            <button
              type="button"
              onClick={() => handleSwitchView('interactions')}
              style={{
                padding: '7px 16px',
                borderRadius: 'var(--radius-btn)',
                border: 'none',
                background: viewMode === 'interactions' ? 'var(--admin-surface)' : 'transparent',
                color: viewMode === 'interactions' ? 'var(--admin-text-heading)' : 'var(--admin-text-muted)',
                fontWeight: viewMode === 'interactions' ? 700 : 500,
                fontSize: 'var(--admin-text-sm)',
                cursor: 'pointer',
                boxShadow: viewMode === 'interactions' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Activity size={16} /> Buyer Interactions
            </button>
            <button
              type="button"
              onClick={() => handleSwitchView('traffic')}
              style={{
                padding: '7px 16px',
                borderRadius: 'var(--radius-btn)',
                border: 'none',
                background: viewMode === 'traffic' ? 'var(--admin-surface)' : 'transparent',
                color: viewMode === 'traffic' ? 'var(--admin-info)' : 'var(--admin-text-muted)',
                fontWeight: viewMode === 'traffic' ? 700 : 500,
                fontSize: 'var(--admin-text-sm)',
                cursor: 'pointer',
                boxShadow: viewMode === 'traffic' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Globe size={16} style={{ color: 'var(--admin-info)' }} /> Website Traffic & AI
            </button>
          </div>

          <button
            type="button"
            className="admin-refresh-btn"
            onClick={() => {
              if (viewMode === 'traffic') {
                setTrafficRefreshNonce((n) => n + 1);
              } else if (loadAdminData) {
                loadAdminData();
              }
            }}
            title="Refresh Data"
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {viewMode === 'interactions' ? (
        <>
          {/* 2. Distilled Metric Filter Strip */}
          <div className="buyer-filter-strip">
            <button
              type="button"
              className={`filter-strip-pill ${activityFilter === 'all' ? 'active' : ''}`}
              onClick={() => setActivityFilter('all')}
            >
              <span>All Activities</span>
              <span className="pill-count">{activityCounts.all}</span>
            </button>

            <button
              type="button"
              className={`filter-strip-pill pill-high-activity ${activityFilter === 'high-activity' ? 'active' : ''}`}
              onClick={() => setActivityFilter(activityFilter === 'high-activity' ? 'all' : 'high-activity')}
              title="Filter buyers with large cart volume or frequent interactions"
            >
              <span className="pill-dot dot-high-activity" />
              <span>🔥 High Activity</span>
              <span className="pill-count">{activityCounts['High Activity']}</span>
            </button>

            <button
              type="button"
              className={`filter-strip-pill pill-abandoned ${activityFilter === 'Abandoned Carts' ? 'active' : ''}`}
              onClick={() => setActivityFilter('Abandoned Carts')}
            >
              <span className="pill-dot dot-abandoned" />
              <span>Abandoned Carts</span>
              <span className="pill-count">{activityCounts['Abandoned Carts']}</span>
            </button>

            <button
              type="button"
              className={`filter-strip-pill pill-downloads ${activityFilter === 'Catalogue Downloads' ? 'active' : ''}`}
              onClick={() => setActivityFilter('Catalogue Downloads')}
            >
              <span className="pill-dot dot-download" />
              <span>Downloads</span>
              <span className="pill-count">{activityCounts['Catalogue Downloads']}</span>
            </button>

            <button
              type="button"
              className={`filter-strip-pill pill-favourites ${activityFilter === 'Favourites' ? 'active' : ''}`}
              onClick={() => setActivityFilter('Favourites')}
            >
              <span className="pill-dot dot-fav" />
              <span>Favourites</span>
              <span className="pill-count">{activityCounts.Favourites}</span>
            </button>

            <button
              type="button"
              className={`filter-strip-pill pill-enquiry ${activityFilter === 'Enquiry' ? 'active' : ''}`}
              onClick={() => setActivityFilter('Enquiry')}
            >
              <span className="pill-dot dot-enquiry" />
              <span>Enquiries</span>
              <span className="pill-count">{activityCounts.Enquiry}</span>
            </button>

            <button
              type="button"
              className={`filter-strip-pill pill-cart ${activityFilter === 'Shopping Carts' ? 'active' : ''}`}
              onClick={() => setActivityFilter('Shopping Carts')}
            >
              <span className="pill-dot dot-cart" />
              <span>Active Carts</span>
              <span className="pill-count">{activityCounts['Shopping Carts']}</span>
            </button>
          </div>

          {/* 3. Streamlined Search & Mode Toolbar */}
          <div className="buyer-activity-toolbar">
            <div className="search-input-wrapper">
              <Search size={16} className="search-icon" />
              <input
                type="text"
                placeholder="Search buyer name, phone, city, product..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="toolbar-search-input"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="btn-clear-search"
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="toolbar-controls-right">
              <div className="buyer-view-mode-toggle">
                <button
                  type="button"
                  className={`view-toggle-btn ${displayMode === 'grouped' ? 'active' : ''}`}
                  onClick={() => setDisplayMode('grouped')}
                  title="Group interactions by customer"
                >
                  <User size={14} />
                  <span>By Buyer ({filteredGroupedBuyers.length})</span>
                </button>
                <button
                  type="button"
                  className={`view-toggle-btn ${displayMode === 'feed' ? 'active' : ''}`}
                  onClick={() => setDisplayMode('feed')}
                  title="View chronological activity stream"
                >
                  <Activity size={14} />
                  <span>Live Feed ({filteredActivities.length})</span>
                </button>
              </div>

              <div className="toolbar-filters-row">
                {/* Sort By Selector */}
                <div className="toolbar-select-group">
                  <label htmlFor="sort-by-select" className="toolbar-control-label">Sort:</label>
                  <select
                    id="sort-by-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="toolbar-select-dropdown toolbar-sort-dropdown"
                    title="Sort buyers by activity, cart volume, or intent"
                  >
                    <option value="recent">🕒 Recently Active</option>
                    <option value="cart_qty">🛍️ Highest Cart Volume</option>
                    <option value="activity_count">⚡ Most Activities</option>
                    <option value="intent">🎯 Highest Buyer Intent</option>
                  </select>
                </div>

                <div className="toolbar-type-filter">
                  <select
                    id="type-filter-select"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="toolbar-select-dropdown"
                  >
                    <option value="all">All Buyer Tiers</option>
                    <option value="Wholesaler">Wholesale (B2B)</option>
                    <option value="Reseller">Reseller (B2R)</option>
                    <option value="User">Single Piece (D2C)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* 4. Data Table Display */}
          <div className="buyer-activity-table-wrapper">
            {displayMode === 'grouped' ? (
              /* Grouped By Buyer View */
              <table className="buyer-activity-table table-grouped">
                <thead>
                  <tr>
                    <th style={{ width: '125px' }}>Last Active</th>
                    <th style={{ width: '240px' }}>Buyer &amp; Location</th>
                    <th style={{ width: '235px' }}>Intent Summary</th>
                    <th style={{ width: '260px' }}>Products of Interest</th>
                    <th style={{ width: '180px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGroupedBuyers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="empty-state-cell">
                        No buyer profiles found matching your active filters.
                      </td>
                    </tr>
                  ) : (
                    filteredGroupedBuyers.map((group) => {
                      const b = group.buyer;
                      const isExpanded = expandedBuyerKey === group.key;
                      const waLink = getGroupedWhatsAppUrl(group);
                      const topProd = group.products[0];

                      return (
                        <Fragment key={group.key}>
                          <tr className={`buyer-group-row ${isExpanded ? 'is-expanded' : ''}`}>
                            {/* 1. Time / Last Active */}
                            <td className="col-time">
                              <span className="time-relative">{formatTimeClean(group.lastActive)}</span>
                            </td>

                            {/* 2. Buyer & Tier */}
                            <td className="col-buyer">
                              <div className="buyer-primary-row">
                                <span className="buyer-name" title={b.name}>{b.name}</span>
                                <span className={`badge-buyer-tier tier-${b.type.toLowerCase()}`}>
                                  {b.type}
                                </span>
                                <span className="mobile-time-badge">{formatTimeClean(group.lastActive)}</span>
                              </div>
                              <div className="buyer-secondary-row">
                                {b.businessName && b.businessName !== 'B2B Client' && b.businessName.toLowerCase() !== b.name.toLowerCase() && (
                                  <span className="buyer-biz">{b.businessName} · </span>
                                )}
                                <span className="buyer-loc">{b.location}</span>
                                {b.phone && <span className="buyer-phone"> · {b.phone}</span>}
                              </div>
                            </td>

                            {/* 3. Intent Summary */}
                            <td className="col-intent">
                              <div className="intent-badges-row">
                                {group.totalCartQty >= 15 ? (
                                  <span className="intent-badge badge-high-volume" title={`High Volume Lead: ${group.totalCartQty} total pieces in wholesale cart`}>
                                    <Zap size={11} /> {group.totalCartQty} Bulk Items
                                  </span>
                                ) : group.totalCartQty >= 5 ? (
                                  <span className="intent-badge badge-bulk-cart" title={`Active cart with ${group.totalCartQty} items`}>
                                    <ShoppingBag size={11} /> {group.totalCartQty} in Cart
                                  </span>
                                ) : null}
                                {group.counts.abandoned > 0 && (
                                  <span className="intent-badge badge-abandoned" title="Cart left idle for >24 hours without checkout">
                                    <Clock size={11} /> Abandoned ({group.counts.abandoned})
                                  </span>
                                )}
                                {group.counts.cart > 0 && group.totalCartQty < 5 && (
                                  <span className="intent-badge badge-cart" title="Items currently in cart (<24 hours old)">
                                    <ShoppingBag size={11} /> Active Cart
                                  </span>
                                )}
                                {group.counts.download > 0 && (
                                  <span className="intent-badge badge-download" title="Catalogues downloaded">
                                    <Download size={11} /> {group.counts.download} DLs
                                  </span>
                                )}
                                {group.counts.favourites > 0 && (
                                  <span className="intent-badge badge-fav" title="Favourited items">
                                    <Heart size={11} /> {group.counts.favourites}
                                  </span>
                                )}
                                {group.counts.enquiry > 0 && (
                                  <span className="intent-badge badge-enquiry" title="Wholesale enquiry submitted">
                                    <MessageSquare size={11} /> Enquiry ({group.counts.enquiry})
                                  </span>
                                )}
                                {group.counts.total >= 5 && (
                                  <span className="intent-badge badge-high-activity" title={`${group.counts.total} total recorded interactions`}>
                                    <Zap size={11} /> {group.counts.total} Acts
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* 4. Products */}
                            <td className="col-products">
                              {topProd ? (
                                <div className="product-compact-preview">
                                  {topProd.image ? (
                                    <img src={topProd.image} alt={topProd.title} className="compact-prod-thumb" />
                                  ) : (
                                    <div className="compact-thumb-fallback"><ShoppingBag size={14} /></div>
                                  )}
                                  <div className="compact-prod-info">
                                    <a href={topProd.url} target="_blank" rel="noopener noreferrer" className="compact-prod-title" title={topProd.title}>
                                      {topProd.title}
                                    </a>
                                    <div className="compact-prod-meta">
                                      <span>Qty: <strong>{topProd.qty}</strong></span>
                                      {group.totalCartQty > topProd.qty && (
                                        <span className="compact-total-cart-pill" title="Total cart items across all products">
                                          Total {group.totalCartQty}
                                        </span>
                                      )}
                                      {group.products.length > 1 && (
                                        <span className="compact-more-pill">+{group.products.length - 1} more</span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <span className="text-muted">—</span>
                              )}
                            </td>

                            {/* 5. Actions */}
                            <td className="col-actions">
                              <div className="actions-cluster">
                                {waLink && (
                                  <a
                                    href={waLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="btn-quick-wa"
                                    title="Direct WhatsApp with prefilled intent context"
                                  >
                                    <MessageSquare size={12} />
                                    <span>WhatsApp</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  className="btn-icon-soft"
                                  onClick={() => handleCopyGroup(group)}
                                  title="Copy buyer summary"
                                >
                                  {copyFeedback[group.key] ? <Check size={13} style={{ color: 'var(--admin-success)' }} /> : <Copy size={13} />}
                                </button>
                                <button
                                  type="button"
                                  className={`btn-expand-trigger ${isExpanded ? 'active' : ''}`}
                                  onClick={() => setExpandedBuyerKey(isExpanded ? null : group.key)}
                                  title={isExpanded ? 'Collapse history' : 'Expand session history'}
                                >
                                  <span>{group.activities.length} logs</span>
                                  {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Expandable Session Timeline Drawer */}
                          {isExpanded && (
                            <tr className="buyer-drawer-row">
                              <td colSpan={5} className="buyer-drawer-cell">
                                <div className="buyer-timeline-drawer">
                                <div className="drawer-header">
                                  <div className="drawer-title-block">
                                    <span className="drawer-title">Session Activity Timeline</span>
                                    <span className="drawer-subtitle">
                                      Showing all {group.activities.length} interactions for {b.name}
                                      {group.totalCartQty > 0 ? ` · ${group.totalCartQty} items in wholesale cart` : ''}
                                    </span>
                                  </div>
                                  <div className="drawer-contact-pills">
                                    {b.email && (
                                      <a href={`mailto:${b.email}`} className="contact-pill">
                                        <Mail size={12} /> {b.email}
                                      </a>
                                    )}
                                    {b.phone && (
                                      <span className="contact-pill">
                                        <Phone size={12} /> {b.phone}
                                      </span>
                                    )}
                                    {b.location && (
                                      <span className="contact-pill">
                                        <MapPin size={12} /> {b.location}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {(() => {
                                  const buyerProfile = b.profile || (b.email ? profileMap.get(b.email.toLowerCase()) : null);
                                  const attr = resolveBuyerAcquisition(buyerProfile);
                                  if (!attr) return null;

                                  return (
                                    <div className="drawer-acquisition-strip" title={attr.tooltip}>
                                      <div className="drawer-acquisition-main">
                                        <span className={`acquisition-badge ${attr.badgeClass}`}>
                                          <span className="attr-icon">{attr.icon}</span>
                                          <span className="attr-name">{attr.cleanName}</span>
                                        </span>
                                        {attr.landingPath && (
                                          <span className="acquisition-route">
                                            Entry: <strong>{attr.landingPath}</strong>
                                          </span>
                                        )}
                                        <span className="acquisition-narrative">{attr.narrative}</span>
                                      </div>
                                      {attr.timestamp && (
                                        <span className="acquisition-time">
                                          Arrival: {new Date(attr.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}

                                <div className="timeline-items-list">
                                  {group.activities.map((act) => (
                                    <div key={act.id} className="timeline-item">
                                      <div className="timeline-badge-col">
                                        <span className={`badge-activity ${getActivityBadgeClass(act.activityType)}`}>
                                          {act.activityType}
                                        </span>
                                        <span className="timeline-date">{formatTimeClean(act.date)}</span>
                                      </div>
                                      <div className="timeline-content-col">
                                        {act.products.map((p, idx) => (
                                          <div key={idx} className="timeline-product-snippet">
                                            {p.image && <img src={p.image} alt={p.title} className="tiny-thumb" />}
                                            <a href={p.url} target="_blank" rel="noopener noreferrer" className="timeline-prod-link">
                                              {p.title}
                                            </a>
                                            <span className="timeline-prod-qty">×{p.qty}</span>
                                            {p.pid && <span className="timeline-pid">#{p.pid}</span>}
                                          </div>
                                        ))}
                                        {act.message && (
                                          <div className="timeline-enquiry-msg">
                                            💬 "{act.message}"
                                          </div>
                                        )}
                                      </div>
                                      <div className="timeline-action-col">
                                        <button
                                          type="button"
                                          className="btn-tiny-copy"
                                          onClick={() => handleCopyActivity(act)}
                                          title="Copy log details"
                                        >
                                          {copyFeedback[act.id] ? <Check size={12} style={{ color: 'var(--admin-success)' }} /> : <Copy size={12} />}
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            ) : (
              /* Streamlined Live Feed View */
              <table className="buyer-activity-table table-feed">
                <thead>
                  <tr>
                    <th style={{ width: '125px' }}>Date &amp; Time</th>
                    <th style={{ width: '240px' }}>Buyer &amp; Tier</th>
                    <th style={{ width: '135px' }}>Activity Type</th>
                    <th style={{ width: '360px' }}>Product Involved</th>
                    <th style={{ width: '180px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredActivities.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="empty-state-cell">
                        No buyer interaction records found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredActivities.map((act) => {
                      const b = act.buyer;
                      const waLink = getFeedWhatsAppUrl(act);
                      const topProd = act.products[0];

                      return (
                        <tr key={act.id} className="feed-row">
                          <td className="cell-date">
                            <span className="time-relative">{formatTimeClean(act.date)}</span>
                          </td>

                          <td className="cell-buyer">
                            <div className="buyer-primary-row">
                              <span className="buyer-name" title={b.name}>{b.name}</span>
                              <span className={`badge-buyer-tier tier-${b.type.toLowerCase()}`}>
                                {b.type}
                              </span>
                              <span className="mobile-time-badge">{formatTimeClean(act.date)}</span>
                            </div>
                            <div className="buyer-secondary-row">
                              <span className="buyer-loc">{b.location}</span>
                              {b.phone && <span className="buyer-phone"> · {b.phone}</span>}
                            </div>
                          </td>

                          <td className="cell-activity-type">
                            <span className={`badge-activity ${getActivityBadgeClass(act.activityType)}`}>
                              {act.activityType}
                            </span>
                          </td>

                          <td className="cell-products">
                            {topProd ? (
                              <div className="product-compact-preview">
                                {topProd.image ? (
                                  <img src={topProd.image} alt={topProd.title} className="compact-prod-thumb" />
                                ) : (
                                  <div className="compact-thumb-fallback"><ShoppingBag size={14} /></div>
                                )}
                                <div className="compact-prod-info">
                                  <a href={topProd.url} target="_blank" rel="noopener noreferrer" className="compact-prod-title" title={topProd.title}>
                                    {topProd.title}
                                  </a>
                                  <div className="compact-prod-meta">
                                    <span>Qty: <strong>{topProd.qty}</strong></span>
                                    {act.products.length > 1 && (
                                      <span className="compact-more-pill">+{act.products.length - 1} more</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                            {act.message && (
                              <div className="timeline-enquiry-msg" style={{ marginTop: 'var(--admin-space-1, 4px)' }}>
                                💬 "{act.message}"
                              </div>
                            )}
                          </td>

                          <td className="cell-actions">
                            <div className="actions-cluster" style={{ justifyContent: 'flex-end' }}>
                              {waLink && (
                                <a
                                  href={waLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn-quick-wa"
                                  title="WhatsApp Buyer"
                                >
                                  <MessageSquare size={12} />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                              <button
                                type="button"
                                className="btn-icon-soft"
                                onClick={() => handleCopyActivity(act)}
                                title="Copy event details"
                              >
                                {copyFeedback[act.id] ? <Check size={13} style={{ color: 'var(--admin-success)' }} /> : <Copy size={13} />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : (
        <WebsiteTrafficDashboard refreshNonce={trafficRefreshNonce} />
      )}
    </div>
  );
}
