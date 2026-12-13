'use client';

/**
 * @file SteppedRegisterForm.jsx
 * @description Progressive, stepped liquid-glass registration & Google onboarding form
 * matching the centered minimalist canvas while supporting all 4 Weave 365 account roles.
 */
import { useEffect, useRef, useState } from 'react';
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
import { GlassButton, GlassInput, GlassSelect, GoogleBrandIcon } from '../ui/GlassPrimitives.jsx';
import { BlurFade } from '../ui/MotionPrimitives.jsx';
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
  const emailValid = isValidEmail(email);
  const passwordValid = password.length >= 6;
  const isSupplierOnboarding = isOnboarding && selectedUserType === 'supplier';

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
      return;
    }

    onSubmit(e);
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

      {/* Centered Editorial Serif Headline matching Reference Image */}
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
              variant="glass"
              size="sm"
              onClick={onGoogleRegister}
              disabled={loading}
              aria-label="Continue with Google"
            >
              <GoogleBrandIcon size={17} />
              <span>Google</span>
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
            <GlassInput
              ref={emailRef}
              id="signup-email"
              name="email"
              type="email"
              label="Email"
              hideLabelVisually={authStep === 'email'}
              value={email}
              onChange={(e) => {
                const val = e.target.value;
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
              icon={<Mail size={18} />}
              collapseLeadingIcon={email.length > 20 && authStep === 'email'}
              error={fieldErrors.email}
              trailingAction={
                authStep === 'email' ? (
                  <div className={`w365-glass-trailing-reveal ${emailValid ? 'is-visible' : ''}`}>
                    <GlassButton
                      type="button"
                      variant="glass"
                      size="icon"
                      onClick={handleAdvanceFromEmail}
                      aria-label="Continue with email"
                      tabIndex={emailValid ? 0 : -1}
                    >
                      <ArrowRight size={17} aria-hidden="true" />
                    </GlassButton>
                  </div>
                ) : null
              }
            />

            {authStep === 'password' && (
              <BlurFade className="signup-step-stack">
                <GlassInput
                  ref={passwordRef}
                  id="signup-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  label="Password"
                  hideLabelVisually={password.length === 0}
                  value={password}
                  onChange={(e) => {
                    const val = e.target.value;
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
                  icon={
                    password.length > 0 ? (
                      <button
                        type="button"
                        className="w365-icon-toggle-btn"
                        onClick={onToggleShowPassword}
                        aria-pressed={showPassword}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                      </button>
                    ) : (
                      <Lock size={18} />
                    )
                  }
                  error={fieldErrors.password}
                  trailingAction={
                    <div className={`w365-glass-trailing-reveal ${passwordValid ? 'is-visible' : ''}`}>
                      <GlassButton
                        type="button"
                        variant="glass"
                        size="icon"
                        onClick={handleAdvanceToDetails}
                        aria-label="Continue to details"
                        tabIndex={passwordValid ? 0 : -1}
                      >
                        <ArrowRight size={17} aria-hidden="true" />
                      </GlassButton>
                    </div>
                  }
                />

                <button
                  type="button"
                  onClick={handleGoBack}
                  className="signup-step-back-link"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Go back</span>
                </button>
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
                  <GlassInput
                    ref={fullNameRef}
                    id="signup-fullname"
                    name="fullName"
                    type="text"
                    label="Full Name"
                    required
                    fullWidth={isOnboarding}
                    value={profile.fullName}
                    onChange={(e) => {
                      onUpdateProfile('fullName', e.target.value);
                      if (fieldErrors.fullName && e.target.value.trim()) clearFieldError('fullName');
                    }}
                    onBlur={(e) => {
                      onTitleCaseFullName(e.target.value);
                      handleFieldBlur('fullName', e.target.value);
                    }}
                    placeholder="Full Name"
                    autoComplete="name"
                    enterKeyHint="next"
                    icon={<User size={18} />}
                    error={fieldErrors.fullName}
                  />

                  {(selectedUserType === 'business' || selectedUserType === 'supplier') && (
                    <GlassInput
                      ref={businessNameRef}
                      id="signup-business-name"
                      name="businessName"
                      type="text"
                      label={selectedUserType === 'supplier' ? 'Business Name' : 'Business / Brand Name'}
                      labelSubtext={selectedUserType === 'supplier' ? '(Optional)' : ''}
                      required={selectedUserType === 'business'}
                      fullWidth={isOnboarding}
                      value={profile.businessName}
                      onChange={(e) => {
                        onUpdateProfile('businessName', e.target.value);
                        if (fieldErrors.businessName && e.target.value.trim()) clearFieldError('businessName');
                      }}
                      onBlur={(e) => handleFieldBlur('businessName', e.target.value)}
                      placeholder={
                        selectedUserType === 'supplier'
                          ? 'Loom / Business Name (Optional)'
                          : 'Business / Brand Name'
                      }
                      autoComplete="organization"
                      enterKeyHint="next"
                      icon={<Store size={18} />}
                      error={fieldErrors.businessName}
                    />
                  )}

                  {isOnboarding && selectedUserType === 'business' && (
                    <>
                      <GlassInput
                        id="signup-website"
                        name="website"
                        type="url"
                        label="Website URL"
                        labelSubtext="(Optional)"
                        value={profile.website}
                        onChange={(e) => onUpdateProfile('website', e.target.value)}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val && !/^https?:\/\//i.test(val)) {
                            onUpdateProfile('website', `https://${val}`);
                          }
                        }}
                        placeholder="https://yourstore.com"
                        autoComplete="url"
                      />

                      <GlassInput
                        id="signup-social"
                        name="socialHandle"
                        type="text"
                        label="Instagram ID"
                        labelSubtext="(Optional)"
                        value={profile.socialHandle}
                        onChange={(e) => onUpdateProfile('socialHandle', e.target.value)}
                        placeholder="@yourhandle"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                      />
                    </>
                  )}

                  {selectedUserType === 'affiliate' && !isOnboarding && (
                    <div className="w365-field">
                      <GlassSelect
                        ref={countryRef}
                        id="signup-affiliate-country"
                        name="country"
                        label="Country"
                        required
                        value={
                          affiliateCustomCountry ||
                          (profile.country && !ALL_EXISTING_COUNTRIES.some((c) => c.name === profile.country))
                            ? 'Other'
                            : profile.country || 'India'
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === 'Other') {
                            onSetAffiliateCustomCountry(true);
                            onUpdateProfile('country', '');
                          } else {
                            onSetAffiliateCustomCountry(false);
                            onUpdateProfile('country', val);
                            clearFieldError('country');
                          }
                        }}
                        autoComplete="country-name"
                        error={fieldErrors.country}
                      >
                        {ALL_EXISTING_COUNTRIES.map((c) => (
                          <option key={c.code} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                        <option value="Other">Other</option>
                      </GlassSelect>

                      {(affiliateCustomCountry ||
                        (profile.country && !ALL_EXISTING_COUNTRIES.some((c) => c.name === profile.country))) && (
                        <div className="signup-custom-country-wrap">
                          <GlassInput
                            id="signup-affiliate-custom-country"
                            name="customCountry"
                            type="text"
                            aria-label="Specify your country"
                            value={profile.country}
                            onChange={(e) => {
                              onUpdateProfile('country', e.target.value);
                              if (e.target.value.trim()) clearFieldError('country');
                            }}
                            placeholder="Enter your country name"
                            autoComplete="country-name"
                            required
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* WhatsApp Number */}
                  <div className={`w365-field ${isOnboarding ? 'w365-field--full' : ''}`}>
                    <div className="w365-field-label-row">
                      <label htmlFor="signup-phone" className="w365-field-label">
                        <span>WhatsApp Number</span>
                        <span className="w365-field-required" aria-hidden="true">
                          *
                        </span>
                      </label>
                    </div>
                    <div className="signup-input-phone-group">
                      <select
                        className="w365-glass-select-control"
                        value={profile.countryCode}
                        onChange={(e) => onUpdateProfile('countryCode', e.target.value)}
                        aria-label="Country Code"
                      >
                        {COUNTRY_DIAL_CODES.map((item) => (
                          <option key={`${item.value}-${item.label}`} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>

                      <GlassInput
                        ref={whatsappRef}
                        id="signup-phone"
                        name="phone"
                        type="tel"
                        inputMode="tel"
                        value={profile.whatsapp}
                        onChange={(e) => {
                          const digits = cleanPhoneDigits(e.target.value);
                          onUpdateProfile('whatsapp', digits);
                          if (fieldErrors.whatsapp && digits.length >= 6) clearFieldError('whatsapp');
                        }}
                        onBlur={(e) => handleFieldBlur('whatsapp', e.target.value)}
                        placeholder="WhatsApp number"
                        autoComplete="tel-national"
                        enterKeyHint={isOnboarding ? 'next' : 'done'}
                        maxLength={15}
                        required
                        icon={<Phone size={17} />}
                        error={fieldErrors.whatsapp}
                      />
                    </div>
                  </div>

                  {isOnboarding && (
                    <GlassInput
                      ref={cityRef}
                      id="signup-city"
                      name="city"
                      type="text"
                      label="City"
                      required
                      value={profile.city}
                      onChange={(e) => {
                        onUpdateProfile('city', e.target.value);
                        if (fieldErrors.city && e.target.value.trim()) clearFieldError('city');
                      }}
                      onBlur={(e) => handleFieldBlur('city', e.target.value)}
                      placeholder="e.g. Varanasi"
                      autoComplete="address-level2"
                      error={fieldErrors.city}
                    />
                  )}
                </>
              )}

              {isOnboarding && (
                <>
                  <GlassInput
                    ref={stateRef}
                    id="signup-state"
                    name="state"
                    type="text"
                    label="State"
                    required
                    value={profile.state}
                    onChange={(e) => {
                      onUpdateProfile('state', e.target.value);
                      if (fieldErrors.state && e.target.value.trim()) clearFieldError('state');
                    }}
                    onBlur={(e) => handleFieldBlur('state', e.target.value)}
                    placeholder="e.g. Uttar Pradesh"
                    autoComplete="address-level1"
                    error={fieldErrors.state}
                  />

                  <GlassInput
                    ref={pincodeRef}
                    id="signup-pincode"
                    name="pincode"
                    type="text"
                    inputMode="numeric"
                    label="Pincode"
                    required
                    value={profile.pincode}
                    onChange={(e) => {
                      const clean = normalizePincodeInput(e.target.value);
                      onUpdateProfile('pincode', clean);
                      if (fieldErrors.pincode && clean.trim().length >= 3) clearFieldError('pincode');
                    }}
                    onBlur={(e) => handleFieldBlur('pincode', e.target.value)}
                    placeholder="Postal / Pincode"
                    autoComplete="postal-code"
                    maxLength={12}
                    error={fieldErrors.pincode}
                  />

                  <GlassInput
                    ref={countryRef}
                    id="signup-country"
                    name="country"
                    type="text"
                    label="Country"
                    required
                    fullWidth={selectedUserType === 'supplier'}
                    value={profile.country ?? ''}
                    onChange={(e) => {
                      onUpdateProfile('country', e.target.value);
                      if (fieldErrors.country && e.target.value.trim()) clearFieldError('country');
                    }}
                    onBlur={(e) => handleFieldBlur('country', e.target.value)}
                    placeholder="e.g. India"
                    autoComplete="country-name"
                    error={fieldErrors.country}
                  />
                </>
              )}

              {isOnboarding && !isSupplierOnboarding && (
                <GlassInput
                  id="signup-email-verified"
                  name="email"
                  type="email"
                  label="Email Address"
                  fullWidth
                  disabled
                  value={email}
                  autoComplete="username"
                  icon={<Mail size={18} />}
                  labelBadge={
                    <span className="signup-verified-badge">
                      <Check size={11} aria-hidden="true" /> Google Verified
                    </span>
                  }
                />
              )}
            </div>

            <div className="signup-step-actions">
              <GlassButton
                type="submit"
                variant="glass"
                fullWidth
                loading={loading}
              >
                <span>
                  {loading
                    ? isOnboarding
                      ? 'Saving Profile...'
                      : 'Creating Account...'
                    : isOnboarding
                      ? 'Save & Complete Profile'
                      : roleConfig.submitLabel}
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </GlassButton>

              {!isOnboarding && (
                <button
                  type="button"
                  onClick={handleGoBack}
                  className="signup-step-back-link"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Go back</span>
                </button>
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
