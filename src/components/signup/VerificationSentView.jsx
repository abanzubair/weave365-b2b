'use client';

/**
 * @file VerificationSentView.jsx
 * @description Glassmorphic email verification confirmation state for both
 * Supplier registrations and standard Business/Customer/Affiliate registrations.
 */
import { ArrowRight, Mail } from '../icons.jsx';
import { ProfileCompletionCard } from '../ProfileCompletionCard.jsx';
import { GlassButton } from '../liquid-glass/glass-button';
import { BlurFade } from '../ui/MotionPrimitives.jsx';

export function VerificationSentView({
  variant, // 'seller-registered' | 'verification-email-sent'
  targetEmail,
  selectedUserType,
  completion,
  resendLoading,
  resendStatus,
  sellerWaUrl,
  onResendVerification,
  onBackToLogin,
}) {
  if (variant === 'seller-registered') {
    return (
      <BlurFade>
        <div className="seller-verify-card">
          <div className="seller-verify-icon-wrap">
            <Mail size={22} strokeWidth={1.8} aria-hidden="true" />
          </div>
          <h2 className="seller-verify-title">Check your email</h2>
          <p className="seller-verify-desc">
            We sent a verification link to <span className="seller-verify-email">{targetEmail}</span>. Click the link to confirm your email and activate your seller account.
          </p>

          <div className="signup-verify-progress-wrap">
            <ProfileCompletionCard
              completion={completion}
              compact
              subtitleOverride="Verify your email, then complete the remaining supplier details in your account."
            />
          </div>

          <div className="seller-verify-actions">
            <GlassButton
              material="tinted"
              size="sm"
              onClick={onBackToLogin}
              className="seller-verify-primary-btn bg-neutral-900 text-white"
            >
              Back to Sign In
            </GlassButton>

            <div className="seller-verify-resend-wrap">
              <span>Didn&apos;t receive the email?</span>
              <button
                type="button"
                onClick={() => onResendVerification(targetEmail)}
                disabled={resendLoading}
                className="seller-verify-text-link"
              >
                {resendLoading ? 'Sending...' : 'Resend link'}
              </button>
            </div>

            {resendStatus && (
              <span
                role="status"
                aria-live="polite"
                className={`seller-verify-status-msg ${resendStatus.includes('resent') ? 'success' : 'error'}`}
              >
                {resendStatus}
              </span>
            )}
          </div>

          {sellerWaUrl && (
            <div className="seller-verify-support">
              <span>Need help?</span>
              <a
                href={sellerWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="seller-verify-wa-link"
              >
                Contact support
              </a>
            </div>
          )}
        </div>
      </BlurFade>
    );
  }

  return (
    <BlurFade>
      <div className="signup-status-card">
        <div className="signup-status-icon">
          <Mail size={24} aria-hidden="true" />
        </div>
        <h2 className="signup-status-title">Check your inbox</h2>
        <p className="signup-status-desc">
          We sent a verification link to <strong className="signup-status-email-highlight">{targetEmail}</strong>.{' '}
          {selectedUserType === 'affiliate'
            ? 'Please confirm your email address to activate your account and complete your affiliate application to unlock your referral code and link.'
            : 'Please confirm your email address to activate your account and unlock factory wholesale pricing.'}
        </p>

        <GlassButton
          material="tinted"
          size="lg"
          icon={<ArrowRight size={16} aria-hidden="true" />}
          iconPosition="end"
          onClick={onBackToLogin}
          className="mt-2 w-full bg-neutral-900 text-white"
        >
          Back to Login
        </GlassButton>
      </div>
    </BlurFade>
  );
}
