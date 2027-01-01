/**
 * @file acquisitionResolver.js
 * Resolves and formats stored marketing acquisition attribution for a buyer profile.
 *
 * Supports:
 * 1. Slim first-touch shape: { utm_source, utm_medium, utm_campaign, referrer, landing_page, captured_at }
 * 2. Backfilled shape:       { source_category, source_name, referrer, landing_page, city, captured_at, backfilled_from_site_analytics }
 * 3. Legacy stored shape:    { category, name, brand, type, landing_path, referrer, inferred_intent, timestamp }
 */

const AI_MATCHERS = [
  ['chatgpt', 'ChatGPT'],
  ['chat.openai', 'ChatGPT'],
  ['openai', 'ChatGPT'],
  ['perplexity', 'Perplexity AI'],
  ['claude', 'Claude AI'],
  ['anthropic', 'Claude AI'],
  ['gemini', 'Google Gemini'],
  ['copilot', 'Microsoft Copilot'],
  ['deepseek', 'DeepSeek'],
  ['grok', 'Grok'],
  ['x.ai', 'Grok'],
  ['meta.ai', 'Meta AI'],
];

const SEARCH_MATCHERS = [
  ['google', 'Google Search'],
  ['bing', 'Bing Search'],
  ['duckduckgo', 'DuckDuckGo'],
  ['yahoo', 'Yahoo Search'],
  ['ecosia', 'Ecosia'],
  ['brave', 'Brave Search'],
  ['yandex', 'Yandex'],
  ['baidu', 'Baidu'],
  ['startpage', 'Startpage'],
];

const SOCIAL_MATCHERS = [
  ['instagram', 'Instagram'],
  ['ig.me', 'Instagram'],
  ['facebook', 'Facebook'],
  ['fb.com', 'Facebook'],
  ['whatsapp', 'WhatsApp'],
  ['wa.me', 'WhatsApp'],
  ['youtube', 'YouTube'],
  ['youtu.be', 'YouTube'],
  ['tiktok', 'TikTok'],
  ['pinterest', 'Pinterest'],
  ['reddit', 'Reddit'],
  ['linkedin', 'LinkedIn'],
  ['twitter', 'X (Twitter)'],
  ['t.co', 'X (Twitter)'],
  ['x.com', 'X (Twitter)'],
  ['threads.net', 'Threads'],
  ['telegram', 'Telegram'],
];

function extractHost(urlOrDomain) {
  if (!urlOrDomain || typeof urlOrDomain !== 'string') return '';
  const trimmed = urlOrDomain.trim();
  if (!trimmed) return '';
  try {
    const withProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    return new URL(withProtocol).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return trimmed.toLowerCase().replace(/^www\./, '');
  }
}

function titleCase(value) {
  return String(value || '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function classifySignal(rawValue) {
  const value = String(rawValue || '').toLowerCase().trim();
  if (!value) return null;

  for (const [needle, label] of AI_MATCHERS) {
    if (value.includes(needle)) return { type: 'ai', cleanName: label };
  }
  for (const [needle, label] of SEARCH_MATCHERS) {
    if (value.includes(needle)) return { type: 'search', cleanName: label };
  }
  for (const [needle, label] of SOCIAL_MATCHERS) {
    if (needle === 't.co' || needle === 'x.com' || needle === 'fb.com' || needle === 'ig.me' || needle === 'wa.me') {
      if (value === needle || value.endsWith(`.${needle}`) || value.includes(`/${needle}`)) {
        return { type: 'social', cleanName: label };
      }
      continue;
    }
    if (value.includes(needle)) return { type: 'social', cleanName: label };
  }

  return null;
}

function inferTypeFromCategory(category) {
  const lower = String(category || '').toLowerCase();
  if (lower.includes('ai')) return 'ai';
  if (lower.includes('search')) return 'search';
  if (lower.includes('social')) return 'social';
  if (lower.includes('referral') || lower.includes('campaign')) return 'referral';
  return 'direct';
}

function getPresentation(type) {
  switch (type) {
    case 'ai':
      return { icon: '🤖', badgeClass: 'badge-attr-ai' };
    case 'search':
      return { icon: '🔍', badgeClass: 'badge-attr-search' };
    case 'social':
      return { icon: '📱', badgeClass: 'badge-attr-social' };
    case 'referral':
      return { icon: '🌐', badgeClass: 'badge-attr-referral' };
    default:
      return { icon: '🧭', badgeClass: 'badge-attr-direct' };
  }
}

function buildNarrative(type, cleanName, landingPath, utmCampaign, isFallback) {
  if (isFallback) {
    return 'Registered directly or via existing user account';
  }
  const campaignSuffix = utmCampaign ? ` (${utmCampaign})` : '';
  if (type === 'ai') return `Referred by ${cleanName}${campaignSuffix} · Landed on ${landingPath}`;
  if (type === 'search') return `Found via ${cleanName}${campaignSuffix} · Landed on ${landingPath}`;
  if (type === 'social') return `Arrived via ${cleanName}${campaignSuffix} · Landed on ${landingPath}`;
  if (type === 'referral') return `Referred by ${cleanName}${campaignSuffix} · Landed on ${landingPath}`;
  if (landingPath !== '/') return `Direct arrival on ${landingPath}`;
  return 'Direct arrival on homepage';
}

function formatNormalized({
  type = 'direct',
  cleanName = 'Direct Visit',
  landingPath = '/',
  narrative = '',
  referrer = null,
  timestamp = null,
  utmCampaign = null,
  isFallback = false,
}) {
  const { icon, badgeClass } = getPresentation(type);
  const safePath = landingPath || '/';
  const finalName =
    cleanName === 'Dark App Link (Referrer Stripped)' || cleanName.includes('Dark App Link')
      ? 'Referrer Stripped'
      : cleanName;
  const finalNarrative =
    narrative && !narrative.includes('Direct visit to /')
      ? narrative
      : buildNarrative(type, finalName, safePath, utmCampaign, isFallback);

  return {
    type,
    icon,
    badgeClass,
    cleanName: finalName,
    landingPath: safePath,
    narrative: finalNarrative,
    tooltip: `${finalName} → ${safePath}\n${finalNarrative}${referrer ? `\nReferrer: ${referrer}` : ''}`,
    referrer: referrer || null,
    timestamp: timestamp || null,
  };
}

/**
 * Resolves the stored acquisition attribution for a buyer profile.
 * Extra arguments (legacy siteAnalyticsList) are safely ignored.
 *
 * @param {Object} profile - Buyer profile record from profiles table
 * @returns {Object|null} Normalized acquisition attribution record
 */
export function resolveBuyerAcquisition(profile) {
  if (!profile) return null;

  let raw =
    profile.acquisition ||
    profile.user_metadata?.acquisition ||
    profile.user_metadata?.buyer_profile?.acquisition;

  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length === 0) {
    return formatNormalized({
      type: 'direct',
      cleanName: 'Direct / Existing Account',
      landingPath: '/',
      isFallback: true,
    });
  }

  const referrer = raw.referrer || null;
  const refHost = extractHost(referrer);
  const landingPath = raw.landing_path || raw.landing_page || '/';
  const timestamp = raw.captured_at || raw.timestamp || null;
  const utmSource = raw.utm_source || null;
  const utmMedium = raw.utm_medium || null;
  const utmCampaign = raw.utm_campaign || null;

  // Legacy stored shape or backfilled site_analytics shape
  const storedName = raw.name || raw.source_name || raw.brand || '';
  const storedCategory = raw.category || raw.source_category || '';
  const hasStoredClassification = Boolean(storedName || storedCategory || raw.type);

  if (hasStoredClassification && !utmSource) {
    const inferredMatch =
      classifySignal(storedName) || (refHost ? classifySignal(refHost) : null);
    const type =
      raw.type ||
      inferredMatch?.type ||
      inferTypeFromCategory(storedCategory);
    const cleanName = storedName || inferredMatch?.cleanName || 'Direct Visit';

    return formatNormalized({
      type,
      cleanName,
      landingPath,
      narrative: raw.inferred_intent || '',
      referrer,
      timestamp,
      utmCampaign,
    });
  }

  // Slim first-touch shape: utm_source / utm_medium / utm_campaign / referrer
  if (utmSource) {
    const matched = classifySignal(utmSource) || (refHost ? classifySignal(refHost) : null);
    const type = matched?.type || (utmMedium === 'organic' ? 'search' : 'referral');
    const cleanName = matched?.cleanName || titleCase(utmSource);
    return formatNormalized({
      type,
      cleanName,
      landingPath,
      referrer,
      timestamp,
      utmCampaign,
    });
  }

  if (refHost) {
    const matched = classifySignal(refHost);
    return formatNormalized({
      type: matched?.type || 'referral',
      cleanName: matched?.cleanName || refHost,
      landingPath,
      referrer,
      timestamp,
      utmCampaign,
    });
  }

  return formatNormalized({
    type: 'direct',
    cleanName: landingPath !== '/' ? 'Direct Link' : 'Direct Visit',
    landingPath,
    referrer,
    timestamp,
    utmCampaign,
  });
}
