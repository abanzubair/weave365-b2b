'use client';

/**
 * @file ForgotResetPasswordViews.jsx
 * @description Centered full-canvas Forgot Password & Set New Password views.
 */
import { AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail } from '../icons.jsx';
import { GlassButton, GlassInput } from '../ui/GlassPrimitives.jsx';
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
  return (
    <BlurFade className="signup-canvas-stage">
      <div className="signup-canvas-header">
        <h2 className="signup-canvas-title">Reset your password</h2>
        <p className="signup-canvas-subtitle">
          Enter your email and we&apos;ll send a reset link.
        </p>
      </div>

      <form onSubmit={onSubmit} className="signup-canvas-form" noValidate>
        <div className="signup-step-stack">
          <GlassInput
            id="forgot-email"
            name="email"
            type="email"
            label="Your email"
            hideLabelVisually
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            placeholder="Email"
            autoComplete="username"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="none"
            enterKeyHint="send"
            required
            icon={<Mail size={18} />}
          />

          <GlassButton
            type="submit"
            variant="glass"
            fullWidth
            loading={loading}
          >
            <span>{loading ? 'Sending Link...' : 'Send Reset Link'}</span>
            {!loading && <ArrowRight size={16} aria-hidden="true" />}
          </GlassButton>

          <button
            type="button"
            onClick={onBackToLogin}
            className="signup-step-back-link"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Login</span>
          </button>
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
  return (
    <BlurFade className="signup-canvas-stage">
      <div className="signup-canvas-header">
        <h2 className="signup-canvas-title">Set new password</h2>
        <p className="signup-canvas-subtitle">
          Choose a strong new password with at least 6 characters.
        </p>
      </div>

      <form onSubmit={onSubmit} className="signup-canvas-form" noValidate>
        <div className="signup-step-stack">
          <GlassInput
            id="reset-new-password"
            name="new-password"
            type={showPassword ? 'text' : 'password'}
            label="New Password"
            hideLabelVisually
            value={newPassword}
            onChange={(e) => onNewPasswordChange(e.target.value)}
            placeholder="New Password"
            autoComplete="new-password"
            enterKeyHint="done"
            minLength={6}
            required
            icon={<Lock size={18} />}
            trailingAction={
              <button
                type="button"
                className="w365-icon-toggle-btn"
                onClick={onToggleShowPassword}
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            }
          />

          <GlassButton
            type="submit"
            variant="glass"
            fullWidth
            loading={loading}
          >
            <span>{loading ? 'Updating...' : 'Update Password'}</span>
            {!loading && <ArrowRight size={16} aria-hidden="true" />}
          </GlassButton>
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
