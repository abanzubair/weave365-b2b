/**
 * @file src/constants/paypal.js
 * @description Shared PayPal Orders v2 / Payments v2 currency & formatting constants
 * for both Edge API handlers and frontend checkout views.
 *
 * Notes:
 * - PayPal India merchants cannot receive domestic INR payments.
 * - BRL, CNY, and MYR are excluded from cross-border India settlement so they settle in USD.
 * - HUF, JPY, and TWD are zero-decimal currencies in PayPal APIs.
 */

export const PAYPAL_SUPPORTED_CURRENCIES = new Set([
  'USD', 'AUD', 'CAD', 'CZK', 'DKK', 'EUR', 'HKD', 'HUF',
  'ILS', 'JPY', 'MXN', 'TWD', 'NZD', 'NOK', 'PHP', 'PLN',
  'GBP', 'SGD', 'SEK', 'CHF', 'THB',
]);

export const PAYPAL_ZERO_DECIMAL_CURRENCIES = new Set(['HUF', 'JPY', 'TWD']);

/**
 * Normalizes an ISO 4217 currency code.
 *
 * @param {string} currency
 * @returns {string}
 */
export function normalizePayPalCurrency(currency = 'USD') {
  return String(currency || 'USD').trim().toUpperCase();
}

/**
 * Checks whether a currency is supported natively for PayPal cross-border settlement.
 *
 * @param {string} currency
 * @returns {boolean}
 */
export function isPayPalCurrencySupported(currency) {
  return PAYPAL_SUPPORTED_CURRENCIES.has(normalizePayPalCurrency(currency));
}

/**
 * Checks whether PayPal treats a currency as zero-decimal (integer-only).
 *
 * @param {string} currency
 * @returns {boolean}
 */
export function isPayPalZeroDecimalCurrency(currency) {
  return PAYPAL_ZERO_DECIMAL_CURRENCIES.has(normalizePayPalCurrency(currency));
}

/**
 * Converts a major currency amount to exact integer minor units (cents or whole units).
 *
 * @param {number|string} amount
 * @param {string} [currency='USD']
 * @returns {number}
 */
export function toPayPalMinorUnits(amount, currency = 'USD') {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  const factor = isPayPalZeroDecimalCurrency(currency) ? 1 : 100;
  return Math.round(num * factor);
}

/**
 * Converts integer minor units back to a major currency numeric value.
 *
 * @param {number} minorUnits
 * @param {string} [currency='USD']
 * @returns {number}
 */
export function fromPayPalMinorUnits(minorUnits, currency = 'USD') {
  const units = Math.round(Number(minorUnits) || 0);
  if (isPayPalZeroDecimalCurrency(currency)) return units;
  return Number((units / 100).toFixed(2));
}

/**
 * Formats an amount according to PayPal Orders v2 string requirements.
 *
 * @param {number|string} amount
 * @param {string} [currency='USD']
 * @returns {string}
 */
export function formatPayPalAmount(amount, currency = 'USD') {
  const curr = normalizePayPalCurrency(currency);
  const num = Number(amount);
  const safeNum = Number.isFinite(num) ? num : 0;
  if (PAYPAL_ZERO_DECIMAL_CURRENCIES.has(curr)) {
    return String(Math.round(safeNum));
  }
  return (Math.round(safeNum * 100) / 100).toFixed(2);
}
