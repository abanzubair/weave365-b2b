const FIRST_TOUCH_KEY = 'weave_first_touch_attribution';
const LEGACY_LAST_TOUCH_KEY = 'weave_last_touch_attribution';
const normHost = (h) => String(h || '').toLowerCase().replace(/^www\./, '');

export function getStoredAttribution() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(FIRST_TOUCH_KEY) || localStorage.getItem(LEGACY_LAST_TOUCH_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function captureFirstTouchAttribution() {
  if (typeof window === 'undefined') return null;
  try {
    const pathname = window.location.pathname || '/';
    const host = normHost(window.location.hostname);
    if (pathname.toLowerCase().startsWith('/admin') || host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) return null;
    if (localStorage.getItem(FIRST_TOUCH_KEY)) return null;

    const params = new URLSearchParams(window.location.search || '');
    let referrer = null;
    if (document.referrer) {
      try {
        const refHost = normHost(new URL(document.referrer).hostname);
        if (refHost && refHost !== host && refHost !== 'localhost' && refHost !== '127.0.0.1') referrer = document.referrer;
      } catch {}
    }

    const record = { utm_source: params.get('utm_source') || null, utm_medium: params.get('utm_medium') || null, utm_campaign: params.get('utm_campaign') || null, referrer, landing_page: pathname, captured_at: new Date().toISOString() };
    localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(record));
    return record;
  } catch {
    return null;
  }
}
