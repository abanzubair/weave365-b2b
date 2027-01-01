import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  Check, 
  AlertCircle, 
  Loader2, 
  Lock, 
  Save, 
  ChevronDown
} from './icons.jsx';
import { isSupabaseConfigured, supabase } from '../supabaseClient.js';
import { normalizePincodeInput } from '../storefrontShared.jsx';
import { applyAutoApprovalToBuyerProfile, isAccountLocked, detectAccountCategory } from '../utils/buyerAccess.js';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';
import { ProfileCompletionCard } from './ProfileCompletionCard.jsx';
export { detectAccountCategory };
import { saveCachedProfile, saveCachedUser } from '../utils/authCache.js';
import { storeConfig } from '../config.js';
import { WhatsappIcon } from './WhatsappIcon.jsx';
import { trackWhatsAppClick } from '../utils/analytics.js';
import {
  BUSINESS_TYPES,
  BUSINESS_EXPERIENCE_OPTIONS,
  BUSINESS_BUDGET_OPTIONS,
  BUSINESS_SALES_CHANNELS,
  BUSINESS_PURCHASE_INTENT_OPTIONS,
  SUPPLIER_EXPERIENCE_OPTIONS,
  SUPPLIER_PRICE_RANGES,
  SUPPLIER_BUSINESS_TYPES,
  normalizeSupplierSubtype,
  SUPPLIER_PRODUCTS,
  SUPPLIER_WEAVING_TYPES,
  SUPPLIER_CATALOGUE_SOURCES,
  COUNTRY_DIAL_CODES,
} from './signup/signupConstants.js';

const countryCodes = COUNTRY_DIAL_CODES;

const categoryOptions = ['Saree', 'Suit', 'Dupatta', 'Lehenga', 'Gharara', 'Under 999'];

function toTitleCase(str) {
  return String(str || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function valuesEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, idx) => item === b[idx]);
  }
  return false;
}


function validateFormFormats(data, category) {
  const errors = {};
  const isVendorCategory = category === 'vendor';
  const cleanPhoneField = isVendorCategory ? 'phone' : 'whatsappNumber';
  const rawDigits = String(data[cleanPhoneField] || '').replace(/\D/g, '').slice(0, 15);
  if (rawDigits.length > 0 && (rawDigits.length < 6 || rawDigits.length > 15)) {
    errors[cleanPhoneField] = 'Enter a valid 6–15 digit number.';
  }

  const cleanPin = normalizePincodeInput(data.pincode);
  if (cleanPin.length > 0 && cleanPin.length < 3) {
    errors.pincode = 'Pincode must be at least 3 characters.';
  }

  if (isVendorCategory) {
    const emailVal = String(data.businessEmail || '').trim();
    if (emailVal.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      errors.businessEmail = 'Enter a valid email address.';
    }
    if (data.hasGst === 'Yes') {
      const cleanGstin = String(data.gstin || '').trim().toUpperCase();
      if (cleanGstin.length > 0 && !/^[A-Z0-9]{10,18}$/.test(cleanGstin)) {
        errors.gstin = 'Enter a valid GSTIN (10–18 alphanumeric characters).';
      }
    }
  }

  return errors;
}

export function UserProfileTab({
  user,
  buyerProfile,
  setBuyerProfile,
  setUser,
  onDirtyChange,
  registerActions,
}) {
  const currentCategory = useMemo(() => detectAccountCategory(user, buyerProfile), [user, buyerProfile]);
  const selectedCategory = currentCategory;
  const isAffiliateAccount = Boolean(
    buyerProfile?.user_type === 'affiliate' ||
    buyerProfile?.qualification?.user_type === 'affiliate' ||
    String(buyerProfile?.buyer_subtype || '').toLowerCase().trim() === 'affiliate' ||
    user?.user_metadata?.user_type === 'affiliate' ||
    user?.user_metadata?.qualification?.user_type === 'affiliate'
  );
  const isCustomerAccountOrTier =
    selectedCategory === 'customer' ||
    String(buyerProfile?.price_group || '').toLowerCase().trim() === 'customer';
  const isLocked = isAccountLocked(buyerProfile, user);

  const initialFormState = {
    // Contact
    fullName: '',
    countryCode: '+91',
    whatsappNumber: '',
    // Location
    city: '',
    state: '',
    pincode: '',
    country: 'India',

    // Customer
    interestedCategories: [],

    // Business / Reseller
    businessName: '',
    businessType: '',
    website: '',
    socialHandle: '',
    businessExperience: '',
    monthlyBudget: '',
    salesChannels: [],
    purchaseIntent: '',
    buyingBehavior: '',

    // Vendor
    contactPerson: '',
    vendorBusinessName: '',
    businessEmail: '',
    phone: '',
    hasGst: '',
    gstin: '',
    vendorBusinessType: '',
    vendorExperience: '',
    wholesalePriceRange: '',
    instagram: '',
    ecommerceWebsite: '',
    suppliedProducts: [],
    weavingSpecialisation: [],
    manufacturingLocation: '',
    otherCityName: '',
    singlePieceSupply: '',
    repeatSupply: '',
    hasCatalogue: '',
    catalogueSource: '',
  };

  const [formData, setFormData] = useState(initialFormState);
  const [savedSnapshot, setSavedSnapshot] = useState(initialFormState);
  const formDataRef = useRef(initialFormState);

  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [showVendorConfirm, setShowVendorConfirm] = useState(false);
  const isSavingRef = useRef(false);
  const hydratedUserIdRef = useRef(undefined);
  const lastLocalSaveAtRef = useRef(0);

  const isDirty = useMemo(() => {
    return Object.keys(initialFormState).some((k) => !valuesEqual(formData[k], savedSnapshot[k]));
  }, [formData, savedSnapshot]);

  const isDirtyRef = useRef(false);
  isDirtyRef.current = isDirty;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // WhatsApp quick-action URLs
  const cleanStoreWa = String(storeConfig?.whatsapp || '8948489484').replace(/\D/g, '');
  const fullWaPhone = cleanStoreWa.length === 10 ? `91${cleanStoreWa}` : cleanStoreWa;
  const activeName = formData.fullName || buyerProfile?.full_name || user?.user_metadata?.full_name || '';
  const activeEmail = user?.email || buyerProfile?.email || '';
  const activePhone = formData.whatsappNumber || buyerProfile?.whatsapp || '';

  const businessWaMsg = `Hi Weave365, I would like to switch my account to a Business & Reseller account.\nName: ${activeName || 'N/A'}\nEmail: ${activeEmail || 'N/A'}\nPhone: ${activePhone || 'N/A'}`;
  const businessWaUrl = `https://wa.me/${fullWaPhone}?text=${encodeURIComponent(businessWaMsg)}`;

  const vendorWaMsg = `Hi Weave365, I would like to sell my products on Weave 365 as a Vendor.\nName: ${activeName || 'N/A'}\nEmail: ${activeEmail || 'N/A'}\nPhone: ${activePhone || 'N/A'}`;
  const vendorWaUrl = `https://wa.me/${fullWaPhone}?text=${encodeURIComponent(vendorWaMsg)}`;

  const supportWaMsg = `Hi Weave365, I have an inquiry regarding my account.\nName: ${activeName || 'N/A'}\nEmail: ${activeEmail || 'N/A'}\nPhone: ${activePhone || 'N/A'}`;
  const supportWaUrl = `https://wa.me/${fullWaPhone}?text=${encodeURIComponent(supportWaMsg)}`;

  useEffect(() => {
    const incomingUserId = user?.id ?? null;
    const userChanged = hydratedUserIdRef.current !== incomingUserId;

    if (userChanged) {
      setFieldErrors({});
      setStatusMessage(null);
    } else if (
      isDirtyRef.current ||
      isSavingRef.current ||
      Date.now() - lastLocalSaveAtRef.current < 1500
    ) {
      return;
    }

    hydratedUserIdRef.current = incomingUserId;

    const p = buyerProfile || user?.user_metadata?.buyer_profile || {};
    const q = p.qualification || user?.user_metadata?.qualification || user?.user_metadata?.buyer_profile?.qualification || {};

    const rawWhatsapp = p.whatsapp_number || p.whatsapp || q.phone || '';
    const cleanWhatsapp = String(rawWhatsapp).replace(/\D/g, '').slice(0, 15);

    let cleanCity = String(p.city || q.location_city || '').trim();
    let cleanState = String(p.state || '').trim();

    if (cleanCity.includes(',')) {
      const parts = cleanCity.split(',');
      cleanCity = parts[0]?.trim() || '';
      if (!cleanState && parts[1]) {
        cleanState = parts.slice(1).join(',').trim();
      }
    }

    const hasExplicitBusinessType = Boolean(q && Object.prototype.hasOwnProperty.call(q, 'business_type'));
    let resolvedBusinessType = q.business_type || '';
    if (!hasExplicitBusinessType && !resolvedBusinessType && p.buyer_subtype) {
      const lowerSub = String(p.buyer_subtype).toLowerCase().trim();
      const matched = BUSINESS_TYPES.find((b) => b.id === lowerSub || b.subtype.toLowerCase() === lowerSub);
      if (matched) resolvedBusinessType = matched.id;
    }

    const resolvedSalesChannels = Array.isArray(q.sales_channels) && q.sales_channels.length > 0
      ? q.sales_channels
      : [];

    const resolvedSuppliedProducts = Array.isArray(q.supplied_products) && q.supplied_products.length > 0
      ? q.supplied_products
      : (Array.isArray(p.interested_categories) && p.interested_categories.length > 0 ? p.interested_categories : []);

    const resolvedWeaving = Array.isArray(q.weaving_specialisation) && q.weaving_specialisation.length > 0
      ? q.weaving_specialisation
      : [];

    const hasDbFullName = Boolean(
      buyerProfile &&
      Object.prototype.hasOwnProperty.call(buyerProfile, 'full_name') &&
      buyerProfile.full_name !== null
    );
    const hasDbBusinessName = Boolean(
      buyerProfile &&
      Object.prototype.hasOwnProperty.call(buyerProfile, 'business_name') &&
      buyerProfile.business_name !== null
    );
    const hasDbSocialHandle = Boolean(
      buyerProfile &&
      Object.prototype.hasOwnProperty.call(buyerProfile, 'social_handle') &&
      buyerProfile.social_handle !== null
    );

    const hydrated = {
      fullName: hasDbFullName
        ? buyerProfile.full_name
        : (p.full_name || user?.user_metadata?.full_name || user?.user_metadata?.name || q.contact_person || ''),
      countryCode: p.whatsapp_country_code || '+91',
      whatsappNumber: cleanWhatsapp,
      city: cleanCity,
      state: cleanState,
      pincode: p.pincode || '',
      country: p.country || 'India',

      // Customer
      interestedCategories: Array.isArray(p.interested_categories) && p.interested_categories.length > 0
        ? p.interested_categories
        : [],

      // Business / Reseller (fall back to q.business_name when root column is empty for Customers)
      businessName: hasDbBusinessName
        ? (buyerProfile.business_name || q.business_name || '')
        : (p.business_name || q.business_name || ''),
      businessType: resolvedBusinessType,
      website: p.website || q.ecommerce_website || '',
      socialHandle: hasDbSocialHandle
        ? (buyerProfile.social_handle || buyerProfile.qualification?.instagram || '')
        : (p.social_handle || p.socialHandle || q.instagram || ''),
      businessExperience: q.business_experience || q.experience || '',
      monthlyBudget: q.monthly_budget || '',
      salesChannels: resolvedSalesChannels,
      purchaseIntent: q.purchase_intent || '',
      buyingBehavior: p.buying_behavior || '',

      // Vendor
      contactPerson: q.contact_person || (hasDbFullName ? buyerProfile.full_name : (p.full_name || user?.user_metadata?.full_name || '')),
      vendorBusinessName: q.business_name || p.business_name || '',
      businessEmail: q.business_email || user?.email || '',
      phone: q.phone || cleanWhatsapp,
      hasGst: q.has_gst || (q.gstin ? 'Yes' : ''),
      gstin: q.gstin || '',
      vendorBusinessType: normalizeSupplierSubtype(q.business_type || ((p.user_type === 'vendor' || p.user_type === 'supplier') ? p.buyer_subtype : '')),
      vendorExperience: q.business_experience || q.experience || '',
      wholesalePriceRange: q.wholesale_price_range || '',
      instagram: q.instagram || p.social_handle || '',
      ecommerceWebsite: q.ecommerce_website || p.website || '',
      suppliedProducts: resolvedSuppliedProducts,
      weavingSpecialisation: resolvedWeaving,
      manufacturingLocation: q.manufacturing_location || '',
      otherCityName: q.other_city_name || '',
      singlePieceSupply: q.single_piece_supply || '',
      repeatSupply: q.repeat_supply || '',
      hasCatalogue: q.has_catalogue || '',
      catalogueSource: q.catalogue_source || '',
    };

    formDataRef.current = hydrated;
    setFormData(hydrated);
    setSavedSnapshot(hydrated);
  }, [buyerProfile, user]);

  const focusFirstInvalidField = useCallback((errors) => {
    if (typeof document === 'undefined' || !errors) return;
    const idMap =
      selectedCategory === 'vendor'
        ? {
            businessEmail: 'supp-email',
            phone: 'supp-phone',
            gstin: 'supp-gstin',
            pincode: 'supp-pincode',
          }
        : selectedCategory === 'reseller'
          ? {
              whatsappNumber: 'biz-whatsapp',
              pincode: 'biz-pincode',
            }
          : {
              whatsappNumber: 'cust-whatsapp',
              pincode: 'cust-pincode',
            };
    const orderedFields = ['businessEmail', 'whatsappNumber', 'phone', 'gstin', 'pincode'];
    const firstField = orderedFields.find((f) => errors[f] && idMap[f]);
    if (!firstField) return;
    const el = document.getElementById(idMap[firstField]);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus({ preventScroll: true });
    }
  }, [selectedCategory]);

  const handleDiscard = useCallback(() => {
    if (isSavingRef.current) return;
    formDataRef.current = savedSnapshot;
    setFormData(savedSnapshot);
    setFieldErrors({});
    setStatusMessage(null);
  }, [savedSnapshot]);

  const handleSave = useCallback(async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (isSavingRef.current) return false;

    const data = formDataRef.current;
    const validationErrors = validateFormFormats(data, selectedCategory);
    setFieldErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      setStatusMessage({
        type: 'error',
        text: 'Please fix the highlighted fields before saving.',
      });
      focusFirstInvalidField(validationErrors);
      return false;
    }

    isSavingRef.current = true;
    setStatusMessage(null);
    setSaving(true);

    const existingQual = (typeof buyerProfile?.qualification === 'object' && buyerProfile?.qualification)
      ? buyerProfile.qualification
      : (typeof user?.user_metadata?.qualification === 'object' && user?.user_metadata?.qualification ? user.user_metadata.qualification : {});

    const cleanWhatsapp = String(
      selectedCategory === 'vendor'
        ? (data.phone || data.whatsappNumber)
        : data.whatsappNumber
    ).replace(/\D/g, '').slice(0, 15);
    const cleanPincode = normalizePincodeInput(data.pincode);
    const cleanGstin = String(data.gstin || '').trim().toUpperCase();
    const cleanBusinessEmail = String(data.businessEmail || user?.email || '').trim();

    const cleanFullName = toTitleCase(
      selectedCategory === 'vendor'
        ? (data.contactPerson || data.fullName)
        : data.fullName
    );

    try {
      const isVendor = selectedCategory === 'vendor';
      let buyerSubtype = 'Customer';
      let qualificationData = null;

      if (selectedCategory === 'customer') {
        buyerSubtype = isAffiliateAccount ? 'Affiliate' : (buyerProfile?.buyer_subtype || 'Customer');
        qualificationData = {
          ...existingQual,
          user_type: isAffiliateAccount ? 'affiliate' : (existingQual.user_type || 'customer'),
          business_name: data.businessName.trim(),
        };
      } else if (selectedCategory === 'reseller') {
        const matched = BUSINESS_TYPES.find((b) => b.id === data.businessType);
        buyerSubtype = matched?.subtype || buyerProfile?.buyer_subtype || 'Reseller';
        qualificationData = {
          ...existingQual,
          user_type: 'business',
          business_name: data.businessName.trim(),
          social_handle: data.socialHandle.trim(),
          instagram: data.socialHandle.trim(),
          business_type: data.businessType,
          business_type_label: matched?.label || data.businessType,
          business_experience: data.businessExperience,
          monthly_budget: data.monthlyBudget,
          sales_channels: data.salesChannels,
          purchase_intent: data.purchaseIntent,
        };
      } else if (selectedCategory === 'vendor') {
        const canonicalVendorType = normalizeSupplierSubtype(data.vendorBusinessType);
        buyerSubtype = canonicalVendorType || 'Vendor';
        qualificationData = {
          ...existingQual,
          user_type: 'vendor',
          contact_person: cleanFullName,
          business_name: data.vendorBusinessName.trim() || data.businessName.trim(),
          location_city: data.city.trim(),
          has_gst: data.hasGst,
          gstin: cleanGstin,
          business_email: cleanBusinessEmail,
          phone: cleanWhatsapp,
          instagram: data.instagram.trim(),
          ecommerce_website: (data.ecommerceWebsite || data.website || '').trim(),
          business_experience: data.vendorExperience,
          wholesale_price_range: data.wholesalePriceRange,
          business_type: canonicalVendorType,
          supplied_products: data.suppliedProducts,
          weaving_specialisation: data.weavingSpecialisation,
          manufacturing_location: data.manufacturingLocation,
          other_city_name: data.otherCityName.trim(),
          single_piece_supply: data.singlePieceSupply,
          repeat_supply: data.repeatSupply,
          has_catalogue: data.hasCatalogue,
          catalogue_source: data.catalogueSource,
        };
      }

      const cleanBusinessName = selectedCategory === 'vendor'
        ? (data.vendorBusinessName.trim() || data.businessName.trim())
        : (selectedCategory === 'reseller' ? data.businessName.trim() : '');

      const cleanWebsite = selectedCategory === 'vendor'
        ? (data.ecommerceWebsite || data.website || '').trim()
        : (data.website || '').trim();

      const cleanSocial = selectedCategory === 'vendor'
        ? data.instagram.trim()
        : (data.socialHandle || '').trim();

      const resolvedCategories = selectedCategory === 'vendor'
        ? data.suppliedProducts
        : data.interestedCategories;

      const isBusiness = selectedCategory === 'reseller';
      const userType = isVendor ? 'vendor' : (isBusiness ? 'business' : (isAffiliateAccount ? 'affiliate' : 'customer'));
      const buyerType = isVendor ? 'vendor' : (isBusiness ? 'business' : 'customer');
      const role = isVendor
        ? (buyerProfile?.role === 'admin' ? 'admin' : 'vendor')
        : (isBusiness ? (buyerProfile?.role === 'admin' ? 'admin' : 'reseller') : (buyerProfile?.role === 'admin' ? 'admin' : 'customer'));

      const candidateProfile = {
        ...(buyerProfile || {}),
        full_name: cleanFullName,
        whatsapp: cleanWhatsapp ? `${data.countryCode} ${cleanWhatsapp}` : '',
        whatsapp_country_code: data.countryCode,
        whatsapp_number: cleanWhatsapp,
        business_name: cleanBusinessName,
        website: cleanWebsite,
        social_handle: cleanSocial,
        user_type: userType,
        qualification: qualificationData,
        buyer_type: buyerType,
        buyer_subtype: buyerSubtype,
        role: role,
        buying_behavior: data.buyingBehavior,
        city: data.city.trim(),
        state: data.state.trim(),
        pincode: cleanPincode,
        country: (data.country || 'India').trim(),
        interested_categories: resolvedCategories,
        updated_at: new Date().toISOString(),
      };

      const completionCheck = calculateProfileCompletion(user, candidateProfile);
      const isProfileFullyComplete = completionCheck.isComplete && Object.keys(validationErrors).length === 0;

      const shouldUnlockAndApprove = isProfileFullyComplete && !isLocked;

      qualificationData = {
        ...(qualificationData || {}),
        form_completed: isProfileFullyComplete,
        ...(shouldUnlockAndApprove ? { account_locked: false, locked_reason: null } : {}),
      };

      const profileWithQual = {
        ...candidateProfile,
        qualification: qualificationData,
        ...(shouldUnlockAndApprove ? { account_locked: false, locked_reason: null } : {}),
      };

      const updatedBuyerProfile = shouldUnlockAndApprove
        ? applyAutoApprovalToBuyerProfile(profileWithQual)
        : profileWithQual;

      if (isSupabaseConfigured && user?.id) {
        lastLocalSaveAtRef.current = Date.now();
        const { data: updatedAuth, error: authError } = await supabase.auth.updateUser({
          data: {
            buyer_profile: updatedBuyerProfile,
            user_type: userType,
            buyer_type: buyerType,
            qualification: qualificationData,
            full_name: cleanFullName,
            role: role,
          },
        });

        if (authError) throw authError;

        const isAdminUser = Boolean(
          user?.role === 'admin' ||
          user?.app_metadata?.role === 'admin' ||
          user?.user_metadata?.role === 'admin' ||
          buyerProfile?.role === 'admin'
        );

        const profileRow = {
          id: user.id,
          email: user.email || '',
          full_name: cleanFullName,
          whatsapp: cleanWhatsapp ? `${data.countryCode} ${cleanWhatsapp}` : '',
          whatsapp_country_code: data.countryCode,
          whatsapp_number: cleanWhatsapp,
          business_name: cleanBusinessName,
          website: cleanWebsite,
          social_handle: cleanSocial,
          user_type: userType,
          qualification: qualificationData,
          buyer_type: buyerType,
          buyer_subtype: buyerSubtype,
          role: role,
          buying_behavior: data.buyingBehavior,
          city: data.city.trim(),
          state: data.state.trim(),
          pincode: cleanPincode,
          country: (data.country || 'India').trim(),
          interested_categories: resolvedCategories,
          price_group: updatedBuyerProfile.price_group || 'approved',
          approval_status: updatedBuyerProfile.approval_status || 'approved',
          updated_at: new Date().toISOString(),
        };

        // Non-admin users must never send privileged columns (role, approval_status, price_group)
        // because public.apply_profile_defaults() raises Unauthorized on UPDATE if they differ.
        // Omitting them on INSERT safely lets column defaults and the trigger populate them.
        const {
          role: _privilegedRole,
          approval_status: _privilegedApproval,
          price_group: _privilegedPriceGroup,
          ...unprivilegedRow
        } = profileRow;
        const profilePayload = isAdminUser ? profileRow : unprivilegedRow;

        let { error: dbError } = await supabase
          .from('profiles')
          .update(profilePayload)
          .eq('id', user.id);

        if (dbError) {
          // If update failed (e.g. profile row doesn't exist yet), fallback to upsert
          const upsertResult = await supabase
            .from('profiles')
            .upsert(profilePayload, { onConflict: 'id' });
          dbError = upsertResult.error;
        }

        if (isAdminUser && dbError && (
          dbError.message?.includes('cannot change account role') ||
          dbError.message?.includes('cannot alter approval status') ||
          dbError.message?.includes('cannot alter price group') ||
          dbError.message?.includes('Unauthorized') ||
          dbError.code === 'P0001'
        )) {
          const retryResult = await supabase
            .from('profiles')
            .update(unprivilegedRow)
            .eq('id', user.id);
          dbError = retryResult.error;
        }

        if (dbError && (
          dbError.message?.includes('qualification') ||
          dbError.message?.includes('user_type') ||
          dbError.message?.includes('website') ||
          dbError.message?.includes('social_handle') ||
          dbError.message?.includes('country') ||
          dbError.code === 'PGRST204'
        )) {
          const { qualification, user_type, website, social_handle, country, ...fallbackRow } = profilePayload;
          const retryResult = await supabase
            .from('profiles')
            .update(fallbackRow)
            .eq('id', user.id);
          dbError = retryResult.error;
        }

        if (dbError) {
          console.warn('Profiles table sync:', dbError.message);
        }

        if (setUser && updatedAuth?.user) {
          lastLocalSaveAtRef.current = Date.now();
          setUser(updatedAuth.user);
        }
      }

      if (setBuyerProfile) {
        lastLocalSaveAtRef.current = Date.now();
        setBuyerProfile(updatedBuyerProfile);
      }

      if (typeof window !== 'undefined') {
        saveCachedProfile(updatedBuyerProfile);
        const updatedUserObj = {
          ...(user || {}),
          user_metadata: {
            ...(user?.user_metadata || {}),
            buyer_profile: updatedBuyerProfile,
            user_type: selectedCategory === 'reseller' ? 'business' : selectedCategory,
            qualification: qualificationData,
            full_name: cleanFullName,
          },
        };
        saveCachedUser(updatedUserObj);
      }

      setSavedSnapshot(data);

      const savedCompletion = calculateProfileCompletion(user, updatedBuyerProfile);
      setStatusMessage({
        type: 'success',
        text: savedCompletion.isComplete
          ? '✓ Profile 100% complete! All details saved successfully.'
          : `✓ Profile saved! Your profile is now ${savedCompletion.percentage}% complete — ${savedCompletion.remainingPercentage}% remaining.`,
      });
      return true;
    } catch (err) {
      console.error('Error saving profile:', err);
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Failed to save changes. Please try again.',
      });
      return false;
    } finally {
      isSavingRef.current = false;
      setSaving(false);
    }
  }, [user, buyerProfile, selectedCategory, isLocked, setUser, setBuyerProfile, focusFirstInvalidField]);

  useEffect(() => {
    registerActions?.({
      save: () => handleSave(),
      discard: handleDiscard,
    });
  }, [registerActions, handleSave, handleDiscard]);

  const handleFieldBlur = useCallback((field) => {
    const allErrors = validateFormFormats(formDataRef.current, selectedCategory);
    const errMsg = allErrors[field] || null;
    setFieldErrors((prev) => {
      if (errMsg) {
        if (prev[field] === errMsg) return prev;
        return { ...prev, [field]: errMsg };
      }
      if (!prev[field]) return prev;
      const updated = { ...prev };
      delete updated[field];
      return updated;
    });
  }, [selectedCategory]);

  const handleChange = (field, value) => {
    const next = { ...formDataRef.current, [field]: value };
    formDataRef.current = next;
    setFormData(next);
    if (fieldErrors[field] || (field === 'hasGst' && value !== 'Yes' && fieldErrors.gstin)) {
      const nextErrors = validateFormFormats(next, selectedCategory);
      setFieldErrors((prev) => {
        const updated = { ...prev };
        if (prev[field] && !nextErrors[field]) {
          delete updated[field];
        }
        if (field === 'hasGst' && value !== 'Yes') {
          delete updated.gstin;
        }
        return updated;
      });
    }
    if (statusMessage) setStatusMessage(null);
  };

  const handleCheckboxToggle = (field, item) => {
    const current = Array.isArray(formDataRef.current[field]) ? [...formDataRef.current[field]] : [];
    const exists = current.includes(item);
    const nextList = exists ? current.filter((x) => x !== item) : [...current, item];
    const next = { ...formDataRef.current, [field]: nextList };
    formDataRef.current = next;
    setFormData(next);
    if (statusMessage) setStatusMessage(null);
  };

  const renderFieldError = (field) => {
    if (!fieldErrors[field]) return null;
    return (
      <span
        id={`error-${field}`}
        className="account-field-error"
        style={{ display: 'block', marginTop: '4px', fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-small)', color: 'var(--color-danger)' }}
        role="alert"
      >
        {fieldErrors[field]}
      </span>
    );
  };

  return (
    <div className={`account-profile-panel ${isDirty ? 'has-unsaved-bar' : ''}`}>
      {/* 1. Account Role Strip */}
      <div className="account-role-strip">
        <div className="account-role-left">
          <span className="account-role-label">Account Role:</span>
          <span className="account-role-value">
            {selectedCategory === 'customer' && (isAffiliateAccount ? 'Affiliate Partner' : 'Customer')}
            {selectedCategory === 'reseller' && 'Business & Reseller'}
            {selectedCategory === 'vendor' && 'Vendor Partner'}
          </span>
          {isLocked && (
            <span className="account-role-locked-tag">
              <Lock size={11} />
              <span>Action Required</span>
            </span>
          )}
        </div>
      </div>

      {/* 2. Quiet Header */}
      <div className="account-profile-header-wrap">
        <div className="account-profile-header-left">
          <h2 className="account-profile-heading">
            {selectedCategory === 'customer' && 'Personal Profile'}
            {selectedCategory === 'reseller' && 'Business & Wholesale Profile'}
            {selectedCategory === 'vendor' && 'Vendor Partner Profile'}
          </h2>
          <p className="account-profile-subheading">
            {selectedCategory === 'customer' &&
              'Contact information, delivery address, and shopping preferences.'}
            {selectedCategory === 'reseller' &&
              'Storefront details, sourcing requirements, and wholesale qualifications.'}
            {selectedCategory === 'vendor' &&
              'Loom information, weaving specialisations, and supply capabilities.'}
          </p>
        </div>

        <div className="account-profile-header-actions">
          {selectedCategory === 'reseller' && (
            <button
              type="button"
              onClick={() => setShowVendorConfirm(true)}
              className="account-role-support-btn"
            >
              <WhatsappIcon size={14} />
              <span>Switch to Vendor</span>
            </button>
          )}
          {selectedCategory === 'customer' && (
            <div className="account-header-cust-actions">
              <a
                href={businessWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="account-upgrade-btn"
                onClick={() => trackWhatsAppClick({ source: 'account_switch_to_business' })}
              >
                <WhatsappIcon size={14} />
                <span>Switch to Business</span>
              </a>
              <button
                type="button"
                onClick={() => setShowVendorConfirm(true)}
                className="account-artisan-link"
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
              >
                Apply as Vendor →
              </button>
            </div>
          )}
          {selectedCategory === 'vendor' && (
            <a
              href={supportWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="account-role-support-btn"
              onClick={() => trackWhatsAppClick({ source: 'account_vendor_support' })}
            >
              <WhatsappIcon size={14} />
              <span>Contact Support</span>
            </a>
          )}
        </div>
      </div>

      {/* Popover confirmation for selling on Weave 365 as Vendor */}
      {showVendorConfirm && (
        <div
          className="vendor-popover-overlay"
          onClick={() => setShowVendorConfirm(false)}
        >
          <div
            className="vendor-popover-card"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <p className="vendor-popover-title">
              Do you want to sell your products on Weave 365?
            </p>
            <div className="vendor-popover-actions">
              <button
                type="button"
                onClick={() => setShowVendorConfirm(false)}
                className="vendor-popover-btn no"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowVendorConfirm(false);
                  trackWhatsAppClick({ source: 'account_apply_as_vendor' });
                  window.open(vendorWaUrl, '_blank', 'noopener,noreferrer');
                }}
                className="vendor-popover-btn yes"
              >
                Yes
              </button>
            </div>
          </div>
        </div>
      )}


      {/* Live Progressive Profile Completion Card */}
      <ProfileCompletionCard
        completion={calculateProfileCompletion(user, {
          ...(buyerProfile || {}),
          user_type: selectedCategory === 'reseller' ? 'business' : selectedCategory,
          buyer_type: selectedCategory === 'vendor' ? 'vendor' : selectedCategory === 'reseller' ? 'business' : 'customer',
          full_name: selectedCategory === 'vendor' ? (formData.contactPerson || formData.fullName) : formData.fullName,
          business_name: selectedCategory === 'vendor' ? formData.vendorBusinessName : formData.businessName,
          email: user?.email || formData.businessEmail || buyerProfile?.email || '',
          whatsapp_number: selectedCategory === 'vendor' ? (formData.phone || formData.whatsappNumber) : formData.whatsappNumber,
          city: formData.city,
          state: formData.state,
          pincode: formData.pincode,
          country: formData.country,
          social_handle: selectedCategory === 'vendor' ? formData.instagram : formData.socialHandle,
          website: selectedCategory === 'vendor' ? formData.ecommerceWebsite : formData.website,
          interested_categories: formData.interestedCategories,
          qualification:
            selectedCategory === 'reseller'
              ? {
                  ...(buyerProfile?.qualification || {}),
                  business_type: formData.businessType,
                  business_experience: formData.businessExperience,
                  monthly_budget: formData.monthlyBudget,
                  sales_channels: formData.salesChannels,
                  purchase_intent: formData.purchaseIntent,
                }
              : selectedCategory === 'vendor'
                ? {
                    ...(buyerProfile?.qualification || {}),
                    business_type: formData.vendorBusinessType,
                    business_experience: formData.vendorExperience,
                    wholesale_price_range: formData.wholesalePriceRange,
                    supplied_products: formData.suppliedProducts,
                    weaving_specialisation: formData.weavingSpecialisation,
                  }
                : buyerProfile?.qualification,
        })}
      />

      {statusMessage && (
        <div className={`account-profile-alert ${statusMessage.type}`} role="alert">
          {statusMessage.type === 'success' ? (
            <Check size={16} className="alert-icon-success" />
          ) : (
            <AlertCircle size={16} className="alert-icon-error" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* =====================================================================
          PATH 1: CUSTOMER VIEW (Minimal, quiet, zero clutter)
          ===================================================================== */}
      {selectedCategory === 'customer' && (
        <form onSubmit={handleSave} className="account-profile-form">
          {/* SECTION: Contact */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Contact Information</h3>
              <p className="account-profile-section-desc">Personal contact details for order tracking and instant delivery updates via WhatsApp.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="cust-fullname">
                    <span>Full Name</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="cust-fullname"
                    type="text"
                    className="account-form-input"
                    value={formData.fullName}
                    onChange={(e) => handleChange('fullName', e.target.value)}
                    placeholder="Enter your full name"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="cust-email">
                    <span>Email Address</span>
                  </label>
                  <input
                    id="cust-email"
                    type="email"
                    className="account-form-input readonly"
                    value={user?.email || ''}
                    disabled
                    readOnly
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="cust-whatsapp">
                    <span>WhatsApp Number</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <div className="account-phone-group">
                    <div className="account-country-select-wrap">
                      <select
                        className="account-country-select"
                        value={formData.countryCode}
                        onChange={(e) => handleChange('countryCode', e.target.value)}
                        aria-label="Country Code"
                      >
                        {countryCodes.map((c) => (
                          <option key={`${c.value}-${c.label}`} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={13} className="account-select-arrow" />
                    </div>
                    <input
                      id="cust-whatsapp"
                      type="tel"
                      className="account-form-input"
                      value={formData.whatsappNumber}
                      onChange={(e) => handleChange('whatsappNumber', e.target.value.replace(/\D/g, '').slice(0, 15))}
                      onBlur={() => handleFieldBlur('whatsappNumber')}
                      aria-invalid={Boolean(fieldErrors.whatsappNumber)}
                      aria-describedby={fieldErrors.whatsappNumber ? 'error-whatsappNumber' : undefined}
                      placeholder="Phone number"
                      maxLength={15}
                    />
                  </div>
                  {renderFieldError('whatsappNumber')}
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="cust-business-name">
                    <span>Business / Brand Name</span>
                    <span className="account-label-optional">(Optional)</span>
                  </label>
                  <input
                    id="cust-business-name"
                    type="text"
                    className="account-form-input"
                    value={formData.businessName}
                    onChange={(e) => handleChange('businessName', e.target.value)}
                    placeholder="e.g. Varanasi Silk Palace"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: Delivery Destination */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Delivery Destination</h3>
              <p className="account-profile-section-desc">Primary shipping destination used for delivery estimates and swift door dispatch.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="cust-city">
                    <span>City</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="cust-city"
                    type="text"
                    className="account-form-input"
                    value={formData.city}
                    onChange={(e) => handleChange('city', e.target.value)}
                    placeholder="e.g. Mumbai"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="cust-state">
                    <span>State</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="cust-state"
                    type="text"
                    className="account-form-input"
                    value={formData.state}
                    onChange={(e) => handleChange('state', e.target.value)}
                    placeholder="e.g. Maharashtra"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="cust-pincode">
                    <span>Pincode</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="cust-pincode"
                    type="text"
                    className="account-form-input"
                    value={formData.pincode}
                    onChange={(e) => handleChange('pincode', normalizePincodeInput(e.target.value))}
                    onBlur={() => handleFieldBlur('pincode')}
                    aria-invalid={Boolean(fieldErrors.pincode)}
                    aria-describedby={fieldErrors.pincode ? 'error-pincode' : undefined}
                    placeholder="Pincode"
                    maxLength={12}
                  />
                  {renderFieldError('pincode')}
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="cust-country">
                    <span>Country</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="cust-country"
                    type="text"
                    className="account-form-input"
                    value={formData.country ?? ''}
                    onChange={(e) => handleChange('country', e.target.value)}
                    placeholder="Country"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: Preferences */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Product Preferences</h3>
              <p className="account-profile-section-desc">Categories you love to see in your personalized curation and new arrivals feed.</p>
            </div>
            <div className="account-profile-section-body">
              <div className="account-toggle-pill-row">
                {categoryOptions.map((cat) => {
                  const isSelected = formData.interestedCategories.includes(cat);
                  return (
                    <button
                      type="button"
                      key={cat}
                      className={`account-toggle-pill ${isSelected ? 'active' : ''}`}
                      onClick={() => handleCheckboxToggle('interestedCategories', cat)}
                    >
                      <span>{cat}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Wholesale Trade */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Wholesale Trade</h3>
              <p className="account-profile-section-desc">Access factory-direct pricing for boutiques, retail stores, and online resellers.</p>
            </div>
            <div className="account-profile-section-body">
              <div className="account-upgrade-prompt-flat">
                <p className="account-upgrade-prompt-text">
                  Buying for a boutique, store, or reselling online? Connect with our trade desk on WhatsApp to verify your business credentials and unlock business features.
                </p>
                <p className="account-upgrade-prompt-action">
                  <span>Request Business Account via </span>
                  <a
                    href={businessWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="account-upgrade-whatsapp-text-btn"
                    onClick={() => trackWhatsAppClick({ source: 'account_upgrade_prompt' })}
                  >
                    WhatsApp
                  </a>
                </p>
              </div>
            </div>
          </div>

          {/* Action */}
          <div className="account-profile-actions">
            <div className="account-profile-actions-meta" />
            <div className="account-profile-actions-body">
              <button type="submit" disabled={!isDirty || saving} className="account-save-profile-btn">
                {saving ? (
                  <>
                    <Loader2 size={15} className="spinner" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save size={15} />
                    <span>Save Changes</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* =====================================================================
          PATH 2: BUSINESS & RESELLER VIEW (Wholesale Qualification)
          ===================================================================== */}
      {selectedCategory === 'reseller' && (
        <form onSubmit={handleSave} className="account-profile-form">
          {/* SECTION: Contact */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Primary Contact</h3>
              <p className="account-profile-section-desc">Authorized point of contact for wholesale order correspondence and shipment alerts.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-fullname">
                    <span>Full Name</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="biz-fullname"
                    type="text"
                    className="account-form-input"
                    value={formData.fullName}
                    onChange={(e) => handleChange('fullName', e.target.value)}
                    placeholder="Enter your full name"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-email">
                    <span>Business Email</span>
                  </label>
                  <input
                    id="biz-email"
                    type="email"
                    className="account-form-input readonly"
                    value={user?.email || ''}
                    disabled
                    readOnly
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-whatsapp">
                    <span>WhatsApp Number</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <div className="account-phone-group">
                    <div className="account-country-select-wrap">
                      <select
                        className="account-country-select"
                        value={formData.countryCode}
                        onChange={(e) => handleChange('countryCode', e.target.value)}
                        aria-label="Country Code"
                      >
                        {countryCodes.map((c) => (
                          <option key={`${c.value}-${c.label}`} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={13} className="account-select-arrow" />
                    </div>
                    <input
                      id="biz-whatsapp"
                      type="tel"
                      className="account-form-input"
                      value={formData.whatsappNumber}
                      onChange={(e) => handleChange('whatsappNumber', e.target.value.replace(/\D/g, '').slice(0, 15))}
                      onBlur={() => handleFieldBlur('whatsappNumber')}
                      aria-invalid={Boolean(fieldErrors.whatsappNumber)}
                      aria-describedby={fieldErrors.whatsappNumber ? 'error-whatsappNumber' : undefined}
                      placeholder="Phone number"
                      maxLength={15}
                    />
                  </div>
                  {renderFieldError('whatsappNumber')}
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: Business or Brand */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Business or Brand</h3>
              <p className="account-profile-section-desc">Your registered boutique, retail showroom, or e-commerce trade identity.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-name">
                    <span>Business / Brand Name</span>
                    {isCustomerAccountOrTier ? (
                      <span className="account-label-optional">(Optional)</span>
                    ) : (
                      <span className="account-label-required">*</span>
                    )}
                  </label>
                  <input
                    id="biz-name"
                    type="text"
                    className="account-form-input"
                    value={formData.businessName}
                    onChange={(e) => handleChange('businessName', e.target.value)}
                    placeholder="e.g. Varanasi Silk Palace"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-type">
                    <span>Business Model</span>
                    <span className="account-label-optional">(Optional)</span>
                  </label>
                  <div className="account-select-wrap">
                    <select
                      id="biz-type"
                      className="account-form-select"
                      value={formData.businessType}
                      onChange={(e) => handleChange('businessType', e.target.value)}
                    >
                      <option value="">Select business model</option>
                      {BUSINESS_TYPES.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="account-select-arrow" />
                  </div>
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-website">
                    <span>Website</span>
                  </label>
                  <input
                    id="biz-website"
                    type="url"
                    className="account-form-input"
                    value={formData.website}
                    onChange={(e) => handleChange('website', e.target.value)}
                    placeholder="https://yourwebsite.com"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-social">
                    <span>Instagram ID</span>
                    <span className="account-label-optional">(Optional)</span>
                  </label>
                  <input
                    id="biz-social"
                    type="text"
                    className="account-form-input"
                    value={formData.socialHandle}
                    onChange={(e) => handleChange('socialHandle', e.target.value)}
                    placeholder="@yourhandle"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: Sourcing & Trade Profile */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Sourcing Profile</h3>
              <p className="account-profile-section-desc">Production allocation, order frequency, and volume tier requirements.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-exp">
                    <span>Years in Business</span>
                  </label>
                  <div className="account-select-wrap">
                    <select
                      id="biz-exp"
                      className="account-form-select"
                      value={formData.businessExperience}
                      onChange={(e) => handleChange('businessExperience', e.target.value)}
                    >
                      <option value="">Select...</option>
                      {BUSINESS_EXPERIENCE_OPTIONS.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="account-select-arrow" />
                  </div>
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-budget">
                    <span>Monthly Sourcing Budget</span>
                  </label>
                  <div className="account-select-wrap">
                    <select
                      id="biz-budget"
                      className="account-form-select"
                      value={formData.monthlyBudget}
                      onChange={(e) => handleChange('monthlyBudget', e.target.value)}
                    >
                      <option value="">Select...</option>
                      {BUSINESS_BUDGET_OPTIONS.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="account-select-arrow" />
                  </div>
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-intent">
                    <span>Order Placement Timeline</span>
                  </label>
                  <div className="account-select-wrap">
                    <select
                      id="biz-intent"
                      className="account-form-select"
                      value={formData.purchaseIntent}
                      onChange={(e) => handleChange('purchaseIntent', e.target.value)}
                    >
                      <option value="">Select...</option>
                      {BUSINESS_PURCHASE_INTENT_OPTIONS.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="account-select-arrow" />
                  </div>
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-sourcing">
                    <span>Primary Sourcing Requirement</span>
                  </label>
                  <div className="account-select-wrap">
                    <select
                      id="biz-sourcing"
                      className="account-form-select"
                      value={formData.buyingBehavior}
                      onChange={(e) => handleChange('buyingBehavior', e.target.value)}
                    >
                      <option value="">Select...</option>
                      <option value="instant">Ready Stock &amp; Instant Dispatch</option>
                      <option value="bulk">Bulk Wholesale / Full Sets</option>
                      <option value="custom">Custom Weaving &amp; Production</option>
                    </select>
                    <ChevronDown size={14} className="account-select-arrow" />
                  </div>
                </div>
              </div>

              {/* Sales Channels */}
              <div className="account-form-field">
                <label className="account-form-label">
                  <span>Active Sales Channels</span>
                </label>
                <div className="account-toggle-pill-row">
                  {BUSINESS_SALES_CHANNELS.map((item) => {
                    const isChecked = formData.salesChannels.includes(item.id);
                    return (
                      <button
                        type="button"
                        key={item.id}
                        className={`account-toggle-pill ${isChecked ? 'active' : ''}`}
                        onClick={() => handleCheckboxToggle('salesChannels', item.id)}
                      >
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: Delivery Destination */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Dispatch Location</h3>
              <p className="account-profile-section-desc">Primary commercial destination for wholesale cargo dispatch and tax invoices.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-city">
                    <span>City</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="biz-city"
                    type="text"
                    className="account-form-input"
                    value={formData.city}
                    onChange={(e) => handleChange('city', e.target.value)}
                    placeholder="City"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-state">
                    <span>State</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="biz-state"
                    type="text"
                    className="account-form-input"
                    value={formData.state}
                    onChange={(e) => handleChange('state', e.target.value)}
                    placeholder="State"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-pincode">
                    <span>Pincode</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="biz-pincode"
                    type="text"
                    className="account-form-input"
                    value={formData.pincode}
                    onChange={(e) => handleChange('pincode', normalizePincodeInput(e.target.value))}
                    onBlur={() => handleFieldBlur('pincode')}
                    aria-invalid={Boolean(fieldErrors.pincode)}
                    aria-describedby={fieldErrors.pincode ? 'error-pincode' : undefined}
                    placeholder="Pincode"
                    maxLength={12}
                  />
                  {renderFieldError('pincode')}
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="biz-country">
                    <span>Country</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="biz-country"
                    type="text"
                    className="account-form-input"
                    value={formData.country ?? ''}
                    onChange={(e) => handleChange('country', e.target.value)}
                    placeholder="Country"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: Categories */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Wholesale Categories</h3>
              <p className="account-profile-section-desc">Product categories you stock or plan to source in bulk directly from Varanasi.</p>
            </div>
            <div className="account-profile-section-body">
              <div className="account-toggle-pill-row">
                {categoryOptions.map((cat) => {
                  const isSelected = formData.interestedCategories.includes(cat);
                  return (
                    <button
                      type="button"
                      key={cat}
                      className={`account-toggle-pill ${isSelected ? 'active' : ''}`}
                      onClick={() => handleCheckboxToggle('interestedCategories', cat)}
                    >
                      <span>{cat}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Action */}
          <div className="account-profile-actions">
            <div className="account-profile-actions-meta" />
            <div className="account-profile-actions-body">
              <button type="submit" disabled={!isDirty || saving} className="account-save-profile-btn">
                {saving ? (
                  <>
                    <Loader2 size={15} className="spinner" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save size={15} />
                    <span>Save Changes</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* =====================================================================
          PATH 3: VENDOR VIEW (Loom / Artisan Partner)
          ===================================================================== */}
      {selectedCategory === 'vendor' && (
        <form onSubmit={handleSave} className="account-profile-form">
          {/* SECTION: Name & Business */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Name &amp; Business</h3>
              <p className="account-profile-section-desc">Loom management, master weaver, or authorized partner contact information.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-contact">
                    <span>Full Name</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="supp-contact"
                    type="text"
                    className="account-form-input"
                    value={formData.contactPerson}
                    onChange={(e) => handleChange('contactPerson', e.target.value)}
                    placeholder="Enter your full name"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-firm">
                    <span>Business Name</span>
                    <span className="account-label-optional">(Optional)</span>
                  </label>
                  <input
                    id="supp-firm"
                    type="text"
                    className="account-form-input"
                    value={formData.vendorBusinessName}
                    onChange={(e) => handleChange('vendorBusinessName', e.target.value)}
                    placeholder="e.g. Heritage Silk Mills"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-email">
                    <span>Business Email</span>
                  </label>
                  <input
                    id="supp-email"
                    type="email"
                    className="account-form-input readonly"
                    value={formData.businessEmail || user?.email || ''}
                    onChange={(e) => handleChange('businessEmail', e.target.value)}
                    onBlur={() => handleFieldBlur('businessEmail')}
                    aria-invalid={Boolean(fieldErrors.businessEmail)}
                    aria-describedby={fieldErrors.businessEmail ? 'error-businessEmail' : undefined}
                    placeholder="Email address"
                  />
                  {renderFieldError('businessEmail')}
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-phone">
                    <span>WhatsApp Number</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <div className="account-phone-group">
                    <div className="account-country-select-wrap">
                      <select
                        className="account-country-select"
                        value={formData.countryCode}
                        onChange={(e) => handleChange('countryCode', e.target.value)}
                        aria-label="Country Code"
                      >
                        {countryCodes.map((c) => (
                          <option key={`${c.value}-${c.label}`} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={13} className="account-select-arrow" />
                    </div>
                    <input
                      id="supp-phone"
                      type="tel"
                      className="account-form-input"
                      value={formData.phone}
                      onChange={(e) => handleChange('phone', e.target.value.replace(/\D/g, '').slice(0, 15))}
                      onBlur={() => handleFieldBlur('phone')}
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? 'error-phone' : undefined}
                      placeholder="Phone number"
                      maxLength={15}
                    />
                  </div>
                  {renderFieldError('phone')}
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: Credentials & Scale */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Credentials &amp; Scale</h3>
              <p className="account-profile-section-desc">Loom capacity, manufacturing background, and GST registration status.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label">
                    <span>GST Registered?</span>
                  </label>
                  <div className="account-toggle-pill-row">
                    {['Yes', 'No'].map((val) => (
                      <button
                        type="button"
                        key={val}
                        className={`account-toggle-pill ${formData.hasGst === val ? 'active' : ''}`}
                        onClick={() => handleChange('hasGst', val)}
                      >
                        <span>{val}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {formData.hasGst === 'Yes' && (
                  <div className="account-form-field">
                    <label className="account-form-label" htmlFor="supp-gstin">
                      <span>GSTIN Number</span>
                      <span className="account-label-required">*</span>
                    </label>
                    <input
                      id="supp-gstin"
                      type="text"
                      className="account-form-input"
                      value={formData.gstin}
                      onChange={(e) => handleChange('gstin', e.target.value.toUpperCase())}
                      onBlur={() => handleFieldBlur('gstin')}
                      aria-invalid={Boolean(fieldErrors.gstin)}
                      aria-describedby={fieldErrors.gstin ? 'error-gstin' : undefined}
                      placeholder="09AAAAA0000A1Z5"
                      maxLength={18}
                    />
                    {renderFieldError('gstin')}
                  </div>
                )}

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-type">
                    <span>Vendor Role</span>
                  </label>
                  <div className="account-select-wrap">
                    <select
                      id="supp-type"
                      className="account-form-select"
                      value={formData.vendorBusinessType}
                      onChange={(e) => handleChange('vendorBusinessType', e.target.value)}
                    >
                      <option value="">Select...</option>
                      {SUPPLIER_BUSINESS_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="account-select-arrow" />
                  </div>
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-exp">
                    <span>Years in Weaving</span>
                  </label>
                  <div className="account-select-wrap">
                    <select
                      id="supp-exp"
                      className="account-form-select"
                      value={formData.vendorExperience}
                      onChange={(e) => handleChange('vendorExperience', e.target.value)}
                    >
                      <option value="">Select...</option>
                      {SUPPLIER_EXPERIENCE_OPTIONS.map((exp) => (
                        <option key={exp} value={exp}>
                          {exp}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="account-select-arrow" />
                  </div>
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-pricerange">
                    <span>Wholesale Price Range</span>
                  </label>
                  <div className="account-select-wrap">
                    <select
                      id="supp-pricerange"
                      className="account-form-select"
                      value={formData.wholesalePriceRange}
                      onChange={(e) => handleChange('wholesalePriceRange', e.target.value)}
                    >
                      <option value="">Select...</option>
                      {SUPPLIER_PRICE_RANGES.map((range) => (
                        <option key={range} value={range}>
                          {range}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="account-select-arrow" />
                  </div>
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-insta">
                    <span>Instagram ID</span>
                  </label>
                  <input
                    id="supp-insta"
                    type="text"
                    className="account-form-input"
                    value={formData.instagram}
                    onChange={(e) => handleChange('instagram', e.target.value)}
                    placeholder="@yourhandle"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-web">
                    <span>Website / Catalog</span>
                  </label>
                  <input
                    id="supp-web"
                    type="url"
                    className="account-form-input"
                    value={formData.ecommerceWebsite}
                    onChange={(e) => handleChange('ecommerceWebsite', e.target.value)}
                    placeholder="https://yourloom.com"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: Weaving & Capabilities */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Weaving &amp; Production</h3>
              <p className="account-profile-section-desc">Handloom techniques, product lines, and production hub details.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-form-field">
                <label className="account-form-label">
                  <span>Weaving Techniques</span>
                </label>
                <div className="account-toggle-pill-row">
                  {SUPPLIER_WEAVING_TYPES.map((weave) => {
                    const isChecked = formData.weavingSpecialisation.includes(weave);
                    return (
                      <button
                        type="button"
                        key={weave}
                        className={`account-toggle-pill ${isChecked ? 'active' : ''}`}
                        onClick={() => handleCheckboxToggle('weavingSpecialisation', weave)}
                      >
                        <span>{weave}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="account-form-field">
                <label className="account-form-label">
                  <span>Products Supplied</span>
                </label>
                <div className="account-toggle-pill-row">
                  {SUPPLIER_PRODUCTS.map((prod) => {
                    const isChecked = formData.suppliedProducts.includes(prod);
                    return (
                      <button
                        type="button"
                        key={prod}
                        className={`account-toggle-pill ${isChecked ? 'active' : ''}`}
                        onClick={() => handleCheckboxToggle('suppliedProducts', prod)}
                      >
                        <span>{prod}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label">
                    <span>Manufacturing Hub</span>
                  </label>
                  <div className="account-toggle-pill-row">
                    {['Varanasi', 'Other City'].map((loc) => (
                      <button
                        type="button"
                        key={loc}
                        className={`account-toggle-pill ${formData.manufacturingLocation === loc ? 'active' : ''}`}
                        onClick={() => handleChange('manufacturingLocation', loc)}
                      >
                        <span>{loc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {formData.manufacturingLocation === 'Other City' && (
                  <div className="account-form-field">
                    <label className="account-form-label" htmlFor="supp-othercity">
                      <span>City Name</span>
                    </label>
                    <input
                      id="supp-othercity"
                      type="text"
                      className="account-form-input"
                      value={formData.otherCityName}
                      onChange={(e) => handleChange('otherCityName', e.target.value)}
                      placeholder="e.g. Surat, Chanderi"
                    />
                  </div>
                )}

                <div className="account-form-field">
                  <label className="account-form-label">
                    <span>Single-Piece Supply?</span>
                  </label>
                  <div className="account-toggle-pill-row">
                    {['Yes', 'No'].map((val) => (
                      <button
                        type="button"
                        key={val}
                        className={`account-toggle-pill ${formData.singlePieceSupply === val ? 'active' : ''}`}
                        onClick={() => handleChange('singlePieceSupply', val)}
                      >
                        <span>{val}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="account-form-field">
                  <label className="account-form-label">
                    <span>Repeat Supply Available?</span>
                  </label>
                  <div className="account-toggle-pill-row">
                    {['Yes', 'No'].map((val) => (
                      <button
                        type="button"
                        key={val}
                        className={`account-toggle-pill ${formData.repeatSupply === val ? 'active' : ''}`}
                        onClick={() => handleChange('repeatSupply', val)}
                      >
                        <span>{val}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: Catalogue */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Catalogue</h3>
              <p className="account-profile-section-desc">Product catalogue format and supply modes for buyer purchase orders.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label">
                    <span>Product Catalogue Available?</span>
                  </label>
                  <div className="account-toggle-pill-row">
                    {['Yes', 'No'].map((val) => (
                      <button
                        type="button"
                        key={val}
                        className={`account-toggle-pill ${formData.hasCatalogue === val ? 'active' : ''}`}
                        onClick={() => handleChange('hasCatalogue', val)}
                      >
                        <span>{val}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-catsource">
                    <span>Catalogue Source</span>
                  </label>
                  <div className="account-select-wrap">
                    <select
                      id="supp-catsource"
                      className="account-form-select"
                      value={formData.catalogueSource}
                      onChange={(e) => handleChange('catalogueSource', e.target.value)}
                    >
                      <option value="">Select...</option>
                      {SUPPLIER_CATALOGUE_SOURCES.map((source) => (
                        <option key={source} value={source}>
                          {source}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="account-select-arrow" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: Location */}
          <div className="account-profile-section">
            <div className="account-profile-section-meta">
              <h3 className="account-profile-section-title">Loom Facility Location</h3>
              <p className="account-profile-section-desc">Loom or mill dispatch warehouse location for bulk shipping and verification.</p>
            </div>

            <div className="account-profile-section-body">
              <div className="account-profile-grid">
                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-city">
                    <span>City</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="supp-city"
                    type="text"
                    className="account-form-input"
                    value={formData.city}
                    onChange={(e) => handleChange('city', e.target.value)}
                    placeholder="City"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-state">
                    <span>State</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="supp-state"
                    type="text"
                    className="account-form-input"
                    value={formData.state}
                    onChange={(e) => handleChange('state', e.target.value)}
                    placeholder="State"
                  />
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-pincode">
                    <span>Pincode</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="supp-pincode"
                    type="text"
                    className="account-form-input"
                    value={formData.pincode}
                    onChange={(e) => handleChange('pincode', normalizePincodeInput(e.target.value))}
                    onBlur={() => handleFieldBlur('pincode')}
                    aria-invalid={Boolean(fieldErrors.pincode)}
                    aria-describedby={fieldErrors.pincode ? 'error-pincode' : undefined}
                    placeholder="Pincode"
                    maxLength={12}
                  />
                  {renderFieldError('pincode')}
                </div>

                <div className="account-form-field">
                  <label className="account-form-label" htmlFor="supp-country">
                    <span>Country</span>
                    <span className="account-label-required">*</span>
                  </label>
                  <input
                    id="supp-country"
                    type="text"
                    className="account-form-input"
                    value={formData.country ?? ''}
                    onChange={(e) => handleChange('country', e.target.value)}
                    placeholder="Country"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Action */}
          <div className="account-profile-actions">
            <div className="account-profile-actions-meta" />
            <div className="account-profile-actions-body">
              <button type="submit" disabled={!isDirty || saving} className="account-save-profile-btn">
                {saving ? (
                  <>
                    <Loader2 size={15} className="spinner" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save size={15} />
                    <span>Save Changes</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {isDirty && (
        <div
          className="account-unsaved-bar"
          role="region"
          aria-label="Unsaved changes"
        >
          <div className="account-unsaved-bar-copy">
            <span className="account-unsaved-dot" aria-hidden="true" />
            <span>You have unsaved changes</span>
          </div>
          <div className="account-unsaved-bar-actions">
            <button
              type="button"
              className="account-unsaved-discard-btn"
              onClick={handleDiscard}
              disabled={saving}
            >
              Discard
            </button>
            <button
              type="button"
              className="account-unsaved-save-btn"
              onClick={() => handleSave()}
              disabled={saving}
            >
              {saving ? (
                <>
                  <Loader2 size={15} className="spinner" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save size={15} />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
