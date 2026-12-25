'use client';

import { useState, useEffect, useRef, useId, useCallback } from 'react';
import { ArrowRight, Sparkles, X } from './icons.jsx';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';
import '../styles/profileCompletion.css';

const POPUP_MAX_WIDTH = 286;

/**
 * Anchors the minimal teaser card cleanly underneath the header account pill
 * (desktop) or user trigger (mobile).
 */
function useTriggerPosition(isActive, deps) {
  const [pos, setPos] = useState({ top: 74, right: 20 });

  useEffect(() => {
    if (!isActive || typeof window === 'undefined') return undefined;

    function calculate() {
      const desktopPill = document.querySelector('.nav-account-pill-btn');
      const desktopRect = desktopPill?.getBoundingClientRect();
      const mobileTrigger = document.querySelector('.mobile-user-trigger');
      const mobileRect = mobileTrigger?.getBoundingClientRect();

      const targetRect =
        desktopRect && desktopRect.width > 0
          ? desktopRect
          : mobileRect && mobileRect.width > 0
            ? mobileRect
            : null;

      if (!targetRect) {
        setPos({ top: 74, right: 20 });
        return;
      }

      const popupWidth = Math.min(POPUP_MAX_WIDTH, window.innerWidth - 32);
      const maxRight = Math.max(12, window.innerWidth - popupWidth - 12);
      const alignedRight = Math.round(window.innerWidth - targetRect.right);
      const nextRight = Math.max(12, Math.min(maxRight, alignedRight));
      const nextTop = Math.max(58, Math.round(targetRect.bottom + 10));

      setPos((prev) =>
        prev.top === nextTop && prev.right === nextRight
          ? prev
          : { top: nextTop, right: nextRight }
      );
    }

    const rafId = requestAnimationFrame(calculate);
    window.addEventListener('resize', calculate);
    window.addEventListener('scroll', calculate, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', calculate);
      window.removeEventListener('scroll', calculate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, ...deps]);

  return pos;
}

function getDismissedStorageKey(userId) {
  return userId ? `profile_popup_dismissed_${userId}` : null;
}

function readDismissedState(userId) {
  const key = getDismissedStorageKey(userId);
  if (!key || typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function persistDismissedState(userId) {
  const key = getDismissedStorageKey(userId);
  if (!key || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, '1');
  } catch {
    // Ignore storage errors
  }
}

function getPopupCopy(completion) {
  const { category, percentage, pendingSteps, nextStep } = completion;
  const nextLabel = nextStep?.label || 'your next detail';
  const isLastStep = pendingSteps.length === 1;

  if (category === 'customer') {
    return {
      title: isLastStep ? 'One last step left' : 'Finish your profile',
      subcopy: `Add ${nextLabel} for faster checkout & curated handloom picks.`,
      cta: `Add ${nextLabel}`,
    };
  }

  if (category === 'vendor' || category === 'supplier') {
    return {
      title: isLastStep ? '1 step to verified badge' : 'Verify your weaver profile',
      subcopy: `Add ${nextLabel} to receive direct bulk buyer inquiries.`,
      cta: `Add ${nextLabel}`,
    };
  }

  // Business / Reseller
  if (isLastStep) {
    return {
      title: '1 step to full trade access',
      subcopy: `Add ${nextLabel} to unlock every wholesale & reseller tool.`,
      cta: `Add ${nextLabel}`,
    };
  }
  if (percentage <= 40) {
    return {
      title: 'Unlock wholesale perks',
      subcopy: `Start with ${nextLabel} — unlocks HD photos & margin sharing.`,
      cta: `Add ${nextLabel}`,
    };
  }
  return {
    title: 'Unlock full trade access',
    subcopy: `Add ${nextLabel} for HD photo downloads & priority sourcing.`,
    cta: `Add ${nextLabel}`,
  };
}

export function ProfileCompletionPopup({
  user,
  buyerProfile,
  pathname,
  navigate,
  isSuppressed = false,
}) {
  const headingId = useId();
  const [dismissed, setDismissed] = useState(() => readDismissedState(user?.id));
  const [isClosing, setIsClosing] = useState(false);
  const closeTimerRef = useRef(null);

  const completion = user ? calculateProfileCompletion(user, buyerProfile) : null;

  useEffect(() => {
    setDismissed(readDismissedState(user?.id));
    setIsClosing(false);
  }, [user?.id]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const isAuthOrAccountPage =
    pathname?.startsWith('/signup') ||
    pathname?.startsWith('/login') ||
    pathname?.startsWith('/register') ||
    pathname?.startsWith('/account');

  const isVisible = Boolean(
    user &&
      completion &&
      !completion.isComplete &&
      !isAuthOrAccountPage &&
      !isSuppressed &&
      !dismissed
  );

  const { top, right } = useTriggerPosition(isVisible, [
    user?.id,
    pathname,
    dismissed,
    isSuppressed,
    completion?.percentage,
  ]);

  const finishDismiss = useCallback(() => {
    setDismissed(true);
    setIsClosing(false);
    persistDismissedState(user?.id);
  }, [user?.id]);

  const handleDismiss = useCallback(
    (e) => {
      e?.stopPropagation();
      if (isClosing) return;

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion) {
        finishDismiss();
        return;
      }

      setIsClosing(true);
      closeTimerRef.current = setTimeout(finishDismiss, 170);
    },
    [finishDismiss, isClosing]
  );

  useEffect(() => {
    if (!isVisible) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVisible, handleDismiss]);

  if (!isVisible || !completion) {
    return null;
  }

  const handleComplete = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }
    finishDismiss();
    if (navigate) {
      navigate('account', null, null, { tab: 'profile' });
    } else if (typeof window !== 'undefined') {
      window.location.href = '/account?tab=profile';
    }
  };

  const { title, subcopy, cta } = getPopupCopy(completion);

  return (
    <div
      className={`pcp-popup${isClosing ? ' is-closing' : ''}`}
      role="region"
      aria-labelledby={headingId}
      style={{ top: `${top}px`, right: `${right}px` }}
    >
      <button
        type="button"
        className="pcp-open-btn"
        onClick={handleComplete}
      >
        <span className="pcp-title-row">
          <Sparkles size={15} className="pcp-icon" aria-hidden="true" />
          <span id={headingId} className="pcp-title">
            {title}
          </span>
          <span className="pcp-pct-pill">{completion.percentage}%</span>
        </span>
        <span className="pcp-subcopy">{subcopy}</span>
        <span className="pcp-cta-row">
          <span>{cta}</span>
          <span className="pcp-cta-arrow" aria-hidden="true">
            <ArrowRight size={13} />
          </span>
        </span>
      </button>

      <button
        type="button"
        className="pcp-close-btn"
        onClick={handleDismiss}
        aria-label="Dismiss message"
        title="Dismiss"
      >
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  );
}
