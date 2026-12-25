-- Local record of live migration `rename_supplier_account_type_to_vendor`
-- Already applied to Supabase project `kvnwribvwaqgpvpmvqwr`.
--
-- Scope:
-- 1. Updates public.apply_profile_defaults() so vendor profiles emit
--    user_type = 'vendor' and normalize generic/legacy buyer_subtype values
--    ('', 'Supplier', 'supplier', 'Vendor', 'vendor', 'Vendor Partner',
--    'vendor partner') to 'Vendor', while still recognizing legacy 'supplier'
--    inputs in classification.
-- 2. Backfills public.profiles account-type fields from 'supplier'/'Supplier'
--    to 'vendor'/'Vendor'.
-- 3. Backfills auth.users.raw_user_meta_data account-type keys from
--    'supplier'/'Supplier' to 'vendor'/'Vendor' without touching emails,
--    names, social handles, acquisition prose, or sellsOtherSuppliers.
--
-- Out of scope (intentionally untouched):
-- - public.products.supplier_id FK/index and get_admin_product_facets()
-- - SEO / landing pages / blog posts / sitemap / analytics / R2 URLs
-- - order_dropship_senders / orders packing preference prose
-- - profiles.qualification.api_access_request.sellsOtherSuppliers

begin;

create or replace function public.apply_profile_defaults()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_vendor boolean;
  is_business boolean;
begin
  new.updated_at = now();

  -- Enforce Role and Status Immutability for non-admins on UPDATE
  if tg_op = 'UPDATE' and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Unauthorized: Non-admin users cannot change account role';
    end if;
    if new.approval_status is distinct from old.approval_status then
      raise exception 'Unauthorized: Non-admin users cannot alter approval status';
    end if;
    if new.price_group is distinct from old.price_group then
      raise exception 'Unauthorized: Non-admin users cannot alter price group';
    end if;
    new.role := old.role;
    new.approval_status := old.approval_status;
    new.price_group := old.price_group;

    -- Ensure existing business/reseller accounts are never overwritten with vendor roles
    if old.user_type = 'business' or old.buyer_type in ('business', 'reseller', 'wholesale') or old.role in ('reseller', 'business') then
      new.user_type := 'business';
      new.buyer_type := 'business';
    end if;
  end if;

  if tg_op = 'INSERT' and not public.is_admin() then
    if new.role = 'admin' then
      new.role := 'customer';
    end if;
  end if;

  -- Exact vendor classification mirroring isVendorProfile from buyerAccess.js
  is_vendor := (
    (new.buyer_subtype is not null and (
      new.buyer_subtype ilike '%vendor%' or
      new.buyer_subtype ilike '%weaver%' or
      new.buyer_subtype ilike '%supplier%'
    ) and not (
      new.buyer_subtype ilike '%reseller%' or
      new.buyer_subtype ilike '%wholeseller%' or
      new.buyer_subtype ilike '%wholesale%'
    ))
    or new.user_type in ('supplier', 'vendor')
    or new.buyer_type = 'vendor'
    or new.role = 'vendor'
    or (new.vendor_code is not null and trim(new.vendor_code) <> '')
  ) and not (
    new.role in ('reseller', 'business')
    or new.user_type in ('business', 'affiliate')
    or new.buyer_type in ('business', 'reseller', 'wholesale')
    or lower(trim(coalesce(new.buyer_subtype, ''))) = 'affiliate'
  );

  is_business := not is_vendor and new.user_type is distinct from 'affiliate' and lower(trim(coalesce(new.buyer_subtype, ''))) <> 'affiliate' and (
    new.user_type = 'business' or
    new.buyer_type in ('business', 'reseller', 'wholesale') or
    new.role in ('reseller', 'business') or
    (new.buyer_subtype is not null and trim(new.buyer_subtype) not in ('Customer', 'customer', 'User', 'user', 'Affiliate', 'affiliate', '')) or
    (new.business_name is not null and trim(new.business_name) <> '')
  );

  if is_vendor then
    new.buyer_type := 'vendor';
    new.user_type := 'vendor';
    if tg_op = 'INSERT' or public.is_admin() then
      new.role := case when new.role = 'admin' then 'admin' else 'vendor' end;
    end if;
    if new.buyer_subtype is null or trim(new.buyer_subtype) in ('', 'Supplier', 'supplier', 'Vendor', 'vendor', 'Vendor Partner', 'vendor partner') then
      new.buyer_subtype := 'Vendor';
    end if;
  elsif is_business then
    new.buyer_type := 'business';
    new.user_type := 'business';
    if tg_op = 'INSERT' or public.is_admin() then
      new.role := case when new.role = 'admin' then 'admin' else 'reseller' end;
    end if;
    if new.buyer_subtype is null or trim(new.buyer_subtype) in ('', 'Customer', 'customer') then
      new.buyer_subtype := 'Reseller';
    end if;
  elsif new.user_type = 'affiliate' or lower(trim(coalesce(new.buyer_subtype, ''))) = 'affiliate' then
    new.buyer_type := 'customer';
    new.user_type := 'affiliate';
    if tg_op = 'INSERT' or public.is_admin() then
      new.role := case when new.role = 'admin' then 'admin' else 'customer' end;
    end if;
    new.buyer_subtype := 'Affiliate';
  else
    new.buyer_type := 'customer';
    new.user_type := 'customer';
    if tg_op = 'INSERT' or public.is_admin() then
      new.role := case when new.role = 'admin' then 'admin' else 'customer' end;
    end if;
    if new.buyer_subtype is null or trim(new.buyer_subtype) = '' then
      new.buyer_subtype := 'Customer';
    end if;
  end if;

  -- Ensure role is always preserved for non-admins on UPDATE
  if tg_op = 'UPDATE' and not public.is_admin() then
    new.role := old.role;
  end if;

  if tg_op = 'INSERT' and not public.is_admin() then
    if public.is_varanasi_pincode(new.pincode) then
      new.approval_status = 'pending';
      new.price_group = 'pending';
    else
      new.approval_status = 'approved';
      new.price_group = case when new.buyer_type = 'user' then 'guest' else new.buyer_type end;
    end if;
  end if;

  return new;
end;
$$;

-- Backfill public.profiles account-type values
update public.profiles
set user_type = 'vendor'
where user_type = 'supplier';

update public.profiles
set buyer_subtype = 'Vendor'
where lower(btrim(buyer_subtype)) = 'supplier';

update public.profiles
set qualification = jsonb_set(qualification, '{user_type}', '"vendor"'::jsonb, false)
where qualification->>'user_type' = 'supplier';

-- Backfill auth.users.raw_user_meta_data account-type keys
update auth.users
set raw_user_meta_data = jsonb_set(raw_user_meta_data, '{user_type}', '"vendor"'::jsonb, false)
where raw_user_meta_data->>'user_type' = 'supplier';

update auth.users
set raw_user_meta_data = jsonb_set(raw_user_meta_data, '{buyer_profile,user_type}', '"vendor"'::jsonb, false)
where raw_user_meta_data->'buyer_profile'->>'user_type' = 'supplier';

update auth.users
set raw_user_meta_data = jsonb_set(raw_user_meta_data, '{buyer_profile,buyer_subtype}', '"Vendor"'::jsonb, false)
where lower(btrim(raw_user_meta_data->'buyer_profile'->>'buyer_subtype')) = 'supplier';

update auth.users
set raw_user_meta_data = jsonb_set(raw_user_meta_data, '{qualification,user_type}', '"vendor"'::jsonb, false)
where raw_user_meta_data->'qualification'->>'user_type' = 'supplier';

update auth.users
set raw_user_meta_data = jsonb_set(raw_user_meta_data, '{buyer_profile,qualification,user_type}', '"vendor"'::jsonb, false)
where raw_user_meta_data->'buyer_profile'->'qualification'->>'user_type' = 'supplier';

commit;
