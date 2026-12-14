'use client';

/**
 * @file SteppedLoginForm.jsx
 * @description Centered Sign-In form with accessible inputs, Google OAuth, and validation.
 */
import { useState } from 'react';
import { AlertCircle, ArrowRight, Check, Eye, EyeOff, Lock, Mail } from '../icons.jsx';
import { AuthButton, AuthInput, GoogleBrandIcon } from '../ui/AuthPrimitives.jsx';
import { BlurFade } from '../ui/MotionPrimitives.jsx';
import { LegalDisclaimer } from './LegalDisclaimer.jsx';
import { isValidEmail } from './signupHelpers.js';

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
  onCompleteNavigation,
}) {
  const [fieldErrors, setFieldErrors] = useState({});

  const isEmailNotConfirmed =
    message &&
    (message === 'email-not-confirmed' || message.toLowerCase().includes('email not confirmed'));

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const cleanEmail = String(email || '').trim();
    const nextErrors = {};

    if (!cleanEmail) nextErrors.email = 'Please enter your email address.';
    else if (!isValidEmail(cleanEmail)) nextErrors.email = 'Enter a valid email address.';

    if (!password) nextErrors.password = 'Please enter your password.';

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    try {
      const navFn = await onSubmit(e);
      if (typeof navFn === 'function') {
        navFn();
      } else {
        onCompleteNavigation?.();
      }
    } catch {
      // Error state & message are handled by SignupPage.
    }
  };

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
          <AuthButton
            variant="secondary"
            size="lg"
            onClick={onGoogleLogin}
            disabled={loading}
            aria-label="Sign in with Google"
            className="signup-google-oauth-btn"
          >
            <GoogleBrandIcon size={18} />
            <span>Google</span>
          </AuthButton>
        </div>

        <div className="signup-divider">
          <span>OR</span>
        </div>
      </BlurFade>

      <form onSubmit={handleFormSubmit} className="signup-canvas-form" noValidate>
        <div className="signup-step-stack">
          <AuthInput
            id="login-email"
            name="email"
            type="email"
            label="Email address"
            hideLabelVisually
            clearable
            value={email}
            onValueChange={(val) => {
              onEmailChange(val);
              if (fieldErrors.email && isValidEmail(val)) {
                setFieldErrors((prev) => ({ ...prev, email: '' }));
              }
            }}
            placeholder="Email"
            autoComplete="username"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="none"
            enterKeyHint="next"
            required
            clearLabel="Clear email"
            icon={<Mail size={17} aria-hidden="true" />}
            error={fieldErrors.email}
          />

          <AuthInput
            id="login-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            label="Password"
            hideLabelVisually
            value={password}
            onValueChange={(val) => {
              onPasswordChange(val);
              if (fieldErrors.password && val) {
                setFieldErrors((prev) => ({ ...prev, password: '' }));
              }
            }}
            placeholder="Password"
            autoComplete="current-password"
            enterKeyHint="done"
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
            error={fieldErrors.password}
          />

          <div className="signup-options-row">
            <label className={`signup-remember-label ${rememberMe ? 'is-checked' : ''}`}>
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => onToggleRememberMe(e.target.checked)}
                className="signup-remember-input"
              />
              <span className="signup-remember-box" aria-hidden="true">
                {rememberMe && <Check size={11} strokeWidth={3} />}
              </span>
              <span className="signup-remember-text">Remember me</span>
            </label>

            <button
              type="button"
              onClick={onForgotPassword}
              className="signup-forgot-btn"
            >
              Forgot password?
            </button>
          </div>

          <div className="signup-login-submit-row">
            <AuthButton
              type="button"
              variant="secondary"
              size="lg"
              disabled={loading}
              onClick={onSwitchToRegister}
              className="signup-login-signup-btn"
            >
              <span>Sign up</span>
            </AuthButton>

            <AuthButton
              type="submit"
              variant="primary"
              size="lg"
              split
              loading={loading}
              className="signup-login-submit-btn"
            >
              <span>{loading ? 'Signing in...' : 'Sign in'}</span>
              {!loading && <ArrowRight size={16} aria-hidden="true" />}
            </AuthButton>
          </div>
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
