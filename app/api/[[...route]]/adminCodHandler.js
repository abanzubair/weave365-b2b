/**
 * @file app/api/[[...route]]/adminCodHandler.js
 * @description Secure Admin Reconciliation API for Partial COD orders.
 *
 * POST /api/admin/orders/cod-action
 * Actions:
 *   - mark_collected: Records courier remittance for the remaining COD balance.
 *   - mark_rto: Marks the order as RTO / Refused Delivery (forfeit or refund advance, optional restock).
 */

import { createClient } from '@supabase/supabase-js';
import { adjustOrderVariantStock } from '../../../src/services/catalogRepository.js';
import { isPartialCodOrder, getOrderCodAmounts } from '../../../src/utils/codUtils.js';

const ALLOWED_ADMIN_ORIGINS = [
  'https://www.weave365.com',
  'https://weave365.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

function getCorsHeaders(request) {
  const origin = request?.headers?.get('origin');
  const isAllowed = origin && (ALLOWED_ADMIN_ORIGINS.includes(origin) || origin.endsWith('.weave365.com'));
  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : 'https://www.weave365.com',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

let supabaseAdminInstance = null;
export function _setSupabaseAdminForTesting(client) {
  supabaseAdminInstance = client;
}

function getSupabaseAdmin() {
  if (supabaseAdminInstance) return supabaseAdminInstance;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  supabaseAdminInstance = createClient(url, key, { auth: { persistSession: false } });
  return supabaseAdminInstance;
}

async function verifyAdminAuth(request, supabase) {
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { authorized: false, status: 401, error: 'Missing authentication token.' };
  }

  const { data: { user: authUser }, error: userError } = await supabase.auth.getUser(token);
  if (userError || !authUser?.email) {
    return { authorized: false, status: 401, error: 'Invalid or expired session token.' };
  }

  const adminEmailsList = String(process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const userEmail = authUser.email.trim().toLowerCase();
  let isAuthorized =
    adminEmailsList.includes(userEmail) ||
    authUser.app_metadata?.role === 'admin';

  if (!isAuthorized) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', authUser.id)
      .maybeSingle();

    if (profile?.role === 'admin') {
      isAuthorized = true;
    }
  }

  if (!isAuthorized) {
    return { authorized: false, status: 403, error: 'Forbidden: Admin privileges required.' };
  }

  return { authorized: true, user: authUser };
}

/**
 * POST /api/admin/orders/cod-action
 */
export async function handleAdminCodAction(request) {
  const corsHeaders = getCorsHeaders(request);

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return Response.json(
      { success: false, error: 'Server database configuration missing.' },
      { status: 500, headers: corsHeaders }
    );
  }

  const auth = await verifyAdminAuth(request, supabase);
  if (!auth.authorized) {
    return Response.json(
      { success: false, error: auth.error },
      { status: auth.status, headers: corsHeaders }
    );
  }

  try {
    const body = await request.json();
    const orderId = String(body?.order_id || '').trim();
    const action = String(body?.action || '').trim().toLowerCase();

    if (!orderId) {
      return Response.json(
        { success: false, error: 'Missing order_id.' },
        { status: 400, headers: corsHeaders }
      );
    }

    if (action !== 'mark_collected' && action !== 'mark_rto') {
      return Response.json(
        { success: false, error: 'Invalid action. Expected "mark_collected" or "mark_rto".' },
        { status: 400, headers: corsHeaders }
      );
    }

    const { data: order, error: fetchErr } = await supabase
      .from('orders')
      .select('id, order_number, status, payment_method, payment_gateway, payment_status, total_amount, captured_amount, cod_advance_amount, cod_balance_due, cod_collected_at, cod_collected_amount, cod_remittance_ref, cod_forfeited, cod_rto_at, cod_rto_reason, paid_at, message')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr || !order) {
      return Response.json(
        { success: false, error: 'Order not found.' },
        { status: 404, headers: corsHeaders }
      );
    }

    if (!isPartialCodOrder(order)) {
      return Response.json(
        { success: false, error: 'This order is not a Partial COD order.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const cod = getOrderCodAmounts(order);
    const nowIso = new Date().toISOString();
    const adminLabel = auth.user?.email || auth.user?.id || 'admin';
    const note = String(body?.note || body?.reason || '').trim();

    if (action === 'mark_collected') {
      if (cod.isBalanceCollected) {
        return Response.json(
          { success: false, error: 'COD balance has already been marked as collected.' },
          { status: 409, headers: corsHeaders }
        );
      }
      if (cod.isRto || ['cancelled', 'canceled', 'expired', 'failed', 'refunded'].includes(String(order.status || '').toLowerCase())) {
        return Response.json(
          { success: false, error: `Cannot collect COD balance on an order with status "${order.status}".` },
          { status: 409, headers: corsHeaders }
        );
      }

      const rawAmt = body?.collected_amount;
      const collectedAmt = (rawAmt !== undefined && rawAmt !== null && String(rawAmt).trim() !== '')
        ? Number(rawAmt)
        : cod.balanceDueInr;

      if (!Number.isFinite(collectedAmt) || collectedAmt < 0) {
        return Response.json(
          { success: false, error: 'collected_amount must be a valid non-negative number.' },
          { status: 400, headers: corsHeaders }
        );
      }

      const roundedCollected = Math.round(collectedAmt * 100) / 100;
      const newCaptured = Math.round((cod.advanceInr + roundedCollected) * 100) / 100;
      const remittanceRef = String(body?.remittance_ref || '').trim() || null;

      const auditLine = `[COD Balance Collected] ₹${roundedCollected.toLocaleString('en-IN')} remitted${remittanceRef ? ` (Ref: ${remittanceRef})` : ''} by ${adminLabel} at ${nowIso}${note ? ` — ${note}` : ''}`;

      const updatePayload = {
        cod_collected_at: nowIso,
        cod_collected_amount: roundedCollected,
        cod_balance_due: 0,
        cod_remittance_ref: remittanceRef,
        payment_status: 'COMPLETED',
        captured_amount: newCaptured,
        captured_currency: 'INR',
        updated_at: nowIso,
        message: `${order.message || ''}\n\n${auditLine}`,
      };

      const { data: updated, error: updErr } = await supabase
        .from('orders')
        .update(updatePayload)
        .eq('id', order.id)
        .is('cod_collected_at', null)
        .select('*')
        .maybeSingle();

      if (updErr) {
        return Response.json(
          { success: false, error: updErr.message || 'Failed to update COD collection status.' },
          { status: 500, headers: corsHeaders }
        );
      }

      if (!updated) {
        return Response.json(
          { success: false, error: 'COD balance was already collected by another request.' },
          { status: 409, headers: corsHeaders }
        );
      }

      return Response.json(
        {
          success: true,
          action: 'mark_collected',
          order: updated,
        },
        { status: 200, headers: corsHeaders }
      );
    }

    // action === 'mark_rto'
    if (cod.isRto) {
      return Response.json(
        { success: false, error: 'Order is already marked as RTO.' },
        { status: 409, headers: corsHeaders }
      );
    }
    if (cod.isBalanceCollected) {
      return Response.json(
        { success: false, error: 'Cannot mark RTO after COD balance was already collected.' },
        { status: 409, headers: corsHeaders }
      );
    }

    const disposition = String(body?.disposition || 'forfeit').trim().toLowerCase() === 'refund'
      ? 'refund'
      : 'forfeit';
    const shouldRestock = body?.restock !== false;

    let refundAmt = 0;
    if (disposition === 'refund') {
      const rawRefund = body?.refund_amount;
      refundAmt = (rawRefund !== undefined && rawRefund !== null && String(rawRefund).trim() !== '')
        ? Number(rawRefund)
        : cod.advanceInr;
      if (!Number.isFinite(refundAmt) || refundAmt < 0 || refundAmt > cod.advanceInr) {
        return Response.json(
          { success: false, error: `refund_amount must be between 0 and ₹${cod.advanceInr}.` },
          { status: 400, headers: corsHeaders }
        );
      }
      refundAmt = Math.round(refundAmt * 100) / 100;
    }

    const auditLine = `[COD RTO / Refused] Advance ₹${cod.advanceInr.toLocaleString('en-IN')} ${disposition === 'refund' ? `refunded (₹${refundAmt.toLocaleString('en-IN')})` : 'forfeited'} by ${adminLabel} at ${nowIso}${shouldRestock ? ' (restock requested)' : ''}${note ? ` — ${note}` : ''}`;

    const updatePayload = {
      status: 'rto',
      cod_balance_due: 0,
      cod_rto_at: nowIso,
      cod_rto_reason: note || (disposition === 'refund' ? 'RTO — Advance refunded' : 'RTO — Advance forfeited'),
      cod_forfeited: disposition === 'forfeit',
      payment_status: disposition === 'refund' ? 'REFUNDED' : 'FORFEITED',
      ...(disposition === 'refund' ? { refunded_amount: refundAmt, refunded_at: nowIso } : {}),
      updated_at: nowIso,
      message: `${order.message || ''}\n\n${auditLine}`,
    };

    const { data: updated, error: updErr } = await supabase
      .from('orders')
      .update(updatePayload)
      .eq('id', order.id)
      .is('cod_rto_at', null)
      .select('*')
      .maybeSingle();

    if (updErr) {
      return Response.json(
        { success: false, error: updErr.message || 'Failed to mark order as RTO.' },
        { status: 500, headers: corsHeaders }
      );
    }

    if (!updated) {
      return Response.json(
        { success: false, error: 'Order was already marked RTO by another request.' },
        { status: 409, headers: corsHeaders }
      );
    }

    let restockResult = null;
    if (shouldRestock) {
      restockResult = await adjustOrderVariantStock(supabase, order.id, 'restock');
    }

    return Response.json(
      {
        success: true,
        action: 'mark_rto',
        disposition,
        restocked: Boolean(restockResult?.ok && !restockResult?.skipped),
        order: updated,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error('[adminCodHandler] Exception:', err);
    return Response.json(
      { success: false, error: err?.message || 'Server error processing COD action.' },
      { status: 500, headers: corsHeaders }
    );
  }
}
