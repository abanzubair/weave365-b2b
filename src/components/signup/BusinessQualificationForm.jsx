'use client';

/**
 * @file BusinessQualificationForm.jsx
 * @description Progressive 5-step Business Qualification flow matching Weave 365's
 * centered Personal / Affiliate auth aesthetic.
 */
import { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check } from '../icons.jsx';
import { AuthButton } from '../ui/AuthPrimitives.jsx';
import { BlurFade } from '../ui/MotionPrimitives.jsx';
import { SignupRoleChipBanner } from './SignupRoleChipBanner.jsx';
import {
  BUSINESS_TYPES,
  BUSINESS_EXPERIENCE_OPTIONS,
  BUSINESS_BUDGET_OPTIONS,
  BUSINESS_SALES_CHANNELS,
  BUSINESS_PURCHASE_INTENT_OPTIONS,
} from './signupConstants.js';

const BUSINESS_STEPS = [
  {
    field: 'business_type',
    title: 'What best describes your business?',
    subtitle: 'Select the option that best fits your business model.',
    type: 'radio',
    options: BUSINESS_TYPES,
    errorMessage: 'Please select what best describes your business.',
  },
  {
    field: 'business_experience',
    title: 'How long have you been in business?',
    subtitle: 'This helps us tailor wholesale support for your stage.',
    type: 'radio',
    options: BUSINESS_EXPERIENCE_OPTIONS,
    errorMessage: 'Please select how long you have been in business.',
  },
  {
    field: 'monthly_budget',
    title: 'Monthly sourcing budget?',
    subtitle: 'What is your approximate monthly sourcing / purchase budget?',
    type: 'radio',
    options: BUSINESS_BUDGET_OPTIONS,
    errorMessage: 'Please select your approximate monthly sourcing budget.',
  },
  {
    field: 'sales_channels',
    title: 'Where do you currently sell?',
    subtitle: 'Select all channels that apply (at least one).',
    type: 'checkbox',
    options: BUSINESS_SALES_CHANNELS,
    errorMessage: 'Please select at least one sales channel where you sell.',
  },
  {
    field: 'purchase_intent',
    title: 'When is your first order?',
    subtitle: 'When do you expect to place your first order?',
    type: 'radio',
    options: BUSINESS_PURCHASE_INTENT_OPTIONS,
    errorMessage: 'Please select when you expect to place your first order.',
  },
];

export function BusinessQualificationForm({
  formData,
  onChange,
  onBack,
  onContinue,
  validationError,
  errorField,
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [stepError, setStepError] = useState('');

  useEffect(() => {
    if (!errorField) return;
    const idx = BUSINESS_STEPS.findIndex((s) => s.field === errorField);
    if (idx !== -1) {
      setStepIndex(idx);
    }
  }, [errorField]);

  const currentStep = BUSINESS_STEPS[stepIndex];
  const isLastStep = stepIndex === BUSINESS_STEPS.length - 1;
  const activeError = stepError || (errorField === currentStep.field ? validationError : '');

  const handleRadioSelect = (field, value) => {
    onChange(field, value);
    setStepError('');
  };

  const handleCheckboxToggle = (channelId) => {
    const current = Array.isArray(formData.sales_channels) ? [...formData.sales_channels] : [];
    const exists = current.includes(channelId);
    const next = exists ? current.filter((id) => id !== channelId) : [...current, channelId];
    onChange('sales_channels', next);
    setStepError('');
  };

  const handleNextStep = () => {
    const val = formData?.[currentStep.field];
    const hasValue =
      currentStep.type === 'checkbox'
        ? Array.isArray(val) && val.length > 0
        : Boolean(val);

    if (!hasValue) {
      setStepError(currentStep.errorMessage);
      return;
    }

    setStepError('');
    if (isLastStep) {
      onContinue();
    } else {
      setStepIndex((prev) => prev + 1);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handlePrevStep = () => {
    setStepError('');
    if (stepIndex > 0) {
      setStepIndex((prev) => prev - 1);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else {
      onBack();
    }
  };

  return (
    <div className="signup-canvas-stage is-roles">
      <div className="signup-stage-chip-row">
        <SignupRoleChipBanner userType="business" onBack={onBack} />
      </div>

      <span className="signup-qual-step-pill">
        Step {stepIndex + 1} of {BUSINESS_STEPS.length}
      </span>

      <BlurFade key={currentStep.field} className="signup-canvas-header">
        <h2 className="signup-canvas-title">{currentStep.title}</h2>
        <p className="signup-canvas-subtitle">{currentStep.subtitle}</p>
      </BlurFade>

      <div
        className="signup-entry-cards-grid"
        role={currentStep.type === 'radio' ? 'radiogroup' : 'group'}
        aria-label={currentStep.title}
      >
        {currentStep.options.map((item) => {
          if (currentStep.type === 'checkbox') {
            const isChecked =
              Array.isArray(formData.sales_channels) && formData.sales_channels.includes(item.id);
            return (
              <label
                key={item.id}
                className={`signup-entry-card signup-qual-step-option ${isChecked ? 'selected' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => handleCheckboxToggle(item.id)}
                  className="signup-qual-checkbox-input"
                />
                <span className="signup-qual-option-text">{item.label}</span>
                <span className="signup-qual-checkbox-box" aria-hidden="true">
                  {isChecked && <Check size={12} strokeWidth={3} />}
                </span>
              </label>
            );
          }

          const isSelected = formData?.[currentStep.field] === item.id;
          return (
            <label
              key={item.id}
              className={`signup-entry-card signup-qual-step-option ${isSelected ? 'selected' : ''}`}
            >
              <input
                type="radio"
                name={currentStep.field}
                value={item.id}
                checked={isSelected}
                onChange={() => handleRadioSelect(currentStep.field, item.id)}
                className="signup-qual-radio-input"
              />
              <span className="signup-qual-option-text">{item.label}</span>
              <span className="signup-qual-step-check" aria-hidden="true">
                {isSelected && <Check size={14} strokeWidth={2.5} />}
              </span>
            </label>
          );
        })}
      </div>

      {activeError && (
        <div className="signup-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{activeError}</span>
        </div>
      )}

      <div className="signup-step-actions">
        <AuthButton
          type="button"
          variant="primary"
          size="lg"
          fullWidth
          onClick={handleNextStep}
        >
          <span>{isLastStep ? 'Continue to Account Details' : 'Continue'}</span>
          <ArrowRight size={16} aria-hidden="true" />
        </AuthButton>

        <AuthButton
          type="button"
          variant="ghost"
          size="sm"
          onClick={handlePrevStep}
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>{stepIndex === 0 ? 'Change account type' : 'Go back'}</span>
        </AuthButton>
      </div>
    </div>
  );
}
