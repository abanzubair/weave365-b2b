-- ============================================================================
-- Weave 365 Wholesale Products RLS Isolation Migration
-- Ensures non-admin (anon & authenticated) roles cannot read Wholesale products,
-- their variants, or their slug redirects via Supabase REST/RPC queries.
-- Admin users (public.is_admin()) and service_role continue to have full access.
-- ============================================================================

-- 1. Isolate public.products SELECT policy
DROP POLICY IF EXISTS "products_select_policy" ON public.products;

CREATE POLICY "products_select_policy"
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (
    (
      status = 'active'
      AND lower(coalesce(category, '')) <> 'wholesale'
      AND lower(coalesce(category_slug, '')) <> 'wholesale'
    )
    OR (SELECT public.is_admin())
  );

-- 2. Isolate public.product_variants SELECT policy
DROP POLICY IF EXISTS "product_variants_select_policy" ON public.product_variants;

CREATE POLICY "product_variants_select_policy"
  ON public.product_variants
  FOR SELECT
  TO anon, authenticated
  USING (
    (
      is_active = true
      AND EXISTS (
        SELECT 1
        FROM public.products p
        WHERE p.id = product_variants.product_id
          AND p.status = 'active'
          AND lower(coalesce(p.category, '')) <> 'wholesale'
          AND lower(coalesce(p.category_slug, '')) <> 'wholesale'
      )
    )
    OR (SELECT public.is_admin())
  );

-- 3. Isolate public.product_slug_redirects SELECT policy
DROP POLICY IF EXISTS "product_slug_redirects_select_policy" ON public.product_slug_redirects;

CREATE POLICY "product_slug_redirects_select_policy"
  ON public.product_slug_redirects
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.products p
      WHERE p.id = product_slug_redirects.product_id
        AND p.status = 'active'
        AND lower(coalesce(p.category, '')) <> 'wholesale'
        AND lower(coalesce(p.category_slug, '')) <> 'wholesale'
    )
    OR (SELECT public.is_admin())
  );
