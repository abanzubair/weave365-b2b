'use client';

/**
 * @file SupplierOnboardingForm.jsx
 * @description Progressive 6-step Supplier / Vendor Onboarding flow matching Weave 365's
 * centered Personal / Affiliate / Business auth aesthetic.
 */
import { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check } from '../icons.jsx';
import { AuthButton, AuthInput, AuthSelect } from '../ui/AuthPrimitives.jsx';
import { BlurFade } from '../ui/MotionPrimitives.jsx';
import { SignupRoleChipBanner } from './SignupRoleChipBanner.jsx';
import {
  SUPPLIER_EXPERIENCE_OPTIONS,
  SUPPLIER_PRICE_RANGES,
  SUPPLIER_BUSINESS_TYPES,
  SUPPLIER_PRODUCTS,
  SUPPLIER_WEAVING_TYPES,
  SUPPLIER_CATALOGUE_SOURCES,
  COUNTRY_DIAL_CODES,
} from './signupConstants.js';

const SUPPLIER_STEPS = [
  {
    id: 'contact',
    title: 'Your supplier details',
    subtitle: 'Tell us who you are and how we can reach you.',
    fields: ['contact_person', 'business_name', 'location_city', 'phone'],
  },
  {
    id: 'presence',
    title: 'Online presence & GST',
    subtitle: 'Optional store links and GST registration status.',
    fields: ['business_email', 'instagram', 'ecommerce_website', 'has_gst', 'gstin'],
  },
  {
    id: 'role_exp',
    title: 'About your business',
    subtitle: 'What best describes your business and experience?',
    fields: ['business_type', 'business_experience'],
  },
  {
    id: 'products',
    title: 'Products & weaving',
    subtitle: 'Select all products you supply and weaving specialisations.',
    fields: ['supplied_products', 'weaving_specialisation'],
  },
  {
    id: 'pricing_loc',
    title: 'Pricing & manufacturing',
    subtitle: 'Your wholesale price range and production location.',
    fields: ['wholesale_price_range', 'manufacturing_location', 'other_city_name'],
  },
  {
    id: 'catalogue',
    title: 'Supply & catalogue',
    subtitle: 'Your supply capability and product catalogue setup.',
    fields: ['single_piece_supply', 'repeat_supply', 'has_catalogue', 'catalogue_source'],
  },
];

function validateSupplierStep(stepId, form) {
  if (stepId === 'contact') {
    if (!form?.contact_person?.trim()) {
      return { error: 'Please enter Full Name.', field: 'contact_person' };
    }
    if (!form?.business_name?.trim()) {
      return { error: 'Please enter Business Name.', field: 'business_name' };
    }
    if (!form?.location_city?.trim()) {
      return { error: 'Please enter Location / City.', field: 'location_city' };
    }
    const cleanPhone = String(form?.phone || '').replace(/\D/g, '').slice(0, 15);
    if (cleanPhone.length < 6 || cleanPhone.length > 15) {
      return { error: 'Please enter a valid WhatsApp Number.', field: 'phone' };
    }
  } else if (stepId === 'presence') {
    const cleanBusinessEmail = String(form?.business_email || '').trim();
    if (cleanBusinessEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanBusinessEmail)) {
      return { error: 'Please enter a valid Business Email address.', field: 'business_email' };
    }
    if (!form?.has_gst) {
      return { error: 'Please select whether you have GST registration.', field: 'has_gst' };
    }
    if (form.has_gst === 'Yes') {
      const cleanGstin = String(form.gstin || '').trim();
      if (!cleanGstin) {
        return { error: 'Please enter your GSTIN number.', field: 'gstin' };
      }
      if (cleanGstin.length < 10) {
        return { error: 'Please enter a valid GSTIN number.', field: 'gstin' };
      }
    }
  } else if (stepId === 'role_exp') {
    if (!form?.business_type) {
      return { error: 'Please select what best describes your business.', field: 'business_type' };
    }
    if (!form?.business_experience) {
      return { error: 'Please select how long you have been in business.', field: 'business_experience' };
    }
  } else if (stepId === 'products') {
    if (!Array.isArray(form?.supplied_products) || form.supplied_products.length === 0) {
      return { error: 'Please select at least one product you supply.', field: 'supplied_products' };
    }
    if (!Array.isArray(form?.weaving_specialisation) || form.weaving_specialisation.length === 0) {
      return { error: 'Please select at least one weaving specialisation.', field: 'weaving_specialisation' };
    }
  } else if (stepId === 'pricing_loc') {
    if (!form?.wholesale_price_range) {
      return { error: 'Please select your approximate wholesale price range.', field: 'wholesale_price_range' };
    }
    if (!form?.manufacturing_location) {
      return { error: 'Please select where you manufacture / source your products.', field: 'manufacturing_location' };
    }
    if (form.manufacturing_location === 'Other City' && !form?.other_city_name?.trim()) {
      return { error: 'Please specify your manufacturing city.', field: 'other_city_name' };
    }
  } else if (stepId === 'catalogue') {
    if (!form?.single_piece_supply) {
      return { error: 'Please select whether you offer single-piece supply.', field: 'single_piece_supply' };
    }
    if (!form?.repeat_supply) {
      return { error: 'Please select whether you can provide consistent repeat supply.', field: 'repeat_supply' };
    }
    if (!form?.has_catalogue) {
      return { error: 'Please select whether you have a product catalogue for your website.', field: 'has_catalogue' };
    }
    if (!form?.catalogue_source) {
      return { error: 'Please select how you source or create your catalogue.', field: 'catalogue_source' };
    }
  }
  return null;
}

function RadioPillList({ name, ariaLabel, options, value, onSelect }) {
  return (
    <div className="signup-entry-cards-grid" role="radiogroup" aria-label={ariaLabel}>
      {options.map((opt) => {
        const isSelected = value === opt;
        return (
          <label
            key={opt}
            className={`signup-entry-card signup-qual-step-option ${isSelected ? 'selected' : ''}`}
          >
            <input
              type="radio"
              name={name}
              value={opt}
              checked={isSelected}
              onChange={() => onSelect(opt)}
              className="signup-qual-radio-input"
            />
            <span className="signup-qual-option-text">{opt}</span>
            <span className="signup-qual-step-check" aria-hidden="true">
              {isSelected && <Check size={14} strokeWidth={2.5} />}
            </span>
          </label>
        );
      })}
    </div>
  );
}

function CheckboxPillList({ ariaLabel, options, values, onToggle }) {
  return (
    <div className="signup-entry-cards-grid" role="group" aria-label={ariaLabel}>
      {options.map((item) => {
        const isChecked = Array.isArray(values) && values.includes(item);
        return (
          <label
            key={item}
            className={`signup-entry-card signup-qual-step-option ${isChecked ? 'selected' : ''}`}
          >
            <input
              type="checkbox"
              checked={isChecked}
              onChange={() => onToggle(item)}
              className="signup-qual-checkbox-input"
            />
            <span className="signup-qual-option-text">{item}</span>
            <span className="signup-qual-checkbox-box" aria-hidden="true">
              {isChecked && <Check size={12} strokeWidth={3} />}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export function SupplierOnboardingForm({
  formData,
  onChange,
  onBack,
  onContinue,
  validationError,
  errorField,
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [stepError, setStepError] = useState('');
  const [stepErrorField, setStepErrorField] = useState('');

  useEffect(() => {
    if (!errorField) return;
    const idx = SUPPLIER_STEPS.findIndex((s) => s.fields.includes(errorField));
    if (idx !== -1) {
      setStepIndex(idx);
    }
  }, [errorField]);

  const currentStep = SUPPLIER_STEPS[stepIndex];
  const isLastStep = stepIndex === SUPPLIER_STEPS.length - 1;
  const activeError =
    stepError || (currentStep.fields.includes(errorField) ? validationError : '');
  const activeErrorField = stepErrorField || errorField;

  const handleInputChange = (field, value) => {
    onChange(field, value);
    if (stepError) {
      setStepError('');
      setStepErrorField('');
    }
  };

  const handleCheckboxToggle = (field, item) => {
    const current = Array.isArray(formData[field]) ? [...formData[field]] : [];
    const exists = current.includes(item);
    const next = exists ? current.filter((x) => x !== item) : [...current, item];
    onChange(field, next);
    if (stepError) {
      setStepError('');
      setStepErrorField('');
    }
  };

  const handleNextStep = () => {
    const err = validateSupplierStep(currentStep.id, formData);
    if (err) {
      setStepError(err.error);
      setStepErrorField(err.field);
      return;
    }

    setStepError('');
    setStepErrorField('');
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
    setStepErrorField('');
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
        <SignupRoleChipBanner userType="supplier" onBack={onBack} />
      </div>

      <span className="signup-qual-step-pill">
        Step {stepIndex + 1} of {SUPPLIER_STEPS.length}
      </span>

      <BlurFade key={currentStep.id} className="signup-canvas-header">
        <h1 className="signup-canvas-title">{currentStep.title}</h1>
        <p className="signup-canvas-subtitle">{currentStep.subtitle}</p>
      </BlurFade>

      <div className="signup-step-stack">
        {currentStep.id === 'contact' && (
          <>
            <AuthInput
              id="supplier-contact-person"
              name="contact_person"
              type="text"
              label="Full Name"
              required
              clearable
              value={formData.contact_person}
              onValueChange={(val) => handleInputChange('contact_person', val)}
              placeholder="Enter your full name"
              error={activeErrorField === 'contact_person' ? activeError : ''}
            />

            <AuthInput
              id="supplier-business-name"
              name="business_name"
              type="text"
              label="Business Name"
              required
              clearable
              value={formData.business_name}
              onValueChange={(val) => handleInputChange('business_name', val)}
              placeholder="Loom / Firm / Business name"
              error={activeErrorField === 'business_name' ? activeError : ''}
            />

            <AuthInput
              id="supplier-location-city"
              name="location_city"
              type="text"
              label="Location / City"
              required
              clearable
              value={formData.location_city}
              onValueChange={(val) => handleInputChange('location_city', val)}
              placeholder="e.g. Varanasi"
              error={activeErrorField === 'location_city' ? activeError : ''}
            />

            <div className="w365-field">
              <div className="w365-field-label-row">
                <label htmlFor="supplier-phone" className="w365-field-label">
                  <span>WhatsApp Number</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </label>
              </div>
              <div className="signup-input-phone-group">
                <AuthSelect
                  id="supplier-dial-code"
                  name="phone_country_code"
                  label="Country Code"
                  hideLabelVisually
                  value={formData.phone_country_code || '+91'}
                  onValueChange={(val) => handleInputChange('phone_country_code', val)}
                >
                  {COUNTRY_DIAL_CODES.map((item) => (
                    <option key={`${item.value}-${item.label}`} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </AuthSelect>

                <AuthInput
                  id="supplier-phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  clearable
                  value={formData.phone}
                  onValueChange={(val) =>
                    handleInputChange('phone', val.replace(/\D/g, '').slice(0, 15))
                  }
                  placeholder="WhatsApp number"
                  maxLength={15}
                  required
                  error={activeErrorField === 'phone' ? activeError : ''}
                />
              </div>
            </div>
          </>
        )}

        {currentStep.id === 'presence' && (
          <>
            <AuthInput
              id="supplier-business-email"
              name="business_email"
              type="email"
              label="Business Email"
              labelSubtext="(Optional)"
              clearable
              value={formData.business_email}
              onValueChange={(val) => handleInputChange('business_email', val)}
              placeholder="partner@example.com"
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              error={activeErrorField === 'business_email' ? activeError : ''}
            />

            <AuthInput
              id="supplier-instagram"
              name="instagram"
              type="text"
              label="Instagram Account"
              labelSubtext="(Optional)"
              clearable
              value={formData.instagram}
              onValueChange={(val) => handleInputChange('instagram', val)}
              placeholder="https://instagram.com/yourhandle or @yourhandle"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />

            <AuthInput
              id="supplier-website"
              name="ecommerce_website"
              type="url"
              label="eCommerce Website"
              labelSubtext="(Optional)"
              clearable
              value={formData.ecommerce_website}
              onValueChange={(val) => handleInputChange('ecommerce_website', val)}
              placeholder="https://yourbrand.com"
            />

            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>Do you have GST registration?</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <RadioPillList
                name="has_gst"
                ariaLabel="Do you have GST registration?"
                options={['Yes', 'No']}
                value={formData.has_gst}
                onSelect={(val) => handleInputChange('has_gst', val)}
              />
            </div>

            {formData.has_gst === 'Yes' && (
              <AuthInput
                id="supplier-gstin"
                name="gstin"
                type="text"
                label="GSTIN"
                required
                clearable
                value={formData.gstin}
                onValueChange={(val) => handleInputChange('gstin', val.toUpperCase())}
                placeholder="e.g. 09AAAAA0000A1Z5"
                maxLength={15}
                error={activeErrorField === 'gstin' ? activeError : ''}
              />
            )}
          </>
        )}

        {currentStep.id === 'role_exp' && (
          <>
            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>What best describes your business?</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <RadioPillList
                name="supplier_business_type"
                ariaLabel="Supplier Business Role"
                options={SUPPLIER_BUSINESS_TYPES}
                value={formData.business_type}
                onSelect={(val) => handleInputChange('business_type', val)}
              />
            </div>

            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>How long have you been in business?</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <RadioPillList
                name="supplier_experience"
                ariaLabel="Supplier Business Experience"
                options={SUPPLIER_EXPERIENCE_OPTIONS}
                value={formData.business_experience}
                onSelect={(val) => handleInputChange('business_experience', val)}
              />
            </div>
          </>
        )}

        {currentStep.id === 'products' && (
          <>
            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>What products do you supply?</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <CheckboxPillList
                ariaLabel="Products you supply"
                options={SUPPLIER_PRODUCTS}
                values={formData.supplied_products}
                onToggle={(item) => handleCheckboxToggle('supplied_products', item)}
              />
            </div>

            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>Which types of weaving do you specialise in?</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <CheckboxPillList
                ariaLabel="Weaving specialisations"
                options={SUPPLIER_WEAVING_TYPES}
                values={formData.weaving_specialisation}
                onToggle={(item) => handleCheckboxToggle('weaving_specialisation', item)}
              />
            </div>
          </>
        )}

        {currentStep.id === 'pricing_loc' && (
          <>
            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>Approximate wholesale price range</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <RadioPillList
                name="wholesale_price_range"
                ariaLabel="Supplier Wholesale Price Range"
                options={SUPPLIER_PRICE_RANGES}
                value={formData.wholesale_price_range}
                onSelect={(val) => handleInputChange('wholesale_price_range', val)}
              />
            </div>

            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>Where do you manufacture / source?</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <RadioPillList
                name="manufacturing_location"
                ariaLabel="Manufacturing location"
                options={['Varanasi', 'Other City']}
                value={formData.manufacturing_location}
                onSelect={(val) => handleInputChange('manufacturing_location', val)}
              />
            </div>

            {formData.manufacturing_location === 'Other City' && (
              <AuthInput
                id="supplier-other-city"
                name="other_city_name"
                type="text"
                label="Please specify the city"
                required
                clearable
                value={formData.other_city_name}
                onValueChange={(val) => handleInputChange('other_city_name', val)}
                placeholder="e.g. Surat, Chanderi, Kanchipuram"
                error={activeErrorField === 'other_city_name' ? activeError : ''}
              />
            )}
          </>
        )}

        {currentStep.id === 'catalogue' && (
          <>
            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>Do you offer single-piece supply?</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <RadioPillList
                name="single_piece_supply"
                ariaLabel="Single-piece supply"
                options={['Yes', 'No']}
                value={formData.single_piece_supply}
                onSelect={(val) => handleInputChange('single_piece_supply', val)}
              />
            </div>

            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>Can you provide consistent repeat supply?</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <RadioPillList
                name="repeat_supply"
                ariaLabel="Consistent repeat supply"
                options={['Yes', 'No']}
                value={formData.repeat_supply}
                onSelect={(val) => handleInputChange('repeat_supply', val)}
              />
            </div>

            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>Do you have a product catalogue for your website?</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <RadioPillList
                name="has_catalogue"
                ariaLabel="Product catalogue for website"
                options={['Yes', 'No']}
                value={formData.has_catalogue}
                onSelect={(val) => handleInputChange('has_catalogue', val)}
              />
            </div>

            <div className="w365-field">
              <div className="w365-field-label-row">
                <span className="w365-field-label">
                  <span>How do you source or create your catalogue?</span>
                  <span className="w365-field-required" aria-hidden="true">
                    *
                  </span>
                </span>
              </div>
              <RadioPillList
                name="catalogue_source"
                ariaLabel="Catalogue source"
                options={SUPPLIER_CATALOGUE_SOURCES}
                value={formData.catalogue_source}
                onSelect={(val) => handleInputChange('catalogue_source', val)}
              />
            </div>
          </>
        )}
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
          <span>{isLastStep ? 'Continue to Account Creation' : 'Continue'}</span>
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
