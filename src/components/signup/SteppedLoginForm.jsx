'use client';

/**
 * @file SteppedLoginForm.jsx
 * @description Centered full-canvas liquid-glass Sign-In form matching the minimalist aesthetic.
 */
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail } from '../icons.jsx';
import { GlassButton, GlassInput, GoogleBrandIcon } from '../ui/GlassPrimitives.jsx';
import { BlurFade } from '../ui/MotionPrimitives.jsx';
import { LegalDisclaimer } from './LegalDisclaimer.jsx';

export function SteppedLoginForm({
  email,
  password,
  showPassword,
  rememberMe,
  loading,
  message,
  resendLoading,
  resendStatus,
  onEmailChange,
  onPasswordChange,
  onToggleShowPassword,
  onToggleRememberMe,
  onForgotPassword,
  onSwitchToRegister,
  onGoogleLogin,
  onResendVerification,
  onSubmit,
}) {
  const isEmailNotConfirmed =
    message &&
    (message === 'email-not-confirmed' || message.toLowerCase().includes('email not confirmed'));

  return (
    <div className="signup-canvas-stage">
      <BlurFade className="signup-canvas-header">
        <h2 className="signup-canvas-title">Welcome back</h2>
        <p className="signup-canvas-subtitle">
          Sign in to access wholesale pricing and orders
        </p>
      </BlurFade>

      <BlurFade delay={0.05} className="signup-canvas-oauth">
        <p className="signup-continue-with-label">Continue with</p>
        <div className="signup-oauth-pills-row">
          <GlassButton
            variant="glass"
            size="sm"
            onClick={onGoogleLogin}
            disabled={loading}
            aria-label="Sign in with Google"
          >
            <GoogleBrandIcon size={17} />
            <span>Google</span>
          </GlassButton>
        </div>

        <div className="signup-divider">
          <span>OR</span>
        </div>
      </BlurFade>

      <form onSubmit={onSubmit} className="signup-canvas-form" noValidate>
        <div className="signup-step-stack">
          <GlassInput
            id="login-email"
            name="email"
            type="email"
            label="Email Address"
            hideLabelVisually
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            placeholder="Email"
            autoComplete="username"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="none"
            enterKeyHint="next"
            required
            icon={<Mail size={18} />}
          />

          <GlassInput
            id="login-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            label="Password"
            hideLabelVisually
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            placeholder="Password"
            autoComplete="current-password"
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

          <div className="signup-options-row">
            <label className="signup-remember-label">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => onToggleRememberMe(e.target.checked)}
              />
              <span>Remember me</span>
            </label>
            <button
              type="button"
              className="signup-forgot-btn"
              onClick={onForgotPassword}
            >
              Forgot password?
            </button>
          </div>

          <GlassButton
            type="submit"
            variant="glass"
            fullWidth
            loading={loading}
          >
            <span>{loading ? 'Signing in...' : 'Sign In'}</span>
            {!loading && <ArrowRight size={16} aria-hidden="true" />}
          </GlassButton>
        </div>

        <div className="signup-switch-link">
          Don&apos;t have an account?{' '}
          <button type="button" onClick={onSwitchToRegister}>
            Sign up
          </button>
        </div>

        <LegalDisclaimer />

        {isEmailNotConfirmed ? (
          <div className="signup-alert-error is-verification" role="alert">
            <div className="signup-alert-header">
              <Mail size={16} aria-hidden="true" />
              <strong>Email Verification Required</strong>
            </div>
            <p className="signup-alert-subtext">
              Please confirm your email address before logging in. A verification link was sent to your email when you registered.
            </p>
            <div className="signup-alert-actions">
              <button
                type="button"
                onClick={() => onResendVerification(email)}
                disabled={resendLoading}
                className="signup-resend-pill-btn"
              >
                {resendLoading ? 'Resending...' : 'Resend Verification Link'}
              </button>
              {resendStatus && (
                <span
                  role="status"
                  className={`signup-resend-status ${resendStatus.includes('resent') ? 'is-success' : 'is-error'}`}
                >
                  {resendStatus}
                </span>
              )}
            </div>
          </div>
        ) : (
          message && (
            <div className="signup-alert-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{message}</span>
            </div>
          )
        )}
      </form>
    </div>
  );
}
