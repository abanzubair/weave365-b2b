-- 1. Deduplicate api_subscription_payments (keep earliest row per gateway_order_id)
DELETE FROM public.api_subscription_payments
WHERE id IN (
  SELECT id FROM (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY gateway_order_id ORDER BY created_at ASC, id ASC) AS rn
    FROM public.api_subscription_payments
    WHERE gateway_order_id IS NOT NULL
  ) dups
  WHERE rn > 1
);

-- 2. Enforce uniqueness on gateway_order_id to prevent race-condition duplicates
CREATE UNIQUE INDEX IF NOT EXISTS api_sub_payments_gateway_order_uq
  ON public.api_subscription_payments (gateway_order_id)
  WHERE gateway_order_id IS NOT NULL;

-- 3. Backfill missing paid api_keys subscriptions into api_subscription_payments
INSERT INTO public.api_subscription_payments (
  api_key_id,
  user_id,
  plan,
  amount,
  currency,
  payment_gateway,
  gateway_order_id,
  gateway_payment_id,
  status,
  billing_cycle_days,
  orders_enabled,
  allowed_endpoints,
  period_start,
  period_end,
  created_at
)
SELECT
  ak.id,
  ak.user_id,
  CASE WHEN ak.subscription_plan = 'pro' THEN 'pro' ELSE 'growth' END,
  ak.subscription_amount::numeric,
  'INR',
  COALESCE(ak.payment_gateway, CASE WHEN ak.last_payment_id LIKE 'CF_%' THEN 'cashfree' ELSE 'phonepe' END),
  ak.last_payment_id,
  'backfill_from_api_keys',
  'completed',
  CASE WHEN ak.subscription_amount::numeric > 500 THEN 90 ELSE 30 END,
  COALESCE(ak.orders_enabled, ak.subscription_plan = 'pro'),
  COALESCE(ak.allowed_endpoints, '["catalog","stock","product"]'::jsonb),
  COALESCE(ak.subscription_started_at, ak.created_at),
  ak.subscription_expires_at,
  COALESCE(ak.subscription_started_at, ak.created_at)
FROM public.api_keys ak
WHERE ak.subscription_status = 'active'
  AND ak.subscription_amount IS NOT NULL
  AND ak.last_payment_id IS NOT NULL
  AND ak.last_payment_id NOT LIKE 'pending:%'
  AND NOT EXISTS (
    SELECT 1 FROM public.api_subscription_payments asp
    WHERE asp.gateway_order_id = ak.last_payment_id
  )
ON CONFLICT (gateway_order_id) WHERE gateway_order_id IS NOT NULL DO NOTHING;

-- 4. Expire overdue paid/non-sandbox API keys still marked active
UPDATE public.api_keys
SET subscription_status = 'expired',
    is_active = false,
    updated_at = NOW()
WHERE subscription_status = 'active'
  AND tier <> 'free'
  AND subscription_expires_at IS NOT NULL
  AND subscription_expires_at < NOW();

-- 5a. Backfill orders.total_amount where NULL from message Total or order_items sum
UPDATE public.orders o
SET total_amount = COALESCE(
  NULLIF(REPLACE((regexp_match(o.message, 'Total:\s*₹([0-9,]+(?:\.[0-9]+)?)'))[1], ',', ''), '')::numeric,
  (SELECT SUM(oi.total_price) FROM public.order_items oi WHERE oi.order_id = o.id)
)
WHERE o.total_amount IS NULL;

-- 5b. Backfill INR currency/settlement columns and payment_gateway where NULL
UPDATE public.orders
SET payment_gateway = COALESCE(payment_gateway, payment_method),
    display_currency = COALESCE(display_currency, 'INR'),
    settlement_currency = COALESCE(settlement_currency, 'INR'),
    fx_rate_inr_to_settlement = COALESCE(fx_rate_inr_to_settlement, 1.00000000),
    display_amount = COALESCE(display_amount, total_amount),
    settlement_amount = COALESCE(settlement_amount, total_amount),
    base_inr_total = COALESCE(base_inr_total, total_amount)
WHERE COALESCE(currency, 'INR') = 'INR'
  AND (
    payment_gateway IS NULL
    OR display_currency IS NULL
    OR settlement_currency IS NULL
    OR fx_rate_inr_to_settlement IS NULL
    OR display_amount IS NULL
    OR settlement_amount IS NULL
    OR base_inr_total IS NULL
  );

-- 5c. Backfill payment_status, captured_amount, captured_currency, paid_at on paid/delivered orders
UPDATE public.orders
SET payment_status = 'COMPLETED',
    payment_status_reason = NULL,
    captured_amount = COALESCE(captured_amount, total_amount),
    captured_currency = COALESCE(captured_currency, COALESCE(currency, 'INR')),
    paid_at = COALESCE(
      paid_at,
      NULLIF((regexp_match(message, '\[Webhook Confirmed\][^\n]*at\s+([0-9T:\.\-\+Z]+)'))[1], '')::timestamptz,
      confirmation_email_sent_at,
      NULLIF((regexp_match(message, '\[Buyer Confirmation Sent\]:\s*([0-9T:\.\-\+Z]+)'))[1], '')::timestamptz,
      created_at
    )
WHERE status IN ('paid', 'delivered')
  AND (payment_status IS DISTINCT FROM 'COMPLETED' OR paid_at IS NULL OR captured_amount IS NULL);

-- 5d. Backfill payment_status on cancelled orders where NULL
UPDATE public.orders
SET payment_status = 'CANCELLED'
WHERE status = 'cancelled'
  AND payment_status IS NULL;

-- 6. Backfill api_orders wholesale_subtotal_inr and total_wholesale_inr from items JSONB
WITH calc AS (
  SELECT
    ao.id,
    ROUND(COALESCE(SUM(COALESCE((elem->>'wholesale_price')::numeric, 0) * COALESCE((elem->>'quantity')::int, 1)), 0), 2) AS wholesale_sum
  FROM public.api_orders ao,
       LATERAL jsonb_array_elements(ao.items) AS elem
  WHERE (ao.wholesale_subtotal_inr IS NULL OR ao.wholesale_subtotal_inr = 0)
     OR (ao.total_wholesale_inr IS NULL OR ao.total_wholesale_inr = 0)
  GROUP BY ao.id
)
UPDATE public.api_orders ao
SET wholesale_subtotal_inr = CASE WHEN COALESCE(ao.wholesale_subtotal_inr, 0) = 0 THEN c.wholesale_sum ELSE ao.wholesale_subtotal_inr END,
    total_wholesale_inr = CASE
      WHEN COALESCE(ao.total_wholesale_inr, 0) = 0
      THEN (CASE WHEN COALESCE(ao.wholesale_subtotal_inr, 0) = 0 THEN c.wholesale_sum ELSE ao.wholesale_subtotal_inr END) + COALESCE(ao.shipping_fee_inr, 0)
      ELSE ao.total_wholesale_inr
    END
FROM calc c
WHERE ao.id = c.id
  AND c.wholesale_sum > 0;
