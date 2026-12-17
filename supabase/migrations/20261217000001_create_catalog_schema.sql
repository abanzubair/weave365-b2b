-- ============================================================================
-- Weave 365 Catalog Schema Migration
-- Creates normalized catalog tables (`products`, `product_variants`,
-- `product_slug_redirects`), indexes, updated_at triggers, atomic stock RPCs,
-- vendor_product_stock sync, and strict RLS policies.
-- ============================================================================

-- 1. Tables
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legacy_id text UNIQUE,
  sku text UNIQUE NOT NULL,
  slug text UNIQUE NOT NULL,
  category_slug text NOT NULL DEFAULT 'saree',
  title text NOT NULL,
  subtitle text,
  summary text,
  description text,
  category text NOT NULL,
  subcategory text,
  category_code text,
  vendor_code text,
  design_code text,
  partner_name text,
  supplier_id uuid REFERENCES public.vendor_profiles(id) ON DELETE SET NULL,
  seller_product_id uuid REFERENCES public.seller_products(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'archived')),
  base_price_inr numeric NOT NULL DEFAULT 0 CHECK (base_price_inr >= 0),
  reseller_price_inr numeric NOT NULL DEFAULT 0 CHECK (reseller_price_inr >= 0),
  single_price_inr numeric CHECK (single_price_inr >= 0),
  cod_price_inr numeric CHECK (cod_price_inr >= 0),
  offer_price_inr numeric CHECK (offer_price_inr >= 0),
  compare_at_price_inr numeric CHECK (compare_at_price_inr >= 0),
  cost_price_inr numeric CHECK (cost_price_inr >= 0),
  combo_discount numeric NOT NULL DEFAULT 0,
  price_range text,
  weight_grams integer NOT NULL DEFAULT 1200 CHECK (weight_grams > 0),
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  video_url text,
  tags text[] NOT NULL DEFAULT '{}',
  seo_title text,
  seo_description text,
  specs jsonb NOT NULL DEFAULT '{}'::jsonb,
  stock_status text NOT NULL DEFAULT 'in_stock' CHECK (stock_status IN ('in_stock', 'low_stock', 'out_of_stock', 'made_to_order')),
  stock_status_label text,
  stock_in_date timestamptz,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_sku text UNIQUE NOT NULL,
  pre_code text,
  title text NOT NULL,
  color text,
  size text,
  price_override_inr numeric CHECK (price_override_inr >= 0),
  prices jsonb NOT NULL DEFAULT '{}'::jsonb,
  stock_qty integer NOT NULL DEFAULT 10 CHECK (stock_qty >= 0),
  image_url text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.product_slug_redirects (
  old_slug text PRIMARY KEY,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  legacy_id text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 2. Indexes
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_products_slug ON public.products (slug);
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products (sku);
CREATE INDEX IF NOT EXISTS idx_products_legacy_id ON public.products (legacy_id);
CREATE INDEX IF NOT EXISTS idx_products_status_category ON public.products (status, category);
CREATE INDEX IF NOT EXISTS idx_products_supplier_id ON public.products (supplier_id);
CREATE INDEX IF NOT EXISTS idx_products_updated_at_desc ON public.products (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_specs_gin ON public.products USING gin (specs);
CREATE INDEX IF NOT EXISTS idx_products_tags_gin ON public.products USING gin (tags);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON public.product_variants (product_id);
CREATE INDEX IF NOT EXISTS idx_product_variants_variant_sku ON public.product_variants (variant_sku);

CREATE INDEX IF NOT EXISTS idx_product_slug_redirects_product_id ON public.product_slug_redirects (product_id);
CREATE INDEX IF NOT EXISTS idx_product_slug_redirects_legacy_id ON public.product_slug_redirects (legacy_id);

-- 3. Updated-At Trigger
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_catalog_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_catalog_updated_at();

DROP TRIGGER IF EXISTS trg_product_variants_updated_at ON public.product_variants;
CREATE TRIGGER trg_product_variants_updated_at
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW
  EXECUTE FUNCTION public.set_catalog_updated_at();

-- 4. Stock Status Sync & Atomic Stock RPCs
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
  v_vendor_status text;
  v_vendor_label text;
  v_ist_now text;
BEGIN
  SELECT id, legacy_id, sku, vendor_code, partner_name, stock_status, stock_status_label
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
    v_vendor_status := 'out-of-stock';
    v_vendor_label := 'Out of Stock';
  ELSIF v_total_qty > 0 AND v_total_qty <= 3 THEN
    v_next_status := 'low_stock';
    v_next_label := 'Low Stock';
    v_vendor_status := 'ready-stock';
    v_vendor_label := 'Ready Stock';
  ELSIF v_total_qty > 3 AND v_product.stock_status IN ('out_of_stock', 'low_stock') THEN
    v_next_status := 'in_stock';
    v_next_label := 'Ready Stock';
    v_vendor_status := 'ready-stock';
    v_vendor_label := 'Ready Stock';
  ELSE
    RETURN;
  END IF;

  IF v_product.stock_status IS DISTINCT FROM v_next_status THEN
    UPDATE public.products
    SET stock_status = v_next_status,
        stock_status_label = v_next_label
    WHERE id = p_product_id;

    -- Propagate to vendor_product_stock without re-entering sync_vendor_stock_to_product
    IF to_regclass('public.vendor_product_stock') IS NOT NULL THEN
      PERFORM set_config('app.skip_vendor_stock_sync', '1', true);
      v_ist_now := to_char(timezone('Asia/Kolkata', now()), 'DD Mon YYYY, FMHH12:MI AM');

      INSERT INTO public.vendor_product_stock (
        product_id,
        vendor_code,
        vendor_name,
        stock_status,
        stock_status_label,
        updated_at,
        updated_by,
        updated_by_name,
        updated_at_ist
      )
      VALUES (
        COALESCE(v_product.legacy_id, v_product.sku),
        v_product.vendor_code,
        v_product.partner_name,
        v_vendor_status,
        v_vendor_label,
        timezone('utc', now()),
        'system',
        'Atomic Stock RPC',
        v_ist_now
      )
      ON CONFLICT (product_id) DO UPDATE SET
        stock_status = EXCLUDED.stock_status,
        stock_status_label = EXCLUDED.stock_status_label,
        updated_at = EXCLUDED.updated_at,
        updated_by = EXCLUDED.updated_by,
        updated_by_name = EXCLUDED.updated_by_name,
        updated_at_ist = EXCLUDED.updated_at_ist;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_vendor_stock_to_product()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mapped_status text;
  v_archived boolean := false;
BEGIN
  IF current_setting('app.skip_vendor_stock_sync', true) = '1' THEN
    RETURN NEW;
  END IF;

  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.stock_status = 'archived' THEN
    v_archived := true;
    v_mapped_status := 'out_of_stock';
  ELSIF NEW.stock_status = 'out-of-stock' THEN
    v_mapped_status := 'out_of_stock';
  ELSIF NEW.stock_status IN ('pre-order', 'back-soon') THEN
    v_mapped_status := 'made_to_order';
  ELSE
    v_mapped_status := 'in_stock';
  END IF;

  UPDATE public.products
  SET
    stock_status = v_mapped_status,
    stock_status_label = NEW.stock_status_label,
    status = CASE WHEN v_archived THEN 'archived' ELSE status END
  WHERE legacy_id = NEW.product_id
     OR sku = NEW.product_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_vendor_stock_to_product ON public.vendor_product_stock;
CREATE TRIGGER trg_sync_vendor_stock_to_product
  AFTER INSERT OR UPDATE ON public.vendor_product_stock
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_vendor_stock_to_product();

-- Atomic stock decrement for verified checkout / order placement.
-- Input: [{"variant_sku": "102001-1", "product_legacy_id": "102001", "qty": 1}]
CREATE OR REPLACE FUNCTION public.decrement_variant_stock(p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item record;
  v_variant record;
  v_qty integer;
  v_affected_products uuid[] := '{}';
  v_pid uuid;
  v_updated_count integer := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_ITEMS_PAYLOAD';
  END IF;

  -- Lock in deterministic order to avoid deadlocks under concurrent checkouts
  FOR v_item IN
    SELECT
      NULLIF(trim(elem->>'variant_sku'), '') AS variant_sku,
      NULLIF(trim(elem->>'product_legacy_id'), '') AS product_legacy_id,
      COALESCE((elem->>'qty')::integer, 0) AS qty
    FROM jsonb_array_elements(p_items) AS elem
    ORDER BY COALESCE(elem->>'variant_sku', ''), COALESCE(elem->>'product_legacy_id', '')
  LOOP
    v_qty := v_item.qty;
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'INVALID_QTY:%', COALESCE(v_item.variant_sku, v_item.product_legacy_id, 'unknown');
    END IF;

    IF v_item.variant_sku IS NOT NULL THEN
      SELECT pv.id, pv.product_id, pv.variant_sku, pv.stock_qty
      INTO v_variant
      FROM public.product_variants pv
      WHERE pv.variant_sku = v_item.variant_sku
        AND pv.is_active = true
      FOR UPDATE;
    ELSIF v_item.product_legacy_id IS NOT NULL THEN
      SELECT pv.id, pv.product_id, pv.variant_sku, pv.stock_qty
      INTO v_variant
      FROM public.product_variants pv
      JOIN public.products p ON p.id = pv.product_id
      WHERE (p.legacy_id = v_item.product_legacy_id OR p.sku = v_item.product_legacy_id)
        AND pv.is_active = true
      ORDER BY pv.sort_order ASC, pv.id ASC
      LIMIT 1
      FOR UPDATE OF pv;
    ELSE
      RAISE EXCEPTION 'MISSING_VARIANT_IDENTIFIER';
    END IF;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'VARIANT_NOT_FOUND:%', COALESCE(v_item.variant_sku, v_item.product_legacy_id);
    END IF;

    IF v_variant.stock_qty < v_qty THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%', v_variant.variant_sku;
    END IF;

    UPDATE public.product_variants
    SET stock_qty = stock_qty - v_qty
    WHERE id = v_variant.id;

    v_updated_count := v_updated_count + 1;

    IF NOT (v_variant.product_id = ANY(v_affected_products)) THEN
      v_affected_products := array_append(v_affected_products, v_variant.product_id);
    END IF;
  END LOOP;

  FOREACH v_pid IN ARRAY v_affected_products
  LOOP
    PERFORM public.sync_product_stock_status(v_pid);
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'updated_variants', v_updated_count,
    'affected_products', COALESCE(array_length(v_affected_products, 1), 0)
  );
END;
$$;

-- Atomic restock for order cancellation / payment failure.
-- Input: [{"variant_sku": "102001-1", "product_legacy_id": "102001", "qty": 1}]
CREATE OR REPLACE FUNCTION public.restock_variant_stock(p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item record;
  v_variant record;
  v_qty integer;
  v_affected_products uuid[] := '{}';
  v_pid uuid;
  v_updated_count integer := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_ITEMS_PAYLOAD';
  END IF;

  FOR v_item IN
    SELECT
      NULLIF(trim(elem->>'variant_sku'), '') AS variant_sku,
      NULLIF(trim(elem->>'product_legacy_id'), '') AS product_legacy_id,
      COALESCE((elem->>'qty')::integer, 0) AS qty
    FROM jsonb_array_elements(p_items) AS elem
    ORDER BY COALESCE(elem->>'variant_sku', ''), COALESCE(elem->>'product_legacy_id', '')
  LOOP
    v_qty := v_item.qty;
    IF v_qty <= 0 THEN
      CONTINUE;
    END IF;

    IF v_item.variant_sku IS NOT NULL THEN
      SELECT pv.id, pv.product_id, pv.variant_sku
      INTO v_variant
      FROM public.product_variants pv
      WHERE pv.variant_sku = v_item.variant_sku
      FOR UPDATE;
    ELSIF v_item.product_legacy_id IS NOT NULL THEN
      SELECT pv.id, pv.product_id, pv.variant_sku
      INTO v_variant
      FROM public.product_variants pv
      JOIN public.products p ON p.id = pv.product_id
      WHERE (p.legacy_id = v_item.product_legacy_id OR p.sku = v_item.product_legacy_id)
      ORDER BY pv.sort_order ASC, pv.id ASC
      LIMIT 1
      FOR UPDATE OF pv;
    ELSE
      CONTINUE;
    END IF;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    UPDATE public.product_variants
    SET stock_qty = stock_qty + v_qty
    WHERE id = v_variant.id;

    v_updated_count := v_updated_count + 1;

    IF NOT (v_variant.product_id = ANY(v_affected_products)) THEN
      v_affected_products := array_append(v_affected_products, v_variant.product_id);
    END IF;
  END LOOP;

  FOREACH v_pid IN ARRAY v_affected_products
  LOOP
    PERFORM public.sync_product_stock_status(v_pid);
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'updated_variants', v_updated_count,
    'affected_products', COALESCE(array_length(v_affected_products, 1), 0)
  );
END;
$$;

-- Restrict RPC execution strictly to service_role
REVOKE ALL ON FUNCTION public.sync_product_stock_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_product_stock_status(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.decrement_variant_stock(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_variant_stock(jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.restock_variant_stock(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restock_variant_stock(jsonb) TO service_role;

-- 5. Row-Level Security (RLS)
-- ----------------------------------------------------------------------------

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_slug_redirects ENABLE ROW LEVEL SECURITY;

-- products policies
DROP POLICY IF EXISTS "Public read active products" ON public.products;
CREATE POLICY "Public read active products"
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (status = 'active');

DROP POLICY IF EXISTS "Admin full access products" ON public.products;
CREATE POLICY "Admin full access products"
  ON public.products
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- product_variants policies
DROP POLICY IF EXISTS "Public read active product variants" ON public.product_variants;
CREATE POLICY "Public read active product variants"
  ON public.product_variants
  FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1
      FROM public.products p
      WHERE p.id = product_variants.product_id
        AND p.status = 'active'
    )
  );

DROP POLICY IF EXISTS "Admin full access product variants" ON public.product_variants;
CREATE POLICY "Admin full access product variants"
  ON public.product_variants
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- product_slug_redirects policies
DROP POLICY IF EXISTS "Public read product slug redirects" ON public.product_slug_redirects;
CREATE POLICY "Public read product slug redirects"
  ON public.product_slug_redirects
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin full access product slug redirects" ON public.product_slug_redirects;
CREATE POLICY "Admin full access product slug redirects"
  ON public.product_slug_redirects
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
