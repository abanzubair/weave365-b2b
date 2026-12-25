/**
 * Buyer Access Utilities
 * Purpose: Implements partner authentication & business permission rules.
 * Manages access for Customers (Hybrid Wholesale/Reseller pricing) and Artisan/Weaver Vendor Partners.
 */
export const PRICE_GROUPS = {
  vendor: 'Vendor',
  customer: 'Hybrid Wholesale & Reseller',
  wholesale: 'Wholesale Price',
  reseller: 'Reseller Price',
  guest: 'Price',
};

const VARANASI_PINCODE_PREFIXES = ['221'];

export function isVendorProfile(profile) {
  if (!profile) return false;
  const role = String(profile.role || '').toLowerCase().trim();
  const userType = String(profile.user_type || '').toLowerCase().trim();
  const type = String(profile.buyer_type || '').toLowerCase().trim();
  const subtype = String(profile.buyer_subtype || '').toLowerCase().trim();

  // Admin and affiliate users are not vendor partners
  if (role === 'admin' || userType === 'admin' || userType === 'affiliate' || subtype === 'affiliate') {
    return false;
  }

  const isExplicitBusinessRoleOrType =
    role === 'reseller' ||
    userType === 'business' ||
    type === 'business' ||
    userType === 'reseller' ||
    type === 'reseller';

  // Explicit vendor (or legacy supplier) role or type (ensuring they are not a business wholesale buyer)
  const isVendorRoleOrType =
    (type === 'vendor' || type === 'supplier' || type === 'partner') ||
    (userType === 'supplier' || userType === 'vendor') ||
    (role === 'vendor' || role === 'supplier');

  if (isVendorRoleOrType && !isExplicitBusinessRoleOrType) {
    return true;
  }

  // An account with an assigned genuine vendor code is a verified vendor partner
  const vendorCode = String(profile.vendor_code || '').trim();
  if (vendorCode && vendorCode !== 'V00') {
    return true;
  }

  // Resellers, online stores, boutiques, and retail customers are buyers, NOT vendors
  if (
    subtype.includes('reseller') ||
    subtype.includes('wholeseller') ||
    subtype === 'wholesaler' ||
    subtype === 'boutique' ||
    subtype === 'online store' ||
    subtype === 'buyer' ||
    subtype === 'customer' ||
    subtype === 'user' ||
    isExplicitBusinessRoleOrType
  ) {
    return false;
  }

  // Explicit vendor (and legacy supplier) subtypes
  const isVendorSubtype =
    subtype === 'supplier' ||
    subtype === 'vendor' ||
    subtype === 'weaver' ||
    subtype === 'master weaver' ||
    subtype === 'cluster' ||
    subtype === 'co-operative society' ||
    subtype === 'cooperative society' ||
    subtype.includes('weaver') ||
    subtype.includes('cluster') ||
    subtype.includes('co-operative') ||
    subtype.includes('cooperative');

  if (isVendorSubtype) {
    return true;
  }

  return false;
}

export function isAffiliateProfile(profile, user) {
  const p = profile || user?.user_metadata?.buyer_profile || user?.buyer_profile || {};
  if (isVendorProfile(p)) return false;
  const userType = String(p.user_type || user?.user_metadata?.user_type || '').toLowerCase().trim();
  const buyerSubtype = String(p.buyer_subtype || '').toLowerCase().trim();
  const qualUserType = String(p.qualification?.user_type || user?.user_metadata?.qualification?.user_type || '').toLowerCase().trim();
  return userType === 'affiliate' || buyerSubtype === 'affiliate' || qualUserType === 'affiliate';
}

export function normalizeBuyerType(value, subtype) {
  const val = String(value || '').toLowerCase().trim();
  const sub = String(subtype || '').toLowerCase().trim();

  // Check if profile is a genuine vendor first
  if (isVendorProfile({ buyer_type: value, buyer_subtype: subtype })) {
    return 'vendor';
  }

  // Resellers, wholesalers, and other business buyer subtypes normalize to 'business'
  if (
    val === 'business' ||
    val === 'reseller' ||
    val === 'wholesale' ||
    sub.includes('reseller') ||
    sub.includes('wholeseller') ||
    sub.includes('wholesale') ||
    (sub && !['customer', 'user', 'vendor', 'supplier', 'weaver', 'cluster'].includes(sub))
  ) {
    return 'business';
  }

  return 'customer';
}

export function normalizePincodeInput(value) {
  return String(value || '').replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 12);
}

export function isVaranasiPincode(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return VARANASI_PINCODE_PREFIXES.some((prefix) => digits.startsWith(prefix));
}

export function applyAutoApprovalToBuyerProfile(profile) {
  if (!profile) return profile;
  const isVendor =
    isVendorProfile(profile) ||
    profile.user_type === 'vendor' ||
    profile.user_type === 'supplier' ||
    profile.role === 'vendor' ||
    profile.role === 'supplier' ||
    profile.buyer_type === 'vendor' ||
    profile.buyer_type === 'supplier';
  const isAffiliate =
    !isVendor &&
    (profile.user_type === 'affiliate' ||
      String(profile.buyer_subtype || '').toLowerCase().trim() === 'affiliate' ||
      profile.qualification?.user_type === 'affiliate');
  const isExplicitCustomer =
    !isVendor &&
    (isAffiliate || profile.user_type === 'customer' || profile.role === 'customer' || profile.buyer_type === 'customer' || profile.buyer_subtype === 'Customer') &&
    profile.user_type !== 'business' &&
    profile.role !== 'reseller' &&
    profile.buyer_type !== 'business' &&
    profile.buyer_type !== 'reseller';

  const isBusiness = !isVendor && !isExplicitCustomer && (
    profile.user_type === 'business' ||
    profile.buyer_type === 'business' ||
    profile.buyer_type === 'reseller' ||
    profile.buyer_type === 'wholesale' ||
    profile.role === 'reseller' ||
    profile.role === 'business' ||
    (profile.buyer_subtype && !['customer', 'user', 'affiliate', ''].includes(String(profile.buyer_subtype).toLowerCase().trim()) && !['vendor', 'weaver', 'cluster', 'supplier'].includes(String(profile.buyer_subtype).toLowerCase().trim())) ||
    Boolean(profile.business_name?.trim())
  );

  const buyerType = isVendor ? 'vendor' : (isBusiness ? 'business' : 'customer');
  const role = profile?.role === 'admin'
    ? 'admin'
    : (isVendor ? 'vendor' : (isBusiness ? 'reseller' : 'customer'));
  const userType = isVendor ? 'vendor' : (isBusiness ? 'business' : (isAffiliate ? 'affiliate' : 'customer'));
  const rawSubtype = String(profile.buyer_subtype || '').trim();
  const buyerSubtype = isVendor && (!rawSubtype || ['supplier', 'vendor', 'vendor partner'].includes(rawSubtype.toLowerCase()))
    ? 'Vendor'
    : profile.buyer_subtype;

  return {
    ...profile,
    user_type: userType,
    buyer_type: buyerType,
    ...(isVendor ? { buyer_subtype: buyerSubtype } : {}),
    role: role,
    approval_status: 'approved',
    price_group: profile.price_group || (isVendor ? 'vendor' : 'approved'),
  };
}

export function detectAccountCategory(user, buyerProfile) {
  const p = buyerProfile || user?.user_metadata?.buyer_profile || user?.buyer_profile || {};
  const userType = String(p.user_type || user?.user_metadata?.user_type || '').toLowerCase().trim();
  const buyerType = String(p.buyer_type || '').toLowerCase().trim();
  const buyerSubtype = String(p.buyer_subtype || '').toLowerCase().trim();
  const role = String(p.role || user?.user_metadata?.role || '').toLowerCase().trim();

  // 1. Check genuine verified vendor first (accepts legacy 'supplier' inputs)
  if (
    isVendorProfile(p) ||
    userType === 'vendor' ||
    userType === 'supplier' ||
    buyerType === 'vendor' ||
    buyerType === 'supplier' ||
    role === 'vendor' ||
    role === 'supplier'
  ) {
    return 'vendor';
  }

  // Affiliate accounts use standard customer storefront permissions (not wholesale business)
  if (
    userType === 'affiliate' ||
    buyerSubtype === 'affiliate' ||
    p.qualification?.user_type === 'affiliate' ||
    user?.user_metadata?.qualification?.user_type === 'affiliate'
  ) {
    return 'customer';
  }

  // Explicit customer check: if explicitly marked customer and not marked business/reseller/vendor
  if (
    (userType === 'customer' || role === 'customer' || buyerType === 'customer' || buyerSubtype === 'customer') &&
    userType !== 'business' &&
    userType !== 'reseller' &&
    userType !== 'vendor' &&
    userType !== 'supplier' &&
    role !== 'reseller' &&
    role !== 'vendor' &&
    role !== 'supplier' &&
    buyerType !== 'business' &&
    buyerType !== 'reseller' &&
    buyerType !== 'vendor' &&
    buyerType !== 'supplier'
  ) {
    return 'customer';
  }

  // 2. Business / Reseller check: check this before generic vendor fallbacks to protect resellers
  if (
    userType === 'business' ||
    userType === 'reseller' ||
    buyerSubtype.includes('reseller') ||
    buyerSubtype.includes('wholeseller') ||
    buyerSubtype === 'wholesaler' ||
    buyerSubtype === 'boutique' ||
    buyerSubtype === 'retail store' ||
    buyerSubtype === 'retail_store' ||
    buyerSubtype === 'exporter' ||
    buyerSubtype === 'importer' ||
    buyerSubtype === 'online store' ||
    buyerSubtype === 'online_store' ||
    buyerSubtype === 'designer' ||
    Boolean(p.business_name?.trim()) ||
    Boolean(p.qualification?.business_type && !['weaver', 'cluster'].includes(String(p.qualification.business_type).toLowerCase()))
  ) {
    return 'reseller';
  }

  // 3. Fallback Vendor check (accepts legacy 'supplier' inputs)
  if (
    userType === 'vendor' ||
    userType === 'supplier' ||
    buyerType === 'vendor' ||
    buyerType === 'supplier' ||
    role === 'vendor' ||
    role === 'supplier' ||
    buyerSubtype.includes('vendor') ||
    buyerSubtype.includes('supplier') ||
    buyerSubtype.includes('weaver') ||
    buyerSubtype.includes('cluster')
  ) {
    return 'vendor';
  }

  // 4. Customer default
  return 'customer';
}

export function getBuyerProfileFromUser(user) {
  return user?.user_metadata?.buyer_profile || user?.buyer_profile || null;
}

export function getBuyerAccess(user, buyerProfile) {
  if (!user) {
    return {
      isLoggedIn: false,
      canViewPrices: true,
      reason: 'logged_out',
      message: '',
      buyerType: 'guest',
      priceGroup: 'guest',
      priceLabel: 'Price',
      approvalStatus: 'approved',
      userId: null,
      userEmail: null,
      buyerName: null,
      buyerPhone: null,
      buyerPincode: null,
      buyerCity: null,
      blockedByVaranasiPincode: false,
      isVendor: false,
      isAdmin: false,
      isAffiliate: false,
      accountCategory: 'guest',
      isCustomer: false,
      accountLocked: false,
      isLocked: false,
      isProfileComplete: false,
      isProfileIncomplete: false,
      canDownloadCatalogue: false,
      canShareCatalogue: false,
    };
  }

  const profile = buyerProfile || getBuyerProfileFromUser(user) || {};
  const isVendor =
    isVendorProfile(profile) ||
    profile.buyer_subtype?.toLowerCase().includes('vendor') ||
    profile.buyer_subtype?.toLowerCase().includes('supplier') ||
    profile.buyer_type === 'vendor' ||
    profile.buyer_type === 'supplier';
  const buyerType = isVendor ? 'vendor' : 'customer';
  const blockedByPincode = Boolean(isVaranasiPincode(profile.pincode));
  const category = detectAccountCategory(user, profile);
  const isAdmin = user?.role === 'admin' || user?.user_metadata?.role === 'admin' || profile?.role === 'admin';
  const isAffiliate = !isVendor && !isAdmin && isAffiliateProfile(profile, user);
  const profileDone = isAdmin || isProfileComplete(user, profile);
  const isDropOff = !isAdmin && isDropOffAccount(profile, user);
  const isCustomer = !isVendor && !isAdmin && category === 'customer';
  const isProfileIncomplete = !isAdmin && (!profileDone || isDropOff);
  const accountLocked = !isAdmin && Boolean(isAccountLocked(profile, user));

  const canDownloadCatalogue = !isAdmin ? (!isProfileIncomplete && !accountLocked && (!isCustomer || isAffiliate)) : true;
  const canShareCatalogue = !isAdmin ? (!isProfileIncomplete && !accountLocked && (!isCustomer || isAffiliate)) : true;

  return {
    isLoggedIn: true,
    canViewPrices: true,
    reason: 'approved',
    message: '',
    buyerType,
    isVendor,
    isAdmin,
    isAffiliate,
    priceGroup: 'approved',
    priceLabel: 'Wholesale & Reseller',
    approvalStatus: 'approved',
    blockedByVaranasiPincode: blockedByPincode,
    userId: user.id || null,
    userEmail: user.email || null,
    buyerName: profile.business_name || profile.full_name || null,
    buyerPhone: profile.whatsapp || profile.whatsapp_number || profile.phone || user.phone || null,
    buyerPincode: profile.pincode || null,
    buyerCity: profile.city || profile.location_city || null,
    resellerDashboardEnabled: Boolean(
      profile.reseller_dashboard_enabled === true ||
      user?.user_metadata?.reseller_dashboard_enabled === true ||
      user?.user_metadata?.buyer_profile?.reseller_dashboard_enabled === true
    ),
    accountCategory: category,
    isCustomer,
    isDropOff,
    isProfileComplete: Boolean(profileDone),
    isProfileIncomplete: Boolean(isProfileIncomplete),
    accountLocked: Boolean(accountLocked),
    isLocked: Boolean(accountLocked),
    canDownloadCatalogue,
    canShareCatalogue,
  };
}

export function priceForBuyer(prices = {}, buyerAccess) {
  if (!buyerAccess || !buyerAccess.canViewPrices) return null;
  // Return wholesale price as standard base price; hybrid calculation computes reseller vs wholesale on quantity
  return prices.mrp || prices.offer || prices.b2r || prices.single || 0;
}

export function priceNoticeForAccess(buyerAccess) {
  return buyerAccess?.message || 'Login to view price';
}

/**
 * Checks if a user's account is a drop-off account (missing basic contact registration).
 * Aligned with the progressive signup flow:
 * Minimal signups provide phone/WhatsApp and defer city/pincode to progressive completion,
 * so an account is only a drop-off if it lacks a valid contact phone/WhatsApp (< 6 digits).
 */
export function isDropOffAccount(profile, user) {
  if (!profile && !user) return false;
  const p = profile || user?.user_metadata?.buyer_profile || user?.buyer_profile || {};

  // Administrators are never drop-off accounts
  const role = String(p.role || user?.user_metadata?.role || user?.role || '').toLowerCase().trim();
  if (role === 'admin') {
    return false;
  }

  const cleanPhone = String(p.whatsapp_number || p.whatsapp || p.phone || user?.phone || '').replace(/\D/g, '');

  return cleanPhone.length < 6;
}

/**
 * Checks if a user has completed the required profile information.
 * Required: full name, contact number (whatsapp/phone, 6-15 digits), city, and pincode (>= 3 chars).
 */
export function isProfileComplete(user, buyerProfile) {
  if (!user && !buyerProfile) return false;
  const profile = buyerProfile || user?.user_metadata?.buyer_profile || user?.buyer_profile || (user?.id ? user : null);
  if (!profile) return false;

  const role = String(profile.role || user?.user_metadata?.role || user?.role || '').toLowerCase().trim();
  if (role === 'admin') {
    return true;
  }

  const fullName = String(profile.full_name || user?.user_metadata?.full_name || user?.user_metadata?.name || profile.business_name || '').trim();
  const whatsapp = String(profile.whatsapp_number || profile.whatsapp || profile.phone || user?.phone || '').replace(/\D/g, '').slice(0, 15);
  const city = String(profile.city || profile.location_city || user?.city || '').trim();
  const pincode = String(profile.pincode || profile.postal_code || user?.pincode || '').replace(/[^a-zA-Z0-9\s-]/g, '').trim().slice(0, 12);

  if (!fullName || whatsapp.length < 6 || whatsapp.length > 15 || !city || pincode.length < 3) {
    return false;
  }

  return true;
}

/**
 * Checks if a user's account is explicitly locked (e.g., by an admin).
 * Aligned with the non-blocking progressive signup flow:
 * Newly registered Customer, Business/Reseller, and Vendor accounts without an explicit
 * lock flag are NOT locked and can browse and access /account normally.
 * Explicit locks (account_locked === true / is_locked === true) are strictly enforced.
 */
export function isAccountLocked(profile, user) {
  if (!profile && !user) return false;
  const p = profile || user?.user_metadata?.buyer_profile || user?.buyer_profile || {};
  const qual = (typeof p.qualification === 'object' && p.qualification && Object.keys(p.qualification).length > 0)
    ? p.qualification
    : (user?.user_metadata?.buyer_profile?.qualification || user?.user_metadata?.qualification || {});

  const role = String(p.role || user?.user_metadata?.role || user?.role || '').toLowerCase().trim();

  // Admin is never locked
  if (role === 'admin' || user?.user_metadata?.role === 'admin' || user?.role === 'admin') {
    return false;
  }

  // Authoritative explicit lock / unlock on the primary profile & qualification
  if (qual.account_locked === true || p.account_locked === true || p.is_locked === true) {
    return true;
  }
  if (qual.account_locked === false || p.account_locked === false || p.is_locked === false) {
    return false;
  }

  // Fallback to user_metadata lock flags if primary profile did not specify
  const metaQual = user?.user_metadata?.buyer_profile?.qualification || user?.user_metadata?.qualification || {};
  if (
    metaQual.account_locked === true ||
    user?.user_metadata?.account_locked === true ||
    user?.user_metadata?.is_locked === true ||
    user?.user_metadata?.buyer_profile?.account_locked === true
  ) {
    return true;
  }

  return false;
}

/**
 * Validates if the required profile details for a given category are filled.
 * For Business / Reseller accounts, this verifies that the business account form has been completed.
 */
export function isCategoryDetailsComplete(profile, category = 'customer') {
  if (!profile) return false;
  const fullName = String(profile.full_name || profile.contact_person || '').trim();
  const rawPhone = String(profile.whatsapp_number || profile.whatsapp || profile.phone || '').replace(/\D/g, '');
  const city = String(profile.city || profile.location_city || '').trim();
  const pincode = String(profile.pincode || '').replace(/[^a-zA-Z0-9\s-]/g, '').trim();

  // Basic required contact information for all accounts
  if (!fullName || rawPhone.length < 6 || !city || pincode.length < 3) {
    return false;
  }

  const qual = (typeof profile.qualification === 'object' && profile.qualification) ? profile.qualification : {};

  // Business & Reseller specific requirements:
  // Must have completed the business account form:
  // - business name
  // - business type (from qualification)
  // - sourcing questions (monthly budget or sales channels or explicit form_completed flag)
  if (category === 'reseller' || category === 'business') {
    const businessName = String(profile.business_name || qual.business_name || '').trim();
    const businessType = String(qual.business_type || '').trim();
    const monthlyBudget = String(qual.monthly_budget || '').trim();
    const salesChannels = Array.isArray(qual.sales_channels)
      ? qual.sales_channels
      : (qual.sales_channels ? [qual.sales_channels] : []);
    const formCompleted = Boolean(qual.form_completed === true);

    if (formCompleted && businessName) {
      return true;
    }

    if (!businessName || !businessType || (!monthlyBudget && salesChannels.length === 0)) {
      return false;
    }
  }

  // Vendor Partner specific requirements:
  if (category === 'vendor' || category === 'supplier') {
    if (Boolean(profile.vendor_code) || profile.approval_status === 'approved') {
      return true;
    }
    const businessName = String(profile.business_name || qual.business_name || qual.vendorBusinessName || qual.supplierBusinessName || '').trim();
    const supplierType = String(qual.business_type || qual.vendorBusinessType || qual.supplierBusinessType || '').trim();
    const formCompleted = Boolean(qual.form_completed === true);

    if (formCompleted && businessName) {
      return true;
    }

    if (
      !businessName ||
      !supplierType ||
      supplierType.toLowerCase() === 'vendor' ||
      supplierType.toLowerCase() === 'supplier' ||
      supplierType.toLowerCase() === 'customer'
    ) {
      return false;
    }
  }

  return true;
}

