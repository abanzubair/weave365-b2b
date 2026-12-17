-- ============================================================================
-- Weave 365 Catalog Cleanup & Optimization Migration
-- 1. Final safety sync from vendor_product_stock -> products, then drop table
-- 2. Simplify sync_product_stock_status(uuid) to update products only
-- 3. Drop duplicate indexes, add missing FK/sort/filter indexes & FTS column
-- 4. Fix function search_path and consolidate RLS policies (zero advisor warnings)
-- 5. Add get_admin_product_facets() RPC for single-query admin facets/counts
-- 6. Purge obsolete product/feed rows from sheet_data
-- ============================================================================

-- 1. Final Safety Sync & Drop vendor_product_stock
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF to_regclass('public.vendor_product_stock') IS NOT NULL THEN
    -- Sync any differing stock_status / stock_status_label / archived state
    -- into public.products before dropping the legacy table.
    UPDATE public.products AS p
    SET
      stock_status = CASE
        WHEN vps.stock_status = 'archived' THEN 'out_of_stock'
        WHEN vps.stock_status = 'out-of-stock' THEN 'out_of_stock'
        WHEN vps.stock_status IN ('pre-order', 'back-soon') THEN 'made_to_order'
        ELSE 'in_stock'
      END,
      stock_status_label = COALESCE(NULLIF(vps.stock_status_label, ''), p.stock_status_label),
      status = CASE
        WHEN vps.stock_status = 'archived' THEN 'archived'
        ELSE p.status
      END
    FROM public.vendor_product_stock AS vps
    WHERE (p.legacy_id = vps.product_id OR p.sku = vps.product_id)
      AND (
        p.stock_status IS DISTINCT FROM (
          CASE
            WHEN vps.stock_status = 'archived' THEN 'out_of_stock'
            WHEN vps.stock_status = 'out-of-stock' THEN 'out_of_stock'
            WHEN vps.stock_status IN ('pre-order', 'back-soon') THEN 'made_to_order'
            ELSE 'in_stock'
          END
        )
        OR p.stock_status_label IS DISTINCT FROM COALESCE(NULLIF(vps.stock_status_label, ''), p.stock_status_label)
        OR (vps.stock_status = 'archived' AND p.status <> 'archived')
      );

    DROP TRIGGER IF EXISTS trg_sync_vendor_stock_to_product ON public.vendor_product_stock;
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.sync_vendor_stock_to_product();
DROP TABLE IF EXISTS public.vendor_product_stock CASCADE;

-- 2. Simplify sync_product_stock_status(p_product_id uuid)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.sync_product_stock_status(p_product_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_qty integer := 0;
  v_active_variants integer := 0;
  v_product record;
  v_next_status text;
  v_next_label text;
BEGIN
  SELECT id, stock_status
  INTO v_product
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(SUM(stock_qty), 0)::integer,
    COUNT(*)::integer
  INTO v_total_qty, v_active_variants
  FROM public.product_variants
  WHERE product_id = p_product_id
    AND is_active = true;

  -- Preserve explicit made_to_order status unless admin changes it manually
  IF v_product.stock_status = 'made_to_order' THEN
    RETURN;
  END IF;

  IF v_active_variants > 0 AND v_total_qty <= 0 THEN
    v_next_status := 'out_of_stock';
    v_next_label := 'Out of Stock';
  ELSIF v_total_qty > 0 AND v_total_qty <= 3 THEN
    v_next_status := 'low_stock';
    v_next_label := 'Low Stock';
  ELSIF v_total_qty > 3 AND v_product.stock_status IN ('out_of_stock', 'low_stock') THEN
    v_next_status := 'in_stock';
    v_next_label := 'Ready Stock';
  ELSE
    RETURN;
  END IF;

  IF v_product.stock_status IS DISTINCT FROM v_next_status THEN
    UPDATE public.products
    SET stock_status = v_next_status,
        stock_status_label = v_next_label
    WHERE id = p_product_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_product_stock_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_product_stock_status(uuid) TO service_role;

-- 3. Index & Storage Optimization
-- ----------------------------------------------------------------------------

-- Drop redundant indexes that duplicate existing UNIQUE constraints
DROP INDEX IF EXISTS public.idx_products_slug;
DROP INDEX IF EXISTS public.idx_products_sku;
DROP INDEX IF EXISTS public.idx_products_legacy_id;
DROP INDEX IF EXISTS public.idx_product_variants_variant_sku;

-- Add missing FK, sort, vendor, and active-variant indexes
CREATE INDEX IF NOT EXISTS idx_products_seller_product_id
  ON public.products (seller_product_id)
  WHERE seller_product_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_products_active_sort
  ON public.products (sort_order ASC, stock_in_date DESC NULLS LAST, created_at DESC)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_products_vendor_code
  ON public.products (vendor_code)
  WHERE vendor_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_product_variants_product_active
  ON public.product_variants (product_id, sort_order ASC)
  WHERE is_active = true;

-- Generated full-text search column + GIN index on public.products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (
    to_tsvector(
      'simple',
      COALESCE(title, '') || ' ' ||
      COALESCE(sku, '') || ' ' ||
      COALESCE(legacy_id, '') || ' ' ||
      COALESCE(category, '') || ' ' ||
      COALESCE(subcategory, '') || ' ' ||
      COALESCE(partner_name, '') || ' ' ||
      COALESCE(specs->>'fabric', '') || ' ' ||
      COALESCE(specs->>'weave', '') || ' ' ||
      COALESCE(specs->>'work', '') || ' ' ||
      COALESCE(specs->>'occasion', '')
    )
  ) STORED;

CREATE INDEX IF NOT EXISTS idx_products_search_vector
  ON public.products USING gin (search_vector);

-- 4. Fix Function & RLS Advisors
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_catalog_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

-- Consolidate RLS policies on public.products
DROP POLICY IF EXISTS "Public read active products" ON public.products;
DROP POLICY IF EXISTS "Admin full access products" ON public.products;
DROP POLICY IF EXISTS "products_select_policy" ON public.products;
DROP POLICY IF EXISTS "products_insert_admin" ON public.products;
DROP POLICY IF EXISTS "products_update_admin" ON public.products;
DROP POLICY IF EXISTS "products_delete_admin" ON public.products;

CREATE POLICY "products_select_policy"
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (status = 'active' OR (SELECT public.is_admin()));

CREATE POLICY "products_insert_admin"
  ON public.products
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "products_update_admin"
  ON public.products
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "products_delete_admin"
  ON public.products
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin()));

-- Consolidate RLS policies on public.product_variants
DROP POLICY IF EXISTS "Public read active product variants" ON public.product_variants;
DROP POLICY IF EXISTS "Admin full access product variants" ON public.product_variants;
DROP POLICY IF EXISTS "product_variants_select_policy" ON public.product_variants;
DROP POLICY IF EXISTS "product_variants_insert_admin" ON public.product_variants;
DROP POLICY IF EXISTS "product_variants_update_admin" ON public.product_variants;
DROP POLICY IF EXISTS "product_variants_delete_admin" ON public.product_variants;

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
      )
    )
    OR (SELECT public.is_admin())
  );

CREATE POLICY "product_variants_insert_admin"
  ON public.product_variants
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "product_variants_update_admin"
  ON public.product_variants
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "product_variants_delete_admin"
  ON public.product_variants
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin()));

-- Consolidate RLS policies on public.product_slug_redirects
DROP POLICY IF EXISTS "Public read product slug redirects" ON public.product_slug_redirects;
DROP POLICY IF EXISTS "Admin full access product slug redirects" ON public.product_slug_redirects;
DROP POLICY IF EXISTS "product_slug_redirects_select_policy" ON public.product_slug_redirects;
DROP POLICY IF EXISTS "product_slug_redirects_insert_admin" ON public.product_slug_redirects;
DROP POLICY IF EXISTS "product_slug_redirects_update_admin" ON public.product_slug_redirects;
DROP POLICY IF EXISTS "product_slug_redirects_delete_admin" ON public.product_slug_redirects;

CREATE POLICY "product_slug_redirects_select_policy"
  ON public.product_slug_redirects
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "product_slug_redirects_insert_admin"
  ON public.product_slug_redirects
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "product_slug_redirects_update_admin"
  ON public.product_slug_redirects
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "product_slug_redirects_delete_admin"
  ON public.product_slug_redirects
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin()));

-- Clean up unsafe/duplicate RLS policies on public.sheet_data
DO $$
BEGIN
  IF to_regclass('public.sheet_data') IS NOT NULL THEN
    ALTER TABLE public.sheet_data ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Allow public insert and update" ON public.sheet_data;
    DROP POLICY IF EXISTS "Allow public read access" ON public.sheet_data;
    DROP POLICY IF EXISTS "sheet_data public read" ON public.sheet_data;
    DROP POLICY IF EXISTS "sheet_data admin modify" ON public.sheet_data;
    DROP POLICY IF EXISTS "sheet_data admin insert" ON public.sheet_data;
    DROP POLICY IF EXISTS "sheet_data admin update" ON public.sheet_data;
    DROP POLICY IF EXISTS "sheet_data admin delete" ON public.sheet_data;

    CREATE POLICY "sheet_data public read"
      ON public.sheet_data
      FOR SELECT
      TO anon, authenticated
      USING (true);

    CREATE POLICY "sheet_data admin insert"
      ON public.sheet_data
      FOR INSERT
      TO authenticated
      WITH CHECK ((SELECT public.is_admin()));

    CREATE POLICY "sheet_data admin update"
      ON public.sheet_data
      FOR UPDATE
      TO authenticated
      USING ((SELECT public.is_admin()))
      WITH CHECK ((SELECT public.is_admin()));

    CREATE POLICY "sheet_data admin delete"
      ON public.sheet_data
      FOR DELETE
      TO authenticated
      USING ((SELECT public.is_admin()));
  END IF;
END;
$$;

-- 5. Add SQL RPC public.get_admin_product_facets()
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_admin_product_facets()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND auth.role() IS DISTINCT FROM 'service_role'
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  WITH counts_cte AS (
    SELECT
      COUNT(*)::integer AS all_count,
      COUNT(*) FILTER (WHERE status = 'active')::integer AS active_count,
      COUNT(*) FILTER (WHERE status = 'draft')::integer AS draft_count,
      COUNT(*) FILTER (WHERE status = 'archived')::integer AS archived_count,
      COUNT(*) FILTER (WHERE stock_status = 'out_of_stock')::integer AS out_of_stock_count
    FROM public.products
  ),
  categories_cte AS (
    SELECT COALESCE(jsonb_agg(val ORDER BY val), '[]'::jsonb) AS vals
    FROM (
      SELECT DISTINCT ON (lower(btrim(category))) btrim(category) AS val
      FROM public.products
      WHERE NULLIF(btrim(category), '') IS NOT NULL
      ORDER BY lower(btrim(category)), btrim(category)
    ) c
  ),
  fabrics_cte AS (
    SELECT COALESCE(jsonb_agg(val ORDER BY val), '[]'::jsonb) AS vals
    FROM (
      SELECT DISTINCT ON (lower(btrim(specs->>'fabric'))) btrim(specs->>'fabric') AS val
      FROM public.products
      WHERE NULLIF(btrim(specs->>'fabric'), '') IS NOT NULL
      ORDER BY lower(btrim(specs->>'fabric')), btrim(specs->>'fabric')
    ) f
  ),
  weaves_cte AS (
    SELECT COALESCE(jsonb_agg(val ORDER BY val), '[]'::jsonb) AS vals
    FROM (
      SELECT DISTINCT ON (lower(btrim(specs->>'weave'))) btrim(specs->>'weave') AS val
      FROM public.products
      WHERE NULLIF(btrim(specs->>'weave'), '') IS NOT NULL
      ORDER BY lower(btrim(specs->>'weave')), btrim(specs->>'weave')
    ) w
  ),
  suppliers_cte AS (
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'supplier_id', supplier_id,
          'vendor_code', vendor_code,
          'partner_name', partner_name
        )
        ORDER BY partner_name, vendor_code
      ),
      '[]'::jsonb
    ) AS vals
    FROM (
      SELECT DISTINCT ON (
        COALESCE(supplier_id::text, NULLIF(btrim(vendor_code), ''), NULLIF(btrim(partner_name), ''))
      )
        supplier_id,
        COALESCE(NULLIF(btrim(vendor_code), ''), '') AS vendor_code,
        COALESCE(NULLIF(btrim(partner_name), ''), '') AS partner_name
      FROM public.products
      WHERE supplier_id IS NOT NULL
         OR NULLIF(btrim(vendor_code), '') IS NOT NULL
         OR NULLIF(btrim(partner_name), '') IS NOT NULL
      ORDER BY
        COALESCE(supplier_id::text, NULLIF(btrim(vendor_code), ''), NULLIF(btrim(partner_name), '')),
        partner_name,
        vendor_code
    ) s
  )
  SELECT jsonb_build_object(
    'counts', jsonb_build_object(
      'all', c.all_count,
      'active', c.active_count,
      'draft', c.draft_count,
      'archived', c.archived_count,
      'out_of_stock', c.out_of_stock_count
    ),
    'categories', cat.vals,
    'fabrics', fab.vals,
    'weaves', wv.vals,
    'suppliers', sup.vals
  )
  INTO v_result
  FROM counts_cte c
  CROSS JOIN categories_cte cat
  CROSS JOIN fabrics_cte fab
  CROSS JOIN weaves_cte wv
  CROSS JOIN suppliers_cte sup;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_product_facets() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_product_facets() TO authenticated, service_role;

-- 6. Purge Obsolete sheet_data Product Rows
-- ----------------------------------------------------------------------------

DELETE FROM public.sheet_data
WHERE id IN (
  'products',
  'products_json',
  'products_suit',
  'products_under_999',
  'stock_map',
  'sitemap_xml',
  'google_shopping_xml',
  'site_customizer_json'
);
