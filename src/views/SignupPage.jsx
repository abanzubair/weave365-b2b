/**
 * @file SignupPage.jsx
 * @description Modular Signup, Login, Password Recovery & Multi-Role Onboarding Orchestrator.
 * Renders a full-screen centered liquid-glass experience over Weave 365's ambient gradient mesh
 * while supporting Business, Affiliate, Personal, and Artisan Supplier accounts.
 */
'use client';

import '../styles/signupPage.css';

import { useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../supabaseClient.js';
import { normalizePincodeInput } from '../storefrontShared.jsx';
import { syncProfileFromUser, loadProfileForUser, isProfileComplete } from '../utils/profileHelpers.js';
import { isAccountLocked, isVendorProfile } from '../utils/buyerAccess.js';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';
import { clearCachedAuth } from '../utils/authCache.js';

import { ConfettiCanvas } from '../components/ui/ConfettiCanvas.jsx';
import { GradientBackground } from '../components/ui/GradientBackground.jsx';
import { RoleEntryCards } from '../components/signup/RoleEntryCards.jsx';
import { BusinessQualificationForm } from '../components/signup/BusinessQualificationForm.jsx';
import { SupplierOnboardingForm } from '../components/signup/SupplierOnboardingForm.jsx';
import { SignupBrandHeader } from '../components/signup/SignupBrandHeader.jsx';
import { SteppedLoginForm } from '../components/signup/SteppedLoginForm.jsx';
import { SteppedRegisterForm } from '../components/signup/SteppedRegisterForm.jsx';
import { ForgotPasswordForm, ResetPasswordForm } from '../components/signup/ForgotResetPasswordViews.jsx';
import { VerificationSentView } from '../components/signup/VerificationSentView.jsx';
import { SignedInAccountView } from '../components/signup/SignedInAccountView.jsx';
import { SignupStatusModal } from '../components/signup/SignupStatusModal.jsx';
import { LegalDisclaimer } from '../components/signup/LegalDisclaimer.jsx';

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

  const initialDraft = useMemo(() => buildInitialDraftState(initialType), [initialType]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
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

  const [selectedUserType, setSelectedUserType] = useState(initialDraft.selectedUserType);
  const [signupStep, setSignupStep] = useState(initialDraft.signupStep);
  const [businessForm, setBusinessForm] = useState(initialDraft.businessForm);
  const [supplierForm, setSupplierForm] = useState(initialDraft.supplierForm);
  const [profile, setProfile] = useState(initialDraft.profile);
  const [qualValidationError, setQualValidationError] = useState('');
  const [qualErrorField, setQualErrorField] = useState('');
  const [affiliateCustomCountry, setAffiliateCustomCountry] = useState(false);

  const profileCompletion = useMemo(
    () => calculateProfileCompletion(user, buyerProfile),
    [user, buyerProfile]
  );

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

    if (resolved === 'supplier') {
      setProfile((prev) => ({ ...prev, buyerType: 'vendor', buyerSubtype: 'Supplier' }));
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
        socialHandle:
          prev.socialHandle ||
          existingBuyerProfile.social_handle ||
          existingBuyerProfile.socialHandle ||
          '',
        country: prev.country || existingBuyerProfile.country || 'India',
      }));
    }

    const pendingRaw = typeof window !== 'undefined' ? localStorage.getItem('pending_b2b_profile') : null;
    if (pendingRaw) {
      try {
        const pending = JSON.parse(pendingRaw);
        localStorage.removeItem('pending_b2b_profile');

        if (pending && (pending.user_type || pending.buyerType || pending.fullName || googleName)) {
          const { newProfile, cleanName, isVendor, isAffiliate } = buildResolvedPendingProfile(pending, user);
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
            setBuyerProfile?.(newProfile);
            setLoading(false);
            if (navigate) {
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
    } else if (isAccountLocked(activeProf, user) && navigate) {
      navigate('account');
    }
  }, [user, buyerProfile, initialMode, mode, navigate, setBuyerProfile]);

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
    } else if (typeId === 'supplier') {
      setProfile((prev) => ({ ...prev, buyerType: 'vendor', buyerSubtype: 'Supplier' }));
      setSignupStep(isOnboarding || mode === 'complete-profile' ? 'supplier-qualification' : 'account-form');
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
    event.preventDefault();
    setMessage('');
    setLoading(true);

    try {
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

      const redirectUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}/signup?mode=reset-password`
          : 'https://www.weave365.com/signup?mode=reset-password';

      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: redirectUrl,
      });

      setMessage(error ? error.message : 'reset-link-sent');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(event) {
    event.preventDefault();
    setMessage('');
    setLoading(true);

    try {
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
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSocialLogin(provider) {
    if (!isSupabaseConfigured) {
      setMessage('Social login is temporarily unavailable.');
      return;
    }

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

    handleSocialLogin('google');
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
    event.preventDefault();
    if (loading) return;
    setMessage('');
    setLoading(true);

    try {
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
          setMessage(
            'Please complete every required field. Please enter a valid WhatsApp / phone number and postal / pincode.'
          );
          setLoading(false);
          return;
        }

        if (selectedUserType === 'business' && !(profile.businessName || '').trim()) {
          setMessage('Please enter your Business / Brand Name.');
          setLoading(false);
          return;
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
            setMessage(authErr.message);
            setLoading(false);
            return;
          }

          const targetUser = updatedAuth?.user || user;
          setUser?.(targetUser);

          const profileResult = await syncProfileFromUser(targetUser);
          if (profileResult.error) {
            console.error('Profile sync error:', profileResult.error);
          }
        }

        setBuyerProfile?.(newProfile);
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
        const cleanWhatsapp = cleanPhoneDigits(profile.whatsapp);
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
        if (!isValidEmail(cleanEmail)) {
          setMessage('Please enter a valid email address.');
          setLoading(false);
          return;
        }
        if (!password || password.length < 6) {
          setMessage('Password must be at least 6 characters.');
          setLoading(false);
          return;
        }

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
        selectedUserType === 'supplier' ||
        registeredProfile.buyer_type === 'vendor' ||
        registeredProfile.role === 'vendor';
      const isAffiliateRegister =
        selectedUserType === 'affiliate' || registeredProfile.user_type === 'affiliate';

      if (!isSupabaseConfigured) {
        setMessage('Authentication service is temporarily unavailable. Please try again later.');
        setLoading(false);
        return;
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
          setMessage('email-not-confirmed');
        } else {
          setMessage(result.error.message);
        }
        setLoading(false);
        return;
      }

      if (mode === 'register') {
        localStorage.setItem('just_registered_b2b', 'true');
        clearSignupDraft();

        if (!result.data.session) {
          setModalStatus('closed');
          confettiRef.current?.fireSideCannons();
          setMessage(isVendorRegister ? 'seller-registered' : 'verification-email-sent');
          setLoading(false);
          return;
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
        return;
      }

      const loggedUser = result.data.user;
      setUser?.(loggedUser);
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
    } catch (err) {
      if (mode === 'register' || mode === 'complete-profile') {
        setModalErrorMessage(err.message || 'An unexpected error occurred.');
        setModalStatus('error');
      }
      setMessage(err.message || 'An unexpected error occurred.');
      setLoading(false);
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
    !isVerificationSent;

  const showTopModeTabs =
    !isOnboarding &&
    !isVerificationSent &&
    !isAlreadySignedIn &&
    mode !== 'forgot-password' &&
    mode !== 'reset-password';

  const sellerWaUrl = buildSellerWhatsappUrl({ profile, supplierForm });

  const isWideQualification =
    mode !== 'login' &&
    !isVerificationSent &&
    !isAlreadySignedIn &&
    (signupStep === 'business-qualification' || signupStep === 'supplier-qualification');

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

      <SignupBrandHeader
        navigate={navigate}
        mode={mode}
        showModeTabs={showTopModeTabs}
        onSelectMode={(nextMode) => {
          setMode(nextMode);
          setMessage('');
          if (nextMode === 'register') {
            setSignupStep(selectedUserType ? 'account-form' : 'select-type');
          }
        }}
      />

      <main className="signup-canvas-main">
        <div className={`signup-canvas-inner ${isWideQualification ? 'is-wide' : ''}`}>
          {isVerificationSent ? (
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
              loading={loading}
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
              onGoogleLogin={() => handleSocialLogin('google')}
              onResendVerification={handleResendVerification}
              onSubmit={handleAuthSubmit}
            />
          ) : (
            /* Registration & Multi-Role Onboarding Flow */
            <div className="signup-flow-shell">
              {(isOnboarding || mode === 'complete-profile') && user && (
                <div className="signup-onboarding-progress-wrap">
                  <ProfileCompletionCard
                    completion={profileCompletion}
                    compact
                    secondaryActionLabel="Go to My Account"
                    onSecondaryAction={() => navigate('account')}
                  />
                </div>
              )}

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
                <div className="signup-qual-frosted-panel">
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
                </div>
              ) : signupStep === 'supplier-qualification' ? (
                <div className="signup-qual-frosted-panel">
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
                </div>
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
                <LegalDisclaimer isSupplier={selectedUserType === 'supplier'} />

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
        </div>
      </main>
    </div>
  );
}
