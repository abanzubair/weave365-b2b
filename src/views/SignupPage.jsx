/**
 * @file SignupPage.jsx
 * @description Modular Signup, Login, Password Recovery & Multi-Role Onboarding Orchestrator.
 * Renders a centered minimalist authentication experience while supporting Business, Affiliate,
 * Personal, and Artisan Vendor accounts.
 */
'use client';

import '../styles/signupPage.css';

import dynamic from 'next/dynamic';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../supabaseClient.js';
import { normalizePincodeInput } from '../storefrontShared.jsx';
import { syncProfileFromUser, loadProfileForUser, isProfileComplete } from '../utils/profileHelpers.js';
import { isAccountLocked, isVendorProfile } from '../utils/buyerAccess.js';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';
import { clearCachedAuth } from '../utils/authCache.js';
import { trackSignUp } from '../utils/analytics.js';

import { ConfettiCanvas } from '../components/ui/ConfettiCanvas.jsx';
import { GradientBackground } from '../components/ui/GradientBackground.jsx';
import { SignupBrandHeader } from '../components/signup/SignupBrandHeader.jsx';
import { SteppedLoginForm } from '../components/signup/SteppedLoginForm.jsx';
import { RoleEntryCards } from '../components/signup/RoleEntryCards.jsx';
import { LegalDisclaimer } from '../components/signup/LegalDisclaimer.jsx';

const BusinessQualificationForm = dynamic(() =>
  import('../components/signup/BusinessQualificationForm.jsx').then((m) => ({
    default: m.BusinessQualificationForm,
  }))
);
const SupplierOnboardingForm = dynamic(() =>
  import('../components/signup/SupplierOnboardingForm.jsx').then((m) => ({
    default: m.SupplierOnboardingForm,
  }))
);
const SteppedRegisterForm = dynamic(() =>
  import('../components/signup/SteppedRegisterForm.jsx').then((m) => ({
    default: m.SteppedRegisterForm,
  }))
);
const ForgotPasswordForm = dynamic(() =>
  import('../components/signup/ForgotResetPasswordViews.jsx').then((m) => ({
    default: m.ForgotPasswordForm,
  }))
);
const ResetPasswordForm = dynamic(() =>
  import('../components/signup/ForgotResetPasswordViews.jsx').then((m) => ({
    default: m.ResetPasswordForm,
  }))
);
const VerificationSentView = dynamic(() =>
  import('../components/signup/VerificationSentView.jsx').then((m) => ({
    default: m.VerificationSentView,
  }))
);
const SignedInAccountView = dynamic(() =>
  import('../components/signup/SignedInAccountView.jsx').then((m) => ({
    default: m.SignedInAccountView,
  }))
);
const SignupStatusModal = dynamic(() =>
  import('../components/signup/SignupStatusModal.jsx').then((m) => ({
    default: m.SignupStatusModal,
  }))
);

import {
  validateBusinessQualification,
  validateSupplierQualification,
} from '../components/signup/signupConstants.js';
import {
  buildBuyerProfilePayload,
  buildInitialDraftState,
  buildPendingGoogleProfile,
  buildResolvedPendingProfile,
  buildSellerWhatsappUrl,
  cleanPhoneDigits,
  clearSignupDraft,
  isValidEmail,
  matchBusinessType,
  resolveInitialUserType,
  saveSignupDraft,
  toTitleCaseName,
} from '../components/signup/signupHelpers.js';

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
  const isResettingPassword =
    initialMode === 'reset-password' ||
    (typeof window !== 'undefined' && window.location.hash.includes('type=recovery'));

  const [loading, setLoading] = useState(false);
  const [loginRedirecting, setLoginRedirecting] = useState(false);
  const [oauthResolving, setOauthResolving] = useState(false);

  const shouldStartOnboarding = Boolean(
    !isResettingPassword &&
      initialMode !== 'forgot-password' &&
      user &&
      (!profileComplete || initialMode === 'complete-profile' || initialMode === 'completion-profile')
  );

  const [mode, setMode] = useState(() => {
    if (isResettingPassword) return 'reset-password';
    if (shouldStartOnboarding) return 'complete-profile';
    if (initialMode === 'complete-profile' || initialMode === 'completion-profile') return 'login';
    return initialMode || 'login';
  });

  const isOnboarding = Boolean(
    shouldStartOnboarding &&
      !loginRedirecting &&
      !(mode === 'login' && loading)
  );

  const initialDraft = useMemo(() => buildInitialDraftState(initialType), [initialType]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [resendLoading, setResendLoading] = useState(false);
  const [resendStatus, setResendStatus] = useState('');

  const [modalStatus, setModalStatus] = useState('closed');
  const [modalErrorMessage, setModalErrorMessage] = useState('');
  const [modalSuccessCopy, setModalSuccessCopy] = useState({
    title: 'Welcome Aboard!',
    subtitle: 'Your Weave 365 account is active.',
  });
  const confettiRef = useRef(null);
  const profileSubmittedRef = useRef(false);
  const hasAutoInferredRoleRef = useRef(false);

  const [selectedUserType, setSelectedUserType] = useState(initialDraft.selectedUserType);
  const [signupStep, setSignupStep] = useState(initialDraft.signupStep);
  const [businessForm, setBusinessForm] = useState(initialDraft.businessForm);
  const [supplierForm, setSupplierForm] = useState(initialDraft.supplierForm);
  const [profile, setProfile] = useState(initialDraft.profile);
  const [qualValidationError, setQualValidationError] = useState('');
  const [qualErrorField, setQualErrorField] = useState('');
  const [affiliateCustomCountry, setAffiliateCustomCountry] = useState(false);

  const quickRegisterCompletion = useMemo(
    () =>
      calculateProfileCompletion(
        null,
        buildBuyerProfilePayload({
          selectedUserType,
          profile,
          businessForm,
          supplierForm,
          isQuickRegister: true,
        })
      ),
    [selectedUserType, profile, businessForm, supplierForm]
  );

  useEffect(() => {
    saveSignupDraft({ selectedUserType, signupStep, businessForm, supplierForm, profile });
  }, [selectedUserType, signupStep, businessForm, supplierForm, profile]);

  useEffect(() => {
    if (!initialType) return;
    const resolved = resolveInitialUserType(initialType);
    setSelectedUserType(resolved);

    if (resolved === 'vendor') {
      setProfile((prev) => ({ ...prev, buyerType: 'vendor', buyerSubtype: 'Vendor' }));
    } else if (resolved === 'affiliate') {
      setProfile((prev) => ({ ...prev, buyerType: 'customer', buyerSubtype: 'Affiliate' }));
    } else if (resolved === 'customer') {
      setProfile((prev) => ({ ...prev, buyerType: 'customer', buyerSubtype: 'Customer' }));
    } else {
      const matched = matchBusinessType(initialType);
      if (matched) {
        setBusinessForm((prev) => ({ ...prev, business_type: matched.id }));
        setProfile((prev) => ({ ...prev, buyerSubtype: matched.subtype, buyerType: 'business' }));
      } else {
        setProfile((prev) => ({ ...prev, buyerType: 'business', buyerSubtype: 'Wholesaler' }));
      }
    }
    setSignupStep('account-form');
  }, [initialType]);

  useEffect(() => {
    if (!initialMode) return;
    if (initialMode === 'reset-password') {
      setMode('reset-password');
    } else if (!user) {
      setMode(
        initialMode === 'complete-profile' || initialMode === 'completion-profile'
          ? 'login'
          : initialMode
      );
    }
  }, [initialMode, user]);

  useEffect(() => {
    if (isOnboarding || mode === 'complete-profile') {
      document.title = 'Complete Your Profile - Weave 365';
    } else {
      document.title = mode === 'register' ? 'Weave 365 Sign-up' : 'Weave 365 Sign-in';
    }
  }, [mode, isOnboarding]);

  useEffect(() => {
    if (typeof window === 'undefined' || user) {
      setOauthResolving(false);
      return undefined;
    }
    const search = window.location.search || '';
    const hash = window.location.hash || '';
    if (search.includes('error_description=') || search.includes('error=')) {
      const params = new URLSearchParams(search);
      const errDesc = params.get('error_description') || params.get('error');
      try {
        localStorage.removeItem('oauth_pending_signup');
        localStorage.removeItem('pending_b2b_profile');
      } catch {}
      if (errDesc) setMessage(errDesc);
      setOauthResolving(false);
      return undefined;
    }
    const hasOAuthReturn =
      search.includes('code=') ||
      hash.includes('access_token=') ||
      ((initialMode === 'complete-profile' || search.includes('oauth=google')) &&
        Boolean(localStorage.getItem('oauth_pending_signup')));
    if (!hasOAuthReturn) return undefined;

    setOauthResolving(true);
    const timer = setTimeout(() => {
      setOauthResolving(false);
    }, 4000);
    return () => clearTimeout(timer);
  }, [initialMode, user]);

  useEffect(() => {
    if (!user || profileSubmittedRef.current) return;
    setOauthResolving(false);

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
        fullName: prev.fullName || existingBuyerProfile.full_name || '',
        businessName: prev.businessName || existingBuyerProfile.business_name || '',
        whatsapp:
          prev.whatsapp ||
          cleanPhoneDigits(
            existingBuyerProfile.whatsapp_number ||
              existingBuyerProfile.whatsapp ||
              existingBuyerProfile.phone ||
              ''
          ),
        countryCode: prev.countryCode || existingBuyerProfile.whatsapp_country_code || '+91',
        city: prev.city || existingBuyerProfile.city || '',
        state: prev.state || existingBuyerProfile.state || '',
        pincode: prev.pincode || existingBuyerProfile.pincode || '',
        website: prev.website || existingBuyerProfile.website || '',
        socialHandle:
          prev.socialHandle ||
          existingBuyerProfile.social_handle ||
          existingBuyerProfile.socialHandle ||
          '',
        country: prev.country || existingBuyerProfile.country || 'India',
      }));
    }

    let oauthFlowSource = null;
    try {
      oauthFlowSource = localStorage.getItem('oauth_pending_signup');
      if (oauthFlowSource) {
        localStorage.removeItem('oauth_pending_signup');
      }
    } catch {}

    const isOAuthLoginReturn =
      oauthFlowSource === 'login' ||
      (typeof window !== 'undefined' && window.location.search.includes('oauth=google'));

    const existingIsComplete = isProfileComplete(user, existingBuyerProfile);
    const pendingRaw = typeof window !== 'undefined' ? localStorage.getItem('pending_b2b_profile') : null;
    if (pendingRaw) {
      try {
        const pending = JSON.parse(pendingRaw);
        localStorage.removeItem('pending_b2b_profile');

        if (existingIsComplete) {
          if (navigate) {
            const isVendorExisting = isVendorProfile(existingBuyerProfile);
            const isAffiliateExisting =
              existingBuyerProfile?.user_type === 'affiliate' ||
              existingBuyerProfile?.qualification?.user_type === 'affiliate' ||
              String(existingBuyerProfile?.buyer_subtype || '').toLowerCase().trim() === 'affiliate';
            if (isAccountLocked(existingBuyerProfile, user)) {
              navigate('account');
            } else if (isAffiliateExisting) {
              navigate('account', 'influencer');
            } else {
              navigate(isVendorExisting ? 'account' : 'home');
            }
          }
          return;
        }

        if (pending && (pending.user_type || pending.buyerType || pending.fullName || googleName)) {
          const { newProfile, cleanName, isVendor, isAffiliate } = buildResolvedPendingProfile(pending, user);
          const resolvedRole =
            newProfile.user_type ||
            resolveInitialUserType(pending.user_type || pending.buyerSubtype || pending.buyerType) ||
            'customer';

          setSelectedUserType(resolvedRole);
          setProfile((prev) => ({
            ...prev,
            fullName: prev.fullName || cleanName || '',
            businessName: prev.businessName || pending.businessName || '',
            countryCode: prev.countryCode || pending.countryCode || '+91',
            country: prev.country || pending.country || 'India',
            whatsapp: prev.whatsapp || pending.whatsapp || '',
            buyerType: newProfile.buyer_type,
            buyerSubtype: newProfile.buyer_subtype,
          }));
          setMode('complete-profile');
          if (resolvedRole === 'business' && !validateBusinessQualification(businessForm).isValid) {
            setSignupStep('business-qualification');
          } else if (resolvedRole === 'vendor' && !validateSupplierQualification(supplierForm).isValid) {
            setSignupStep('vendor-qualification');
          } else {
            setSignupStep('account-form');
          }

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
            profileSubmittedRef.current = true;
            clearSignupDraft();
            setBuyerProfile?.(newProfile);
            // Fire GA4 sign_up once for newly registered Google OAuth users
            const isGoogleUser =
              user?.app_metadata?.provider === 'google' ||
              (Array.isArray(user?.app_metadata?.providers) && user.app_metadata.providers.includes('google'));
            if (isGoogleUser && user?.id) {
              try {
                const trackKey = `ga4_signup_tracked_${user.id}`;
                if (!localStorage.getItem(trackKey)) {
                  localStorage.setItem(trackKey, '1');
                  trackSignUp({
                    method: 'google',
                    user_type: newProfile.user_type || resolvedRole || 'unknown',
                  });
                }
              } catch {
                // Non-blocking
              }
            }
            setLoading(false);
            if (isProfileComplete(user, newProfile) && navigate) {
              if (isAffiliate) navigate('account', 'influencer');
              else navigate(isVendor ? 'account' : 'home');
            }
          })();
          return;
        }
      } catch (err) {
        console.error('Error applying pending registration:', err);
      }
    }

    if (
      loginRedirecting ||
      (mode === 'login' && loading) ||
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
      if (
        !hasAutoInferredRoleRef.current &&
        !selectedUserType &&
        activeProf &&
        (activeProf.user_type || activeProf.buyer_subtype || activeProf.buyer_type)
      ) {
        hasAutoInferredRoleRef.current = true;
        const inferredRole = resolveInitialUserType(
          activeProf.user_type || activeProf.buyer_subtype || activeProf.buyer_type
        );
        setSelectedUserType(inferredRole);
        if (inferredRole === 'business' && !validateBusinessQualification(businessForm).isValid) {
          setSignupStep('business-qualification');
        } else if (inferredRole === 'vendor' && !validateSupplierQualification(supplierForm).isValid) {
          setSignupStep('vendor-qualification');
        } else {
          setSignupStep('account-form');
        }
      }
    } else if (isAccountLocked(activeProf, user) && navigate) {
      navigate('account');
    } else if (isOAuthLoginReturn && navigate) {
      const isAffiliateLogin =
        activeProf?.user_type === 'affiliate' ||
        activeProf?.qualification?.user_type === 'affiliate' ||
        String(activeProf?.buyer_subtype || '').toLowerCase().trim() === 'affiliate';
      navigate(isAffiliateLogin ? 'account' : 'home', isAffiliateLogin ? 'influencer' : null);
    }
  }, [
    user,
    buyerProfile,
    initialMode,
    mode,
    loading,
    loginRedirecting,
    selectedUserType,
    navigate,
    setBuyerProfile,
  ]);

  function updateProfile(field, value) {
    setProfile((current) => ({ ...current, [field]: value }));
  }

  function resetAuthProfileFields() {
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
  }

  async function handleSignOut() {
    setLoading(true);
    try {
      if (isSupabaseConfigured) {
        await supabase.auth.signOut();
      }
      clearCachedAuth();
      clearSignupDraft();
      try {
        localStorage.removeItem('pending_b2b_profile');
        localStorage.removeItem('oauth_pending_signup');
      } catch {}
      setUser?.(null);
      setBuyerProfile?.(null);
      resetAuthProfileFields();
      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', '/signup');
      }
      navigate?.('signup');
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
      clearSignupDraft();
      try {
        localStorage.removeItem('pending_b2b_profile');
        localStorage.removeItem('oauth_pending_signup');
      } catch {}
      setUser?.(null);
      setBuyerProfile?.(null);
      resetAuthProfileFields();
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

  function handleSelectUserType(typeId) {
    setSelectedUserType(typeId);
    setQualValidationError('');
    setQualErrorField('');

    if (typeId === 'customer') {
      setProfile((prev) => ({ ...prev, buyerType: 'customer', buyerSubtype: 'Customer' }));
      setSignupStep('account-form');
    } else if (typeId === 'business') {
      setProfile((prev) => ({
        ...prev,
        buyerType: 'business',
        buyerSubtype: prev.buyerSubtype || 'Wholesaler',
      }));
      setSignupStep(isOnboarding || mode === 'complete-profile' ? 'business-qualification' : 'account-form');
    } else if (typeId === 'vendor' || typeId === 'supplier') {
      setProfile((prev) => ({ ...prev, buyerType: 'vendor', buyerSubtype: 'Vendor' }));
      setSignupStep(isOnboarding || mode === 'complete-profile' ? 'vendor-qualification' : 'account-form');
    } else if (typeId === 'affiliate') {
      setProfile((prev) => ({ ...prev, buyerType: 'customer', buyerSubtype: 'Affiliate' }));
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

    const matched = matchBusinessType(businessForm.business_type);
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

    setProfile((prev) => ({
      ...prev,
      fullName: supplierForm.contact_person || prev.fullName,
      businessName: supplierForm.business_name || prev.businessName,
      city: supplierForm.location_city || prev.city,
      countryCode: supplierForm.phone_country_code || prev.countryCode || '+91',
      whatsapp: cleanPhoneDigits(supplierForm.phone) || prev.whatsapp,
      website: (supplierForm.ecommerce_website || '').trim() || prev.website,
      socialHandle: (supplierForm.instagram || '').trim() || prev.socialHandle,
      buyerType: 'vendor',
      buyerSubtype: supplierForm.business_type || 'Vendor',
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
      } else if (selectedUserType === 'vendor' || selectedUserType === 'supplier') {
        setSignupStep('vendor-qualification');
      } else {
        setSignupStep('select-type');
      }
    } else {
      setSignupStep('select-type');
    }
    setQualValidationError('');
    setQualErrorField('');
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
    } catch (err) {
      console.warn('API check-email error:', err);
    }

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, email')
          .ilike('email', clean)
          .maybeSingle();
        if (!error && data) return true;
      } catch (err) {
        console.warn('Client supabase email check error:', err);
      }
    }

    return false;
  }

  async function handleForgotPassword(event) {
    event?.preventDefault?.();
    setMessage('');
    setLoading(true);

    try {
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail) {
        const errMsg = 'Please enter your email address.';
        setMessage(errMsg);
        throw new Error(errMsg);
      }

      if (!isSupabaseConfigured) {
        const errMsg = 'Password reset is temporarily unavailable.';
        setMessage(errMsg);
        throw new Error(errMsg);
      }

      const exists = await checkEmailExists(cleanEmail);
      if (!exists) {
        setMessage('account-not-found');
        throw new Error('account-not-found');
      }

      const redirectUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}/signup?mode=reset-password`
          : 'https://www.weave365.com/signup?mode=reset-password';

      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: redirectUrl,
      });

      if (error) {
        setMessage(error.message);
        throw new Error(error.message);
      }

      setMessage('reset-link-sent');
      return true;
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(event) {
    event?.preventDefault?.();
    setMessage('');
    setLoading(true);

    try {
      if (!newPassword || newPassword.length < 6) {
        const errMsg = 'Password must be at least 6 characters.';
        setMessage(errMsg);
        throw new Error(errMsg);
      }

      if (!isSupabaseConfigured) {
        const errMsg = 'Password update is temporarily unavailable.';
        setMessage(errMsg);
        throw new Error(errMsg);
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });

      if (error) {
        setMessage(error.message);
        throw new Error(error.message);
      }

      await supabase.auth.signOut().catch(() => {});
      setUser?.(null);
      setBuyerProfile?.(null);
      setMessage('Password updated successfully! Please sign in with your new password.');
      setTimeout(() => {
        setMode('login');
        setNewPassword('');
        setMessage('');
        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', '/signup?mode=login');
        }
      }, 1500);
      return true;
    } finally {
      setLoading(false);
    }
  }

  async function handleSocialLogin(provider, redirectPath = '/signup?mode=complete-profile') {
    if (!isSupabaseConfigured) {
      setMessage('Social login is temporarily unavailable.');
      return;
    }

    try {
      setLoading(true);
      try {
        localStorage.setItem(
          'oauth_pending_signup',
          redirectPath.includes('mode=complete-profile') ? 'register' : 'login'
        );
      } catch {
        // Ignore storage errors
      }
      await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo:
            typeof window !== 'undefined' ? `${window.location.origin}${redirectPath}` : undefined,
        },
      });
    } catch (err) {
      setMessage(err.message || 'Social login failed.');
      setLoading(false);
    }
  }

  function handleGoogleRegister() {
    if (!selectedUserType) {
      setMessage('Please select which best describes you.');
      setSignupStep('select-type');
      return;
    }

    const pendingProfile = buildPendingGoogleProfile({ selectedUserType, profile });
    try {
      localStorage.setItem('pending_b2b_profile', JSON.stringify(pendingProfile));
    } catch (err) {
      console.error('Storage error:', err);
    }

    handleSocialLogin('google', '/signup?mode=complete-profile');
  }

  async function handleResendVerification(targetEmail) {
    const toEmail = (targetEmail || supplierForm.business_email || email || '').trim();
    if (!toEmail) return;
    setResendLoading(true);
    setResendStatus('');
    try {
      const redirectUrl =
        typeof window !== 'undefined' ? `${window.location.origin}/` : 'https://www.weave365.com/';
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email: toEmail,
          options: { emailRedirectTo: redirectUrl },
        });
        setResendStatus(
          error
            ? error.message || 'Unable to resend email at this time.'
            : 'Verification link resent! Please check your inbox and spam folder.'
        );
      } else {
        setResendStatus('Verification service unavailable.');
      }
    } catch {
      setResendStatus('Failed to resend. Please try again later.');
    } finally {
      setResendLoading(false);
    }
  }

  async function handleAuthSubmit(event) {
    event?.preventDefault?.();
    if (loading) throw new Error('Request already in progress.');
    setMessage('');
    setLoading(true);
    if (mode === 'login') {
      setLoginRedirecting(true);
    }

    const failWith = (msg) => {
      setMessage(msg);
      setLoading(false);
      setLoginRedirecting(false);
      throw new Error(msg);
    };

    try {
      if (mode === 'complete-profile') {
        if (!selectedUserType) {
          setSignupStep('select-type');
          failWith('Please select which best describes you.');
        }

        if (selectedUserType === 'business') {
          const bVal = validateBusinessQualification(businessForm);
          if (!bVal.isValid) {
            setQualValidationError(bVal.error);
            setQualErrorField(bVal.field);
            setSignupStep('business-qualification');
            setLoading(false);
            throw new Error(bVal.error);
          }
        } else if (selectedUserType === 'vendor' || selectedUserType === 'supplier') {
          const sVal = validateSupplierQualification(supplierForm);
          if (!sVal.isValid) {
            setQualValidationError(sVal.error);
            setQualErrorField(sVal.field);
            setSignupStep('vendor-qualification');
            setLoading(false);
            throw new Error(sVal.error);
          }
        }

        const cleanName = toTitleCaseName(profile.fullName);
        const cleanWhatsapp = cleanPhoneDigits(profile.whatsapp);
        const cleanPincode = normalizePincodeInput(profile.pincode);

        if (
          !cleanName ||
          !profile.city.trim() ||
          !profile.state.trim() ||
          cleanWhatsapp.length < 6 ||
          cleanWhatsapp.length > 15 ||
          cleanPincode.trim().length < 3
        ) {
          failWith(
            'Please complete every required field. Please enter a valid WhatsApp / phone number and postal / pincode.'
          );
        }

        if (selectedUserType === 'business' && !(profile.businessName || '').trim()) {
          failWith('Please enter your Business / Brand Name.');
        }

        setModalStatus('loading');
        const newProfile = buildBuyerProfilePayload({
          selectedUserType,
          profile,
          businessForm,
          supplierForm,
          isQuickRegister: false,
        });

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
            setModalErrorMessage(authErr.message);
            setModalStatus('error');
            failWith(authErr.message);
          }

          const targetUser = updatedAuth?.user || user;
          setUser?.(targetUser);

          const profileResult = await syncProfileFromUser(targetUser);
          if (profileResult.error) {
            console.error('Profile sync error:', profileResult.error);
          }
        }

        profileSubmittedRef.current = true;
        clearSignupDraft();
        setBuyerProfile?.(newProfile);
        // Fire GA4 sign_up once for Google OAuth users completing initial profile setup
        {
          const isGoogleUser =
            user?.app_metadata?.provider === 'google' ||
            (Array.isArray(user?.app_metadata?.providers) && user.app_metadata.providers.includes('google'));
          if (isGoogleUser && user?.id) {
            try {
              const trackKey = `ga4_signup_tracked_${user.id}`;
              if (!localStorage.getItem(trackKey)) {
                localStorage.setItem(trackKey, '1');
                trackSignUp({
                  method: 'google',
                  user_type: newProfile.user_type || selectedUserType || 'unknown',
                });
              }
            } catch {
              // Non-blocking
            }
          }
        }
        setModalSuccessCopy({
          title: 'Welcome Aboard!',
          subtitle: 'Profile completed — redirecting you now...',
        });
        setModalStatus('success');
        confettiRef.current?.fireSideCannons();
        setLoading(false);

        setTimeout(() => {
          setModalStatus('closed');
          if (selectedUserType === 'affiliate') {
            navigate('account', 'influencer');
          } else {
            navigate(newProfile.buyer_type === 'vendor' ? 'account' : 'home');
          }
        }, 1250);
        return true;
      }

      if (mode === 'register') {
        if (!selectedUserType) {
          setSignupStep('select-type');
          failWith('Please select which best describes you.');
        }

        const cleanName = toTitleCaseName(profile.fullName);
        const cleanWhatsapp = cleanPhoneDigits(profile.whatsapp);
        const cleanBusinessName = (profile.businessName || '').trim();
        const cleanCountry = (profile.country || '').trim();
        const cleanEmail = String(email || '').trim();

        if (!cleanName) {
          failWith('Please enter your full name.');
        }
        if (selectedUserType === 'business' && !cleanBusinessName) {
          failWith('Please enter your Business / Brand Name.');
        }
        if (selectedUserType === 'affiliate' && !cleanCountry) {
          failWith('Please select or enter your country.');
        }
        if (cleanWhatsapp.length < 6 || cleanWhatsapp.length > 15) {
          failWith('Please enter a valid WhatsApp number (6-15 digits).');
        }
        if (!isValidEmail(cleanEmail)) {
          failWith('Please enter a valid email address.');
        }
        if (!password || password.length < 6) {
          failWith('Password must be at least 6 characters.');
        }

        if (selectedUserType === 'vendor' || selectedUserType === 'supplier') {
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

      const registeredProfile =
        mode === 'register'
          ? buildBuyerProfilePayload({
              selectedUserType,
              profile,
              businessForm,
              supplierForm,
              isQuickRegister: true,
            })
          : {};
      const isVendorRegister =
        selectedUserType === 'vendor' ||
        selectedUserType === 'supplier' ||
        registeredProfile.buyer_type === 'vendor' ||
        registeredProfile.role === 'vendor';
      const isAffiliateRegister =
        selectedUserType === 'affiliate' || registeredProfile.user_type === 'affiliate';

      if (!isSupabaseConfigured) {
        failWith('Authentication service is temporarily unavailable. Please try again later.');
      }

      if (mode === 'register') {
        setModalStatus('loading');
      }

      const redirectPath = isAffiliateRegister ? '/account?tab=influencer' : '/account?tab=profile';
      const redirectUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${redirectPath}`
          : `https://www.weave365.com${redirectPath}`;
      const authEmail = String(email || '').trim();

      const result =
        mode === 'login'
          ? await supabase.auth.signInWithPassword({ email: authEmail, password })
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
        if (mode === 'register') {
          setModalErrorMessage(result.error.message || 'Unable to create account.');
          setModalStatus('error');
        }
        if (result.error.message?.toLowerCase().includes('email not confirmed')) {
          failWith('email-not-confirmed');
        } else {
          failWith(result.error.message);
        }
      }

      if (mode === 'register') {
        localStorage.setItem('just_registered_b2b', 'true');
        clearSignupDraft();
        trackSignUp({
          method: 'email',
          user_type: selectedUserType || registeredProfile.user_type || 'unknown',
        });

        if (!result.data.session) {
          setModalStatus('closed');
          confettiRef.current?.fireSideCannons();
          setMessage(isVendorRegister ? 'seller-registered' : 'verification-email-sent');
          setLoading(false);
          return true;
        }

        if (result.data.user && setUser) setUser(result.data.user);
        setBuyerProfile?.(registeredProfile);
        await syncProfileFromUser(result.data.user);

        setModalSuccessCopy({
          title: 'Welcome Aboard!',
          subtitle: 'Your Weave 365 account has been created.',
        });
        setModalStatus('success');
        confettiRef.current?.fireSideCannons();
        setLoading(false);

        setTimeout(() => {
          setModalStatus('closed');
          if (isAffiliateRegister) {
            navigate('account', 'influencer');
          } else {
            navigate('home');
          }
        }, 1250);
        return true;
      }

      const loggedUser = result.data.user;
      await syncProfileFromUser(loggedUser);
      const profileData = await loadProfileForUser(loggedUser);
      if (setBuyerProfile && profileData.profile) {
        setBuyerProfile(profileData.profile);
      }
      setUser?.(loggedUser);
      const activeProf = profileData.profile || loggedUser.user_metadata?.buyer_profile;
      const userIsLocked = isAccountLocked(activeProf, loggedUser);
      const isAffiliateLogin =
        activeProf?.user_type === 'affiliate' ||
        activeProf?.qualification?.user_type === 'affiliate' ||
        String(activeProf?.buyer_subtype || '').toLowerCase().trim() === 'affiliate';

      setLoading(false);
      return () => {
        if (!navigate) {
          setLoginRedirecting(false);
          return;
        }
        if (userIsLocked) {
          navigate('account');
        } else if (isAffiliateLogin) {
          navigate('account', 'influencer');
        } else {
          navigate('home');
        }
      };
    } catch (err) {
      if (mode === 'register' || mode === 'complete-profile') {
        setModalErrorMessage(err.message || 'An unexpected error occurred.');
        setModalStatus('error');
      }
      setMessage(err.message || 'An unexpected error occurred.');
      setLoading(false);
      setLoginRedirecting(false);
      throw err;
    }
  }

  const isVerificationSent =
    message === 'seller-registered' || message === 'verification-email-sent';
  const isAlreadySignedIn =
    Boolean(user) &&
    mode !== 'register' &&
    mode !== 'complete-profile' &&
    mode !== 'forgot-password' &&
    mode !== 'reset-password' &&
    !isOnboarding &&
    profileComplete &&
    !loading &&
    !loginRedirecting &&
    !isVerificationSent;

  const sellerWaUrl = buildSellerWhatsappUrl({ profile, supplierForm });

  return (
    <div className="signup-page-wrapper">
      <GradientBackground />
      <ConfettiCanvas ref={confettiRef} />

      <SignupStatusModal
        status={modalStatus}
        errorMessage={modalErrorMessage}
        successTitle={modalSuccessCopy.title}
        successSubtitle={modalSuccessCopy.subtitle}
        onClose={() => {
          setModalStatus('closed');
          setModalErrorMessage('');
        }}
      />

      <SignupBrandHeader navigate={navigate} />

      <div className="signup-canvas-main">
        <div className="signup-canvas-inner">
          <Suspense fallback={null}>
            {oauthResolving && !user ? (
              <div className="signup-canvas-stage">
                <div className="signup-canvas-header">
                  <h1 className="signup-canvas-title">Completing Google sign-in</h1>
                  <p className="signup-canvas-subtitle">
                    Please wait a moment while we prepare your profile setup...
                  </p>
                </div>
              </div>
            ) : isVerificationSent ? (
            <div className="signup-canvas-stage is-wide">
              <VerificationSentView
                variant={message}
                targetEmail={
                  message === 'seller-registered'
                    ? supplierForm.business_email || email
                    : email
                }
                selectedUserType={selectedUserType}
                completion={quickRegisterCompletion}
                resendLoading={resendLoading}
                resendStatus={resendStatus}
                sellerWaUrl={sellerWaUrl}
                onResendVerification={handleResendVerification}
                onBackToLogin={() => {
                  setMode('login');
                  setMessage('');
                  setSignupStep('select-type');
                }}
              />
            </div>
          ) : mode === 'forgot-password' ? (
            <ForgotPasswordForm
              email={email}
              onEmailChange={setEmail}
              onSubmit={handleForgotPassword}
              onBackToLogin={() => {
                setMode('login');
                setMessage('');
              }}
              onSwitchToRegister={() => {
                setMode('register');
                setSignupStep('select-type');
                setMessage('');
              }}
              loading={loading}
              message={message}
            />
          ) : mode === 'reset-password' ? (
            <ResetPasswordForm
              newPassword={newPassword}
              onNewPasswordChange={setNewPassword}
              showPassword={showPassword}
              onToggleShowPassword={() => setShowPassword((prev) => !prev)}
              onSubmit={handleResetPassword}
              loading={loading}
              message={message}
            />
          ) : isAlreadySignedIn ? (
            <div className="signup-canvas-stage is-wide">
              <SignedInAccountView
                accountLocked={accountLocked}
                isVendor={isVendorProfile(buyerProfile)}
                displayName={buyerProfile?.full_name || buyerProfile?.business_name || user.email}
                onBrowseCatalogue={() => navigate('catalogue')}
                onGoToAccount={() => navigate('account')}
                onSignOut={handleSignOut}
              />
            </div>
          ) : mode === 'login' && !isOnboarding ? (
            <SteppedLoginForm
              email={email}
              password={password}
              showPassword={showPassword}
              rememberMe={profile.rememberMe || false}
              loading={loading || loginRedirecting}
              message={message}
              resendLoading={resendLoading}
              resendStatus={resendStatus}
              onEmailChange={setEmail}
              onPasswordChange={setPassword}
              onToggleShowPassword={() => setShowPassword((prev) => !prev)}
              onToggleRememberMe={(checked) => updateProfile('rememberMe', checked)}
              onForgotPassword={() => {
                setMode('forgot-password');
                setMessage('');
              }}
              onSwitchToRegister={() => {
                setMode('register');
                setSignupStep(selectedUserType ? 'account-form' : 'select-type');
                setMessage('');
              }}
              onGoogleLogin={() => handleSocialLogin('google', '/signup?oauth=google')}
              onResendVerification={handleResendVerification}
              onSubmit={handleAuthSubmit}
            />
          ) : (
            /* Registration & Multi-Role Onboarding Flow */
            <div className="signup-flow-shell">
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
                <BusinessQualificationForm
                  formData={businessForm}
                  onChange={(field, val) =>
                    setBusinessForm((prev) => ({ ...prev, [field]: val }))
                  }
                  onBack={handleBackToRoleSelection}
                  onContinue={handleContinueBusinessQualification}
                  validationError={qualValidationError}
                  errorField={qualErrorField}
                />
              ) : signupStep === 'vendor-qualification' || signupStep === 'supplier-qualification' ? (
                <SupplierOnboardingForm
                  formData={supplierForm}
                  onChange={(field, val) =>
                    setSupplierForm((prev) => ({ ...prev, [field]: val }))
                  }
                  onBack={handleBackToRoleSelection}
                  onContinue={handleContinueSupplierQualification}
                  validationError={qualValidationError}
                  errorField={qualErrorField}
                />
              ) : (
                <SteppedRegisterForm
                  selectedUserType={selectedUserType}
                  isOnboarding={isOnboarding || mode === 'complete-profile'}
                  email={email}
                  password={password}
                  showPassword={showPassword}
                  profile={profile}
                  supplierForm={supplierForm}
                  affiliateCustomCountry={affiliateCustomCountry}
                  loading={loading}
                  message={message}
                  onEmailChange={setEmail}
                  onPasswordChange={setPassword}
                  onToggleShowPassword={() => setShowPassword((prev) => !prev)}
                  onUpdateProfile={updateProfile}
                  onTitleCaseFullName={(val) => updateProfile('fullName', toTitleCaseName(val))}
                  onSetAffiliateCustomCountry={setAffiliateCustomCountry}
                  onBackFromAccountForm={handleBackFromAccountForm}
                  onGoogleRegister={handleGoogleRegister}
                  onLogoutGuest={handleLogoutAndBrowseGuest}
                  onSubmit={handleAuthSubmit}
                />
              )}

              <div className="signup-canvas-footer">
                <LegalDisclaimer isVendor={selectedUserType === 'vendor' || selectedUserType === 'supplier'} />

                {signupStep !== 'select-type' &&
                  ((isOnboarding || mode === 'complete-profile') && user?.email ? (
                    <div className="signup-switch-link">
                      Signed in as {user.email} •{' '}
                      <button type="button" onClick={handleLogoutAndBrowseGuest}>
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
                  ))}
              </div>
            </div>
          )}
          </Suspense>
        </div>
      </div>
    </div>
  );
}
