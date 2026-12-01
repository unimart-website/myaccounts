-- =====================================================================
-- Rising Ledger | Phase 3b | Migration 003 - Year closing, cash flow, bank reconciliation
-- 001 aur 002 ke BAAD chalayein. (supabase_full_setup.sql mein ye shamil hai.)
-- =====================================================================

alter table public.vouchers add column is_closing boolean not null default false;

-- ---------- BANK RECONCILIATION TABLES ------------------------------

create table public.bank_reconciliations (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references public.businesses(id) on delete cascade,
  account_id        uuid not null references public.accounts(id),
  statement_date    date not null,
  statement_balance numeric(18,2) not null,
  entries_count     int not null,
  created_by        uuid not null references auth.users(id),
  created_at        timestamptz not null default now()
);
create index bank_recon_account_idx on public.bank_reconciliations(account_id, statement_date desc);

create table public.reconciled_entries (
  entry_id          uuid primary key references public.voucher_entries(id),
  reconciliation_id uuid not null references public.bank_reconciliations(id) on delete cascade,
  business_id       uuid not null references public.businesses(id) on delete cascade,
  account_id        uuid not null references public.accounts(id)
);
create index reconciled_entries_account_idx on public.reconciled_entries(account_id);

-- ---------- FINANCIAL YEARS -----------------------------------------

create or replace function public.fy_name(p_start date)
returns text language sql immutable as $$
  select case when extract(month from p_start) = 1
              then 'FY ' || extract(year from p_start)::int
              else 'FY ' || extract(year from p_start)::int || '-' || (extract(year from p_start)::int + 1) end
$$;

create or replace function public.create_financial_year(p_business uuid, p_start date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_end date; v_id uuid;
begin
  if auth.uid() is null then raise exception 'You must be signed in.'; end if;
  if not public.has_business_role(p_business, array['owner','manager']) then
    raise exception 'Only the owner or a manager can create a financial year.';
  end if;
  if p_start is null then raise exception 'Start date is required.'; end if;

  v_end := (p_start + interval '1 year' - interval '1 day')::date;

  if exists (
    select 1 from public.financial_years f
    where f.business_id = p_business
      and daterange(f.start_date, f.end_date, '[]') && daterange(p_start, v_end, '[]')
  ) then
    raise exception 'This period overlaps an existing financial year.';
  end if;

  insert into public.financial_years (business_id, name, start_date, end_date)
  values (p_business, public.fy_name(p_start), p_start, v_end)
  returning id into v_id;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'create', 'financial_year', v_id,
          jsonb_build_object('start', p_start, 'end', v_end));
  return v_id;
end $$;

-- Income/expense accounts ko zero karta hai, net result Retained Earnings (3003) mein.
create or replace function public.close_financial_year(p_business uuid, p_fy uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_fy public.financial_years; v_re uuid; v_branch uuid;
  v_sum numeric; v_cnt int; v_no int; v_id uuid; v_next_start date;
begin
  if auth.uid() is null then raise exception 'You must be signed in.'; end if;
  if not public.has_business_role(p_business, array['owner','manager']) then
    raise exception 'Only the owner or a manager can close a financial year.';
  end if;

  select * into v_fy from public.financial_years
  where id = p_fy and business_id = p_business for update;
  if not found then raise exception 'Financial year not found.'; end if;
  if v_fy.status = 'closed' then raise exception 'This financial year is already closed.'; end if;

  if exists (select 1 from public.financial_years f
             where f.business_id = p_business and f.status = 'open' and f.start_date < v_fy.start_date) then
    raise exception 'Close the earlier financial year first.';
  end if;

  select id into v_re from public.accounts
  where business_id = p_business and code = '3003' and type = 'equity';
  if v_re is null then raise exception 'Retained Earnings account (3003) is missing.'; end if;

  select id into v_branch from public.branches
  where business_id = p_business and is_head_office and is_active limit 1;
  if v_branch is null then raise exception 'Head office branch is missing.'; end if;

  select coalesce(sum(x.net), 0), count(*) into v_sum, v_cnt from (
    select e.account_id, sum(e.debit - e.credit) as net
    from public.voucher_entries e
    join public.vouchers v on v.id = e.voucher_id
    join public.accounts a on a.id = e.account_id
    where e.business_id = p_business and v.financial_year_id = p_fy
      and not v.is_closing and a.type in ('income','expense')
    group by e.account_id
    having sum(e.debit - e.credit) <> 0
  ) x;

  if v_cnt > 0 then
    v_no := public.next_voucher_no(p_business, 'journal');

    insert into public.vouchers (business_id, branch_id, financial_year_id, voucher_type, voucher_no,
                                 voucher_date, narration, is_closing, created_by)
    values (p_business, v_branch, p_fy, 'journal', v_no, v_fy.end_date,
            'Closing entries for ' || v_fy.name, true, auth.uid())
    returning id into v_id;

    insert into public.voucher_entries (voucher_id, business_id, account_id, line_no, debit, credit, description)
    select v_id, p_business, x.account_id, (row_number() over (order by x.account_id))::int,
           case when x.net < 0 then -x.net else 0 end,
           case when x.net > 0 then x.net else 0 end,
           'Year-end closing'
    from (
      select e.account_id, sum(e.debit - e.credit) as net
      from public.voucher_entries e
      join public.vouchers v on v.id = e.voucher_id
      join public.accounts a on a.id = e.account_id
      where e.business_id = p_business and v.financial_year_id = p_fy
        and not v.is_closing and a.type in ('income','expense')
      group by e.account_id
      having sum(e.debit - e.credit) <> 0
    ) x;

    if v_sum <> 0 then
      insert into public.voucher_entries (voucher_id, business_id, account_id, line_no, debit, credit, description)
      values (v_id, p_business, v_re, v_cnt + 1,
              case when v_sum > 0 then v_sum else 0 end,
              case when v_sum < 0 then -v_sum else 0 end,
              'Net result transferred to Retained Earnings');
    end if;
  end if;

  update public.financial_years set status = 'closed' where id = p_fy;

  -- Agla saal na ho to khud bana do.
  v_next_start := v_fy.end_date + 1;
  insert into public.financial_years (business_id, name, start_date, end_date)
  values (p_business, public.fy_name(v_next_start), v_next_start,
          (v_next_start + interval '1 year' - interval '1 day')::date)
  on conflict (business_id, start_date) do nothing;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'close', 'financial_year', p_fy,
          jsonb_build_object('closing_voucher_id', v_id, 'net_result', -v_sum));

  return v_id;
end $$;

-- ---------- UPDATED: closing vouchers reverse nahi, P&L mein shamil nahi ------

create or replace function public.reverse_voucher(p_voucher uuid, p_date date, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_orig public.vouchers; v_fy uuid; v_new uuid; v_no int;
begin
  select * into v_orig from public.vouchers where id = p_voucher for update;
  if not found then raise exception 'Voucher not found.'; end if;
  perform public.require_accounting_access(v_orig.business_id);

  if v_orig.is_closing then raise exception 'Year-end closing vouchers cannot be reversed.'; end if;
  if v_orig.status <> 'posted' then raise exception 'This voucher is already reversed.'; end if;
  if v_orig.reverses_voucher_id is not null then
    raise exception 'A reversal voucher cannot be reversed. Post a new voucher instead.';
  end if;
  p_reason := trim(coalesce(p_reason, ''));
  if char_length(p_reason) < 3 then raise exception 'Enter a reason for the reversal.'; end if;
  if p_date is null then raise exception 'Reversal date is required.'; end if;

  if exists (select 1 from public.reconciled_entries r
             join public.voucher_entries e on e.id = r.entry_id where e.voucher_id = v_orig.id) then
    raise exception 'This voucher has bank entries that are already reconciled and cannot be reversed.';
  end if;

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
    and not v.is_closing
    and (p_branch is null or v.branch_id = p_branch)
  group by g.name, a.id, a.code, a.name, a.type
  having sum(e.debit - e.credit) <> 0
  order by a.code;
end $$;

-- ---------- CASH FLOW (direct method) -------------------------------
-- Cash/bank wale vouchers ki dusri lines ko group ke hisab se
-- operating / investing / financing mein baanta jata hai.

create or replace function public.cash_balance(p_business uuid, p_as_of date, p_branch uuid default null)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare v_bal numeric;
begin
  perform public.require_accounting_access(p_business);
  select coalesce(sum(e.debit - e.credit), 0) into v_bal
  from public.voucher_entries e
  join public.accounts a on a.id = e.account_id
  join public.vouchers v on v.id = e.voucher_id
  where e.business_id = p_business and (a.is_cash or a.is_bank)
    and v.voucher_date <= p_as_of and (p_branch is null or v.branch_id = p_branch);
  return v_bal;
end $$;

create or replace function public.cash_flow(p_business uuid, p_from date, p_to date, p_branch uuid default null)
returns table (cf_section text, cf_group text, cf_code text, cf_name text, cf_amount numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_accounting_access(p_business);
  return query
  select (case when g.code = '1500' then 'investing'
               when g.code in ('2500','3000') then 'financing'
               else 'operating' end)::text,
         g.name, a.code, a.name,
         sum(e.credit - e.debit)::numeric
  from public.voucher_entries e
  join public.vouchers v on v.id = e.voucher_id
  join public.accounts a on a.id = e.account_id
  join public.account_groups g on g.id = a.group_id
  where e.business_id = p_business
    and v.voucher_date between p_from and p_to
    and (p_branch is null or v.branch_id = p_branch)
    and not (a.is_cash or a.is_bank)
    and e.voucher_id in (
      select e2.voucher_id from public.voucher_entries e2
      join public.accounts a2 on a2.id = e2.account_id
      where e2.business_id = p_business and (a2.is_cash or a2.is_bank)
    )
  group by g.code, g.name, a.id, a.code, a.name
  having sum(e.credit - e.debit) <> 0
  order by 1, a.code;
end $$;

-- ---------- BANK RECONCILIATION -------------------------------------

create or replace function public.bank_reconciled_balance(p_business uuid, p_account uuid)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare v_bal numeric;
begin
  perform public.require_accounting_access(p_business);
  select coalesce(sum(e.debit - e.credit), 0) into v_bal
  from public.reconciled_entries r
  join public.voucher_entries e on e.id = r.entry_id
  where r.business_id = p_business and r.account_id = p_account;
  return v_bal;
end $$;

create or replace function public.bank_unreconciled(p_business uuid, p_account uuid)
returns table (bu_entry_id uuid, bu_date date, bu_voucher_id uuid, bu_voucher_type text,
               bu_voucher_no int, bu_narration text, bu_debit numeric, bu_credit numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_accounting_access(p_business);
  return query
  select e.id, v.voucher_date, v.id, v.voucher_type, v.voucher_no,
         coalesce(nullif(e.description, ''), v.narration), e.debit, e.credit
  from public.voucher_entries e
  join public.vouchers v on v.id = e.voucher_id
  where e.business_id = p_business and e.account_id = p_account
    and not exists (select 1 from public.reconciled_entries r where r.entry_id = e.id)
  order by v.voucher_date, v.created_at, e.line_no
  limit 1000;
end $$;

create or replace function public.reconcile_bank(
  p_business uuid, p_account uuid, p_date date, p_statement_balance numeric, p_entry_ids uuid[]
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_prev numeric; v_new numeric; v_n int; v_valid int; v_id uuid;
begin
  perform public.require_accounting_access(p_business);

  if not exists (select 1 from public.accounts a
                 where a.id = p_account and a.business_id = p_business and a.is_bank) then
    raise exception 'Choose a bank account.';
  end if;
  if p_date is null or p_statement_balance is null then
    raise exception 'Statement date and balance are required.';
  end if;
  if p_entry_ids is null or coalesce(array_length(p_entry_ids, 1), 0) = 0 then
    raise exception 'Select at least one entry to reconcile.';
  end if;
  if round(p_statement_balance, 2) <> p_statement_balance then
    raise exception 'Use at most 2 decimal places.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_account::text));

  v_n := array_length(p_entry_ids, 1);
  if (select count(distinct x) from unnest(p_entry_ids) x) <> v_n then
    raise exception 'Duplicate entries selected.';
  end if;

  select count(*), coalesce(sum(e.debit - e.credit), 0) into v_valid, v_new
  from public.voucher_entries e
  join public.vouchers v on v.id = e.voucher_id
  where e.id = any(p_entry_ids) and e.account_id = p_account and e.business_id = p_business
    and v.voucher_date <= p_date
    and not exists (select 1 from public.reconciled_entries r where r.entry_id = e.id);
  if v_valid <> v_n then
    raise exception 'Some selected entries are invalid, already reconciled, or dated after the statement date.';
  end if;

  v_prev := public.bank_reconciled_balance(p_business, p_account);
  if round(p_statement_balance, 2) <> round(v_prev + v_new, 2) then
    raise exception 'Not reconciled. Statement balance is % but cleared book balance is %.',
      p_statement_balance, round(v_prev + v_new, 2);
  end if;

  insert into public.bank_reconciliations (business_id, account_id, statement_date, statement_balance, entries_count, created_by)
  values (p_business, p_account, p_date, p_statement_balance, v_n, auth.uid())
  returning id into v_id;

  insert into public.reconciled_entries (entry_id, reconciliation_id, business_id, account_id)
  select x, v_id, p_business, p_account from unnest(p_entry_ids) x;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'reconcile', 'bank_reconciliation', v_id,
          jsonb_build_object('account_id', p_account, 'date', p_date, 'entries', v_n));
  return v_id;
end $$;

-- ---------- RLS + GRANTS --------------------------------------------

alter table public.bank_reconciliations enable row level security;
alter table public.reconciled_entries   enable row level security;

create policy bank_recon_select on public.bank_reconciliations for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));
create policy reconciled_entries_select on public.reconciled_entries for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));

revoke all on public.bank_reconciliations, public.reconciled_entries from anon;
revoke insert, update, delete on public.bank_reconciliations, public.reconciled_entries from authenticated;

revoke execute on function
  public.fy_name(date),
  public.create_financial_year(uuid, date),
  public.close_financial_year(uuid, uuid),
  public.cash_balance(uuid, date, uuid),
  public.cash_flow(uuid, date, date, uuid),
  public.bank_reconciled_balance(uuid, uuid),
  public.bank_unreconciled(uuid, uuid),
  public.reconcile_bank(uuid, uuid, date, numeric, uuid[])
from public, anon, authenticated;

grant execute on function
  public.create_financial_year(uuid, date),
  public.close_financial_year(uuid, uuid),
  public.cash_balance(uuid, date, uuid),
  public.cash_flow(uuid, date, date, uuid),
  public.bank_reconciled_balance(uuid, uuid),
  public.bank_unreconciled(uuid, uuid),
  public.reconcile_bank(uuid, uuid, date, numeric, uuid[])
to authenticated;
