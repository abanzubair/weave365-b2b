/**
 * @file src/utils/codUtils.js
 * @description Shared business rules & helpers for Partial COD (Tiered Online Advance).
 *
 * Rules:
 * - India-only (INR) orders.
 * - Order total < INR 1,000  => INR 300 online advance, remainder due on delivery.
 * - Order total >= INR 1,000 => INR 500 online advance, remainder due on delivery.
 * - Order total <= INR 300   => Partial COD is NOT eligible (use prepaid).
 */

export const COD_THRESHOLD_INR = 1000;
export const COD_ADVANCE_BELOW_THRESHOLD_INR = 300;
export const COD_ADVANCE_DEFAULT_INR = 500;
export const PARTIAL_COD_PAYMENT_METHOD = 'partial_cod';

function roundInr(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

/**
 * Returns the Partial COD breakdown for a final payable INR order total.
 *
 * @param {number|string} totalAmountInr
 * @returns {{ eligible: boolean, totalInr: number, advanceInr: number, balanceDueInr: number, tierThresholdInr: number, reason: string|null }}
 */
export function calculatePartialCodBreakdown(totalAmountInr) {
  const totalInr = roundInr(totalAmountInr);
  if (!Number.isFinite(totalInr) || totalInr <= 0) {
    return {
      eligible: false,
      totalInr: 0,
      advanceInr: 0,
      balanceDueInr: 0,
      tierThresholdInr: COD_THRESHOLD_INR,
      reason: 'INVALID_TOTAL',
    };
  }

  const advanceInr = totalInr < COD_THRESHOLD_INR
    ? COD_ADVANCE_BELOW_THRESHOLD_INR
    : COD_ADVANCE_DEFAULT_INR;

  if (totalInr <= advanceInr) {
    return {
      eligible: false,
      totalInr,
      advanceInr,
      balanceDueInr: 0,
      tierThresholdInr: COD_THRESHOLD_INR,
      reason: 'BELOW_MIN_FOR_COD',
    };
  }

  return {
    eligible: true,
    totalInr,
    advanceInr,
    balanceDueInr: roundInr(totalInr - advanceInr),
    tierThresholdInr: COD_THRESHOLD_INR,
    reason: null,
  };
}

/**
 * True if an order row represents a Partial COD order.
 */
export function isPartialCodOrder(order) {
  if (!order || typeof order !== 'object') return false;
  const method = String(order.payment_method || '').trim().toLowerCase();
  if (method === PARTIAL_COD_PAYMENT_METHOD) return true;
  const advance = Number(order.cod_advance_amount || 0);
  return Number.isFinite(advance) && advance > 0;
}

/**
 * Resolves the exact INR amount that the online payment gateway (Cashfree / PhonePe)
 * should have collected for an order row.
 */
export function getExpectedGatewayChargeInr(order) {
  if (!order || typeof order !== 'object') return 0;
  if (isPartialCodOrder(order)) {
    const advance = Number(order.cod_advance_amount || 0);
    if (Number.isFinite(advance) && advance > 0) {
      return roundInr(advance);
    }
  }
  return roundInr(order.total_amount || 0);
}

/**
 * Extracts normalized Partial COD figures & reconciliation state from an order row.
 */
export function getOrderCodAmounts(order) {
  const partial = isPartialCodOrder(order);
  const totalInr = roundInr(order?.total_amount ?? order?.display_amount ?? 0);
  const advanceInr = partial ? roundInr(order?.cod_advance_amount || 0) : 0;
  const statusLower = String(order?.status || '').trim().toLowerCase();
  const paymentStatusUpper = String(order?.payment_status || '').trim().toUpperCase();
  const rawBalanceDue = order?.cod_balance_due;
  const hasExplicitBalance = rawBalanceDue !== null && rawBalanceDue !== undefined && Number.isFinite(Number(rawBalanceDue));
  const balanceDueInr = partial
    ? (hasExplicitBalance ? roundInr(Math.max(0, Number(rawBalanceDue))) : roundInr(Math.max(0, totalInr - advanceInr)))
    : 0;
  const collectedAt = order?.cod_collected_at || null;
  const collectedAmount = order?.cod_collected_amount != null ? roundInr(order.cod_collected_amount) : null;
  const remittanceRef = order?.cod_remittance_ref || null;
  const isForfeited = Boolean(order?.cod_forfeited);
  const rtoAt = order?.cod_rto_at || null;
  const rtoReason = order?.cod_rto_reason || null;
  const isRto = Boolean(rtoAt) || statusLower === 'rto';
  const isTerminated = ['cancelled', 'canceled', 'expired', 'failed', 'refunded', 'rto'].includes(statusLower);
  const isAdvancePaid = partial && (
    paymentStatusUpper === 'PARTIALLY_PAID' ||
    paymentStatusUpper === 'COMPLETED' ||
    paymentStatusUpper === 'PAID' ||
    paymentStatusUpper === 'FORFEITED' ||
    Boolean(order?.paid_at)
  );
  const isBalanceCollected = partial && Boolean(collectedAt);
  const isBalancePending = partial && isAdvancePaid && !isBalanceCollected && !isTerminated && balanceDueInr > 0;

  return {
    isPartialCod: partial,
    totalInr,
    advanceInr,
    balanceDueInr,
    collectedAmount,
    collectedAt,
    remittanceRef,
    isForfeited,
    rtoAt,
    rtoReason,
    isRto,
    isAdvancePaid,
    isBalanceCollected,
    isBalancePending,
  };
}
