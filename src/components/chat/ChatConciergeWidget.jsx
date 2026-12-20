'use client';

import { useState, useRef, useEffect, useCallback, useMemo, useId } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowLeft, ArrowRight, ArrowUp, MessageCircle, X } from '../icons.jsx';
import { WhatsappIcon } from '../WhatsappIcon.jsx';
import { storeConfig } from '../../config.js';
import { useStorefront } from '../../store/useStorefront.js';
import { useCountryCurrency } from '../../store/useCountryCurrency.js';
import { DEFAULT_BASELINE_RATES } from '../../constants/currencyRates.js';
import {
  QUICK_TAPS,
  QUICK_TAP_REPLIES,
  WHATSAPP_HANDOFF_BASE_URL,
  buildWhatsAppHandoffUrl,
} from '../../data/chatbotKnowledgeBase.js';
import { ChatMessageList } from './ChatMessageList.jsx';
import { ChatImageUpload } from './ChatImageUpload.jsx';
import { trackWhatsAppClick } from '../../utils/analytics.js';

const SESSION_AUTO_SHOWN_KEY = 'w365_chat_auto_shown';
const SESSION_ID_KEY = 'w365_chat_session_id';
const DISMISS_UNTIL_KEY = 'w365_chat_dismissed_until';
const DISMISS_DURATION_MS = 3 * 60 * 60 * 1000; // 3 hours

const NON_PRODUCT_TWO_SEG_PREFIXES = new Set([
  'blog',
  'order-tracking',
  'partner',
  's',
  'store',
  'admin',
  'api',
  'signup',
  'login',
  'register',
  'checkout',
  'account',
  'catalogue',
  'wholesale',
  'wholesale-catalogue',
  'new-arrivals',
  'hi',
]);

const SUPPRESSED_ROUTE_PREFIXES = [
  '/admin',
  '/s/',
  '/signup',
  '/login',
  '/register',
  '/checkout',
];

function isSuppressedAutoOpenRoute(pathname) {
  if (!pathname) return false;
  if (pathname === '/s') return true;
  return SUPPRESSED_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );
}

function isProductDetailPath(pathname) {
  if (!pathname || typeof pathname !== 'string') return false;
  const clean = pathname.split('?')[0].replace(/\/+$/, '');
  const match = clean.match(/^\/([^/]+)\/([^/]+)$/);
  if (!match) return false;
  const firstSegment = match[1].toLowerCase();
  return !NON_PRODUCT_TWO_SEG_PREFIXES.has(firstSegment);
}

function getOrCreateSessionId() {
  try {
    const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const nextId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `w365_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(SESSION_ID_KEY, nextId);
    return nextId;
  } catch {
    return `w365_${Date.now().toString(36)}`;
  }
}

function hasSessionAutoShown() {
  try {
    return window.sessionStorage.getItem(SESSION_AUTO_SHOWN_KEY) === '1';
  } catch {
    return false;
  }
}

function markSessionAutoShown() {
  try {
    window.sessionStorage.setItem(SESSION_AUTO_SHOWN_KEY, '1');
  } catch {
    // Ignore storage restriction errors
  }
}

function isDismissedWithinCooldown() {
  try {
    const raw = window.localStorage.getItem(DISMISS_UNTIL_KEY);
    if (!raw) return false;
    const until = Number(raw);
    if (!Number.isFinite(until)) return false;
    if (Date.now() < until) return true;
    window.localStorage.removeItem(DISMISS_UNTIL_KEY);
    return false;
  } catch {
    return false;
  }
}

function markDismissedCooldown() {
  try {
    window.localStorage.setItem(DISMISS_UNTIL_KEY, String(Date.now() + DISMISS_DURATION_MS));
  } catch {
    // Ignore storage restriction errors
  }
}

function resetPopupCooldownOnReload() {
  try {
    const navEntries = window.performance?.getEntriesByType?.('navigation');
    if (Array.isArray(navEntries) && navEntries[0]?.type === 'reload') {
      window.localStorage.removeItem(DISMISS_UNTIL_KEY);
      window.sessionStorage.removeItem(SESSION_AUTO_SHOWN_KEY);
    }
  } catch {
    // Ignore storage/performance errors
  }
}

function buildStoreWhatsAppUrl(question = '', pagePath = '/', reason = '') {
  const built = buildWhatsAppHandoffUrl(question, pagePath, reason);
  const rawPhone = String(storeConfig?.whatsapp || storeConfig?.phone || '').replace(/\D/g, '');
  if (!rawPhone) return built;
  const normalizedPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
  const storeBase = `https://wa.me/${normalizedPhone}`;
  if (storeBase === WHATSAPP_HANDOFF_BASE_URL) return built;
  return built.replace(WHATSAPP_HANDOFF_BASE_URL, storeBase);
}

const CHAT_WIDGET_STYLES = `
/* ── Weave 365 AI Sourcing Concierge Widget ── */
.wc-root {
  position: fixed;
  bottom: calc(24px + env(safe-area-inset-bottom, 0px) + var(--wc-vv-bottom, 0px));
  right: calc(24px + env(safe-area-inset-right, 0px));
  z-index: 9990;
  font-family: var(--font-body, 'Manrope', system-ui, sans-serif);
  color: var(--ink);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  transition: opacity 0.25s ease, transform 0.25s ease, visibility 0.25s ease;
}

.wc-root.wc-hidden-on-hero,
.wc-root.wc-hidden-on-footer {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transform: translateY(14px);
}

.wc-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* Focus indicators (>= 3:1 contrast with offset). */
.wc-root :where(button, a, input):focus-visible {
  outline: 2px solid var(--teal-600);
  outline-offset: 2px;
}

/* Floating Trigger Button */
.wc-trigger {
  position: relative;
  z-index: 1;
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  min-width: 44px;
  min-height: 44px;
  border-radius: 50%;
  border: none;
  padding: 0;
  color: var(--green-600);
  cursor: pointer;
  --color-1: var(--neutral-0);
  --color-2: var(--green-50);
  --color-3: var(--emerald-100);
  --color-4: var(--teal-100);
  --color-5: var(--blue-50);
  --border-angle: 200deg;
  --border-color-1: rgba(22, 163, 74, 0.35);
  --border-color-2: rgba(13, 148, 136, 0.14);
  background: radial-gradient(
    var(--spread-x) var(--spread-y) at var(--pos-x) var(--pos-y),
    var(--color-1) var(--stop-1),
    var(--color-2) var(--stop-2),
    var(--color-3) var(--stop-3),
    var(--color-4) var(--stop-4),
    var(--color-5) var(--stop-5)
  );
  box-shadow:
    0 10px 26px rgba(18, 140, 126, 0.16),
    0 2px 6px rgba(15, 23, 42, 0.08);
  transition: transform 150ms ease-out, box-shadow 150ms ease-out;
}

@media (prefers-reduced-motion: no-preference) {
  .wc-trigger {
    transition:
      --pos-x 0.5s,
      --pos-y 0.5s,
      --spread-x 0.5s,
      --spread-y 0.5s,
      --color-1 0.5s,
      --color-2 0.5s,
      --color-3 0.5s,
      --color-4 0.5s,
      --color-5 0.5s,
      --border-angle 0.5s,
      --border-color-1 0.5s,
      --border-color-2 0.5s,
      --stop-1 0.5s,
      --stop-2 0.5s,
      --stop-3 0.5s,
      --stop-4 0.5s,
      --stop-5 0.5s,
      transform 150ms ease-out,
      box-shadow 150ms ease-out;
  }
}

.wc-trigger::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1.5px;
  background: linear-gradient(
    var(--border-angle),
    var(--border-color-1),
    var(--border-color-2)
  );
  -webkit-mask: linear-gradient(var(--neutral-0) 0 0) content-box, linear-gradient(var(--neutral-0) 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(var(--neutral-0) 0 0) content-box, linear-gradient(var(--neutral-0) 0 0);
  mask-composite: exclude;
  pointer-events: none;
}

.wc-trigger:hover,
.wc-trigger:active {
  --pos-x: 0%;
  --pos-y: 95.51%;
  --spread-x: 110.24%;
  --spread-y: 110.2%;
  --color-1: var(--neutral-0);
  --color-2: var(--green-200);
  --color-3: var(--emerald-100);
  --color-4: var(--blue-100);
  --color-5: var(--green-50);
  --stop-1: 0%;
  --stop-2: 10%;
  --stop-3: 35.44%;
  --stop-4: 71.34%;
  --stop-5: 90.76%;
  --border-angle: 210deg;
  --border-color-1: rgba(13, 148, 136, 0.18);
  --border-color-2: rgba(22, 163, 74, 0.55);
}

.wc-trigger:hover {
  transform: translateY(-2px);
  box-shadow:
    0 14px 30px rgba(18, 140, 126, 0.22),
    0 4px 10px rgba(15, 23, 42, 0.1);
}

.wc-trigger:active {
  transform: scale(0.96);
}

/* Proactive Mini Card Teaser (Desktop & Mobile) - Lightweight Light-Mode Sunset Border Beam */
.wc-teaser {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  width: min(268px, calc(100vw - 32px));
  background: var(--color-bg-surface);
  border: none;
  border-radius: 16px;
  padding: 12px 12px 12px 14px;
  box-shadow:
    0 14px 32px -6px rgba(15, 23, 42, 0.16),
    0 4px 12px rgba(15, 23, 42, 0.06),
    inset 0 0 0 1px rgba(15, 23, 42, 0.06);
  transform-origin: bottom right;
}

.wc-teaser > * {
  position: relative;
  z-index: 3;
}

.wc-teaser::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1.5px;
  background:
    conic-gradient(
      from var(--wc-teaser-angle),
      transparent 0%,
      transparent 54%,
      rgba(255, 255, 255, 0.15) 58%,
      rgba(224, 231, 255, 0.55) 64%,
      rgba(255, 255, 255, 0.85) 67%,
      rgba(254, 243, 199, 0.55) 70%,
      rgba(255, 255, 255, 0.15) 76%,
      transparent 80%,
      transparent 100%
    ),
    radial-gradient(ellipse 38% 100% at 12% 55%, rgba(245, 158, 11, 0.9), transparent),
    radial-gradient(ellipse 46% 80% at 68% 0%, rgba(129, 140, 248, 0.95), transparent),
    radial-gradient(ellipse 46% 80% at 74% 100%, rgba(192, 132, 252, 0.95), transparent),
    radial-gradient(ellipse 36% 100% at 96% 35%, rgba(244, 114, 182, 0.9), transparent),
    radial-gradient(ellipse 40% 90% at 38% 100%, rgba(251, 191, 36, 0.88), transparent);
  -webkit-mask:
    conic-gradient(
      from var(--wc-teaser-angle),
      transparent 0%,
      transparent 24%,
      rgba(255, 255, 255, 0.14) 32%,
      rgba(255, 255, 255, 0.45) 42%,
      white 54%,
      white 80%,
      rgba(255, 255, 255, 0.45) 88%,
      rgba(255, 255, 255, 0.14) 94%,
      transparent 98%,
      transparent 100%
    ),
    linear-gradient(var(--neutral-0) 0 0) content-box,
    linear-gradient(var(--neutral-0) 0 0);
  -webkit-mask-composite: source-in, xor;
  mask:
    conic-gradient(
      from var(--wc-teaser-angle),
      transparent 0%,
      transparent 24%,
      rgba(255, 255, 255, 0.14) 32%,
      rgba(255, 255, 255, 0.45) 42%,
      white 54%,
      white 80%,
      rgba(255, 255, 255, 0.45) 88%,
      rgba(255, 255, 255, 0.14) 94%,
      transparent 98%,
      transparent 100%
    ),
    linear-gradient(var(--neutral-0) 0 0) content-box,
    linear-gradient(var(--neutral-0) 0 0);
  mask-composite: intersect, exclude;
  filter: saturate(1.15);
  opacity: 0.92;
  pointer-events: none;
  z-index: 2;
}

.wc-teaser::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background:
    radial-gradient(ellipse 40% 95% at 12% 55%, rgba(253, 230, 138, 0.28), transparent),
    radial-gradient(ellipse 46% 75% at 70% 0%, rgba(199, 210, 254, 0.28), transparent),
    radial-gradient(ellipse 46% 75% at 74% 100%, rgba(221, 214, 254, 0.25), transparent),
    radial-gradient(ellipse 36% 95% at 96% 35%, rgba(251, 207, 232, 0.26), transparent);
  -webkit-mask-image: conic-gradient(
    from var(--wc-teaser-angle),
    transparent 0%,
    transparent 24%,
    rgba(255, 255, 255, 0.14) 34%,
    rgba(255, 255, 255, 0.45) 44%,
    white 54%,
    white 80%,
    rgba(255, 255, 255, 0.45) 88%,
    rgba(255, 255, 255, 0.14) 94%,
    transparent 98%,
    transparent 100%
  );
  mask-image: conic-gradient(
    from var(--wc-teaser-angle),
    transparent 0%,
    transparent 24%,
    rgba(255, 255, 255, 0.14) 34%,
    rgba(255, 255, 255, 0.45) 44%,
    white 54%,
    white 80%,
    rgba(255, 255, 255, 0.45) 88%,
    rgba(255, 255, 255, 0.14) 94%,
    transparent 98%,
    transparent 100%
  );
  pointer-events: none;
  z-index: 1;
}

.wc-teaser:hover {
  background: var(--color-bg-surface);
  box-shadow:
    0 16px 34px -6px rgba(15, 23, 42, 0.18),
    0 6px 14px rgba(15, 23, 42, 0.08),
    inset 0 0 0 1px rgba(15, 23, 42, 0.08);
}

@keyframes wc-teaser-beam-spin {
  to {
    --wc-teaser-angle: 360deg;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .wc-teaser {
    animation: wc-teaser-beam-spin 5.5s linear infinite;
  }

  .wc-teaser:hover {
    transform: translateY(-2px);
  }

  .wc-teaser {
    transition:
      opacity 180ms cubic-bezier(0.22, 1, 0.36, 1),
      transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
      width 180ms ease,
      background-color 180ms ease,
      box-shadow 180ms ease;
    @starting-style {
      opacity: 0;
      transform: translateY(6px) scale(0.98);
    }
  }
}

@media (forced-colors: active) {
  .wc-teaser {
    border: 1px solid CanvasText;
  }

  .wc-teaser::before,
  .wc-teaser::after {
    display: none;
  }
}

.wc-teaser-open-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
  padding: 0;
  background: transparent;
  border: none;
  color: var(--slate-900);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.wc-teaser-title-row {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.wc-teaser-title {
  font-size: var(--text-sm);
  font-weight: var(--fw-bold);
  line-height: 1.25;
  letter-spacing: -0.01em;
  color: var(--slate-900);
}

.wc-teaser-subcopy {
  font-size: var(--text-sm);
  font-weight: var(--fw-small);
  line-height: 1.45;
  color: var(--slate-700);
}

.wc-teaser-open-btn .wc-ai-icon {
  color: var(--blue-600);
}

.wc-teaser-open-btn:hover .wc-teaser-title {
  color: var(--slate-900);
}

.wc-teaser-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  min-height: 24px;
  margin: -2px -2px 0 0;
  border-radius: 50%;
  border: none;
  background: transparent;
  color: var(--slate-500);
  cursor: pointer;
  padding: 0;
  flex-shrink: 0;
  transition: background-color 140ms ease, color 140ms ease;
}

.wc-teaser-close-btn:hover {
  background: var(--slate-100);
  color: var(--slate-900);
}

@media (min-width: 769px) {
  .wc-teaser {
    width: 280px;
    padding: 13px 13px 13px 15px;
    gap: 10px;
  }
}

@keyframes wcPanelEnter {
  from {
    opacity: 0;
    transform: translate3d(0, 8px, 0) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
  }
}

/* Non-modal Dialog Panel */
.wc-panel {
  position: relative;
  z-index: 1;
  isolation: isolate;
  width: min(304px, calc(100vw - 32px));
  max-block-size: min(560px, calc(100dvh - 104px - env(safe-area-inset-bottom, 0px)));
  background: var(--color-bg-surface);
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  box-shadow:
    0 20px 44px -10px rgba(15, 23, 42, 0.16),
    0 6px 16px -4px rgba(15, 23, 42, 0.07);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform-origin: bottom right;
  will-change: opacity, transform;
  animation: wcPanelEnter 200ms cubic-bezier(0.22, 1, 0.36, 1) both;
  transition: width 180ms ease;
}

.wc-panel > * {
  position: relative;
  z-index: 2;
}

/* Subtle cool emerald-slate top highlight — clean, neutral, no amber/ivory */
.wc-panel::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: radial-gradient(ellipse 85% 36% at 50% 0%, rgba(15, 118, 110, 0.045), transparent);
  pointer-events: none;
  z-index: 1;
}

.wc-panel::after {
  content: none;
}

@media (forced-colors: active) {
  .wc-panel {
    border: 1px solid CanvasText;
  }

  .wc-panel::before {
    display: none;
  }
}

.wc-panel-expanded {
  width: min(356px, calc(100vw - 28px));
}

/* Panel Header */
.wc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 12px 12px 16px;
  background: transparent;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  flex-shrink: 0;
}

.wc-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.wc-back-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  min-height: 26px;
  padding: 0;
  border: none;
  border-radius: var(--radius-btn);
  background: transparent;
  color: var(--slate-500);
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.wc-back-btn:hover {
  background: var(--slate-100);
  color: var(--slate-900);
}

.wc-ai-icon {
  color: var(--teal-600);
  flex-shrink: 0;
}

.wc-desk-label {
  margin: 0;
  font-family: inherit;
  font-size: var(--text-base);
  font-weight: var(--fw-semibold);
  line-height: 1.3;
  color: var(--slate-900);
  letter-spacing: -0.02em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.wc-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  min-height: 28px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: var(--slate-500);
  cursor: pointer;
  padding: 0;
  flex-shrink: 0;
  transition: background-color 140ms ease, color 140ms ease;
}

.wc-close-btn:hover {
  background: var(--slate-100);
  color: var(--slate-900);
}

/* Body Container */
.wc-body {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

/* Initial Concierge View */
.wc-home {
  padding: 8px 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.wc-headline {
  margin: 0;
  font-family: inherit;
  font-size: var(--text-base);
  font-weight: var(--fw-semibold);
  line-height: 1.3;
  text-wrap: balance;
  color: var(--slate-900);
  letter-spacing: -0.02em;
}

.wc-pdp-subcopy {
  margin: 2px 8px 4px;
  font-size: var(--text-xs);
  font-weight: var(--fw-small);
  line-height: 1.4;
  color: var(--slate-500);
}

.wc-quick-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.wc-quick-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-block-size: 38px;
  padding: 9px 12px;
  border-radius: var(--radius-btn);
  border: none;
  background: transparent;
  color: var(--slate-800);
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: var(--fw-small);
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.wc-chat-empty {
  padding: 18px 16px 8px;
  font-size: var(--text-sm);
  font-weight: var(--fw-small);
  line-height: 1.5;
  color: var(--slate-600);
  text-wrap: pretty;
}

.wc-quick-btn:hover {
  background: rgba(15, 118, 110, 0.06);
  color: var(--slate-900);
}

.wc-quick-btn:active {
  background: rgba(15, 118, 110, 0.11);
}

.wc-quick-btn-arrow {
  color: var(--slate-500);
  flex-shrink: 0;
  transition: transform 140ms ease, color 140ms ease;
}

.wc-quick-btn:hover .wc-quick-btn-arrow {
  color: var(--teal-600);
  transform: translateX(3px);
}

/* Chat Thread */
.wc-chat-thread-wrap {
  padding: 14px 14px 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.wc-chat-log {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.wc-msg-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.wc-msg-row-user {
  align-items: flex-end;
}

.wc-msg-row-assistant {
  align-items: flex-start;
}

.wc-msg-bubble {
  max-width: 90%;
  border-radius: 14px;
  padding: 9px 12px;
  font-size: var(--text-sm);
  font-weight: var(--fw-small);
  line-height: 1.48;
  word-break: break-word;
}

.wc-msg-user {
  background: var(--blue-50);
  color: var(--slate-900);
  border-bottom-right-radius: 4px;
}

.wc-msg-assistant {
  background: var(--slate-100);
  color: var(--slate-900);
  border: none;
  border-bottom-left-radius: 4px;
}

.wc-msg-image {
  display: block;
  width: 100%;
  max-width: 180px;
  max-height: 180px;
  object-fit: cover;
  border-radius: 8px;
  margin-bottom: 6px;
}

.wc-msg-text {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.wc-msg-p {
  margin: 0;
}

.wc-msg-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

/* Product Match Cards */
.wc-products-stack {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.wc-product-link {
  display: block;
  text-decoration: none;
  color: inherit;
  border-radius: 12px;
}

.wc-product-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px 7px 7px;
  border-radius: 12px;
  background: var(--slate-50);
  border: 1px solid rgba(17, 24, 39, 0.05);
  transition: background-color 140ms ease, border-color 140ms ease;
}

.wc-product-link:hover .wc-product-card {
  background: var(--slate-100);
  border-color: rgba(17, 24, 39, 0.12);
}

.wc-product-thumb {
  display: block;
  width: 50px;
  height: auto;
  aspect-ratio: 4 / 5;
  flex-shrink: 0;
  border-radius: 8px;
  object-fit: cover;
  background: var(--slate-150);
}

.wc-product-body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.wc-product-title {
  margin: 0;
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: var(--fw-semibold);
  line-height: 1.35;
  color: var(--slate-900);
  white-space: nowrap;
  overflow: hidden;
  mask-image: linear-gradient(to right, var(--neutral-950) 84%, transparent 100%);
}

.wc-product-meta {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: var(--text-xs);
  font-weight: var(--fw-small);
  line-height: 1.3;
  color: var(--slate-600);
}

.wc-stock-in {
  color: var(--green-700);
}

.wc-stock-out {
  color: var(--red-700);
}

.wc-product-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 1px;
}

.wc-product-price {
  font-size: var(--text-sm);
  font-weight: var(--fw-semibold);
  color: var(--slate-900);
  font-variant-numeric: tabular-nums;
}

.wc-product-chevron {
  color: var(--slate-500);
  flex-shrink: 0;
  transition: transform 140ms ease, color 140ms ease;
}

.wc-product-link:hover .wc-product-chevron {
  color: var(--slate-900);
  transform: translateX(2px);
}

/* WhatsApp Handoff Card inside Thread */
.wc-handoff-card {
  width: 100%;
  background: var(--slate-50);
  border: 1px solid rgba(17, 24, 39, 0.08);
  border-radius: 12px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.wc-handoff-copy {
  font-size: var(--text-xs);
  line-height: 1.45;
  color: var(--slate-700);
  font-weight: var(--fw-small);
}

.wc-handoff-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-block-size: 36px;
  padding: 7px 12px;
  border-radius: var(--radius-btn);
  background: var(--slate-900);
  color: var(--neutral-0);
  font-size: var(--text-sm);
  font-weight: var(--fw-semibold);
  text-decoration: none;
  transition: background-color 140ms ease;
}

.wc-handoff-btn:hover {
  background: var(--slate-800);
}

/* Follow-up Chips */
.wc-followup-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.wc-followup-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-block-size: 30px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--slate-150);
  background: var(--neutral-0);
  color: var(--slate-700);
  font-family: inherit;
  font-size: var(--text-xs);
  font-weight: var(--fw-small);
  text-decoration: none;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.wc-followup-chip:hover {
  background: var(--slate-100);
  border-color: var(--slate-300);
  color: var(--slate-900);
}

.wc-followup-chip-wa {
  border-color: var(--emerald-100);
  color: var(--green-700);
  background: var(--emerald-50);
}

/* Typing Progress Indicator */
.wc-typing-row {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--slate-100);
  border: none;
  align-self: flex-start;
}

.wc-typing-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--slate-500);
  animation: wcPulse 1s ease-in-out infinite;
}

.wc-typing-dot:nth-child(2) {
  animation-delay: 0.16s;
}

.wc-typing-dot:nth-child(3) {
  animation-delay: 0.32s;
}

.wc-typing-text {
  font-size: var(--text-xs);
  font-weight: var(--fw-small);
  color: var(--slate-600);
  margin-left: 4px;
}

@keyframes wcPulse {
  0%, 80%, 100% {
    opacity: 0.3;
  }
  40% {
    opacity: 1;
  }
}

/* Inline Composer & Upload */
.wc-footer {
  border-top: none;
  background: transparent;
  padding: 4px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
}

.wc-upload-feedback {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.wc-upload-error {
  margin: 0;
  font-size: var(--text-xs);
  font-weight: var(--fw-small);
  line-height: 1.35;
  color: var(--red-800);
  background: var(--red-50);
  border: 1px solid var(--red-200);
  border-radius: 8px;
  padding: 6px 9px;
}

.wc-upload-preview {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 10px;
  background: var(--neutral-0);
  border: 1px solid var(--slate-200);
}

.wc-upload-thumb {
  width: 40px;
  height: 40px;
  border-radius: 6px;
  object-fit: cover;
  flex-shrink: 0;
}

.wc-upload-meta {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.wc-upload-name {
  font-size: var(--text-xs);
  font-weight: var(--fw-semibold);
  color: var(--slate-900);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.wc-upload-size {
  font-size: var(--text-xs);
  font-weight: var(--fw-small);
  color: var(--slate-600);
}

.wc-upload-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  min-height: 28px;
  border-radius: 6px;
  border: none;
  background: var(--slate-100);
  color: var(--slate-700);
  cursor: pointer;
  padding: 0;
}

.wc-upload-remove:hover {
  background: var(--slate-200);
  color: var(--slate-900);
}

.wc-composer-row {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--slate-100);
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 6px 6px 6px 8px;
  transition: border-color 150ms ease, background-color 150ms ease;
}

.wc-composer-row:hover {
  background: var(--slate-200);
}

.wc-composer-row:focus-within,
.wc-composer-row:has(.wc-textarea:focus-visible) {
  background: var(--neutral-0);
  border-color: var(--slate-900);
}

@media (forced-colors: active) {
  .wc-composer-row:has(.wc-textarea:focus-visible) {
    outline: 2px solid Highlight;
    outline-offset: 1px;
  }
}

.wc-textarea {
  appearance: none;
  -webkit-appearance: none;
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  height: auto;
  field-sizing: content;
  min-block-size: 24px;
  max-block-size: 112px;
  border: 0 !important;
  outline: none !important;
  box-shadow: none !important;
  border-radius: 0;
  background: transparent;
  color: var(--slate-900);
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: var(--fw-small);
  line-height: 1.45;
  overflow-wrap: anywhere;
  resize: none;
  overflow-y: auto;
  scrollbar-width: none;
  padding: 3px 2px;
  margin: 0;
}

.wc-textarea::-webkit-scrollbar {
  display: none;
}

.wc-textarea::placeholder {
  color: var(--slate-500);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.wc-attach-btn,
.wc-send-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  min-height: 30px;
  border-radius: 999px;
  border: none;
  cursor: pointer;
  padding: 0;
  flex-shrink: 0;
  align-self: flex-end;
  transition: background-color 140ms ease, color 140ms ease, transform 140ms ease;
}

.wc-attach-btn {
  background: transparent;
  color: var(--slate-600);
}

.wc-attach-btn:hover:not(:disabled) {
  background: rgba(17, 24, 39, 0.06);
  color: var(--slate-900);
}

.wc-send-btn {
  background: var(--slate-900);
  color: var(--neutral-0);
}

.wc-send-btn:hover:not(:disabled) {
  background: var(--slate-700);
}

.wc-send-btn:disabled {
  background: var(--slate-150);
  color: var(--slate-500);
  opacity: 1;
  cursor: not-allowed;
}

.wc-attach-btn:disabled {
  background: transparent;
  color: var(--slate-300);
  opacity: 1;
  cursor: not-allowed;
}

/* Primary AI Concierge CTA (Home) & Secondary WhatsApp Action */
.wc-home-cta-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
}

.wc-ai-cta,
.wc-wa-cta {
  position: relative;
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
  min-block-size: 40px;
  padding: 9px 10px;
  border-radius: 11px;
  border: none;
  color: var(--neutral-0);
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: var(--fw-bold);
  line-height: 19px;
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
  background: radial-gradient(
    var(--spread-x) var(--spread-y) at var(--pos-x) var(--pos-y),
    var(--color-1) var(--stop-1),
    var(--color-2) var(--stop-2),
    var(--color-3) var(--stop-3),
    var(--color-4) var(--stop-4),
    var(--color-5) var(--stop-5)
  );
}

@media (prefers-reduced-motion: no-preference) {
  .wc-ai-cta,
  .wc-wa-cta {
    transition:
      --pos-x 0.5s,
      --pos-y 0.5s,
      --spread-x 0.5s,
      --spread-y 0.5s,
      --color-1 0.5s,
      --color-2 0.5s,
      --color-3 0.5s,
      --color-4 0.5s,
      --color-5 0.5s,
      --border-angle 0.5s,
      --border-color-1 0.5s,
      --border-color-2 0.5s,
      --stop-1 0.5s,
      --stop-2 0.5s,
      --stop-3 0.5s,
      --stop-4 0.5s,
      --stop-5 0.5s,
      transform 150ms ease;
  }
}

.wc-ai-cta::before,
.wc-wa-cta::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  background: linear-gradient(
    var(--border-angle),
    var(--border-color-1),
    var(--border-color-2)
  );
  -webkit-mask: linear-gradient(var(--neutral-0) 0 0) content-box, linear-gradient(var(--neutral-0) 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(var(--neutral-0) 0 0) content-box, linear-gradient(var(--neutral-0) 0 0);
  mask-composite: exclude;
  pointer-events: none;
}

.wc-ai-cta {
  --color-1: var(--neutral-0);
  --color-2: var(--slate-50);
  --color-3: var(--blue-50);
  --color-4: var(--pink-100);
  --color-5: var(--indigo-50);
  --border-angle: 20deg;
  --border-color-1: rgba(99, 102, 241, 0.18);
  --border-color-2: rgba(217, 70, 239, 0.32);
  color: var(--slate-900);
}

.wc-ai-cta:hover,
.wc-ai-cta:active {
  --pos-x: 0%;
  --pos-y: 91.51%;
  --spread-x: 120.24%;
  --spread-y: 103.18%;
  --color-1: var(--pink-100);
  --color-2: var(--orange-100);
  --color-3: var(--amber-200);
  --color-4: var(--indigo-100);
  --color-5: var(--slate-50);
  --border-angle: 190deg;
  --border-color-1: rgba(244, 114, 182, 0.18);
  --border-color-2: rgba(245, 158, 11, 0.45);
  --stop-1: 0%;
  --stop-2: 8.8%;
  --stop-3: 21.44%;
  --stop-4: 71.34%;
  --stop-5: 85.76%;
  color: var(--slate-900);
}

.wc-wa-cta {
  --color-1: var(--neutral-0);
  --color-2: var(--green-50);
  --color-3: var(--emerald-100);
  --color-4: var(--teal-100);
  --color-5: var(--blue-50);
  --border-angle: 200deg;
  --border-color-1: rgba(22, 163, 74, 0.35);
  --border-color-2: rgba(13, 148, 136, 0.14);
  color: var(--slate-900);
}

.wc-wa-cta:hover,
.wc-wa-cta:active {
  --pos-x: 0%;
  --pos-y: 95.51%;
  --spread-x: 110.24%;
  --spread-y: 110.2%;
  --color-1: var(--neutral-0);
  --color-2: var(--green-200);
  --color-3: var(--emerald-100);
  --color-4: var(--blue-100);
  --color-5: var(--green-50);
  --stop-1: 0%;
  --stop-2: 10%;
  --stop-3: 35.44%;
  --stop-4: 71.34%;
  --stop-5: 90.76%;
  --border-angle: 210deg;
  --border-color-1: rgba(13, 148, 136, 0.18);
  --border-color-2: rgba(22, 163, 74, 0.55);
  color: var(--slate-900);
}

.wc-ai-cta:active,
.wc-wa-cta:active {
  transform: scale(0.99);
}

.wc-ai-cta-icon {
  color: var(--blue-600);
  flex-shrink: 0;
  stroke-width: 2.1;
}

.wc-ai-cta-icon path {
  stroke-width: 2.1;
}

.wc-wa-cta-icon {
  color: var(--green-600);
  flex-shrink: 0;
}

.wc-wa-link .wc-wa-cta-icon {
  color: var(--green-600);
}

@media (forced-colors: active) {
  .wc-ai-cta,
  .wc-wa-cta {
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }

  .wc-ai-cta::before,
  .wc-wa-cta::before {
    display: none;
  }
}

.wc-wa-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  width: 100%;
  min-block-size: 38px;
  padding: 8px 12px;
  border-radius: 11px;
  background: var(--slate-100);
  color: var(--slate-900);
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: var(--fw-semibold);
  line-height: 1.3;
  text-decoration: none;
  transition: background-color 140ms ease, color 140ms ease;
}

.wc-wa-link:hover {
  background: var(--slate-150);
  color: var(--slate-900);
}

@media (pointer: coarse) {
  .wc-close-btn,
  .wc-back-btn,
  .wc-teaser-close-btn,
  .wc-upload-remove,
  .wc-attach-btn,
  .wc-send-btn {
    min-width: 40px;
    min-height: 40px;
  }

  .wc-quick-btn,
  .wc-ai-cta,
  .wc-wa-cta,
  .wc-handoff-btn {
    min-height: 44px;
  }
}

.wc-mobile-backdrop {
  display: none;
}

@keyframes wcBackdropFade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@media (max-width: 768px) {
  .wc-mobile-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 0;
    background: rgba(15, 23, 42, 0.54);
    will-change: opacity;
    animation: wcBackdropFade 200ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .wc-root {
    bottom: calc(16px + env(safe-area-inset-bottom, 0px) + var(--wc-vv-bottom, 0px));
    right: calc(16px + env(safe-area-inset-right, 0px));
  }

  .wc-panel {
    width: min(304px, calc(100vw - 28px));
    max-block-size: min(520px, calc(var(--wc-vv-height, 100dvh) - 96px - env(safe-area-inset-bottom, 0px)));
  }

  .wc-panel-expanded {
    width: min(356px, calc(100vw - 24px));
  }

  .wc-textarea {
    font-size: var(--text-base);
  }
}

@media (prefers-reduced-motion: reduce) {
  .wc-panel,
  .wc-mobile-backdrop {
    animation: none !important;
  }
}
`;

export function ChatConciergeWidget() {
  const pathname = usePathname() || '/';
  const headingId = useId();
  const inputId = useId();

  const cartOpen = useStorefront((s) => s.cartOpen);
  const searchActive = useStorefront((s) => s.searchActive);
  const menuOpen = useStorefront((s) => s.menuOpen);
  const currentCountry = useCountryCurrency((s) => s.currentCountry);
  const exchangeRates = useCountryCurrency((s) => s.exchangeRates);

  const currencyContext = useMemo(() => {
    const code = String(currentCountry?.currency || 'INR').toUpperCase();
    if (code === 'INR') {
      return { currency: 'INR', exchangeRate: 1, markupPercent: 0 };
    }
    return {
      currency: code,
      exchangeRate: Number(exchangeRates?.[code] || DEFAULT_BASELINE_RATES[code] || 1),
      markupPercent: Number(currentCountry?.markupPercent || 0),
    };
  }, [currentCountry?.currency, currentCountry?.markupPercent, exchangeRates]);

  const [isOpen, setIsOpen] = useState(false);
  const [showTeaser, setShowTeaser] = useState(false);
  const [mode, setMode] = useState('home'); // 'home' | 'chat'
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [uploadError, setUploadError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const containerRef = useRef(null);
  const triggerButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const isOpenRef = useRef(isOpen);
  const showTeaserRef = useRef(showTeaser);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    showTeaserRef.current = showTeaser;
  }, [showTeaser]);

  const isHomePage = pathname === '/';
  const isProductPage = useMemo(() => isProductDetailPath(pathname), [pathname]);
  const isSuppressedRoute = useMemo(() => isSuppressedAutoOpenRoute(pathname), [pathname]);
  const isOverlayOpen = Boolean(cartOpen || searchActive || menuOpen);
  const [pastHeroThreshold, setPastHeroThreshold] = useState(!isHomePage);
  const [isOnFooter, setIsOnFooter] = useState(false);
  const isOnFooterRef = useRef(isOnFooter);

  useEffect(() => {
    isOnFooterRef.current = isOnFooter;
  }, [isOnFooter]);

  // Hide WhatsApp & AI popup when the site footer occupies the bottom-right launcher area
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const checkFooterOverlap = () => {
      const footerEl = document.querySelector('footer#contact');
      if (!footerEl) {
        setIsOnFooter(false);
        return;
      }
      const rect = footerEl.getBoundingClientRect();
      const onFooter = rect.top <= window.innerHeight - 96 && rect.bottom > 0;
      setIsOnFooter(onFooter);
    };

    checkFooterOverlap();
    window.addEventListener('scroll', checkFooterOverlap, { passive: true });
    window.addEventListener('resize', checkFooterOverlap, { passive: true });

    return () => {
      window.removeEventListener('scroll', checkFooterOverlap);
      window.removeEventListener('resize', checkFooterOverlap);
    };
  }, [pathname]);

  // On homepage, keep WhatsApp & AI popup hidden on hero until scrolled 20% past the hero section
  useEffect(() => {
    if (!isHomePage) {
      setPastHeroThreshold(true);
      return undefined;
    }

    const checkHeroScroll = () => {
      const heroEl = document.querySelector('.overlap-hero') || document.querySelector('.premium-hero');
      const heroHeight = heroEl ? heroEl.getBoundingClientRect().height : window.innerHeight;
      const threshold = Math.max(heroHeight, window.innerHeight) * 0.2;
      const passed = window.scrollY >= threshold;
      setPastHeroThreshold(passed);
      if (!passed && showTeaserRef.current && !isOpenRef.current) {
        setShowTeaser(false);
      }
    };

    checkHeroScroll();
    window.addEventListener('scroll', checkHeroScroll, { passive: true });
    window.addEventListener('resize', checkHeroScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', checkHeroScroll);
      window.removeEventListener('resize', checkHeroScroll);
    };
  }, [isHomePage]);

  const primaryWaUrl = useMemo(
    () => buildStoreWhatsAppUrl(inputText.trim(), pathname, inputText.trim() ? 'chat_cta' : ''),
    [inputText, pathname]
  );

  // Keep fixed chat widget above mobile onscreen keyboard via VisualViewport API
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined' || !window.visualViewport) return undefined;

    const vv = window.visualViewport;
    const syncViewport = () => {
      const bottomInset = Math.max(0, window.innerHeight - (vv.height + vv.offsetTop));
      el.style.setProperty('--wc-vv-bottom', `${Math.round(bottomInset)}px`);
      el.style.setProperty('--wc-vv-height', `${Math.round(vv.height)}px`);
    };

    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);

    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      el.style.removeProperty('--wc-vv-bottom');
      el.style.removeProperty('--wc-vv-height');
    };
  }, [isOpen]);

  // Scroll latest chat reply into view
  useEffect(() => {
    if (mode === 'chat' && isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, isLoading, mode, isOpen]);

  // Suppress teaser if cart/search/menu overlays open
  useEffect(() => {
    if (isOverlayOpen && showTeaser) {
      setShowTeaser(false);
    }
  }, [isOverlayOpen, showTeaser]);

  // Reset 3-hour cooldown & session auto-shown state on page reload / hard refresh (Ctrl+Shift+R)
  useEffect(() => {
    resetPopupCooldownOnReload();
  }, []);

  // Subtle proactive teaser trigger (Desktop & Mobile — never auto-opens the full list)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (isSuppressedRoute || isOverlayOpen) return undefined;
    if (isHomePage && !pastHeroThreshold) return undefined;
    if (isOpenRef.current || showTeaserRef.current) return undefined;
    if (!isProductPage && (hasSessionAutoShown() || isDismissedWithinCooldown())) return undefined;

    const isMobileViewport = window.matchMedia('(max-width: 768px)').matches;
    const delayMs = isProductPage ? 16000 : (isMobileViewport ? 13000 : 9000);
    const scrollThreshold = isProductPage || isMobileViewport ? 0.5 : 0.35;

    let fired = false;
    let timerId = null;

    const triggerProactive = () => {
      if (fired) return;
      if (isOpenRef.current || showTeaserRef.current || isOnFooterRef.current) return;
      if (!isProductPage && (hasSessionAutoShown() || isDismissedWithinCooldown())) return;

      const latestStore = useStorefront.getState();
      if (latestStore.cartOpen || latestStore.searchActive || latestStore.menuOpen) return;

      fired = true;
      if (!isProductPage) {
        markSessionAutoShown();
      }
      setShowTeaser(true);
    };

    const handleScroll = () => {
      const doc = document.documentElement;
      const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
      if (maxScroll <= 0) return;
      const ratio = window.scrollY / maxScroll;
      if (ratio >= scrollThreshold) {
        triggerProactive();
        window.removeEventListener('scroll', handleScroll);
        if (timerId) clearTimeout(timerId);
      }
    };

    timerId = setTimeout(() => {
      triggerProactive();
      window.removeEventListener('scroll', handleScroll);
    }, delayMs);

    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      if (timerId) clearTimeout(timerId);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [pathname, isHomePage, pastHeroThreshold, isProductPage, isSuppressedRoute, isOverlayOpen]);

  const handleDismiss = useCallback((returnFocus = false) => {
    if (!isProductPage) {
      markDismissedCooldown();
      markSessionAutoShown();
    }
    setIsOpen(false);
    setShowTeaser(false);
    if (returnFocus) {
      requestAnimationFrame(() => {
        triggerButtonRef.current?.focus();
      });
    }
  }, [isProductPage]);

  // Escape key closes open dialog/teaser and returns focus to trigger button
  useEffect(() => {
    if (!isOpen && !showTeaser) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        const shouldReturnFocus =
          isOpen || (containerRef.current && containerRef.current.contains(document.activeElement));
        handleDismiss(Boolean(shouldReturnFocus));
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showTeaser, handleDismiss]);

  const handleOpenManual = useCallback(() => {
    markSessionAutoShown();
    setShowTeaser(false);
    setIsOpen(true);
    requestAnimationFrame(() => {
      if (composerExpanded && textareaRef.current) {
        textareaRef.current.focus();
      } else {
        closeButtonRef.current?.focus();
      }
    });
  }, [composerExpanded]);

  const handleToggleTrigger = useCallback(() => {
    if (isOpen) {
      handleDismiss(true);
    } else {
      handleOpenManual();
    }
  }, [isOpen, handleDismiss, handleOpenManual]);

  const focusComposerInput = useCallback(() => {
    setComposerExpanded(true);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, []);

  const handleQuickTap = useCallback(
    (tap) => {
      if (tap.kind === 'input') {
        setMode('chat');
        setComposerExpanded(true);
        requestAnimationFrame(() => {
          textareaRef.current?.focus();
        });
        return;
      }

      const scriptedReply = QUICK_TAP_REPLIES[tap.id];
      if (!scriptedReply) return;

      const userMsgId = `u_${Date.now().toString(36)}`;
      const botMsgId = `a_${Date.now().toString(36)}`;
      const waHref = buildStoreWhatsAppUrl(tap.label, pathname, 'quick_tap_followup');

      setMode('chat');
      setComposerExpanded(true);
      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', text: tap.label },
        {
          id: botMsgId,
          role: 'assistant',
          text: scriptedReply,
          isScripted: true,
          followUps: [
            { id: 'ask-question', label: 'Ask a follow-up' },
            { id: 'upload-photo', label: 'Upload fabric photo' },
            { id: 'whatsapp', label: 'Ask on WhatsApp', href: waHref },
          ],
        },
      ]);
    },
    [pathname]
  );

  const handleFollowUpAction = useCallback(
    (actionId) => {
      if (actionId === 'ask-question') {
        focusComposerInput();
      } else if (actionId === 'upload-photo') {
        setComposerExpanded(true);
        requestAnimationFrame(() => {
          fileInputRef.current?.click();
        });
      }
    },
    [focusComposerInput]
  );

  const handleSendChat = useCallback(async () => {
    const trimmed = inputText.trim();
    if ((!trimmed && !attachment) || isLoading) return;

    const currentAttachment = attachment;
    const imagePreviewDataUrl = currentAttachment
      ? `data:${currentAttachment.mimeType};base64,${currentAttachment.base64}`
      : null;

    const userMessage = {
      id: `u_${Date.now().toString(36)}`,
      role: 'user',
      text: trimmed || 'Please check this saree/fabric photo in your catalogue.',
      imagePreviewUrl: imagePreviewDataUrl,
    };

    const historySnapshot = messages.slice(-6).map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      text: m.text,
    }));

    setMode('chat');
    setComposerExpanded(true);
    setMessages((prev) => [...prev, userMessage]);
    setInputText('');
    setAttachment(null);
    setUploadError('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: historySnapshot,
          pagePath: pathname,
          sessionId: getOrCreateSessionId(),
          currencyContext,
          image: currentAttachment
            ? { mimeType: currentAttachment.mimeType, base64: currentAttachment.base64 }
            : null,
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.reply) {
        const errorText =
          data?.error ||
          'Our concierge desk is busy right now. Tap below to message our Varanasi team directly on WhatsApp.';
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: errorText,
            handoff: {
              show: true,
              reason: 'api_fallback',
              whatsappUrl: buildStoreWhatsAppUrl(trimmed, pathname, 'gemini_error'),
            },
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now().toString(36)}`,
          role: 'assistant',
          text: data.reply,
          products: Array.isArray(data.products) ? data.products : [],
          handoff: data.handoff || null,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now().toString(36)}`,
          role: 'assistant',
          text: 'Could not reach the concierge service right now. You can continue instantly with our Varanasi team on WhatsApp.',
          handoff: {
            show: true,
            reason: 'network_error',
            whatsappUrl: buildStoreWhatsAppUrl(trimmed, pathname, 'gemini_error'),
          },
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  }, [inputText, attachment, isLoading, messages, pathname, currencyContext]);

  const handleComposerKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      // IME-safe check (covers both standard isComposing and Safari WebKit keyCode 229)
      if (event.isComposing || event.nativeEvent?.isComposing || event.keyCode === 229) {
        return;
      }
      void handleSendChat();
    }
  };

  const handleComposerChange = (event) => {
    setInputText(event.target.value);
    if (typeof window !== 'undefined' && !window.CSS?.supports?.('field-sizing', 'content')) {
      const el = event.target;
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
    }
  };

  const handleFormSubmit = (event) => {
    event.preventDefault();
    void handleSendChat();
  };

  const canSend = Boolean((inputText.trim() || attachment) && !isLoading);
  const hideOnHero = isHomePage && !pastHeroThreshold && !isOpen;
  const hideOnFooter = isOnFooter && !isOpen;
  const isWidgetHidden = hideOnHero || hideOnFooter;

  return (
    <div
      className={`wc-root${hideOnHero ? ' wc-hidden-on-hero' : ''}${hideOnFooter ? ' wc-hidden-on-footer' : ''}`}
      ref={containerRef}
      aria-hidden={isWidgetHidden ? 'true' : undefined}
    >
      <style dangerouslySetInnerHTML={{ __html: CHAT_WIDGET_STYLES }} />

      {isOpen && (
        <div
          className="wc-mobile-backdrop"
          aria-hidden="true"
          onClick={() => setIsOpen(false)}
        />
      )}

      {isOpen && (
        <div
          className={`wc-panel${mode === 'chat' || composerExpanded ? ' wc-panel-expanded' : ''}`}
          role="dialog"
          aria-modal="false"
          aria-labelledby={headingId}
        >
          <div className="wc-header">
            <div className="wc-header-left">
              {mode === 'chat' && (
                <button
                  type="button"
                  className="wc-back-btn"
                  onClick={() => {
                    setMode('home');
                    setComposerExpanded(false);
                  }}
                  aria-label="Back to quick topics"
                  title="Back to quick topics"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                </button>
              )}
              <MessageCircle size={19} className="wc-ai-icon" aria-hidden="true" />
              {mode === 'home' ? (
                <h2 id={headingId} className="wc-headline">
                  How may I help you?
                </h2>
              ) : (
                <h2 id={headingId} className="wc-desk-label">
                  Ask Weave 365
                </h2>
              )}
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              className="wc-close-btn"
              onClick={() => handleDismiss(true)}
              aria-label="Close Ask Weave 365"
              title="Close"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="wc-body">
            {mode === 'home' ? (
              <div className="wc-home">
                {isProductPage && (
                  <p className="wc-pdp-subcopy">
                    Need bulk pricing, a fabric video, or stock check for this piece?
                  </p>
                )}

                <div className="wc-quick-list">
                  {QUICK_TAPS.filter((tap) => tap.kind !== 'input').map((tap) => (
                    <button
                      key={tap.id}
                      type="button"
                      className="wc-quick-btn"
                      onClick={() => handleQuickTap(tap)}
                    >
                      <span>{tap.label}</span>
                      <ArrowRight size={14} className="wc-quick-btn-arrow" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            ) : messages.length === 0 && !isLoading ? (
              <div className="wc-chat-empty">
                Ask about wholesale MOQ, zero-inventory reselling, shipping, or upload a saree photo to match in stock.
              </div>
            ) : (
              <ChatMessageList
                messages={messages}
                isLoading={isLoading}
                onFollowUpAction={handleFollowUpAction}
                pagePath={pathname}
                endRef={messagesEndRef}
              />
            )}
          </div>

          <div className="wc-footer">
            {mode === 'home' && !composerExpanded && (
              <div className="wc-home-cta-row">
                <button
                  type="button"
                  className="wc-ai-cta"
                  onClick={() =>
                    handleQuickTap(
                      QUICK_TAPS.find((tap) => tap.kind === 'input') || {
                        id: 'ask-question',
                        label: 'Ask a Question',
                        kind: 'input',
                      }
                    )
                  }
                >
                  <MessageCircle size={17} className="wc-ai-cta-icon" aria-hidden="true" />
                  <span>Ask Me</span>
                </button>
                <a
                  href={primaryWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="wc-wa-cta"
                  onClick={() =>
                    trackWhatsAppClick({
                      source: 'concierge_home',
                      page_path: pathname,
                      label: 'WhatsApp',
                    })
                  }
                >
                  <WhatsappIcon
                    size={15}
                    className="wc-wa-cta-icon"
                    aria-hidden="true"
                  />
                  <span>WhatsApp</span>
                </a>
              </div>
            )}

            {(composerExpanded || mode === 'chat') && (
              <>
                <ChatImageUpload
                  mode="preview"
                  attachment={attachment}
                  onAttach={setAttachment}
                  onRemove={() => setAttachment(null)}
                  error={uploadError}
                  onError={setUploadError}
                  disabled={isLoading}
                />
                <form className="wc-composer-row" onSubmit={handleFormSubmit}>
                  <label htmlFor={inputId} className="wc-sr-only">
                    Ask a question about wholesale pricing, reselling, or fabric
                  </label>
                  <ChatImageUpload
                    mode="button"
                    inputRef={fileInputRef}
                    attachment={attachment}
                    onAttach={(item) => {
                      setAttachment(item);
                      setMode('chat');
                      setComposerExpanded(true);
                    }}
                    onRemove={() => setAttachment(null)}
                    error={uploadError}
                    onError={setUploadError}
                    disabled={isLoading}
                  />
                  <textarea
                    id={inputId}
                    ref={textareaRef}
                    rows={1}
                    maxLength={600}
                    value={inputText}
                    onChange={handleComposerChange}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Ask or upload a photo…"
                    className="wc-textarea"
                  />
                  <button
                    type="submit"
                    className="wc-send-btn"
                    disabled={!canSend}
                    aria-label="Send message"
                    title="Send"
                  >
                    <ArrowUp size={15} aria-hidden="true" />
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {!isOpen && showTeaser && (
        <div className="wc-teaser" role="region" aria-label="Quick help prompt">
          <button
            type="button"
            className="wc-teaser-open-btn"
            onClick={handleOpenManual}
          >
            <span className="wc-teaser-title-row">
              <MessageCircle size={15} className="wc-ai-icon" aria-hidden="true" />
              <span className="wc-teaser-title">
                {isProductPage
                  ? 'Bulk rates or fabric check?'
                  : 'Need help sourcing?'}
              </span>
            </span>
            <span className="wc-teaser-subcopy">
              {isProductPage
                ? 'Wholesale MOQ, factory rates, or a fabric video.'
                : 'Wholesale MOQ, zero-inventory reselling, or saree photo match.'}
            </span>
          </button>
          <button
            type="button"
            className="wc-teaser-close-btn"
            onClick={() => handleDismiss(false)}
            aria-label="Dismiss message"
            title="Dismiss"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      <button
        ref={triggerButtonRef}
        type="button"
        className="wc-trigger"
        onClick={handleToggleTrigger}
        aria-label={isOpen ? 'Close Ask Weave 365' : 'Open Ask Weave 365'}
        aria-expanded={isOpen}
        title={isOpen ? 'Close' : 'Ask Weave 365'}
      >
        {isOpen ? <X size={22} aria-hidden="true" /> : <WhatsappIcon size={24} aria-hidden="true" />}
      </button>
    </div>
  );
}
