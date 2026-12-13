'use client';

/**
 * @file SteppedLoginForm.jsx
 * @description Centered full-canvas liquid-glass Sign-In form with WebGL2 refracting
 * inputs, sliding checkbox, OAuth pill, and morphing action button.
 */
import { useRef, useState } from 'react';
import { AlertCircle, Check, Eye, EyeOff, Lock, Mail } from '../icons.jsx';
import { GlassActionButton } from '../liquid-glass/glass-action-button';
import { GlassButton } from '../liquid-glass/glass-button';
import { GoogleBrandIcon } from '../ui/GlassPrimitives.jsx';
import { BlurFade } from '../ui/MotionPrimitives.jsx';
import { LegalDisclaimer } from './LegalDisclaimer.jsx';
import { LiquidField } from './LiquidField.jsx';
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
  const pendingNavRef = useRef(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const isEmailNotConfirmed =
    message &&
    (message === 'email-not-confirmed' || message.toLowerCase().includes('email not confirmed'));

  const handleSignInAction = async () => {
    const cleanEmail = String(email || '').trim();
    const nextErrors = {};

    if (!cleanEmail) nextErrors.email = 'Please enter your email address.';
    else if (!isValidEmail(cleanEmail)) nextErrors.email = 'Enter a valid email address.';

    if (!password) nextErrors.password = 'Please enter your password.';

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      throw new Error('Validation failed');
    }

    setFieldErrors({});
    pendingNavRef.current = await onSubmit();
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
          <GlassButton
            material="clear"
            tint={0.12}
            pull={false}
            size="lg"
            onClick={onGoogleLogin}
            disabled={loading}
            icon={<GoogleBrandIcon size={18} />}
            iconPosition="start"
            aria-label="Sign in with Google"
            className="min-w-[12rem] px-8"
          >
            Google
          </GlassButton>
        </div>

        <div className="signup-divider">
          <span>OR</span>
        </div>
      </BlurFade>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.currentTarget.querySelector('[data-action-submit="true"]')?.click();
        }}
        className="signup-canvas-form"
        noValidate
      >
        <div className="signup-step-stack">
          <LiquidField
            id="login-email"
            name="email"
            type="email"
            label="Email address"
            hideLabel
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
            start={<Mail size={17} aria-hidden="true" />}
            error={fieldErrors.email}
          />

          <LiquidField
            id="login-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            label="Password"
            hideLabel
            clearable={false}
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
            start={<Lock size={17} aria-hidden="true" />}
            end={
              <button
                type="button"
                className="w365-glass-end-btn"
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

          <GlassActionButton
            data-action-submit="true"
            material="tinted"
            size="lg"
            disabled={loading}
            pendingLabel="Signing in"
            successLabel="Signed in"
            onAction={handleSignInAction}
            sweep={{
              change: () => {
                if (typeof pendingNavRef.current === 'function') {
                  pendingNavRef.current();
                } else {
                  onCompleteNavigation?.();
                }
              },
            }}
            className="w-full justify-between bg-neutral-900 text-white"
          >
            Sign in
          </GlassActionButton>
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
