/**
 * @file developerService.js
 * @description B2B Developer API Key Management & Analytics Service.
 * Coordinates cryptographic key generation, SHA-256 hashing, Supabase CRUD operations,
 * and daily usage aggregation for the Weave365 Developer Platform.
 * 
 * @module services/developerService
 */

import { supabase, isSupabaseConfigured } from '../supabaseClient.js';

/**
 * Generates a cryptographically random secure API key with prefix `w365_live_...` or `w365_test_...`
 * @param {boolean} isSandbox
 * @returns {string} Raw secret API key
 */
export function generateRawApiKey(isSandbox = false) {
  const bytes = new Uint8Array(24);
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  return `${isSandbox ? 'w365_test_' : 'w365_live_'}${hex}`;
}

/**
 * Computes the SHA-256 hash of an API key
 * @param {string} rawKey 
 * @returns {Promise<string>} Hex hash
 */
export async function hashApiKey(rawKey) {
  const encoder = new TextEncoder();
  const data = encoder.encode(rawKey.trim());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Format UTC YYYY-MM-01 string matching Supabase's current_date default for month boundaries
 */
export function getUtcMonthStartStr() {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}-01`;
}

/**
 * Format UTC YYYY-MM-DD string for N days ago
 */
export function getUtcDaysAgoStr(days = 14) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}


export const TIER_CONFIGS = {
  growth: {
    name: 'Growth Partner',
    priceLabel: '₹299 / month',
    price: 299,
    monthlyQuota: 10000,
    rateLimitRps: 3,
    description: '10,000 requests/month for production stores with 5-15 min stock sync and priority support.',
  },
  pro: {
    name: 'Pro / Scale',
    priceLabel: '₹499 / month',
    price: 499,
    monthlyQuota: 25000,
    rateLimitRps: 5,
    description: '25,000 requests/month for multi-store portals with priority warehouse dispatch and account manager.',
  },
  free: {
    name: 'Sandbox',
    priceLabel: '₹0 / free',
    price: 0,
    monthlyQuota: 100,
    rateLimitRps: 1,
    isSandbox: true,
    description: '100 requests/month with 1 sample product per category and simulated dry-run orders (no expiry).',
  },
};

/**
 * Sanitize key record to ensure key_hash and encrypted secrets are stripped,
 * and key_prefix is always masked for dashboard display.
 */
export function sanitizeKeyRecord(record) {
  if (!record) return record;
  const { key_hash, encrypted_key, ...safe } = record;
  if (safe.key_prefix && safe.key_prefix.length > 20) {
    safe.key_prefix = `${safe.key_prefix.slice(0, 14)}...${safe.key_prefix.slice(-4)}`;
  }
  if (safe.profiles?.qualification?.encrypted_api_keys) {
    const safeQual = { ...safe.profiles.qualification };
    delete safeQual.encrypted_api_keys;
    safe.profiles = { ...safe.profiles, qualification: safeQual };
  }
  return safe;
}

async function postDeveloperEndpoint(endpoint, body, fallbackError, authError) {
  const session = (await supabase?.auth?.getSession())?.data?.session;
  const token = session?.access_token;
  if (!token) throw new Error(authError || 'Please sign in to continue.');

  const res = await fetch(`/api/developer/${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(body || {}),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    const err = new Error(data.error || fallbackError || 'Developer API request failed.');
    err.code = data.code;
    throw err;
  }
  return data;
}

export const developerService = {
  /**
   * Submit onboarding API access form server-side and immediately unlock plan selection
   */
  async requestDeveloperAccess(formData) {
    const result = await postDeveloperEndpoint(
      'request-access',
      formData,
      'Failed to submit API access details.',
      'Please sign in to submit your API access details.'
    );
    return {
      keyRecord: sanitizeKeyRecord(result.keyRecord),
      alreadyExists: Boolean(result.alreadyExists),
    };
  },
  /**
   * Fetch API key for a specific user ID
   */
  async getApiKeyForUser(userId) {
    if (!isSupabaseConfigured || !userId) return { data: null, error: null };
    let { data: rows, error } = await supabase
      .from('api_keys')
      .select('*, profiles:user_id(id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification)')
      .eq('user_id', userId)
      .order('is_active', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1);

    let data = Array.isArray(rows) ? (rows[0] || null) : null;

    if (error) {
      console.warn('[developerService] getApiKeyForUser join error, fallback to select(*):', error);
      const fallback = await supabase
        .from('api_keys')
        .select('*')
        .eq('user_id', userId)
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1);
      data = Array.isArray(fallback.data) ? (fallback.data[0] || null) : null;
      error = fallback.error;
    }

    if (data && !data.profiles && data.user_id) {
      try {
        const { data: prof } = await supabase
          .from('profiles')
          .select('id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification')
          .eq('id', data.user_id)
          .maybeSingle();
        if (prof) data.profiles = prof;
      } catch (e) {
        console.warn('[developerService] profile fetch error:', e);
      }
    }

    return { data: sanitizeKeyRecord(data), error };
  },

  /**
   * Fetch API key by Key ID (for Admin inspection)
   */
  async getApiKeyById(keyId) {
    if (!isSupabaseConfigured || !keyId) return { data: null, error: null };
    let { data, error } = await supabase
      .from('api_keys')
      .select('*, profiles:user_id(id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification)')
      .eq('id', keyId)
      .single();

    if (error) {
      console.warn('[developerService] getApiKeyById join error, fallback to select(*):', error);
      const fallback = await supabase
        .from('api_keys')
        .select('*')
        .eq('id', keyId)
        .single();
      data = fallback.data;
      error = fallback.error;
    }

    if (data && !data.profiles && data.user_id) {
      try {
        const { data: prof } = await supabase
          .from('profiles')
          .select('id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification')
          .eq('id', data.user_id)
          .maybeSingle();
        if (prof) data.profiles = prof;
      } catch (e) {
        console.warn('[developerService] profile fetch error:', e);
      }
    }

    return { data: sanitizeKeyRecord(data), error };
  },

  /**
   * Get Daily API usage records for a specific key
   */
  async getUsageStats(keyId, days = 14, userId = null) {
    if (!isSupabaseConfigured || (!keyId && !userId)) return { usage: [], totalMonth: 0 };

    const startDateStr = getUtcDaysAgoStr(days);
    const monthStartStr = getUtcMonthStartStr();

    // Query from whichever date is earlier so we NEVER miss the start of the current month
    const queryEarliestDateStr = startDateStr < monthStartStr ? startDateStr : monthStartStr;

    let targetUserId = userId;
    if (!targetUserId && keyId) {
      try {
        const { data: keyRecord } = await supabase
          .from('api_keys')
          .select('user_id')
          .eq('id', keyId)
          .maybeSingle();
        if (keyRecord?.user_id) targetUserId = keyRecord.user_id;
      } catch (_) { }
    }

    let query = supabase
      .from('api_usage_daily')
      .select('*')
      .gte('usage_date', queryEarliestDateStr)
      .order('usage_date', { ascending: true });

    if (keyId && targetUserId) {
      query = query.or(`api_key_id.eq.${keyId},user_id.eq.${targetUserId}`);
    } else if (keyId) {
      query = query.eq('api_key_id', keyId);
    } else if (targetUserId) {
      query = query.eq('user_id', targetUserId);
    }

    const { data, error } = await query;

    if (error) {
      console.warn('[developerService] getUsageStats error:', error);
      return { usage: [], totalMonth: 0 };
    }

    const allRows = data || [];
    // 1. Chart daily usage: last `days` days
    const usage = allRows.filter(r => r.usage_date >= startDateStr);
    // 2. Monthly quota used: from 1st of current month to today
    const totalMonth = allRows
      .filter(r => r.usage_date >= monthStartStr)
      .reduce((sum, r) => sum + (r.total_requests || 0), 0);

    return { usage, totalMonth };
  },

  /**
   * Create a new API Key for a user
   */
  async createApiKey(userId, options = {}) {
    if (!isSupabaseConfigured || !userId) throw new Error('Supabase not configured or missing userId');

    const {
      clientName,
      clientWebsite = '',
      domainOwnerName = '',
      gstNumber = '',
      tier = 'growth',
      customQuota,
      customRps,
      ordersEnabled,
      orders_enabled,
      isActive,
      is_active,
      approvalStatus,
      approval_status,
      subscriptionStatus,
      subscription_status,
      requestDetails = null,
    } = options;

    const isSandbox = tier === 'free';
    const tierConfig = TIER_CONFIGS[tier] || TIER_CONFIGS.growth;
    const rawKey = generateRawApiKey(isSandbox);
    const keyHash = await hashApiKey(rawKey);
    // Non-secret masked prefix for dashboard reference and logging (e.g. w365_live_9a7f...d82e)
    const maskedPrefix = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;

    const finalOrdersEnabled = Boolean(ordersEnabled ?? orders_enabled ?? false);
    const finalIsActive = Boolean(isActive ?? is_active ?? (isSandbox ? true : false));
    const finalApprovalStatus = approvalStatus || approval_status || (finalIsActive ? 'approved' : 'pending');
    const finalSubStatus = subscriptionStatus || subscription_status || (finalIsActive ? 'active' : 'inactive');

    const insertPayload = {
      user_id: userId,
      key_prefix: maskedPrefix,
      key_hash: keyHash,
      client_name: clientName || 'B2B Client Portal',
      client_website: clientWebsite || '',
      domain_owner_name: domainOwnerName || '',
      gst_number: gstNumber || '',
      tier: tier,
      monthly_quota: customQuota || tierConfig.monthlyQuota,
      rate_limit_rps: customRps || tierConfig.rateLimitRps,
      is_active: finalIsActive,
      orders_enabled: finalOrdersEnabled,
      allowed_endpoints: finalOrdersEnabled ? ['catalog', 'stock', 'product', 'orders'] : ['catalog', 'stock', 'product'],
      approval_status: finalApprovalStatus,
      subscription_status: finalSubStatus,
      ...(isSandbox ? { subscription_expires_at: null } : {}),
    };

    let data, error;
    try {
      const res = await supabase
        .from('api_keys')
        .insert([insertPayload])
        .select()
        .single();
      data = res.data;
      error = res.error;
    } catch (e) {
      error = e;
    }

    if (error && (error.message?.includes('approval_status') || error.message?.includes('subscription_status') || error.code === '42703')) {
      delete insertPayload.approval_status;
      delete insertPayload.subscription_status;
      const retryRes = await supabase
        .from('api_keys')
        .insert([insertPayload])
        .select()
        .single();
      data = retryRes.data;
      error = retryRes.error;
    }

    if (error && (error.message?.includes('orders_enabled') || error.code === '42703')) {
      // Graceful fallback if database migration column is still pending
      delete insertPayload.orders_enabled;
      const retryRes = await supabase
        .from('api_keys')
        .insert([insertPayload])
        .select()
        .single();
      data = retryRes.data;
      error = retryRes.error;
    }

    if (error && (error.message?.includes('domain_owner_name') || error.message?.includes('gst_number') || error.code === 'PGRST204')) {
      delete insertPayload.domain_owner_name;
      delete insertPayload.gst_number;
      const retryRes = await supabase
        .from('api_keys')
        .insert([insertPayload])
        .select()
        .single();
      data = retryRes.data;
      error = retryRes.error;
    }

    if (error) throw error;

    // Sync domain owner name and request details to user profile
    try {
      const profileUpdates = {};
      if (clientName) profileUpdates.business_name = clientName;
      if (domainOwnerName) profileUpdates.full_name = domainOwnerName;
      if (requestDetails) {
        let currentQual = {};
        try {
          const { data: pData } = await supabase.from('profiles').select('qualification').eq('id', userId).single();
          if (pData?.qualification && typeof pData.qualification === 'object') {
            currentQual = pData.qualification;
          }
        } catch (qe) {
          console.warn('[developerService] Error reading existing qualification:', qe);
        }
        profileUpdates.qualification = {
          ...currentQual,
          api_access_request: requestDetails,
        };
      }
      if (Object.keys(profileUpdates).length > 0) {
        const { error: profErr } = await supabase
          .from('profiles')
          .update(profileUpdates)
          .eq('id', userId);
        if (profErr) {
          console.warn('[developerService] Profile update warning:', profErr);
        }
      }
    } catch (e) {
      console.warn('[developerService] Profile sync error:', e);
    }

    // Securely vault encrypted secret key to server
    await this.vaultApiKey(data.id, rawKey, userId);

    return {
      keyRecord: sanitizeKeyRecord(data),
      rawSecretKey: rawKey,
    };
  },

  /**
   * Regenerate API key secret via authenticated server endpoint (active paid keys or admins only)
   */
  async regenerateApiKey(keyId) {
    if (!keyId) throw new Error('Missing keyId');
    const result = await postDeveloperEndpoint(
      'regenerate-key',
      { keyId },
      'Failed to regenerate API key.',
      'Please sign in to regenerate your API key.'
    );
    return {
      keyRecord: sanitizeKeyRecord(result.keyRecord),
      rawSecretKey: null,
    };
  },

  /**
   * Vault encrypted API key on server backend (admin/legacy fallback)
   */
  async vaultApiKey(keyId, rawKey, userId) {
    try {
      if (typeof window === 'undefined' || !keyId || !rawKey || !userId) return;
      const session = (await supabase?.auth?.getSession())?.data?.session;
      const token = session?.access_token;
      if (!token) return;

      await fetch('/api/developer/vault-key', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ keyId, rawKey, userId }),
      });
    } catch (e) {
      console.warn('[developerService] Failed to vault API key:', e);
    }
  },

  /**
   * On-demand secure retrieval of full unmasked API key when user clicks the eye icon.
   * Key is NEVER stored in localStorage, sessionStorage, or browser device storage.
   */
  async revealApiKey(keyId) {
    if (!keyId) throw new Error('Missing keyId');
    const result = await postDeveloperEndpoint(
      'reveal-key',
      { keyId },
      'Failed to securely fetch API key.',
      'Please sign in to view your API credentials.'
    );
    return result.rawKey;
  },

  /**
   * Update API key settings (tier, quota, active status, order API access, website)
   */
  async updateApiKey(keyId, updates) {
    if (!isSupabaseConfigured || !keyId) return { data: null, error: 'Missing keyId' };

    // When Product API / API Key is disabled (is_active: false), Order API cannot be enabled
    if (updates.is_active === false) {
      updates.orders_enabled = false;
    }

    if (updates.orders_enabled === true && updates.is_active === false) {
      return { data: null, error: new Error('Cannot enable Order API while Product API is disabled.') };
    }

    const payload = { ...updates, updated_at: new Date().toISOString() };

    // Synchronize allowed_endpoints if orders_enabled is toggled
    if (typeof payload.orders_enabled === 'boolean') {
      const baseEndpoints = ['catalog', 'stock', 'product'];
      if (payload.orders_enabled) baseEndpoints.push('orders');
      payload.allowed_endpoints = baseEndpoints;
    }

    const { data, error } = await supabase
      .from('api_keys')
      .update(payload)
      .eq('id', keyId)
      .select()
      .single();

    return { data: sanitizeKeyRecord(data), error };
  },

  /**
   * Delete / Revoke API key (preserves user-level usage history and clears profile request)
   */
  async deleteApiKey(keyId, targetUserId = null) {
    if (!isSupabaseConfigured || !keyId) return { error: 'Missing keyId' };

    try {
      let userId = targetUserId;
      if (!userId) {
        const { data: keyRecord } = await supabase
          .from('api_keys')
          .select('user_id')
          .eq('id', keyId)
          .maybeSingle();
        userId = keyRecord?.user_id;
      }

      if (userId) {
        // Preserve user_id on all usage rows before removing key record
        await supabase
          .from('api_usage_daily')
          .update({ user_id: userId })
          .eq('api_key_id', keyId);

        // Clear qualification.api_access_request so the account resets to a clean state
        try {
          const { data: pData } = await supabase
            .from('profiles')
            .select('qualification')
            .eq('id', userId)
            .maybeSingle();

          if (pData?.qualification?.api_access_request) {
            const updatedQual = { ...pData.qualification };
            delete updatedQual.api_access_request;
            await supabase
              .from('profiles')
              .update({ qualification: updatedQual })
              .eq('id', userId);
          }
        } catch (qualErr) {
          console.warn('[developerService] Error clearing qualification request on delete:', qualErr);
        }
      }

      // Detach api_key_id so usage history remains tied to user_id even after key deletion
      await supabase
        .from('api_usage_daily')
        .update({ api_key_id: null })
        .eq('api_key_id', keyId);
    } catch (e) {
      console.warn('[developerService] Decoupling usage before delete:', e);
    }

    const { error } = await supabase
      .from('api_keys')
      .delete()
      .eq('id', keyId);

    return { error };
  },

  /**
   * Admin: Fetch all API Keys with linked profile data & current month usage
   */
  async getAllApiKeys() {
    if (!isSupabaseConfigured) return { data: [], error: null };

    const monthStartStr = getUtcMonthStartStr();

    let keys = null;
    let keysError = null;

    try {
      const res = await supabase
        .from('api_keys')
        .select('*, profiles:user_id(id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification)')
        .order('created_at', { ascending: false });
      keys = res.data;
      keysError = res.error;
    } catch (e) {
      keysError = e;
    }

    if (keysError || !keys) {
      console.warn('[developerService] getAllApiKeys join error, fallback to raw api_keys:', keysError);
      const fallbackRes = await supabase
        .from('api_keys')
        .select('*')
        .order('created_at', { ascending: false });
      keys = fallbackRes.data || [];
    }

    if (keys && keys.length > 0 && !keys[0].profiles) {
      try {
        const userIds = [...new Set(keys.map(k => k.user_id).filter(Boolean))];
        if (userIds.length > 0) {
          const { data: profs } = await supabase
            .from('profiles')
            .select('id, email, full_name, business_name, whatsapp, city, pincode, buyer_subtype, role, qualification')
            .in('id', userIds);

          if (profs && profs.length > 0) {
            const pMap = {};
            profs.forEach(p => { pMap[p.id] = p; });
            keys = keys.map(k => ({ ...k, profiles: pMap[k.user_id] || null }));
          }
        }
      } catch (pe) {
        console.warn('[developerService] profile fallback lookup error:', pe);
      }
    }

    let usageData = [];
    try {
      const uRes = await supabase
        .from('api_usage_daily')
        .select('id, api_key_id, user_id, total_requests')
        .gte('usage_date', monthStartStr);
      usageData = uRes.data || [];
    } catch (e) {
      console.warn('[developerService] usage data error:', e);
    }

    const enriched = (keys || []).map(k => {
      const matchingRows = usageData.filter(r =>
        (r.api_key_id && r.api_key_id === k.id) ||
        (k.user_id && r.user_id === k.user_id)
      );
      const monthTotal = matchingRows.reduce((sum, r) => sum + (r.total_requests || 0), 0);
      const quota = k.monthly_quota || 1;
      return sanitizeKeyRecord({
        ...k,
        monthTotal,
        quotaPercent: Math.min(100, Math.round((monthTotal / quota) * 100)),
      });
    });

    return { data: enriched, error: null };
  },

  /**
   * Admin: Calculate overall system API usage vs 10% safety ceiling (50,000 requests)
   */
  async getSystemApiOverview() {
    if (!isSupabaseConfigured) {
      return {
        totalRequestsThisMonth: 0,
        safetyLimit: 50000,
        activeKeysCount: 0,
        paidTiersCount: 0,
        monthlyRevenueEst: 0,
      };
    }

    const { data: allKeys } = await this.getAllApiKeys();
    const totalRequestsThisMonth = (allKeys || []).reduce((sum, k) => sum + (k.monthTotal || 0), 0);
    const activeKeysCount = (allKeys || []).filter(k => k.is_active).length;
    const paidTiers = (allKeys || []).filter(
      k => k.is_active && k.subscription_status === 'active' && (k.tier === 'growth' || k.tier === 'pro')
    );
    const monthlyRevenueEst = paidTiers.reduce((sum, k) => {
      return sum + (k.tier === 'growth' ? 299 : 499);
    }, 0);

    return {
      totalRequestsThisMonth,
      safetyLimit: 50000,
      safetyUsagePercent: Math.min(100, Math.round((totalRequestsThisMonth / 50000) * 100)),
      activeKeysCount,
      totalKeysCount: (allKeys || []).length,
      paidTiersCount: paidTiers.length,
      monthlyRevenueEst,
      allKeys: allKeys || [],
    };
  },

  /**
   * Initialize a developer subscription payment order with Cashfree or PhonePe
   */
  async createSubscriptionOrder({ keyId, plan = 'growth', billingCycle = 'monthly', gateway = 'cashfree', returnUrl }) {
    if (!keyId) throw new Error('Missing keyId');
    return postDeveloperEndpoint(
      'subscribe',
      { keyId, plan, billingCycle, gateway, returnUrl },
      'Failed to initialize subscription payment.',
      'Please sign in to select a subscription plan.'
    );
  },

  /**
   * Verify developer subscription payment and activate key
   */
  async verifySubscriptionOrder({ keyId, gateway = 'cashfree', orderId }) {
    if (!keyId || !orderId) throw new Error('Missing keyId or orderId');
    return postDeveloperEndpoint(
      'verify-subscription',
      { keyId, gateway, order_id: orderId },
      'Subscription verification unconfirmed.',
      'Please sign in to verify subscription.'
    );
  },
};

