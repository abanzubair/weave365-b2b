/**
 * @file userBootstrapHandler.js
 * @description Single-round-trip Edge API handler for hydrating authenticated user bootstrap state.
 * Consolidates `profiles`, `influencer_profiles`, `vendor_profiles`, `cart_items`, and `favorites`
 * using the Supabase service-role client after verifying the caller's JWT, preventing browser-side
 * 403 Forbidden errors on `vendor_profiles` and collapsing the client bootstrap waterfall.
 */

export const runtime = 'edge';

import { createClient } from '@supabase/supabase-js';

let supabaseAdminInstance = null;

export function _setSupabaseAdminForTesting(client) {
  supabaseAdminInstance = client || null;
}

export function getSupabaseAdmin() {
  if (supabaseAdminInstance) return supabaseAdminInstance;

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !serviceKey) {
    return null;
  }

  supabaseAdminInstance = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });
  return supabaseAdminInstance;
}

const ALLOWED_ORIGINS = [
  'https://www.weave365.com',
  'https://weave365.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

function getCorsHeaders(request) {
  const origin = request?.headers?.get('origin');
  const isAllowed = origin && (ALLOWED_ORIGINS.includes(origin) || origin.endsWith('.weave365.com'));

  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
  };
}

function jsonResponse(payload, status, corsHeaders) {
  return Response.json(payload, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      ...corsHeaders,
    },
  });
}

export function cleanWhatsappNumber(value) {
  return String(value || '').trim().replace(/\D/g, '').slice(-10);
}

function extractBearerToken(request) {
  const authHeader = request?.headers?.get('Authorization') || request?.headers?.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function mergeProfileData(dbProfile, authUser) {
  const fallbackProfile = authUser?.user_metadata?.buyer_profile || authUser?.buyer_profile || null;
  if (!dbProfile) return fallbackProfile;

  const fallbackQual =
    typeof fallbackProfile?.qualification === 'object' && fallbackProfile.qualification
      ? fallbackProfile.qualification
      : {};
  const dbQual =
    typeof dbProfile.qualification === 'object' && dbProfile.qualification
      ? dbProfile.qualification
      : {};
  const mergedQual = {
    ...fallbackQual,
    ...dbQual,
  };

  const accountLocked =
    typeof dbQual.account_locked === 'boolean'
      ? dbQual.account_locked
      : typeof dbProfile.account_locked === 'boolean'
        ? dbProfile.account_locked
        : typeof fallbackQual.account_locked === 'boolean'
          ? fallbackQual.account_locked
          : fallbackProfile?.account_locked;

  return {
    ...(fallbackProfile || {}),
    ...dbProfile,
    qualification: mergedQual,
    ...(accountLocked !== undefined ? { account_locked: accountLocked } : {}),
  };
}

function unwrapSettledData(settledResult) {
  if (settledResult?.status !== 'fulfilled') return null;
  const { data, error } = settledResult.value || {};
  if (error) return null;
  return data ?? null;
}

/**
 * GET /api/user-bootstrap
 * Verifies the caller's Supabase JWT and returns hydrated profile, affiliate,
 * vendor onboarding, cart, and favorites state in a single response.
 */
export async function GET(request) {
  const corsHeaders = getCorsHeaders(request);

  try {
    const adminClient = getSupabaseAdmin();
    if (!adminClient) {
      return jsonResponse({ error: 'Supabase service configuration missing.' }, 500, corsHeaders);
    }

    const token = extractBearerToken(request);
    if (!token) {
      return jsonResponse({ error: 'Missing authentication token.' }, 401, corsHeaders);
    }

    const { data: userData, error: userError } = await adminClient.auth.getUser(token);
    const authUser = userData?.user;
    if (userError || !authUser?.id) {
      return jsonResponse({ error: 'Unauthorized or expired session.' }, 401, corsHeaders);
    }

    const metadataProfile = authUser.user_metadata?.buyer_profile || authUser.buyer_profile || null;
    const initialWhatsapp = cleanWhatsappNumber(
      metadataProfile?.whatsapp_number ||
      authUser.user_metadata?.whatsapp_number ||
      metadataProfile?.whatsapp ||
      authUser.phone ||
      ''
    );

    const [profileRes, influencerRes, vendorRes, cartRes, favoritesRes] = await Promise.allSettled([
      adminClient
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle(),
      adminClient
        .from('influencer_profiles')
        .select('referral_code, is_approved')
        .eq('id', authUser.id)
        .maybeSingle(),
      initialWhatsapp
        ? adminClient
            .from('vendor_profiles')
            .select('status, drive_folder_url')
            .eq('whatsapp_number', initialWhatsapp)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      adminClient
        .from('cart_items')
        .select('product_group_key, variant_code, quantity')
        .eq('user_id', authUser.id),
      adminClient
        .from('favorites')
        .select('product_group_key, variant_code')
        .eq('user_id', authUser.id),
    ]);

    const profileRow = unwrapSettledData(profileRes);
    const profile = mergeProfileData(profileRow, authUser);

    const influencerRow = unwrapSettledData(influencerRes);
    const ownAffiliateCode =
      influencerRow && influencerRow.is_approved && influencerRow.referral_code
        ? String(influencerRow.referral_code).trim().toUpperCase()
        : null;

    let vendorRow = unwrapSettledData(vendorRes);
    const profileWhatsapp = cleanWhatsappNumber(profileRow?.whatsapp_number || profileRow?.whatsapp || '');
    if (profileWhatsapp && profileWhatsapp !== initialWhatsapp) {
      try {
        const { data: fallbackVendor, error: fallbackVendorError } = await adminClient
          .from('vendor_profiles')
          .select('status, drive_folder_url')
          .eq('whatsapp_number', profileWhatsapp)
          .maybeSingle();
        if (!fallbackVendorError && fallbackVendor) {
          vendorRow = fallbackVendor;
        }
      } catch {
        // Ignore vendor lookup failure so non-vendor buyers always hydrate cleanly
      }
    }

    const vendorOnboarding = vendorRow
      ? {
          status: vendorRow.status ?? null,
          drive_folder_url: vendorRow.drive_folder_url ?? null,
        }
      : null;

    const cartRows = unwrapSettledData(cartRes);
    const cart = Array.isArray(cartRows)
      ? cartRows.map((item) => ({
          productGroupKey: item.product_group_key,
          variantCode: item.variant_code,
          quantity: item.quantity,
        }))
      : [];

    const favoriteRows = unwrapSettledData(favoritesRes);
    const favorites = Array.isArray(favoriteRows)
      ? favoriteRows.map((item) => ({
          productGroupKey: item.product_group_key,
          variantCode: item.variant_code,
        }))
      : [];

    return jsonResponse(
      {
        profile,
        profileExists: Boolean(profileRow),
        ownAffiliateCode,
        vendorOnboarding,
        cart,
        favorites,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Failed to load user bootstrap.' }, 500, corsHeaders);
  }
}
