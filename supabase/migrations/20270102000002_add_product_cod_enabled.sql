-- =============================================================================
-- Migration: Add per-product COD opt-out flag on public.products
-- Default true so all existing products remain eligible for Partial COD.
-- Set false to require full online prepayment for a specific product.
-- =============================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS cod_enabled boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.products.cod_enabled IS 'Whether this product is eligible for Partial COD checkout (false = prepaid only).';
