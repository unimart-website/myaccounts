-- =====================================================================
-- Rising Ledger | Phase 2 | Migration 001 - Foundation
-- Supabase Dashboard -> SQL Editor -> New query -> paste -> Run
-- Is file ko sirf EK baar chalayein (naye project par).
-- =====================================================================

-- ---------- TABLES ---------------------------------------------------

create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text not null default '',
  email         text not null,
  status        text not null default 'active' check (status in ('active','suspended','banned')),
  status_reason text,
  last_login_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));

-- Platform admins. Is table mein sirf service-role / SQL Editor se likha ja sakta hai.
create table public.admin_users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  role       text not null check (role in
             ('super_admin','payment_manager','customer_support','account_manager','subscription_manager','technical_support')),
  is_active  boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.business_types (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  description text,
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

-- Limits Super Admin ke control mein hain. NULL = unlimited.
create table public.plans (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  name                text not null,
  monthly_price       numeric(12,2) not null default 0,
  yearly_price        numeric(12,2) not null default 0,
  max_businesses      int,
  max_branches        int,
  max_users           int,
  monthly_entry_limit int,
  storage_mb          int,
  is_active           boolean not null default true,
  sort_order          int not null default 0,
  created_at          timestamptz not null default now()
);

create table public.subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  plan_id     uuid not null references public.plans(id),
  status      text not null default 'active' check (status in ('active','expired','cancelled')),
  start_date  date not null default current_date,
  expiry_date date,
  created_at  timestamptz not null default now()
);
create index subscriptions_user_idx on public.subscriptions(user_id);

create table public.businesses (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null references auth.users(id),
  business_type_id    uuid not null references public.business_types(id),
  name                text not null check (char_length(name) between 2 and 120),
  logo_path           text,
  owner_name          text not null,
  email               text not null,
  phone               text not null,
  country             text not null,
  city                text not null,
  address             text not null,
  currency            text not null check (char_length(currency) = 3),
  fy_start_month      int  not null default 7 check (fy_start_month between 1 and 12),
  tax_info            text,
  registration_number text,
  status              text not null default 'active' check (status in ('active','disabled')),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index businesses_owner_idx on public.businesses(owner_id);
create index businesses_type_idx  on public.businesses(business_type_id);

create table public.business_members (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null check (role in ('owner','manager','accountant','salesman','cashier','store_keeper')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (business_id, user_id)
);
create index business_members_user_idx on public.business_members(user_id);

create table public.branches (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses(id) on delete cascade,
  name           text not null,
  is_head_office boolean not null default false,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now()
);
create index branches_business_idx on public.branches(business_id);

-- Append-only. business_id par FK nahi, taake history hamesha bachi rahe.
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  business_id uuid,
  actor_id    uuid,
  action      text not null,
  entity      text not null,
  entity_id   uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_business_idx on public.audit_logs(business_id, created_at desc);

-- ---------- FUNCTIONS ------------------------------------------------

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger profiles_updated_at   before update on public.profiles   for each row execute function public.set_updated_at();
create trigger businesses_updated_at before update on public.businesses for each row execute function public.set_updated_at();

create or replace function public.audit_logs_immutable()
returns trigger language plpgsql as $$
begin raise exception 'audit_logs is append-only'; end $$;

create trigger audit_logs_no_change before update or delete on public.audit_logs
for each row execute function public.audit_logs_immutable();

-- Naya auth user -> profile
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email), coalesce(trim(new.raw_user_meta_data->>'full_name'), ''));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admin_users
    where user_id = auth.uid() and role = 'super_admin' and is_active
  )
$$;

create or replace function public.is_business_member(p_business uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.business_members m
    join public.profiles p on p.id = m.user_id
    where m.business_id = p_business and m.user_id = auth.uid()
      and m.is_active and p.status = 'active'
  )
$$;

create or replace function public.is_business_owner(p_business uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.business_members m
    join public.profiles p on p.id = m.user_id
    where m.business_id = p_business and m.user_id = auth.uid()
      and m.role = 'owner' and m.is_active and p.status = 'active'
  )
$$;

-- Active subscription ka plan, warna Free plan. Sirf andar use hota hai.
create or replace function public.get_user_plan(p_user uuid)
returns public.plans language sql stable security definer set search_path = public as $$
  select p.* from public.plans p
  where p.id = coalesce(
    (select s.plan_id from public.subscriptions s
      where s.user_id = p_user and s.status = 'active'
        and s.start_date <= current_date
        and (s.expiry_date is null or s.expiry_date >= current_date)
      order by s.expiry_date desc nulls first
      limit 1),
    (select id from public.plans where code = 'free')
  )
$$;

create or replace function public.my_plan()
returns public.plans language sql stable security definer set search_path = public as $$
  select * from public.get_user_plan(auth.uid())
$$;

create or replace function public.touch_last_login()
returns void language sql security definer set search_path = public as $$
  update public.profiles set last_login_at = now() where id = auth.uid()
$$;

-- Business banane ka wahid rasta. Saari validation server (DB) mein hoti hai.
create or replace function public.create_business(
  p_name text, p_business_type_id uuid, p_logo_path text, p_owner_name text,
  p_email text, p_phone text, p_country text, p_city text, p_address text,
  p_currency text, p_fy_start_month int, p_tax_info text, p_registration_number text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_plan  public.plans;
  v_count int;
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'You must be signed in.';
  end if;

  if not exists (select 1 from auth.users u where u.id = v_uid and u.email_confirmed_at is not null) then
    raise exception 'Verify your email before creating a business.';
  end if;

  if not exists (select 1 from public.profiles where id = v_uid and status = 'active') then
    raise exception 'Your account is not active.';
  end if;

  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Business name is required.'; end if;
  if coalesce(trim(p_owner_name), '') = '' then raise exception 'Owner name is required.'; end if;
  if coalesce(trim(p_email), '') = '' or p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'A valid business email is required.'; end if;
  if coalesce(trim(p_phone), '') = '' then raise exception 'Phone number is required.'; end if;
  if coalesce(trim(p_country), '') = '' then raise exception 'Country is required.'; end if;
  if coalesce(trim(p_city), '') = '' then raise exception 'City is required.'; end if;
  if coalesce(trim(p_address), '') = '' then raise exception 'Address is required.'; end if;
  if p_currency is null or char_length(p_currency) <> 3 then raise exception 'Currency is required.'; end if;
  if p_fy_start_month is null or p_fy_start_month not between 1 and 12 then raise exception 'Choose a valid financial year start month.'; end if;

  if p_logo_path is not null and p_logo_path not like v_uid::text || '/%' then
    raise exception 'Invalid logo path.';
  end if;

  if not exists (select 1 from public.business_types where id = p_business_type_id and is_active) then
    raise exception 'Selected business type is not available.';
  end if;

  -- Ek hi user ke parallel requests se limit na toote.
  perform pg_advisory_xact_lock(hashtext(v_uid::text));

  select * into v_plan from public.get_user_plan(v_uid);
  select count(*) into v_count from public.businesses where owner_id = v_uid;

  if v_plan.max_businesses is not null and v_count >= v_plan.max_businesses then
    raise exception 'Your % plan allows % business(es). Upgrade your plan to add more.',
      v_plan.name, v_plan.max_businesses;
  end if;

  insert into public.businesses (
    owner_id, business_type_id, name, logo_path, owner_name, email, phone,
    country, city, address, currency, fy_start_month, tax_info, registration_number
  ) values (
    v_uid, p_business_type_id, trim(p_name), p_logo_path, trim(p_owner_name), lower(trim(p_email)), trim(p_phone),
    trim(p_country), trim(p_city), trim(p_address), upper(p_currency), p_fy_start_month,
    nullif(trim(coalesce(p_tax_info, '')), ''), nullif(trim(coalesce(p_registration_number, '')), '')
  ) returning id into v_id;

  insert into public.business_members (business_id, user_id, role) values (v_id, v_uid, 'owner');
  insert into public.branches (business_id, name, is_head_office) values (v_id, 'Head Office', true);
  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_id, v_uid, 'create', 'business', v_id, jsonb_build_object('name', trim(p_name)));

  return v_id;
end $$;

-- ---------- ROW LEVEL SECURITY --------------------------------------

alter table public.profiles         enable row level security;
alter table public.admin_users      enable row level security;
alter table public.business_types   enable row level security;
alter table public.plans            enable row level security;
alter table public.subscriptions    enable row level security;
alter table public.businesses       enable row level security;
alter table public.business_members enable row level security;
alter table public.branches         enable row level security;
alter table public.audit_logs       enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_super_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy admin_users_select_own on public.admin_users for select to authenticated
  using (user_id = auth.uid());

create policy business_types_select on public.business_types for select to authenticated
  using (is_active or public.is_super_admin());

create policy plans_select on public.plans for select to authenticated
  using (is_active or public.is_super_admin());

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

create policy businesses_select on public.businesses for select to authenticated
  using (public.is_business_member(id) or public.is_super_admin());
create policy businesses_update on public.businesses for update to authenticated
  using (public.is_business_owner(id)) with check (public.is_business_owner(id));

create policy business_members_select on public.business_members for select to authenticated
  using (public.is_business_member(business_id) or public.is_super_admin());

create policy branches_select on public.branches for select to authenticated
  using (public.is_business_member(business_id) or public.is_super_admin());

create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.is_business_owner(business_id) or public.is_super_admin());

-- ---------- GRANTS (defense in depth) -------------------------------

revoke all on public.profiles, public.admin_users, public.business_types, public.plans, public.subscriptions, public.businesses, public.business_members, public.branches, public.audit_logs from anon;
revoke insert, update, delete on
  public.profiles, public.admin_users, public.business_types, public.plans,
  public.subscriptions, public.businesses, public.business_members,
  public.branches, public.audit_logs
from authenticated;

grant update (full_name) on public.profiles to authenticated;
grant update (name, logo_path, owner_name, email, phone, country, city, address,
              currency, fy_start_month, tax_info, registration_number)
  on public.businesses to authenticated;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array['audit_logs_immutable', 'create_business', 'get_user_plan', 'handle_new_user', 'is_business_member', 'is_business_owner', 'is_super_admin', 'my_plan', 'set_updated_at', 'touch_last_login'])
  loop
    execute 'revoke execute on function ' || r.sig || ' from public, anon, authenticated';
  end loop;
end $$;
grant execute on function
  public.create_business(text, uuid, text, text, text, text, text, text, text, text, int, text, text),
  public.touch_last_login(),
  public.my_plan(),
  public.is_super_admin(),
  public.is_business_member(uuid),
  public.is_business_owner(uuid)
to authenticated;

-- ---------- STORAGE: private business logos -------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-logos', 'business-logos', false, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy logos_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'business-logos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy logos_select_own on storage.objects for select to authenticated
  using (bucket_id = 'business-logos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy logos_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'business-logos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- SEED DATA ------------------------------------------------
-- Prices 0 hain; Phase 6 mein Super Admin dashboard se set honge.

insert into public.plans (code, name, max_businesses, max_branches, max_users, monthly_entry_limit, storage_mb, sort_order) values
  ('free',         'Free',         1,    1,    2,    500,    500,   1),
  ('basic',        'Basic',        3,    3,    5,    5000,   5000,  2),
  ('professional', 'Professional', 10,   10,   20,   50000,  20000, 3),
  ('enterprise',   'Enterprise',   null, null, null, null,   null,  4);

insert into public.business_types (code, name, sort_order) values
  ('personal',        'Personal Accounting',          1),
  ('trading',         'Trading Business',             2),
  ('wholesale',       'Wholesale Business',           3),
  ('import_export',   'Import & Export Business',     4),
  ('manufacturing',   'Manufacturing Business',       5),
  ('textile_cotton',  'Textile & Cotton Mills',       6),
  ('retail',          'Retail Shop',                  7),
  ('supermarket',     'Supermarket',                  8),
  ('mall',            'Shopping Mall',                9),
  ('garments',        'Garments Business',            10),
  ('electronics',     'Electronics Business',         11),
  ('pharmacy',        'Pharmacy / Medical Store',     12),
  ('service',         'Service-Based Business',       13),
  ('construction',    'Construction Business',        14),
  ('real_estate',     'Real Estate Business',         15),
  ('agriculture',     'Agriculture & Farming',        16),
  ('dairy_poultry',   'Dairy & Poultry Farm',         17),
  ('education',       'School & College',             18),
  ('healthcare',      'Hospital & Clinic',            19),
  ('hospitality',     'Hotel & Restaurant',           20),
  ('transport',       'Transport & Logistics',        21),
  ('ngo',             'NGO & Charity',                22),
  ('distribution',    'Distribution Business',        23),
  ('commission_agent','Commission Agent Business',    24);

-- ---------- SUPER ADMIN (baad mein, apna account register karke) ----
-- insert into public.admin_users (user_id, role)
-- select id, 'super_admin' from auth.users where email = 'APNI-EMAIL@example.com';
