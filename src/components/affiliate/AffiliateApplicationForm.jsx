/**
 * @file AffiliateApplicationForm.jsx
 * @description Industry-standard 4-step Affiliate Partner Application Form
 * combining Personal Information, Marketing Profile, Affiliate Experience,
 * Partner Code & Payout Setup, and Application Declaration.
 */
'use client';

import { useState, useEffect, useRef, useId } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Loader2,
  ShieldCheck,
} from '../icons.jsx';
import {
  AFFILIATE_STEPS,
  AFFILIATE_COUNTRY_OPTIONS,
  PRIMARY_PROMOTION_CHANNELS,
  AUDIENCE_SIZE_OPTIONS,
  AFFILIATE_EXPERIENCE_OPTIONS,
  PROMOTION_METHOD_OPTIONS,
  INITIAL_AFFILIATE_APPLICATION,
  normalizeAffiliateUrl,
  validateAffiliateStep,
  validateAllAffiliateSteps,
} from './affiliateConstants.js';
import '../../styles/affiliateApplicationForm.css';

function getDraftStorageKey(userId) {
  return userId ? `weave365_affiliate_app_draft_${userId}` : null;
}

function buildDefaultReferralSlug(fullName, businessName) {
  const source = fullName || businessName || '';
  if (!source) return '';
  return source
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 10);
}

export function AffiliateApplicationForm({
  user,
  buyerProfile,
  submitting = false,
  serverError = '',
  onSubmit,
}) {
  const uid = useId();
  const headingRef = useRef(null);
  const liveAnnouncerRef = useRef(null);

  const prefilledFullName = String(
    buyerProfile?.full_name ||
      user?.user_metadata?.full_name ||
      user?.user_metadata?.name ||
      ''
  ).trim();
  const prefilledEmail = String(user?.email || buyerProfile?.email || '').trim();
  const rawCountry = String(buyerProfile?.country || 'India').trim() || 'India';
  const isKnownCountry = AFFILIATE_COUNTRY_OPTIONS.includes(rawCountry);

  const [currentStep, setCurrentStep] = useState(1);
  const [highestStepReached, setHighestStepReached] = useState(1);
  const [fieldErrors, setFieldErrors] = useState({});
  const [touchedFields, setTouchedFields] = useState({});
  const [localError, setLocalError] = useState('');
  const [showTiers, setShowTiers] = useState(false);

  const [formData, setFormData] = useState(() => {
    const base = {
      ...INITIAL_AFFILIATE_APPLICATION,
      fullName: prefilledFullName,
      email: prefilledEmail,
      country: isKnownCountry ? rawCountry : 'Other',
      customCountry: isKnownCountry ? '' : rawCountry,
      referralCode: buildDefaultReferralSlug(prefilledFullName, buyerProfile?.business_name),
    };

    if (typeof window !== 'undefined' && user?.id) {
      try {
        const raw = sessionStorage.getItem(getDraftStorageKey(user.id));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            return {
              ...base,
              ...parsed.formData,
              fullName: parsed.formData?.fullName || base.fullName,
              email: parsed.formData?.email || base.email,
              country: parsed.formData?.country || base.country,
              referralCode: parsed.formData?.referralCode || base.referralCode,
            };
          }
        }
      } catch {
        // Ignore storage errors
      }
    }
    return base;
  });

  // Restore saved step if draft exists
  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id) return;
    try {
      const raw = sessionStorage.getItem(getDraftStorageKey(user.id));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.currentStep >= 1 && parsed?.currentStep <= 4) {
          setCurrentStep(parsed.currentStep);
          setHighestStepReached(Math.max(parsed.currentStep, parsed.highestStepReached || 1));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [user?.id]);

  // Keep prefilled values synced if user/profile finishes loading after mount
  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      fullName: prev.fullName || prefilledFullName,
      email: prev.email || prefilledEmail,
      referralCode: prev.referralCode || buildDefaultReferralSlug(prefilledFullName, buyerProfile?.business_name),
    }));
  }, [prefilledFullName, prefilledEmail, buyerProfile?.business_name]);

  // Persist draft in sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id) return;
    try {
      sessionStorage.setItem(
        getDraftStorageKey(user.id),
        JSON.stringify({
          currentStep,
          highestStepReached,
          formData,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [user?.id, currentStep, highestStepReached, formData]);

  const activeStepMeta = AFFILIATE_STEPS.find((s) => s.id === currentStep) || AFFILIATE_STEPS[0];

  const fieldIdMap = {
    fullName: `${uid}-full-name`,
    email: `${uid}-email`,
    country: `${uid}-country`,
    customCountry: `${uid}-custom-country`,
    primaryChannel: `${uid}-channel-0`,
    primaryUrl: `${uid}-primary-url`,
    audienceSize: `${uid}-audience-0`,
    experience: `${uid}-experience-0`,
    promotionMethods: `${uid}-promo-0`,
    additionalLink: `${uid}-additional-link`,
    motivation: `${uid}-motivation`,
    referralCode: `${uid}-referral-code`,
    upiId: `${uid}-upi-id`,
    bankName: `${uid}-bank-name`,
    accountNumber: `${uid}-account-number`,
    ifsc: `${uid}-ifsc`,
    declarationAccepted: `${uid}-declaration`,
  };

  const focusField = (fieldName) => {
    const targetId = fieldIdMap[fieldName];
    if (!targetId || typeof document === 'undefined') return;
    requestAnimationFrame(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus({ preventScroll: true });
      }
    });
  };

  const focusStepHeading = () => {
    requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: false });
    });
  };

  const announce = (msg) => {
    if (liveAnnouncerRef.current) {
      liveAnnouncerRef.current.textContent = msg;
    }
  };

  const updateField = (field, value) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (fieldErrors[field]) {
        const res = validateAffiliateStep(currentStep, next);
        if (!res.errors[field]) {
          setFieldErrors((errs) => {
            const copy = { ...errs };
            delete copy[field];
            return copy;
          });
        }
      }
      return next;
    });
    if (localError) setLocalError('');
  };

  const handleFieldBlur = (field) => {
    setTouchedFields((prev) => ({ ...prev, [field]: true }));
    const res = validateAffiliateStep(currentStep, formData);
    setFieldErrors((prev) => {
      const copy = { ...prev };
      if (res.errors[field]) {
        copy[field] = res.errors[field];
      } else {
        delete copy[field];
      }
      return copy;
    });
  };

  const handleTogglePromotionMethod = (method) => {
    const current = Array.isArray(formData.promotionMethods) ? formData.promotionMethods : [];
    const next = current.includes(method)
      ? current.filter((m) => m !== method)
      : [...current, method];
    updateField('promotionMethods', next);
  };

  const handleNextStep = () => {
    const validation = validateAffiliateStep(currentStep, formData);
    if (!validation.isValid) {
      setFieldErrors(validation.errors);
      setLocalError('Please complete the required fields highlighted below before continuing.');
      announce(validation.errors[validation.firstErrorField] || 'Please fix form errors.');
      focusField(validation.firstErrorField);
      return;
    }

    setFieldErrors({});
    setLocalError('');
    const nextStep = Math.min(4, currentStep + 1);
    setCurrentStep(nextStep);
    setHighestStepReached((prev) => Math.max(prev, nextStep));
    focusStepHeading();
  };

  const handlePreviousStep = () => {
    setFieldErrors({});
    setLocalError('');
    const prevStep = Math.max(1, currentStep - 1);
    setCurrentStep(prevStep);
    focusStepHeading();
  };

  const handleJumpToStep = (targetStep) => {
    if (targetStep === currentStep || targetStep > highestStepReached) return;
    if (targetStep > currentStep) {
      const validation = validateAffiliateStep(currentStep, formData);
      if (!validation.isValid) {
        setFieldErrors(validation.errors);
        setLocalError('Please complete the current step before jumping ahead.');
        focusField(validation.firstErrorField);
        return;
      }
    }
    setFieldErrors({});
    setLocalError('');
    setCurrentStep(targetStep);
    focusStepHeading();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    if (currentStep < 4) {
      handleNextStep();
      return;
    }

    const fullCheck = validateAllAffiliateSteps(formData);
    if (!fullCheck.isValid) {
      if (fullCheck.failedStep && fullCheck.failedStep !== currentStep) {
        setCurrentStep(fullCheck.failedStep);
      }
      setFieldErrors(fullCheck.errors);
      setLocalError('Please complete all required fields before submitting.');
      announce(fullCheck.errors[fullCheck.firstErrorField] || 'Please fix form errors.');
      focusField(fullCheck.firstErrorField);
      return;
    }

    setFieldErrors({});
    setLocalError('');

    const resolvedCountry =
      formData.country === 'Other'
        ? String(formData.customCountry || '').trim()
        : String(formData.country || '').trim();

    const cleanCode = String(formData.referralCode || '').trim().toUpperCase();
    const paymentDetails =
      formData.payoutMethod === 'upi'
        ? { payout_method: 'upi', upi_id: String(formData.upiId || '').trim() }
        : {
            payout_method: 'bank',
            bank_name: String(formData.bankName || '').trim(),
            account_number: String(formData.accountNumber || '').trim(),
            ifsc: String(formData.ifsc || '').trim().toUpperCase(),
          };

    const applicationDetails = {
      personal_info: {
        full_name: String(formData.fullName || '').trim(),
        email: String(formData.email || '').trim(),
        country: resolvedCountry,
      },
      marketing_profile: {
        primary_channel: formData.primaryChannel,
        ...(formData.primaryChannel === 'Other' && formData.otherChannelNote?.trim()
          ? { other_channel_note: formData.otherChannelNote.trim() }
          : {}),
        primary_url: normalizeAffiliateUrl(formData.primaryUrl),
        audience_size: formData.audienceSize,
      },
      affiliate_experience: {
        experience_level: formData.experience,
        promotion_methods: formData.promotionMethods,
        additional_link: normalizeAffiliateUrl(formData.additionalLink) || null,
        motivation: String(formData.motivation || '').trim(),
      },
      declaration: {
        confirmed_accurate_and_terms_agreed: true,
        submitted_at: new Date().toISOString(),
      },
    };

    const ok = await onSubmit?.({
      referralCode: cleanCode,
      paymentDetails,
      applicationDetails,
    });

    if (ok && typeof window !== 'undefined' && user?.id) {
      try {
        sessionStorage.removeItem(getDraftStorageKey(user.id));
      } catch {
        // Ignore storage errors
      }
    }
  };

  const renderError = (field) => {
    const msg = fieldErrors[field];
    if (!msg) return null;
    return (
      <span id={`${uid}-err-${field}`} className="aff-field-error">
        <AlertCircle size={14} aria-hidden="true" />
        <span>{msg}</span>
      </span>
    );
  };

  const activeErrorMessage = localError || serverError;
  const previewOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://www.weave365.com';

  return (
    <div className="aff-app-shell">
      <div ref={liveAnnouncerRef} aria-live="polite" className="aff-visually-hidden" />

      <div className="aff-app-intro">
        <h2 className="aff-app-main-title">Apply for the Affiliate Partner Program</h2>
        <p className="aff-app-main-desc">
          Complete your 4-step application to unlock your custom referral code and tracked partner links.
        </p>

        {/* Minimal Commission Highlight + Expandable Tiers */}
        <div className="aff-commission-bar-wrap">
          <div className="aff-commission-bar">
            <div className="aff-commission-highlights">
              <span className="aff-commission-pill">2%–10% Tiered B2B</span>
              <span className="aff-commission-dot" aria-hidden="true">•</span>
              <span>5.0% starting rate</span>
              <span className="aff-commission-dot" aria-hidden="true">•</span>
              <span>30-day attribution</span>
            </div>
            <button
              type="button"
              className="aff-tiers-toggle-btn"
              aria-expanded={showTiers}
              aria-controls={`${uid}-tiers-panel`}
              onClick={() => setShowTiers((prev) => !prev)}
            >
              <span>{showTiers ? 'Hide tiers' : 'View tiers'}</span>
              <ChevronDown
                size={14}
                aria-hidden="true"
                style={{
                  transform: showTiers ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.18s ease',
                }}
              />
            </button>
          </div>

          {showTiers && (
            <div id={`${uid}-tiers-panel`} className="aff-tier-summary">
              <div className="aff-tier-summary-rows">
                <div className="aff-tier-summary-row">
                  <span>
                    <strong>Tier 1</strong> · Reseller &amp; Boutique Starter (Online catalog)
                  </span>
                  <span className="aff-tier-rate">5% – 7%</span>
                </div>
                <div className="aff-tier-summary-row">
                  <span>
                    <strong>Tier 2</strong> · Wholesale &amp; Retail Bulk (₹50k – ₹3L)
                  </span>
                  <span className="aff-tier-rate">3% – 5%</span>
                </div>
                <div className="aff-tier-summary-row">
                  <span>
                    <strong>Tier 3</strong> · Export, Private Label &amp; Custom POs (₹3L+)
                  </span>
                  <span className="aff-tier-rate">2% – 3%</span>
                </div>
                <div className="aff-tier-summary-row">
                  <span>
                    <strong>Volume Bonus</strong> · Monthly referred GMV &gt; ₹5,00,000
                  </span>
                  <span className="aff-tier-rate is-bonus">+1% – 2% (10% cap)</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Minimal Horizontal Progress Stepper */}
      <nav className="aff-stepper-nav" aria-label="Affiliate application progress">
        <ol className="aff-stepper-list">
          {AFFILIATE_STEPS.map((step) => {
            const isActive = step.id === currentStep;
            const isCompleted =
              step.id < currentStep ||
              (step.id <= highestStepReached && !isActive && validateAffiliateStep(step.id, formData).isValid);
            const canClick = step.id <= highestStepReached && !submitting;

            return (
              <li
                key={step.id}
                className={`aff-stepper-item ${isActive ? 'is-active' : ''} ${isCompleted ? 'is-completed' : ''}`}
              >
                <button
                  type="button"
                  className="aff-stepper-btn"
                  aria-current={isActive ? 'step' : undefined}
                  disabled={!canClick}
                  onClick={() => handleJumpToStep(step.id)}
                >
                  <span className="aff-stepper-num" aria-hidden="true">
                    {isCompleted ? <Check size={12} strokeWidth={3} /> : step.id}
                  </span>
                  <span className="aff-stepper-label">{step.shortTitle}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Active Step Form */}
      <form
        onSubmit={handleSubmit}
        noValidate
        aria-labelledby={`${uid}-step-heading`}
        className="aff-step-card"
      >
        <div className="aff-step-header">
          <span className="aff-step-kicker">Step {currentStep} of 4</span>
          <h3
            id={`${uid}-step-heading`}
            ref={headingRef}
            tabIndex={-1}
            className="aff-step-heading"
          >
            {activeStepMeta.title}
          </h3>
          <p className="aff-step-subtitle">{activeStepMeta.subtitle}</p>
        </div>

        {/* ===================================================================
            STEP 1 – PERSONAL INFORMATION
           =================================================================== */}
        {currentStep === 1 && (
          <div className="aff-fields-stack">
            <div className="aff-field">
              <label className="aff-label" htmlFor={fieldIdMap.fullName}>
                <span>
                  Full Name <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </label>
              <input
                id={fieldIdMap.fullName}
                name="fullName"
                type="text"
                value={formData.fullName}
                onChange={(e) => updateField('fullName', e.target.value)}
                onBlur={() => handleFieldBlur('fullName')}
                placeholder="Enter your full name"
                autoComplete="name"
                enterKeyHint="next"
                required
                aria-invalid={fieldErrors.fullName ? 'true' : 'false'}
                aria-describedby={fieldErrors.fullName ? `${uid}-err-fullName` : undefined}
                className={`aff-input ${fieldErrors.fullName ? 'is-invalid' : ''}`}
              />
              {renderError('fullName')}
            </div>

            <div className="aff-field">
              <label className="aff-label" htmlFor={fieldIdMap.email}>
                <span>
                  Email Address <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </label>
              <input
                id={fieldIdMap.email}
                name="email"
                type="email"
                value={formData.email}
                onChange={(e) => updateField('email', e.target.value)}
                onBlur={() => handleFieldBlur('email')}
                placeholder="you@example.com"
                autoComplete="email"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                enterKeyHint="next"
                required
                aria-invalid={fieldErrors.email ? 'true' : 'false'}
                aria-describedby={fieldErrors.email ? `${uid}-err-email` : undefined}
                className={`aff-input ${fieldErrors.email ? 'is-invalid' : ''}`}
              />
              {renderError('email')}
            </div>

            <div className="aff-field">
              <label className="aff-label" htmlFor={fieldIdMap.country}>
                <span>
                  Country <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </label>
              <select
                id={fieldIdMap.country}
                name="country"
                value={formData.country}
                onChange={(e) => updateField('country', e.target.value)}
                onBlur={() => handleFieldBlur('country')}
                autoComplete="country-name"
                required
                aria-invalid={fieldErrors.country ? 'true' : 'false'}
                aria-describedby={fieldErrors.country ? `${uid}-err-country` : undefined}
                className={`aff-select ${fieldErrors.country ? 'is-invalid' : ''}`}
              >
                <option value="">Select your country</option>
                {AFFILIATE_COUNTRY_OPTIONS.map((countryName) => (
                  <option key={countryName} value={countryName}>
                    {countryName}
                  </option>
                ))}
              </select>
              {renderError('country')}

              {formData.country === 'Other' && (
                <div style={{ marginTop: '0.5rem' }}>
                  <label className="aff-label" htmlFor={fieldIdMap.customCountry}>
                    <span>
                      Specify Country <span className="aff-required-mark" aria-hidden="true">*</span>
                    </span>
                  </label>
                  <input
                    id={fieldIdMap.customCountry}
                    name="customCountry"
                    type="text"
                    value={formData.customCountry}
                    onChange={(e) => updateField('customCountry', e.target.value)}
                    onBlur={() => handleFieldBlur('customCountry')}
                    placeholder="Enter your country name"
                    autoComplete="country-name"
                    enterKeyHint="next"
                    required
                    aria-invalid={fieldErrors.customCountry ? 'true' : 'false'}
                    aria-describedby={fieldErrors.customCountry ? `${uid}-err-customCountry` : undefined}
                    className={`aff-input ${fieldErrors.customCountry ? 'is-invalid' : ''}`}
                  />
                  {renderError('customCountry')}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ===================================================================
            STEP 2 – MARKETING PROFILE
           =================================================================== */}
        {currentStep === 2 && (
          <div className="aff-fields-stack">
            <fieldset className="aff-fieldset">
              <legend className="aff-legend">
                <span>
                  Where do you primarily promote products?{' '}
                  <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </legend>
              <div className="aff-choice-grid" role="radiogroup" aria-label="Primary promotional channel">
                {PRIMARY_PROMOTION_CHANNELS.map((channel, idx) => {
                  const isSelected = formData.primaryChannel === channel;
                  const inputId = idx === 0 ? fieldIdMap.primaryChannel : `${uid}-channel-${idx}`;
                  return (
                    <label
                      key={channel}
                      htmlFor={inputId}
                      className={`aff-choice-option ${isSelected ? 'is-selected' : ''}`}
                    >
                      <input
                        id={inputId}
                        type="radio"
                        name="primaryChannel"
                        value={channel}
                        checked={isSelected}
                        onChange={() => updateField('primaryChannel', channel)}
                        className="aff-choice-native"
                      />
                      <span className="aff-radio-indicator" aria-hidden="true">
                        <span className="aff-radio-dot" />
                      </span>
                      <span className="aff-choice-text">{channel}</span>
                    </label>
                  );
                })}
              </div>
              {renderError('primaryChannel')}

              {formData.primaryChannel === 'Other' && (
                <div style={{ marginTop: '0.4rem' }}>
                  <label className="aff-label" htmlFor={`${uid}-other-channel`}>
                    <span>Specify Promotional Channel</span>
                    <span className="aff-optional-tag">(Optional)</span>
                  </label>
                  <input
                    id={`${uid}-other-channel`}
                    name="otherChannelNote"
                    type="text"
                    value={formData.otherChannelNote}
                    onChange={(e) => updateField('otherChannelNote', e.target.value)}
                    placeholder="e.g. Offline trade network, Pinterest, Podcast"
                    className="aff-input"
                  />
                </div>
              )}
            </fieldset>

            <div className="aff-field">
              <label className="aff-label" htmlFor={fieldIdMap.primaryUrl}>
                <span>
                  Primary Social Media / Website URL{' '}
                  <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </label>
              <span id={`${uid}-url-hint`} className="aff-hint">
                Share the main page, channel, or website where you will promote Weave 365.
              </span>
              <input
                id={fieldIdMap.primaryUrl}
                name="primaryUrl"
                type="url"
                value={formData.primaryUrl}
                onChange={(e) => updateField('primaryUrl', e.target.value)}
                onBlur={(e) => {
                  const normalized = normalizeAffiliateUrl(e.target.value);
                  if (normalized !== e.target.value) {
                    updateField('primaryUrl', normalized);
                  }
                  handleFieldBlur('primaryUrl');
                }}
                placeholder="https://instagram.com/yourhandle or https://yourwebsite.com"
                autoComplete="url"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                enterKeyHint="next"
                required
                aria-invalid={fieldErrors.primaryUrl ? 'true' : 'false'}
                aria-describedby={
                  fieldErrors.primaryUrl ? `${uid}-url-hint ${uid}-err-primaryUrl` : `${uid}-url-hint`
                }
                className={`aff-input ${fieldErrors.primaryUrl ? 'is-invalid' : ''}`}
              />
              {renderError('primaryUrl')}
            </div>

            <fieldset className="aff-fieldset">
              <legend className="aff-legend">
                <span>
                  Approximate Audience Size{' '}
                  <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </legend>
              <div className="aff-choice-grid" role="radiogroup" aria-label="Approximate Audience Size">
                {AUDIENCE_SIZE_OPTIONS.map((size, idx) => {
                  const isSelected = formData.audienceSize === size;
                  const inputId = idx === 0 ? fieldIdMap.audienceSize : `${uid}-audience-${idx}`;
                  return (
                    <label
                      key={size}
                      htmlFor={inputId}
                      className={`aff-choice-option ${isSelected ? 'is-selected' : ''}`}
                    >
                      <input
                        id={inputId}
                        type="radio"
                        name="audienceSize"
                        value={size}
                        checked={isSelected}
                        onChange={() => updateField('audienceSize', size)}
                        className="aff-choice-native"
                      />
                      <span className="aff-radio-indicator" aria-hidden="true">
                        <span className="aff-radio-dot" />
                      </span>
                      <span className="aff-choice-text">{size}</span>
                    </label>
                  );
                })}
              </div>
              {renderError('audienceSize')}
            </fieldset>
          </div>
        )}

        {/* ===================================================================
            STEP 3 – AFFILIATE EXPERIENCE
           =================================================================== */}
        {currentStep === 3 && (
          <div className="aff-fields-stack">
            <fieldset className="aff-fieldset">
              <legend className="aff-legend">
                <span>
                  What is your affiliate marketing experience?{' '}
                  <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </legend>
              <div className="aff-choice-grid" role="radiogroup" aria-label="Affiliate marketing experience">
                {AFFILIATE_EXPERIENCE_OPTIONS.map((exp, idx) => {
                  const isSelected = formData.experience === exp;
                  const inputId = idx === 0 ? fieldIdMap.experience : `${uid}-experience-${idx}`;
                  return (
                    <label
                      key={exp}
                      htmlFor={inputId}
                      className={`aff-choice-option ${isSelected ? 'is-selected' : ''}`}
                    >
                      <input
                        id={inputId}
                        type="radio"
                        name="experience"
                        value={exp}
                        checked={isSelected}
                        onChange={() => updateField('experience', exp)}
                        className="aff-choice-native"
                      />
                      <span className="aff-radio-indicator" aria-hidden="true">
                        <span className="aff-radio-dot" />
                      </span>
                      <span className="aff-choice-text">{exp}</span>
                    </label>
                  );
                })}
              </div>
              {renderError('experience')}
            </fieldset>

            <fieldset className="aff-fieldset">
              <legend className="aff-legend">
                <span>
                  How will you promote Weave 365 products?{' '}
                  <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </legend>
              <span className="aff-hint">Select all methods you plan to use (at least one).</span>
              <div className="aff-choice-grid">
                {PROMOTION_METHOD_OPTIONS.map((method, idx) => {
                  const isChecked =
                    Array.isArray(formData.promotionMethods) &&
                    formData.promotionMethods.includes(method);
                  const inputId = idx === 0 ? fieldIdMap.promotionMethods : `${uid}-promo-${idx}`;
                  return (
                    <label
                      key={method}
                      htmlFor={inputId}
                      className={`aff-choice-option ${isChecked ? 'is-selected' : ''}`}
                    >
                      <input
                        id={inputId}
                        type="checkbox"
                        name="promotionMethods"
                        value={method}
                        checked={isChecked}
                        onChange={() => handleTogglePromotionMethod(method)}
                        className="aff-choice-native"
                      />
                      <span className="aff-checkbox-indicator" aria-hidden="true">
                        {isChecked && <Check size={12} strokeWidth={3} />}
                      </span>
                      <span className="aff-choice-text">{method}</span>
                    </label>
                  );
                })}
              </div>
              {renderError('promotionMethods')}
            </fieldset>

            <div className="aff-field">
              <label className="aff-label" htmlFor={fieldIdMap.additionalLink}>
                <span>Website or Additional Social Media Link</span>
                <span className="aff-optional-tag">(Optional)</span>
              </label>
              <input
                id={fieldIdMap.additionalLink}
                name="additionalLink"
                type="url"
                value={formData.additionalLink}
                onChange={(e) => updateField('additionalLink', e.target.value)}
                onBlur={(e) => {
                  const normalized = normalizeAffiliateUrl(e.target.value);
                  if (normalized !== e.target.value) {
                    updateField('additionalLink', normalized);
                  }
                  handleFieldBlur('additionalLink');
                }}
                placeholder="https://youtube.com/@yourchannel or https://yourblog.com"
                autoComplete="url"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                enterKeyHint="next"
                aria-invalid={fieldErrors.additionalLink ? 'true' : 'false'}
                aria-describedby={fieldErrors.additionalLink ? `${uid}-err-additionalLink` : undefined}
                className={`aff-input ${fieldErrors.additionalLink ? 'is-invalid' : ''}`}
              />
              {renderError('additionalLink')}
            </div>

            <div className="aff-field">
              <label className="aff-label" htmlFor={fieldIdMap.motivation}>
                <span>
                  Why do you want to become a Weave 365 Affiliate?{' '}
                  <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </label>
              <textarea
                id={fieldIdMap.motivation}
                name="motivation"
                value={formData.motivation}
                onChange={(e) => updateField('motivation', e.target.value)}
                onBlur={() => handleFieldBlur('motivation')}
                placeholder="Tell us about your audience, textile/boutique network, or how you plan to introduce wholesale buyers to Weave 365..."
                required
                aria-invalid={fieldErrors.motivation ? 'true' : 'false'}
                aria-describedby={fieldErrors.motivation ? `${uid}-err-motivation` : undefined}
                className={`aff-textarea ${fieldErrors.motivation ? 'is-invalid' : ''}`}
              />
              {renderError('motivation')}
            </div>
          </div>
        )}

        {/* ===================================================================
            STEP 4 – PAYOUT SETUP & APPLICATION DECLARATION
           =================================================================== */}
        {currentStep === 4 && (
          <div className="aff-fields-stack">
            {/* Existing Required Field 1: Desired Referral Code */}
            <div className="aff-field">
              <label className="aff-label" htmlFor={fieldIdMap.referralCode}>
                <span>
                  Desired Referral Code <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </label>
              <span id={`${uid}-code-help`} className="aff-hint">
                Minimum 3 alphanumeric characters (uppercase letters &amp; numbers).
              </span>
              <input
                id={fieldIdMap.referralCode}
                name="referral_code"
                type="text"
                placeholder="e.g. VARANASI5"
                value={formData.referralCode}
                onChange={(e) =>
                  updateField(
                    'referralCode',
                    e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                  )
                }
                onBlur={() => handleFieldBlur('referralCode')}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                minLength={3}
                maxLength={24}
                enterKeyHint="next"
                required
                aria-invalid={fieldErrors.referralCode ? 'true' : 'false'}
                aria-describedby={
                  fieldErrors.referralCode
                    ? `${uid}-code-help ${uid}-err-referralCode`
                    : `${uid}-code-help`
                }
                className={`aff-input ${fieldErrors.referralCode ? 'is-invalid' : ''}`}
              />
              {renderError('referralCode')}
              {formData.referralCode.length >= 3 && (
                <div className="aff-code-preview">
                  <span>Your referral link preview:</span>
                  <code>{`${previewOrigin}/?ref=${formData.referralCode}`}</code>
                </div>
              )}
            </div>

            {/* Existing Required Field 2: Payout Method */}
            <div className="aff-field">
              <span id={`${uid}-payout-label`} className="aff-label">
                <span>
                  Payout Method <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </span>
              <div
                role="group"
                aria-labelledby={`${uid}-payout-label`}
                className="aff-payout-grid"
              >
                <button
                  type="button"
                  aria-pressed={formData.payoutMethod === 'upi'}
                  onClick={() => updateField('payoutMethod', 'upi')}
                  className={`aff-payout-btn ${formData.payoutMethod === 'upi' ? 'is-selected' : ''}`}
                >
                  UPI ID (India)
                </button>
                <button
                  type="button"
                  aria-pressed={formData.payoutMethod === 'bank'}
                  onClick={() => updateField('payoutMethod', 'bank')}
                  className={`aff-payout-btn ${formData.payoutMethod === 'bank' ? 'is-selected' : ''}`}
                >
                  Bank / SWIFT / Wise
                </button>
              </div>
            </div>

            {formData.payoutMethod === 'upi' ? (
              <div className="aff-field">
                <label className="aff-label" htmlFor={fieldIdMap.upiId}>
                  <span>
                    UPI ID <span className="aff-required-mark" aria-hidden="true">*</span>
                  </span>
                </label>
                <input
                  id={fieldIdMap.upiId}
                  name="upi_id"
                  type="text"
                  placeholder="yourname@bank"
                  value={formData.upiId}
                  onChange={(e) => updateField('upiId', e.target.value)}
                  onBlur={() => handleFieldBlur('upiId')}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="done"
                  required
                  aria-invalid={fieldErrors.upiId ? 'true' : 'false'}
                  aria-describedby={fieldErrors.upiId ? `${uid}-err-upiId` : undefined}
                  className={`aff-input ${fieldErrors.upiId ? 'is-invalid' : ''}`}
                />
                {renderError('upiId')}
              </div>
            ) : (
              <div className="aff-bank-fields">
                <div className="aff-field">
                  <label className="aff-label" htmlFor={fieldIdMap.bankName}>
                    <span>
                      Bank / Wise Institution Name{' '}
                      <span className="aff-required-mark" aria-hidden="true">*</span>
                    </span>
                  </label>
                  <input
                    id={fieldIdMap.bankName}
                    name="bank_name"
                    type="text"
                    placeholder="Bank Name (e.g. HDFC Bank or Wise)"
                    value={formData.bankName}
                    onChange={(e) => updateField('bankName', e.target.value)}
                    onBlur={() => handleFieldBlur('bankName')}
                    enterKeyHint="next"
                    required
                    aria-invalid={fieldErrors.bankName ? 'true' : 'false'}
                    aria-describedby={fieldErrors.bankName ? `${uid}-err-bankName` : undefined}
                    className={`aff-input ${fieldErrors.bankName ? 'is-invalid' : ''}`}
                  />
                  {renderError('bankName')}
                </div>

                <div className="aff-field">
                  <label className="aff-label" htmlFor={fieldIdMap.accountNumber}>
                    <span>
                      Account Number / IBAN{' '}
                      <span className="aff-required-mark" aria-hidden="true">*</span>
                    </span>
                  </label>
                  <input
                    id={fieldIdMap.accountNumber}
                    name="account_number"
                    type="text"
                    placeholder="Bank Account Number / IBAN"
                    value={formData.accountNumber}
                    onChange={(e) => updateField('accountNumber', e.target.value)}
                    onBlur={() => handleFieldBlur('accountNumber')}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    aria-invalid={fieldErrors.accountNumber ? 'true' : 'false'}
                    aria-describedby={fieldErrors.accountNumber ? `${uid}-err-accountNumber` : undefined}
                    className={`aff-input ${fieldErrors.accountNumber ? 'is-invalid' : ''}`}
                  />
                  {renderError('accountNumber')}
                </div>

                <div className="aff-field">
                  <label className="aff-label" htmlFor={fieldIdMap.ifsc}>
                    <span>
                      IFSC / SWIFT Code{' '}
                      <span className="aff-required-mark" aria-hidden="true">*</span>
                    </span>
                  </label>
                  <input
                    id={fieldIdMap.ifsc}
                    name="ifsc_or_swift"
                    type="text"
                    placeholder="11-digit IFSC (India) or SWIFT/BIC (Export)"
                    value={formData.ifsc}
                    onChange={(e) => updateField('ifsc', e.target.value.toUpperCase())}
                    onBlur={() => handleFieldBlur('ifsc')}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="done"
                    required
                    aria-invalid={fieldErrors.ifsc ? 'true' : 'false'}
                    aria-describedby={fieldErrors.ifsc ? `${uid}-err-ifsc` : undefined}
                    className={`aff-input ${fieldErrors.ifsc ? 'is-invalid' : ''}`}
                  />
                  {renderError('ifsc')}
                </div>
              </div>
            )}

            {/* Minimal Commission & Payout Summary */}
            <div className="aff-terms-minimal">
              <div className="aff-terms-minimal-head">
                <span>Payout &amp; Tracking Summary</span>
                <a
                  href="/affiliate-program"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="aff-terms-link"
                >
                  Full terms
                </a>
              </div>
              <ul className="aff-terms-list">
                <li>Net order commission (excl. GST &amp; shipping) · 30-day tracking</li>
                <li>Cleared after delivery + 7-day inspection window</li>
                <li>Monthly settlement (1st–7th, ₹2,000 min) via UPI / Bank / SWIFT / Wise</li>
              </ul>
            </div>

            {/* Step 4 Declaration Checkbox */}
            <div className="aff-field">
              <label
                htmlFor={fieldIdMap.declarationAccepted}
                className={`aff-declaration-card ${formData.declarationAccepted ? 'is-selected' : ''} ${fieldErrors.declarationAccepted ? 'is-invalid' : ''}`}
              >
                <input
                  id={fieldIdMap.declarationAccepted}
                  name="declarationAccepted"
                  type="checkbox"
                  checked={formData.declarationAccepted}
                  onChange={(e) => updateField('declarationAccepted', e.target.checked)}
                  className="aff-choice-native"
                  required
                  aria-invalid={fieldErrors.declarationAccepted ? 'true' : 'false'}
                  aria-describedby={fieldErrors.declarationAccepted ? `${uid}-err-declarationAccepted` : undefined}
                />
                <span className="aff-checkbox-indicator" aria-hidden="true" style={{ marginTop: '2px' }}>
                  {formData.declarationAccepted && <Check size={12} strokeWidth={3} />}
                </span>
                <span className="aff-declaration-text">
                  I confirm that the information provided is accurate and agree to follow Weave 365&apos;s affiliate marketing terms, promotional policies and commission guidelines.{' '}
                  <span className="aff-required-mark" aria-hidden="true">*</span>
                </span>
              </label>
              {renderError('declarationAccepted')}
            </div>

            <p className="aff-verification-note">
              <ShieldCheck size={16} style={{ color: 'var(--gold-dark, #8c6430)' }} aria-hidden="true" />
              <span>Application subject to verification and approval by Weave 365.</span>
            </p>
          </div>
        )}

        {activeErrorMessage && (
          <div role="alert" className="aff-submit-alert">
            <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>{activeErrorMessage}</span>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="aff-actions-row">
          {currentStep > 1 && (
            <button
              type="button"
              onClick={handlePreviousStep}
              disabled={submitting}
              className="aff-btn-back"
              enterKeyHint="previous"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Previous Step</span>
            </button>
          )}

          {currentStep < 4 ? (
            <button
              type="button"
              onClick={handleNextStep}
              className="aff-btn-next"
              enterKeyHint="next"
            >
              <span>Continue to Step {currentStep + 1}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting}
              className="aff-btn-next"
              enterKeyHint="done"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="auth-spinner" aria-hidden="true" />
                  <span>Submitting Application…</span>
                </>
              ) : (
                <>
                  <span>Submit Affiliate Application</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </>
              )}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
