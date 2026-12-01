-- =====================================================================
-- Rising Ledger | Phase 3 | Migration 002 - Accounting engine
-- 001_foundation.sql ke BAAD, SQL Editor mein ek baar chalayein.
-- Purane businesses ke liye default accounts aur financial year
-- is file ke aakhir mein khud ban jate hain.
-- =====================================================================

-- ---------- TABLES ---------------------------------------------------

create table public.financial_years (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null,
  start_date  date not null,
  end_date    date not null,
  status      text not null default 'open' check (status in ('open','closed')),
  created_at  timestamptz not null default now(),
  check (end_date > start_date),
  unique (business_id, start_date)
);

create table public.account_groups (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  code        text not null,
  name        text not null,
  type        text not null check (type in ('asset','liability','equity','income','expense')),
  is_system   boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (business_id, code)
);

create table public.accounts (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  group_id    uuid not null references public.account_groups(id),
  code        text not null check (code ~ '^[A-Za-z0-9-]{2,12}$'),
  name        text not null check (char_length(name) between 2 and 120),
  type        text not null check (type in ('asset','liability','equity','income','expense')),
  is_cash     boolean not null default false,
  is_bank     boolean not null default false,
  is_system   boolean not null default false,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (business_id, code)
);
create index accounts_business_idx on public.accounts(business_id);

create table public.vouchers (
  id                     uuid primary key default gen_random_uuid(),
  business_id            uuid not null references public.businesses(id) on delete cascade,
  branch_id              uuid not null references public.branches(id),
  financial_year_id      uuid not null references public.financial_years(id),
  voucher_type           text not null check (voucher_type in
                         ('journal','payment','receipt','contra','sales','purchase','debit_note','credit_note')),
  voucher_no             int  not null,
  voucher_date           date not null,
  narration              text,
  status                 text not null default 'posted' check (status in ('posted','reversed')),
  reverses_voucher_id    uuid references public.vouchers(id),
  reversed_by_voucher_id uuid references public.vouchers(id),
  created_by             uuid not null references auth.users(id),
  created_at             timestamptz not null default now(),
  unique (business_id, voucher_type, voucher_no)
);
create index vouchers_business_date_idx on public.vouchers(business_id, voucher_date);

create table public.voucher_entries (
  id          uuid primary key default gen_random_uuid(),
  voucher_id  uuid not null references public.vouchers(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  account_id  uuid not null references public.accounts(id),
  line_no     int  not null,
  debit       numeric(18,2) not null default 0,
  credit      numeric(18,2) not null default 0,
  description text,
  check (debit >= 0 and credit >= 0 and (debit = 0 or credit = 0) and (debit + credit) > 0)
);
create index voucher_entries_voucher_idx on public.voucher_entries(voucher_id);
create index voucher_entries_account_idx on public.voucher_entries(account_id);
create index voucher_entries_business_idx on public.voucher_entries(business_id);

-- ---------- IMMUTABILITY GUARDS -------------------------------------

create or replace function public.vouchers_guard()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Posted vouchers cannot be deleted. Reverse the voucher instead.';
  end if;
  -- Sirf posted -> reversed (status + reversed_by) ki ijazat hai, baqi sab bloked.
  if old.status = 'posted' and new.status = 'reversed'
     and (to_jsonb(new) - 'status' - 'reversed_by_voucher_id')
       = (to_jsonb(old) - 'status' - 'reversed_by_voucher_id') then
    return new;
  end if;
  raise exception 'Posted vouchers cannot be modified. Reverse the voucher instead.';
end $$;

create trigger vouchers_no_change before update or delete on public.vouchers
for each row execute function public.vouchers_guard();

create or replace function public.voucher_entries_guard()
returns trigger language plpgsql as $$
begin
  -- Cascade delete tab hi chalta hai jab business hi delete ho; direct delete/update blocked.
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception 'Voucher entries are permanent. Reverse the voucher instead.';
end $$;

create trigger voucher_entries_no_change before update or delete on public.voucher_entries
for each row execute function public.voucher_entries_guard();

-- ---------- HELPER FUNCTIONS ----------------------------------------

create or replace function public.has_business_role(p_business uuid, p_roles text[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.business_members m
    join public.profiles p on p.id = m.user_id
    where m.business_id = p_business and m.user_id = auth.uid()
      and m.role = any(p_roles) and m.is_active and p.status = 'active'
  )
$$;

-- Phase 5 mein ye role-list granular permissions se replace hogi.
create or replace function public.require_accounting_access(p_business uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if not public.has_business_role(p_business, array['owner','manager','accountant']) then
    raise exception 'You do not have permission to access accounting for this business.';
  end if;
end $$;

create or replace function public.next_voucher_no(p_business uuid, p_type text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext(p_business::text || ':' || p_type));
  select coalesce(max(voucher_no), 0) + 1 into n
  from public.vouchers where business_id = p_business and voucher_type = p_type;
  return n;
end $$;

-- Default financial year + chart of accounts (idempotent).
create or replace function public.seed_business_accounting(p_business uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_m int; v_y int; v_start date;
begin
  if not exists (select 1 from public.financial_years where business_id = p_business) then
    select fy_start_month into v_m from public.businesses where id = p_business;
    v_y := case when extract(month from current_date)::int >= v_m
                then extract(year from current_date)::int
                else extract(year from current_date)::int - 1 end;
    v_start := make_date(v_y, v_m, 1);
    insert into public.financial_years (business_id, name, start_date, end_date)
    values (
      p_business,
      case when v_m = 1 then 'FY ' || v_y else 'FY ' || v_y || '-' || (v_y + 1) end,
      v_start,
      (v_start + interval '1 year' - interval '1 day')::date
    );
  end if;

  if not exists (select 1 from public.account_groups where business_id = p_business) then
    insert into public.account_groups (business_id, code, name, type, is_system) values
      (p_business, '1000', 'Current Assets',        'asset',     true),
      (p_business, '1500', 'Fixed Assets',          'asset',     true),
      (p_business, '2000', 'Current Liabilities',   'liability', true),
      (p_business, '2500', 'Long-term Liabilities', 'liability', true),
      (p_business, '3000', 'Equity',                'equity',    true),
      (p_business, '4000', 'Revenue',               'income',    true),
      (p_business, '5000', 'Cost of Sales',         'expense',   true),
      (p_business, '6000', 'Operating Expenses',    'expense',   true);

    insert into public.accounts (business_id, group_id, code, name, type, is_system, is_cash, is_bank)
    select p_business, g.id, x.acc_code, x.acc_name, g.type, true, x.is_cash, x.is_bank
    from (values
      ('1000','1001','Cash in Hand',                     true,  false),
      ('1000','1002','Bank Account',                     false, true),
      ('1000','1100','Accounts Receivable',              false, false),
      ('1000','1200','Inventory',                        false, false),
      ('1500','1501','Furniture & Equipment',            false, false),
      ('2000','2001','Accounts Payable',                 false, false),
      ('2000','2100','Taxes Payable',                    false, false),
      ('3000','3001','Owner''s Capital',                 false, false),
      ('3000','3002','Owner''s Drawings',                false, false),
      ('3000','3003','Retained Earnings',                false, false),
      ('4000','4001','Sales Revenue',                    false, false),
      ('4000','4002','Other Income',                     false, false),
      ('5000','5001','Cost of Goods Sold',               false, false),
      ('6000','6001','Salaries & Wages',                 false, false),
      ('6000','6002','Rent',                             false, false),
      ('6000','6003','Utilities',                        false, false),
      ('6000','6004','General & Administrative Expenses',false, false)
    ) as x(group_code, acc_code, acc_name, is_cash, is_bank)
    join public.account_groups g on g.business_id = p_business and g.code = x.group_code;
  end if;
end $$;

create or replace function public.on_business_created()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_business_accounting(new.id);
  return new;
end $$;

create trigger businesses_seed_accounting after insert on public.businesses
for each row execute function public.on_business_created();

-- ---------- ACCOUNT MANAGEMENT --------------------------------------

create or replace function public.create_account(
  p_business uuid, p_group_id uuid, p_code text, p_name text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_group public.account_groups; v_id uuid;
begin
  perform public.require_accounting_access(p_business);

  select * into v_group from public.account_groups where id = p_group_id and business_id = p_business;
  if not found then raise exception 'Choose a valid account group.'; end if;

  p_code := upper(trim(coalesce(p_code, '')));
  p_name := trim(coalesce(p_name, ''));
  if p_code !~ '^[A-Z0-9-]{2,12}$' then raise exception 'Account code must be 2 to 12 letters, numbers or dashes.'; end if;
  if char_length(p_name) < 2 then raise exception 'Account name is required.'; end if;

  begin
    insert into public.accounts (business_id, group_id, code, name, type)
    values (p_business, p_group_id, p_code, p_name, v_group.type)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Account code % is already used.', p_code;
  end;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'create', 'account', v_id, jsonb_build_object('code', p_code, 'name', p_name));
  return v_id;
end $$;

create or replace function public.update_account(p_account uuid, p_name text, p_is_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_acc public.accounts; v_balance numeric;
begin
  select * into v_acc from public.accounts where id = p_account;
  if not found then raise exception 'Account not found.'; end if;
  perform public.require_accounting_access(v_acc.business_id);

  p_name := trim(coalesce(p_name, ''));
  if char_length(p_name) < 2 then raise exception 'Account name is required.'; end if;

  if v_acc.is_active and not p_is_active then
    if v_acc.is_system then raise exception 'System accounts cannot be deactivated.'; end if;
    select coalesce(sum(debit - credit), 0) into v_balance
    from public.voucher_entries where account_id = p_account;
    if v_balance <> 0 then raise exception 'This account still has a balance. Clear it before deactivating.'; end if;
  end if;

  update public.accounts set name = p_name, is_active = p_is_active where id = p_account;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_acc.business_id, auth.uid(), 'update', 'account', p_account,
          jsonb_build_object('name', p_name, 'is_active', p_is_active));
end $$;

-- ---------- POSTING ENGINE ------------------------------------------

create or replace function public.post_voucher(
  p_business uuid, p_branch uuid, p_type text, p_date date, p_narration text, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_line record; v_n int := 0; v_d numeric; v_c numeric;
  v_debit numeric := 0; v_credit numeric := 0;
  v_branch uuid; v_fy uuid; v_id uuid; v_no int;
begin
  perform public.require_accounting_access(p_business);
  -- Phase 6: yahan monthly entry limit check judega.

  if p_type not in ('journal','payment','receipt','contra','sales','purchase','debit_note','credit_note') then
    raise exception 'Invalid voucher type.';
  end if;
  if p_date is null then raise exception 'Voucher date is required.'; end if;

  if p_branch is null then
    select id into v_branch from public.branches
    where business_id = p_business and is_head_office and is_active limit 1;
  else
    select id into v_branch from public.branches
    where id = p_branch and business_id = p_business and is_active;
  end if;
  if v_branch is null then raise exception 'Choose a valid branch.'; end if;

  select id into v_fy from public.financial_years
  where business_id = p_business and status = 'open' and p_date between start_date and end_date;
  if v_fy is null then
    raise exception 'No open financial year covers %. Choose a date inside an open financial year.', p_date;
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then raise exception 'Voucher lines are required.'; end if;
  if jsonb_array_length(p_lines) < 2 then raise exception 'A voucher needs at least two lines.'; end if;
  if jsonb_array_length(p_lines) > 200 then raise exception 'A voucher can have at most 200 lines.'; end if;

  -- Pehle poori validation, phir kuch insert.
  for v_line in
    select * from jsonb_to_recordset(p_lines)
      as x(account_id uuid, debit numeric, credit numeric, description text)
  loop
    v_n := v_n + 1;
    v_d := coalesce(v_line.debit, 0);
    v_c := coalesce(v_line.credit, 0);
    if v_d < 0 or v_c < 0 then raise exception 'Line %: amounts cannot be negative.', v_n; end if;
    if (v_d > 0) = (v_c > 0) then raise exception 'Line %: enter either a debit or a credit amount.', v_n; end if;
    if round(v_d, 2) <> v_d or round(v_c, 2) <> v_c then raise exception 'Line %: use at most 2 decimal places.', v_n; end if;
    if not exists (select 1 from public.accounts a
                   where a.id = v_line.account_id and a.business_id = p_business and a.is_active) then
      raise exception 'Line %: choose an active account of this business.', v_n;
    end if;
    v_debit := v_debit + v_d;
    v_credit := v_credit + v_c;
  end loop;

  if v_debit <> v_credit then
    raise exception 'Voucher is not balanced. Debit % and credit % must be equal.', v_debit, v_credit;
  end if;

  v_no := public.next_voucher_no(p_business, p_type);

  insert into public.vouchers (business_id, branch_id, financial_year_id, voucher_type, voucher_no,
                               voucher_date, narration, created_by)
  values (p_business, v_branch, v_fy, p_type, v_no, p_date,
          nullif(trim(coalesce(p_narration, '')), ''), auth.uid())
  returning id into v_id;

  v_n := 0;
  for v_line in
    select * from jsonb_to_recordset(p_lines)
      as x(account_id uuid, debit numeric, credit numeric, description text)
  loop
    v_n := v_n + 1;
    insert into public.voucher_entries (voucher_id, business_id, account_id, line_no, debit, credit, description)
    values (v_id, p_business, v_line.account_id, v_n,
            coalesce(v_line.debit, 0), coalesce(v_line.credit, 0),
            nullif(trim(coalesce(v_line.description, '')), ''));
  end loop;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'post', 'voucher', v_id,
          jsonb_build_object('type', p_type, 'no', v_no, 'date', p_date, 'amount', v_debit));

  return v_id;
end $$;

create or replace function public.reverse_voucher(p_voucher uuid, p_date date, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_orig public.vouchers; v_fy uuid; v_new uuid; v_no int;
begin
  select * into v_orig from public.vouchers where id = p_voucher for update;
  if not found then raise exception 'Voucher not found.'; end if;
  perform public.require_accounting_access(v_orig.business_id);

  if v_orig.status <> 'posted' then raise exception 'This voucher is already reversed.'; end if;
  if v_orig.reverses_voucher_id is not null then
    raise exception 'A reversal voucher cannot be reversed. Post a new voucher instead.';
  end if;
  p_reason := trim(coalesce(p_reason, ''));
  if char_length(p_reason) < 3 then raise exception 'Enter a reason for the reversal.'; end if;
  if p_date is null then raise exception 'Reversal date is required.'; end if;

  select id into v_fy from public.financial_years
  where business_id = v_orig.business_id and status = 'open' and p_date between start_date and end_date;
  if v_fy is null then
    raise exception 'No open financial year covers %. Choose a date inside an open financial year.', p_date;
  end if;

  v_no := public.next_voucher_no(v_orig.business_id, v_orig.voucher_type);

  insert into public.vouchers (business_id, branch_id, financial_year_id, voucher_type, voucher_no,
                               voucher_date, narration, reverses_voucher_id, created_by)
  values (v_orig.business_id, v_orig.branch_id, v_fy, v_orig.voucher_type, v_no, p_date,
          'Reversal of voucher ' || v_orig.voucher_no || ': ' || p_reason, v_orig.id, auth.uid())
  returning id into v_new;

  insert into public.voucher_entries (voucher_id, business_id, account_id, line_no, debit, credit, description)
  select v_new, business_id, account_id, line_no, credit, debit, description
  from public.voucher_entries where voucher_id = v_orig.id;

  update public.vouchers set status = 'reversed', reversed_by_voucher_id = v_new where id = v_orig.id;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_orig.business_id, auth.uid(), 'reverse', 'voucher', v_orig.id,
          jsonb_build_object('reversal_voucher_id', v_new, 'reason', p_reason));

  return v_new;
end $$;

-- ---------- REPORTS --------------------------------------------------

create or replace function public.trial_balance(p_business uuid, p_as_of date, p_branch uuid default null)
returns table (acc_id uuid, acc_code text, acc_name text, acc_type text, debit_total numeric, credit_total numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_accounting_access(p_business);
  return query
  select a.id, a.code, a.name, a.type,
         greatest(s.net, 0)::numeric, greatest(-s.net, 0)::numeric
  from public.accounts a
  join (
    select e.account_id, sum(e.debit - e.credit) as net
    from public.voucher_entries e
    join public.vouchers v on v.id = e.voucher_id
    where e.business_id = p_business and v.voucher_date <= p_as_of
      and (p_branch is null or v.branch_id = p_branch)
    group by e.account_id
  ) s on s.account_id = a.id
  where a.business_id = p_business and s.net <> 0
  order by a.code;
end $$;

create or replace function public.general_ledger(
  p_business uuid, p_account uuid, p_from date, p_to date, p_branch uuid default null
) returns table (gl_date date, gl_voucher_id uuid, gl_voucher_type text, gl_voucher_no int,
                 gl_narration text, gl_debit numeric, gl_credit numeric, gl_balance numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_accounting_access(p_business);
  if not exists (select 1 from public.accounts a where a.id = p_account and a.business_id = p_business) then
    raise exception 'Account not found.';
  end if;

  return query
  with opening as (
    select coalesce(sum(e.debit - e.credit), 0) as amt
    from public.voucher_entries e
    join public.vouchers v on v.id = e.voucher_id
    where e.business_id = p_business and e.account_id = p_account
      and v.voucher_date < p_from and (p_branch is null or v.branch_id = p_branch)
  ),
  lines as (
    select v.voucher_date as d, v.id as vid, v.voucher_type as vt, v.voucher_no as vn,
           coalesce(nullif(e.description, ''), v.narration) as nar,
           e.debit as db, e.credit as cr, v.created_at as ca, e.line_no as ln
    from public.voucher_entries e
    join public.vouchers v on v.id = e.voucher_id
    where e.business_id = p_business and e.account_id = p_account
      and v.voucher_date between p_from and p_to
      and (p_branch is null or v.branch_id = p_branch)
  ),
  u as (
    select 0 as s1, p_from as d, null::timestamptz as ca, 0 as ln,
           null::uuid as vid, null::text as vt, null::int as vn,
           'Opening balance'::text as nar, 0::numeric as db, 0::numeric as cr, o.amt as bal
    from opening o
    union all
    select 1, l.d, l.ca, l.ln, l.vid, l.vt, l.vn, l.nar, l.db, l.cr,
           o.amt + sum(l.db - l.cr) over (order by l.d, l.ca, l.ln)
    from lines l cross join opening o
  )
  select u.d, u.vid, u.vt, u.vn, u.nar, u.db, u.cr, u.bal
  from u order by u.s1, u.d, u.ca, u.ln;
end $$;

create or replace function public.profit_and_loss(p_business uuid, p_from date, p_to date, p_branch uuid default null)
returns table (pl_group text, pl_code text, pl_name text, pl_type text, pl_amount numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_accounting_access(p_business);
  return query
  select g.name, a.code, a.name, a.type,
         (case when a.type = 'income' then sum(e.credit - e.debit) else sum(e.debit - e.credit) end)::numeric
  from public.accounts a
  join public.account_groups g on g.id = a.group_id
  join public.voucher_entries e on e.account_id = a.id
  join public.vouchers v on v.id = e.voucher_id
  where a.business_id = p_business and a.type in ('income','expense')
    and v.voucher_date between p_from and p_to
    and (p_branch is null or v.branch_id = p_branch)
  group by g.name, a.id, a.code, a.name, a.type
  having sum(e.debit - e.credit) <> 0
  order by a.code;
end $$;

create or replace function public.balance_sheet(p_business uuid, p_as_of date, p_branch uuid default null)
returns table (bs_group text, bs_code text, bs_name text, bs_type text, bs_amount numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_accounting_access(p_business);
  return query
  select g.name, a.code, a.name, a.type,
         (case when a.type = 'asset' then sum(e.debit - e.credit) else sum(e.credit - e.debit) end)::numeric
  from public.accounts a
  join public.account_groups g on g.id = a.group_id
  join public.voucher_entries e on e.account_id = a.id
  join public.vouchers v on v.id = e.voucher_id
  where a.business_id = p_business and a.type in ('asset','liability','equity')
    and v.voucher_date <= p_as_of and (p_branch is null or v.branch_id = p_branch)
  group by g.name, a.id, a.code, a.name, a.type
  having sum(e.debit - e.credit) <> 0
  union all
  select 'Equity'::text, 'NET'::text, 'Net profit (loss) to date'::text, 'equity'::text,
         coalesce(sum(e.credit - e.debit), 0)::numeric
  from public.voucher_entries e
  join public.accounts a on a.id = e.account_id
  join public.vouchers v on v.id = e.voucher_id
  where e.business_id = p_business and a.type in ('income','expense')
    and v.voucher_date <= p_as_of and (p_branch is null or v.branch_id = p_branch)
  having coalesce(sum(e.credit - e.debit), 0) <> 0
  order by 3;
end $$;

-- ---------- ROW LEVEL SECURITY --------------------------------------

alter table public.financial_years enable row level security;
alter table public.account_groups  enable row level security;
alter table public.accounts        enable row level security;
alter table public.vouchers        enable row level security;
alter table public.voucher_entries enable row level security;

create policy fy_select on public.financial_years for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));
create policy account_groups_select on public.account_groups for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));
create policy accounts_select on public.accounts for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));
create policy vouchers_select on public.vouchers for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));
create policy voucher_entries_select on public.voucher_entries for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));

-- ---------- GRANTS ---------------------------------------------------

revoke all on public.financial_years, public.account_groups, public.accounts, public.vouchers, public.voucher_entries from anon;
revoke insert, update, delete on
  public.financial_years, public.account_groups, public.accounts,
  public.vouchers, public.voucher_entries
from authenticated;

-- Pehle sab band, phir sirf ye functions authenticated ko (Phase 2 ke bhi dobara).
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array['balance_sheet', 'create_account', 'general_ledger', 'has_business_role', 'next_voucher_no', 'on_business_created', 'post_voucher', 'profit_and_loss', 'require_accounting_access', 'reverse_voucher', 'seed_business_accounting', 'trial_balance', 'update_account', 'voucher_entries_guard', 'vouchers_guard'])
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
  public.is_business_owner(uuid),
  public.has_business_role(uuid, text[]),
  public.create_account(uuid, uuid, text, text),
  public.update_account(uuid, text, boolean),
  public.post_voucher(uuid, uuid, text, date, text, jsonb),
  public.reverse_voucher(uuid, date, text),
  public.trial_balance(uuid, date, uuid),
  public.general_ledger(uuid, uuid, date, date, uuid),
  public.profit_and_loss(uuid, date, date, uuid),
  public.balance_sheet(uuid, date, uuid)
to authenticated;

-- ---------- BACKFILL: Phase 2 mein bane hue businesses --------------

select public.seed_business_accounting(id) from public.businesses;
