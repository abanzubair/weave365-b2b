'use client';

/**
 * @file ForgotResetPasswordViews.jsx
 * @description Centered full-canvas Forgot Password & Set New Password views
 * using WebGL2 liquid-glass fields and action controls.
 */
import { AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail } from '../icons.jsx';
import { GlassActionButton } from '../liquid-glass/glass-action-button';
import { GlassButton } from '../liquid-glass/glass-button';
import { BlurFade } from '../ui/MotionPrimitives.jsx';
import { LiquidField } from './LiquidField.jsx';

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
            id="forgot-email"
            name="email"
            type="email"
            label="Your email"
            hideLabel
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
            start={<Mail size={17} aria-hidden="true" />}
          />

          <GlassActionButton
            data-action-submit="true"
            material="tinted"
            size="lg"
            disabled={loading}
            pendingLabel="Sending Link"
            successLabel="Link Sent"
            resetAfter={3500}
            onAction={() => onSubmit()}
            className="w-full justify-between bg-neutral-900 text-white"
          >
            Send Reset Link
          </GlassActionButton>

          <GlassButton
            material="clear"
            tint={0.12}
            size="sm"
            pull={false}
            icon={<ArrowLeft size={14} aria-hidden="true" />}
            iconPosition="start"
            onClick={onBackToLogin}
          >
            Back to Login
          </GlassButton>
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
            id="reset-new-password"
            name="new-password"
            type={showPassword ? 'text' : 'password'}
            label="New Password"
            hideLabel
            clearable={false}
            value={newPassword}
            onValueChange={onNewPasswordChange}
            placeholder="New Password"
            autoComplete="new-password"
            enterKeyHint="done"
            minLength={6}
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
          />

          <GlassActionButton
            data-action-submit="true"
            material="tinted"
            size="lg"
            disabled={loading}
            pendingLabel="Updating"
            successLabel="Updated"
            onAction={() => onSubmit()}
            className="w-full justify-between bg-neutral-900 text-white"
          >
            Update Password
          </GlassActionButton>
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
