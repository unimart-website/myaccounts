-- =====================================================================
-- Rising Ledger | Phase 6a | Migration 007 - Super Admin, payments, subscriptions
-- 001..006 ke BAAD chalayein. (supabase_full_setup.sql mein shamil hai.)
-- Koi service_role key use nahi hoti: har admin kaam ek function hai jo
-- khud check karta hai ke caller admin hai aur uske paas us kaam ki ijazat hai.
-- =====================================================================

-- ---------- TABLES ---------------------------------------------------

create table public.system_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

insert into public.system_settings (key, value) values
  ('bank_details', '{"bank_name":"","account_title":"","account_number":"","iban":"","instructions":""}'::jsonb),
  ('near_expiry_days', '7'::jsonb),
  ('inactivity_days', '90'::jsonb);

create table public.payment_requests (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users(id),
  customer_name      text not null,
  customer_email     text not null,
  business_name      text,
  plan_id            uuid not null references public.plans(id),
  bank_name          text not null,
  account_number     text not null,
  amount             numeric(18,2) not null check (amount > 0),
  payment_date       date not null,
  reference          text,
  notes              text,
  slip_path          text not null,
  status             text not null default 'pending' check (status in ('pending','verified','rejected')),
  verified_by        uuid references auth.users(id),
  verified_at        timestamptz,
  verification_notes text,
  created_at         timestamptz not null default now()
);
create index payment_requests_status_idx on public.payment_requests(status, created_at desc);
create index payment_requests_user_idx on public.payment_requests(user_id, created_at desc);

alter table public.subscriptions add column payment_request_id uuid references public.payment_requests(id);
alter table public.subscriptions add column notes text;
create unique index subscriptions_one_active on public.subscriptions(user_id) where status = 'active';

create table public.subscription_history (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id),
  plan_id     uuid not null references public.plans(id),
  action      text not null check (action in ('activated','renewed','changed','manual','cancelled')),
  start_date  date,
  expiry_date date,
  payment_request_id uuid references public.payment_requests(id),
  notes       text,
  created_by  uuid references auth.users(id),
  created_at  timestamptz not null default now()
);
create index subscription_history_user_idx on public.subscription_history(user_id, created_at desc);

create table public.account_status_history (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id),
  old_status text not null,
  new_status text not null,
  reason     text,
  changed_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index account_status_history_user_idx on public.account_status_history(user_id, created_at desc);

create table public.account_notes (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id),
  note       text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.admin_activity_logs (
  id        bigint generated always as identity primary key,
  admin_id  uuid references auth.users(id),
  action    text not null,
  entity    text not null,
  entity_id text,
  details   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.admin_logs_immutable()
returns trigger language plpgsql as $$
begin raise exception 'Admin activity logs are append-only'; end $$;
create trigger admin_logs_no_change before update or delete on public.admin_activity_logs
for each row execute function public.admin_logs_immutable();

-- ---------- ADMIN PERMISSIONS ---------------------------------------

create or replace function public.admin_role()
returns text language sql stable security definer set search_path = public as $$
  select a.role from public.admin_users a
  join public.profiles p on p.id = a.user_id
  where a.user_id = auth.uid() and a.is_active and p.status = 'active'
$$;

create or replace function public.admin_can(p_area text, p_action text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case public.admin_role()
      when 'super_admin' then true
      when 'payment_manager' then (p_area = 'payments' and p_action in ('view','edit'))
                               or (p_area in ('subscriptions','dashboard') and p_action = 'view')
      when 'customer_support' then (p_area in ('accounts','dashboard') and p_action = 'view')
      when 'account_manager' then (p_area = 'accounts' and p_action in ('view','edit'))
                               or (p_area = 'dashboard' and p_action = 'view')
      when 'subscription_manager' then (p_area = 'subscriptions' and p_action in ('view','edit'))
                               or (p_area in ('plans','payments','dashboard') and p_action = 'view')
      when 'technical_support' then (p_area in ('accounts','logs','dashboard') and p_action = 'view')
      else false end
  ), false)
$$;

create or replace function public.require_admin(p_area text, p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'You must be signed in.'; end if;
  if not public.admin_can(p_area, p_action) then
    raise exception 'You do not have admin permission for this action.';
  end if;
end $$;

create or replace function public.admin_log(p_action text, p_entity text, p_entity_id text, p_details jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.admin_activity_logs (admin_id, action, entity, entity_id, details)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb))
$$;

-- ---------- DASHBOARD ------------------------------------------------

create or replace function public.admin_dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_near int; v_res jsonb;
begin
  perform public.require_admin('dashboard', 'view');
  select (value #>> '{}')::int into v_near from public.system_settings where key = 'near_expiry_days';
  v_near := coalesce(v_near, 7);

  with latest as (
    select distinct on (s.user_id) s.user_id, s.status, s.expiry_date, pl.code
    from public.subscriptions s join public.plans pl on pl.id = s.plan_id
    order by s.user_id, s.created_at desc
  ), valid_paid as (
    select * from latest
    where status = 'active' and code <> 'free' and (expiry_date is null or expiry_date >= current_date)
  )
  select jsonb_build_object(
    'customers',  (select count(*) from public.profiles),
    'businesses', (select count(*) from public.businesses),
    'active',     (select count(*) from public.profiles where status = 'active'),
    'suspended',  (select count(*) from public.profiles where status = 'suspended'),
    'banned',     (select count(*) from public.profiles where status = 'banned'),
    'paid',       (select count(*) from valid_paid),
    'free',       (select count(*) from public.profiles) - (select count(*) from valid_paid),
    'revenue',    (select coalesce(sum(amount), 0) from public.payment_requests where status = 'verified'),
    'pending_payments', (select count(*) from public.payment_requests where status = 'pending'),
    'expired',    (select count(*) from latest where code <> 'free' and expiry_date is not null and expiry_date < current_date),
    'near_expiry', (select count(*) from valid_paid where expiry_date is not null and expiry_date <= current_date + v_near),
    'near_expiry_days', v_near
  ) into v_res;
  return v_res;
end $$;

-- ---------- ACCOUNTS -------------------------------------------------

create or replace function public.admin_accounts(p_filter text default 'all', p_search text default null,
                                                 p_limit int default 50, p_offset int default 0)
returns table (ac_user_id uuid, ac_name text, ac_email text, ac_status text, ac_plan text, ac_expiry date,
               ac_businesses bigint, ac_last_login timestamptz, ac_created timestamptz, ac_total bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin('accounts', 'view');
  if p_filter not in ('all','paid','free','suspended','banned') then raise exception 'Invalid filter.'; end if;

  return query
  with sub as (
    select distinct on (s.user_id) s.user_id, pl.code as plan_code, pl.name as plan_name, s.expiry_date
    from public.subscriptions s join public.plans pl on pl.id = s.plan_id
    where s.status = 'active' and s.start_date <= current_date and (s.expiry_date is null or s.expiry_date >= current_date)
    order by s.user_id, s.expiry_date desc nulls first
  )
  select pr.id, pr.full_name, pr.email, pr.status, coalesce(sub.plan_name, 'Free')::text, sub.expiry_date,
         (select count(*) from public.businesses b where b.owner_id = pr.id),
         pr.last_login_at, pr.created_at, count(*) over ()
  from public.profiles pr
  left join sub on sub.user_id = pr.id
  where (case p_filter
           when 'paid' then sub.plan_code is not null and sub.plan_code <> 'free'
           when 'free' then sub.plan_code is null or sub.plan_code = 'free'
           when 'suspended' then pr.status = 'suspended'
           when 'banned' then pr.status = 'banned'
           else true end)
    and (nullif(trim(coalesce(p_search, '')), '') is null
         or strpos(lower(pr.email), lower(trim(p_search))) > 0
         or strpos(lower(pr.full_name), lower(trim(p_search))) > 0)
  order by pr.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

create or replace function public.admin_account_detail(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_res jsonb;
begin
  perform public.require_admin('accounts', 'view');
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Account not found.'; end if;

  select jsonb_build_object(
    'profile', (select jsonb_build_object('id', p.id, 'name', p.full_name, 'email', p.email, 'status', p.status,
                  'status_reason', p.status_reason, 'last_login', p.last_login_at, 'created', p.created_at,
                  'is_admin', exists (select 1 from public.admin_users a where a.user_id = p.id))
                from public.profiles p where p.id = p_user),
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'created', b.created_at) order by b.created_at)
                            from public.businesses b where b.owner_id = p_user), '[]'::jsonb),
    'subscription', (select jsonb_build_object('plan', pl.name, 'plan_id', pl.id, 'start', s.start_date, 'expiry', s.expiry_date)
                     from public.subscriptions s join public.plans pl on pl.id = s.plan_id
                     where s.user_id = p_user and s.status = 'active'),
    'status_history', coalesce((select jsonb_agg(jsonb_build_object('at', h.created_at, 'old', h.old_status, 'new', h.new_status,
                         'reason', h.reason, 'by', coalesce(nullif(a.full_name, ''), a.email)) order by h.id desc)
                       from public.account_status_history h left join public.profiles a on a.id = h.changed_by
                       where h.user_id = p_user), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('at', n.created_at, 'note', n.note,
                         'by', coalesce(nullif(a.full_name, ''), a.email)) order by n.id desc)
                       from public.account_notes n left join public.profiles a on a.id = n.created_by
                       where n.user_id = p_user), '[]'::jsonb),
    'subscription_history', coalesce((select jsonb_agg(jsonb_build_object('at', h.created_at, 'action', h.action, 'plan', pl.name,
                         'start', h.start_date, 'expiry', h.expiry_date, 'notes', h.notes) order by h.created_at desc)
                       from public.subscription_history h join public.plans pl on pl.id = h.plan_id
                       where h.user_id = p_user), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'at', r.created_at, 'amount', r.amount,
                         'status', r.status, 'plan', pl.name) order by r.created_at desc)
                       from public.payment_requests r join public.plans pl on pl.id = r.plan_id
                       where r.user_id = p_user), '[]'::jsonb)
  ) into v_res;
  return v_res;
end $$;

create or replace function public.admin_set_account_status(p_user uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_old text;
begin
  perform public.require_admin('accounts', 'edit');
  if p_status not in ('active','suspended','banned') then raise exception 'Invalid status.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own account status.'; end if;
  if exists (select 1 from public.admin_users where user_id = p_user) then
    raise exception 'Admin accounts cannot be changed here.';
  end if;
  select status into v_old from public.profiles where id = p_user for update;
  if v_old is null then raise exception 'Account not found.'; end if;
  if v_old = p_status then raise exception 'The account is already %.', p_status; end if;
  p_reason := nullif(trim(coalesce(p_reason, '')), '');
  if p_status <> 'active' and (p_reason is null or char_length(p_reason) < 3) then
    raise exception 'Enter a reason for the % action.', case p_status when 'banned' then 'ban' else 'suspension' end;
  end if;

  update public.profiles set status = p_status, status_reason = case when p_status = 'active' then null else p_reason end
  where id = p_user;
  insert into public.account_status_history (user_id, old_status, new_status, reason, changed_by)
  values (p_user, v_old, p_status, p_reason, auth.uid());
  perform public.admin_log('set_status', 'account', p_user::text, jsonb_build_object('from', v_old, 'to', p_status, 'reason', p_reason));
end $$;

create or replace function public.admin_add_note(p_user uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin('accounts', 'edit');
  p_note := trim(coalesce(p_note, ''));
  if char_length(p_note) < 2 then raise exception 'Enter a note.'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Account not found.'; end if;
  insert into public.account_notes (user_id, note, created_by) values (p_user, p_note, auth.uid());
  perform public.admin_log('add_note', 'account', p_user::text, '{}'::jsonb);
end $$;

-- ---------- PLANS ----------------------------------------------------

create or replace function public.admin_list_plans()
returns setof public.plans language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin('plans', 'view');
  return query select * from public.plans order by sort_order, name;
end $$;

create or replace function public.admin_save_plan(
  p_id uuid, p_code text, p_name text, p_monthly numeric, p_yearly numeric,
  p_max_businesses int, p_max_branches int, p_max_users int, p_monthly_entries int, p_storage_mb int,
  p_is_active boolean, p_sort int
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_old public.plans;
begin
  perform public.require_admin('plans', 'edit');
  p_code := lower(trim(coalesce(p_code, '')));
  p_name := trim(coalesce(p_name, ''));
  if p_code !~ '^[a-z0-9_-]{2,30}$' then raise exception 'Plan code must be 2 to 30 letters, numbers, dashes or underscores.'; end if;
  if char_length(p_name) < 2 then raise exception 'Plan name is required.'; end if;
  if coalesce(p_monthly, 0) < 0 or coalesce(p_yearly, 0) < 0 then raise exception 'Prices cannot be negative.'; end if;
  if least(coalesce(p_max_businesses, 0), coalesce(p_max_branches, 0), coalesce(p_max_users, 0),
          coalesce(p_monthly_entries, 0), coalesce(p_storage_mb, 0)) < 0 then
    raise exception 'Limits cannot be negative. Leave a limit empty for unlimited.';
  end if;

  if p_id is null then
    insert into public.plans (code, name, monthly_price, yearly_price, max_businesses, max_branches, max_users,
                              monthly_entry_limit, storage_mb, is_active, sort_order)
    values (p_code, p_name, coalesce(p_monthly, 0), coalesce(p_yearly, 0), p_max_businesses, p_max_branches, p_max_users,
            p_monthly_entries, p_storage_mb, coalesce(p_is_active, true), coalesce(p_sort, 0))
    returning id into v_id;
  else
    select * into v_old from public.plans where id = p_id for update;
    if not found then raise exception 'Plan not found.'; end if;
    if v_old.code = 'free' and (p_code <> 'free' or not coalesce(p_is_active, true)) then
      raise exception 'The Free plan cannot be renamed to another code or deactivated.';
    end if;
    update public.plans set code = p_code, name = p_name, monthly_price = coalesce(p_monthly, 0),
      yearly_price = coalesce(p_yearly, 0), max_businesses = p_max_businesses, max_branches = p_max_branches,
      max_users = p_max_users, monthly_entry_limit = p_monthly_entries, storage_mb = p_storage_mb,
      is_active = coalesce(p_is_active, true), sort_order = coalesce(p_sort, 0)
    where id = p_id;
    v_id := p_id;
  end if;
  perform public.admin_log(case when p_id is null then 'create_plan' else 'update_plan' end, 'plan', v_id::text,
                           jsonb_build_object('code', p_code, 'name', p_name));
  return v_id;
exception when unique_violation then
  raise exception 'A plan with code % already exists.', p_code;
end $$;

-- ---------- SETTINGS -------------------------------------------------

create or replace function public.admin_get_settings()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin('setup', 'view');
  return (select jsonb_object_agg(key, value) from public.system_settings);
end $$;

create or replace function public.admin_save_setting(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare k text;
begin
  perform public.require_admin('setup', 'edit');
  if p_key = 'bank_details' then
    if jsonb_typeof(p_value) <> 'object' then raise exception 'Bank details must be an object.'; end if;
    for k in select jsonb_object_keys(p_value) loop
      if k not in ('bank_name','account_title','account_number','iban','instructions') then raise exception 'Unknown field: %.', k; end if;
      if jsonb_typeof(p_value -> k) <> 'string' then raise exception '% must be text.', k; end if;
      if char_length(p_value ->> k) > 500 then raise exception '% is too long.', k; end if;
    end loop;
  elsif p_key = 'near_expiry_days' then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric <> trunc((p_value #>> '{}')::numeric)
       or (p_value #>> '{}')::int not between 1 and 90 then
      raise exception 'Near expiry days must be a whole number from 1 to 90.';
    end if;
  elsif p_key = 'inactivity_days' then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric <> trunc((p_value #>> '{}')::numeric)
       or (p_value #>> '{}')::int not between 30 and 365 then
      raise exception 'Inactivity days must be a whole number from 30 to 365.';
    end if;
  else
    raise exception 'Unknown setting.';
  end if;

  insert into public.system_settings (key, value, updated_by) values (p_key, p_value, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  perform public.admin_log('update_setting', 'setting', p_key, '{}'::jsonb);
end $$;

-- ---------- CUSTOMER: SUBSCRIPTION + PAYMENT REQUEST ----------------

create or replace function public.my_subscription()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_plan public.plans; v_sub public.subscriptions;
begin
  if auth.uid() is null then raise exception 'You must be signed in.'; end if;
  v_plan := public.get_user_plan(auth.uid());
  select * into v_sub from public.subscriptions
  where user_id = auth.uid() and status = 'active' and start_date <= current_date
    and (expiry_date is null or expiry_date >= current_date)
  order by expiry_date desc nulls first limit 1;

  return jsonb_build_object(
    'plan', to_jsonb(v_plan),
    'start', v_sub.start_date,
    'expiry', v_sub.expiry_date,
    'usage', jsonb_build_object(
      'businesses', (select count(*) from public.businesses where owner_id = auth.uid()),
      'branches', (select count(*) from public.branches br join public.businesses b on b.id = br.business_id
                   where b.owner_id = auth.uid() and br.is_active),
      'users', (select count(*) from public.business_members m join public.businesses b on b.id = m.business_id
                where b.owner_id = auth.uid() and m.is_active)));
end $$;

create or replace function public.submit_payment(
  p_plan uuid, p_business_name text, p_bank text, p_account text, p_amount numeric,
  p_date date, p_reference text, p_notes text, p_slip_path text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_prof public.profiles; v_id uuid;
begin
  if auth.uid() is null then raise exception 'You must be signed in.'; end if;
  select * into v_prof from public.profiles where id = auth.uid() and status = 'active';
  if not found then raise exception 'Your account is not active.'; end if;

  if not exists (select 1 from public.plans where id = p_plan and is_active and code <> 'free') then
    raise exception 'Choose a paid plan.';
  end if;
  if char_length(trim(coalesce(p_bank, ''))) < 2 then raise exception 'Enter the bank name.'; end if;
  if char_length(trim(coalesce(p_account, ''))) < 2 then raise exception 'Enter the account or transaction number.'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'Enter a valid amount.'; end if;
  if p_date is null or p_date > current_date or p_date < current_date - 90 then
    raise exception 'Payment date must be within the last 90 days and not in the future.';
  end if;
  if p_slip_path is null or p_slip_path not like auth.uid()::text || '/%' then raise exception 'Attach your payment slip.'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'payment-slips' and o.name = p_slip_path) then
    raise exception 'The payment slip upload was not found. Upload it again.';
  end if;
  if (select count(*) from public.payment_requests where user_id = auth.uid() and status = 'pending') >= 5 then
    raise exception 'You already have 5 payments waiting for verification.';
  end if;

  insert into public.payment_requests (user_id, customer_name, customer_email, business_name, plan_id, bank_name,
                                       account_number, amount, payment_date, reference, notes, slip_path)
  values (auth.uid(), v_prof.full_name, v_prof.email, nullif(trim(coalesce(p_business_name, '')), ''), p_plan,
          trim(p_bank), trim(p_account), p_amount, p_date,
          nullif(trim(coalesce(p_reference, '')), ''), nullif(trim(coalesce(p_notes, '')), ''), p_slip_path)
  returning id into v_id;
  return v_id;
end $$;

-- ---------- ADMIN: PAYMENTS ------------------------------------------

-- Subscription kabhi sirf is function se (verify ke baad) chalu hoti hai.
create or replace function public.admin_process_payment(
  p_request uuid, p_action text, p_notes text,
  p_mode text default 'auto', p_months int default null, p_start date default null, p_expiry date default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_req public.payment_requests; v_cur public.subscriptions;
  v_start date; v_expiry date; v_action text; v_sub uuid;
begin
  perform public.require_admin('payments', 'edit');
  select * into v_req from public.payment_requests where id = p_request for update;
  if not found then raise exception 'Payment request not found.'; end if;
  if v_req.status <> 'pending' then raise exception 'This payment was already %.', v_req.status; end if;
  p_notes := nullif(trim(coalesce(p_notes, '')), '');

  if p_action = 'reject' then
    if p_notes is null or char_length(p_notes) < 3 then raise exception 'Enter a reason for rejecting this payment.'; end if;
    update public.payment_requests
    set status = 'rejected', verified_by = auth.uid(), verified_at = now(), verification_notes = p_notes
    where id = p_request;
    perform public.admin_log('reject_payment', 'payment', p_request::text, jsonb_build_object('reason', p_notes));
    return;
  end if;
  if p_action <> 'verify' then raise exception 'Invalid action.'; end if;

  select * into v_cur from public.subscriptions where user_id = v_req.user_id and status = 'active' for update;

  if p_mode = 'manual' then
    if p_start is null or p_expiry is null or p_expiry <= p_start then
      raise exception 'Enter a start date and a later expiry date.';
    end if;
    v_start := p_start; v_expiry := p_expiry;
    v_action := case when v_cur.id is null then 'activated'
                     when v_cur.plan_id = v_req.plan_id then 'renewed' else 'changed' end;
  elsif p_mode = 'auto' then
    if p_months is null or p_months < 1 or p_months > 60 then raise exception 'Choose a duration from 1 to 60 months.'; end if;
    if v_cur.id is not null and v_cur.plan_id = v_req.plan_id
       and v_cur.expiry_date is not null and v_cur.expiry_date >= current_date then
      v_start := v_cur.start_date;
      v_expiry := (v_cur.expiry_date + make_interval(months => p_months))::date;
      v_action := 'renewed';
    else
      v_start := current_date;
      v_expiry := (current_date + make_interval(months => p_months))::date;
      v_action := case when v_cur.id is null then 'activated' else 'changed' end;
    end if;
  else
    raise exception 'Invalid mode.';
  end if;

  if v_cur.id is not null then
    update public.subscriptions set status = 'cancelled' where id = v_cur.id;
  end if;
  insert into public.subscriptions (user_id, plan_id, status, start_date, expiry_date, payment_request_id)
  values (v_req.user_id, v_req.plan_id, 'active', v_start, v_expiry, p_request)
  returning id into v_sub;
  insert into public.subscription_history (user_id, plan_id, action, start_date, expiry_date, payment_request_id, notes, created_by)
  values (v_req.user_id, v_req.plan_id, v_action, v_start, v_expiry, p_request, p_notes, auth.uid());

  update public.payment_requests
  set status = 'verified', verified_by = auth.uid(), verified_at = now(), verification_notes = p_notes
  where id = p_request;
  perform public.admin_log('verify_payment', 'payment', p_request::text,
                           jsonb_build_object('plan_id', v_req.plan_id, 'start', v_start, 'expiry', v_expiry, 'result', v_action));
end $$;

-- Manual override (extend / upgrade / downgrade bina payment ke).
create or replace function public.admin_set_subscription(p_user uuid, p_plan uuid, p_start date, p_expiry date, p_notes text)
returns void language plpgsql security definer set search_path = public as $$
declare v_cur public.subscriptions; v_plan public.plans;
begin
  perform public.require_admin('subscriptions', 'edit');
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Account not found.'; end if;
  select * into v_plan from public.plans where id = p_plan;
  if not found then raise exception 'Choose a plan.'; end if;
  if p_start is null then raise exception 'Start date is required.'; end if;
  if p_expiry is not null and p_expiry <= p_start then raise exception 'Expiry must be after the start date.'; end if;
  if char_length(trim(coalesce(p_notes, ''))) < 3 then raise exception 'Enter a note explaining this change.'; end if;

  select * into v_cur from public.subscriptions where user_id = p_user and status = 'active' for update;
  if v_cur.id is not null then update public.subscriptions set status = 'cancelled' where id = v_cur.id; end if;
  insert into public.subscriptions (user_id, plan_id, status, start_date, expiry_date, notes)
  values (p_user, p_plan, 'active', p_start, p_expiry, trim(p_notes));
  insert into public.subscription_history (user_id, plan_id, action, start_date, expiry_date, notes, created_by)
  values (p_user, p_plan, 'manual', p_start, p_expiry, trim(p_notes), auth.uid());
  perform public.admin_log('set_subscription', 'account', p_user::text,
                           jsonb_build_object('plan', v_plan.code, 'start', p_start, 'expiry', p_expiry));
end $$;

create or replace function public.admin_subscriptions(p_filter text default 'all', p_limit int default 100)
returns table (sb_user_id uuid, sb_name text, sb_email text, sb_plan text, sb_start date, sb_expiry date,
               sb_status text, sb_days_left int)
language plpgsql stable security definer set search_path = public as $$
declare v_near int;
begin
  perform public.require_admin('subscriptions', 'view');
  if p_filter not in ('all','near','expired','renewed') then raise exception 'Invalid filter.'; end if;
  select (value #>> '{}')::int into v_near from public.system_settings where key = 'near_expiry_days';
  v_near := coalesce(v_near, 7);

  return query
  with latest as (
    select distinct on (s.user_id) s.user_id, s.status, s.start_date, s.expiry_date, pl.code, pl.name as plan_name
    from public.subscriptions s join public.plans pl on pl.id = s.plan_id
    order by s.user_id, s.created_at desc
  )
  select l.user_id, pr.full_name, pr.email, l.plan_name::text, l.start_date, l.expiry_date, l.status,
         (l.expiry_date - current_date)::int
  from latest l join public.profiles pr on pr.id = l.user_id
  where l.code <> 'free' and (case p_filter
      when 'all' then l.status = 'active' and (l.expiry_date is null or l.expiry_date >= current_date)
      when 'near' then l.status = 'active' and l.expiry_date is not null
                       and l.expiry_date >= current_date and l.expiry_date <= current_date + v_near
      when 'expired' then l.expiry_date is not null and l.expiry_date < current_date
      when 'renewed' then exists (select 1 from public.subscription_history h
                                  where h.user_id = l.user_id and h.action = 'renewed' and h.created_at > now() - interval '90 days')
      end)
  order by l.expiry_date nulls last
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

create or replace function public.admin_subscription_history(p_limit int default 200)
returns table (sh_at timestamptz, sh_name text, sh_email text, sh_plan text, sh_action text,
               sh_start date, sh_expiry date, sh_notes text, sh_by text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin('subscriptions', 'view');
  return query
  select h.created_at, pr.full_name, pr.email, pl.name::text, h.action, h.start_date, h.expiry_date, h.notes,
         coalesce(nullif(ad.full_name, ''), ad.email, 'System')
  from public.subscription_history h
  join public.profiles pr on pr.id = h.user_id
  join public.plans pl on pl.id = h.plan_id
  left join public.profiles ad on ad.id = h.created_by
  order by h.created_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
end $$;

create or replace function public.admin_logs(p_limit int default 200)
returns table (al_at timestamptz, al_admin text, al_action text, al_entity text, al_details jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin('logs', 'view');
  return query
  select l.created_at, coalesce(nullif(p.full_name, ''), p.email, 'System'), l.action, l.entity, l.details
  from public.admin_activity_logs l left join public.profiles p on p.id = l.admin_id
  order by l.id desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
end $$;

-- ---------- STORAGE: private payment slips --------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-slips', 'payment-slips', false, 5242880, array['image/png','image/jpeg','image/webp','application/pdf'])
on conflict (id) do nothing;

create policy slips_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-slips' and (storage.foldername(name))[1] = auth.uid()::text);
create policy slips_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-slips'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.admin_can('payments', 'view')));
create policy slips_delete_unused on storage.objects for delete to authenticated
  using (bucket_id = 'payment-slips' and (storage.foldername(name))[1] = auth.uid()::text
         and not exists (select 1 from public.payment_requests r where r.slip_path = name));

-- ---------- RLS + GRANTS --------------------------------------------

alter table public.system_settings         enable row level security;
alter table public.payment_requests        enable row level security;
alter table public.subscription_history    enable row level security;
alter table public.account_status_history  enable row level security;
alter table public.account_notes           enable row level security;
alter table public.admin_activity_logs     enable row level security;

create policy system_settings_select on public.system_settings for select to authenticated
  using (key = 'bank_details' or public.admin_can('setup', 'view'));
create policy payment_requests_select on public.payment_requests for select to authenticated
  using (user_id = auth.uid() or public.admin_can('payments', 'view'));
-- Baqi tables par koi select policy nahi: sirf admin functions padhte hain.

drop policy plans_select on public.plans;
create policy plans_select on public.plans for select to authenticated
  using (is_active or public.admin_can('plans', 'view'));

revoke all on public.system_settings, public.payment_requests, public.subscription_history,
  public.account_status_history, public.account_notes, public.admin_activity_logs from anon;
revoke insert, update, delete on public.system_settings, public.payment_requests, public.subscription_history,
  public.account_status_history, public.account_notes, public.admin_activity_logs from authenticated;
grant select on public.system_settings, public.payment_requests to authenticated;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array[
      'admin_logs_immutable','admin_role','admin_can','require_admin','admin_log','admin_dashboard_stats',
      'admin_accounts','admin_account_detail','admin_set_account_status','admin_add_note','admin_list_plans',
      'admin_save_plan','admin_get_settings','admin_save_setting','my_subscription','submit_payment',
      'admin_process_payment','admin_set_subscription','admin_subscriptions','admin_subscription_history','admin_logs'])
  loop
    execute 'revoke execute on function ' || r.sig || ' from public, anon, authenticated';
  end loop;
end $$;

grant execute on function
  public.admin_role(), public.admin_can(text, text),
  public.admin_dashboard_stats(), public.admin_accounts(text, text, int, int),
  public.admin_account_detail(uuid), public.admin_set_account_status(uuid, text, text),
  public.admin_add_note(uuid, text), public.admin_list_plans(),
  public.admin_save_plan(uuid, text, text, numeric, numeric, int, int, int, int, int, boolean, int),
  public.admin_get_settings(), public.admin_save_setting(text, jsonb),
  public.my_subscription(),
  public.submit_payment(uuid, text, text, text, numeric, date, text, text, text),
  public.admin_process_payment(uuid, text, text, text, int, date, date),
  public.admin_set_subscription(uuid, uuid, date, date, text),
  public.admin_subscriptions(text, int), public.admin_subscription_history(int), public.admin_logs(int)
to authenticated;
