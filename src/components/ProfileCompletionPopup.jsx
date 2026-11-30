'use client';
import { useState, useEffect } from 'react';
import { X } from './icons.jsx';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';

// Measures the profile pill's center X in the DOM and returns
// the arrow's `right` offset (from popup's right edge) so it
// points exactly at the pill, regardless of screen size.
function useArrowRight() {
  const [arrowRight, setArrowRight] = useState(160);

  useEffect(() => {
    function calculate() {
      // Try to find the profile pill by its known class; fall back to a generic selector
      const pill =
        document.querySelector('.nav-account-pill-btn') ||
        document.querySelector('[data-profile-pill]') ||
        document.querySelector('button[aria-label*="profile"], button[aria-label*="account"]');

      if (!pill) return; // keep default

      const pillRect = pill.getBoundingClientRect();
      const pillCenterX = pillRect.left + pillRect.width / 2;

      // Popup is pinned right: 20px, so its right edge is at:
      const popupRightX = window.innerWidth - 20;

      // Arrow (12px wide) center should sit at pillCenterX.
      // right offset = distance from popup's right edge to arrow center
      const offset = popupRightX - pillCenterX - 6; // 6 = half of 12px arrow

      setArrowRight(Math.max(8, Math.round(offset)));
    }

    // Run after paint so the nav has laid out
    requestAnimationFrame(calculate);
    window.addEventListener('resize', calculate);
    return () => window.removeEventListener('resize', calculate);
  }, []);

  return arrowRight;
}

export function ProfileCompletionPopup({ user, buyerProfile, pathname, navigate }) {
  const [dismissed, setDismissed] = useState(false);
  const arrowRight = useArrowRight();

  const completion = user ? calculateProfileCompletion(user, buyerProfile) : null;
  const isAuthOrAccountPage =
    pathname?.startsWith('/signup') ||
    pathname?.startsWith('/login') ||
    pathname?.startsWith('/register') ||
    pathname?.startsWith('/account');

  if (!user || !completion || completion.isComplete || isAuthOrAccountPage || dismissed) {
    return null;
  }

  const handleDismiss = (e) => {
    e?.stopPropagation();
    setDismissed(true);
  };

  const handleComplete = () => {
    handleDismiss();
    if (navigate) {
      navigate('account', null, null, { tab: 'profile' });
    } else if (typeof window !== 'undefined') {
      window.location.href = '/account?tab=profile';
    }
  };

  // Contextual copy based on how close the user is to completion
  const { headline, sub } = (() => {
    const pct = completion.percentage;
    const next = completion.nextStep;
    const nextLabel = next?.label || 'your next step';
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
      onClick={handleComplete}
      style={{
        position: 'fixed',
        top: '76px',
        right: '20px',
        zIndex: 1050,
        width: 'min(292px, calc(100vw - 32px))',
        background: '#ffffff',
        border: '1px solid #e7dfd1',
        borderRadius: '14px',
        padding: '14px 16px',
        boxShadow: '0 12px 32px rgb(15 23 42 / 0.12)',
        fontFamily: 'var(--font-body, system-ui, sans-serif)',
        cursor: 'pointer',
      }}
    >
      {/* Speech-bubble pointer arrow pointing up to the profile pill */}
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: '-7px',
          right: `${arrowRight}px`,
          width: '12px',
          height: '12px',
          background: '#ffffff',
          borderTop: '1px solid #e7dfd1',
          borderLeft: '1px solid #e7dfd1',
          transform: 'rotate(45deg)',
        }}
      />

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Completion badge */}
          <span style={{
            display: 'inline-block',
            fontSize: '0.6875rem',
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: '#b78646',
            marginBottom: '5px',
          }}>
            {completion.percentage}% complete
          </span>

          {/* Headline */}
          <p style={{ margin: 0, fontSize: '0.9375rem', fontWeight: 600, color: '#0f172a', lineHeight: 1.35 }}>
            {headline}
          </p>

          {/* Sub-copy */}
          <p style={{ margin: '5px 0 0', fontSize: '0.8125rem', color: '#475569', lineHeight: 1.5 }}>
            {sub}
          </p>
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
            color: '#94a3b8',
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
