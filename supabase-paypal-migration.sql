-- ==============================================================================
-- Weave365 PayPal Payment Gateway (International Storefront) Migration
-- Safe & idempotent: can be reviewed and executed multiple times in Supabase SQL Editor.
-- Scope: International storefront checkout via PayPal Orders v2 & Webhooks.
--        (No auto-refund APIs; refunds/reversals/disputes sync passively via webhooks.)
-- ==============================================================================

-- 1. Extend public.orders with PayPal PG, FX audit, destination & idempotency columns
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_gateway text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paypal_order_id text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paypal_capture_id text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paypal_payer_id text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paypal_payer_email text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paypal_request_id uuid;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pg_environment text DEFAULT 'SANDBOX';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_status text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_status_reason text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS currency text DEFAULT 'INR';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS display_currency text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS display_amount numeric(12, 2);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS settlement_currency text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS settlement_amount numeric(12, 2);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS captured_amount numeric(12, 2);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS captured_currency text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paypal_fee_amount numeric(12, 2);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paypal_net_amount numeric(12, 2);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS base_inr_total numeric(12, 2);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS fx_rate_inr_to_settlement numeric(16, 8);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS country_code text DEFAULT 'IN';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS country_name text DEFAULT 'India';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shipping_speed text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shipping_amount numeric(12, 2) DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paid_at timestamptz;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS refunded_amount numeric(12, 2) DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS refunded_at timestamptz;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS confirmation_email_sent_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS orders_paypal_order_id_uq
  ON public.orders (paypal_order_id)
  WHERE paypal_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS orders_paypal_capture_id_uq
  ON public.orders (paypal_capture_id)
  WHERE paypal_capture_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS orders_paypal_request_id_uq
  ON public.orders (paypal_request_id)
  WHERE paypal_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS orders_payment_gateway_status_idx
  ON public.orders (payment_gateway, payment_status);

-- 2. Extend public.order_delivery_addresses & fix 3NF dual-write triggers
ALTER TABLE public.order_delivery_addresses
  ADD COLUMN IF NOT EXISTS country_code text DEFAULT 'IN';

CREATE OR REPLACE FUNCTION public.sync_orders_to_normalized()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN new;
  END IF;

  -- 2.1 Delivery Address Sync (preserve real international country/code)
  IF new.dropship_recipient_name IS NOT NULL OR new.buyer_name IS NOT NULL THEN
    INSERT INTO public.order_delivery_addresses (
      order_id,
      recipient_name,
      phone,
      email,
      address_line1,
      address_line2,
      city,
      state,
      pincode,
      country,
      country_code,
      company_name
    ) VALUES (
      new.id,
      coalesce(new.dropship_recipient_name, new.buyer_name, 'Recipient'),
      coalesce(new.dropship_recipient_phone, new.phone, ''),
      new.email,
      coalesce(new.dropship_recipient_address, 'Address'),
      NULL,
      coalesce(new.dropship_recipient_city, 'City'),
      coalesce(new.dropship_recipient_state, 'State'),
      coalesce(new.dropship_recipient_pincode, new.pincode, ''),
      coalesce(nullif(trim(new.country_name), ''), 'India'),
      coalesce(nullif(upper(trim(new.country_code)), ''), 'IN'),
      new.business_name
    )
    ON CONFLICT (order_id) DO UPDATE SET
      recipient_name = excluded.recipient_name,
      phone = excluded.phone,
      email = coalesce(excluded.email, public.order_delivery_addresses.email),
      address_line1 = excluded.address_line1,
      city = excluded.city,
      state = excluded.state,
      pincode = excluded.pincode,
      country = excluded.country,
      country_code = excluded.country_code,
      company_name = coalesce(excluded.company_name, public.order_delivery_addresses.company_name),
      updated_at = now();
  END IF;

  -- 2.2 Dropship Sender Sync
  IF new.is_dropship IS TRUE AND (new.dropship_sender_name IS NOT NULL OR new.dropship_sender_phone IS NOT NULL) THEN
    INSERT INTO public.order_dropship_senders (
      order_id,
      sender_name,
      sender_phone,
      sender_address,
      sender_city,
      sender_state,
      sender_pincode,
      packing_preference
    ) VALUES (
      new.id,
      coalesce(new.dropship_sender_name, 'Sender'),
      coalesce(new.dropship_sender_phone, ''),
      new.dropship_sender_address,
      new.dropship_sender_city,
      new.dropship_sender_state,
      new.dropship_sender_pincode,
      coalesce(new.dropship_packing_preference, 'Blind Packaging')
    )
    ON CONFLICT (order_id) DO UPDATE SET
      sender_name = excluded.sender_name,
      sender_phone = excluded.sender_phone,
      sender_address = excluded.sender_address,
      sender_city = excluded.sender_city,
      sender_state = excluded.sender_state,
      sender_pincode = excluded.sender_pincode,
      packing_preference = excluded.packing_preference,
      updated_at = now();
  END IF;

  -- 2.3 Order Items Sync (skip rewrite on status/note-only updates where items are unchanged)
  IF new.items IS NOT NULL
     AND jsonb_typeof(new.items) = 'array'
     AND jsonb_array_length(new.items) > 0
     AND (tg_op = 'INSERT' OR new.items IS DISTINCT FROM old.items) THEN
    DELETE FROM public.order_items WHERE order_id = new.id;
    INSERT INTO public.order_items (
      order_id,
      product_id,
      variant_code,
      product_title,
      color,
      quantity,
      unit_price,
      total_price,
      currency,
      thumbnail_url,
      base_inr_price
    )
    SELECT
      new.id,
      coalesce(elem->>'product_id', elem->>'id', 'PROD'),
      elem->>'variant_code',
      coalesce(elem->>'product_title', elem->>'title', 'Product'),
      coalesce(elem->>'color', 'Standard'),
      greatest(1, coalesce((elem->>'quantity')::int, 1)),
      coalesce((elem->>'unit_price')::numeric, (elem->>'price')::numeric, 0),
      coalesce((elem->>'total_price')::numeric, (coalesce((elem->>'unit_price')::numeric, (elem->>'price')::numeric, 0) * greatest(1, coalesce((elem->>'quantity')::int, 1)))),
      coalesce(elem->>'currency', new.currency, 'INR'),
      coalesce(elem->>'thumbnail_url', elem->>'image'),
      coalesce((elem->>'base_inr_price')::numeric, (elem->>'price')::numeric, (elem->>'unit_price')::numeric, 0)
    FROM jsonb_array_elements(new.items) AS elem;
  END IF;

  -- 2.4 Order Fulfillment Sync
  IF (nullif(trim(new.tracking_carrier), '') IS NOT NULL OR nullif(trim(new.tracking_number), '') IS NOT NULL)
     AND new.status IN ('shipped', 'dispatched', 'in_transit', 'delivered') THEN
    INSERT INTO public.order_fulfillments (
      order_id,
      tracking_carrier,
      tracking_number,
      tracking_message,
      status,
      dispatched_at,
      delivered_at
    ) VALUES (
      new.id,
      coalesce(nullif(trim(new.tracking_carrier), ''), 'Delhivery'),
      coalesce(nullif(trim(new.tracking_number), ''), ''),
      new.tracking_message,
      CASE WHEN new.status = 'delivered' THEN 'delivered' ELSE 'dispatched' END,
      now(),
      CASE WHEN new.status = 'delivered' THEN now() ELSE NULL END
    );
  END IF;

  RETURN new;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_delivery_address_to_orders()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN new;
  END IF;

  UPDATE public.orders
  SET
    buyer_name = coalesce(orders.buyer_name, new.recipient_name),
    phone = coalesce(orders.phone, new.phone),
    email = coalesce(new.email, orders.email),
    pincode = coalesce(orders.pincode, new.pincode),
    country_name = coalesce(nullif(trim(new.country), ''), orders.country_name),
    country_code = coalesce(nullif(upper(trim(new.country_code)), ''), orders.country_code),
    dropship_recipient_name = new.recipient_name,
    dropship_recipient_phone = new.phone,
    dropship_recipient_address = new.address_line1,
    dropship_recipient_city = new.city,
    dropship_recipient_state = new.state,
    dropship_recipient_pincode = new.pincode,
    updated_at = now()
  WHERE id = new.order_id;

  RETURN new;
END;
$$;

-- 3. Update get_order_tracking(uuid) to expose payment/currency/country metadata
DROP FUNCTION IF EXISTS public.get_order_tracking(uuid);
CREATE OR REPLACE FUNCTION public.get_order_tracking(order_id uuid)
RETURNS TABLE (
  id uuid,
  order_number text,
  status text,
  payment_method text,
  payment_gateway text,
  paypal_order_id text,
  payment_status text,
  refunded_amount numeric(12, 2),
  shipping_speed text,
  shipping_amount numeric(12, 2),
  country_code text,
  country_name text,
  currency text,
  display_currency text,
  display_amount numeric(12, 2),
  settlement_currency text,
  settlement_amount numeric(12, 2),
  tracking_carrier text,
  tracking_number text,
  tracking_message text,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  recipient jsonb,
  sender jsonb,
  items jsonb,
  buyer_name text,
  phone text,
  email text,
  message text,
  is_dropship boolean,
  dropship_sender_name text,
  dropship_sender_phone text,
  dropship_sender_address text,
  dropship_sender_city text,
  dropship_sender_state text,
  dropship_sender_pincode text,
  dropship_recipient_name text,
  dropship_recipient_phone text,
  dropship_recipient_address text,
  dropship_recipient_city text,
  dropship_recipient_state text,
  dropship_recipient_pincode text,
  dropship_packing_preference text,
  total_amount numeric(12, 2),
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    o.id,
    coalesce(o.order_number, 'ORD-' || substring(o.id::text FROM 1 FOR 8)) AS order_number,
    coalesce(o.status, f.status) AS status,
    o.payment_method,
    coalesce(o.payment_gateway, o.payment_method) AS payment_gateway,
    coalesce(nullif(trim(o.paypal_order_id), ''), CASE WHEN o.cf_order_id LIKE 'PAYPAL_%' THEN substring(o.cf_order_id FROM 8) ELSE NULL END) AS paypal_order_id,
    o.payment_status,
    coalesce(o.refunded_amount, 0) AS refunded_amount,
    o.shipping_speed,
    coalesce(o.shipping_amount, 0) AS shipping_amount,
    coalesce(nullif(upper(trim(o.country_code)), ''), nullif(upper(trim(a.country_code)), ''), 'IN') AS country_code,
    coalesce(nullif(trim(o.country_name), ''), nullif(trim(a.country), ''), 'India') AS country_name,
    coalesce(nullif(upper(trim(o.currency)), ''), nullif(upper(trim(o.display_currency)), ''), 'INR') AS currency,
    coalesce(nullif(upper(trim(o.display_currency)), ''), nullif(upper(trim(o.currency)), ''), 'INR') AS display_currency,
    coalesce(o.display_amount, o.total_amount) AS display_amount,
    coalesce(nullif(upper(trim(o.settlement_currency)), ''), nullif(upper(trim(o.currency)), ''), 'INR') AS settlement_currency,
    coalesce(o.settlement_amount, o.total_amount) AS settlement_amount,
    coalesce(f.tracking_carrier, o.tracking_carrier) AS tracking_carrier,
    coalesce(f.tracking_number, o.tracking_number) AS tracking_number,
    coalesce(f.tracking_message, o.tracking_message) AS tracking_message,
    f.dispatched_at,
    f.delivered_at,
    CASE
      WHEN a.id IS NOT NULL THEN
        to_jsonb(a.*) || jsonb_build_object(
          'country',
          CASE
            WHEN a.country = 'India' AND coalesce(nullif(upper(trim(o.country_code)), ''), 'IN') <> 'IN'
              THEN coalesce(nullif(trim(o.country_name), ''), a.country)
            ELSE a.country
          END,
          'country_code',
          coalesce(nullif(upper(trim(a.country_code)), ''), nullif(upper(trim(o.country_code)), ''), 'IN')
        )
      ELSE NULL
    END AS recipient,
    to_jsonb(s.*) AS sender,
    coalesce(
      (
        SELECT jsonb_agg(to_jsonb(it.*))
        FROM public.order_items it
        WHERE it.order_id = o.id
      ),
      o.items,
      '[]'::jsonb
    ) AS items,
    coalesce(a.recipient_name, o.buyer_name) AS buyer_name,
    coalesce(a.phone, o.phone) AS phone,
    coalesce(a.email, o.email) AS email,
    o.message,
    o.is_dropship,
    coalesce(s.sender_name, o.dropship_sender_name) AS dropship_sender_name,
    coalesce(s.sender_phone, o.dropship_sender_phone) AS dropship_sender_phone,
    coalesce(s.sender_address, o.dropship_sender_address) AS dropship_sender_address,
    coalesce(s.sender_city, o.dropship_sender_city) AS dropship_sender_city,
    coalesce(s.sender_state, o.dropship_sender_state) AS dropship_sender_state,
    coalesce(s.sender_pincode, o.dropship_sender_pincode) AS dropship_sender_pincode,
    coalesce(a.recipient_name, o.dropship_recipient_name) AS dropship_recipient_name,
    coalesce(a.phone, o.dropship_recipient_phone) AS dropship_recipient_phone,
    coalesce(a.address_line1, o.dropship_recipient_address) AS dropship_recipient_address,
    coalesce(a.city, o.dropship_recipient_city) AS dropship_recipient_city,
    coalesce(a.state, o.dropship_recipient_state) AS dropship_recipient_state,
    coalesce(a.pincode, o.dropship_recipient_pincode) AS dropship_recipient_pincode,
    coalesce(s.packing_preference, o.dropship_packing_preference) AS dropship_packing_preference,
    o.total_amount,
    o.created_at,
    o.updated_at
  FROM public.orders o
  LEFT JOIN public.order_delivery_addresses a ON a.order_id = o.id
  LEFT JOIN public.order_dropship_senders s ON s.order_id = o.id
  LEFT JOIN LATERAL (
    SELECT ful.*
    FROM public.order_fulfillments ful
    WHERE ful.order_id = o.id
    ORDER BY ful.created_at DESC
    LIMIT 1
  ) f ON true
  WHERE o.id = get_order_tracking.order_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_order_tracking(uuid) TO anon, authenticated;

-- 4. PayPal webhook deduplication & audit table
CREATE TABLE IF NOT EXISTS public.paypal_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paypal_event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  resource_type text,
  resource_id text,
  paypal_order_id text,
  paypal_capture_id text,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  environment text NOT NULL DEFAULT 'SANDBOX',
  transmission_id text,
  transmission_time timestamptz,
  verification_status text NOT NULL,
  processing_status text NOT NULL DEFAULT 'processing' CHECK (processing_status IN ('processing', 'processed', 'ignored', 'failed')),
  processing_error text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS paypal_webhook_events_paypal_order_id_idx ON public.paypal_webhook_events (paypal_order_id);
CREATE INDEX IF NOT EXISTS paypal_webhook_events_paypal_capture_id_idx ON public.paypal_webhook_events (paypal_capture_id);
CREATE INDEX IF NOT EXISTS paypal_webhook_events_order_id_idx ON public.paypal_webhook_events (order_id);
CREATE INDEX IF NOT EXISTS paypal_webhook_events_type_received_idx ON public.paypal_webhook_events (event_type, received_at DESC);

ALTER TABLE public.paypal_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "paypal_webhook_events admin select" ON public.paypal_webhook_events;
CREATE POLICY "paypal_webhook_events admin select"
  ON public.paypal_webhook_events FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- 5. Payment transactions ledger (order creation, captures & passive refund/reversal/dispute sync)
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  gateway text NOT NULL,
  environment text NOT NULL DEFAULT 'SANDBOX',
  transaction_type text NOT NULL CHECK (transaction_type IN ('order_create', 'capture', 'refund', 'reversal', 'dispute')),
  paypal_order_id text,
  paypal_capture_id text,
  paypal_refund_id text,
  paypal_dispute_id text,
  paypal_request_id uuid,
  amount numeric(12, 2),
  currency text,
  fee_amount numeric(12, 2),
  net_amount numeric(12, 2),
  status text NOT NULL,
  reason_code text,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS payment_transactions_order_id_idx ON public.payment_transactions (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payment_transactions_paypal_order_id_idx ON public.payment_transactions (paypal_order_id);
CREATE INDEX IF NOT EXISTS payment_transactions_paypal_capture_id_idx ON public.payment_transactions (paypal_capture_id);

CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_req_type_uq
  ON public.payment_transactions (transaction_type, paypal_request_id)
  WHERE paypal_request_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_capture_status_uq
  ON public.payment_transactions (gateway, paypal_capture_id, status)
  WHERE transaction_type = 'capture' AND paypal_capture_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_refund_status_uq
  ON public.payment_transactions (gateway, paypal_refund_id, status)
  WHERE transaction_type = 'refund' AND paypal_refund_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_dispute_status_uq
  ON public.payment_transactions (gateway, paypal_dispute_id, status)
  WHERE transaction_type = 'dispute' AND paypal_dispute_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_reversal_status_uq
  ON public.payment_transactions (gateway, paypal_capture_id, status)
  WHERE transaction_type = 'reversal' AND paypal_capture_id IS NOT NULL;

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payment_transactions admin select" ON public.payment_transactions;
CREATE POLICY "payment_transactions admin select"
  ON public.payment_transactions FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- 6. Coupon usage currency & idempotency constraint
ALTER TABLE public.coupon_usages ADD COLUMN IF NOT EXISTS currency text DEFAULT 'INR';

-- Clean any historical duplicate redemptions for the same (coupon_id, order_id) before adding unique index
DELETE FROM public.coupon_usages cu
USING public.coupon_usages dup
WHERE cu.coupon_id IS NOT NULL
  AND cu.order_id IS NOT NULL
  AND cu.coupon_id = dup.coupon_id
  AND cu.order_id = dup.order_id
  AND (cu.used_at > dup.used_at OR (cu.used_at = dup.used_at AND cu.id > dup.id));

CREATE UNIQUE INDEX IF NOT EXISTS coupon_usages_coupon_order_uq
  ON public.coupon_usages (coupon_id, order_id);

-- 7. Atomic PayPal capture / webhook confirmation RPC (service_role only)
CREATE OR REPLACE FUNCTION public.confirm_paypal_order_payment(
  p_paypal_order_id text,
  p_paypal_capture_id text,
  p_captured_amount numeric,
  p_captured_currency text,
  p_paypal_payer_id text DEFAULT NULL,
  p_paypal_payer_email text DEFAULT NULL,
  p_fee_amount numeric DEFAULT NULL,
  p_net_amount numeric DEFAULT NULL,
  p_source text DEFAULT 'Capture',
  p_pg_environment text DEFAULT 'SANDBOX',
  p_raw_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := timezone('utc'::text, now());
  v_pp_order_id text := nullif(trim(p_paypal_order_id), '');
  v_pp_capture_id text := nullif(trim(p_paypal_capture_id), '');
  v_currency text := upper(nullif(trim(p_captured_currency), ''));
  v_env text := upper(coalesce(nullif(trim(p_pg_environment), ''), 'SANDBOX'));
  v_source text := coalesce(nullif(trim(p_source), ''), 'Capture');
  v_order public.orders%rowtype;
  v_expected_currency text;
  v_expected_amount numeric;
  v_already_paid boolean := false;
  v_should_send_email boolean := false;
  v_coupon_id uuid;
  v_coupon_usage_id uuid;
  v_resolved_order_number text;
  v_audit_line text;
BEGIN
  IF v_pp_order_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_paypal_order_id');
  END IF;

  IF v_currency IS NULL OR p_captured_amount IS NULL OR p_captured_amount <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_capture_amount');
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE paypal_order_id = v_pp_order_id
     OR cf_order_id = ('PAYPAL_' || v_pp_order_id)
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'order_not_found');
  END IF;

  v_resolved_order_number := coalesce(v_order.order_number, 'ORD-' || upper(substring(v_order.id::text FROM 1 FOR 8)));

  IF v_order.pg_environment IS NOT NULL AND upper(trim(v_order.pg_environment)) <> v_env THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'environment_mismatch',
      'order_id', v_order.id,
      'order_environment', v_order.pg_environment,
      'received_environment', v_env
    );
  END IF;

  v_expected_currency := upper(coalesce(nullif(trim(v_order.settlement_currency), ''), nullif(trim(v_order.currency), '')));
  IF v_expected_currency IS NOT NULL AND v_currency <> v_expected_currency THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'currency_mismatch',
      'order_id', v_order.id,
      'expected_currency', v_expected_currency,
      'captured_currency', v_currency
    );
  END IF;

  IF v_order.settlement_amount IS NOT NULL THEN
    v_expected_amount := v_order.settlement_amount;
  ELSIF v_order.currency IS NOT NULL AND upper(trim(v_order.currency)) = v_currency THEN
    v_expected_amount := v_order.total_amount;
  ELSE
    v_expected_amount := NULL;
  END IF;

  IF v_expected_amount IS NOT NULL AND p_captured_amount < v_expected_amount THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'amount_mismatch',
      'order_id', v_order.id,
      'expected_amount', v_expected_amount,
      'captured_amount', p_captured_amount
    );
  END IF;

  IF v_order.status IN ('paid', 'order_confirmed', 'in_process', 'processing', 'shipped', 'dispatched', 'in_transit', 'delivered') THEN
    v_already_paid := true;
    v_should_send_email := (v_order.confirmation_email_sent_at IS NULL);

    IF v_should_send_email THEN
      UPDATE public.orders
      SET confirmation_email_sent_at = v_now,
          paypal_order_id = coalesce(paypal_order_id, v_pp_order_id),
          paypal_capture_id = coalesce(paypal_capture_id, v_pp_capture_id),
          updated_at = v_now
      WHERE id = v_order.id;
    END IF;
  ELSIF v_order.status IN ('pending_payment', 'payment_pending') THEN
    v_should_send_email := (v_order.confirmation_email_sent_at IS NULL);
    v_audit_line := E'\n\n[PayPal ' || v_source || ' Confirmed] Capture: ' || coalesce(v_pp_capture_id, v_pp_order_id) || ' (' || v_currency || ' ' || p_captured_amount::text || ') at ' || to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');

    UPDATE public.orders
    SET
      status = 'paid',
      payment_method = 'paypal',
      payment_gateway = 'paypal',
      paypal_order_id = coalesce(paypal_order_id, v_pp_order_id),
      paypal_capture_id = coalesce(v_pp_capture_id, paypal_capture_id),
      paypal_payer_id = coalesce(nullif(trim(p_paypal_payer_id), ''), paypal_payer_id),
      paypal_payer_email = coalesce(nullif(trim(p_paypal_payer_email), ''), paypal_payer_email),
      pg_environment = coalesce(pg_environment, v_env),
      payment_status = 'COMPLETED',
      payment_status_reason = NULL,
      cf_order_id = coalesce(cf_order_id, 'PAYPAL_' || v_pp_order_id),
      cf_payment_id = coalesce(v_pp_capture_id, v_pp_order_id, cf_payment_id),
      captured_amount = p_captured_amount,
      captured_currency = v_currency,
      paypal_fee_amount = coalesce(p_fee_amount, paypal_fee_amount),
      paypal_net_amount = coalesce(p_net_amount, paypal_net_amount),
      paid_at = coalesce(paid_at, v_now),
      confirmation_email_sent_at = coalesce(confirmation_email_sent_at, v_now),
      message = CASE
        WHEN coalesce(message, '') LIKE ('%' || coalesce(v_pp_capture_id, v_pp_order_id) || '%') THEN message
        ELSE coalesce(message, '') || v_audit_line
      END,
      updated_at = v_now
    WHERE id = v_order.id;

    IF nullif(trim(v_order.coupon_code), '') IS NOT NULL THEN
      SELECT id
      INTO v_coupon_id
      FROM public.coupons
      WHERE upper(code) = upper(trim(v_order.coupon_code))
      LIMIT 1
      FOR UPDATE;

      IF v_coupon_id IS NOT NULL THEN
        INSERT INTO public.coupon_usages (
          coupon_id,
          order_id,
          order_number,
          user_id,
          buyer_email,
          buyer_phone,
          discount_amount,
          order_total,
          currency
        ) VALUES (
          v_coupon_id,
          v_order.id,
          v_resolved_order_number,
          v_order.user_id,
          lower(nullif(trim(v_order.email), '')),
          nullif(trim(v_order.phone), ''),
          coalesce(v_order.coupon_discount, 0),
          coalesce(v_order.display_amount, v_order.total_amount, 0),
          upper(coalesce(nullif(trim(v_order.display_currency), ''), nullif(trim(v_order.currency), ''), 'INR'))
        )
        ON CONFLICT (coupon_id, order_id) DO NOTHING
        RETURNING id INTO v_coupon_usage_id;

        IF v_coupon_usage_id IS NOT NULL THEN
          UPDATE public.coupons
          SET times_used = coalesce(times_used, 0) + 1,
              updated_at = v_now
          WHERE id = v_coupon_id;
        END IF;
      END IF;
    END IF;
  ELSE
    INSERT INTO public.payment_transactions (
      order_id,
      gateway,
      environment,
      transaction_type,
      paypal_order_id,
      paypal_capture_id,
      amount,
      currency,
      fee_amount,
      net_amount,
      status,
      reason_code,
      raw_payload,
      created_at
    ) VALUES (
      v_order.id,
      'paypal',
      v_env,
      'capture',
      v_pp_order_id,
      v_pp_capture_id,
      p_captured_amount,
      v_currency,
      p_fee_amount,
      p_net_amount,
      'COMPLETED',
      'ORDER_STATUS_' || upper(coalesce(v_order.status, 'UNKNOWN')),
      coalesce(p_raw_payload, '{}'::jsonb),
      v_now
    )
    ON CONFLICT (gateway, paypal_capture_id, status)
    WHERE transaction_type = 'capture' AND paypal_capture_id IS NOT NULL
    DO NOTHING;

    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'invalid_order_status',
      'order_id', v_order.id,
      'order_number', v_resolved_order_number,
      'order_status', v_order.status,
      'should_send_email', false
    );
  END IF;

  INSERT INTO public.payment_transactions (
    order_id,
    gateway,
    environment,
    transaction_type,
    paypal_order_id,
    paypal_capture_id,
    amount,
    currency,
    fee_amount,
    net_amount,
    status,
    raw_payload,
    created_at
  ) VALUES (
    v_order.id,
    'paypal',
    v_env,
    'capture',
    v_pp_order_id,
    v_pp_capture_id,
    p_captured_amount,
    v_currency,
    p_fee_amount,
    p_net_amount,
    'COMPLETED',
    coalesce(p_raw_payload, '{}'::jsonb),
    v_now
  )
  ON CONFLICT (gateway, paypal_capture_id, status)
  WHERE transaction_type = 'capture' AND paypal_capture_id IS NOT NULL
  DO NOTHING;

  RETURN jsonb_build_object(
    'ok', true,
    'already_paid', v_already_paid,
    'should_send_email', v_should_send_email,
    'order_id', v_order.id,
    'order_number', v_resolved_order_number,
    'status', CASE WHEN v_already_paid THEN v_order.status ELSE 'paid' END,
    'payment_status', 'COMPLETED',
    'paypal_order_id', v_pp_order_id,
    'paypal_capture_id', v_pp_capture_id,
    'settlement_currency', v_currency,
    'settlement_amount', p_captured_amount,
    'display_currency', upper(coalesce(nullif(trim(v_order.display_currency), ''), nullif(trim(v_order.currency), ''), v_currency)),
    'display_amount', coalesce(v_order.display_amount, v_order.total_amount, p_captured_amount)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_paypal_order_payment(text, text, numeric, text, text, text, numeric, numeric, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_paypal_order_payment(text, text, numeric, text, text, text, numeric, numeric, text, text, jsonb) TO service_role;
