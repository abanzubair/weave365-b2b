'use client';

/**
 * @file SteppedRegisterForm.jsx
 * @description Progressive, stepped liquid-glass registration & Google onboarding form
 * using WebGL2 refracting controls across all 4 Weave 365 account roles.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  Store,
  User,
} from '../icons.jsx';
import { ALL_EXISTING_COUNTRIES } from '../../constants/allCountries.js';
import { normalizePincodeInput } from '../../storefrontShared.jsx';
import { GlassActionButton } from '../liquid-glass/glass-action-button';
import { GlassButton } from '../liquid-glass/glass-button';
import { GlassSelect } from '../liquid-glass/glass-select';
import { GoogleBrandIcon } from '../ui/GlassPrimitives.jsx';
import { BlurFade } from '../ui/MotionPrimitives.jsx';
import { LiquidField } from './LiquidField.jsx';
import { SignupRoleChipBanner, getSignupRoleConfig } from './SignupRoleChipBanner.jsx';
import { COUNTRY_DIAL_CODES } from './signupConstants.js';
import { cleanPhoneDigits, isValidEmail } from './signupHelpers.js';

export function SteppedRegisterForm({
  selectedUserType,
  isOnboarding,
  email,
  password,
  showPassword,
  profile,
  supplierForm,
  affiliateCustomCountry,
  loading,
  message,
  onEmailChange,
  onPasswordChange,
  onToggleShowPassword,
  onUpdateProfile,
  onTitleCaseFullName,
  onSetAffiliateCustomCountry,
  onBackFromAccountForm,
  onGoogleRegister,
  onLogoutGuest,
  onSubmit,
}) {
  // 'email' -> 'password' -> 'details'
  const [authStep, setAuthStep] = useState('email');
  const [fieldErrors, setFieldErrors] = useState({});
  const [selectedDialKey, setSelectedDialKey] = useState('');

  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const fullNameRef = useRef(null);
  const businessNameRef = useRef(null);
  const whatsappRef = useRef(null);
  const cityRef = useRef(null);
  const stateRef = useRef(null);
  const pincodeRef = useRef(null);
  const countryRef = useRef(null);

  const roleConfig = getSignupRoleConfig(selectedUserType);
  const isSupplierOnboarding = isOnboarding && selectedUserType === 'supplier';

  const affiliateCountryOptions = useMemo(
    () => [
      ...ALL_EXISTING_COUNTRIES.map((c) => ({ value: c.name, label: c.name })),
      { value: 'Other', label: 'Other' },
    ],
    []
  );

  const dialCodeOptions = useMemo(
    () =>
      COUNTRY_DIAL_CODES.map((item) => ({
        value: `${item.value}|${item.label}`,
        dial: item.value,
        label: item.label,
      })),
    []
  );

  const resolvedDialValue = useMemo(() => {
    const activeDial = profile.countryCode || '+91';
    if (selectedDialKey && selectedDialKey.split('|')[0] === activeDial) {
      return selectedDialKey;
    }
    return (
      dialCodeOptions.find((o) => o.dial === activeDial)?.value ||
      dialCodeOptions[0].value
    );
  }, [dialCodeOptions, profile.countryCode, selectedDialKey]);

  useEffect(() => {
    if (!isOnboarding) {
      setAuthStep('email');
      setFieldErrors({});
    }
  }, [selectedUserType, isOnboarding]);

  useEffect(() => {
    if (isOnboarding) return undefined;
    if (authStep === 'password') {
      const t = setTimeout(() => passwordRef.current?.focus(), 220);
      return () => clearTimeout(t);
    }
    if (authStep === 'details') {
      const t = setTimeout(() => fullNameRef.current?.focus(), 220);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [authStep, isOnboarding]);

  const clearFieldError = (field) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const validateSingleField = (field, rawValue) => {
    if (field === 'email') {
      if (!String(rawValue || '').trim()) return 'Please enter your email address.';
      if (!isValidEmail(rawValue)) return 'Enter a valid email address (e.g. you@example.com).';
      return '';
    }
    if (field === 'password') {
      if (!rawValue || rawValue.length < 6) return 'Password must be at least 6 characters.';
      return '';
    }
    if (field === 'fullName') {
      if (!String(rawValue || '').trim()) return 'Please enter your full name.';
      return '';
    }
    if (field === 'businessName') {
      if (selectedUserType === 'business' && !String(rawValue || '').trim()) {
        return 'Please enter your Business / Brand Name.';
      }
      return '';
    }
    if (field === 'whatsapp') {
      const digits = cleanPhoneDigits(rawValue);
      if (digits.length < 6 || digits.length > 15) return 'Enter a valid WhatsApp number (6–15 digits).';
      return '';
    }
    if (field === 'country') {
      if ((selectedUserType === 'affiliate' || isOnboarding) && !String(rawValue || '').trim()) {
        return 'Please select or enter your country.';
      }
      return '';
    }
    if (field === 'city' && isOnboarding && !String(rawValue || '').trim()) {
      return 'Please enter your city.';
    }
    if (field === 'state' && isOnboarding && !String(rawValue || '').trim()) {
      return 'Please enter your state.';
    }
    if (field === 'pincode' && isOnboarding && normalizePincodeInput(rawValue).trim().length < 3) {
      return 'Please enter a valid postal / pincode.';
    }
    return '';
  };

  const handleFieldBlur = (field, value) => {
    const hasValue = String(value || '').trim().length > 0;
    if (!hasValue && !fieldErrors[field]) return;
    const err = validateSingleField(field, value);
    if (err) {
      setFieldErrors((prev) => ({ ...prev, [field]: err }));
    } else {
      clearFieldError(field);
    }
  };

  const handleAdvanceFromEmail = () => {
    const err = validateSingleField('email', email);
    if (err) {
      setFieldErrors((prev) => ({ ...prev, email: err }));
      emailRef.current?.focus();
      return;
    }
    clearFieldError('email');
    setAuthStep('password');
  };

  const handleAdvanceToDetails = () => {
    const emailErr = validateSingleField('email', email);
    if (emailErr) {
      setFieldErrors((prev) => ({ ...prev, email: emailErr }));
      emailRef.current?.focus();
      return;
    }
    const passErr = validateSingleField('password', password);
    if (passErr) {
      setFieldErrors((prev) => ({ ...prev, password: passErr }));
      passwordRef.current?.focus();
      return;
    }
    setFieldErrors({});
    setAuthStep('details');
  };

  const handleGoBack = () => {
    setFieldErrors({});
    if (authStep === 'details') {
      setAuthStep('password');
    } else if (authStep === 'password') {
      setAuthStep('email');
    }
  };

  const handleCredentialKeyDown = (e, currentField) => {
    if (e.key !== 'Enter' || e.nativeEvent?.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (currentField === 'email' && authStep === 'email') {
      handleAdvanceFromEmail();
    } else if (currentField === 'password' && authStep === 'password') {
      handleAdvanceToDetails();
    }
  };

  const validateDetailsBeforeSubmit = () => {
    const nextErrors = {};
    if (!isSupplierOnboarding) {
      const nameErr = validateSingleField('fullName', profile.fullName);
      if (nameErr) nextErrors.fullName = nameErr;

      const bizErr = validateSingleField('businessName', profile.businessName);
      if (bizErr) nextErrors.businessName = bizErr;

      const waErr = validateSingleField('whatsapp', profile.whatsapp);
      if (waErr) nextErrors.whatsapp = waErr;
    }

    if (selectedUserType === 'affiliate' && !isOnboarding) {
      const countryErr = validateSingleField('country', profile.country);
      if (countryErr) nextErrors.country = countryErr;
    }

    if (isOnboarding) {
      if (!isSupplierOnboarding) {
        const cityErr = validateSingleField('city', profile.city);
        if (cityErr) nextErrors.city = cityErr;
      }
      const stateErr = validateSingleField('state', profile.state);
      if (stateErr) nextErrors.state = stateErr;
      const pinErr = validateSingleField('pincode', profile.pincode);
      if (pinErr) nextErrors.pincode = pinErr;
      const countryErr = validateSingleField('country', profile.country);
      if (countryErr) nextErrors.country = countryErr;
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      const focusOrder = [
        ['fullName', fullNameRef],
        ['businessName', businessNameRef],
        ['country', countryRef],
        ['whatsapp', whatsappRef],
        ['city', cityRef],
        ['state', stateRef],
        ['pincode', pincodeRef],
      ];
      for (const [key, ref] of focusOrder) {
        if (nextErrors[key] && ref.current) {
          ref.current.focus();
          break;
        }
      }
      return false;
    }
    return true;
  };

  const handleDetailsAction = async () => {
    if (!validateDetailsBeforeSubmit()) {
      throw new Error('Validation failed');
    }
    return onSubmit();
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!isOnboarding && authStep === 'email') {
      handleAdvanceFromEmail();
      return;
    }
    if (!isOnboarding && authStep === 'password') {
      handleAdvanceToDetails();
      return;
    }
    e.currentTarget.querySelector('[data-action-submit="true"]')?.click();
  };

  const heroTitle = isOnboarding
    ? 'Complete Your Profile'
    : authStep === 'email'
      ? 'Get started with Us'
      : authStep === 'password'
        ? 'Create your password'
        : 'One Last Step';

  const heroSubtitle = isOnboarding
    ? roleConfig.onboardingSubtitle
    : authStep === 'password'
      ? 'Your password must be at least 6 characters long.'
      : authStep === 'details'
        ? 'Add your contact details to activate your account.'
        : '';

  const selectedAffiliateCountry =
    affiliateCustomCountry ||
    (profile.country && !ALL_EXISTING_COUNTRIES.some((c) => c.name === profile.country))
      ? 'Other'
      : profile.country || 'India';

  return (
    <div className="signup-canvas-stage">
      {/* Compact role chip above hero heading */}
      <div className="signup-stage-chip-row">
        <SignupRoleChipBanner
          userType={selectedUserType}
          isOnboarding={isOnboarding}
          onBack={onBackFromAccountForm}
        />
      </div>

      {/* Centered Editorial Serif Headline */}
      <BlurFade key={`${isOnboarding ? 'onb' : authStep}-heading`} className="signup-canvas-header">
        <h2 className="signup-canvas-title">{heroTitle}</h2>
        {heroSubtitle && <p className="signup-canvas-subtitle">{heroSubtitle}</p>}
      </BlurFade>

      {/* Email Step: "Continue with Google" + OR */}
      {!isOnboarding && authStep === 'email' && (
        <BlurFade className="signup-canvas-oauth">
          <p className="signup-continue-with-label">Continue with</p>
          <div className="signup-oauth-pills-row">
            <GlassButton
              material="clear"
              tint={0.12}
              pull={false}
              size="lg"
              onClick={onGoogleRegister}
              disabled={loading}
              icon={<GoogleBrandIcon size={18} />}
              iconPosition="start"
              aria-label="Continue with Google"
              className="min-w-[12rem] px-8"
            >
              Google
            </GlassButton>
          </div>

          <div className="signup-divider">
            <span>OR</span>
          </div>
        </BlurFade>
      )}

      {/* Verified Supplier Info Summary (Complete Profile / Onboarding only) */}
      {isSupplierOnboarding && (
        <BlurFade className="signup-supplier-verified-card">
          <div className="signup-supplier-verified-header">
            <div>
              <span className="signup-supplier-badge">
                <Check size={11} aria-hidden="true" /> Onboarding Details Verified
              </span>
              <h3 className="signup-supplier-firm-name">
                {supplierForm.business_name || profile.businessName || 'Supplier Firm'}
              </h3>
              <p className="signup-supplier-contact-line">
                Contact: <strong>{supplierForm.contact_person || profile.fullName}</strong>
                {supplierForm.business_email || email ? (
                  <>
                    {' '}
                    • <strong>{supplierForm.business_email || email}</strong>
                  </>
                ) : null}{' '}
                •{' '}
                <strong>
                  {supplierForm.phone_country_code || profile.countryCode || '+91'}{' '}
                  {supplierForm.phone || profile.whatsapp}
                </strong>
              </p>
              <p className="signup-supplier-loc-line">
                Location: <strong>{supplierForm.location_city || profile.city}</strong>
                {supplierForm.gstin ? ` • GSTIN: ${supplierForm.gstin}` : ''}
                {supplierForm.business_type ? ` • Role: ${supplierForm.business_type}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onBackFromAccountForm}
              className="signup-supplier-edit-btn"
              title="Click to edit contact or business info"
            >
              Edit Info
            </button>
          </div>
        </BlurFade>
      )}

      <form
        onSubmit={handleFormSubmit}
        className={`signup-canvas-form ${isOnboarding || authStep === 'details' ? 'is-wide' : ''}`}
        noValidate
      >
        {/* STEP 1A & 1B: Email -> Password */}
        {!isOnboarding && authStep !== 'details' && (
          <div className="signup-step-stack">
            <LiquidField
              inputRef={emailRef}
              id="signup-email"
              name="email"
              type="email"
              label="Email"
              hideLabel={authStep === 'email'}
              value={email}
              onValueChange={(val) => {
                onEmailChange(val);
                if (fieldErrors.email && isValidEmail(val)) clearFieldError('email');
              }}
              onBlur={(e) => handleFieldBlur('email', e.target.value)}
              onKeyDown={(e) => handleCredentialKeyDown(e, 'email')}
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

            {authStep === 'email' && (
              <GlassButton
                type="button"
                material="tinted"
                pull={false}
                size="lg"
                icon={<ArrowRight size={16} aria-hidden="true" />}
                iconPosition="end"
                onClick={handleAdvanceFromEmail}
                className="w-full bg-neutral-900 text-white"
              >
                Continue with Email
              </GlassButton>
            )}

            {authStep === 'password' && (
              <BlurFade className="signup-step-stack">
                <LiquidField
                  inputRef={passwordRef}
                  id="signup-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  label="Password"
                  hideLabel={password.length === 0}
                  clearable={false}
                  value={password}
                  onValueChange={(val) => {
                    onPasswordChange(val);
                    if (fieldErrors.password && val.length >= 6) clearFieldError('password');
                  }}
                  onBlur={(e) => handleFieldBlur('password', e.target.value)}
                  onKeyDown={(e) => handleCredentialKeyDown(e, 'password')}
                  placeholder="Password"
                  autoComplete="new-password"
                  enterKeyHint="next"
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
                  error={fieldErrors.password}
                />

                <GlassButton
                  type="button"
                  material="tinted"
                  pull={false}
                  size="lg"
                  icon={<ArrowRight size={16} aria-hidden="true" />}
                  iconPosition="end"
                  onClick={handleAdvanceToDetails}
                  className="w-full bg-neutral-900 text-white"
                >
                  Continue
                </GlassButton>

                <GlassButton
                  type="button"
                  material="clear"
                  tint={0.12}
                  size="sm"
                  pull={false}
                  icon={<ArrowLeft size={14} aria-hidden="true" />}
                  iconPosition="start"
                  onClick={handleGoBack}
                >
                  Go back
                </GlassButton>
              </BlurFade>
            )}
          </div>
        )}

        {/* STEP 2 OR ONBOARDING: Details & Location Fields */}
        {(isOnboarding || authStep === 'details') && (
          <BlurFade className="signup-step-stack">
            <div className={isOnboarding ? 'signup-form-grid' : 'signup-step-stack'}>
              {!isSupplierOnboarding && (
                <>
                  <LiquidField
                    inputRef={fullNameRef}
                    id="signup-fullname"
                    name="fullName"
                    type="text"
                    label="Full Name"
                    required
                    fullWidth={isOnboarding}
                    value={profile.fullName}
                    onValueChange={(val) => {
                      onUpdateProfile('fullName', val);
                      if (fieldErrors.fullName && val.trim()) clearFieldError('fullName');
                    }}
                    onBlur={(e) => {
                      onTitleCaseFullName(e.target.value);
                      handleFieldBlur('fullName', e.target.value);
                    }}
                    placeholder="Full Name"
                    autoComplete="name"
                    enterKeyHint="next"
                    clearLabel="Clear full name"
                    start={<User size={17} aria-hidden="true" />}
                    error={fieldErrors.fullName}
                  />

                  {(selectedUserType === 'business' || selectedUserType === 'supplier') && (
                    <LiquidField
                      inputRef={businessNameRef}
                      id="signup-business-name"
                      name="businessName"
                      type="text"
                      label={selectedUserType === 'supplier' ? 'Business Name' : 'Business / Brand Name'}
                      labelSubtext={selectedUserType === 'supplier' ? '(Optional)' : ''}
                      required={selectedUserType === 'business'}
                      fullWidth={isOnboarding}
                      value={profile.businessName}
                      onValueChange={(val) => {
                        onUpdateProfile('businessName', val);
                        if (fieldErrors.businessName && val.trim()) clearFieldError('businessName');
                      }}
                      onBlur={(e) => handleFieldBlur('businessName', e.target.value)}
                      placeholder={
                        selectedUserType === 'supplier'
                          ? 'Loom / Business Name (Optional)'
                          : 'Business / Brand Name'
                      }
                      autoComplete="organization"
                      enterKeyHint="next"
                      clearLabel="Clear business name"
                      start={<Store size={17} aria-hidden="true" />}
                      error={fieldErrors.businessName}
                    />
                  )}

                  {isOnboarding && selectedUserType === 'business' && (
                    <>
                      <LiquidField
                        id="signup-website"
                        name="website"
                        type="url"
                        label="Website URL"
                        labelSubtext="(Optional)"
                        value={profile.website}
                        onValueChange={(val) => onUpdateProfile('website', val)}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val && !/^https?:\/\//i.test(val)) {
                            onUpdateProfile('website', `https://${val}`);
                          }
                        }}
                        placeholder="https://yourstore.com"
                        autoComplete="url"
                        clearLabel="Clear website URL"
                      />

                      <LiquidField
                        id="signup-social"
                        name="socialHandle"
                        type="text"
                        label="Instagram ID"
                        labelSubtext="(Optional)"
                        value={profile.socialHandle}
                        onValueChange={(val) => onUpdateProfile('socialHandle', val)}
                        placeholder="@yourhandle"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        clearLabel="Clear Instagram ID"
                      />
                    </>
                  )}

                  {selectedUserType === 'affiliate' && !isOnboarding && (
                    <div className="w365-glass-field-wrap">
                      <GlassSelect
                        label={
                          <span className="w365-glass-field-label">
                            <span>Country</span>
                            <span className="w365-field-required" aria-hidden="true">*</span>
                          </span>
                        }
                        name="country"
                        placeholder="Select country"
                        tempo="quick"
                        value={selectedAffiliateCountry}
                        options={affiliateCountryOptions}
                        onValueChange={(val) => {
                          const nextVal = val || 'India';
                          if (nextVal === 'Other') {
                            onSetAffiliateCustomCountry(true);
                            onUpdateProfile('country', '');
                          } else {
                            onSetAffiliateCustomCountry(false);
                            onUpdateProfile('country', nextVal);
                            clearFieldError('country');
                          }
                        }}
                        className="!w-full !gap-1.5"
                      />

                      {fieldErrors.country && (
                        <p className="w365-glass-field-error" role="alert">
                          {fieldErrors.country}
                        </p>
                      )}

                      {(affiliateCustomCountry ||
                        (profile.country && !ALL_EXISTING_COUNTRIES.some((c) => c.name === profile.country))) && (
                        <div className="signup-custom-country-wrap">
                          <LiquidField
                            inputRef={countryRef}
                            id="signup-affiliate-custom-country"
                            name="customCountry"
                            type="text"
                            label="Specify your country"
                            hideLabel
                            value={profile.country}
                            onValueChange={(val) => {
                              onUpdateProfile('country', val);
                              if (val.trim()) clearFieldError('country');
                            }}
                            placeholder="Enter your country name"
                            autoComplete="country-name"
                            clearLabel="Clear country"
                            required
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* WhatsApp Number */}
                  <div className={`w365-glass-field-wrap ${isOnboarding ? 'w365-field--full' : ''}`}>
                    <div className="w365-glass-field-label-row">
                      <label htmlFor="signup-phone" className="w365-glass-field-label">
                        <span>WhatsApp Number</span>
                        <span className="w365-field-required" aria-hidden="true">
                          *
                        </span>
                      </label>
                    </div>
                    <div className="signup-input-phone-group">
                      <div className="w365-dial-glass-select">
                        <GlassSelect
                          label="Country Code"
                          placeholder="Code"
                          tempo="quick"
                          value={resolvedDialValue}
                          options={dialCodeOptions}
                          onValueChange={(next) => {
                            const nextKey = next || dialCodeOptions[0].value;
                            setSelectedDialKey(nextKey);
                            onUpdateProfile('countryCode', nextKey.split('|')[0]);
                          }}
                          className="!w-full !gap-0"
                        />
                      </div>

                      <LiquidField
                        inputRef={whatsappRef}
                        id="signup-phone"
                        name="phone"
                        type="tel"
                        inputMode="tel"
                        value={profile.whatsapp}
                        onValueChange={(val) => {
                          const digits = cleanPhoneDigits(val);
                          onUpdateProfile('whatsapp', digits);
                          if (fieldErrors.whatsapp && digits.length >= 6) clearFieldError('whatsapp');
                        }}
                        onBlur={(e) => handleFieldBlur('whatsapp', e.target.value)}
                        placeholder="WhatsApp number"
                        autoComplete="tel-national"
                        enterKeyHint={isOnboarding ? 'next' : 'done'}
                        maxLength={15}
                        required
                        clearLabel="Clear WhatsApp number"
                        start={<Phone size={16} aria-hidden="true" />}
                        error={fieldErrors.whatsapp}
                      />
                    </div>
                  </div>

                  {isOnboarding && (
                    <LiquidField
                      inputRef={cityRef}
                      id="signup-city"
                      name="city"
                      type="text"
                      label="City"
                      required
                      value={profile.city}
                      onValueChange={(val) => {
                        onUpdateProfile('city', val);
                        if (fieldErrors.city && val.trim()) clearFieldError('city');
                      }}
                      onBlur={(e) => handleFieldBlur('city', e.target.value)}
                      placeholder="e.g. Varanasi"
                      autoComplete="address-level2"
                      clearLabel="Clear city"
                      error={fieldErrors.city}
                    />
                  )}
                </>
              )}

              {isOnboarding && (
                <>
                  <LiquidField
                    inputRef={stateRef}
                    id="signup-state"
                    name="state"
                    type="text"
                    label="State"
                    required
                    value={profile.state}
                    onValueChange={(val) => {
                      onUpdateProfile('state', val);
                      if (fieldErrors.state && val.trim()) clearFieldError('state');
                    }}
                    onBlur={(e) => handleFieldBlur('state', e.target.value)}
                    placeholder="e.g. Uttar Pradesh"
                    autoComplete="address-level1"
                    clearLabel="Clear state"
                    error={fieldErrors.state}
                  />

                  <LiquidField
                    inputRef={pincodeRef}
                    id="signup-pincode"
                    name="pincode"
                    type="text"
                    inputMode="numeric"
                    label="Pincode"
                    required
                    value={profile.pincode}
                    onValueChange={(val) => {
                      const clean = normalizePincodeInput(val);
                      onUpdateProfile('pincode', clean);
                      if (fieldErrors.pincode && clean.trim().length >= 3) clearFieldError('pincode');
                    }}
                    onBlur={(e) => handleFieldBlur('pincode', e.target.value)}
                    placeholder="Postal / Pincode"
                    autoComplete="postal-code"
                    maxLength={12}
                    clearLabel="Clear pincode"
                    error={fieldErrors.pincode}
                  />

                  <LiquidField
                    inputRef={countryRef}
                    id="signup-country"
                    name="country"
                    type="text"
                    label="Country"
                    required
                    fullWidth={selectedUserType === 'supplier'}
                    value={profile.country ?? ''}
                    onValueChange={(val) => {
                      onUpdateProfile('country', val);
                      if (fieldErrors.country && val.trim()) clearFieldError('country');
                    }}
                    onBlur={(e) => handleFieldBlur('country', e.target.value)}
                    placeholder="e.g. India"
                    autoComplete="country-name"
                    clearLabel="Clear country"
                    error={fieldErrors.country}
                  />
                </>
              )}

              {isOnboarding && !isSupplierOnboarding && (
                <LiquidField
                  id="signup-email-verified"
                  name="email"
                  type="email"
                  label="Email Address"
                  fullWidth
                  disabled
                  clearable={false}
                  value={email}
                  autoComplete="username"
                  start={<Mail size={17} aria-hidden="true" />}
                  labelBadge={
                    <span className="signup-verified-badge">
                      <Check size={11} aria-hidden="true" /> Google Verified
                    </span>
                  }
                />
              )}
            </div>

            <div className="signup-step-actions">
              <GlassActionButton
                data-action-submit="true"
                material="tinted"
                size="lg"
                disabled={loading}
                pendingLabel={isOnboarding ? 'Saving Profile' : 'Creating Account'}
                successLabel={isOnboarding ? 'Profile Saved' : 'Created'}
                onAction={handleDetailsAction}
                className="w-full justify-between bg-neutral-900 text-white"
              >
                {isOnboarding ? 'Save & Complete Profile' : roleConfig.submitLabel}
              </GlassActionButton>

              {!isOnboarding && (
                <GlassButton
                  type="button"
                  material="clear"
                  tint={0.12}
                  size="sm"
                  pull={false}
                  icon={<ArrowLeft size={14} aria-hidden="true" />}
                  iconPosition="start"
                  onClick={handleGoBack}
                >
                  Go back
                </GlassButton>
              )}
            </div>

            {selectedUserType === 'affiliate' && !isOnboarding && (
              <p className="signup-affiliate-callout">
                Next step: After creating your account, complete the 4-step Affiliate Application in{' '}
                <strong>Account → Affiliates</strong> to unlock your referral code and partner links.
              </p>
            )}

            {isOnboarding && (
              <div className="signup-onboarding-guest-action">
                <span>Prefer to browse before completing your profile?</span>
                <button
                  type="button"
                  onClick={onLogoutGuest}
                  className="signup-guest-browse-link"
                >
                  Log out &amp; continue browsing as guest →
                </button>
              </div>
            )}
          </BlurFade>
        )}

        {message && message !== 'verification-email-sent' && message !== 'seller-registered' && (
          <div className="signup-alert-error" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}
      </form>
    </div>
  );
}
