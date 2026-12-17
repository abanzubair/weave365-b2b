/**
 * @file apiClient.js
 * @description Shared authenticated API helper for Admin Products Manager.
 * Automatically attaches Supabase Bearer access_token to /api/admin/products* requests.
 */
import { supabase } from '../../../supabaseClient.js';

export async function getAdminAuthHeaders(extra = {}) {
  const headers = { ...extra };
  if (supabase) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
    } catch (err) {
      console.warn('[adminProducts] Failed to get auth session:', err);
    }
  }
  return headers;
}

export async function adminProductsFetch(path, options = {}) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const baseHeaders = isFormData ? {} : { 'Content-Type': 'application/json' };
  const headers = await getAdminAuthHeaders({ ...baseHeaders, ...(options.headers || {}) });

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (!res.ok || data?.error) {
      throw new Error(data?.error || `Request failed (${res.status})`);
    }
    return data;
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Request failed (${res.status})`);
  }

  return res;
}

export function slugifyText(input = '') {
  return String(input)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function formatInr(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}
