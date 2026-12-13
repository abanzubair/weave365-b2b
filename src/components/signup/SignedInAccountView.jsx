'use client';

/**
 * @file SignedInAccountView.jsx
 * @description Views for authenticated users who visit /signup when their profile
 * is already complete or locked pending profile completion.
 */
import { ArrowRight, Lock } from '../icons.jsx';
import { GlassButton } from '../liquid-glass/glass-button';
import { BlurFade } from '../ui/MotionPrimitives.jsx';
import { LegalDisclaimer } from './LegalDisclaimer.jsx';

export function SignedInAccountView({
  accountLocked,
  isVendor,
  displayName,
  onBrowseCatalogue,
  onGoToAccount,
  onSignOut,
}) {
  if (accountLocked) {
    return (
      <div className="signup-form-view-wrapper">
        <div className="signup-form-centered-body">
          <BlurFade className="signup-locked-view-card">
            <div className="signup-form-header is-centered">
              <div className="signup-locked-icon-pill">
                <Lock size={24} aria-hidden="true" />
              </div>
              <h2 className="signup-form-title is-danger">Action Required: Account Locked</h2>
              <p className="signup-form-subtitle is-centered">
                Your account has been switched to {isVendor ? 'a Supplier Partner' : 'a Business & Reseller'} account. Access to orders, addresses, and wholesale features is locked until you complete your required profile details.
              </p>
            </div>

            <div className="signup-signedin-actions">
              <GlassButton
                material="tinted"
                size="lg"
                icon={<ArrowRight size={16} aria-hidden="true" />}
                iconPosition="end"
                onClick={onGoToAccount}
                className="w-full bg-neutral-900 text-white"
              >
                Complete Profile in My Account
              </GlassButton>
            </div>

            <div className="signup-switch-link">
              Want to switch accounts?{' '}
              <button type="button" onClick={onSignOut}>
                Sign out
              </button>
            </div>
          </BlurFade>
        </div>

        <div className="signup-form-bottom-footer">
          <LegalDisclaimer isSupplier={isVendor} />
        </div>
      </div>
    );
  }

  return (
    <div className="signup-form-view-wrapper">
      <div className="signup-form-centered-body">
        <BlurFade className="signup-signedin-card">
          <div className="signup-form-header is-centered">
            <h2 className="signup-form-title">You&apos;re signed in</h2>
            <p className="signup-form-subtitle is-centered">
              Welcome, <strong>{displayName}</strong>. Your account is active.
            </p>
          </div>

          <div className="signup-signedin-actions">
            <GlassButton
              material="tinted"
              size="md"
              icon={<ArrowRight size={16} aria-hidden="true" />}
              iconPosition="end"
              onClick={onBrowseCatalogue}
              className="signup-signedin-btn bg-neutral-900 text-white"
            >
              Browse Catalogue
            </GlassButton>
            <GlassButton
              material="clear"
              tint={0.12}
              size="md"
              onClick={onGoToAccount}
              className="signup-signedin-btn"
            >
              Go to My Account
            </GlassButton>
          </div>

          <div className="signup-switch-link">
            Want to switch accounts?{' '}
            <button type="button" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        </BlurFade>
      </div>

      <div className="signup-form-bottom-footer">
        <LegalDisclaimer isSupplier={isVendor} />
      </div>
    </div>
  );
}
