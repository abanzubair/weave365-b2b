'use client';

/**
 * @file ForgotResetPasswordViews.jsx
 * @description Centered Forgot Password & Set New Password views.
 */
import { AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail } from '../icons.jsx';
import { AuthButton, AuthInput } from '../ui/AuthPrimitives.jsx';
import { BlurFade } from '../ui/MotionPrimitives.jsx';

export function ForgotPasswordForm({
  email,
  onEmailChange,
  onSubmit,
  onBackToLogin,
  onSwitchToRegister,
  loading,
  message,
}) {
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    try {
      await onSubmit(e);
    } catch {
      // Error state & message are handled by SignupPage.
    }
  };

  return (
    <BlurFade className="signup-canvas-stage">
      <div className="signup-canvas-header">
        <h1 className="signup-canvas-title">Reset your password</h1>
        <p className="signup-canvas-subtitle">
          Enter your email and we&apos;ll send a reset link.
        </p>
      </div>

      <form onSubmit={handleFormSubmit} className="signup-canvas-form" noValidate>
        <div className="signup-step-stack">
          <AuthInput
            id="forgot-email"
            name="email"
            type="email"
            label="Your email"
            hideLabelVisually
            clearable
            value={email}
            onValueChange={onEmailChange}
            placeholder="Email"
            autoComplete="username"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="none"
            enterKeyHint="send"
            required
            clearLabel="Clear email"
            icon={<Mail size={17} aria-hidden="true" />}
          />

          <AuthButton
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            split
            loading={loading}
          >
            <span>{loading ? 'Sending Link...' : 'Send Reset Link'}</span>
            {!loading && <ArrowRight size={16} aria-hidden="true" />}
          </AuthButton>

          <AuthButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBackToLogin}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Login</span>
          </AuthButton>
        </div>

        {message === 'account-not-found' && (
          <div className="signup-alert-not-found" role="alert">
            <div className="alert-not-found-icon">
              <AlertCircle size={18} aria-hidden="true" />
            </div>
            <div className="alert-not-found-body">
              <div className="alert-not-found-title">Account Not Found</div>
              <p className="alert-not-found-desc">
                No registered wholesale account exists for <strong>{email}</strong>. Please check for typos or create a new account.
              </p>
              <button
                type="button"
                className="signup-not-found-btn"
                onClick={onSwitchToRegister}
              >
                <span>Sign Up for an Account</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {message === 'reset-link-sent' && (
          <p className="signup-alert-success" role="status" aria-live="polite">
            Reset link sent! Please check your email inbox and spam folder.
          </p>
        )}

        {message && message !== 'reset-link-sent' && message !== 'account-not-found' && (
          <div className="signup-alert-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}
      </form>
    </BlurFade>
  );
}

export function ResetPasswordForm({
  newPassword,
  onNewPasswordChange,
  showPassword,
  onToggleShowPassword,
  onSubmit,
  loading,
  message,
}) {
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    try {
      await onSubmit(e);
    } catch {
      // Error state & message are handled by SignupPage.
    }
  };

  return (
    <BlurFade className="signup-canvas-stage">
      <div className="signup-canvas-header">
        <h1 className="signup-canvas-title">Set new password</h1>
        <p className="signup-canvas-subtitle">
          Choose a strong new password with at least 6 characters.
        </p>
      </div>

      <form onSubmit={handleFormSubmit} className="signup-canvas-form" noValidate>
        <div className="signup-step-stack">
          <AuthInput
            id="reset-new-password"
            name="new-password"
            type={showPassword ? 'text' : 'password'}
            label="New Password"
            hideLabelVisually
            value={newPassword}
            onValueChange={onNewPasswordChange}
            placeholder="New Password"
            autoComplete="new-password"
            enterKeyHint="done"
            minLength={6}
            required
            icon={<Lock size={17} aria-hidden="true" />}
            trailingAction={
              <button
                type="button"
                className="w365-icon-toggle-btn"
                onClick={onToggleShowPassword}
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
            }
          />

          <AuthButton
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            split
            loading={loading}
          >
            <span>{loading ? 'Updating...' : 'Update Password'}</span>
            {!loading && <ArrowRight size={16} aria-hidden="true" />}
          </AuthButton>
        </div>

        {message && (
          <div className="signup-alert-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}
      </form>
    </BlurFade>
  );
}
