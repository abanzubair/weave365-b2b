'use client';
import { useState, useEffect } from 'react';
import { X } from './icons.jsx';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';

// Measures the profile pill's center X in the DOM and returns
// the arrow's `right` offset (from popup's right edge) so it
// points exactly at the pill, regardless of screen size.
function useArrowRight(deps) {
  const [arrowRight, setArrowRight] = useState(null);

  useEffect(() => {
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
        setArrowRight(null);
        return;
      }

      const pillCenterX = targetRect.left + targetRect.width / 2;

      // Popup is pinned right: 20px, so its right edge is at:
      const popupRightX = window.innerWidth - 20;

      // Arrow (12px wide) center should sit at pillCenterX.
      // right offset = distance from popup's right edge to arrow center
      const offset = popupRightX - pillCenterX - 6; // 6 = half of 12px arrow

      setArrowRight(Math.max(8, Math.round(offset)));
    }

    // Run after paint so the nav has laid out
    const rafId = requestAnimationFrame(calculate);
    window.addEventListener('resize', calculate);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', calculate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return arrowRight;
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

export function ProfileCompletionPopup({ user, buyerProfile, pathname, navigate }) {
  const [dismissed, setDismissed] = useState(() => readDismissedState(user?.id));
  const completion = user ? calculateProfileCompletion(user, buyerProfile) : null;
  const arrowRight = useArrowRight([user?.id, pathname, dismissed, completion?.isComplete]);

  useEffect(() => {
    setDismissed(readDismissedState(user?.id));
  }, [user?.id]);

  const isAuthOrAccountPage =
    pathname?.startsWith('/signup') ||
    pathname?.startsWith('/login') ||
    pathname?.startsWith('/register') ||
    pathname?.startsWith('/account');

  const isVisible = Boolean(user && completion && !completion.isComplete && !isAuthOrAccountPage && !dismissed);

  const handleDismiss = (e) => {
    e?.stopPropagation();
    setDismissed(true);
    const key = getDismissedStorageKey(user?.id);
    if (key && typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(key, '1');
      } catch {
        // Ignore storage errors
      }
    }
  };

  useEffect(() => {
    if (!isVisible) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVisible, user?.id]);

  if (!isVisible) {
    return null;
  }

  const handleComplete = () => {
    handleDismiss();
    if (navigate) {
      navigate('account', null, null, { tab: 'profile' });
    } else if (typeof window !== 'undefined') {
      window.location.href = '/account?tab=profile';
    }
  };

  // Contextual copy based on account category and how close the user is to completion
  const { headline, sub } = (() => {
    const pct = completion.percentage;
    const next = completion.nextStep;
    const nextLabel = next?.label || 'your next step';

    if (completion.category === 'customer') {
      if (pct <= 40) return {
        headline: 'Personalize your shopping profile',
        sub: `Start with ${nextLabel} — takes under 2 minutes.`,
      };
      if (pct <= 65) return {
        headline: `${completion.remainingPercentage}% away from a complete profile`,
        sub: `Add ${nextLabel} for faster checkout & tailored recommendations.`,
      };
      if (pct <= 85) return {
        headline: 'Almost there — finish strong',
        sub: `Just ${nextLabel} left to complete your profile.`,
      };
      return {
        headline: 'One last step remaining',
        sub: `Add ${nextLabel} to finish setting up your account.`,
      };
    }

    if (pct <= 40) return {
      headline: 'Unlock your trade profile',
      sub: `Start with ${nextLabel} — takes under 2 minutes.`,
    };
    if (pct <= 65) return {
      headline: `${completion.remainingPercentage}% away from full access`,
      sub: `Add ${nextLabel} to unlock better pricing & priority sourcing.`,
    };
    if (pct <= 85) return {
      headline: 'Almost there — finish strong',
      sub: `Just ${nextLabel} left. Complete it to stand out to suppliers.`,
    };
    return {
      headline: 'One last step remaining',
      sub: `Add ${nextLabel} to complete your verified trade profile.`,
    };
  })();

  return (
    <aside
      role="dialog"
      aria-label="Complete your profile"
      style={{
        position: 'fixed',
        top: '76px',
        right: '20px',
        zIndex: 1050,
        width: 'min(292px, calc(100vw - 32px))',
        background: 'var(--color-bg-surface)',
        border: '1px solid var(--slate-200)',
        borderRadius: '14px',
        padding: '14px 16px',
        boxShadow: 'var(--shadow-lg)',
        fontFamily: 'var(--font-body)',
      }}
    >
      {/* Speech-bubble pointer arrow pointing up to the profile pill */}
      {arrowRight !== null && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '-7px',
            right: `${arrowRight}px`,
            width: '12px',
            height: '12px',
            background: 'var(--color-bg-surface)',
            borderTop: '1px solid var(--slate-200)',
            borderLeft: '1px solid var(--slate-200)',
            transform: 'rotate(45deg)',
          }}
        />
      )}

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Completion badge */}
          <span style={{
            display: 'inline-block',
            fontSize: 'var(--text-xs)',
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: 'var(--slate-700)',
            marginBottom: '5px',
          }}>
            {completion.percentage}% complete
          </span>

          {/* Headline */}
          <p style={{ margin: 0, fontSize: 'var(--text-base)', fontWeight: 600, color: 'var(--slate-900)', lineHeight: 1.35 }}>
            {headline}
          </p>

          {/* Sub-copy */}
          <p style={{ margin: '5px 0 0', fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', color: 'var(--slate-600)', lineHeight: 1.5 }}>
            {sub}
          </p>

          <button
            type="button"
            onClick={handleComplete}
            style={{
              marginTop: '10px',
              padding: '7px 12px',
              borderRadius: '8px',
              border: 'none',
              background: 'var(--slate-900)',
              color: 'var(--neutral-0)',
              fontFamily: 'inherit',
              fontSize: 'var(--text-xs)',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Complete profile
          </button>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss profile reminder"
          style={{
            background: 'none',
            border: 'none',
            padding: '2px',
            marginTop: '1px',
            cursor: 'pointer',
            color: 'var(--slate-500)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <X size={13} />
        </button>
      </div>
    </aside>
  );
}
