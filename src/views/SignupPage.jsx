/**
 * @file SignupPage.jsx
 * @description Dedicated Signup & Authentication Page matching the modern split-screen
 * mesh-gradient design. Implements the new 3-way Signup Entry Flow:
 * - Business: Qualification Form (5 Questions) -> Account Creation
 * - Customer: Direct Account Creation
 * - Supplier: Supplier / Vendor Onboarding (Sections 5.1-5.4) -> Account Creation
 */
'use client';
import '../styles/signupPage.css';

import { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Store,
  AlertCircle,
  Loader2,
} from '../components/icons.jsx';
import { isSupabaseConfigured, supabase } from '../supabaseClient.js';
import { normalizePincodeInput } from '../storefrontShared.jsx';
import { WhatsappIcon } from '../components/WhatsappIcon.jsx';
import { syncProfileFromUser, loadProfileForUser, isProfileComplete } from '../utils/profileHelpers.js';
import { applyAutoApprovalToBuyerProfile, isAccountLocked, isVendorProfile } from '../utils/buyerAccess.js';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';
import { ProfileCompletionCard } from '../components/ProfileCompletionCard.jsx';
import { clearCachedAuth } from '../utils/authCache.js';

import { RoleEntryCards } from '../components/signup/RoleEntryCards.jsx';
import { SignupRoleChipBanner, getSignupRoleConfig } from '../components/signup/SignupRoleChipBanner.jsx';
import { BusinessQualificationForm } from '../components/signup/BusinessQualificationForm.jsx';
import { SupplierOnboardingForm } from '../components/signup/SupplierOnboardingForm.jsx';
import {
  BUSINESS_TYPES,
  INITIAL_BUSINESS_FORM,
  INITIAL_SUPPLIER_FORM,
  validateBusinessQualification,
  validateSupplierQualification,
  COUNTRY_DIAL_CODES,
} from '../components/signup/signupConstants.js';
import { ALL_EXISTING_COUNTRIES } from '../constants/allCountries.js';

const countryCodes = COUNTRY_DIAL_CODES;

function toTitleCaseName(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

function LegalDisclaimer({ isSupplier = false }) {
  return (
    <p className="signup-legal-disclaimer">
      By continuing, you agree to our{' '}
      <a
        href={isSupplier ? '/supplier-terms-conditions' : '/terms-conditions'}
        target="_blank"
        rel="noopener noreferrer"
      >
        {isSupplier ? 'Supplier Terms & Conditions' : 'Terms & Conditions'}
      </a>
      .
    </p>
  );
}

function GoogleButton({ onClick, text = "Continue with Google" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="signup-google-btn"
      aria-label={text}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
      </svg>
      <span>{text}</span>
    </button>
  );
}

export function SignupPage({
  user,
  setUser,
  buyerProfile,
  setBuyerProfile,
  navigate,
  initialMode = 'login',
  initialType = null,
}) {
  const profileComplete = isProfileComplete(user, buyerProfile);
  const accountLocked = isAccountLocked(buyerProfile, user);
  const isResettingPassword = initialMode === 'reset-password' ||
    (typeof window !== 'undefined' && window.location.hash.includes('type=recovery'));

  const isOnboarding = Boolean(
    !isResettingPassword &&
    initialMode !== 'forgot-password' &&
    user &&
    (!profileComplete || initialMode === 'complete-profile' || initialMode === 'completion-profile')
  );

  const [mode, setMode] = useState(() => {
    if (isResettingPassword) return 'reset-password';
    if (isOnboarding) return 'complete-profile';
    if (initialMode === 'complete-profile' || initialMode === 'completion-profile') return 'login';
    return initialMode || 'login';
  });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [resendLoading, setResendLoading] = useState(false);
  const [resendStatus, setResendStatus] = useState('');

  const profileCompletion = useMemo(
    () => calculateProfileCompletion(user, buyerProfile),
    [user, buyerProfile]
  );

  // ---------------------------------------------------------------------------
  // NEW SIGNUP FLOW STATE
  // ---------------------------------------------------------------------------
  const [selectedUserType, setSelectedUserType] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = sessionStorage.getItem('weave365_signup_flow');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.selectedUserType) return parsed.selectedUserType;
        }
      } catch {}
    }
    if (initialType) {
      const lower = String(initialType).toLowerCase().trim();
      if (lower === 'partner' || lower === 'vendor' || lower === 'seller' || lower === 'supplier') {
        return 'supplier';
      }
      if (lower === 'affiliate' || lower === 'influencer' || lower === 'promoter') {
        return 'affiliate';
      }
      if (lower === 'customer' || lower === 'buyer' || lower === 'user') {
        return 'customer';
      }
      return 'business';
    }
    return null;
  }); // 'business' | 'customer' | 'supplier' | 'affiliate' | null

  const [signupStep, setSignupStep] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = sessionStorage.getItem('weave365_signup_flow');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.signupStep === 'account-form' || parsed.signupStep === 'select-type') {
            return parsed.signupStep;
          }
        }
      } catch {}
    }
    if (initialType) {
      return 'account-form';
    }
    return 'select-type';
  }); // 'select-type' | 'business-qualification' | 'supplier-qualification' | 'account-form'

  const [businessForm, setBusinessForm] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = sessionStorage.getItem('weave365_signup_flow');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.businessForm) return { ...INITIAL_BUSINESS_FORM, ...parsed.businessForm };
        }
      } catch {}
    }
    if (initialType) {
      const lower = String(initialType).toLowerCase().trim();
      const matched = BUSINESS_TYPES.find(b => b.id === lower || b.subtype.toLowerCase() === lower);
      if (matched) {
        return { ...INITIAL_BUSINESS_FORM, business_type: matched.id };
      }
    }
    return { ...INITIAL_BUSINESS_FORM };
  });

  const [supplierForm, setSupplierForm] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = sessionStorage.getItem('weave365_signup_flow');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.supplierForm) return { ...INITIAL_SUPPLIER_FORM, ...parsed.supplierForm };
        }
      } catch {}
    }
    return { ...INITIAL_SUPPLIER_FORM };
  });

  const [qualValidationError, setQualValidationError] = useState('');
  const [qualErrorField, setQualErrorField] = useState('');
  const [affiliateCustomCountry, setAffiliateCustomCountry] = useState(false);

  // Standard Account Profile fields
  const [profile, setProfile] = useState(() => {
    const defaultProfile = {
      fullName: '',
      countryCode: '+91',
      whatsapp: '',
      businessName: '',
      website: '',
      socialHandle: '',
      buyerType: '',
      buyerSubtype: '',
      buyingBehavior: 'instant',
      city: '',
      state: '',
      pincode: '',
      country: 'India',
      interestedCategories: [],
      rememberMe: false,
    };
    if (typeof window !== 'undefined') {
      try {
        const saved = sessionStorage.getItem('weave365_signup_flow');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.profileDraft) {
            return { ...defaultProfile, ...parsed.profileDraft };
          }
        }
      } catch {}
    }
    return defaultProfile;
  });

  // Sync draft to sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.setItem(
        'weave365_signup_flow',
        JSON.stringify({
          selectedUserType,
          signupStep,
          businessForm,
          supplierForm,
          profileDraft: {
            fullName: profile.fullName,
            countryCode: profile.countryCode,
            businessName: profile.businessName,
            website: profile.website,
            socialHandle: profile.socialHandle,
            whatsapp: profile.whatsapp,
            city: profile.city,
            state: profile.state,
            pincode: profile.pincode,
            country: profile.country,
          },
        })
      );
    } catch {}
  }, [selectedUserType, signupStep, businessForm, supplierForm, profile]);

  // Sync initial type when passed via props / query params
  useEffect(() => {
    if (initialType) {
      const lower = String(initialType).toLowerCase().trim();
      if (lower === 'partner' || lower === 'vendor' || lower === 'seller' || lower === 'supplier') {
        setSelectedUserType('supplier');
        setSignupStep('account-form');
        setProfile((prev) => ({ ...prev, buyerType: 'vendor', buyerSubtype: 'Supplier' }));
      } else if (lower === 'affiliate' || lower === 'influencer' || lower === 'promoter') {
        setSelectedUserType('affiliate');
        setSignupStep('account-form');
        setProfile((prev) => ({ ...prev, buyerType: 'customer', buyerSubtype: 'Affiliate' }));
      } else if (lower === 'customer' || lower === 'buyer' || lower === 'user') {
        setSelectedUserType('customer');
        setSignupStep('account-form');
        setProfile((prev) => ({ ...prev, buyerType: 'customer', buyerSubtype: 'Customer' }));
      } else {
        setSelectedUserType('business');
        const matched = BUSINESS_TYPES.find(
          (b) =>
            b.id === lower ||
            b.subtype.toLowerCase() === lower ||
            (lower === 'website_owner' && b.id === 'online_store') ||
            (lower === 'website owner' && b.id === 'online_store')
        );
        if (matched) {
          setBusinessForm((prev) => ({ ...prev, business_type: matched.id }));
          setProfile((prev) => ({ ...prev, buyerSubtype: matched.subtype, buyerType: 'business' }));
        } else {
          setProfile((prev) => ({ ...prev, buyerType: 'business', buyerSubtype: 'Wholesaler' }));
        }
        setSignupStep('account-form');
      }
    }
  }, [initialType]);

  async function handleSignOut() {
    setLoading(true);
    try {
      if (isSupabaseConfigured) {
        await supabase.auth.signOut();
      }
      clearCachedAuth();
      if (setUser) setUser(null);
      if (setBuyerProfile) setBuyerProfile(null);
      setEmail('');
      setPassword('');
      setProfile((prev) => ({
        ...prev,
        website: '',
        socialHandle: '',
        buyerType: '',
        buyerSubtype: '',
      }));
      setMode('login');
      setMessage('');
      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', '/signup');
      }
      if (navigate) {
        navigate('signup');
      }
    } catch (err) {
      console.error('Sign out error:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogoutAndBrowseGuest() {
    setLoading(true);
    try {
      if (isSupabaseConfigured) {
        await supabase.auth.signOut().catch(() => {});
      }
      clearCachedAuth();
      if (setUser) setUser(null);
      if (setBuyerProfile) setBuyerProfile(null);
      setEmail('');
      setPassword('');
      setProfile((prev) => ({
        ...prev,
        website: '',
        socialHandle: '',
        buyerType: '',
        buyerSubtype: '',
      }));
      setMode('login');
      setMessage('');
      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', '/');
      }
      if (navigate) {
        navigate('home');
      } else if (typeof window !== 'undefined') {
        window.location.href = '/';
      }
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setLoading(false);
    }
  }

  // Pre-fill authenticated Google/User info & auto-complete pending registration if present
  useEffect(() => {
    if (!user) return;

    if (user.email) {
      setEmail(user.email);
    }
    const googleName = user.user_metadata?.full_name || user.user_metadata?.name || '';
    if (googleName) {
      setProfile((prev) => ({
        ...prev,
        fullName: prev.fullName || toTitleCaseName(googleName),
      }));
    }

    const existingBuyerProfile = buyerProfile || user.user_metadata?.buyer_profile;
    if (existingBuyerProfile) {
      setProfile((prev) => ({
        ...prev,
        website: prev.website || existingBuyerProfile.website || '',
        socialHandle: prev.socialHandle || existingBuyerProfile.social_handle || existingBuyerProfile.socialHandle || '',
        country: prev.country || existingBuyerProfile.country || 'India',
      }));
    }

    // Check if user completed the registration form before clicking "Sign up with Google"
    const pendingRaw = typeof window !== 'undefined' ? localStorage.getItem('pending_b2b_profile') : null;
    if (pendingRaw) {
      try {
        const pending = JSON.parse(pendingRaw);
        localStorage.removeItem('pending_b2b_profile');

        const cleanName = pending.fullName || toTitleCaseName(googleName || '');
        const cleanWhatsapp = String(pending.whatsapp || '').replace(/\D/g, '').slice(0, 15);
        const cleanPincode = normalizePincodeInput(pending.pincode || '');

        if (pending && (pending.user_type || pending.buyerType || cleanName)) {
          const isVendor = pending.buyerType === 'vendor' || pending.buyerSubtype === 'Vendor' || pending.user_type === 'supplier';
          const isAffiliate = !isVendor && (pending.user_type === 'affiliate' || pending.buyerSubtype === 'Affiliate' || pending.qualification?.user_type === 'affiliate');
          const isBusiness = !isVendor && !isAffiliate && (
            pending.user_type === 'business' ||
            pending.buyerType === 'business' ||
            pending.buyerType === 'reseller' ||
            (pending.buyerSubtype && pending.buyerSubtype !== 'Customer') ||
            Boolean(pending.businessName)
          );
          const userType = isVendor ? 'supplier' : (isBusiness ? 'business' : (isAffiliate ? 'affiliate' : 'customer'));
          const buyerType = isVendor ? 'vendor' : (isBusiness ? 'business' : 'customer');
          const role = isVendor ? 'vendor' : (isBusiness ? 'reseller' : 'customer');
          const buyerSubtype = pending.buyerSubtype || (isVendor ? 'Supplier' : (isBusiness ? 'Wholesaler' : (isAffiliate ? 'Affiliate' : 'Customer')));
          const countryCode = pending.countryCode || '+91';

          const newProfile = applyAutoApprovalToBuyerProfile({
            id: user.id,
            email: user.email,
            full_name: cleanName,
            business_name: pending.businessName || '',
            website: (pending.website || '').trim(),
            social_handle: (pending.socialHandle || pending.social_handle || '').trim(),
            whatsapp: cleanWhatsapp ? `${countryCode} ${cleanWhatsapp}` : '',
            whatsapp_country_code: countryCode,
            whatsapp_number: cleanWhatsapp,
            user_type: userType,
            qualification: pending.qualification || (isBusiness ? { user_type: 'business' } : isVendor ? { user_type: 'supplier' } : isAffiliate ? { user_type: 'affiliate' } : null),
            buyer_type: buyerType,
            buyer_subtype: buyerSubtype,
            role: role,
            city: pending.city || '',
            state: pending.state || '',
            pincode: cleanPincode,
            country: pending.country || (isAffiliate ? 'India' : ''),
            interested_categories: Array.isArray(pending.interestedCategories) ? pending.interestedCategories : [],
            buying_behavior: 'instant',
            approval_status: 'approved',
            price_group: 'approved',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });

          (async () => {
            setLoading(true);
            if (isSupabaseConfigured) {
              await supabase.auth.updateUser({
                data: {
                  buyer_profile: newProfile,
                  user_type: newProfile.user_type,
                  buyer_type: newProfile.buyer_type,
                  qualification: newProfile.qualification,
                  role: newProfile.role,
                  full_name: cleanName,
                },
              });
              await syncProfileFromUser({
                ...user,
                user_metadata: {
                  ...user.user_metadata,
                  buyer_profile: newProfile,
                  qualification: newProfile.qualification,
                },
              });
            }
            if (setBuyerProfile) setBuyerProfile(newProfile);
            setLoading(false);
            if (navigate) {
              if (isAffiliate) {
                navigate('account', 'influencer');
              } else {
                navigate(isVendor ? 'account' : 'home');
              }
            }
          })();
          return;
        }
      } catch (e) {
        console.error('Error applying pending registration:', e);
      }
    }

    // Do NOT hijack mode to complete-profile if resetting password or viewing forgot password
    if (
      mode === 'reset-password' ||
      initialMode === 'reset-password' ||
      mode === 'forgot-password' ||
      initialMode === 'forgot-password' ||
      (typeof window !== 'undefined' && window.location.hash.includes('type=recovery'))
    ) {
      return;
    }

    const activeProf = buyerProfile || user?.user_metadata?.buyer_profile;
    const profileDone = isProfileComplete(user, activeProf);

    if (!profileDone) {
      setMode('complete-profile');
    } else {
      const currentLocked = isAccountLocked(activeProf, user);
      if (currentLocked && navigate) {
        navigate('account');
        return;
      }
    }
  }, [user, buyerProfile, initialMode, mode, navigate, setBuyerProfile]);

  useEffect(() => {
    if (isOnboarding || mode === 'complete-profile') {
      document.title = 'Complete Your Profile - Weave 365';
    } else {
      document.title = mode === 'register' ? 'Weave 365 Sign-up' : 'Weave 365 Sign-in';
    }
  }, [mode, isOnboarding]);

  useEffect(() => {
    if (initialMode) {
      if (initialMode === 'reset-password') {
        setMode('reset-password');
      } else if (!user) {
        setMode(
          initialMode === 'complete-profile' || initialMode === 'completion-profile'
            ? 'login'
            : initialMode
        );
      }
    }
  }, [initialMode, user]);

  function updateProfile(field, value) {
    setProfile((current) => ({ ...current, [field]: value }));
  }

  // ---------------------------------------------------------------------------
  // STEP NAVIGATION HANDLERS (ENFORCING BYPASS PREVENTION)
  // ---------------------------------------------------------------------------
  function handleSelectUserType(typeId) {
    setSelectedUserType(typeId);
    setQualValidationError('');
    setQualErrorField('');

    if (typeId === 'customer') {
      setProfile((prev) => ({
        ...prev,
        buyerType: 'customer',
        buyerSubtype: 'Customer',
      }));
      setSignupStep('account-form');
    } else if (typeId === 'business') {
      setProfile((prev) => ({
        ...prev,
        buyerType: 'business',
        buyerSubtype: prev.buyerSubtype || 'Wholesaler',
      }));
      setSignupStep(isOnboarding || mode === 'complete-profile' ? 'business-qualification' : 'account-form');
    } else if (typeId === 'supplier') {
      setProfile((prev) => ({
        ...prev,
        buyerType: 'vendor',
        buyerSubtype: 'Supplier',
      }));
      setSignupStep(isOnboarding || mode === 'complete-profile' ? 'supplier-qualification' : 'account-form');
    } else if (typeId === 'affiliate') {
      setProfile((prev) => ({
        ...prev,
        buyerType: 'customer',
        buyerSubtype: 'Affiliate',
      }));
      setSignupStep('account-form');
    }
  }

  function handleContinueBusinessQualification() {
    const val = validateBusinessQualification(businessForm);
    if (!val.isValid) {
      setQualValidationError(val.error);
      setQualErrorField(val.field);
      return;
    }
    setQualValidationError('');
    setQualErrorField('');

    const matched = BUSINESS_TYPES.find((b) => b.id === businessForm.business_type);
    setProfile((prev) => ({
      ...prev,
      buyerSubtype: matched?.subtype || 'Wholesaler',
      buyerType: 'business',
    }));
    setSignupStep('account-form');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleContinueSupplierQualification() {
    const val = validateSupplierQualification(supplierForm);
    if (!val.isValid) {
      setQualValidationError(val.error);
      setQualErrorField(val.field);
      return;
    }
    setQualValidationError('');
    setQualErrorField('');

    // Pre-populate account details from supplier answers
    setProfile((prev) => ({
      ...prev,
      fullName: supplierForm.contact_person || prev.fullName,
      businessName: supplierForm.business_name || prev.businessName,
      city: supplierForm.location_city || prev.city,
      countryCode: supplierForm.phone_country_code || prev.countryCode || '+91',
      whatsapp: String(supplierForm.phone || '').replace(/\D/g, '').slice(0, 15) || prev.whatsapp,
      website: (supplierForm.ecommerce_website || '').trim() || prev.website,
      socialHandle: (supplierForm.instagram || '').trim() || prev.socialHandle,
      buyerType: 'vendor',
      buyerSubtype: supplierForm.business_type || 'Supplier',
    }));
    if (supplierForm.business_email) {
      setEmail(supplierForm.business_email);
    }
    setSignupStep('account-form');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleBackToRoleSelection() {
    setSignupStep('select-type');
    setQualValidationError('');
    setQualErrorField('');
  }

  function handleBackFromAccountForm() {
    if (isOnboarding || mode === 'complete-profile') {
      if (selectedUserType === 'business') {
        setSignupStep('business-qualification');
      } else if (selectedUserType === 'supplier') {
        setSignupStep('supplier-qualification');
      } else {
        setSignupStep('select-type');
      }
    } else {
      setSignupStep('select-type');
    }
    setQualValidationError('');
    setQualErrorField('');
  }

  // ---------------------------------------------------------------------------
  // PROFILE BUILDER
  // ---------------------------------------------------------------------------
  function buildBuyerProfile({ isQuickRegister = false } = {}) {
    const isVendor = selectedUserType === 'supplier';
    const isAffiliate = selectedUserType === 'affiliate';
    const useSupplierForm = isVendor && !isQuickRegister;
    const cleanName = toTitleCaseName(
      useSupplierForm ? (supplierForm.contact_person || profile.fullName) : profile.fullName
    );
    const cleanWhatsapp = String(
      useSupplierForm ? (supplierForm.phone || profile.whatsapp) : (profile.whatsapp || '')
    ).replace(/\D/g, '').slice(0, 15);
    const cleanCity = isQuickRegister
      ? ''
      : (useSupplierForm ? (supplierForm.location_city || profile.city) : (profile.city || '')).trim();
    const cleanBusinessName = (
      useSupplierForm ? (supplierForm.business_name || profile.businessName) : (profile.businessName || '')
    ).trim();
    const cleanWebsite = isQuickRegister
      ? ''
      : (useSupplierForm ? (supplierForm.ecommerce_website || profile.website) : (profile.website || '')).trim();
    const cleanSocial = isQuickRegister
      ? ''
      : (useSupplierForm ? (supplierForm.instagram || profile.socialHandle) : (profile.socialHandle || '')).trim();

    let buyerSubtype = 'Customer';
    if (selectedUserType === 'business') {
      const matched = BUSINESS_TYPES.find((b) => b.id === businessForm.business_type);
      buyerSubtype = isQuickRegister ? 'Wholesaler' : (matched?.subtype || profile.buyerSubtype || 'Wholesaler');
    } else if (selectedUserType === 'supplier') {
      buyerSubtype = isQuickRegister ? 'Supplier' : (supplierForm.business_type || 'Supplier');
    } else if (isAffiliate) {
      buyerSubtype = 'Affiliate';
    } else {
      buyerSubtype = 'Customer';
    }

    const qualificationData = isQuickRegister
      ? (selectedUserType === 'business'
          ? { user_type: 'business' }
          : selectedUserType === 'supplier'
            ? { user_type: 'supplier' }
            : isAffiliate
              ? { user_type: 'affiliate' }
              : null)
      : selectedUserType === 'business'
        ? {
            ...businessForm,
            website: cleanWebsite,
            social_handle: cleanSocial,
            user_type: 'business',
            business_type_label: BUSINESS_TYPES.find((b) => b.id === businessForm.business_type)?.label || 'Wholesaler',
          }
        : selectedUserType === 'supplier'
          ? {
              ...supplierForm,
              user_type: 'supplier',
            }
          : isAffiliate
            ? { user_type: 'affiliate' }
            : null;

    const isBusiness = selectedUserType === 'business';
    const userType = isVendor ? 'supplier' : (isBusiness ? 'business' : (isAffiliate ? 'affiliate' : 'customer'));
    const buyerType = isVendor ? 'vendor' : (isBusiness ? 'business' : 'customer');
    const role = isVendor ? 'vendor' : (isBusiness ? 'reseller' : 'customer');
    const resolvedCountryCode = useSupplierForm
      ? (supplierForm.phone_country_code || profile.countryCode || '+91')
      : (profile.countryCode || '+91');
    const resolvedCountry = (profile.country || 'India').trim();

    return applyAutoApprovalToBuyerProfile({
      full_name: cleanName,
      whatsapp: `${resolvedCountryCode} ${cleanWhatsapp}`,
      whatsapp_country_code: resolvedCountryCode,
      whatsapp_number: cleanWhatsapp,
      business_name: cleanBusinessName,
      website: cleanWebsite,
      social_handle: cleanSocial,
      user_type: userType,
      qualification: qualificationData,
      buyer_type: buyerType,
      buyer_subtype: buyerSubtype,
      role: role,
      buying_behavior: profile.buyingBehavior || 'instant',
      city: cleanCity,
      state: isQuickRegister ? '' : (profile.state?.trim() || ''),
      pincode: isQuickRegister ? '' : normalizePincodeInput(profile.pincode),
      country: isQuickRegister && !isAffiliate ? '' : resolvedCountry,
      interested_categories: isQuickRegister
        ? []
        : isVendor
          ? (supplierForm.supplied_products || ['Saree'])
          : (profile.interestedCategories || []),
      price_group: 'approved',
      approval_status: 'approved',
    });
  }

  async function checkEmailExists(inputEmail) {
    const clean = String(inputEmail || '').trim().toLowerCase();
    if (!clean) return false;

    try {
      const res = await fetch('/api/check-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean }),
      });
      if (res.ok) {
        const data = await res.json();
        return Boolean(data?.exists);
      }
    } catch (e) {
      console.warn('API check-email error:', e);
    }

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, email')
          .ilike('email', clean)
          .maybeSingle();
        if (!error && data) return true;
      } catch (e) {
        console.warn('Client supabase email check error:', e);
      }
    }

    return false;
  }

  async function handleForgotPassword(event) {
    event.preventDefault();
    setMessage('');

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) {
      setMessage('Please enter your email address.');
      return;
    }

    if (!isSupabaseConfigured) {
      setMessage('Password reset is temporarily unavailable.');
      return;
    }

    const exists = await checkEmailExists(cleanEmail);
    if (!exists) {
      setMessage('account-not-found');
      return;
    }

    const redirectUrl = typeof window !== 'undefined'
      ? `${window.location.origin}/signup?mode=reset-password`
      : 'https://www.weave365.com/signup?mode=reset-password';

    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: redirectUrl,
    });

    if (error) {
      setMessage(error.message);
    } else {
      setMessage('reset-link-sent');
    }
  }

  async function handleResetPassword(event) {
    event.preventDefault();
    setMessage('');

    if (!newPassword || newPassword.length < 6) {
      setMessage('Password must be at least 6 characters.');
      return;
    }

    if (!isSupabaseConfigured) {
      setMessage('Password update is temporarily unavailable.');
      return;
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      setMessage(error.message);
    } else {
      await supabase.auth.signOut().catch(() => {});
      if (setUser) setUser(null);
      if (setBuyerProfile) setBuyerProfile(null);
      setMessage('Password updated successfully! Please sign in with your new password.');
      setTimeout(() => {
        setMode('login');
        setNewPassword('');
        setMessage('');
        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', '/signup?mode=login');
        }
      }, 1500);
    }
  }

  async function handleSocialLogin(provider) {
    if (isSupabaseConfigured) {
      try {
        setLoading(true);
        await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/` : undefined,
          },
        });
      } catch (err) {
        setMessage(err.message || 'Social login failed.');
        setLoading(false);
      }
    } else {
      setMessage('Social login is temporarily unavailable.');
    }
  }

  // ---------------------------------------------------------------------------
  // GOOGLE REGISTRATION (MINIMAL SIGNUP -> PROGRESSIVE PROFILE IN /account)
  // ---------------------------------------------------------------------------
  function handleGoogleRegister() {
    if (!selectedUserType) {
      setMessage('Please select which best describes you.');
      setSignupStep('select-type');
      return;
    }

    const cleanName = toTitleCaseName(profile.fullName);
    const cleanWhatsapp = String(profile.whatsapp || '').replace(/\D/g, '').slice(0, 15);
    const cleanBusinessName = (profile.businessName || '').trim();
    const isVendor = selectedUserType === 'supplier';
    const isBusiness = selectedUserType === 'business';
    const isAffiliate = selectedUserType === 'affiliate';
    const userType = isVendor ? 'supplier' : (isBusiness ? 'business' : (isAffiliate ? 'affiliate' : 'customer'));
    const buyerType = isVendor ? 'vendor' : (isBusiness ? 'business' : 'customer');
    const role = isVendor ? 'vendor' : (isBusiness ? 'reseller' : 'customer');
    const buyerSubtype = isVendor ? 'Supplier' : (isBusiness ? 'Wholesaler' : (isAffiliate ? 'Affiliate' : 'Customer'));
    const qualificationData = isBusiness
      ? { user_type: 'business' }
      : isVendor
        ? { user_type: 'supplier' }
        : isAffiliate
          ? { user_type: 'affiliate' }
          : null;

    const pendingProfile = {
      fullName: cleanName,
      whatsapp: cleanWhatsapp,
      countryCode: profile.countryCode || '+91',
      country: profile.country || 'India',
      businessName: cleanBusinessName,
      user_type: userType,
      qualification: qualificationData,
      buyerType: buyerType,
      buyerSubtype: buyerSubtype,
      role: role,
    };

    try {
      localStorage.setItem('pending_b2b_profile', JSON.stringify(pendingProfile));
    } catch (e) {
      console.error('Storage error:', e);
    }

    handleSocialLogin('google');
  }

  const cleanSellerName = profile.fullName || supplierForm.contact_person || '';
  const cleanSellerBusiness = profile.businessName || supplierForm.business_name || '';
  const cleanSellerPhone = profile.whatsapp || supplierForm.phone || '';
  const cleanSellerCity = profile.city || supplierForm.location_city || '';

  const sellerWaMessage = [
    'Hello Weave 365 Onboarding Team,',
    '',
    'I have just registered as a Seller on Weave 365:',
    cleanSellerName ? `• Name: ${cleanSellerName}` : null,
    cleanSellerBusiness ? `• Business / Loom: ${cleanSellerBusiness}` : null,
    cleanSellerPhone ? `• Phone: ${cleanSellerPhone}` : null,
    cleanSellerCity ? `• Location: ${cleanSellerCity}` : null,
    '',
    'I would like to fast-track my verification and discuss listing my product collection.'
  ].filter(Boolean).join('\n');

  const sellerWaUrl = `https://wa.me/919919101369?text=${encodeURIComponent(sellerWaMessage)}`;

  async function handleResendVerification(targetEmail) {
    const toEmail = (targetEmail || supplierForm.business_email || email || '').trim();
    if (!toEmail) return;
    setResendLoading(true);
    setResendStatus('');
    try {
      const redirectUrl = typeof window !== 'undefined'
        ? `${window.location.origin}/`
        : 'https://www.weave365.com/';
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email: toEmail,
          options: {
            emailRedirectTo: redirectUrl,
          },
        });
        if (error) {
          setResendStatus(error.message || 'Unable to resend email at this time.');
        } else {
          setResendStatus('Verification link resent! Please check your inbox and spam folder.');
        }
      } else {
        setResendStatus('Verification service unavailable.');
      }
    } catch (err) {
      setResendStatus('Failed to resend. Please try again later.');
    } finally {
      setResendLoading(false);
    }
  }

  // ---------------------------------------------------------------------------
  // FORM SUBMISSION (WITH COMPLETE BYPASS ENFORCEMENT)
  // ---------------------------------------------------------------------------
  async function submit(event) {
    event.preventDefault();
    if (loading) return;
    setMessage('');
    setLoading(true);

    try {
      if (mode === 'forgot-password') {
        await handleForgotPassword(event);
        setLoading(false);
        return;
      }

      if (mode === 'reset-password') {
        await handleResetPassword(event);
        setLoading(false);
        return;
      }

      // Handle Post-Google Onboarding / Complete Profile
      if (mode === 'complete-profile') {
        if (!selectedUserType) {
          setMessage('Please select which best describes you.');
          setSignupStep('select-type');
          setLoading(false);
          return;
        }

        if (selectedUserType === 'business') {
          const bVal = validateBusinessQualification(businessForm);
          if (!bVal.isValid) {
            setQualValidationError(bVal.error);
            setQualErrorField(bVal.field);
            setSignupStep('business-qualification');
            setLoading(false);
            return;
          }
        } else if (selectedUserType === 'supplier') {
          const sVal = validateSupplierQualification(supplierForm);
          if (!sVal.isValid) {
            setQualValidationError(sVal.error);
            setQualErrorField(sVal.field);
            setSignupStep('supplier-qualification');
            setLoading(false);
            return;
          }
        }

        const cleanName = toTitleCaseName(profile.fullName);
        const cleanWhatsapp = String(profile.whatsapp || '').replace(/\D/g, '').slice(0, 15);
        const cleanPincode = normalizePincodeInput(profile.pincode);

        if (
          !cleanName ||
          !profile.city.trim() ||
          !profile.state.trim() ||
          cleanWhatsapp.length < 6 ||
          cleanWhatsapp.length > 15 ||
          cleanPincode.trim().length < 3
        ) {
          setMessage(
            'Please complete every required field. Please enter a valid WhatsApp / phone number and postal / pincode.'
          );
          setLoading(false);
          return;
        }

        if (selectedUserType === 'business') {
          if (!(profile.businessName || '').trim()) {
            setMessage('Please enter your Business / Brand Name.');
            setLoading(false);
            return;
          }
        }

        const newProfile = buildBuyerProfile();
        const isVendor = newProfile.buyer_type === 'vendor' || newProfile.role === 'vendor';

        if (isSupabaseConfigured) {
          const { data: updatedAuth, error: authErr } = await supabase.auth.updateUser({
            data: {
              buyer_profile: newProfile,
              user_type: newProfile.user_type,
              buyer_type: newProfile.buyer_type,
              qualification: newProfile.qualification,
              role: newProfile.role,
              full_name: cleanName,
            },
          });

          if (authErr) {
            setMessage(authErr.message);
            setLoading(false);
            return;
          }

          const targetUser = updatedAuth?.user || user;
          if (setUser) setUser(targetUser);

          const profileResult = await syncProfileFromUser(targetUser);
          if (profileResult.error) {
            console.error('Profile sync error:', profileResult.error);
          }
        }

        if (setBuyerProfile) {
          setBuyerProfile(newProfile);
        }

        setMessage('Profile completed successfully! Redirecting...');
        setTimeout(() => {
          if (selectedUserType === 'affiliate') {
            navigate('account', 'influencer');
          } else {
            navigate(newProfile.buyer_type === 'vendor' ? 'account' : 'home');
          }
        }, 700);
        return;
      }

      if (mode === 'register') {
        if (!selectedUserType) {
          setMessage('Please select which best describes you.');
          setSignupStep('select-type');
          setLoading(false);
          return;
        }

        const cleanName = toTitleCaseName(profile.fullName);
        const cleanWhatsapp = String(profile.whatsapp || '').replace(/\D/g, '').slice(0, 15);
        const cleanBusinessName = (profile.businessName || '').trim();
        const cleanCountry = (profile.country || '').trim();
        const cleanEmail = String(email || '').trim();

        if (!cleanName) {
          setMessage('Please enter your full name.');
          setLoading(false);
          return;
        }

        if (selectedUserType === 'business' && !cleanBusinessName) {
          setMessage('Please enter your Business / Brand Name.');
          setLoading(false);
          return;
        }

        if (selectedUserType === 'affiliate' && !cleanCountry) {
          setMessage('Please select or enter your country.');
          setLoading(false);
          return;
        }

        if (cleanWhatsapp.length < 6 || cleanWhatsapp.length > 15) {
          setMessage('Please enter a valid WhatsApp number (6-15 digits).');
          setLoading(false);
          return;
        }

        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          setMessage('Please enter a valid email address.');
          setLoading(false);
          return;
        }

        if (!password || password.length < 6) {
          setMessage('Password must be at least 6 characters.');
          setLoading(false);
          return;
        }

        // Keep supplierForm basics in sync in case they continue to full onboarding after signup
        if (selectedUserType === 'supplier') {
          setSupplierForm((prev) => ({
            ...prev,
            contact_person: cleanName,
            business_name: cleanBusinessName,
            business_email: cleanEmail,
            phone_country_code: profile.countryCode || '+91',
            phone: cleanWhatsapp,
          }));
        }

        setProfile((current) => ({
          ...current,
          fullName: cleanName,
          businessName: cleanBusinessName,
          whatsapp: cleanWhatsapp,
          ...(cleanCountry ? { country: cleanCountry } : {}),
        }));
      }

      const registeredProfile = mode === 'register' ? buildBuyerProfile({ isQuickRegister: true }) : {};
      const isVendorRegister = selectedUserType === 'supplier' || registeredProfile.buyer_type === 'vendor' || registeredProfile.role === 'vendor';
      const isAffiliateRegister = selectedUserType === 'affiliate' || registeredProfile.user_type === 'affiliate';

      if (!isSupabaseConfigured) {
        setMessage('Authentication service is temporarily unavailable. Please try again later.');
        setLoading(false);
        return;
      }

      const redirectPath = isAffiliateRegister ? '/account?tab=influencer' : '/account?tab=profile';
      const redirectUrl = typeof window !== 'undefined'
        ? `${window.location.origin}${redirectPath}`
        : `https://www.weave365.com${redirectPath}`;

      const authEmail = String(email || '').trim();

      const result =
        mode === 'login'
          ? await supabase.auth.signInWithPassword({ email, password })
          : await supabase.auth.signUp({
            email: authEmail,
            password,
            options: {
              emailRedirectTo: redirectUrl,
              data: {
                buyer_profile: registeredProfile,
                user_type: registeredProfile.user_type,
                buyer_type: registeredProfile.buyer_type,
                qualification: registeredProfile.qualification,
                role: registeredProfile.role,
                full_name: toTitleCaseName(profile.fullName),
              },
            },
          });

      if (result.error) {
        if (result.error.message?.toLowerCase().includes('email not confirmed')) {
          setMessage('email-not-confirmed');
        } else {
          setMessage(result.error.message);
        }
        setLoading(false);
      } else {
        if (mode === 'register') {
          localStorage.setItem('just_registered_b2b', 'true');
          try {
            sessionStorage.removeItem('weave365_signup_flow');
          } catch {}

          if (!result.data.session) {
            setMessage(isVendorRegister ? 'seller-registered' : 'verification-email-sent');
            setLoading(false);
            return;
          }

          if (result.data.user && setUser) {
            setUser(result.data.user);
          }
          if (setBuyerProfile) {
            setBuyerProfile(registeredProfile);
          }
          await syncProfileFromUser(result.data.user);

          setLoading(false);
          if (isAffiliateRegister) {
            navigate('account', 'influencer');
          } else {
            navigate('home');
          }
        } else {
          const loggedUser = result.data.user;
          if (setUser) setUser(loggedUser);
          await syncProfileFromUser(loggedUser);
          const profileData = await loadProfileForUser(loggedUser);
          if (setBuyerProfile && profileData.profile) {
            setBuyerProfile(profileData.profile);
          }
          const activeProf = profileData.profile || loggedUser.user_metadata?.buyer_profile;
          const userIsLocked = isAccountLocked(activeProf, loggedUser);
          const isAffiliateLogin =
            activeProf?.user_type === 'affiliate' ||
            activeProf?.qualification?.user_type === 'affiliate' ||
            String(activeProf?.buyer_subtype || '').toLowerCase().trim() === 'affiliate';

          if (userIsLocked) {
            navigate('account');
          } else if (isAffiliateLogin) {
            navigate('account', 'influencer');
          } else {
            navigate('home');
          }
        }
      }
    } catch (err) {
      setMessage(err.message || 'An unexpected error occurred.');
      setLoading(false);
    }
  }

  return (
    <div className="signup-page-wrapper">
      <div className="signup-container">
        {/* Left Side (Desktop) / Top Banner (Mobile): Modern Hero Card */}
        <div className="signup-hero-card">
          <div className="signup-hero-mobile-content">
            <h2 className="signup-hero-mobile-title">
              {mode === 'login'
                ? 'Welcome back'
                : mode === 'forgot-password'
                  ? 'Reset password'
                  : mode === 'reset-password'
                    ? 'Set new password'
                    : 'Create an account'}
            </h2>
          </div>

          <div className="signup-hero-bottom">
            <h1 className="signup-hero-headline">
              Authentic Banarasi Sarees and Suits, Direct from Varanasi Looms, Zero Middlemen
            </h1>
            <p className="signup-hero-supporting">
              Buy wholesale or single piece for your business, resell with zero stock, shop for yourself, or supply directly on Weave 365.
            </p>
            <ul className="signup-hero-trust-list" role="list">
              <li>
                <Check size={16} className="signup-hero-trust-icon" aria-hidden="true" />
                <span>Start from 1 piece or order in bulk</span>
              </li>
              <li>
                <Check size={16} className="signup-hero-trust-icon" aria-hidden="true" />
                <span>Free shipping across India, delivery to 25+ countries</span>
              </li>
              <li>
                <Check size={16} className="signup-hero-trust-icon" aria-hidden="true" />
                <span>Free account with instant catalogue and wholesale price access</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Right Side: Form Panel */}
        <div className="signup-form-panel">
          <div className="signup-form-inner">
            {/* Seller Registration Email Verification State */}
            {message === 'seller-registered' ? (
              <div className="seller-verify-card">
                <div className="seller-verify-icon-wrap">
                  <Mail size={22} strokeWidth={1.8} />
                </div>
                <h2 className="seller-verify-title">Check your email</h2>
                <p className="seller-verify-desc">
                  We sent a verification link to <span className="seller-verify-email">{supplierForm.business_email || email}</span>. Click the link to confirm your email and activate your seller account.
                </p>

                <div style={{ textAlign: 'left', margin: '16px 0' }}>
                  <ProfileCompletionCard
                    completion={calculateProfileCompletion(null, buildBuyerProfile({ isQuickRegister: true }))}
                    compact
                    subtitleOverride="Verify your email, then complete the remaining supplier details in your account."
                  />
                </div>

                <div className="seller-verify-actions">
                  <button
                    type="button"
                    className="seller-verify-primary-btn"
                    onClick={() => {
                      setMode('login');
                      setMessage('');
                      setSignupStep('select-type');
                    }}
                  >
                    Back to Sign In
                  </button>

                  <div className="seller-verify-resend-wrap">
                    <span>Didn't receive the email?</span>
                    <button
                      type="button"
                      onClick={() => handleResendVerification(supplierForm.business_email || email)}
                      disabled={resendLoading}
                      className="seller-verify-text-link"
                    >
                      {resendLoading ? 'Sending...' : 'Resend link'}
                    </button>
                  </div>

                  {resendStatus && (
                    <span className={`seller-verify-status-msg ${resendStatus.includes('resent') ? 'success' : 'error'}`}>
                      {resendStatus}
                    </span>
                  )}
                </div>

                {sellerWaUrl && (
                  <div className="seller-verify-support">
                    <span>Need help?</span>
                    <a
                      href={sellerWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="seller-verify-wa-link"
                    >
                      Contact support
                    </a>
                  </div>
                )}
              </div>
            ) : message === 'verification-email-sent' ? (
              <div className="signup-status-card">
                <div className="signup-status-icon">
                  <Mail size={24} />
                </div>
                <h2 className="signup-status-title">Check your inbox</h2>
                <p className="signup-status-desc">
                  We sent a verification link to <strong style={{ color: 'var(--slate-900)' }}>{email}</strong>.{' '}
                  {selectedUserType === 'affiliate'
                    ? 'Please confirm your email address to activate your account and complete your affiliate application to unlock your referral code and link.'
                    : 'Please confirm your email address to activate your account and unlock factory wholesale pricing.'}
                </p>
                <div style={{ textAlign: 'left', margin: '16px 0 20px' }}>
                  <ProfileCompletionCard
                    completion={calculateProfileCompletion(null, buildBuyerProfile({ isQuickRegister: true }))}
                    compact
                    subtitleOverride={
                      selectedUserType === 'affiliate'
                        ? 'Once you verify your email, go to Account → Affiliates to submit your 4-step affiliate application.'
                        : 'Once you verify your email, complete the remaining steps in your profile to unlock all features.'
                    }
                  />
                </div>
                <button
                  type="button"
                  className="signup-submit-btn"
                  onClick={() => {
                    setMode('login');
                    setMessage('');
                  }}
                >
                  Back to Login <ArrowRight size={16} />
                </button>
              </div>
            ) : mode === 'forgot-password' ? (
              /* Forgot Password Mode */
              <div>
                <div className="signup-form-header">
                  <button
                    type="button"
                    onClick={() => { setMode('login'); setMessage(''); }}
                    className="signup-back-btn"
                  >
                    <ArrowLeft size={16} /> Back to Login
                  </button>
                  <h2 className="signup-form-title">Reset your password</h2>
                  <p className="signup-form-subtitle">
                    Enter your email address and we'll send you a link to reset your password.
                  </p>
                </div>

                <form onSubmit={submit} className="signup-form">
                  <div className="signup-field">
                    <label className="signup-label">Your email</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      required
                      className="signup-input"
                    />
                  </div>

                  <button type="submit" className="signup-submit-btn" disabled={loading}>
                    {loading ? <><Loader2 size={16} className="auth-spinner" /> Sending Link...</> : 'Send Reset Link'}
                  </button>
                </form>

                {message === 'account-not-found' && (
                  <div className="signup-alert-not-found">
                    <div className="alert-not-found-icon">
                      <AlertCircle size={18} />
                    </div>
                    <div className="alert-not-found-body">
                      <div className="alert-not-found-title">Account Not Found</div>
                      <p className="alert-not-found-desc">
                        No registered wholesale account exists for <strong>{email}</strong>. Please check for typos or create a new account.
                      </p>
                      <button
                        type="button"
                        className="signup-not-found-btn"
                        onClick={() => {
                          setMode('register');
                          setSignupStep('select-type');
                          setMessage('');
                        }}
                      >
                        <span>Sign Up for an Account</span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
                {message === 'reset-link-sent' && (
                  <p className="signup-alert-success">
                    ✓ Reset link sent! Please check your email inbox and spam folder.
                  </p>
                )}
                {message && message !== 'reset-link-sent' && message !== 'account-not-found' && (
                  <div className="signup-alert-error">
                    <AlertCircle size={16} style={{ flexShrink: 0 }} />
                    <span>{message}</span>
                  </div>
                )}
              </div>
            ) : mode === 'reset-password' ? (
              /* Reset Password Mode */
              <div>
                <div className="signup-form-header">
                  <h2 className="signup-form-title">Set new password</h2>
                  <p className="signup-form-subtitle">Choose a strong new password with at least 6 characters.</p>
                </div>

                <form onSubmit={submit} className="signup-form">
                  <div className="signup-field">
                    <label className="signup-label">New Password</label>
                    <div className="signup-input-wrapper">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••••••"
                        required
                        minLength={6}
                        className="signup-input"
                      />
                      <button
                        type="button"
                        className="signup-password-toggle"
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>

                  <button type="submit" className="signup-submit-btn" disabled={loading}>
                    {loading ? <><Loader2 size={16} className="auth-spinner" /> Updating...</> : 'Update Password'}
                  </button>
                </form>
                {message && (
                  <div className="signup-alert-error">
                    <AlertCircle size={16} style={{ flexShrink: 0 }} />
                    <span>{message}</span>
                  </div>
                )}
              </div>
            ) : user && mode !== 'register' && mode !== 'complete-profile' && !isOnboarding && profileComplete && !loading ? (
              accountLocked ? (
                /* =================================================================
                   Already Logged In — Account Locked (Profile Details Required)
                   ================================================================= */
                <div className="signup-form-view-wrapper">
                  <div className="signup-form-centered-body">
                    <div className="signup-form-header">
                      <div className="signup-form-title-row">
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '48px', height: '48px', borderRadius: '12px', background: 'var(--color-danger-soft)', color: 'var(--color-danger)', margin: '0 auto 12px' }}>
                          <Lock size={24} />
                        </div>
                        <h2 className="signup-form-title" style={{ color: 'var(--color-danger-text)' }}>Action Required: Account Locked</h2>
                      </div>
                      <p className="signup-form-subtitle" style={{ maxWidth: '420px', margin: '0 auto' }}>
                        Your account has been switched to {isVendorProfile(buyerProfile) ? 'a Supplier Partner' : 'a Business & Reseller'} account. Access to orders, addresses, and wholesale features is locked until you complete your required profile details.
                      </p>
                    </div>

                    <div className="signup-signedin-actions" style={{ maxWidth: '380px', margin: '0 auto' }}>
                      <button
                        type="button"
                        className="signup-submit-btn signup-signedin-btn"
                        style={{ background: 'var(--amber-700)', borderColor: 'var(--amber-700)' }}
                        onClick={() => navigate('account')}
                      >
                        Complete Profile in My Account <ArrowRight size={16} />
                      </button>
                    </div>

                    <div className="signup-switch-link" style={{ marginTop: '16px' }}>
                      Want to switch accounts?{' '}
                      <button
                        type="button"
                        onClick={handleSignOut}
                      >
                        Sign out
                      </button>
                    </div>
                  </div>

                  <div className="signup-form-bottom-footer">
                    <LegalDisclaimer isSupplier={isVendorProfile(buyerProfile)} />
                  </div>
                </div>
              ) : (
                /* =================================================================
                   Already Logged In (Profile Complete) View
                   ================================================================= */
                <div className="signup-form-view-wrapper">
                  <div className="signup-form-centered-body">
                    <div className="signup-form-header">
                      <div className="signup-form-title-row">
                        <h2 className="signup-form-title">You&apos;re signed in</h2>
                      </div>
                      <p className="signup-form-subtitle">
                        Welcome, <strong>{buyerProfile?.full_name || buyerProfile?.business_name || user.email}</strong>. Your account is active.
                      </p>
                    </div>

                    <div className="signup-signedin-actions">
                      <button
                        type="button"
                        className="signup-submit-btn signup-signedin-btn"
                        onClick={() => navigate('catalogue')}
                      >
                        Browse Catalogue <ArrowRight size={16} />
                      </button>
                      <button
                        type="button"
                        className="signup-google-btn signup-signedin-btn"
                        onClick={() => navigate('account')}
                      >
                        Go to My Account
                      </button>
                    </div>

                    <div className="signup-switch-link" style={{ marginTop: '16px' }}>
                      Want to switch accounts?{' '}
                      <button
                        type="button"
                        onClick={handleSignOut}
                      >
                        Sign out
                      </button>
                    </div>
                  </div>

                  <div className="signup-form-bottom-footer">
                    <LegalDisclaimer isSupplier={isVendorProfile(buyerProfile)} />
                  </div>
                </div>
              )
            ) : mode === 'login' && !isOnboarding ? (
              /* =================================================================
                 Login View
                 ================================================================= */
              <div className="signup-form-view-wrapper">
                <div className="signup-form-centered-body">
                  <div className="signup-form-header">
                    <h2 className="signup-form-title">Welcome back</h2>
                  </div>

                  <form onSubmit={submit} className="signup-form">
                    <div className="signup-field">
                      <label className="signup-label">Your email</label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        autoComplete="email"
                        required
                        className="signup-input"
                      />
                    </div>

                    <div className="signup-field">
                      <label className="signup-label">Password</label>
                      <div className="signup-input-wrapper">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••••••"
                          autoComplete="current-password"
                          required
                          minLength={6}
                          className="signup-input"
                        />
                        <button
                          type="button"
                          className="signup-password-toggle"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label="Toggle password visibility"
                        >
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>

                    <div className="signup-options-row">
                      <label className="signup-remember-label">
                        <input
                          type="checkbox"
                          checked={profile.rememberMe || false}
                          onChange={(e) => updateProfile('rememberMe', e.target.checked)}
                        />
                        <span>Remember me</span>
                      </label>
                      <button
                        type="button"
                        className="signup-forgot-btn"
                        onClick={() => { setMode('forgot-password'); setMessage(''); }}
                      >
                        Forgot password?
                      </button>
                    </div>

                    <button type="submit" className="signup-submit-btn" disabled={loading}>
                      {loading ? (
                        <><Loader2 size={16} className="auth-spinner" /> Signing in...</>
                      ) : (
                        'Sign In'
                      )}
                    </button>

                    <div className="signup-switch-link">
                      Don't have an account?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('register');
                          setSignupStep(selectedUserType ? 'account-form' : 'select-type');
                          setMessage('');
                        }}
                      >
                        Sign up
                      </button>
                    </div>

                    <div className="signup-divider">
                      <span>or</span>
                    </div>

                    <GoogleButton
                      onClick={() => handleSocialLogin('google')}
                      text="Sign in with Google"
                    />

                    {message && (message === 'email-not-confirmed' || message.toLowerCase().includes('email not confirmed')) ? (
                      <div className="signup-alert-error" style={{ background: 'var(--color-danger-soft)', borderColor: 'var(--color-danger-border)', color: 'var(--color-danger-text)', flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Mail size={16} style={{ flexShrink: 0, color: 'var(--color-danger)' }} />
                          <strong>Email Verification Required</strong>
                        </div>
                        <span style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', lineHeight: 1.5 }}>
                          Please confirm your email address before logging in. A verification link was sent to your email when you registered.
                        </span>
                        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginTop: '4px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => handleResendVerification(email)}
                            disabled={resendLoading}
                            style={{
                              background: 'var(--color-bg-surface)',
                              border: '1px solid var(--color-danger)',
                              color: 'var(--color-danger)',
                              fontSize: 'var(--text-xs)',
                              fontWeight: 600,
                              padding: '5px 12px',
                              borderRadius: '6px',
                              cursor: 'pointer',
                            }}
                          >
                            {resendLoading ? 'Resending...' : 'Resend Verification Link'}
                          </button>
                          {resendStatus && (
                            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: resendStatus.includes('resent') ? 'var(--color-success)' : 'var(--color-danger)' }}>
                              {resendStatus}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : message && (
                      <div className="signup-alert-error">
                        <AlertCircle size={16} style={{ flexShrink: 0 }} />
                        <span>{message}</span>
                      </div>
                    )}
                  </form>
                </div>

                <div className="signup-form-bottom-footer">
                  <LegalDisclaimer />
                </div>
              </div>
            ) : (
              /* =================================================================
                 SIGNUP / REGISTRATION FLOW (BUSINESS / CUSTOMER / SUPPLIER)
                 ================================================================= */
              <div className="signup-form-view-wrapper">
                <div className="signup-form-centered-body">
                  {(isOnboarding || mode === 'complete-profile') && user && (
                    <ProfileCompletionCard
                      completion={profileCompletion}
                      compact
                      secondaryActionLabel="Go to My Account"
                      onSecondaryAction={() => navigate('account')}
                    />
                  )}

                  {/* STEP 0: Role Selection ("Which best describes you?") */}
                  {signupStep === 'select-type' ? (
                    <RoleEntryCards
                      selectedType={selectedUserType}
                      onSelectType={handleSelectUserType}
                      onContinue={() => {
                        if (selectedUserType) handleSelectUserType(selectedUserType);
                      }}
                      onSwitchToLogin={() => {
                        setMode('login');
                        setMessage('');
                      }}
                      isOnboarding={isOnboarding || mode === 'complete-profile'}
                      onLogoutGuest={handleLogoutAndBrowseGuest}
                    />
                  ) : signupStep === 'business-qualification' ? (
                    /* STEP 1A: Business Qualification Form (5 Questions) */
                    <BusinessQualificationForm
                      formData={businessForm}
                      onChange={(field, val) => setBusinessForm((prev) => ({ ...prev, [field]: val }))}
                      onBack={handleBackToRoleSelection}
                      onContinue={handleContinueBusinessQualification}
                      validationError={qualValidationError}
                      errorField={qualErrorField}
                    />
                  ) : signupStep === 'supplier-qualification' ? (
                    /* STEP 1B: Supplier / Vendor Onboarding Form (5.1 - 5.4) */
                    <SupplierOnboardingForm
                      formData={supplierForm}
                      onChange={(field, val) => setSupplierForm((prev) => ({ ...prev, [field]: val }))}
                      onBack={handleBackToRoleSelection}
                      onContinue={handleContinueSupplierQualification}
                      validationError={qualValidationError}
                      errorField={qualErrorField}
                    />
                  ) : (
                    /* STEP 2: Standard Account Creation Form (Old Business Type field removed) */
                    <div className="signup-account-form-view">
                      <SignupRoleChipBanner
                        userType={selectedUserType}
                        isOnboarding={isOnboarding || mode === 'complete-profile'}
                        onBack={handleBackFromAccountForm}
                      />

                      <div className="signup-form-header">
                        <div className="signup-form-title-row">
                          <h2 className="signup-form-title">
                            {isOnboarding || mode === 'complete-profile'
                              ? 'Complete Your Profile'
                              : getSignupRoleConfig(selectedUserType).createTitle}
                          </h2>
                        </div>
                        {(isOnboarding || mode === 'complete-profile') && (
                          <p className="signup-form-subtitle">
                            {getSignupRoleConfig(selectedUserType).onboardingSubtitle}
                          </p>
                        )}
                      </div>

                      {/* Verified Supplier Information Summary Card (Only in complete-profile / onboarding) */}
                      {(isOnboarding || mode === 'complete-profile') && selectedUserType === 'supplier' && (
                        <div className="signup-supplier-verified-card">
                          <div className="signup-supplier-verified-header">
                            <div>
                              <span className="signup-supplier-badge">
                                <Check size={11} /> Onboarding Details Verified
                              </span>
                              <h3 className="signup-supplier-firm-name">
                                {supplierForm.business_name || profile.businessName || 'Supplier Firm'}
                              </h3>
                              <p className="signup-supplier-contact-line">
                                Contact: <strong>{supplierForm.contact_person || profile.fullName}</strong>
                                {(supplierForm.business_email || email) ? <> • <strong>{supplierForm.business_email || email}</strong></> : null}
                                {' '}• <strong>{supplierForm.phone_country_code || profile.countryCode || '+91'} {supplierForm.phone || profile.whatsapp}</strong>
                              </p>
                              <p className="signup-supplier-loc-line">
                                Location: <strong>{supplierForm.location_city || profile.city}</strong>
                                {supplierForm.gstin ? ` • GSTIN: ${supplierForm.gstin}` : ''}
                                {supplierForm.business_type ? ` • Role: ${supplierForm.business_type}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={handleBackFromAccountForm}
                              className="signup-supplier-edit-btn"
                              title="Click to edit contact or business info"
                            >
                              Edit Info
                            </button>
                          </div>
                        </div>
                      )}

                      <form onSubmit={submit} className="signup-form">
                        <div className="signup-form-grid">
                          {/* =======================================================
                              Essential Fields (Initial Quick Signup OR Non-Supplier Onboarding)
                              ======================================================= */}
                          {(selectedUserType !== 'supplier' || !(isOnboarding || mode === 'complete-profile')) && (
                            <>
                              {/* Full Name */}
                              <div className="signup-field signup-field-full">
                                <label className="signup-label" htmlFor="signup-fullname">
                                  <span>Full Name *</span>
                                </label>
                                <input
                                  id="signup-fullname"
                                  name="fullName"
                                  type="text"
                                  value={profile.fullName}
                                  onChange={(e) => updateProfile('fullName', e.target.value)}
                                  onBlur={(e) => updateProfile('fullName', toTitleCaseName(e.target.value))}
                                  placeholder="Enter your full name"
                                  autoComplete="name"
                                  enterKeyHint="next"
                                  required
                                  className="signup-input"
                                />
                              </div>

                              {/* Business / Firm Name (For Business & Supplier) */}
                              {(selectedUserType === 'business' || selectedUserType === 'supplier') && (
                                <div className="signup-field signup-field-full">
                                  <label className="signup-label" htmlFor="signup-business-name">
                                    <span>{selectedUserType === 'supplier' ? 'Business Name (Optional)' : 'Business / Brand Name *'}</span>
                                  </label>
                                  <input
                                    id="signup-business-name"
                                    name="businessName"
                                    type="text"
                                    value={profile.businessName}
                                    onChange={(e) => updateProfile('businessName', e.target.value)}
                                    placeholder={selectedUserType === 'supplier' ? 'e.g. Banaras Handloom Looms' : 'e.g. Varanasi Silk Palace'}
                                    autoComplete="organization"
                                    enterKeyHint="next"
                                    required={selectedUserType === 'business'}
                                    className="signup-input"
                                  />
                                </div>
                              )}

                              {/* Website & Social Handle (Only during complete-profile for Business) */}
                              {(isOnboarding || mode === 'complete-profile') && selectedUserType === 'business' && (
                                <>
                                  <div className="signup-field">
                                    <label className="signup-label" htmlFor="signup-website">
                                      <span>Website URL</span>
                                      <span className="signup-label-subtext">(Optional)</span>
                                    </label>
                                    <input
                                      id="signup-website"
                                      name="website"
                                      type="url"
                                      value={profile.website}
                                      onChange={(e) => updateProfile('website', e.target.value)}
                                      onBlur={(e) => {
                                        const val = e.target.value.trim();
                                        if (val && !/^https?:\/\//i.test(val)) {
                                          updateProfile('website', `https://${val}`);
                                        }
                                      }}
                                      placeholder="https://yourstore.com"
                                      autoComplete="url"
                                      className="signup-input"
                                    />
                                  </div>

                                  <div className="signup-field">
                                    <label className="signup-label" htmlFor="signup-social">
                                      <span>Instagram ID</span>
                                      <span className="signup-label-subtext">(Optional)</span>
                                    </label>
                                    <input
                                      id="signup-social"
                                      name="socialHandle"
                                      type="text"
                                      value={profile.socialHandle}
                                      onChange={(e) => updateProfile('socialHandle', e.target.value)}
                                      placeholder="@yourhandle"
                                      className="signup-input"
                                    />
                                  </div>
                                </>
                              )}

                              {/* Country (For Affiliate initial signup) */}
                              {selectedUserType === 'affiliate' && !(isOnboarding || mode === 'complete-profile') && (
                                <div className="signup-field signup-field-full">
                                  <label className="signup-label" htmlFor="signup-affiliate-country">
                                    <span>Country *</span>
                                  </label>
                                  <select
                                    id="signup-affiliate-country"
                                    name="country"
                                    value={
                                      affiliateCustomCountry || (profile.country && !ALL_EXISTING_COUNTRIES.some((c) => c.name === profile.country))
                                        ? 'Other'
                                        : (profile.country || 'India')
                                    }
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      if (val === 'Other') {
                                        setAffiliateCustomCountry(true);
                                        updateProfile('country', '');
                                      } else {
                                        setAffiliateCustomCountry(false);
                                        updateProfile('country', val);
                                      }
                                    }}
                                    autoComplete="country-name"
                                    required
                                    className="signup-select"
                                  >
                                    {ALL_EXISTING_COUNTRIES.map((c) => (
                                      <option key={c.code} value={c.name}>
                                        {c.name}
                                      </option>
                                    ))}
                                    <option value="Other">Other</option>
                                  </select>
                                  {(affiliateCustomCountry || (profile.country && !ALL_EXISTING_COUNTRIES.some((c) => c.name === profile.country))) && (
                                    <input
                                      type="text"
                                      name="customCountry"
                                      aria-label="Specify your country"
                                      value={profile.country}
                                      onChange={(e) => updateProfile('country', e.target.value)}
                                      placeholder="Enter your country name"
                                      autoComplete="country-name"
                                      required
                                      className="signup-input"
                                      style={{ marginTop: '8px' }}
                                    />
                                  )}
                                </div>
                              )}

                              {/* WhatsApp Number */}
                              <div className="signup-field signup-field-full">
                                <label className="signup-label" htmlFor="signup-phone">WhatsApp Number *</label>
                                <div className="signup-input-phone-group">
                                  <select
                                    className="signup-select"
                                    value={profile.countryCode}
                                    onChange={(e) => updateProfile('countryCode', e.target.value)}
                                    aria-label="Country Code"
                                  >
                                    {countryCodes.map((item) => (
                                      <option key={`${item.value}-${item.label}`} value={item.value}>
                                        {item.label}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    id="signup-phone"
                                    name="phone"
                                    type="tel"
                                    value={profile.whatsapp}
                                    onChange={(e) =>
                                      updateProfile(
                                        'whatsapp',
                                        e.target.value.replace(/\D/g, '').slice(0, 15)
                                      )
                                    }
                                    placeholder="Enter WhatsApp number"
                                    autoComplete="tel-national"
                                    enterKeyHint="next"
                                    maxLength={15}
                                    required
                                    className="signup-input"
                                  />
                                </div>
                              </div>

                              {/* City (Only during complete-profile) */}
                              {(isOnboarding || mode === 'complete-profile') && (
                                <div className="signup-field">
                                  <label className="signup-label" htmlFor="signup-city">City *</label>
                                  <input
                                    id="signup-city"
                                    name="city"
                                    type="text"
                                    value={profile.city}
                                    onChange={(e) => updateProfile('city', e.target.value)}
                                    placeholder="e.g. Varanasi"
                                    autoComplete="address-level2"
                                    required
                                    className="signup-input"
                                  />
                                </div>
                              )}
                            </>
                          )}

                          {/* =======================================================
                              Location Fields (Only during complete-profile / onboarding)
                              ======================================================= */}
                          {(isOnboarding || mode === 'complete-profile') && (
                            <>
                              {/* State */}
                              <div className="signup-field">
                                <label className="signup-label" htmlFor="signup-state">State *</label>
                                <input
                                  id="signup-state"
                                  name="state"
                                  type="text"
                                  value={profile.state}
                                  onChange={(e) => updateProfile('state', e.target.value)}
                                  placeholder="e.g. Uttar Pradesh"
                                  autoComplete="address-level1"
                                  required
                                  className="signup-input"
                                />
                              </div>

                              {/* Pincode */}
                              <div className="signup-field">
                                <label className="signup-label" htmlFor="signup-pincode">Pincode *</label>
                                <input
                                  id="signup-pincode"
                                  name="pincode"
                                  type="text"
                                  value={profile.pincode}
                                  onChange={(e) =>
                                    updateProfile('pincode', normalizePincodeInput(e.target.value))
                                  }
                                  placeholder="Postal / Pincode"
                                  autoComplete="postal-code"
                                  maxLength={12}
                                  required
                                  className="signup-input"
                                />
                              </div>

                              {/* Country */}
                              <div className={`signup-field ${selectedUserType === 'supplier' ? 'signup-field-full' : ''}`}>
                                <label className="signup-label" htmlFor="signup-country">Country *</label>
                                <input
                                  id="signup-country"
                                  name="country"
                                  type="text"
                                  value={profile.country ?? ''}
                                  onChange={(e) => updateProfile('country', e.target.value)}
                                  placeholder="e.g. India"
                                  autoComplete="country-name"
                                  required
                                  className="signup-input"
                                />
                              </div>
                            </>
                          )}

                          {/* Email Address (Shown for all on initial signup, and non-suppliers on onboarding) */}
                          {(selectedUserType !== 'supplier' || !(isOnboarding || mode === 'complete-profile')) && (
                            <div className="signup-field signup-field-full">
                              <label className="signup-label" htmlFor="signup-email">
                                <span>Email Address *</span>
                                {isOnboarding && (
                                  <span className="signup-verified-badge">
                                    <Check size={11} /> Google Verified
                                  </span>
                                )}
                              </label>
                              <input
                                id="signup-email"
                                name="email"
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="you@example.com"
                                autoComplete="username"
                                spellCheck={false}
                                autoCorrect="off"
                                autoCapitalize="none"
                                enterKeyHint="next"
                                required
                                disabled={isOnboarding}
                                className="signup-input"
                              />
                            </div>
                          )}

                          {/* Password (Only for standard email registrations, not Google onboarding) */}
                          {!(isOnboarding || mode === 'complete-profile') && (
                            <div className="signup-field signup-field-full">
                              <label className="signup-label" htmlFor="signup-password">
                                {selectedUserType === 'supplier' ? 'Create Account Password *' : 'Password *'}
                              </label>
                              <div className="signup-input-wrapper">
                                <input
                                  id="signup-password"
                                  name="password"
                                  type={showPassword ? 'text' : 'password'}
                                  value={password}
                                  onChange={(e) => setPassword(e.target.value)}
                                  placeholder="Minimum 6 characters"
                                  autoComplete="new-password"
                                  enterKeyHint="done"
                                  minLength={6}
                                  required
                                  className="signup-input"
                                  style={{ paddingRight: '44px' }}
                                />
                                <button
                                  type="button"
                                  className="signup-password-toggle"
                                  onClick={() => setShowPassword(!showPassword)}
                                  aria-pressed={showPassword}
                                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                                >
                                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        <button type="submit" className="signup-submit-btn" disabled={loading}>
                          {loading ? (
                            <><Loader2 size={16} className="auth-spinner" /> {isOnboarding ? 'Saving Profile...' : 'Creating Account...'}</>
                          ) : isOnboarding ? (
                            'Save & Complete Profile'
                          ) : (
                            getSignupRoleConfig(selectedUserType).submitLabel
                          )}
                        </button>

                        {selectedUserType === 'affiliate' && !(isOnboarding || mode === 'complete-profile') && (
                          <p
                            style={{
                              margin: '8px 0 0',
                              fontSize: 'var(--text-sm)',
                              fontWeight: 'var(--fw-small)',
                              lineHeight: 1.5,
                              color: 'var(--slate-600)',
                              textAlign: 'center',
                              background: 'var(--slate-50)',
                              border: '1px solid var(--slate-200)',
                              borderRadius: '10px',
                              padding: '10px 12px',
                            }}
                          >
                            Next step: After creating your account, complete the 4-step Affiliate Application in{' '}
                            <strong>Account → Affiliates</strong> to unlock your referral code and partner links.
                          </p>
                        )}

                        {!isOnboarding && (
                          <>
                            <div className="signup-divider">
                              <span>or</span>
                            </div>

                            <GoogleButton
                              onClick={handleGoogleRegister}
                              text="Sign up with Google"
                            />
                          </>
                        )}

                        {(isOnboarding || mode === 'complete-profile') && (
                          <div className="signup-onboarding-guest-action">
                            <span>Prefer to browse before completing your profile?</span>
                            <button
                              type="button"
                              onClick={handleLogoutAndBrowseGuest}
                              className="signup-guest-browse-link"
                            >
                              Log out &amp; continue browsing as guest →
                            </button>
                          </div>
                        )}

                        {message && message !== 'verification-email-sent' && message !== 'seller-registered' && (
                          <div className="signup-alert-error">
                            <AlertCircle size={18} style={{ flexShrink: 0 }} />
                            <span>{message}</span>
                          </div>
                        )}
                      </form>
                    </div>
                  )}
                </div>

                <div className="signup-form-bottom-footer">
                  <LegalDisclaimer isSupplier={selectedUserType === 'supplier'} />

                  {signupStep !== 'select-type' && (
                    (isOnboarding || mode === 'complete-profile') && user?.email ? (
                      <div className="signup-switch-link">
                        Signed in as {user.email} •{' '}
                        <button
                          type="button"
                          onClick={handleLogoutAndBrowseGuest}
                        >
                          Log out to browse as guest
                        </button>
                      </div>
                    ) : (
                      <div className="signup-switch-link">
                        Already have an account?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setMode('login');
                            setMessage('');
                          }}
                        >
                          Sign in
                        </button>
                      </div>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
