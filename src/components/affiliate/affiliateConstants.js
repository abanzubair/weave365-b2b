/**
 * @file affiliateConstants.js
 * @description Constants, step metadata, options, and validation logic for the
 * 4-step Weave 365 Affiliate Partner Application Form.
 */

import { ALL_EXISTING_COUNTRIES } from '../../constants/allCountries.js';

export const AFFILIATE_STEPS = [
  {
    id: 1,
    key: 'personal',
    shortTitle: 'Personal',
    title: 'Personal Information',
    subtitle: 'Tell us about yourself.',
  },
  {
    id: 2,
    key: 'marketing',
    shortTitle: 'Marketing',
    title: 'Marketing Profile',
    subtitle: 'Help us understand your promotional channels.',
  },
  {
    id: 3,
    key: 'experience',
    shortTitle: 'Experience',
    title: 'Affiliate Experience',
    subtitle: 'Share your affiliate background and how you plan to promote Weave 365.',
  },
  {
    id: 4,
    key: 'declaration',
    shortTitle: 'Declaration',
    title: 'Application Declaration',
    subtitle: 'Choose your partner referral code, payout method, and confirm your application.',
  },
];

export const AFFILIATE_COUNTRY_OPTIONS = [
  ...ALL_EXISTING_COUNTRIES.map((c) => c.name),
  'Other',
];

export const PRIMARY_PROMOTION_CHANNELS = [
  'Social Media',
  'YouTube',
  'Blog / Website',
  'WhatsApp / Telegram',
  'Email Marketing',
  'Paid Advertising',
  'Other',
];

export const AUDIENCE_SIZE_OPTIONS = [
  'Below 1,000',
  '1,000 – 5,000',
  '5,000 – 10,000',
  '10,000 – 50,000',
  '50,000+',
];

export const AFFILIATE_EXPERIENCE_OPTIONS = [
  'Beginner – New to affiliate marketing',
  'Less than 1 year',
  '1–3 years',
  'More than 3 years',
];

export const PROMOTION_METHOD_OPTIONS = [
  'Content Marketing / Product Reviews',
  'Social Media Marketing',
  'Influencer Marketing',
  'SEO / Blogging',
  'Paid Advertising',
  'Communities / Groups',
];

export const INITIAL_AFFILIATE_APPLICATION = {
  // Step 1 – Personal Information
  fullName: '',
  email: '',
  country: 'India',
  customCountry: '',

  // Step 2 – Marketing Profile
  primaryChannel: '',
  otherChannelNote: '',
  primaryUrl: '',
  audienceSize: '',

  // Step 3 – Affiliate Experience
  experience: '',
  promotionMethods: [],
  additionalLink: '',
  motivation: '',

  // Step 4 – Partner Code, Payout & Declaration (includes existing required fields)
  referralCode: '',
  payoutMethod: 'upi',
  upiId: '',
  bankName: '',
  accountNumber: '',
  ifsc: '',
  declarationAccepted: false,
};

/**
 * Normalizes a URL or social handle link so protocol-less domains get https://
 * while leaving empty values or @handles clean.
 */
export function normalizeAffiliateUrl(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('@')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function isValidUrlOrHandle(value) {
  const trimmed = String(value || '').trim();
  if (trimmed.length < 3) return false;
  if (trimmed.startsWith('@')) {
    return trimmed.length >= 2 && !/\s/.test(trimmed);
  }
  const normalized = normalizeAffiliateUrl(trimmed);
  try {
    const parsed = new URL(normalized);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validates a specific step (1–4) of the Affiliate Application Form.
 * @param {number} step
 * @param {typeof INITIAL_AFFILIATE_APPLICATION} form
 * @returns {{ isValid: boolean, errors: Record<string, string>, firstErrorField?: string }}
 */
export function validateAffiliateStep(step, form) {
  const errors = {};

  if (step === 1) {
    if (!String(form?.fullName || '').trim()) {
      errors.fullName = 'Please enter your full name.';
    }
    const email = String(form?.email || '').trim();
    if (!email || !EMAIL_PATTERN.test(email)) {
      errors.email = 'Please enter a valid email address (e.g. you@example.com).';
    }
    const country = String(form?.country || '').trim();
    if (!country) {
      errors.country = 'Please select your country.';
    } else if (country === 'Other' && !String(form?.customCountry || '').trim()) {
      errors.customCountry = 'Please specify your country name.';
    }
  } else if (step === 2) {
    if (!String(form?.primaryChannel || '').trim()) {
      errors.primaryChannel = 'Please select where you primarily promote products.';
    }
    const primaryUrl = String(form?.primaryUrl || '').trim();
    if (!primaryUrl) {
      errors.primaryUrl = 'Please enter your primary social media or website URL.';
    } else if (!isValidUrlOrHandle(primaryUrl)) {
      errors.primaryUrl = 'Please enter a valid URL (e.g. https://instagram.com/yourhandle or https://yoursite.com).';
    }
    if (!String(form?.audienceSize || '').trim()) {
      errors.audienceSize = 'Please select your approximate audience size.';
    }
  } else if (step === 3) {
    if (!String(form?.experience || '').trim()) {
      errors.experience = 'Please select your affiliate marketing experience.';
    }
    if (!Array.isArray(form?.promotionMethods) || form.promotionMethods.length === 0) {
      errors.promotionMethods = 'Please select at least one way you will promote Weave 365 products.';
    }
    const additionalLink = String(form?.additionalLink || '').trim();
    if (additionalLink && !isValidUrlOrHandle(additionalLink)) {
      errors.additionalLink = 'Please enter a valid URL or leave this field blank.';
    }
    const motivation = String(form?.motivation || '').trim();
    if (!motivation) {
      errors.motivation = 'Please tell us why you want to become a Weave 365 Affiliate.';
    } else if (motivation.length < 10) {
      errors.motivation = 'Please share a brief explanation (at least 10 characters).';
    }
  } else if (step === 4) {
    const code = String(form?.referralCode || '').trim().toUpperCase();
    if (!code || code.length < 3 || !/^[A-Z0-9]+$/.test(code)) {
      errors.referralCode = 'Referral code must be at least 3 alphanumeric characters (A-Z, 0-9).';
    }

    if (form?.payoutMethod === 'bank') {
      if (!String(form?.bankName || '').trim()) {
        errors.bankName = 'Please enter your Bank or Wise institution name.';
      }
      if (!String(form?.accountNumber || '').trim()) {
        errors.accountNumber = 'Please enter your Account Number or IBAN.';
      }
      if (!String(form?.ifsc || '').trim()) {
        errors.ifsc = 'Please enter your IFSC or SWIFT code.';
      }
    } else {
      const upi = String(form?.upiId || '').trim();
      if (!upi || !upi.includes('@')) {
        errors.upiId = 'Please enter a valid UPI ID (e.g. yourname@bank).';
      }
    }

    if (!form?.declarationAccepted) {
      errors.declarationAccepted = 'Please confirm the application declaration to submit.';
    }
  }

  const firstErrorField = Object.keys(errors)[0];
  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    firstErrorField,
  };
}

/**
 * Validates all 4 steps before final submission.
 * @param {typeof INITIAL_AFFILIATE_APPLICATION} form
 * @returns {{ isValid: boolean, failedStep?: number, errors: Record<string, string>, firstErrorField?: string }}
 */
export function validateAllAffiliateSteps(form) {
  for (const step of [1, 2, 3, 4]) {
    const res = validateAffiliateStep(step, form);
    if (!res.isValid) {
      return {
        isValid: false,
        failedStep: step,
        errors: res.errors,
        firstErrorField: res.firstErrorField,
      };
    }
  }
  return { isValid: true, errors: {} };
}
