/**
 * @file signupHelpers.js
 * @description Pure business logic, draft persistence, validation helpers, and
 * Supabase buyer-profile payload builders for the Weave 365 signup flow.
 */

import { storeConfig } from '../../config.js';
import { applyAutoApprovalToBuyerProfile, normalizePincodeInput } from '../../utils/buyerAccess.js';
import {
  BUSINESS_TYPES,
  INITIAL_BUSINESS_FORM,
  INITIAL_PROFILE_DRAFT,
  INITIAL_SUPPLIER_FORM,
  SIGNUP_FLOW_STORAGE_KEY,
  normalizeSupplierSubtype,
} from './signupConstants.js';

export function toTitleCaseName(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

export function cleanPhoneDigits(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 15);
}

export function matchBusinessType(initialType) {
  if (!initialType) return null;
  const lower = String(initialType).toLowerCase().trim();
  return (
    BUSINESS_TYPES.find(
      (b) =>
        b.id === lower ||
        b.subtype.toLowerCase() === lower ||
        ((lower === 'website_owner' || lower === 'website owner') && b.id === 'online_store')
    ) || null
  );
}

export function resolveInitialUserType(initialType) {
  if (!initialType) return null;
  const lower = String(initialType).toLowerCase().trim();
  if (lower === 'partner' || lower === 'vendor' || lower === 'seller' || lower === 'supplier') {
    return 'vendor';
  }
  if (lower === 'affiliate' || lower === 'influencer' || lower === 'promoter') {
    return 'affiliate';
  }
  if (lower === 'customer' || lower === 'buyer' || lower === 'user') {
    return 'customer';
  }
  return 'business';
}

export function readSignupDraft() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SIGNUP_FLOW_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSignupDraft({ selectedUserType, signupStep, businessForm, supplierForm, profile }) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      SIGNUP_FLOW_STORAGE_KEY,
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
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSignupDraft() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(SIGNUP_FLOW_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function buildInitialDraftState(initialType) {
  const saved = readSignupDraft();
  const resolvedType = resolveInitialUserType(initialType);
  const matchedBiz = matchBusinessType(initialType);

  const selectedUserType =
    saved?.selectedUserType === 'supplier'
      ? 'vendor'
      : saved?.selectedUserType || resolvedType || null;
  const signupStep =
    saved?.signupStep === 'account-form' || saved?.signupStep === 'select-type'
      ? saved.signupStep
      : initialType
        ? 'account-form'
        : 'select-type';

  const businessForm = saved?.businessForm
    ? { ...INITIAL_BUSINESS_FORM, ...saved.businessForm }
    : matchedBiz
      ? { ...INITIAL_BUSINESS_FORM, business_type: matchedBiz.id }
      : { ...INITIAL_BUSINESS_FORM };

  const supplierForm = saved?.supplierForm
    ? { ...INITIAL_SUPPLIER_FORM, ...saved.supplierForm }
    : { ...INITIAL_SUPPLIER_FORM };

  const profile = saved?.profileDraft
    ? { ...INITIAL_PROFILE_DRAFT, ...saved.profileDraft }
    : { ...INITIAL_PROFILE_DRAFT };

  return { selectedUserType, signupStep, businessForm, supplierForm, profile };
}

export function buildBuyerProfilePayload({
  selectedUserType,
  profile,
  businessForm,
  supplierForm,
  isQuickRegister = false,
}) {
  const isVendor = selectedUserType === 'vendor' || selectedUserType === 'supplier';
  const isAffiliate = selectedUserType === 'affiliate';
  const isBusiness = selectedUserType === 'business';
  const useSupplierForm = isVendor && !isQuickRegister;

  const cleanName = toTitleCaseName(
    useSupplierForm ? supplierForm.contact_person || profile.fullName : profile.fullName
  );
  const cleanWhatsapp = cleanPhoneDigits(
    useSupplierForm ? supplierForm.phone || profile.whatsapp : profile.whatsapp
  );
  const cleanCity = isQuickRegister
    ? ''
    : String(useSupplierForm ? supplierForm.location_city || profile.city : profile.city || '').trim();
  const cleanBusinessName = String(
    useSupplierForm ? supplierForm.business_name || profile.businessName : profile.businessName || ''
  ).trim();
  const cleanWebsite = isQuickRegister
    ? ''
    : String(useSupplierForm ? supplierForm.ecommerce_website || profile.website : profile.website || '').trim();
  const cleanSocial = isQuickRegister
    ? ''
    : String(useSupplierForm ? supplierForm.instagram || profile.socialHandle : profile.socialHandle || '').trim();

  let buyerSubtype = 'Customer';
  if (isBusiness) {
    const matched = BUSINESS_TYPES.find((b) => b.id === businessForm.business_type);
    buyerSubtype = isQuickRegister ? 'Wholesaler' : matched?.subtype || profile.buyerSubtype || 'Wholesaler';
  } else if (isVendor) {
    buyerSubtype = isQuickRegister ? 'Vendor' : normalizeSupplierSubtype(supplierForm.business_type) || 'Vendor';
  } else if (isAffiliate) {
    buyerSubtype = 'Affiliate';
  }

  const qualificationData = isQuickRegister
    ? isBusiness
      ? { user_type: 'business' }
      : isVendor
        ? { user_type: 'vendor' }
        : isAffiliate
          ? { user_type: 'affiliate' }
          : null
    : isBusiness
      ? {
          ...businessForm,
          website: cleanWebsite,
          social_handle: cleanSocial,
          user_type: 'business',
          business_type_label:
            BUSINESS_TYPES.find((b) => b.id === businessForm.business_type)?.label || 'Wholesaler',
        }
      : isVendor
        ? {
            ...supplierForm,
            business_type: normalizeSupplierSubtype(supplierForm.business_type) || '',
            user_type: 'vendor',
          }
        : isAffiliate
          ? { user_type: 'affiliate' }
          : null;

  const userType = isVendor ? 'vendor' : isBusiness ? 'business' : isAffiliate ? 'affiliate' : 'customer';
  const buyerType = isVendor ? 'vendor' : isBusiness ? 'business' : 'customer';
  const role = isVendor ? 'vendor' : isBusiness ? 'reseller' : 'customer';
  const resolvedCountryCode = useSupplierForm
    ? supplierForm.phone_country_code || profile.countryCode || '+91'
    : profile.countryCode || '+91';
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
    role,
    buying_behavior: profile.buyingBehavior || 'instant',
    city: cleanCity,
    state: isQuickRegister ? '' : profile.state?.trim() || '',
    pincode: isQuickRegister ? '' : normalizePincodeInput(profile.pincode),
    country: isQuickRegister && !isAffiliate ? '' : resolvedCountry,
    interested_categories: isQuickRegister
      ? []
      : isVendor
        ? supplierForm.supplied_products || ['Saree']
        : profile.interestedCategories || [],
    price_group: 'approved',
    approval_status: 'approved',
  });
}

export function buildPendingGoogleProfile({ selectedUserType, profile }) {
  const cleanName = toTitleCaseName(profile.fullName);
  const cleanWhatsapp = cleanPhoneDigits(profile.whatsapp);
  const cleanBusinessName = (profile.businessName || '').trim();
  const isVendor = selectedUserType === 'vendor' || selectedUserType === 'supplier';
  const isBusiness = selectedUserType === 'business';
  const isAffiliate = selectedUserType === 'affiliate';

  return {
    fullName: cleanName,
    whatsapp: cleanWhatsapp,
    countryCode: profile.countryCode || '+91',
    country: profile.country || 'India',
    businessName: cleanBusinessName,
    user_type: isVendor ? 'vendor' : isBusiness ? 'business' : isAffiliate ? 'affiliate' : 'customer',
    qualification: isBusiness
      ? { user_type: 'business' }
      : isVendor
        ? { user_type: 'vendor' }
        : isAffiliate
          ? { user_type: 'affiliate' }
          : null,
    buyerType: isVendor ? 'vendor' : isBusiness ? 'business' : 'customer',
    buyerSubtype: isVendor ? 'Vendor' : isBusiness ? 'Wholesaler' : isAffiliate ? 'Affiliate' : 'Customer',
    role: isVendor ? 'vendor' : isBusiness ? 'reseller' : 'customer',
  };
}

export function buildResolvedPendingProfile(pending, user) {
  const googleName = user?.user_metadata?.full_name || user?.user_metadata?.name || '';
  const cleanName = pending.fullName || toTitleCaseName(googleName);
  const cleanWhatsapp = cleanPhoneDigits(pending.whatsapp);
  const cleanPincode = normalizePincodeInput(pending.pincode || '');

  const isVendor =
    pending.buyerType === 'vendor' ||
    pending.user_type === 'vendor' ||
    pending.user_type === 'supplier';
  const isAffiliate =
    !isVendor &&
    (pending.user_type === 'affiliate' ||
      pending.buyerSubtype === 'Affiliate' ||
      pending.qualification?.user_type === 'affiliate');
  const isBusiness =
    !isVendor &&
    !isAffiliate &&
    (pending.user_type === 'business' ||
      pending.buyerType === 'business' ||
      pending.buyerType === 'reseller' ||
      (pending.buyerSubtype && pending.buyerSubtype !== 'Customer') ||
      Boolean(pending.businessName));

  const userType = isVendor ? 'vendor' : isBusiness ? 'business' : isAffiliate ? 'affiliate' : 'customer';
  const buyerType = isVendor ? 'vendor' : isBusiness ? 'business' : 'customer';
  const role = isVendor ? 'vendor' : isBusiness ? 'reseller' : 'customer';
  const buyerSubtype = isVendor
    ? (normalizeSupplierSubtype(pending.buyerSubtype || pending.qualification?.business_type) || 'Vendor')
    : (pending.buyerSubtype || (isBusiness ? 'Wholesaler' : isAffiliate ? 'Affiliate' : 'Customer'));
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
    qualification:
      pending.qualification ||
      (isBusiness
        ? { user_type: 'business' }
        : isVendor
          ? { user_type: 'vendor' }
          : isAffiliate
            ? { user_type: 'affiliate' }
            : null),
    buyer_type: buyerType,
    buyer_subtype: buyerSubtype,
    role,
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

  return { newProfile, cleanName, isVendor, isAffiliate };
}

export function buildSellerWhatsappUrl({ profile, supplierForm }) {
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
    'I would like to fast-track my verification and discuss listing my product collection.',
  ]
    .filter(Boolean)
    .join('\n');

  const rawWaDigits = String(storeConfig.whatsapp || '919919101369').replace(/\D/g, '');
  const fullNumber = rawWaDigits.length === 10 ? `91${rawWaDigits}` : rawWaDigits;
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(sellerWaMessage)}`;
}
