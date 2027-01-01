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
import { useSegmentedSlider } from '../../components/developer/SegmentedControl.jsx';

/**
 * Formatting helpers for GA4 + Cloudflare RUM analytics dashboard
 */
const RANGE_OPTIONS = [
  { value: '7d', label: '7D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
];

const CONVERSION_EVENT_LABELS = {
  view_item: 'Product Views',
  add_to_cart: 'Add to Cart',
  begin_checkout: 'Begin Checkout',
  add_shipping_info: 'Shipping Info',
  add_payment_info: 'Payment Info',
  purchase: 'Purchases',
  whatsapp_click: 'WhatsApp Clicks',
  generate_lead: 'Lead Enquiries',
  sign_up: 'Sign Ups',
};

const CONVERSION_EVENT_ORDER = [
  'view_item',
  'add_to_cart',
  'begin_checkout',
  'add_shipping_info',
  'add_payment_info',
  'purchase',
  'whatsapp_click',
  'generate_lead',
  'sign_up',
];

const FUNNEL_STEPS = [
  { key: 'view_item', label: 'Product View', tip: 'How many times visitors opened a product page to look closely at an item.' },
  { key: 'add_to_cart', label: 'Add to Cart', tip: 'How many times shoppers tapped "Add to Cart". The % shows how many product views moved to cart.' },
  { key: 'begin_checkout', label: 'Checkout', tip: 'How many times buyers started checking out. Can exceed 100% when returning buyers jump straight from a saved cart.' },
  { key: 'add_shipping_info', label: 'Shipping', tip: 'How many times buyers entered or selected a delivery address during checkout.' },
  { key: 'add_payment_info', label: 'Payment', tip: 'How many times buyers reached the payment step to pay for their order.' },
  { key: 'purchase', label: 'Purchase', tip: 'Total completed orders placed on your website during this period.' },
];

const B2B_LEAD_EVENTS = [
  { key: 'whatsapp_click', label: 'WhatsApp Clicks', tip: 'How many times buyers tapped a WhatsApp button to message your team directly.' },
  { key: 'sign_up', label: 'Account Sign Ups', tip: 'How many new wholesale or buyer accounts were created on your website.' },
  { key: 'generate_lead', label: 'Lead Enquiries', tip: 'How many enquiry or bulk order forms were submitted by potential buyers.' },
];

const CWV_THRESHOLDS = {
  lcpMs: { label: 'LCP', full: 'Largest Contentful Paint', tip: 'How fast the main banner or largest image on a page finishes loading. Under 2.5s feels fast.', unit: 'ms', good: 2500, poor: 4000, format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)}s` : `${v}ms`) },
  inpMs: { label: 'INP', full: 'Interaction to Next Paint', tip: 'How quickly the page reacts when someone taps a button or menu. Under 200ms feels instant.', unit: 'ms', good: 200, poor: 500, format: (v) => `${v}ms` },
  cls: { label: 'CLS', full: 'Cumulative Layout Shift', tip: 'Whether text or buttons jump around while loading. Under 0.1 means a steady, smooth layout.', unit: '', good: 0.1, poor: 0.25, format: (v) => Number(v).toFixed(3) },
  fcpMs: { label: 'FCP', full: 'First Contentful Paint', tip: 'How quickly the very first text or image appears on screen after opening your site.', unit: 'ms', good: 1800, poor: 3000, format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)}s` : `${v}ms`) },
  ttfbMs: { label: 'TTFB', full: 'Time to First Byte', tip: 'How quickly your server starts replying when a browser asks for a page. Faster starts help everything load quicker.', unit: 'ms', good: 800, poor: 1800, format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)}s` : `${v}ms`) },
};

function getCwvRating(metricKey, value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return { label: 'No data', cls: 'is-muted' };
  }
  const t = CWV_THRESHOLDS[metricKey];
  if (!t) return { label: '—', cls: 'is-muted' };
  if (value <= t.good) return { label: 'Good', cls: 'is-good' };
  if (value <= t.poor) return { label: 'Needs work', cls: 'is-warn' };
  return { label: 'Poor', cls: 'is-poor' };
}

function csvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function exportAnalyticsCsv({ range, ga4Data, cfData }) {
  const lines = [];
  const pushSection = (title, headers, rows) => {
    lines.push([`# ${title}`].map(csvCell).join(','));
    lines.push(headers.map(csvCell).join(','));
    rows.forEach((r) => lines.push(r.map(csvCell).join(',')));
    lines.push('');
  };

  if (ga4Data?.overview) {
    const o = ga4Data.overview;
    pushSection(`Overview (${range})`, ['Metric', 'Value', 'Previous'], [
      ['Active Users', o.activeUsers, o.previous?.activeUsers ?? ''],
      ['New Users', o.newUsers ?? '', o.previous?.newUsers ?? ''],
      ['Sessions', o.sessions, o.previous?.sessions ?? ''],
      ['Engaged Sessions', o.engagedSessions, o.previous?.engagedSessions ?? ''],
      ['Engagement Rate (%)', normalizeRatePercent(o.engagementRate).toFixed(2), o.previous?.engagementRate != null ? normalizeRatePercent(o.previous.engagementRate).toFixed(2) : ''],
      ['Bounce Rate (%)', o.bounceRate != null ? normalizeRatePercent(o.bounceRate).toFixed(2) : '', o.previous?.bounceRate != null ? normalizeRatePercent(o.previous.bounceRate).toFixed(2) : ''],
      ['Pageviews', o.screenPageViews, o.previous?.screenPageViews ?? ''],
      ['Avg Session Duration (s)', Math.round(o.averageSessionDuration || 0), Math.round(o.previous?.averageSessionDuration || 0)],
      ['Sessions per User', o.sessionsPerUser != null ? Number(o.sessionsPerUser).toFixed(2) : '', ''],
      ['Pages per Session', o.screenPageViewsPerSession != null ? Number(o.screenPageViewsPerSession).toFixed(2) : '', ''],
    ]);
  }
  if (Array.isArray(ga4Data?.daily) && ga4Data.daily.length) {
    pushSection('GA4 Daily', ['Date', 'Active Users', 'Sessions', 'Engaged Sessions', 'Pageviews'], ga4Data.daily.map((d) => [d.date, d.activeUsers, d.sessions, d.engagedSessions ?? '', d.pageViews]));
  }
  if (Array.isArray(cfData?.daily) && cfData.daily.length) {
    pushSection('Cloudflare RUM Daily', ['Date', 'Visits', 'Page Loads', 'Sample Interval'], cfData.daily.map((d) => [d.date, d.visits, d.pageLoads, d.sampleInterval]));
  }
  if (Array.isArray(ga4Data?.aiReferrals) && ga4Data.aiReferrals.length) {
    pushSection('AI Referrals', ['Source', 'Sessions', 'Users'], ga4Data.aiReferrals.map((r) => [r.source, r.sessions, r.users]));
  }
  if (Array.isArray(ga4Data?.topSources) && ga4Data.topSources.length) {
    pushSection('Top Sources', ['Source', 'Medium', 'Channel', 'Sessions', 'Users'], ga4Data.topSources.map((s) => [s.source, s.medium, s.channel, s.sessions, s.users]));
  }
  if (Array.isArray(ga4Data?.topPages) && ga4Data.topPages.length) {
    pushSection('Top Pages (GA4)', ['Path', 'Views', 'Users', 'Avg Duration (s)', 'Engagement Rate (%)'], ga4Data.topPages.map((p) => [p.path, p.pageViews, p.users, Math.round(p.avgDuration || 0), p.engagementRate != null ? normalizeRatePercent(p.engagementRate).toFixed(1) : '']));
  }
  if (Array.isArray(ga4Data?.landingPages) && ga4Data.landingPages.length) {
    pushSection('Landing Pages (GA4)', ['Path', 'Sessions', 'Users', 'Engagement Rate (%)', 'Bounce Rate (%)', 'Avg Duration (s)'], ga4Data.landingPages.map((p) => [p.path, p.sessions, p.users, p.engagementRate != null ? normalizeRatePercent(p.engagementRate).toFixed(1) : '', p.bounceRate != null ? normalizeRatePercent(p.bounceRate).toFixed(1) : '', Math.round(p.avgDuration || 0)]));
  }
  if (Array.isArray(ga4Data?.countries) && ga4Data.countries.length) {
    pushSection('Countries', ['Country', 'Sessions', 'Users'], ga4Data.countries.map((c) => [c.country, c.sessions, c.users]));
  }
  if (Array.isArray(ga4Data?.cities) && ga4Data.cities.length) {
    pushSection('Cities', ['City', 'Country', 'Sessions', 'Users'], ga4Data.cities.map((c) => [c.city, c.country, c.sessions, c.users]));
  }
  if (Array.isArray(ga4Data?.events) && ga4Data.events.length) {
    pushSection('Conversion Events', ['Event', 'Count', 'Users'], ga4Data.events.map((e) => [e.name, e.count, e.users]));
  }
  if (cfData?.webVitals) {
    const v = cfData.webVitals;
    pushSection('Core Web Vitals (p75)', ['Metric', 'Value', 'Samples'], [
      ['LCP (ms)', v.lcpMs ?? '', v.samples],
      ['INP (ms)', v.inpMs ?? '', v.samples],
      ['CLS', v.cls ?? '', v.samples],
      ['FCP (ms)', v.fcpMs ?? '', v.samples],
      ['TTFB (ms)', v.ttfbMs ?? '', v.samples],
    ]);
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `weave365-analytics-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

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

function formatUsers(value) {
  const n = Math.round(Number(value) || 0);
  return `${formatNum(n)} ${n === 1 ? 'user' : 'users'}`;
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
 * Clean, responsive inline SVG trend chart comparing GA4 vs Cloudflare metrics.
 * Supports switching between 'sessions' | 'pageviews' | 'users'.
 */
function TrafficTrendChart({ ga4Daily = [], cfDaily = [], metric = 'sessions' }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const series = useMemo(() => {
    const byDate = new Map();

    (Array.isArray(ga4Daily) ? ga4Daily : []).forEach((row) => {
      const key = normalizeDateKey(row?.date);
      if (!key) return;
      const entry = byDate.get(key) || {
        date: key,
        ga4Sessions: null,
        ga4Users: null,
        ga4PageViews: null,
        ga4Engaged: null,
        cfVisits: null,
        cfPageViews: null,
      };
      entry.ga4Sessions = Number(row?.sessions) || 0;
      entry.ga4Users = Number(row?.activeUsers) || 0;
      entry.ga4PageViews = Number(row?.pageViews) || 0;
      entry.ga4Engaged = row?.engagedSessions != null ? Number(row.engagedSessions) : null;
      byDate.set(key, entry);
    });

    (Array.isArray(cfDaily) ? cfDaily : []).forEach((row) => {
      const key = normalizeDateKey(row?.date);
      if (!key) return;
      const entry = byDate.get(key) || {
        date: key,
        ga4Sessions: null,
        ga4Users: null,
        ga4PageViews: null,
        ga4Engaged: null,
        cfVisits: null,
        cfPageViews: null,
      };
      entry.cfVisits = Number(row?.visits) || 0;
      entry.cfPageViews = Number(row?.pageLoads ?? row?.pageViews) || 0;
      byDate.set(key, entry);
    });

    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [ga4Daily, cfDaily]);

  const ga4Accessor = metric === 'pageviews'
    ? (d) => d.ga4PageViews
    : metric === 'users'
      ? (d) => d.ga4Users
      : (d) => d.ga4Sessions;

  const cfAccessor = metric === 'pageviews'
    ? (d) => d.cfPageViews
    : metric === 'users'
      ? (d) => d.ga4Engaged
      : (d) => d.cfVisits;

  const ga4Label = metric === 'pageviews' ? 'GA4 Pageviews' : metric === 'users' ? 'GA4 Active Users' : 'GA4 Sessions';
  const cfLabel = metric === 'pageviews' ? 'CF Page Loads' : metric === 'users' ? 'GA4 Engaged' : 'CF Visits';

  const hasGa4 = series.some((d) => ga4Accessor(d) !== null);
  const hasCf = series.some((d) => cfAccessor(d) !== null);

  if (series.length === 0 || (!hasGa4 && !hasCf)) {
    return <div className="wa-empty">No daily traffic series available for this period yet.</div>;
  }

  const width = 1120;
  const height = 248;
  const padL = 42;
  const padR = 18;
  const padT = 18;
  const padB = 32;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const rawMax = series.reduce((acc, d) => {
    return Math.max(acc, ga4Accessor(d) || 0, cfAccessor(d) || 0);
  }, 0);
  const yMax = rawMax <= 0 ? 10 : Math.ceil((rawMax * 1.1) / 4) * 4;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const getX = (idx) => {
    if (series.length === 1) return padL + plotW / 2;
    return padL + (idx / (series.length - 1)) * plotW;
  };
  const getY = (val) => padT + plotH - (Math.max(0, Number(val) || 0) / yMax) * plotH;

  // Monotone cubic interpolation (smooth curves with zero overshoot below 0 or past peaks)
  const buildSmoothSegments = (accessor) => {
    const groups = [];
    let current = [];
    series.forEach((d, idx) => {
      const v = accessor(d);
      if (v === null || v === undefined) {
        if (current.length > 0) {
          groups.push(current);
          current = [];
        }
      } else {
        current.push({ x: getX(idx), y: getY(v) });
      }
    });
    if (current.length > 0) groups.push(current);

    return groups.map((pts) => {
      if (pts.length === 1) return { line: '', area: '', pts };
      if (pts.length === 2) {
        const line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
        const area = `${line} L ${pts[1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
        return { line, area, pts };
      }

      const n = pts.length;
      const dx = [];
      const dy = [];
      const m = [];
      for (let i = 0; i < n - 1; i++) {
        dx[i] = pts[i + 1].x - pts[i].x;
        dy[i] = pts[i + 1].y - pts[i].y;
        m[i] = dx[i] !== 0 ? dy[i] / dx[i] : 0;
      }

      const tangents = new Array(n).fill(0);
      tangents[0] = m[0];
      tangents[n - 1] = m[n - 2];
      for (let i = 1; i < n - 1; i++) {
        if (m[i - 1] * m[i] <= 0) {
          tangents[i] = 0;
        } else {
          tangents[i] = (m[i - 1] + m[i]) / 2;
        }
      }

      for (let i = 0; i < n - 1; i++) {
        if (m[i] === 0) {
          tangents[i] = 0;
          tangents[i + 1] = 0;
        } else {
          const a = tangents[i] / m[i];
          const b = tangents[i + 1] / m[i];
          const s = a * a + b * b;
          if (s > 9) {
            const t = 3 / Math.sqrt(s);
            tangents[i] = t * a * m[i];
            tangents[i + 1] = t * b * m[i];
          }
        }
      }

      const minY = padT;
      const maxY = baselineY;
      const clampY = (y) => Math.max(minY, Math.min(maxY, y));

      let line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      for (let i = 0; i < n - 1; i++) {
        const h = dx[i] / 3;
        const cp1x = pts[i].x + h;
        const cp1y = clampY(pts[i].y + tangents[i] * h);
        const cp2x = pts[i + 1].x - h;
        const cp2y = clampY(pts[i + 1].y - tangents[i + 1] * h);
        line += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
      }
      const area = `${line} L ${pts[n - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
      return { line, area, pts };
    });
  };

  const baselineY = padT + plotH;
  const ga4Curves = hasGa4 ? buildSmoothSegments(ga4Accessor) : [];
  const cfCurves = hasCf ? buildSmoothSegments(cfAccessor) : [];

  const xTickIndices = [];
  const maxLabels = Math.min(8, series.length);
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
  const tooltipOnLeft = activeX > width * 0.62;
  const ga4Stroke = '#6E85FF';
  const cfColor = metric === 'users' ? '#36B98A' : '#F2875C';
  const gradPrefix = `wa-trend-${metric}`;

  return (
    <div className="wa-chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="wa-chart-svg"
        role="img"
        aria-label={`Daily traffic trend showing ${ga4Label} and ${cfLabel}`}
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
        <defs>
          <linearGradient id={`${gradPrefix}-ga4`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7E96FF" stopOpacity="0.22" />
            <stop offset="68%" stopColor="#CBB8FF" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${gradPrefix}-cf`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={cfColor} stopOpacity="0.20" />
            <stop offset="68%" stopColor={cfColor} stopOpacity="0.05" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const y = getY(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke={tick === 0 ? 'rgba(31, 34, 42, 0.08)' : 'rgba(31, 34, 42, 0.045)'}
                strokeWidth="1"
              />
              <text x={padL - 10} y={y + 4} textAnchor="end" fontSize="11.5" fill="#9298A8">
                {tick >= 1000 ? `${(tick / 1000).toFixed(tick % 1000 === 0 ? 0 : 1)}k` : tick}
              </text>
            </g>
          );
        })}

        {uniqueXTickIndices.map((idx) => (
          <text
            key={series[idx].date}
            x={getX(idx)}
            y={height - 8}
            textAnchor={idx === 0 && uniqueXTickIndices.length > 1 ? 'start' : idx === series.length - 1 && uniqueXTickIndices.length > 1 ? 'end' : 'middle'}
            fontSize="11.5"
            fill="#9298A8"
          >
            {formatShortDate(series[idx].date)}
          </text>
        ))}

        {cfCurves.map((seg, i) => seg.area && (
          <path key={`cf-a-${i}`} d={seg.area} fill={`url(#${gradPrefix}-cf)`} />
        ))}
        {ga4Curves.map((seg, i) => seg.area && (
          <path key={`ga4-a-${i}`} d={seg.area} fill={`url(#${gradPrefix}-ga4)`} />
        ))}

        {cfCurves.map((seg, i) => seg.line && (
          <path key={`cf-l-${i}`} d={seg.line} fill="none" stroke={cfColor} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {ga4Curves.map((seg, i) => seg.line && (
          <path key={`ga4-l-${i}`} d={seg.line} fill="none" stroke={ga4Stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        ))}

        {series.length === 1 && hasCf && cfAccessor(series[0]) !== null && (
          <circle cx={getX(0)} cy={getY(cfAccessor(series[0]))} r="4.5" fill={cfColor} />
        )}
        {series.length === 1 && hasGa4 && ga4Accessor(series[0]) !== null && (
          <circle cx={getX(0)} cy={getY(ga4Accessor(series[0]))} r="4.5" fill={ga4Stroke} />
        )}

        {activePoint && (
          <g>
            <line x1={activeX} y1={padT} x2={activeX} y2={padT + plotH} stroke="rgba(110, 133, 255, 0.28)" strokeDasharray="3 4" strokeWidth="1.25" />
            {cfAccessor(activePoint) !== null && (
              <>
                <circle cx={activeX} cy={getY(cfAccessor(activePoint))} r="9" fill={cfColor} opacity="0.18" />
                <circle cx={activeX} cy={getY(cfAccessor(activePoint))} r="4.5" fill={cfColor} stroke="#FFFFFF" strokeWidth="2" />
              </>
            )}
            {ga4Accessor(activePoint) !== null && (
              <>
                <circle cx={activeX} cy={getY(ga4Accessor(activePoint))} r="9" fill={ga4Stroke} opacity="0.18" />
                <circle cx={activeX} cy={getY(ga4Accessor(activePoint))} r="4.5" fill={ga4Stroke} stroke="#FFFFFF" strokeWidth="2" />
              </>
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
                <span className="wa-tooltip-row-label"><span className="wa-tooltip-dot is-ga4" />GA4 Sessions</span>
                <span className="wa-tooltip-val">{formatNum(activePoint.ga4Sessions)}</span>
              </div>
              <div className="wa-tooltip-row">
                <span className="wa-tooltip-row-label">GA4 Users / Engaged</span>
                <span className="wa-tooltip-val">{formatNum(activePoint.ga4Users)}{activePoint.ga4Engaged != null ? ` / ${formatNum(activePoint.ga4Engaged)}` : ''}</span>
              </div>
              <div className="wa-tooltip-row">
                <span className="wa-tooltip-row-label">GA4 Pageviews</span>
                <span className="wa-tooltip-val">{formatNum(activePoint.ga4PageViews)}</span>
              </div>
            </>
          )}
          {activePoint.cfVisits !== null && (
            <>
              <div className="wa-tooltip-row">
                <span className="wa-tooltip-row-label"><span className="wa-tooltip-dot is-cf" />CF Visits</span>
                <span className="wa-tooltip-val">{formatNum(activePoint.cfVisits)}</span>
              </div>
              <div className="wa-tooltip-row">
                <span className="wa-tooltip-row-label">CF Page Loads</span>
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
 * Compact inline SVG sparkline for daily Cloudflare Edge requests & cache ratio
 */
function ZoneDailySparkline({ daily = [] }) {
  if (!Array.isArray(daily) || daily.length < 2) return null;
  const width = 420;
  const height = 74;
  const padX = 4;
  const padY = 8;
  const maxReq = Math.max(1, ...daily.map((d) => Number(d?.requests) || 0));
  const barW = Math.max(3, Math.floor((width - padX * 2) / daily.length) - 2);

  return (
    <div className="wa-zone-spark">
      <div className="wa-zone-spark-head">
        <span>Daily Edge Requests &amp; Cached Share</span>
        <span>Peak {formatNum(maxReq)}/day</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="wa-zone-spark-svg" role="img" aria-label="Daily Cloudflare edge requests">
        {daily.map((d, idx) => {
          const req = Number(d?.requests) || 0;
          const cached = Number(d?.cachedRequests) || 0;
          const totalH = Math.max(3, (req / maxReq) * (height - padY * 2));
          const cachedH = req > 0 ? (cached / req) * totalH : 0;
          const x = padX + (idx / daily.length) * (width - padX * 2);
          return (
            <g key={d.date || idx}>
              <title>{`${formatShortDate(d.date)}: ${formatNum(req)} req · ${formatNum(cached)} cached · ${formatNum(d.status4xx)} 4xx · ${formatNum(d.status5xx)} 5xx`}</title>
              <rect x={x} y={height - padY - totalH} width={barW} height={totalH} rx="3" fill="rgba(148, 163, 194, 0.28)" />
              <rect x={x} y={height - padY - cachedH} width={barW} height={cachedH} rx="3" fill="#FF7330" />
            </g>
          );
        })}
      </svg>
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
  const [browsersSource, setBrowsersSource] = useState('ga4');
  const [osSource, setOsSource] = useState('ga4');
  const [channelsSource, setChannelsSource] = useState('ga4');
  const [trendMetric, setTrendMetric] = useState('sessions');
  const [showLivePanel, setShowLivePanel] = useState(false);
  const [pageQuery, setPageQuery] = useState('');
  const [sourceQuery, setSourceQuery] = useState('');
  const [hoverTip, setHoverTip] = useState(null);
  const tipTimerRef = useRef(null);
  const activeTipTargetRef = useRef(null);
  const { trackRef: rangeTrackRef, sliderReady: rangeSliderReady } = useSegmentedSlider(range);
  const { trackRef: trendTrackRef, sliderReady: trendSliderReady } = useSegmentedSlider(trendMetric);

  const clearHoverTip = useCallback(() => {
    if (tipTimerRef.current) {
      clearTimeout(tipTimerRef.current);
      tipTimerRef.current = null;
    }
    activeTipTargetRef.current = null;
    setHoverTip(null);
  }, []);

  useEffect(() => {
    const onScrollOrResize = () => clearHoverTip();
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, { capture: true });
      window.removeEventListener('resize', onScrollOrResize);
      if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    };
  }, [clearHoverTip]);

  const handleTipMouseOver = useCallback((e) => {
    const target = e.target?.closest?.('[data-wa-tip]');
    if (!target) {
      if (activeTipTargetRef.current) clearHoverTip();
      return;
    }
    if (target === activeTipTargetRef.current) return;
    if (tipTimerRef.current) {
      clearTimeout(tipTimerRef.current);
      tipTimerRef.current = null;
    }
    activeTipTargetRef.current = target;
    const text = target.getAttribute('data-wa-tip');
    const title = target.getAttribute('data-wa-tip-title') || '';
    if (!text) return;

    tipTimerRef.current = setTimeout(() => {
      const rect = target.getBoundingClientRect();
      const vw = window.innerWidth;
      const tipW = Math.min(268, vw - 24);
      const centerX = rect.left + rect.width / 2;
      const left = Math.max(12, Math.min(vw - tipW - 12, centerX - tipW / 2));
      const placeBelow = rect.top < 118;
      setHoverTip({
        title,
        text,
        left,
        width: tipW,
        top: placeBelow ? rect.bottom + 10 : rect.top - 10,
        placeBelow,
      });
    }, 120);
  }, [clearHoverTip]);

  const handleTipMouseOut = useCallback((e) => {
    const current = activeTipTargetRef.current;
    if (!current) return;
    const related = e.relatedTarget;
    if (related && current.contains(related)) return;
    const nextTip = related?.closest?.('[data-wa-tip]');
    if (nextTip === current) return;
    clearHoverTip();
  }, [clearHoverTip]);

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
  const isCfHeavilySampled = Boolean(cfMeta?.isHeavilySampled || (Number(cfMeta?.maxSampleInterval) >= 100));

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
  const ga4Browsers = ga4Ok && Array.isArray(ga4.data?.browsers) ? ga4.data.browsers : [];
  const ga4Os = ga4Ok && Array.isArray(ga4.data?.operatingSystems) ? ga4.data.operatingSystems : [];
  const cfDevices = cfOk && Array.isArray(cf.data?.devices) ? cf.data.devices : [];
  const ga4LandingPages = ga4Ok && Array.isArray(ga4.data?.landingPages) ? ga4.data.landingPages : [];
  const ga4TopSources = ga4Ok && Array.isArray(ga4.data?.topSources) ? ga4.data.topSources : [];
  const ga4NewVsReturning = ga4Ok && Array.isArray(ga4.data?.newVsReturning) ? ga4.data.newVsReturning : [];
  const ga4Campaigns = ga4Ok && Array.isArray(ga4.data?.campaigns) ? ga4.data.campaigns : [];
  const cfBrowsers = cfOk && Array.isArray(cf.data?.browsers) ? cf.data.browsers : [];
  const cfOs = cfOk && Array.isArray(cf.data?.operatingSystems) ? cf.data.operatingSystems : [];
  const cfWebVitals = cfOk ? (cf.data?.webVitals || null) : null;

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
  const sessionsTotal = Number(overview.sessions) || 0;
  const convRatePct = sessionsTotal > 0 ? (keyConversionsCount / sessionsTotal) * 100 : 0;

  const currentEngagementPct = normalizeRatePercent(overview.engagementRate);
  const previousEngagementPct = prevOverview.engagementRate != null ? normalizeRatePercent(prevOverview.engagementRate) : NaN;
  const currentBouncePct = overview.bounceRate != null
    ? normalizeRatePercent(overview.bounceRate)
    : Math.max(0, 100 - currentEngagementPct);

  const usersDelta = ga4Ok && prevOverview.activeUsers != null ? computeDelta(overview.activeUsers, prevOverview.activeUsers) : null;
  const sessionsDelta = ga4Ok && prevOverview.sessions != null ? computeDelta(overview.sessions, prevOverview.sessions) : null;
  const pageViewsDelta = ga4Ok && prevOverview.screenPageViews != null ? computeDelta(overview.screenPageViews, prevOverview.screenPageViews) : null;
  const engagementDelta = ga4Ok && Number.isFinite(previousEngagementPct) ? computePointDelta(currentEngagementPct, previousEngagementPct) : null;

  const effectivePagesSource = (() => {
    if (pagesSource === 'cf' && cfOk) return 'cf';
    if (pagesSource === 'landing' && ga4Ok) return 'landing';
    if (ga4Ok) return 'ga4';
    return cfOk ? 'cf' : 'ga4';
  })();
  const effectiveDevicesSource = (devicesSource === 'cf' && cfOk) || !ga4Ok ? (cfOk ? 'cf' : 'ga4') : 'ga4';
  const effectiveBrowsersSource = (browsersSource === 'cf' && cfOk) || (!ga4Browsers.length && cfBrowsers.length) ? 'cf' : 'ga4';
  const effectiveOsSource = (osSource === 'cf' && cfOk) || (!ga4Os.length && cfOs.length) ? 'cf' : 'ga4';
  const effectiveChannelsSource = (() => {
    if (channelsSource === 'cf' && cfOk) return 'cf';
    if (channelsSource === 'sources' && ga4Ok) return 'sources';
    if (ga4Ok) return 'ga4';
    return cfOk ? 'cf' : 'ga4';
  })();
  const { trackRef: channelsTrackRef, sliderReady: channelsSliderReady } = useSegmentedSlider(effectiveChannelsSource, `${ga4Ok}-${cfOk}`);
  const { trackRef: pagesTrackRef, sliderReady: pagesSliderReady } = useSegmentedSlider(effectivePagesSource, `${ga4Ok}-${cfOk}`);
  const { trackRef: devicesTrackRef, sliderReady: devicesSliderReady } = useSegmentedSlider(effectiveDevicesSource, `${ga4Ok}-${cfOk}`);
  const { trackRef: browsersTrackRef, sliderReady: browsersSliderReady } = useSegmentedSlider(effectiveBrowsersSource, `${ga4Browsers.length > 0}-${cfBrowsers.length > 0}`);
  const { trackRef: osTrackRef, sliderReady: osSliderReady } = useSegmentedSlider(effectiveOsSource, `${ga4Os.length > 0}-${cfOs.length > 0}`);

  const filteredTopSources = useMemo(() => {
    const q = sourceQuery.trim().toLowerCase();
    if (!q) return ga4TopSources;
    return ga4TopSources.filter((s) =>
      `${s?.source || ''} ${s?.medium || ''} ${s?.channel || ''}`.toLowerCase().includes(q)
    );
  }, [ga4TopSources, sourceQuery]);

  const filteredGa4Pages = useMemo(() => {
    const q = pageQuery.trim().toLowerCase();
    if (!q) return ga4Pages;
    return ga4Pages.filter((p) => `${p?.path || ''} ${formatPageTitle(p?.path || '')}`.toLowerCase().includes(q));
  }, [ga4Pages, pageQuery]);

  const filteredLandingPages = useMemo(() => {
    const q = pageQuery.trim().toLowerCase();
    if (!q) return ga4LandingPages;
    return ga4LandingPages.filter((p) => `${p?.path || ''} ${formatPageTitle(p?.path || '')}`.toLowerCase().includes(q));
  }, [ga4LandingPages, pageQuery]);

  const filteredCfPaths = useMemo(() => {
    const q = pageQuery.trim().toLowerCase();
    if (!q) return cfPaths;
    return cfPaths.filter((p) => `${p?.path || ''} ${formatPageTitle(p?.path || '')}`.toLowerCase().includes(q));
  }, [cfPaths, pageQuery]);

  const newReturningClean = useMemo(() => {
    const map = new Map();
    ga4NewVsReturning.forEach((row) => {
      const seg = String(row?.segment || '').toLowerCase();
      if (seg !== 'new' && seg !== 'returning') return;
      const existing = map.get(seg) || { segment: seg, users: 0, sessions: 0, pageViews: 0, weightedEng: 0, weightedDur: 0 };
      const s = Number(row?.sessions) || 0;
      existing.users += Number(row?.users) || 0;
      existing.sessions += s;
      existing.pageViews += Number(row?.pageViews) || 0;
      existing.weightedEng += normalizeRatePercent(row?.engagementRate) * s;
      existing.weightedDur += (Number(row?.avgDuration) || 0) * s;
      map.set(seg, existing);
    });
    return ['new', 'returning']
      .filter((seg) => map.has(seg))
      .map((seg) => {
        const r = map.get(seg);
        return {
          segment: seg === 'new' ? 'New Visitors' : 'Returning Buyers',
          users: r.users,
          sessions: r.sessions,
          pageViews: r.pageViews,
          engagementPct: r.sessions > 0 ? r.weightedEng / r.sessions : 0,
          avgDuration: r.sessions > 0 ? r.weightedDur / r.sessions : 0,
        };
      });
  }, [ga4NewVsReturning]);

  const countriesItems = ga4Ok
    ? ga4Countries.map((c) => ({
        key: `ga4-c-${c?.country}`,
        label: formatCountryLabel(c?.country),
        value: Number(c?.sessions) || 0,
        secondary: c?.users != null ? formatUsers(c.users) : null,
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
      secondary: c?.users != null ? formatUsers(c.users) : null,
    };
  });

  const deviceRows = effectiveDevicesSource === 'ga4'
    ? ga4Devices.map((d) => ({
        key: String(d?.device || 'other').toLowerCase(),
        label: String(d?.device || 'Unknown').replace(/^\w/, (ch) => ch.toUpperCase()),
        value: Number(d?.sessions) || 0,
        secondary: d?.users != null ? formatUsers(d.users) : null,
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
          secondary: entry.users > 0 ? formatUsers(entry.users) : null,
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
        secondary: ev.users ? formatUsers(ev.users) : null,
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
    <div
      className="wa-dashboard"
      onMouseOver={handleTipMouseOver}
      onMouseOut={handleTipMouseOut}
      onMouseLeave={clearHoverTip}
    >
      {/* Controls Bar */}
      <div className="wa-controls-bar">
        <div className="wa-controls-left">
          <div
            ref={rangeTrackRef}
            data-slider={rangeSliderReady ? 'ready' : 'static'}
            className="wa-range-group wa-spring-track"
            role="tablist"
            aria-label="Date range"
          >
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

          <button
            type="button"
            className={`wa-realtime-badge ${rtOk ? '' : 'is-idle'} ${showLivePanel ? 'is-open' : ''}`}
            title={rtTitle}
            onClick={() => rtOk && setShowLivePanel((v) => !v)}
          >
            <span className="wa-realtime-dot" />
            {rtOk ? `${formatNum(rtActive)} live now` : 'Live unavailable'}
          </button>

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
              className={`wa-info-pill ${isCfHeavilySampled ? '' : 'is-neutral'}`}
              title={`Cloudflare RUM sample interval: up to ${Math.round(Number(cfMeta?.maxSampleInterval) || 1)}×${isCfHeavilySampled ? ' (heavy sampling spike — click Refresh in a minute)' : ''}`}
            >
              {isCfHeavilySampled
                ? `CF heavy sampling (${Math.round(Number(cfMeta.maxSampleInterval))}×)`
                : `Sampled (${Math.round(Number(cfMeta?.maxSampleInterval) || 1)}×)`}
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
          {(ga4Ok || cfOk) && (
            <button
              type="button"
              className="wa-refresh-btn"
              onClick={() => exportAnalyticsCsv({ range, ga4Data: ga4Ok ? ga4.data : null, cfData: cfOk ? cf.data : null })}
              title="Download CSV snapshot of current analytics"
            >
              <Download size={13} />
              <span>Export CSV</span>
            </button>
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

      {/* Expandable GA4 Realtime Panel */}
      {showLivePanel && rtOk && (
        <div className="wa-card wa-live-panel">
          <div className="wa-card-header">
            <div className="wa-card-title-group">
              <h2 className="wa-card-title">
                <span className="wa-realtime-dot" />
                Live Right Now ({formatNum(rtActive)} active users)
              </h2>
              <span className="wa-card-subtitle">GA4 Realtime · last 30 minutes · auto-refreshes every 60s</span>
            </div>
            <button type="button" className="wa-mini-tab" onClick={() => setShowLivePanel(false)}>Close</button>
          </div>
          <div className="wa-grid-2">
            <div>
              <div className="wa-subhead">Active Countries</div>
              <BarList
                barClass="is-geo"
                emptyText="No active countries right now."
                maxItems={6}
                items={(Array.isArray(realtime.data.countries) ? realtime.data.countries : []).map((c) => ({
                  key: `rt-c-${c.country}`,
                  label: formatCountryLabel(c.country),
                  value: Number(c.activeUsers) || 0,
                }))}
              />
            </div>
            <div>
              <div className="wa-subhead">Active Pages</div>
              <BarList
                barClass="is-channel"
                emptyText="No active pages right now."
                maxItems={6}
                items={(Array.isArray(realtime.data.screens) ? realtime.data.screens : []).map((s, idx) => ({
                  key: `rt-s-${idx}-${s.screen}`,
                  label: s.screen || 'Unknown',
                  value: Number(s.activeUsers) || 0,
                }))}
              />
            </div>
          </div>
        </div>
      )}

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

          {/* Primary KPI Row (Squircle Aura Bento: white orb cards + signature Sunset & Rose aura cards) */}
          {(ga4Ok || cfOk) && (
            <div className="wa-kpi-grid is-6">
              <div
                className="wa-kpi-card wa-kpi-pearl"
                data-wa-tip-title="Active Users"
                data-wa-tip="Total different people who visited your site in this period. One person visiting multiple times still counts as 1 user."
              >
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">Active Users</span>
                  <span className="wa-chip-glass">GA4</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{ga4Ok ? formatNum(overview.activeUsers) : '—'}</span>
                  <span className="wa-kpi-unit">users</span>
                </div>
                <div className="wa-kpi-slab">
                  <span className="wa-kpi-sub">
                    {ga4Ok ? `${formatNum(overview.newUsers || 0)} new` : 'GA4 offline'}
                  </span>
                  {usersDelta && <span className={`wa-delta is-${usersDelta.dir}`}>{usersDelta.text}</span>}
                </div>
              </div>

              <div
                className="wa-kpi-card wa-kpi-pearl"
                data-wa-tip-title="Sessions"
                data-wa-tip="Total number of visits to your site. If the same buyer comes back in the morning and evening, that counts as 2 sessions."
              >
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">Sessions</span>
                  <span className="wa-chip-glass">GA4</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{ga4Ok ? formatNum(overview.sessions) : '—'}</span>
                  <span className="wa-kpi-unit">total</span>
                </div>
                <div className="wa-kpi-slab">
                  <span className="wa-kpi-sub">
                    {ga4Ok ? `${Number(overview.sessionsPerUser || 0).toFixed(2)}/user` : 'GA4 offline'}
                  </span>
                  {sessionsDelta && <span className={`wa-delta is-${sessionsDelta.dir}`}>{sessionsDelta.text}</span>}
                </div>
              </div>

              <div
                className="wa-kpi-card wa-kpi-pearl"
                data-wa-tip-title="Pageviews"
                data-wa-tip="Total number of pages opened on your site, including when a visitor opens the same page more than once."
              >
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">Pageviews</span>
                  <span className="wa-chip-glass">GA4</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{ga4Ok ? formatNum(overview.screenPageViews) : '—'}</span>
                  <span className="wa-kpi-unit">views</span>
                </div>
                <div className="wa-kpi-slab">
                  <span className="wa-kpi-sub">
                    {ga4Ok ? `${formatDurationSec(overview.averageSessionDuration)} avg` : 'GA4 offline'}
                  </span>
                  {pageViewsDelta && <span className={`wa-delta is-${pageViewsDelta.dir}`}>{pageViewsDelta.text}</span>}
                </div>
              </div>

              <div
                className="wa-kpi-card wa-kpi-pearl"
                data-wa-tip-title="Engagement"
                data-wa-tip="Share of visits where people actually interacted — stayed 10+ seconds, viewed 2+ pages, or clicked a key action like WhatsApp."
              >
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">Engagement</span>
                  <span className="wa-chip-glass">GA4</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{ga4Ok ? `${currentEngagementPct.toFixed(1)}` : '—'}</span>
                  <span className="wa-kpi-unit">%</span>
                </div>
                <div className="wa-kpi-slab">
                  <span className="wa-kpi-sub">
                    {ga4Ok ? `Bounce ${currentBouncePct.toFixed(0)}%` : 'GA4 offline'}
                  </span>
                  {engagementDelta && <span className={`wa-delta is-${engagementDelta.dir}`}>{engagementDelta.text}</span>}
                </div>
              </div>

              {/* Signature Sunset Tangerine Aura Card (inspired by reference #1 bottom-left) */}
              <div
                className="wa-kpi-card wa-kpi-sunset"
                data-wa-tip-title="RUM Visits (Cloudflare)"
                data-wa-tip="Real visits counted directly by Cloudflare — even when visitors use ad blockers that hide Google Analytics."
              >
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">RUM Visits</span>
                  <span className="wa-chip-glass">CF</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{cfOk ? formatNum(cfTotalVisits) : '—'}</span>
                  <span className="wa-kpi-unit">visits</span>
                </div>
                <div className="wa-kpi-slab">
                  <span className="wa-kpi-sub">
                    {cfOk
                      ? `${formatNum(cfTotalPageLoads)} loads${isCfClamped ? ` · ${cfMeta.clampedToDays}d` : ''}`
                      : 'Not connected'}
                  </span>
                  <span className="wa-delta is-flat">No-block</span>
                </div>
              </div>

              {/* Softened Blush Rose Aura Card */}
              <div
                className="wa-kpi-card wa-kpi-rose"
                data-wa-tip-title="Conversions"
                data-wa-tip="Total important buyer actions combined: WhatsApp button clicks, lead enquiries, and completed purchases."
              >
                <div className="wa-kpi-top">
                  <span className="wa-kpi-label">Conversions</span>
                  <span className="wa-chip-glass">GA4</span>
                </div>
                <div className="wa-kpi-value-row">
                  <span className="wa-kpi-value">{ga4Ok ? formatNum(keyConversionsCount) : '—'}</span>
                  <span className="wa-kpi-unit">{ga4Ok && sessionsTotal > 0 ? `${convRatePct.toFixed(1)}%` : 'goal'}</span>
                </div>
                <div className="wa-kpi-slab">
                  <span className="wa-kpi-sub">
                    {ga4Ok
                      ? `WA ${formatNum(eventMap.get('whatsapp_click')?.count || 0)} · Buy ${formatNum(eventMap.get('purchase')?.count || 0)}`
                      : 'WA, lead, buy'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Daily Traffic Trend Card (Periwinkle-Orchid mist top veil from reference #3) */}
          {(ga4Ok || cfOk) && (
            <div className="wa-card wa-card-iris-veil">
              <div className="wa-card-header">
                <div
                  className="wa-card-title-group"
                  data-wa-tip-title="Daily Traffic Trend"
                  data-wa-tip="Day-by-day view of visitors so you can spot spikes from ads, WhatsApp broadcasts, or seasonal demand. Hover the chart for exact numbers."
                >
                  <h2 className="wa-card-title">Daily Traffic Trend</h2>
                  <span className="wa-card-subtitle">
                    {trendMetric === 'pageviews'
                      ? 'GA4 pageviews vs Cloudflare RUM page loads'
                      : trendMetric === 'users'
                        ? 'GA4 active users vs engaged sessions'
                        : ga4Ok && cfOk
                          ? 'GA4 sessions vs ad-blocker-proof Cloudflare RUM visits'
                          : ga4Ok
                            ? 'Daily GA4 sessions'
                            : 'Daily Cloudflare RUM visits'}
                  </span>
                </div>
                <div className="wa-chart-header-controls">
                  <div
                    ref={trendTrackRef}
                    data-slider={trendSliderReady ? 'ready' : 'static'}
                    className="wa-mini-tabs wa-spring-track"
                  >
                    <button type="button" className={`wa-mini-tab ${trendMetric === 'sessions' ? 'active' : ''}`} onClick={() => setTrendMetric('sessions')}>Sessions</button>
                    <button type="button" className={`wa-mini-tab ${trendMetric === 'pageviews' ? 'active' : ''}`} onClick={() => setTrendMetric('pageviews')}>Pageviews</button>
                    {ga4Ok && (
                      <button type="button" className={`wa-mini-tab ${trendMetric === 'users' ? 'active' : ''}`} onClick={() => setTrendMetric('users')}>Users</button>
                    )}
                  </div>
                  <div className="wa-chart-legend">
                    {ga4Ok && (
                      <span className="wa-legend-item">
                        <span className="wa-legend-swatch is-ga4" />
                        {trendMetric === 'pageviews' ? 'GA4 Views' : trendMetric === 'users' ? 'Users' : 'GA4 Sessions'}
                      </span>
                    )}
                    {trendMetric === 'users' ? (
                      ga4Ok && (
                        <span className="wa-legend-item">
                          <span className="wa-legend-swatch is-green" />
                          Engaged
                        </span>
                      )
                    ) : (
                      cfOk && (
                        <span className="wa-legend-item">
                          <span className="wa-legend-swatch is-cf" />
                          {trendMetric === 'pageviews' ? 'CF Loads' : 'CF Visits'}
                        </span>
                      )
                    )}
                  </div>
                </div>
              </div>
              <TrafficTrendChart ga4Daily={ga4Daily} cfDaily={cfDaily} metric={trendMetric} />
            </div>
          )}

          {/* E-Commerce Conversion Funnel & B2B Lead Actions */}
          {ga4Ok && (
            <div className="wa-card wa-card-funnel">
              <div className="wa-card-header">
                <div
                  className="wa-card-title-group"
                  data-wa-tip-title="Conversion Funnel & B2B Leads"
                  data-wa-tip="Shows how shoppers move from viewing products to placing an order, plus direct wholesale enquiries like WhatsApp clicks and sign-ups."
                >
                  <h2 className="wa-card-title">
                    Conversion Funnel &amp; B2B Lead Actions
                  </h2>
                  <span className="wa-card-subtitle">
                    {range === '7d'
                      ? 'Live checkout progression and wholesale buyer intent events from GA4'
                      : 'Live GA4 intent events (funnel steps tracked from Dec 27 · use 7D for matched ratios)'}
                  </span>
                </div>
                <span className="wa-source-chip is-ga4">GA4</span>
              </div>
              <div className="wa-funnel-grid">
                {FUNNEL_STEPS.map((step, idx) => {
                  const entry = eventMap.get(step.key) || { count: 0, users: 0 };
                  const prevCount = idx > 0 ? (eventMap.get(FUNNEL_STEPS[idx - 1].key)?.count || 0) : 0;
                  const maxFunnel = Math.max(1, ...FUNNEL_STEPS.map((s) => eventMap.get(s.key)?.count || 0));
                  const barPct = entry.count > 0 ? Math.max(4, Math.round((entry.count / maxFunnel) * 100)) : 0;
                  const stepPct = idx > 0 && prevCount > 0 ? `${Math.round((entry.count / prevCount) * 100)}%` : null;
                  return (
                    <div
                      key={step.key}
                      className={`wa-funnel-step step-${idx + 1}`}
                      data-wa-tip-title={step.label}
                      data-wa-tip={step.tip}
                    >
                      <div className="wa-funnel-top">
                        <span className="wa-funnel-label">{step.label}</span>
                        {stepPct && <span className="wa-funnel-rate">{stepPct}</span>}
                      </div>
                      <div className="wa-funnel-val">{formatNum(entry.count)}</div>
                      <div className="wa-funnel-users">{formatUsers(entry.users)}</div>
                      <div className="wa-bar-track">
                        <div className={`wa-bar-fill is-step-${idx + 1}`} style={{ width: `${barPct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="wa-b2b-leads-row">
                {B2B_LEAD_EVENTS.map((ev, idx) => {
                  const entry = eventMap.get(ev.key) || { count: 0, users: 0 };
                  const per100 = sessionsTotal > 0 ? ((entry.count / sessionsTotal) * 100).toFixed(1) : '0.0';
                  return (
                    <div
                      key={ev.key}
                      className={`wa-b2b-lead-chip is-lead-${idx + 1}`}
                      data-wa-tip-title={ev.label}
                      data-wa-tip={ev.tip}
                    >
                      <span className="wa-b2b-lead-label">{ev.label}</span>
                      <span className="wa-b2b-lead-val">{formatNum(entry.count)}</span>
                      <span className="wa-b2b-lead-meta">{formatUsers(entry.users)} · {per100}/100 sessions</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* New vs Returning & Active Campaigns */}
          {ga4Ok && (newReturningClean.length > 0 || ga4Campaigns.length > 0) && (
            <div className="wa-grid-2">
              <div className="wa-card wa-card-segments">
                <div className="wa-card-header">
                  <div
                    className="wa-card-title-group"
                    data-wa-tip-title="New vs Returning Buyers"
                    data-wa-tip="Compares brand-new visitors discovering your store against repeat visitors who came back."
                  >
                    <h2 className="wa-card-title">New vs Returning Buyers</h2>
                    <span className="wa-card-subtitle">Repeat wholesale engagement vs fresh discovery</span>
                  </div>
                  <span className="wa-source-chip is-ga4">GA4</span>
                </div>
                {newReturningClean.length === 0 ? (
                  <div className="wa-empty">No visitor segment data available yet.</div>
                ) : (
                  <div className="wa-segment-grid">
                    {newReturningClean.map((seg, idx) => (
                      <div
                        key={seg.segment}
                        className={`wa-segment-card ${idx === 1 ? 'is-returning' : 'is-new'}`}
                        data-wa-tip-title={seg.segment}
                        data-wa-tip={idx === 1
                          ? 'People who visited your website before and returned — a strong sign of repeat wholesale interest.'
                          : 'First-time visitors discovering Weave 365 during this period.'}
                      >
                        <div className="wa-segment-head">
                          <span className="wa-segment-label">{seg.segment}</span>
                        </div>
                        <span className="wa-segment-val">{formatNum(seg.sessions)} <small>sessions</small></span>
                        <div className="wa-segment-slab">
                          <div className="wa-segment-stats">
                            <span><strong>{formatNum(seg.users)}</strong> users</span>
                            <span><strong>{seg.engagementPct.toFixed(1)}%</strong> engaged</span>
                            <span><strong>{formatDurationSec(seg.avgDuration)}</strong> avg</span>
                            <span><strong>{formatNum(seg.pageViews)}</strong> views</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="wa-card wa-card-campaigns">
                <div className="wa-card-header">
                  <div
                    className="wa-card-title-group"
                    data-wa-tip-title="Campaigns & UTMs"
                    data-wa-tip="Traffic coming from links tagged with campaign codes (like WhatsApp promos, ads, or AI assistant tags)."
                  >
                    <h2 className="wa-card-title">
                      Campaigns &amp; UTMs
                    </h2>
                    <span className="wa-card-subtitle">Tagged marketing, WhatsApp &amp; AI campaigns</span>
                  </div>
                  <span className="wa-source-chip is-ai">GA4</span>
                </div>
                <BarList
                  barClass="is-ai"
                  emptyText="No tagged UTM campaigns recorded in this period."
                  maxItems={8}
                  items={ga4Campaigns.map((c, idx) => ({
                    key: `camp-${idx}-${c.campaign}-${c.sourceMedium}`,
                    label: c.campaign,
                    subLabel: c.sourceMedium,
                    value: Number(c.sessions) || 0,
                    secondary: formatUsers(c.users),
                  }))}
                />
              </div>
            </div>
          )}

          {/* Core Web Vitals (Real User Monitoring — Cloudflare RUM) */}
          {cfOk && cfWebVitals && (
            <div className="wa-card wa-card-cwv">
              <div className="wa-card-header">
                <div
                  className="wa-card-title-group"
                  data-wa-tip-title="Real User Core Web Vitals (p75)"
                  data-wa-tip="Measures how fast and smooth your website feels for 75% of real visitors. Green means fast; amber or red means room to speed up."
                >
                  <h2 className="wa-card-title">
                    Real User Core Web Vitals (p75)
                  </h2>
                  <span className="wa-card-subtitle">
                    Actual visitor speed measured by Cloudflare RUM · {formatNum(cfWebVitals.samples)} samples
                    {isCfClamped ? ` (last ${cfMeta.clampedToDays}d)` : ''}
                  </span>
                </div>
                <span className="wa-source-chip is-cf">RUM</span>
              </div>
              <div className="wa-cwv-grid">
                {['lcpMs', 'inpMs', 'cls', 'fcpMs', 'ttfbMs'].map((metricKey) => {
                  const cfg = CWV_THRESHOLDS[metricKey];
                  const val = cfWebVitals[metricKey];
                  const rating = getCwvRating(metricKey, val);
                  const display = val !== null && val !== undefined ? cfg.format(val) : '—';
                  return (
                    <div
                      key={metricKey}
                      className={`wa-cwv-card ${rating.cls}`}
                      data-wa-tip-title={`${cfg.label} · ${cfg.full}`}
                      data-wa-tip={cfg.tip}
                    >
                      <div className="wa-cwv-top">
                        <span className="wa-cwv-abbr">{cfg.label}</span>
                        <span className={`wa-cwv-pill ${rating.cls}`}>{rating.label}</span>
                      </div>
                      <div className="wa-cwv-value">{display}</div>
                      <div className="wa-cwv-desc">{cfg.full}</div>
                      <div className="wa-cwv-target">Good ≤ {cfg.format(cfg.good)}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* AI Referrals & Channels Breakdown */}
          {(ga4Ok || cfOk) && (
            <div className="wa-grid-2">
              <div className="wa-card wa-card-ai-orb">
                <span className="wa-ai-aura-glow" aria-hidden="true" />
                <div className="wa-card-header">
                  <div
                    className="wa-card-title-group"
                    data-wa-tip-title="AI Traffic & Assistants"
                    data-wa-tip="Visitors who clicked a link to your website from AI tools like ChatGPT, Perplexity, Claude, Gemini, or Meta AI."
                  >
                    <h2 className="wa-card-title">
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
                      secondary: r?.users != null ? formatUsers(r.users) : null,
                    }))}
                  />
                ) : (
                  <div className="wa-empty">Connect GA4 to isolate AI assistant referrals.</div>
                )}
              </div>

              <div className="wa-card wa-card-channels">
                <div className="wa-card-header">
                  <div
                    className="wa-card-title-group"
                    data-wa-tip-title="Acquisition Channels"
                    data-wa-tip="Where your visitors came from — typed your URL directly, Google Search, AI assistants, social media, or other websites."
                  >
                    <h2 className="wa-card-title">
                      {effectiveChannelsSource === 'ga4'
                        ? 'Acquisition Channels'
                        : effectiveChannelsSource === 'sources'
                          ? 'Source / Medium'
                          : 'Top Referrers'}
                    </h2>
                    <span className="wa-card-subtitle">
                      {effectiveChannelsSource === 'ga4'
                        ? 'AI Assistants separated from Search, Social, Direct & Referral'
                        : effectiveChannelsSource === 'sources'
                          ? 'Full GA4 source attribution table'
                          : 'Cloudflare RUM referrer hostnames'}
                    </span>
                  </div>
                  <div
                    ref={channelsTrackRef}
                    data-slider={channelsSliderReady ? 'ready' : 'static'}
                    className="wa-mini-tabs wa-spring-track"
                  >
                    {ga4Ok && (
                      <button type="button" className={`wa-mini-tab ${effectiveChannelsSource === 'ga4' ? 'active' : ''}`} onClick={() => setChannelsSource('ga4')}>
                        Channels
                      </button>
                    )}
                    {ga4Ok && (
                      <button type="button" className={`wa-mini-tab ${effectiveChannelsSource === 'sources' ? 'active' : ''}`} onClick={() => setChannelsSource('sources')}>
                        Sources
                      </button>
                    )}
                    {cfOk && (
                      <button type="button" className={`wa-mini-tab ${effectiveChannelsSource === 'cf' ? 'active' : ''}`} onClick={() => setChannelsSource('cf')}>
                        CF Hosts
                      </button>
                    )}
                  </div>
                </div>
                {effectiveChannelsSource === 'ga4' ? (
                  <BarList
                    barClass="is-channel"
                    emptyText="No channel attribution recorded in this period."
                    items={ga4Channels.map((ch) => ({
                      key: String(ch?.name || 'unknown'),
                      label: ch?.name || 'Unknown',
                      value: Number(ch?.sessions) || 0,
                      secondary: ch?.users != null ? formatUsers(ch.users) : null,
                    }))}
                  />
                ) : effectiveChannelsSource === 'sources' ? (
                  <>
                    <div className="wa-inline-search">
                      <Search size={13} />
                      <input
                        type="text"
                        placeholder="Filter source, medium, channel..."
                        value={sourceQuery}
                        onChange={(e) => setSourceQuery(e.target.value)}
                      />
                      {sourceQuery && (
                        <button type="button" onClick={() => setSourceQuery('')} aria-label="Clear source filter"><X size={12} /></button>
                      )}
                    </div>
                    {filteredTopSources.length === 0 ? (
                      <div className="wa-empty">No matching sources found.</div>
                    ) : (
                      <div className="wa-pages-table-wrap wa-scroll-sm">
                        <table className="wa-pages-table">
                          <thead>
                            <tr>
                              <th>Source / Medium</th>
                              <th>Channel</th>
                              <th className="is-num">Sessions</th>
                              <th className="is-num">Users</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredTopSources.slice(0, 20).map((s, idx) => (
                              <tr key={`${s.source}-${s.medium}-${idx}`}>
                                <td><span className="wa-page-title">{s.source} / {s.medium}</span></td>
                                <td><span className="wa-muted-cell">{s.channel}</span></td>
                                <td className="is-num">{formatNum(s.sessions)}</td>
                                <td className="is-num">{formatNum(s.users)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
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
              <div className="wa-card wa-card-countries">
                <div className="wa-card-header">
                  <div
                    className="wa-card-title-group"
                    data-wa-tip-title="Countries"
                    data-wa-tip="Which countries your visitors are browsing from — includes both Indian and international export buyers."
                  >
                    <h2 className="wa-card-title">
                      Countries
                    </h2>
                    <span className="wa-card-subtitle">Global visitor distribution</span>
                  </div>
                  <span className={`wa-source-chip ${ga4Ok ? 'is-ga4' : 'is-cf'}`}>
                    {ga4Ok ? 'GA4' : 'Cloudflare'}
                  </span>
                </div>
                <BarList
                  barClass="is-geo is-spectrum"
                  emptyText="No country data available yet."
                  items={countriesItems}
                />
              </div>

              <div className="wa-card wa-card-cities">
                <div className="wa-card-header">
                  <div
                    className="wa-card-title-group"
                    data-wa-tip-title="Top Cities"
                    data-wa-tip="The specific cities sending the most traffic worldwide. 'Unknown' means the visitor's internet provider didn't share their city."
                  >
                    <h2 className="wa-card-title">
                      Top Cities
                    </h2>
                    <span className="wa-card-subtitle">All regions worldwide</span>
                  </div>
                  <span className="wa-source-chip is-ga4">GA4</span>
                </div>
                {ga4Ok ? (
                  <BarList
                    barClass="is-geo is-spectrum-alt"
                    emptyText="No city data available yet."
                    items={cityItems}
                  />
                ) : (
                  <div className="wa-empty">Connect GA4 to view city-level global traffic.</div>
                )}
              </div>
            </div>
          )}

          {/* Top Pages / Landing Pages & Expanded Cloudflare Zone Edge Health */}
          {(ga4Ok || cfOk) && (
            <div className={cfZone || cfZoneError ? 'wa-grid-asymmetric' : ''}>
              <div className="wa-card wa-card-pages">
                <div className="wa-card-header">
                  <div
                    className="wa-card-title-group"
                    data-wa-tip-title={effectivePagesSource === 'landing' ? 'Top Landing Pages' : 'Top Viewed Pages'}
                    data-wa-tip={effectivePagesSource === 'landing'
                      ? 'The very first page visitors land on when arriving at your website, plus how engaged they were.'
                      : 'Your most popular pages, showing how many times they were viewed and how long buyers stayed on each one.'}
                  >
                    <h2 className="wa-card-title">
                      {effectivePagesSource === 'landing' ? 'Top Landing Pages' : 'Top Viewed Pages'}
                    </h2>
                    <span className="wa-card-subtitle">
                      {effectivePagesSource === 'ga4'
                        ? 'GA4 pageviews, users, avg time & engagement'
                        : effectivePagesSource === 'landing'
                          ? 'Entry pages with bounce rate & engagement'
                          : 'Cloudflare RUM visits and pageviews'}
                    </span>
                  </div>
                  <div
                    ref={pagesTrackRef}
                    data-slider={pagesSliderReady ? 'ready' : 'static'}
                    className="wa-mini-tabs wa-spring-track"
                  >
                    {ga4Ok && (
                      <button type="button" className={`wa-mini-tab ${effectivePagesSource === 'ga4' ? 'active' : ''}`} onClick={() => setPagesSource('ga4')}>
                        Top Pages
                      </button>
                    )}
                    {ga4Ok && (
                      <button type="button" className={`wa-mini-tab ${effectivePagesSource === 'landing' ? 'active' : ''}`} onClick={() => setPagesSource('landing')}>
                        Landing
                      </button>
                    )}
                    {cfOk && (
                      <button type="button" className={`wa-mini-tab ${effectivePagesSource === 'cf' ? 'active' : ''}`} onClick={() => setPagesSource('cf')}>
                        CF Paths
                      </button>
                    )}
                  </div>
                </div>

                <div className="wa-inline-search">
                  <Search size={13} />
                  <input
                    type="text"
                    placeholder="Filter paths (e.g. /dropshipping, /suit, /catalogue)..."
                    value={pageQuery}
                    onChange={(e) => setPageQuery(e.target.value)}
                  />
                  {pageQuery && (
                    <button type="button" onClick={() => setPageQuery('')} aria-label="Clear path filter"><X size={12} /></button>
                  )}
                </div>

                {effectivePagesSource === 'ga4' ? (
                  filteredGa4Pages.length === 0 ? (
                    <div className="wa-empty">No matching pageview data for this period.</div>
                  ) : (
                    <div className="wa-pages-table-wrap">
                      <table className="wa-pages-table">
                        <thead>
                          <tr>
                            <th>Page</th>
                            <th className="is-num">Views</th>
                            <th className="is-num">Users</th>
                            <th className="is-num">Eng.</th>
                            <th className="is-num">Avg Time</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredGa4Pages.slice(0, 15).map((p, idx) => {
                            const path = p?.path || '/';
                            return (
                              <tr key={`${path}-${idx}`}>
                                <td>
                                  <div className="wa-page-cell">
                                    <span className="wa-page-title">{formatPageTitle(path)}</span>
                                    <a href={path.startsWith('/') ? path : `/${path}`} target="_blank" rel="noopener noreferrer" className="wa-page-path-link">
                                      <span>{path}</span>
                                      <ExternalLink size={11} />
                                    </a>
                                  </div>
                                </td>
                                <td className="is-num">{formatNum(p?.pageViews)}</td>
                                <td className="is-num">{formatNum(p?.users)}</td>
                                <td className="is-num">{p?.engagementRate != null ? `${normalizeRatePercent(p.engagementRate).toFixed(0)}%` : '—'}</td>
                                <td className="is-num">{p?.avgDuration != null ? formatDurationSec(p.avgDuration) : '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : effectivePagesSource === 'landing' ? (
                  filteredLandingPages.length === 0 ? (
                    <div className="wa-empty">No matching landing page data for this period.</div>
                  ) : (
                    <div className="wa-pages-table-wrap">
                      <table className="wa-pages-table">
                        <thead>
                          <tr>
                            <th>Entry Page</th>
                            <th className="is-num">Sessions</th>
                            <th className="is-num">Eng.</th>
                            <th className="is-num">Bounce</th>
                            <th className="is-num">Avg Time</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredLandingPages.slice(0, 15).map((p, idx) => {
                            const path = p?.path || '/';
                            const safeHref = path === 'Unknown' ? '/' : (path.startsWith('/') ? path : `/${path}`);
                            return (
                              <tr key={`lp-${path}-${idx}`}>
                                <td>
                                  <div className="wa-page-cell">
                                    <span className="wa-page-title">{path === 'Unknown' ? 'Unknown Entry' : formatPageTitle(path)}</span>
                                    <a href={safeHref} target="_blank" rel="noopener noreferrer" className="wa-page-path-link">
                                      <span>{path}</span>
                                      <ExternalLink size={11} />
                                    </a>
                                  </div>
                                </td>
                                <td className="is-num">{formatNum(p?.sessions)}</td>
                                <td className="is-num">{p?.engagementRate != null ? `${normalizeRatePercent(p.engagementRate).toFixed(0)}%` : '—'}</td>
                                <td className="is-num">{p?.bounceRate != null ? `${normalizeRatePercent(p.bounceRate).toFixed(0)}%` : '—'}</td>
                                <td className="is-num">{p?.avgDuration != null ? formatDurationSec(p.avgDuration) : '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : (
                  filteredCfPaths.length === 0 ? (
                    <div className="wa-empty">No matching path data recorded by Cloudflare RUM.</div>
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
                          {filteredCfPaths.slice(0, 15).map((p, idx) => {
                            const path = p?.path || '/';
                            return (
                              <tr key={`${path}-${idx}`}>
                                <td>
                                  <div className="wa-page-cell">
                                    <span className="wa-page-title">{formatPageTitle(path)}</span>
                                    <a href={path.startsWith('/') ? path : `/${path}`} target="_blank" rel="noopener noreferrer" className="wa-page-path-link">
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
                <div className="wa-card wa-card-zone">
                  <div className="wa-card-header">
                    <div
                      className="wa-card-title-group"
                      data-wa-tip-title="Zone Edge Health"
                      data-wa-tip="Behind-the-scenes health of your website on Cloudflare — speed, caching, security blocks, and errors."
                    >
                      <h2 className="wa-card-title">
                        Zone Edge Health
                      </h2>
                      <span className="wa-card-subtitle">
                        {cfZone?.windowDays ? `Cloudflare HTTP · last ${cfZone.windowDays}d` : 'Cloudflare HTTP edge metrics'}
                      </span>
                    </div>
                    <span className="wa-source-chip is-cf">Edge</span>
                  </div>

                  {cfZone ? (
                    <>
                      <div className="wa-zone-grid">
                        <div
                          className="wa-zone-stat is-iris"
                          data-wa-tip-title="Total Requests"
                          data-wa-tip="Every file request Cloudflare handled for your site — pages, images, styles, and scripts combined."
                        >
                          <span className="wa-zone-label">Total Requests</span>
                          <span className="wa-zone-value">{formatNum(cfZone.requests)}</span>
                        </div>
                        <div
                          className="wa-zone-stat is-peach"
                          data-wa-tip-title="Cache Hit Ratio"
                          data-wa-tip="Percent of files served straight from Cloudflare's fast memory without asking your main server. Higher is faster."
                        >
                          <span className="wa-zone-label">Cache Hit Ratio</span>
                          <span className="wa-zone-value">{normalizeRatePercent(cfZone.cacheHitRatio).toFixed(1)}%</span>
                        </div>
                        <div
                          className="wa-zone-stat is-sky"
                          data-wa-tip-title="Bandwidth"
                          data-wa-tip="Total amount of data (images, pages, code) downloaded by visitors and bots."
                        >
                          <span className="wa-zone-label">Bandwidth</span>
                          <span className="wa-zone-value">{formatBytes(cfZone.bytes)}</span>
                        </div>
                        <div
                          className="wa-zone-stat is-mint"
                          data-wa-tip-title="Cached Data Saved"
                          data-wa-tip="Data delivered straight from Cloudflare's cache so your main server didn't have to send it."
                        >
                          <span className="wa-zone-label">Cached Data Saved</span>
                          <span className="wa-zone-value">{formatBytes(cfZone.cachedBytes || 0)}</span>
                        </div>
                        <div
                          className="wa-zone-stat is-orchid"
                          data-wa-tip-title="HTTPS Traffic"
                          data-wa-tip="Percent of requests protected by secure, encrypted HTTPS connections. Close to 100% is ideal."
                        >
                          <span className="wa-zone-label">HTTPS Traffic</span>
                          <span className="wa-zone-value">{normalizeRatePercent(cfZone.httpsRatio || 0).toFixed(1)}%</span>
                        </div>
                        <div
                          className="wa-zone-stat is-amber"
                          data-wa-tip-title="Threats Blocked"
                          data-wa-tip="Suspicious bots, scrapers, or attack attempts automatically stopped by Cloudflare."
                        >
                          <span className="wa-zone-label">Threats Blocked</span>
                          <span className={`wa-zone-value ${Number(cfZone.threats) > 0 ? 'is-warn' : ''}`}>
                            {formatNum(cfZone.threats || 0)}
                          </span>
                        </div>
                        <div
                          className="wa-zone-stat is-amber"
                          data-wa-tip-title="4xx Client Errors"
                          data-wa-tip="Requests that failed on the visitor's side — most often missing pages (404 broken links)."
                        >
                          <span className="wa-zone-label">4xx Client Errors</span>
                          <span className={`wa-zone-value ${Number(cfZone.status4xx) > 0 ? 'is-warn' : ''}`}>
                            {formatNum(cfZone.status4xx)}
                          </span>
                        </div>
                        <div
                          className="wa-zone-stat is-rose"
                          data-wa-tip-title="5xx Server Errors"
                          data-wa-tip="Requests where your server ran into an error or couldn't reply. You want this as close to 0 as possible."
                        >
                          <span className="wa-zone-label">5xx Server Errors</span>
                          <span className={`wa-zone-value ${Number(cfZone.status5xx) > 0 ? 'is-danger' : ''}`}>
                            {formatNum(cfZone.status5xx)}
                          </span>
                        </div>
                      </div>

                      <ZoneDailySparkline daily={cfZone.daily} />

                      {Array.isArray(cfZone.statusCodes) && cfZone.statusCodes.length > 0 && (
                        <div className="wa-status-codes">
                          <div className="wa-subhead">Top HTTP Status Codes</div>
                          <div className="wa-status-pills">
                            {cfZone.statusCodes.slice(0, 8).map((st) => {
                              const cls = st.code >= 500 ? 'is-5xx' : st.code >= 400 ? 'is-4xx' : st.code >= 300 ? 'is-3xx' : 'is-2xx';
                              return (
                                <span key={st.code} className={`wa-status-pill ${cls}`}>
                                  <strong>{st.code}</strong> {formatNum(st.count)}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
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

          {/* Devices, Browsers & Operating Systems */}
          {(ga4Ok || cfOk) && (
            <div className={(ga4Browsers.length > 0 || cfBrowsers.length > 0 || ga4Os.length > 0 || cfOs.length > 0) ? 'wa-grid-3' : 'wa-grid-2'}>
              <div className="wa-card wa-card-devices">
                <div className="wa-card-header">
                  <div
                    className="wa-card-title-group"
                    data-wa-tip-title="Devices"
                    data-wa-tip="Shows whether buyers are browsing on phones, desktop computers, or tablets so you know where to focus design."
                  >
                    <h2 className="wa-card-title">
                      Devices
                    </h2>
                    <span className="wa-card-subtitle">
                      {effectiveDevicesSource === 'ga4' ? 'Sessions by category' : 'RUM visits by device'}
                    </span>
                  </div>
                  {ga4Ok && cfOk && (
                    <div
                      ref={devicesTrackRef}
                      data-slider={devicesSliderReady ? 'ready' : 'static'}
                      className="wa-mini-tabs wa-spring-track"
                    >
                      <button type="button" className={`wa-mini-tab ${effectiveDevicesSource === 'ga4' ? 'active' : ''}`} onClick={() => setDevicesSource('ga4')}>
                        GA4
                      </button>
                      <button type="button" className={`wa-mini-tab ${effectiveDevicesSource === 'cf' ? 'active' : ''}`} onClick={() => setDevicesSource('cf')}>
                        CF
                      </button>
                    </div>
                  )}
                </div>

                {deviceRows.length === 0 || totalDeviceVal === 0 ? (
                  <div className="wa-empty">No device breakdown recorded.</div>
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

              {(ga4Browsers.length > 0 || cfBrowsers.length > 0) && (
                <div className="wa-card wa-card-browsers">
                  <div className="wa-card-header">
                    <div
                      className="wa-card-title-group"
                      data-wa-tip-title="Browsers"
                      data-wa-tip="Which web browsers (Chrome, Safari, Edge, etc.) visitors use to open your website. Defaults to exact unsampled GA4 counts."
                    >
                      <h2 className="wa-card-title">
                        Browsers
                      </h2>
                      <span className="wa-card-subtitle">
                        {effectiveBrowsersSource === 'ga4'
                          ? 'Exact unsampled sessions'
                          : isCfHeavilySampled
                            ? `CF RUM page loads (${Math.round(Number(cfMeta.maxSampleInterval))}× sampled)`
                            : 'CF RUM page loads & visits'}
                      </span>
                    </div>
                    {ga4Browsers.length > 0 && cfBrowsers.length > 0 ? (
                      <div
                        ref={browsersTrackRef}
                        data-slider={browsersSliderReady ? 'ready' : 'static'}
                        className="wa-mini-tabs wa-spring-track"
                      >
                        <button type="button" className={`wa-mini-tab ${effectiveBrowsersSource === 'ga4' ? 'active' : ''}`} onClick={() => setBrowsersSource('ga4')}>
                          GA4
                        </button>
                        <button type="button" className={`wa-mini-tab ${effectiveBrowsersSource === 'cf' ? 'active' : ''}`} onClick={() => setBrowsersSource('cf')}>
                          CF
                        </button>
                      </div>
                    ) : (
                      <span className={`wa-source-chip ${effectiveBrowsersSource === 'ga4' ? 'is-ga4' : 'is-cf'}`}>
                        {effectiveBrowsersSource === 'ga4' ? 'GA4' : 'CF'}
                      </span>
                    )}
                  </div>
                  <BarList
                    barClass="is-cf is-spectrum-warm"
                    maxItems={8}
                    items={
                      effectiveBrowsersSource === 'ga4'
                        ? ga4Browsers.map((b) => ({
                            key: `ga4-br-${b.browser}`,
                            label: b.browser,
                            value: Number(b.sessions) || 0,
                            secondary: b.users != null ? formatUsers(b.users) : null,
                          }))
                        : cfBrowsers.map((b) => ({
                            key: `cf-br-${b.browser}`,
                            label: b.browser,
                            value: Number(b.pageLoads) || 0,
                            secondary: `${formatNum(b.visits)} visits`,
                          }))
                    }
                  />
                </div>
              )}

              {(ga4Os.length > 0 || cfOs.length > 0) && (
                <div className="wa-card wa-card-os">
                  <div className="wa-card-header">
                    <div
                      className="wa-card-title-group"
                      data-wa-tip-title="Operating Systems"
                      data-wa-tip="Which phone or computer systems (Android, iOS, Windows, macOS) visitors use. Defaults to exact unsampled GA4 counts."
                    >
                      <h2 className="wa-card-title">
                        Operating Systems
                      </h2>
                      <span className="wa-card-subtitle">
                        {effectiveOsSource === 'ga4'
                          ? 'Exact unsampled sessions'
                          : isCfHeavilySampled
                            ? `CF RUM page loads (${Math.round(Number(cfMeta.maxSampleInterval))}× sampled)`
                            : 'CF RUM page loads & visits'}
                      </span>
                    </div>
                    {ga4Os.length > 0 && cfOs.length > 0 ? (
                      <div
                        ref={osTrackRef}
                        data-slider={osSliderReady ? 'ready' : 'static'}
                        className="wa-mini-tabs wa-spring-track"
                      >
                        <button type="button" className={`wa-mini-tab ${effectiveOsSource === 'ga4' ? 'active' : ''}`} onClick={() => setOsSource('ga4')}>
                          GA4
                        </button>
                        <button type="button" className={`wa-mini-tab ${effectiveOsSource === 'cf' ? 'active' : ''}`} onClick={() => setOsSource('cf')}>
                          CF
                        </button>
                      </div>
                    ) : (
                      <span className={`wa-source-chip ${effectiveOsSource === 'ga4' ? 'is-ga4' : 'is-cf'}`}>
                        {effectiveOsSource === 'ga4' ? 'GA4' : 'CF'}
                      </span>
                    )}
                  </div>
                  <BarList
                    barClass="is-geo is-spectrum"
                    maxItems={8}
                    items={
                      effectiveOsSource === 'ga4'
                        ? ga4Os.map((o) => ({
                            key: `ga4-os-${o.os}`,
                            label: o.os,
                            value: Number(o.sessions) || 0,
                            secondary: o.users != null ? formatUsers(o.users) : null,
                          }))
                        : cfOs.map((o) => ({
                            key: `cf-os-${o.os}`,
                            label: o.os,
                            value: Number(o.pageLoads) || 0,
                            secondary: `${formatNum(o.visits)} visits`,
                          }))
                    }
                  />
                </div>
              )}

              {!cfOk && ga4Ok && (
                <div className="wa-card">
                  <div className="wa-card-header">
                    <div
                      className="wa-card-title-group"
                      data-wa-tip-title="All Conversion Events"
                      data-wa-tip="Full count of every tracked buyer action (views, cart adds, WhatsApp clicks, sign-ups, and purchases)."
                    >
                      <h2 className="wa-card-title">All Conversion Events</h2>
                      <span className="wa-card-subtitle">Full event breakdown</span>
                    </div>
                    <span className="wa-source-chip is-ga4">GA4</span>
                  </div>
                  <BarList barClass="is-event" emptyText="No conversion events recorded yet." items={orderedEvents} maxItems={12} />
                </div>
              )}
            </div>
          )}
        </>
      )}

      {hoverTip && (
        <div
          className={`wa-hover-tip ${hoverTip.placeBelow ? 'is-below' : 'is-above'}`}
          role="tooltip"
          style={{
            left: `${hoverTip.left}px`,
            top: `${hoverTip.top}px`,
            width: `${hoverTip.width}px`,
          }}
        >
          {hoverTip.title && <div className="wa-hover-tip-title">{hoverTip.title}</div>}
          <div className="wa-hover-tip-text">{hoverTip.text}</div>
        </div>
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
        if (sub === 'interactions' || sub === 'buyers' || sub === 'activity') return 'interactions';
        if (sub === 'traffic' || sub === 'web' || sub === 'website' || sub === 'analytics') return 'traffic';
      } catch {
        // ignore
      }
    }
    return 'traffic';
  });
  const { trackRef: modeTrackRef, sliderReady: modeSliderReady } = useSegmentedSlider(viewMode);

  const handleSwitchView = (mode) => {
    setViewMode(mode);
    setSearchQuery('');
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        if (mode === 'interactions') {
          url.searchParams.set('subtab', 'interactions');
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
  const { trackRef: displayTrackRef, sliderReady: displaySliderReady } = useSegmentedSlider(displayMode, viewMode);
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
      <div className="buyer-activity-header is-wa-header" style={{ marginBottom: 'var(--admin-space-4, 16px)' }}>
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

        <div className="wa-header-actions">
          <div
            ref={modeTrackRef}
            data-slider={modeSliderReady ? 'ready' : 'static'}
            className="wa-mode-switcher wa-spring-track"
            role="tablist"
            aria-label="Analytics view mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'traffic'}
              className={`wa-mode-btn ${viewMode === 'traffic' ? 'active' : ''}`}
              onClick={() => handleSwitchView('traffic')}
            >
              <Globe size={15} />
              <span>Website Traffic &amp; AI</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'interactions'}
              className={`wa-mode-btn ${viewMode === 'interactions' ? 'active' : ''}`}
              onClick={() => handleSwitchView('interactions')}
            >
              <Activity size={15} />
              <span>Buyer Interactions</span>
            </button>
          </div>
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
              <div
                ref={displayTrackRef}
                data-slider={displaySliderReady ? 'ready' : 'static'}
                className="buyer-view-mode-toggle wa-spring-track"
              >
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

                <button
                  type="button"
                  className="buyer-toolbar-refresh-btn"
                  onClick={() => {
                    if (loadAdminData) loadAdminData();
                  }}
                  title="Refresh Buyer Activity"
                  aria-label="Refresh Buyer Activity"
                >
                  <RefreshCw size={14} className={loading ? 'spin' : ''} />
                  <span>Refresh</span>
                </button>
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
