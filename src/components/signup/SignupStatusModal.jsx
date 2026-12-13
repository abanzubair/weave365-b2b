'use client';

/**
 * @file SignupStatusModal.jsx
 * @description Native HTML <dialog> modal presenting progressive onboarding status
 * via TextLoop during account submission, error recovery, and welcome celebration.
 */
import { useEffect, useId, useRef } from 'react';
import { AlertCircle, CheckCircle2, Loader, Sparkles, X } from '../icons.jsx';
import { GlassButton } from '../liquid-glass/glass-button';
import { TextLoop } from '../ui/MotionPrimitives.jsx';
import { SIGNUP_MODAL_STEPS, TEXT_LOOP_INTERVAL_SECONDS } from './signupConstants.js';

export function SignupStatusModal({
  status = 'closed',
  errorMessage = '',
  successTitle = 'Welcome to Weave 365!',
  successSubtitle = 'Your account is ready.',
  onClose,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const isOpen = status !== 'closed';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleCancel = (e) => {
    if (status === 'loading') {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    onClose?.();
  };

  const canDismiss = status === 'error' || status === 'success';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      className="signup-status-dialog"
    >
      <div className="signup-status-dialog-card">
        {canDismiss && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="signup-status-dialog-close"
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}

        {status === 'loading' && (
          <div className="signup-status-dialog-body" role="status" aria-live="polite">
            <TextLoop interval={TEXT_LOOP_INTERVAL_SECONDS} stopOnEnd>
              {SIGNUP_MODAL_STEPS.map((label, idx) => (
                <div key={idx} className="signup-status-step-item">
                  <div className="signup-status-spinner-ring">
                    <Loader size={28} className="auth-spinner" aria-hidden="true" />
                  </div>
                  <h2 id={idx === 0 ? titleId : undefined} className="signup-status-dialog-title">
                    {label}
                  </h2>
                </div>
              ))}
            </TextLoop>
            <p className="signup-status-dialog-desc">Please wait a moment while we prepare your account.</p>
          </div>
        )}

        {status === 'error' && (
          <div className="signup-status-dialog-body" role="alert">
            <div className="signup-status-icon-badge is-error">
              <AlertCircle size={28} aria-hidden="true" />
            </div>
            <h2 id={titleId} className="signup-status-dialog-title">
              Unable to Complete Request
            </h2>
            <p className="signup-status-dialog-desc">{errorMessage || 'Please review your details and try again.'}</p>
            <GlassButton
              material="tinted"
              size="md"
              onClick={onClose}
              autoFocus
              className="bg-neutral-900 text-white"
            >
              Try Again
            </GlassButton>
          </div>
        )}

        {status === 'success' && (
          <div className="signup-status-dialog-body" role="status" aria-live="polite">
            <div className="signup-status-icon-badge is-success">
              <Sparkles size={26} aria-hidden="true" />
            </div>
            <h2 id={titleId} className="signup-status-dialog-title">
              <CheckCircle2 size={20} className="signup-status-check-inline" aria-hidden="true" />
              <span>{successTitle}</span>
            </h2>
            <p className="signup-status-dialog-desc">{successSubtitle}</p>
          </div>
        )}
      </div>
    </dialog>
  );
}
