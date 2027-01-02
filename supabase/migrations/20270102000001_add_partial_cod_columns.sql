-- =============================================================================
-- Migration: Add Partial COD (Tiered Advance) columns to public.orders
-- Supports India (INR) Partial COD orders:
--   - Order total < INR 1,000  => INR 300 online advance, remainder due on delivery
--   - Order total >= INR 1,000 => INR 500 online advance, remainder due on delivery
--   - total_amount retains the FULL order total.
--   - captured_amount tracks actual cash received online (plus collected COD once remitted).
-- =============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cod_advance_amount numeric NOT NULL DEFAULT 0 CHECK (cod_advance_amount >= 0),
  ADD COLUMN IF NOT EXISTS cod_balance_due numeric NOT NULL DEFAULT 0 CHECK (cod_balance_due >= 0),
  ADD COLUMN IF NOT EXISTS cod_collected_at timestamptz,
  ADD COLUMN IF NOT EXISTS cod_collected_amount numeric CHECK (cod_collected_amount >= 0),
  ADD COLUMN IF NOT EXISTS cod_remittance_ref text,
  ADD COLUMN IF NOT EXISTS cod_forfeited boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cod_rto_at timestamptz,
  ADD COLUMN IF NOT EXISTS cod_rto_reason text;

COMMENT ON COLUMN public.orders.cod_advance_amount IS 'Online advance required upfront for partial_cod orders (INR 300 below INR 1,000 total; INR 500 at/above INR 1,000).';
COMMENT ON COLUMN public.orders.cod_balance_due IS 'Remaining Cash-on-Delivery balance payable on delivery (set to 0 once remitted or cancelled/RTO).';
COMMENT ON COLUMN public.orders.cod_collected_at IS 'Timestamp when admin confirmed courier remitted the remaining COD balance.';
COMMENT ON COLUMN public.orders.cod_collected_amount IS 'Actual COD balance amount collected and remitted by the courier.';
COMMENT ON COLUMN public.orders.cod_remittance_ref IS 'Optional courier remittance UTR / settlement reference for collected COD balance.';
COMMENT ON COLUMN public.orders.cod_forfeited IS 'True when the upfront COD advance was forfeited after customer refusal / RTO.';
COMMENT ON COLUMN public.orders.cod_rto_at IS 'Timestamp when admin marked the Partial COD order as RTO / refused.';
COMMENT ON COLUMN public.orders.cod_rto_reason IS 'Optional reason recorded when a Partial COD order is marked RTO.';

-- Partial index for fast admin filtering of Partial COD orders with pending balance
CREATE INDEX IF NOT EXISTS idx_orders_partial_cod_due
  ON public.orders (created_at DESC)
  WHERE payment_method = 'partial_cod' AND cod_balance_due > 0;
