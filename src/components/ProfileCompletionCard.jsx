'use client';
import { useId } from 'react';
import { Check, ArrowRight, Sparkles } from './icons.jsx';
import '../styles/profileCompletion.css';

/**
 * Progressive profile completion progress card.
 * Uses native <progress> for accessibility and live updates as the user completes steps.
 */
export function ProfileCompletionCard({
  completion,
  titleOverride = null,
  subtitleOverride = null,
  onSelectStep = null,
  primaryActionLabel = null,
  onPrimaryAction = null,
  secondaryActionLabel = null,
  onSecondaryAction = null,
  compact = false,
}) {
  const headingId = useId();

  if (!completion) return null;

  const { percentage, remainingPercentage, isComplete, steps, nextStep } = completion;

  const defaultTitle = isComplete
    ? 'Profile 100% Complete'
    : `Your profile is ${percentage}% complete`;

  const defaultSubtitle = isComplete
    ? 'All profile details are saved. You have full access to your Weave 365 account.'
    : nextStep
      ? `Complete ${remainingPercentage}% more to finish your profile. Next up: ${nextStep.label} (+${nextStep.points}%).`
      : `Complete the remaining ${remainingPercentage}% to unlock all account benefits.`;

  return (
    <section
      className={`profile-completion-card ${isComplete ? 'is-complete' : ''}`}
      aria-labelledby={headingId}
    >
      <div className="profile-completion-header">
        <div className="profile-completion-heading-wrap">
          <h3 id={headingId} className="profile-completion-title">
            {titleOverride || defaultTitle}
          </h3>
          <p className="profile-completion-subtitle">
            {subtitleOverride || defaultSubtitle}
          </p>
        </div>

        <div className="profile-completion-badge" aria-hidden="true">
          {percentage}%
        </div>
      </div>

      <span className="profile-completion-sr-only" role="status" aria-live="polite">
        {`Profile is ${percentage}% complete.`}
      </span>

      {!compact && Array.isArray(steps) && steps.length > 0 && (
        <div className="profile-completion-steps">
          {steps.map((step) => {
            const clickable = typeof onSelectStep === 'function' && !step.completed;
            const Tag = clickable ? 'button' : 'div';
            return (
              <Tag
                key={step.id}
                type={clickable ? 'button' : undefined}
                onClick={clickable ? () => onSelectStep(step) : undefined}
                className={`profile-completion-step ${step.completed ? 'done' : ''}`}
              >
                <span className="profile-completion-step-icon" aria-hidden="true">
                  {step.completed ? <Check size={12} /> : null}
                </span>
                <span>{step.label}</span>
                {!step.completed && (
                  <span className="profile-completion-step-pts">+{step.points}%</span>
                )}
              </Tag>
            );
          })}
        </div>
      )}

      {(primaryActionLabel || secondaryActionLabel) && (
        <div className="profile-completion-actions">
          {primaryActionLabel && typeof onPrimaryAction === 'function' && (
            <button
              type="button"
              onClick={onPrimaryAction}
              className="profile-completion-primary-btn"
            >
              <span>{primaryActionLabel}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          )}
          {secondaryActionLabel && typeof onSecondaryAction === 'function' && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="profile-completion-secondary-btn"
            >
              {secondaryActionLabel}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
