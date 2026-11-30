-- ==============================================================================
-- Weave365 International Multi-Partner Shipping Rates Migration
-- Safe & idempotent: can be executed multiple times in Supabase SQL Editor.
-- Creates normalized shipping partner/zone/country/slab tables, extends orders &
-- api_orders, updates get_order_tracking RPC, adds atomic save RPC, and seeds
-- initial Aramex (Zones 1-13) + Partner 2 rate matrices without overwriting edits.
-- ==============================================================================

create extension if not exists pgcrypto;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------------------------
-- 1. Normalized International Shipping Tables
-- ------------------------------------------------------------------------------

create table if not exists public.shipping_partners (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  transit_estimate text not null default '5-7 Business Days',
  markup_percent numeric(8, 2) not null default 0,
  enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.shipping_partner_zones (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.shipping_partners(id) on delete cascade,
  zone_key text not null,
  zone_label text,
  extra_per_kg_inr numeric(10, 2) not null default 0 check (extra_per_kg_inr >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (partner_id, zone_key)
);

create table if not exists public.shipping_zone_countries (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.shipping_partners(id) on delete cascade,
  zone_id uuid not null references public.shipping_partner_zones(id) on delete cascade,
  country_code text not null check (
    country_code = upper(country_code)
    and length(country_code) = 2
    and country_code <> 'IN'
  ),
  country_name text not null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  unique (partner_id, country_code)
);

create table if not exists public.shipping_rate_slabs (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.shipping_partners(id) on delete cascade,
  zone_id uuid not null references public.shipping_partner_zones(id) on delete cascade,
  weight_kg numeric(8, 3) not null check (weight_kg > 0),
  rate_inr numeric(10, 2) not null default 0 check (rate_inr >= 0),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (zone_id, weight_kg)
);

-- Foreign-key & query performance indexes
create index if not exists shipping_partners_enabled_sort_idx
  on public.shipping_partners (enabled, sort_order);

create index if not exists shipping_partner_zones_partner_sort_idx
  on public.shipping_partner_zones (partner_id, sort_order);

create index if not exists shipping_zone_countries_zone_id_idx
  on public.shipping_zone_countries (zone_id);

create index if not exists shipping_zone_countries_country_code_idx
  on public.shipping_zone_countries (country_code);

create index if not exists shipping_rate_slabs_partner_weight_idx
  on public.shipping_rate_slabs (partner_id, weight_kg);

-- Updated_at triggers
drop trigger if exists touch_shipping_partners_updated_at on public.shipping_partners;
create trigger touch_shipping_partners_updated_at
  before update on public.shipping_partners
  for each row execute function public.touch_updated_at();

drop trigger if exists touch_shipping_partner_zones_updated_at on public.shipping_partner_zones;
create trigger touch_shipping_partner_zones_updated_at
  before update on public.shipping_partner_zones
  for each row execute function public.touch_updated_at();

drop trigger if exists touch_shipping_rate_slabs_updated_at on public.shipping_rate_slabs;
create trigger touch_shipping_rate_slabs_updated_at
  before update on public.shipping_rate_slabs
  for each row execute function public.touch_updated_at();

-- Row Level Security (public read of shipping tariffs; admin-only writes)
alter table public.shipping_partners enable row level security;
alter table public.shipping_partner_zones enable row level security;
alter table public.shipping_zone_countries enable row level security;
alter table public.shipping_rate_slabs enable row level security;

drop policy if exists "shipping_partners public read" on public.shipping_partners;
create policy "shipping_partners public read"
  on public.shipping_partners for select
  to anon, authenticated
  using (true);

drop policy if exists "shipping_partners admin insert" on public.shipping_partners;
create policy "shipping_partners admin insert"
  on public.shipping_partners for insert
  to authenticated
  with check ((select public.is_admin()));

drop policy if exists "shipping_partners admin update" on public.shipping_partners;
create policy "shipping_partners admin update"
  on public.shipping_partners for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "shipping_partners admin delete" on public.shipping_partners;
create policy "shipping_partners admin delete"
  on public.shipping_partners for delete
  to authenticated
  using ((select public.is_admin()));

drop policy if exists "shipping_partner_zones public read" on public.shipping_partner_zones;
create policy "shipping_partner_zones public read"
  on public.shipping_partner_zones for select
  to anon, authenticated
  using (true);

drop policy if exists "shipping_partner_zones admin insert" on public.shipping_partner_zones;
create policy "shipping_partner_zones admin insert"
  on public.shipping_partner_zones for insert
  to authenticated
  with check ((select public.is_admin()));

drop policy if exists "shipping_partner_zones admin update" on public.shipping_partner_zones;
create policy "shipping_partner_zones admin update"
  on public.shipping_partner_zones for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "shipping_partner_zones admin delete" on public.shipping_partner_zones;
create policy "shipping_partner_zones admin delete"
  on public.shipping_partner_zones for delete
  to authenticated
  using ((select public.is_admin()));

drop policy if exists "shipping_zone_countries public read" on public.shipping_zone_countries;
create policy "shipping_zone_countries public read"
  on public.shipping_zone_countries for select
  to anon, authenticated
  using (true);

drop policy if exists "shipping_zone_countries admin insert" on public.shipping_zone_countries;
create policy "shipping_zone_countries admin insert"
  on public.shipping_zone_countries for insert
  to authenticated
  with check ((select public.is_admin()));

drop policy if exists "shipping_zone_countries admin update" on public.shipping_zone_countries;
create policy "shipping_zone_countries admin update"
  on public.shipping_zone_countries for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "shipping_zone_countries admin delete" on public.shipping_zone_countries;
create policy "shipping_zone_countries admin delete"
  on public.shipping_zone_countries for delete
  to authenticated
  using ((select public.is_admin()));

drop policy if exists "shipping_rate_slabs public read" on public.shipping_rate_slabs;
create policy "shipping_rate_slabs public read"
  on public.shipping_rate_slabs for select
  to anon, authenticated
  using (true);

drop policy if exists "shipping_rate_slabs admin insert" on public.shipping_rate_slabs;
create policy "shipping_rate_slabs admin insert"
  on public.shipping_rate_slabs for insert
  to authenticated
  with check ((select public.is_admin()));

drop policy if exists "shipping_rate_slabs admin update" on public.shipping_rate_slabs;
create policy "shipping_rate_slabs admin update"
  on public.shipping_rate_slabs for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "shipping_rate_slabs admin delete" on public.shipping_rate_slabs;
create policy "shipping_rate_slabs admin delete"
  on public.shipping_rate_slabs for delete
  to authenticated
  using ((select public.is_admin()));

-- ------------------------------------------------------------------------------
-- 2. Extend public.orders & public.api_orders Idempotently
-- ------------------------------------------------------------------------------

alter table public.orders add column if not exists shipping_partner text;
alter table public.orders add column if not exists shipping_zone text;
alter table public.orders add column if not exists billed_weight_kg numeric(8, 2) default 0;
alter table public.orders add column if not exists shipping_notes text;

create index if not exists orders_shipping_partner_idx
  on public.orders (shipping_partner)
  where shipping_partner is not null;

alter table public.api_orders add column if not exists shipping_partner text;
alter table public.api_orders add column if not exists shipping_zone text;

create index if not exists api_orders_shipping_partner_idx
  on public.api_orders (shipping_partner)
  where shipping_partner is not null;

-- ------------------------------------------------------------------------------
-- 3. Update get_order_tracking(uuid) to include partner, zone, billed_weight_kg
-- ------------------------------------------------------------------------------

drop function if exists public.get_order_tracking(uuid);
create or replace function public.get_order_tracking(order_id uuid)
returns table (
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
  shipping_partner text,
  shipping_zone text,
  billed_weight_kg numeric(8, 2),
  shipping_notes text,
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
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  select
    o.id,
    coalesce(o.order_number, 'ORD-' || substring(o.id::text from 1 for 8)) as order_number,
    coalesce(o.status, f.status) as status,
    o.payment_method,
    coalesce(o.payment_gateway, o.payment_method) as payment_gateway,
    coalesce(nullif(trim(o.paypal_order_id), ''), case when o.cf_order_id like 'PAYPAL_%' then substring(o.cf_order_id from 8) else null end) as paypal_order_id,
    o.payment_status,
    coalesce(o.refunded_amount, 0) as refunded_amount,
    o.shipping_speed,
    coalesce(o.shipping_amount, 0) as shipping_amount,
    o.shipping_partner,
    o.shipping_zone,
    coalesce(o.billed_weight_kg, 0) as billed_weight_kg,
    o.shipping_notes,
    coalesce(nullif(upper(trim(o.country_code)), ''), nullif(upper(trim(a.country_code)), ''), 'IN') as country_code,
    coalesce(nullif(trim(o.country_name), ''), nullif(trim(a.country), ''), 'India') as country_name,
    coalesce(nullif(upper(trim(o.currency)), ''), nullif(upper(trim(o.display_currency)), ''), 'INR') as currency,
    coalesce(nullif(upper(trim(o.display_currency)), ''), nullif(upper(trim(o.currency)), ''), 'INR') as display_currency,
    coalesce(o.display_amount, o.total_amount) as display_amount,
    coalesce(nullif(upper(trim(o.settlement_currency)), ''), nullif(upper(trim(o.currency)), ''), 'INR') as settlement_currency,
    coalesce(o.settlement_amount, o.total_amount) as settlement_amount,
    coalesce(f.tracking_carrier, o.tracking_carrier) as tracking_carrier,
    coalesce(f.tracking_number, o.tracking_number) as tracking_number,
    coalesce(f.tracking_message, o.tracking_message) as tracking_message,
    f.dispatched_at,
    f.delivered_at,
    case
      when a.id is not null then
        to_jsonb(a.*) || jsonb_build_object(
          'country',
          case
            when a.country = 'India' and coalesce(nullif(upper(trim(o.country_code)), ''), 'IN') <> 'IN'
              then coalesce(nullif(trim(o.country_name), ''), a.country)
            else a.country
          end,
          'country_code',
          coalesce(nullif(upper(trim(a.country_code)), ''), nullif(upper(trim(o.country_code)), ''), 'IN')
        )
      else null
    end as recipient,
    to_jsonb(s.*) as sender,
    coalesce(
      (
        select jsonb_agg(to_jsonb(it.*))
        from public.order_items it
        where it.order_id = o.id
      ),
      o.items,
      '[]'::jsonb
    ) as items,
    coalesce(a.recipient_name, o.buyer_name) as buyer_name,
    coalesce(a.phone, o.phone) as phone,
    coalesce(a.email, o.email) as email,
    o.message,
    o.is_dropship,
    coalesce(s.sender_name, o.dropship_sender_name) as dropship_sender_name,
    coalesce(s.sender_phone, o.dropship_sender_phone) as dropship_sender_phone,
    coalesce(s.sender_address, o.dropship_sender_address) as dropship_sender_address,
    coalesce(s.sender_city, o.dropship_sender_city) as dropship_sender_city,
    coalesce(s.sender_state, o.dropship_sender_state) as dropship_sender_state,
    coalesce(s.sender_pincode, o.dropship_sender_pincode) as dropship_sender_pincode,
    coalesce(a.recipient_name, o.dropship_recipient_name) as dropship_recipient_name,
    coalesce(a.phone, o.dropship_recipient_phone) as dropship_recipient_phone,
    coalesce(a.address_line1, o.dropship_recipient_address) as dropship_recipient_address,
    coalesce(a.city, o.dropship_recipient_city) as dropship_recipient_city,
    coalesce(a.state, o.dropship_recipient_state) as dropship_recipient_state,
    coalesce(a.pincode, o.dropship_recipient_pincode) as dropship_recipient_pincode,
    coalesce(s.packing_preference, o.dropship_packing_preference) as dropship_packing_preference,
    o.total_amount,
    o.created_at,
    o.updated_at
  from public.orders o
  left join public.order_delivery_addresses a on a.order_id = o.id
  left join public.order_dropship_senders s on s.order_id = o.id
  left join lateral (
    select ful.*
    from public.order_fulfillments ful
    where ful.order_id = o.id
    order by ful.created_at desc
    limit 1
  ) f on true
  where o.id = get_order_tracking.order_id;
end;
$$;

grant execute on function public.get_order_tracking(uuid) to anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. Atomic Transactional Save RPC for Admin Shipping Rates Matrix
-- ------------------------------------------------------------------------------

create or replace function public.save_international_shipping_rates(
  p_partners jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := timezone('utc'::text, now());
  v_partner jsonb;
  v_zone jsonb;
  v_country jsonb;
  v_rate_entry record;
  v_partner_id uuid;
  v_zone_id uuid;
  v_partner_slug text;
  v_zone_key text;
  v_country_code text;
  v_partner_slugs text[] := '{}';
  v_zone_keys text[];
  v_slab_weights numeric[];
  v_p_idx integer := 0;
  v_z_idx integer := 0;
begin
  if p_partners is null or jsonb_typeof(p_partners) <> 'array' then
    raise exception 'INVALID_PAYLOAD: p_partners must be a JSON array';
  end if;

  -- Collect incoming partner slugs so removed partners are pruned cleanly
  for v_partner in select value from jsonb_array_elements(p_partners)
  loop
    v_partner_slug := lower(trim(coalesce(v_partner->>'slug', '')));
    if v_partner_slug = '' then
      raise exception 'INVALID_PARTNER_SLUG: Every partner must include a non-empty slug';
    end if;
    v_partner_slugs := array_append(v_partner_slugs, v_partner_slug);
  end loop;

  if array_length(v_partner_slugs, 1) is null then
    delete from public.shipping_partners;
    return jsonb_build_object('ok', true, 'partner_count', 0, 'updated_at', v_now);
  end if;

  delete from public.shipping_partners
  where not (slug = any(v_partner_slugs));

  for v_partner in select value from jsonb_array_elements(p_partners)
  loop
    v_p_idx := v_p_idx + 1;
    v_partner_slug := lower(trim(v_partner->>'slug'));

    insert into public.shipping_partners (
      slug,
      name,
      transit_estimate,
      markup_percent,
      enabled,
      sort_order,
      updated_at
    ) values (
      v_partner_slug,
      trim(coalesce(nullif(v_partner->>'name', ''), v_partner_slug)),
      coalesce(nullif(trim(coalesce(v_partner->>'transitEstimate', v_partner->>'transit_estimate')), ''), '5-7 Business Days'),
      coalesce((coalesce(v_partner->>'markupPercent', v_partner->>'markup_percent'))::numeric, 0),
      coalesce((v_partner->>'enabled')::boolean, true),
      coalesce((coalesce(v_partner->>'sortOrder', v_partner->>'sort_order'))::integer, v_p_idx),
      v_now
    )
    on conflict (slug) do update set
      name = excluded.name,
      transit_estimate = excluded.transit_estimate,
      markup_percent = excluded.markup_percent,
      enabled = excluded.enabled,
      sort_order = excluded.sort_order,
      updated_at = v_now
    returning id into v_partner_id;

    -- Clear all country mappings for this partner upfront to prevent transient
    -- unique(partner_id, country_code) conflicts when moving a country between zones
    delete from public.shipping_zone_countries
    where partner_id = v_partner_id;

    v_zone_keys := '{}';
    for v_zone in select value from jsonb_array_elements(coalesce(v_partner->'zones', '[]'::jsonb))
    loop
      v_zone_key := trim(coalesce(v_zone->>'zoneKey', v_zone->>'zone_key', ''));
      if v_zone_key <> '' then
        v_zone_keys := array_append(v_zone_keys, v_zone_key);
      end if;
    end loop;

    if array_length(v_zone_keys, 1) is null then
      delete from public.shipping_partner_zones where partner_id = v_partner_id;
    else
      delete from public.shipping_partner_zones
      where partner_id = v_partner_id
        and not (zone_key = any(v_zone_keys));
    end if;

    v_z_idx := 0;
    for v_zone in select value from jsonb_array_elements(coalesce(v_partner->'zones', '[]'::jsonb))
    loop
      v_z_idx := v_z_idx + 1;
      v_zone_key := trim(coalesce(v_zone->>'zoneKey', v_zone->>'zone_key', 'Zone ' || v_z_idx));

      insert into public.shipping_partner_zones (
        partner_id,
        zone_key,
        zone_label,
        extra_per_kg_inr,
        sort_order,
        updated_at
      ) values (
        v_partner_id,
        v_zone_key,
        coalesce(nullif(trim(coalesce(v_zone->>'zoneLabel', v_zone->>'zone_label')), ''), v_zone_key),
        greatest(0, coalesce((coalesce(v_zone->>'extraPerKgInr', v_zone->>'extra_per_kg_inr'))::numeric, 0)),
        coalesce((coalesce(v_zone->>'sortOrder', v_zone->>'sort_order'))::integer, v_z_idx),
        v_now
      )
      on conflict (partner_id, zone_key) do update set
        zone_label = excluded.zone_label,
        extra_per_kg_inr = excluded.extra_per_kg_inr,
        sort_order = excluded.sort_order,
        updated_at = v_now
      returning id into v_zone_id;

      -- Insert zone countries
      for v_country in select value from jsonb_array_elements(coalesce(v_zone->'countries', '[]'::jsonb))
      loop
        v_country_code := upper(trim(coalesce(v_country->>'code', v_country->>'country_code', '')));
        if v_country_code <> '' and length(v_country_code) = 2 and v_country_code <> 'IN' then
          insert into public.shipping_zone_countries (
            partner_id,
            zone_id,
            country_code,
            country_name
          ) values (
            v_partner_id,
            v_zone_id,
            v_country_code,
            coalesce(nullif(trim(coalesce(v_country->>'name', v_country->>'country_name')), ''), v_country_code)
          );
        end if;
      end loop;

      -- Upsert rate slabs for this zone
      v_slab_weights := '{}';
      if jsonb_typeof(v_zone->'rates') = 'object' then
        for v_rate_entry in select key, value from jsonb_each_text(v_zone->'rates')
        loop
          if (v_rate_entry.key)::numeric > 0 then
            v_slab_weights := array_append(v_slab_weights, round((v_rate_entry.key)::numeric, 3));
            insert into public.shipping_rate_slabs (
              partner_id,
              zone_id,
              weight_kg,
              rate_inr,
              updated_at
            ) values (
              v_partner_id,
              v_zone_id,
              round((v_rate_entry.key)::numeric, 3),
              greatest(0, coalesce(nullif(trim(v_rate_entry.value), '')::numeric, 0)),
              v_now
            )
            on conflict (zone_id, weight_kg) do update set
              partner_id = excluded.partner_id,
              rate_inr = excluded.rate_inr,
              updated_at = v_now;
          end if;
        end loop;
      end if;

      if array_length(v_slab_weights, 1) is null then
        delete from public.shipping_rate_slabs where zone_id = v_zone_id;
      else
        delete from public.shipping_rate_slabs
        where zone_id = v_zone_id
          and not (weight_kg = any(v_slab_weights));
      end if;
    end loop;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'partner_count', v_p_idx,
    'updated_at', v_now
  );
end;
$$;

revoke all on function public.save_international_shipping_rates(jsonb) from public, anon, authenticated;
grant execute on function public.save_international_shipping_rates(jsonb) to service_role;

-- ------------------------------------------------------------------------------
-- 5. Initial Seed Data (Idempotent — only seeds if shipping_partners is empty)
-- ------------------------------------------------------------------------------

do $$
declare
  v_aramex_id uuid;
  v_partner2_id uuid;
  v_zone_id uuid;
  v_z1_id uuid;
  v_w numeric;
  v_weights numeric[] := array[0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
  v_z1_rates numeric[] := array[1100, 1320, 1580, 1820, 2080, 2360, 2620, 2860, 3120, 3320];
  v_idx integer;
  v_p2_idx integer;
begin
  if not exists (select 1 from public.shipping_partners limit 1) then
    -- Partner 1: Aramex
    insert into public.shipping_partners (slug, name, transit_estimate, markup_percent, enabled, sort_order)
    values ('aramex', 'Aramex', '5-7 Business Days', 0, true, 1)
    returning id into v_aramex_id;

    -- Zone 1: BD, LK, AE (Populated rates)
    insert into public.shipping_partner_zones (partner_id, zone_key, zone_label, extra_per_kg_inr, sort_order)
    values (v_aramex_id, 'Zone 1', 'Zone 1', 0, 1)
    returning id into v_z1_id;

    insert into public.shipping_zone_countries (partner_id, zone_id, country_code, country_name) values
      (v_aramex_id, v_z1_id, 'BD', 'Bangladesh'),
      (v_aramex_id, v_z1_id, 'LK', 'Sri Lanka'),
      (v_aramex_id, v_z1_id, 'AE', 'UAE');

    for v_idx in 1..array_length(v_weights, 1) loop
      insert into public.shipping_rate_slabs (partner_id, zone_id, weight_kg, rate_inr)
      values (v_aramex_id, v_z1_id, v_weights[v_idx], v_z1_rates[v_idx]);
    end loop;

    -- Zone 2: MY, SG
    insert into public.shipping_partner_zones (partner_id, zone_key, zone_label, extra_per_kg_inr, sort_order)
    values (v_aramex_id, 'Zone 2', 'Zone 2', 0, 2)
    returning id into v_zone_id;
    insert into public.shipping_zone_countries (partner_id, zone_id, country_code, country_name) values
      (v_aramex_id, v_zone_id, 'MY', 'Malaysia'),
      (v_aramex_id, v_zone_id, 'SG', 'Singapore');
    foreach v_w in array v_weights loop
      insert into public.shipping_rate_slabs (partner_id, zone_id, weight_kg, rate_inr) values (v_aramex_id, v_zone_id, v_w, 0);
    end loop;

    -- Zone 3: NP
    insert into public.shipping_partner_zones (partner_id, zone_key, zone_label, extra_per_kg_inr, sort_order)
    values (v_aramex_id, 'Zone 3', 'Zone 3', 0, 3)
    returning id into v_zone_id;
    insert into public.shipping_zone_countries (partner_id, zone_id, country_code, country_name) values
      (v_aramex_id, v_zone_id, 'NP', 'Nepal');
    foreach v_w in array v_weights loop
      insert into public.shipping_rate_slabs (partner_id, zone_id, weight_kg, rate_inr) values (v_aramex_id, v_zone_id, v_w, 0);
    end loop;

    -- Zone 4: BH, KW, OM, QA, SA
    insert into public.shipping_partner_zones (partner_id, zone_key, zone_label, extra_per_kg_inr, sort_order)
    values (v_aramex_id, 'Zone 4', 'Zone 4', 0, 4)
    returning id into v_zone_id;
    insert into public.shipping_zone_countries (partner_id, zone_id, country_code, country_name) values
      (v_aramex_id, v_zone_id, 'BH', 'Bahrain'),
      (v_aramex_id, v_zone_id, 'KW', 'Kuwait'),
      (v_aramex_id, v_zone_id, 'OM', 'Oman'),
      (v_aramex_id, v_zone_id, 'QA', 'Qatar'),
      (v_aramex_id, v_zone_id, 'SA', 'Saudi Arabia');
    foreach v_w in array v_weights loop
      insert into public.shipping_rate_slabs (partner_id, zone_id, weight_kg, rate_inr) values (v_aramex_id, v_zone_id, v_w, 0);
    end loop;

    -- Zone 6: AU
    insert into public.shipping_partner_zones (partner_id, zone_key, zone_label, extra_per_kg_inr, sort_order)
    values (v_aramex_id, 'Zone 6', 'Zone 6', 0, 5)
    returning id into v_zone_id;
    insert into public.shipping_zone_countries (partner_id, zone_id, country_code, country_name) values
      (v_aramex_id, v_zone_id, 'AU', 'Australia');
    foreach v_w in array v_weights loop
      insert into public.shipping_rate_slabs (partner_id, zone_id, weight_kg, rate_inr) values (v_aramex_id, v_zone_id, v_w, 0);
    end loop;

    -- Zone 7: FR, DE, SE, CH, GB
    insert into public.shipping_partner_zones (partner_id, zone_key, zone_label, extra_per_kg_inr, sort_order)
    values (v_aramex_id, 'Zone 7', 'Zone 7', 0, 6)
    returning id into v_zone_id;
    insert into public.shipping_zone_countries (partner_id, zone_id, country_code, country_name) values
      (v_aramex_id, v_zone_id, 'FR', 'France'),
      (v_aramex_id, v_zone_id, 'DE', 'Germany'),
      (v_aramex_id, v_zone_id, 'SE', 'Sweden'),
      (v_aramex_id, v_zone_id, 'CH', 'Switzerland'),
      (v_aramex_id, v_zone_id, 'GB', 'United Kingdom');
    foreach v_w in array v_weights loop
      insert into public.shipping_rate_slabs (partner_id, zone_id, weight_kg, rate_inr) values (v_aramex_id, v_zone_id, v_w, 0);
    end loop;

    -- Zone 11: NZ
    insert into public.shipping_partner_zones (partner_id, zone_key, zone_label, extra_per_kg_inr, sort_order)
    values (v_aramex_id, 'Zone 11', 'Zone 11', 0, 7)
    returning id into v_zone_id;
    insert into public.shipping_zone_countries (partner_id, zone_id, country_code, country_name) values
      (v_aramex_id, v_zone_id, 'NZ', 'New Zealand');
    foreach v_w in array v_weights loop
      insert into public.shipping_rate_slabs (partner_id, zone_id, weight_kg, rate_inr) values (v_aramex_id, v_zone_id, v_w, 0);
    end loop;

    -- Zone 12: US, CA
    insert into public.shipping_partner_zones (partner_id, zone_key, zone_label, extra_per_kg_inr, sort_order)
    values (v_aramex_id, 'Zone 12', 'Zone 12', 0, 8)
    returning id into v_zone_id;
    insert into public.shipping_zone_countries (partner_id, zone_id, country_code, country_name) values
      (v_aramex_id, v_zone_id, 'US', 'USA'),
      (v_aramex_id, v_zone_id, 'CA', 'Canada');
    foreach v_w in array v_weights loop
      insert into public.shipping_rate_slabs (partner_id, zone_id, weight_kg, rate_inr) values (v_aramex_id, v_zone_id, v_w, 0);
    end loop;

    -- Zone 13: MU, ZA
    insert into public.shipping_partner_zones (partner_id, zone_key, zone_label, extra_per_kg_inr, sort_order)
    values (v_aramex_id, 'Zone 13', 'Zone 13', 0, 9)
    returning id into v_zone_id;
    insert into public.shipping_zone_countries (partner_id, zone_id, country_code, country_name) values
      (v_aramex_id, v_zone_id, 'MU', 'Mauritius'),
      (v_aramex_id, v_zone_id, 'ZA', 'South Africa');
    foreach v_w in array v_weights loop
      insert into public.shipping_rate_slabs (partner_id, zone_id, weight_kg, rate_inr) values (v_aramex_id, v_zone_id, v_w, 0);
    end loop;

    -- Partner 2: Customizable second logistics partner
    insert into public.shipping_partners (slug, name, transit_estimate, markup_percent, enabled, sort_order)
    values ('partner-2', 'Partner 2', '4-6 Business Days', 0, true, 2)
    returning id into v_partner2_id;

    for v_p2_idx in 1..5 loop
      insert into public.shipping_partner_zones (partner_id, zone_key, zone_label, extra_per_kg_inr, sort_order)
      values (v_partner2_id, 'Zone ' || v_p2_idx, 'Zone ' || v_p2_idx, 0, v_p2_idx)
      returning id into v_zone_id;
      foreach v_w in array v_weights loop
        insert into public.shipping_rate_slabs (partner_id, zone_id, weight_kg, rate_inr) values (v_partner2_id, v_zone_id, v_w, 0);
      end loop;
    end loop;
  end if;
end $$;

-- Seed sheet_data JSON backup row idempotently from current tables (if not already stored)
insert into public.sheet_data (id, csv_data, updated_at)
select
  'international_shipping_rates',
  coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'slug', p.slug,
        'name', p.name,
        'transitEstimate', p.transit_estimate,
        'markupPercent', p.markup_percent,
        'enabled', p.enabled,
        'sortOrder', p.sort_order,
        'zones', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', z.id,
              'zoneKey', z.zone_key,
              'zoneLabel', z.zone_label,
              'extraPerKgInr', z.extra_per_kg_inr,
              'sortOrder', z.sort_order,
              'countries', coalesce((
                select jsonb_agg(
                  jsonb_build_object('code', c.country_code, 'name', c.country_name)
                  order by c.country_code
                )
                from public.shipping_zone_countries c
                where c.zone_id = z.id
              ), '[]'::jsonb),
              'rates', coalesce((
                select jsonb_object_agg(
                  trim(trailing '.' from trim(trailing '0' from to_char(s.weight_kg, 'FM999990.999'))),
                  s.rate_inr
                )
                from public.shipping_rate_slabs s
                where s.zone_id = z.id
              ), '{}'::jsonb)
            )
            order by z.sort_order
          )
          from public.shipping_partner_zones z
          where z.partner_id = p.id
        ), '[]'::jsonb)
      )
      order by p.sort_order
    )::text
    from public.shipping_partners p
  ), '[]'),
  now()
on conflict (id) do nothing;
