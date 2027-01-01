/**
 * @file profileHelpers.js
 * @description User profile normalization and synchronization utilities. Translates
 * authenticated Supabase user metadata configurations into structured buyer database schemas.
 * Orchestrates backend profile synchronization, preserving administrator approvals and wholesale pricing tier classifications
 * while updating retail contact parameters and wholesale buyer interests.
 * 
 * @module utils/profileHelpers
 */

async function getSupabase() {
  const mod = await import('../supabaseClient.js');
  return mod.isSupabaseConfigured && mod.supabase ? mod.supabase : null;
}
import { applyAutoApprovalToBuyerProfile, isVendorProfile, isProfileComplete } from './buyerAccess.js';
export { isProfileComplete };
import { normalizeSupplierSubtype } from '../components/signup/signupConstants.js';
import { getStoredAttribution } from './firstTouchAttribution.js';

export function profileRowFromUser(user) {
  if (!user?.id) return null;
  const buyerProfile = user?.user_metadata?.buyer_profile || user?.buyer_profile || {};

  const isVendor = (
    isVendorProfile(buyerProfile) ||
    isVendorProfile(user?.user_metadata) ||
    buyerProfile.user_type === 'vendor' ||
    buyerProfile.user_type === 'supplier' ||
    buyerProfile.role === 'vendor' ||
    buyerProfile.role === 'supplier' ||
    buyerProfile.buyer_type === 'vendor' ||
    buyerProfile.buyer_type === 'supplier' ||
    user?.user_metadata?.user_type === 'vendor' ||
    user?.user_metadata?.user_type === 'supplier' ||
    user?.user_metadata?.role === 'vendor' ||
    user?.user_metadata?.role === 'supplier'
  );

  const isAffiliate =
    !isVendor &&
    (buyerProfile.user_type === 'affiliate' ||
      user?.user_metadata?.user_type === 'affiliate' ||
      String(buyerProfile.buyer_subtype || '').toLowerCase().trim() === 'affiliate' ||
      buyerProfile.qualification?.user_type === 'affiliate' ||
      user?.user_metadata?.qualification?.user_type === 'affiliate');

  const isExplicitCustomer =
    !isVendor &&
    (isAffiliate || buyerProfile.user_type === 'customer' || buyerProfile.role === 'customer' || buyerProfile.buyer_type === 'customer' || buyerProfile.buyer_subtype === 'Customer') &&
    buyerProfile.user_type !== 'business' &&
    buyerProfile.role !== 'reseller' &&
    buyerProfile.buyer_type !== 'business' &&
    buyerProfile.buyer_type !== 'reseller';

  const isBusiness = !isVendor && !isExplicitCustomer && (
    buyerProfile.user_type === 'business' ||
    user?.user_metadata?.user_type === 'business' ||
    buyerProfile.buyer_type === 'business' ||
    buyerProfile.buyer_type === 'reseller' ||
    buyerProfile.buyer_type === 'wholesale' ||
    buyerProfile.role === 'reseller' ||
    buyerProfile.role === 'business' ||
    (buyerProfile.buyer_subtype && !['customer', 'user', 'affiliate', ''].includes(String(buyerProfile.buyer_subtype).toLowerCase().trim()) && !['vendor', 'weaver', 'cluster', 'supplier'].includes(String(buyerProfile.buyer_subtype).toLowerCase().trim())) ||
    Boolean(buyerProfile.business_name?.trim())
  );

  const storedAttr = getStoredAttribution();
  const acquisition = buyerProfile.acquisition || user?.user_metadata?.acquisition || storedAttr || null;

  const userType = isVendor ? 'vendor' : (isBusiness ? 'business' : (isAffiliate ? 'affiliate' : 'customer'));
  const buyerType = isVendor ? 'vendor' : (isBusiness ? 'business' : 'customer');
  const role = isVendor ? 'vendor' : (isBusiness ? (buyerProfile.role === 'admin' ? 'admin' : (buyerProfile.role || 'reseller')) : (buyerProfile.role === 'admin' ? 'admin' : 'customer'));
  const buyerSubtype = isVendor
    ? (normalizeSupplierSubtype(buyerProfile.buyer_subtype || buyerProfile.qualification?.business_type) || 'Vendor')
    : (buyerProfile.buyer_subtype || (isBusiness ? 'Reseller' : (isAffiliate ? 'Affiliate' : 'Customer')));

  const rawQual = buyerProfile.qualification || user?.user_metadata?.qualification || null;
  const qualification = (isVendor && rawQual && typeof rawQual === 'object' && rawQual.user_type === 'supplier')
    ? { ...rawQual, user_type: 'vendor' }
    : rawQual;

  return applyAutoApprovalToBuyerProfile({
    id: user.id,
    email: user.email || user.user_metadata?.email || '',
    full_name: buyerProfile.full_name || user.user_metadata?.full_name || user.user_metadata?.name || '',
    whatsapp: buyerProfile.whatsapp || '',
    whatsapp_country_code: buyerProfile.whatsapp_country_code || '',
    whatsapp_number: buyerProfile.whatsapp_number || '',
    business_name: buyerProfile.business_name || '',
    website: buyerProfile.website || '',
    social_handle: buyerProfile.social_handle || buyerProfile.socialHandle || '',
    user_type: userType,
    qualification,
    buyer_type: buyerType,
    buyer_subtype: buyerSubtype,
    role: role,
    vendor_code: buyerProfile.vendor_code || '',
    partner_name: buyerProfile.partner_name || '',
    buying_behavior: buyerProfile.buying_behavior || 'instant',
    city: buyerProfile.city ? (buyerProfile.city.includes(',') ? buyerProfile.city.split(',')[0].trim() : buyerProfile.city) : '',
    state: buyerProfile.state || (buyerProfile.city && buyerProfile.city.includes(',') ? buyerProfile.city.split(',').slice(1).join(',').trim() : ''),
    pincode: buyerProfile.pincode || '',
    country: buyerProfile.country || 'India',
    interested_categories: buyerProfile.interested_categories || [],
    price_group: buyerProfile.price_group || (isVendor ? 'vendor' : 'approved'),
    approval_status: buyerProfile.approval_status || 'approved',
    ...(acquisition ? { acquisition } : {}),
    updated_at: new Date().toISOString(),
  });
}

export async function syncProfileFromUser(user) {
  const supabase = await getSupabase();
  if (!supabase) return { error: null };

  const profileRow = profileRowFromUser(user);
  if (!profileRow) return { error: null };

  // Store first-touch attribution into Supabase user_metadata if available
  const storedAttr = getStoredAttribution();
  if (storedAttr && !user.user_metadata?.acquisition) {
    try {
      void supabase.auth.updateUser({
        data: {
          acquisition: storedAttr,
          buyer_profile: {
            ...(user.user_metadata?.buyer_profile || {}),
            acquisition: storedAttr,
          }
        }
      }).catch(() => {});
    } catch {}
  }

  let { data: existingProfile } = await supabase
    .from('profiles')
    .select('user_type, role, buyer_type, buyer_subtype, qualification, approval_status, price_group, vendor_code, partner_name')
    .eq('id', user.id)
    .maybeSingle();

  if (existingProfile) {
    // Preserve administrative role promotions if present in DB
    if (existingProfile.role === 'admin') {
      profileRow.role = 'admin';
    } else if (existingProfile.role && existingProfile.role !== 'customer') {
      profileRow.role = existingProfile.role;
    }

    const isDbAffiliate =
      existingProfile.user_type === 'affiliate' ||
      String(existingProfile.buyer_subtype || '').toLowerCase().trim() === 'affiliate' ||
      existingProfile.qualification?.user_type === 'affiliate';

    if (isDbAffiliate) {
      // Once switched/approved as Affiliate in DB, keep it Affiliate everywhere
      profileRow.user_type = 'affiliate';
      profileRow.buyer_type = 'customer';
      profileRow.buyer_subtype = 'Affiliate';
      profileRow.role = existingProfile.role === 'admin' ? 'admin' : 'customer';
    } else {
      // Never allow background sync to downgrade an existing business/reseller profile to vendor (unless DB was changed to vendor)
      if (
        existingProfile.user_type !== 'vendor' &&
        existingProfile.user_type !== 'supplier' &&
        existingProfile.role !== 'vendor' &&
        existingProfile.role !== 'supplier' &&
        (existingProfile.user_type === 'business' || existingProfile.buyer_type === 'business' || existingProfile.role === 'reseller') &&
        (profileRow.user_type === 'vendor' || profileRow.user_type === 'supplier')
      ) {
        profileRow.user_type = 'business';
        profileRow.buyer_type = 'business';
        profileRow.role = existingProfile.role === 'admin' ? 'admin' : 'reseller';
      } else if (existingProfile.user_type && profileRow.user_type === 'customer' && existingProfile.user_type !== 'customer') {
        profileRow.user_type = existingProfile.user_type;
      }

      if (existingProfile.buyer_type && profileRow.buyer_type === 'customer' && existingProfile.buyer_type !== 'customer') {
        profileRow.buyer_type = existingProfile.buyer_type;
      }
      if (existingProfile.buyer_subtype && (!profileRow.buyer_subtype || profileRow.buyer_subtype === 'Customer')) {
        profileRow.buyer_subtype = existingProfile.buyer_subtype;
      }
    }
    if (existingProfile.vendor_code) profileRow.vendor_code = existingProfile.vendor_code;
    if (existingProfile.partner_name) profileRow.partner_name = existingProfile.partner_name;
    if (existingProfile.price_group) profileRow.price_group = existingProfile.price_group;
    if (existingProfile.approval_status) profileRow.approval_status = existingProfile.approval_status;

    // Merge qualification: combine existing DB fields with incoming qualification without wiping questionnaire data
    const existingQual = (typeof existingProfile.qualification === 'object' && existingProfile.qualification) ? existingProfile.qualification : {};
    const incomingQual = (typeof profileRow.qualification === 'object' && profileRow.qualification) ? profileRow.qualification : {};
    const mergedQual = {
      ...existingQual,
      ...incomingQual,
      ...(isDbAffiliate
        ? { user_type: 'affiliate', business_type: null, business_type_label: null }
        : {}),
    };
    if (
      !isDbAffiliate &&
      (profileRow.user_type === 'vendor' || profileRow.buyer_type === 'vendor' || profileRow.role === 'vendor') &&
      mergedQual.user_type === 'supplier'
    ) {
      mergedQual.user_type = 'vendor';
    }
    profileRow.qualification = mergedQual;
  }

  let { error } = await supabase
    .from('profiles')
    .upsert(profileRow, { onConflict: 'id' });

  // If non-admin trigger prevents changing role/approval_status/price_group, retry without protected columns
  if (error && (
    error.message?.includes('cannot change account role') ||
    error.message?.includes('cannot alter approval status') ||
    error.message?.includes('cannot alter price group') ||
    error.message?.includes('Unauthorized') ||
    error.code === 'P0001'
  )) {
    const unprivilegedRow = { ...profileRow };
    delete unprivilegedRow.role;
    delete unprivilegedRow.approval_status;
    delete unprivilegedRow.price_group;
    const retryResult = await supabase
      .from('profiles')
      .upsert(unprivilegedRow, { onConflict: 'id' });
    error = retryResult.error;
  }

  // If a column doesn't exist yet on public.profiles (e.g. pending DB migration),
  // retry without ONLY the specific failing column(s), NEVER stripping qualification or core user profile data.
  if (error && (
    error.message?.includes('acquisition') ||
    error.message?.includes('website') ||
    error.message?.includes('social_handle') ||
    error.message?.includes('country') ||
    error.message?.includes('column') ||
    error.message?.includes('schema cache') ||
    error.code === 'PGRST204'
  )) {
    const fallbackRow = { ...profileRow };
    const optionalColumns = ['acquisition', 'website', 'social_handle', 'country'];
    let modified = false;

    for (const col of optionalColumns) {
      if (error.message?.includes(col)) {
        delete fallbackRow[col];
        modified = true;
      }
    }

    // Safety fallback: if error did not mention a specific column, remove acquisition if present
    if (!modified && 'acquisition' in fallbackRow) {
      delete fallbackRow.acquisition;
      modified = true;
    }

    if (modified) {
      const retryResult = await supabase
        .from('profiles')
        .upsert(fallbackRow, { onConflict: 'id' });
      error = retryResult.error;
    }
  }

  return { error: error || null };
}

export async function loadProfileForUser(user) {
  if (!user) return { profile: null, error: null };

  const fallbackProfile = user.user_metadata?.buyer_profile || user.buyer_profile || null;
  const supabase = await getSupabase();
  if (!supabase) {
    return { profile: fallbackProfile, error: null };
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (!data) {
    return { profile: fallbackProfile, error };
  }

  // Deep-merge database row with auth metadata to ensure qualifications and lock state aren't wiped on reload
  const fallbackQual = (typeof fallbackProfile?.qualification === 'object' && fallbackProfile.qualification) ? fallbackProfile.qualification : {};
  const dbQual = (typeof data.qualification === 'object' && data.qualification) ? data.qualification : {};
  const mergedQual = {
    ...fallbackQual,
    ...dbQual,
  };

  // Explicit unlock flag takes precedence if either DB or auth metadata marked it unlocked
  const accountLocked = (typeof dbQual.account_locked === 'boolean')
    ? dbQual.account_locked
    : (typeof data.account_locked === 'boolean'
      ? data.account_locked
      : (typeof fallbackQual.account_locked === 'boolean'
        ? fallbackQual.account_locked
        : fallbackProfile?.account_locked));

  const mergedProfile = {
    ...(fallbackProfile || {}),
    ...data,
    qualification: mergedQual,
    ...(accountLocked !== undefined ? { account_locked: accountLocked } : {}),
  };

  return { profile: mergedProfile, error };
}


