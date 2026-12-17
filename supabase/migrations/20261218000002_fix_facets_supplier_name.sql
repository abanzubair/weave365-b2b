-- Fix get_admin_product_facets() supplier name resolution so non-empty
-- partner_name sorts before empty/whitespace partner_name (e.g. V02 -> 'Riyaz Ahmad' instead of '').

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
        NULLIF(btrim(partner_name), '') ASC NULLS LAST,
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
