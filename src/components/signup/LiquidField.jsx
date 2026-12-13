'use client';

/**
 * @file LiquidField.jsx
 * @description Shared UI SDK Field + WebGL2 liquid-glass GlassInput wrapper
 * for auth and onboarding forms. Configured for crystal-clear refraction over
 * the Silk backdrop with crisp specular rim highlights.
 */
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { GlassInput } from '../liquid-glass/glass-input';

const CLEAR_INPUT_OPTICS = {
  outlineColor: '#000000',
  outlineAlpha: 0.08,
  outlineWidth: 0.8,
  inner: 0.9,
  reflection: 1.0,
  caustic: 0.8,
  rim: 1.3,
  rimWidth: 1.15,
  mirror: 0,
  cursorLight: true,
  fresnel: 1.2,
  refraction: 2.0,
  bendDepth: 1.5,
  bendCurve: 1.2,
  dispersion: 0.6,
  saturation: 1.5,
  shadow: 1.0,
  shadowSoftness: 1.8,
  shadowOffset: 1.0,
  shadowFlush: false,
};

export function LiquidField({
  inputRef,
  id,
  name,
  label,
  hideLabel = false,
  labelSubtext = '',
  labelBadge = null,
  required = false,
  error = '',
  fullWidth = false,
  size = 'lg',
  material = 'clear',
  tint = 0.12,
  blur = 0.35,
  optics = CLEAR_INPUT_OPTICS,
  className = '',
  inputWrapperClassName = '',
  ...inputProps
}) {
  const fieldName = name || id;

  return (
    <Field
      name={fieldName}
      invalid={Boolean(error)}
      className={`w365-glass-field-wrap ${fullWidth ? 'w365-field--full' : ''} ${className}`.trim()}
    >
      {label && !hideLabel && (
        <div className="w365-glass-field-label-row">
          <FieldLabel htmlFor={id} className="w365-glass-field-label">
            <span>{label}</span>
            {required && (
              <span className="w365-field-required" aria-hidden="true">
                *
              </span>
            )}
            {labelSubtext && <span className="signup-label-subtext">{labelSubtext}</span>}
          </FieldLabel>
          {labelBadge}
        </div>
      )}

      {label && hideLabel && (
        <FieldLabel htmlFor={id} className="sr-only">
          {label}
        </FieldLabel>
      )}

      <GlassInput
        ref={inputRef}
        id={id}
        name={name}
        size={size}
        material={material}
        tint={tint}
        blur={blur}
        optics={optics}
        required={required}
        className={`w-full ${inputWrapperClassName}`.trim()}
        aria-invalid={error ? true : undefined}
        {...inputProps}
      />

      {error && (
        <p className="w365-glass-field-error" role="alert">
          {error}
        </p>
      )}
    </Field>
  );
}
