'use client';

/**
 * @file GlassPrimitives.jsx
 * @description Reusable frosted-glass UI primitives (GlassButton, GlassInput, GlassSelect, GoogleBrandIcon)
 * engineered for Weave 365's design token system, React 19 ref props, and accessible form standards.
 */
import '../../styles/glassPrimitives.css';
import { useId } from 'react';
import { AlertCircle, Loader2 } from '../icons.jsx';

export function GoogleBrandIcon({ size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

export function GlassButton({
  variant = 'glass',
  size = 'default',
  fullWidth = false,
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  contentClassName = '',
  children,
  ref,
  ...props
}) {
  const classes = [
    'w365-glass-btn',
    `w365-glass-btn--${variant}`,
    `w365-glass-btn--${size}`,
    fullWidth ? 'w365-glass-btn--full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={classes}
      {...props}
    >
      <span className={`w365-glass-btn-inner ${contentClassName}`.trim()}>
        {loading && <Loader2 size={16} className="auth-spinner" aria-hidden="true" />}
        {children}
      </span>
    </button>
  );
}

export function GlassInput({
  id,
  name,
  label,
  hideLabelVisually = false,
  labelSubtext = '',
  labelBadge = null,
  required = false,
  type = 'text',
  value,
  onChange,
  onBlur,
  onKeyDown,
  placeholder = '',
  icon = null,
  collapseLeadingIcon = false,
  trailingAction = null,
  error = '',
  helperText = '',
  pill = true,
  fullWidth = false,
  disabled = false,
  readOnly = false,
  className = '',
  inputClassName = '',
  ref,
  ...inputProps
}) {
  const generatedId = useId();
  const inputId = id || `w365-input-${generatedId}`;
  const hintId = helperText ? `${inputId}-hint` : '';
  const errorId = error ? `${inputId}-error` : '';
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`w365-field ${fullWidth ? 'w365-field--full' : ''} ${className}`.trim()}>
      {label && hideLabelVisually ? (
        <label htmlFor={inputId} className="sr-only">
          {label}
        </label>
      ) : (
        label && (
          <div className="w365-field-label-row">
            <label htmlFor={inputId} className="w365-field-label">
              <span>{label}</span>
              {required && (
                <span className="w365-field-required" aria-hidden="true">
                  *
                </span>
              )}
            </label>
            {labelBadge || (labelSubtext ? <span className="w365-field-subtext">{labelSubtext}</span> : null)}
          </div>
        )
      )}

      <div
        className={[
          'w365-glass-input-shell',
          pill ? 'w365-glass-input-shell--pill' : '',
          error ? 'is-invalid' : '',
          disabled ? 'is-disabled' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {icon && (
          <span
            className={`w365-glass-input-leading ${collapseLeadingIcon ? 'is-collapsed' : ''}`.trim()}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}

        <input
          ref={ref}
          id={inputId}
          name={name}
          type={type}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={describedBy}
          className={`w365-glass-input-control ${inputClassName}`.trim()}
          {...inputProps}
        />

        {trailingAction && <div className="w365-glass-input-trailing">{trailingAction}</div>}
      </div>

      {helperText && !error && (
        <p id={hintId} className="w365-field-hint">
          {helperText}
        </p>
      )}

      {error && (
        <p id={errorId} className="w365-field-error" role="alert">
          <AlertCircle size={14} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export function GlassSelect({
  id,
  name,
  label,
  labelSubtext = '',
  required = false,
  value,
  onChange,
  children,
  error = '',
  helperText = '',
  fullWidth = false,
  disabled = false,
  className = '',
  selectClassName = '',
  ref,
  ...selectProps
}) {
  const generatedId = useId();
  const selectId = id || `w365-select-${generatedId}`;
  const hintId = helperText ? `${selectId}-hint` : '';
  const errorId = error ? `${selectId}-error` : '';
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`w365-field ${fullWidth ? 'w365-field--full' : ''} ${className}`.trim()}>
      {label && (
        <div className="w365-field-label-row">
          <label htmlFor={selectId} className="w365-field-label">
            <span>{label}</span>
            {required && (
              <span className="w365-field-required" aria-hidden="true">
                *
              </span>
            )}
          </label>
          {labelSubtext ? <span className="w365-field-subtext">{labelSubtext}</span> : null}
        </div>
      )}

      <select
        ref={ref}
        id={selectId}
        name={name}
        value={value}
        onChange={onChange}
        required={required}
        disabled={disabled}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={describedBy}
        className={`w365-glass-select-control ${selectClassName}`.trim()}
        {...selectProps}
      >
        {children}
      </select>

      {helperText && !error && (
        <p id={hintId} className="w365-field-hint">
          {helperText}
        </p>
      )}

      {error && (
        <p id={errorId} className="w365-field-error" role="alert">
          <AlertCircle size={14} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
