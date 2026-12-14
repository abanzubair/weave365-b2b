'use client';

/**
 * @file SignedInAccountView.jsx
 * @description Views for authenticated users who visit /signup when their profile
 * is already complete or locked pending profile completion.
 */
import { ArrowRight, Lock } from '../icons.jsx';
import { AuthButton } from '../ui/AuthPrimitives.jsx';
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
              <AuthButton
                variant="primary"
                size="lg"
                fullWidth
                onClick={onGoToAccount}
              >
                <span>Complete Profile in My Account</span>
                <ArrowRight size={16} aria-hidden="true" />
              </AuthButton>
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
            <AuthButton
              variant="primary"
              size="default"
              onClick={onBrowseCatalogue}
              className="signup-signedin-btn"
            >
              <span>Browse Catalogue</span>
              <ArrowRight size={16} aria-hidden="true" />
            </AuthButton>
            <AuthButton
              variant="secondary"
              size="default"
              onClick={onGoToAccount}
              className="signup-signedin-btn"
            >
              Go to My Account
            </AuthButton>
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
