-- =====================================================================
-- Rising Ledger | Phase 5a | Migration 005 - Team, roles, permissions, branches
-- 001..004 ke BAAD chalayein. (supabase_full_setup.sql mein shamil hai.)
--
-- NOTE: Is migration mein purane functions (post_voucher, reports, invoices...)
-- ke "owner/manager/accountant" wale check ko naye permission check se badla
-- jata hai. Ye kaam is file ke andar helper functions se hota hai (pg_get_functiondef
-- + replace); aakhir mein self-check hai jo confirm karta hai ke koi purana check
-- baqi nahi raha.
-- =====================================================================

-- ---------- CONSTANTS ------------------------------------------------

create or replace function public.permission_resources()
returns text[] language sql immutable as $$
  select array['vouchers','accounts','reports','banking','financial_years','parties',
               'inventory','sales','purchases','branches','team','audit']
$$;

create or replace function public.permission_actions()
returns text[] language sql immutable as $$
  select array['view','create','edit','delete','approve','export','print']
$$;

-- ---------- TABLES ---------------------------------------------------

create table public.business_roles (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  code        text,                       -- system roles ke liye: owner, manager, ...
  name        text not null check (char_length(name) between 2 and 60),
  is_system   boolean not null default false,
  created_at  timestamptz not null default now()
);
create unique index business_roles_name_key on public.business_roles (business_id, lower(name));
create unique index business_roles_code_key on public.business_roles (business_id, code) where code is not null;

create table public.role_permissions (
  role_id     uuid not null references public.business_roles(id) on delete cascade,
  resource    text not null check (resource = any (public.permission_resources())),
  can_view    boolean not null default false,
  can_create  boolean not null default false,
  can_edit    boolean not null default false,
  can_delete  boolean not null default false,
  can_approve boolean not null default false,
  can_export  boolean not null default false,
  can_print   boolean not null default false,
  primary key (role_id, resource)
);

alter table public.business_members add column role_id uuid references public.business_roles(id);

-- Member kisi branch tak mehdood ho to yahan rows hoti hain; rows na hon to sab branches.
create table public.member_branches (
  member_id uuid not null references public.business_members(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  primary key (member_id, branch_id)
);

create table public.business_invitations (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  email       text not null,
  role_id     uuid not null references public.business_roles(id),
  invited_by  uuid not null references auth.users(id),
  status      text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references auth.users(id)
);
create unique index business_invitations_pending_key
  on public.business_invitations (business_id, lower(email)) where status = 'pending';

create unique index branches_name_key on public.branches (business_id, lower(name));

-- ---------- PERMISSION HELPERS --------------------------------------

create or replace function public.has_permission(p_business uuid, p_resource text, p_action text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.business_members m
    join public.profiles p on p.id = m.user_id
    join public.business_roles r on r.id = m.role_id
    where m.business_id = p_business and m.user_id = auth.uid()
      and m.is_active and p.status = 'active'
      and (
        r.code = 'owner'
        or exists (
          select 1 from public.role_permissions rp
          where rp.role_id = r.id and rp.resource = p_resource
            and case p_action
                  when 'view'    then rp.can_view
                  when 'create'  then rp.can_create
                  when 'edit'    then rp.can_edit
                  when 'delete'  then rp.can_delete
                  when 'approve' then rp.can_approve
                  when 'export'  then rp.can_export
                  when 'print'   then rp.can_print
                  else false end
        )
      )
  )
$$;

create or replace function public.require_permission(p_business uuid, p_resource text, p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if not public.has_permission(p_business, p_resource, p_action) then
    raise exception 'You do not have permission to % %.', p_action, replace(p_resource, '_', ' ');
  end if;
end $$;

-- NULL = sab branches, warna member ki allowed branches.
create or replace function public.allowed_branches(p_business uuid)
returns uuid[] language sql stable security definer set search_path = public as $$
  select case when count(mb.branch_id) = 0 then null else array_agg(mb.branch_id) end
  from public.business_members m
  left join public.member_branches mb on mb.member_id = m.id
  where m.business_id = p_business and m.user_id = auth.uid() and m.is_active
  group by m.id
$$;

create or replace function public.branch_allowed(p_business uuid, p_branch uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select a is null or p_branch = any (a) from (select public.allowed_branches(p_business) as a) s), true)
$$;

create or replace function public.enforce_branch(p_business uuid, p_branch uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_allowed uuid[];
begin
  v_allowed := public.allowed_branches(p_business);
  if v_allowed is null then return p_branch; end if;
  if p_branch is null then
    if array_length(v_allowed, 1) = 1 then return v_allowed[1]; end if;
    raise exception 'Choose one of your branches for this report.';
  end if;
  if p_branch = any (v_allowed) then return p_branch; end if;
  raise exception 'You do not have access to this branch.';
end $$;

-- Posting ke waqt branch chunna: restricted member ke liye uski branch.
create or replace function public.resolve_branch(p_business uuid, p_branch uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid; v_allowed uuid[];
begin
  v_allowed := public.allowed_branches(p_business);
  if p_branch is null then
    if v_allowed is not null then
      if array_length(v_allowed, 1) = 1 then
        v := v_allowed[1];
      else
        select id into v from public.branches
        where business_id = p_business and is_head_office and is_active and id = any (v_allowed) limit 1;
        if v is null then raise exception 'Choose a branch.'; end if;
      end if;
    else
      select id into v from public.branches where business_id = p_business and is_head_office and is_active limit 1;
    end if;
  else
    select id into v from public.branches where id = p_branch and business_id = p_business and is_active;
  end if;
  if v is null then raise exception 'Choose a valid branch.'; end if;
  if v_allowed is not null and not (v = any (v_allowed)) then
    raise exception 'You do not have access to this branch.';
  end if;
  return v;
end $$;

create or replace function public.owner_plan(p_business uuid)
returns public.plans language plpgsql stable security definer set search_path = public as $$
declare v_plan public.plans; v_owner uuid;
begin
  select owner_id into v_owner from public.businesses where id = p_business;
  select * into v_plan from public.get_user_plan(v_owner);
  return v_plan;
end $$;

-- ---------- ROLE SEEDING --------------------------------------------

create or replace function public.validate_permissions(p_perms jsonb)
returns void language plpgsql immutable as $$
declare r record; a text;
begin
  if p_perms is null or jsonb_typeof(p_perms) <> 'object' then
    raise exception 'Permissions must be an object.';
  end if;
  for r in select key, value from jsonb_each(p_perms) loop
    if not (r.key = any (public.permission_resources())) then
      raise exception 'Unknown permission area: %.', r.key;
    end if;
    if jsonb_typeof(r.value) <> 'array' then
      raise exception 'Permissions for % must be a list.', r.key;
    end if;
    for a in select jsonb_array_elements_text(r.value) loop
      if not (a = any (public.permission_actions())) then
        raise exception 'Unknown action: %.', a;
      end if;
    end loop;
  end loop;
end $$;

create or replace function public.set_role_permissions(p_role uuid, p_perms jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.validate_permissions(p_perms);
  delete from public.role_permissions where role_id = p_role;
  insert into public.role_permissions (role_id, resource, can_view, can_create, can_edit, can_delete, can_approve, can_export, can_print)
  select p_role, e.key,
         e.value ? 'view', e.value ? 'create', e.value ? 'edit', e.value ? 'delete',
         e.value ? 'approve', e.value ? 'export', e.value ? 'print'
  from jsonb_each(p_perms) e;
end $$;

create or replace function public.seed_business_roles(p_business uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_all jsonb := '["view","create","edit","delete","approve","export","print"]'::jsonb;
  v_view jsonb := '["view"]'::jsonb;
  v_id uuid;
begin
  if exists (select 1 from public.business_roles where business_id = p_business) then return; end if;

  insert into public.business_roles (business_id, code, name, is_system) values (p_business, 'owner', 'Owner', true);

  insert into public.business_roles (business_id, code, name, is_system) values (p_business, 'manager', 'Manager', true) returning id into v_id;
  perform public.set_role_permissions(v_id, jsonb_build_object(
    'vouchers', v_all, 'accounts', v_all, 'reports', v_all, 'banking', v_all, 'financial_years', v_all,
    'parties', v_all, 'inventory', v_all, 'sales', v_all, 'purchases', v_all, 'branches', v_all,
    'team', v_view, 'audit', v_view));

  insert into public.business_roles (business_id, code, name, is_system) values (p_business, 'accountant', 'Accountant', true) returning id into v_id;
  perform public.set_role_permissions(v_id, jsonb_build_object(
    'vouchers', v_all, 'accounts', v_all, 'reports', v_all, 'banking', v_all,
    'parties', v_all, 'inventory', v_all, 'sales', v_all, 'purchases', v_all,
    'financial_years', v_view, 'branches', v_view));

  insert into public.business_roles (business_id, code, name, is_system) values (p_business, 'salesman', 'Salesman', true) returning id into v_id;
  perform public.set_role_permissions(v_id, jsonb_build_object(
    'sales', '["view","create","print"]'::jsonb,
    'parties', '["view","create","edit"]'::jsonb,
    'inventory', v_view));

  insert into public.business_roles (business_id, code, name, is_system) values (p_business, 'cashier', 'Cashier', true) returning id into v_id;
  perform public.set_role_permissions(v_id, jsonb_build_object(
    'sales', '["view","create","print"]'::jsonb,
    'parties', '["view","create"]'::jsonb,
    'inventory', v_view));

  insert into public.business_roles (business_id, code, name, is_system) values (p_business, 'store_keeper', 'Store keeper', true) returning id into v_id;
  perform public.set_role_permissions(v_id, jsonb_build_object(
    'inventory', '["view","create","edit","print"]'::jsonb,
    'purchases', '["view","create","print"]'::jsonb,
    'parties', v_view));
end $$;

create or replace function public.on_business_created_roles()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_business_roles(new.id);
  return new;
end $$;

create trigger businesses_seed_roles after insert on public.businesses
for each row execute function public.on_business_created_roles();

-- ---------- BACKFILL EXISTING DATA ----------------------------------

select public.seed_business_roles(id) from public.businesses;

update public.business_members m
set role_id = r.id
from public.business_roles r
where r.business_id = m.business_id and r.code = m.role and m.role_id is null;

alter table public.business_members alter column role_id set not null;

-- ---------- REWRITE OLD FUNCTIONS TO USE PERMISSIONS ----------------

create or replace function pg_temp.rewrite_re(p_sig regprocedure, p_pattern text, p_replacement text)
returns void language plpgsql as $$
declare v_def text; v_new text;
begin
  v_def := pg_get_functiondef(p_sig);
  v_new := regexp_replace(v_def, p_pattern, p_replacement, 'g');
  if v_new = v_def then
    raise exception 'rewrite: pattern % not found in %', p_pattern, p_sig;
  end if;
  execute v_new;
end $$;

create or replace function pg_temp.rewrite_txt(p_sig regprocedure, p_old text, p_new text)
returns void language plpgsql as $$
declare v_def text; v_new text;
begin
  v_def := pg_get_functiondef(p_sig);
  if position(p_old in v_def) = 0 then
    raise exception 'rewrite: text % not found in %', p_old, p_sig;
  end if;
  v_new := replace(v_def, p_old, p_new);
  execute v_new;
end $$;

-- require_accounting_access(...) -> require_permission(..., resource, action)
create or replace function pg_temp.perm(p_sig regprocedure, p_resource text, p_action text)
returns void language plpgsql as $$
begin
  perform pg_temp.rewrite_re(p_sig,
    'perform public\.require_accounting_access\(([^)]*)\);',
    'perform public.require_permission(\1, ''' || p_resource || ''', ''' || p_action || ''');');
end $$;

do $$
declare v_def text;
begin
  -- 1) Posting aur reversal ke "core" versions (permission check ke baghair, sirf andar se call hote hain).
  v_def := pg_get_functiondef('public.post_voucher(uuid,uuid,text,date,text,jsonb)'::regprocedure);
  v_def := replace(v_def, 'FUNCTION public.post_voucher(', 'FUNCTION public._post_voucher_core(');
  v_def := regexp_replace(v_def, 'perform public\.require_accounting_access\([^)]*\);', '', 'g');
  execute v_def;

  v_def := pg_get_functiondef('public.reverse_voucher(uuid,date,text)'::regprocedure);
  v_def := replace(v_def, 'FUNCTION public.reverse_voucher(', 'FUNCTION public._reverse_voucher_core(');
  v_def := regexp_replace(v_def, 'perform public\.require_accounting_access\([^)]*\);', '', 'g');
  execute v_def;
end $$;

-- 2) Public wrappers
create or replace function public.post_voucher(
  p_business uuid, p_branch uuid, p_type text, p_date date, p_narration text, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform public.require_permission(p_business, 'vouchers', 'create');
  return public._post_voucher_core(p_business, p_branch, p_type, p_date, p_narration, p_lines);
end $$;

create or replace function public.reverse_voucher(p_voucher uuid, p_date date, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_b uuid; v_branch uuid;
begin
  select business_id, branch_id into v_b, v_branch from public.vouchers where id = p_voucher;
  if v_b is null then raise exception 'Voucher not found.'; end if;
  perform public.require_permission(v_b, 'vouchers', 'delete');
  if not public.branch_allowed(v_b, v_branch) then raise exception 'You do not have access to this branch.'; end if;
  return public._reverse_voucher_core(p_voucher, p_date, p_reason);
end $$;

do $$
begin
  -- 3) Chart of accounts
  perform pg_temp.perm('public.create_account(uuid,uuid,text,text)'::regprocedure, 'accounts', 'create');
  perform pg_temp.perm('public.update_account(uuid,text,boolean)'::regprocedure, 'accounts', 'edit');

  -- 4) Reports (+ branch enforcement)
  perform pg_temp.perm('public.trial_balance(uuid,date,uuid)'::regprocedure, 'reports', 'view');
  perform pg_temp.perm('public.general_ledger(uuid,uuid,date,date,uuid)'::regprocedure, 'reports', 'view');
  perform pg_temp.perm('public.profit_and_loss(uuid,date,date,uuid)'::regprocedure, 'reports', 'view');
  perform pg_temp.perm('public.balance_sheet(uuid,date,uuid)'::regprocedure, 'reports', 'view');
  perform pg_temp.perm('public.cash_flow(uuid,date,date,uuid)'::regprocedure, 'reports', 'view');
  perform pg_temp.perm('public.cash_balance(uuid,date,uuid)'::regprocedure, 'reports', 'view');
  perform pg_temp.perm('public.stock_report(uuid,uuid)'::regprocedure, 'inventory', 'view');

  perform pg_temp.rewrite_txt('public.trial_balance(uuid,date,uuid)'::regprocedure,
    'require_permission(p_business, ''reports'', ''view'');', 'require_permission(p_business, ''reports'', ''view'');
  p_branch := public.enforce_branch(p_business, p_branch);');
  perform pg_temp.rewrite_txt('public.general_ledger(uuid,uuid,date,date,uuid)'::regprocedure,
    'require_permission(p_business, ''reports'', ''view'');', 'require_permission(p_business, ''reports'', ''view'');
  p_branch := public.enforce_branch(p_business, p_branch);');
  perform pg_temp.rewrite_txt('public.profit_and_loss(uuid,date,date,uuid)'::regprocedure,
    'require_permission(p_business, ''reports'', ''view'');', 'require_permission(p_business, ''reports'', ''view'');
  p_branch := public.enforce_branch(p_business, p_branch);');
  perform pg_temp.rewrite_txt('public.balance_sheet(uuid,date,uuid)'::regprocedure,
    'require_permission(p_business, ''reports'', ''view'');', 'require_permission(p_business, ''reports'', ''view'');
  p_branch := public.enforce_branch(p_business, p_branch);');
  perform pg_temp.rewrite_txt('public.cash_flow(uuid,date,date,uuid)'::regprocedure,
    'require_permission(p_business, ''reports'', ''view'');', 'require_permission(p_business, ''reports'', ''view'');
  p_branch := public.enforce_branch(p_business, p_branch);');
  perform pg_temp.rewrite_txt('public.cash_balance(uuid,date,uuid)'::regprocedure,
    'require_permission(p_business, ''reports'', ''view'');', 'require_permission(p_business, ''reports'', ''view'');
  p_branch := public.enforce_branch(p_business, p_branch);');
  perform pg_temp.rewrite_txt('public.stock_report(uuid,uuid)'::regprocedure,
    'require_permission(p_business, ''inventory'', ''view'');', 'require_permission(p_business, ''inventory'', ''view'');
  p_branch := public.enforce_branch(p_business, p_branch);');

  -- 5) Banking
  perform pg_temp.perm('public.bank_reconciled_balance(uuid,uuid)'::regprocedure, 'banking', 'view');
  perform pg_temp.perm('public.bank_unreconciled(uuid,uuid)'::regprocedure, 'banking', 'view');
  perform pg_temp.perm('public.reconcile_bank(uuid,uuid,date,numeric,uuid[])'::regprocedure, 'banking', 'create');

  -- 6) Financial years
  perform pg_temp.rewrite_re('public.create_financial_year(uuid,date)'::regprocedure,
    'public\.has_business_role\(p_business, array\[''owner'',''manager''\]\)',
    'public.has_permission(p_business, ''financial_years'', ''create'')');
  perform pg_temp.rewrite_re('public.close_financial_year(uuid,uuid)'::regprocedure,
    'public\.has_business_role\(p_business, array\[''owner'',''manager''\]\)',
    'public.has_permission(p_business, ''financial_years'', ''approve'')');

  perform pg_temp.rewrite_txt('public.create_financial_year(uuid,date)'::regprocedure,
    'Only the owner or a manager can create a financial year.', 'You do not have permission to create a financial year.');
  perform pg_temp.rewrite_txt('public.close_financial_year(uuid,uuid)'::regprocedure,
    'Only the owner or a manager can close a financial year.', 'You do not have permission to close a financial year.');

  -- 7) Parties
  perform pg_temp.perm('public.create_party(uuid,text,text,text,text,text)'::regprocedure, 'parties', 'create');
  perform pg_temp.perm('public.update_party(uuid,text,text,text,text,boolean)'::regprocedure, 'parties', 'edit');
  perform pg_temp.perm('public.record_party_payment(uuid,uuid,uuid,text,uuid,numeric,date,text)'::regprocedure, 'parties', 'create');
  perform pg_temp.perm('public.party_balances(uuid,date)'::regprocedure, 'parties', 'view');
  perform pg_temp.perm('public.party_ledger(uuid,uuid,date,date)'::regprocedure, 'parties', 'view');

  -- 8) Products / stock
  perform pg_temp.perm('public.create_product(uuid,text,text,text,numeric,numeric)'::regprocedure, 'inventory', 'create');
  perform pg_temp.perm('public.update_product(uuid,text,text,numeric,numeric,boolean)'::regprocedure, 'inventory', 'edit');
  perform pg_temp.perm('public.adjust_stock(uuid,uuid,uuid,numeric,numeric,date,text)'::regprocedure, 'inventory', 'edit');

  -- 9) Invoices
  perform pg_temp.perm('public.post_sale(uuid,uuid,uuid,date,jsonb,numeric,uuid,text)'::regprocedure, 'sales', 'create');
  perform pg_temp.perm('public.post_purchase(uuid,uuid,uuid,date,jsonb,numeric,uuid,text)'::regprocedure, 'purchases', 'create');
  perform pg_temp.perm('public.void_invoice(uuid,date,text)'::regprocedure, 'sales', 'delete');
  perform pg_temp.rewrite_txt('public.void_invoice(uuid,date,text)'::regprocedure,
    'perform public.require_permission(v_inv.business_id, ''sales'', ''delete'');',
    'perform public.require_permission(v_inv.business_id, case when v_inv.invoice_type = ''sale'' then ''sales'' else ''purchases'' end, ''delete'');
  if not public.branch_allowed(v_inv.business_id, v_inv.branch_id) then
    raise exception ''You do not have access to this branch.'';
  end if;');

  -- 10) Andar ke calls: voucher posting / reversal core se (invoice banane wale ko voucher permission nahi chahiye)
  perform pg_temp.rewrite_txt('public.post_sale(uuid,uuid,uuid,date,jsonb,numeric,uuid,text)'::regprocedure, 'public.post_voucher(', 'public._post_voucher_core(');
  perform pg_temp.rewrite_txt('public.post_purchase(uuid,uuid,uuid,date,jsonb,numeric,uuid,text)'::regprocedure, 'public.post_voucher(', 'public._post_voucher_core(');
  perform pg_temp.rewrite_txt('public.adjust_stock(uuid,uuid,uuid,numeric,numeric,date,text)'::regprocedure, 'public.post_voucher(', 'public._post_voucher_core(');
  perform pg_temp.rewrite_txt('public.record_party_payment(uuid,uuid,uuid,text,uuid,numeric,date,text)'::regprocedure, 'public.post_voucher(', 'public._post_voucher_core(');
  perform pg_temp.rewrite_txt('public.void_invoice(uuid,date,text)'::regprocedure, 'public.reverse_voucher(', 'public._reverse_voucher_core(');

  -- 11) create_business: owner ko role_id ke saath member banao
  perform pg_temp.rewrite_txt('public.create_business(text,uuid,text,text,text,text,text,text,text,text,integer,text,text)'::regprocedure,
    'insert into public.business_members (business_id, user_id, role) values (v_id, v_uid, ''owner'');',
    'insert into public.business_members (business_id, user_id, role_id)
  select v_id, v_uid, r.id from public.business_roles r where r.business_id = v_id and r.code = ''owner'';');
end $$;

-- ---------- RLS: purani policies hata kar nayi ----------------------

drop policy fy_select               on public.financial_years;
drop policy account_groups_select   on public.account_groups;
drop policy accounts_select         on public.accounts;
drop policy vouchers_select         on public.vouchers;
drop policy voucher_entries_select  on public.voucher_entries;
drop policy bank_recon_select       on public.bank_reconciliations;
drop policy reconciled_entries_select on public.reconciled_entries;
drop policy parties_select          on public.parties;
drop policy products_select         on public.products;
drop policy stock_balances_select   on public.stock_balances;
drop policy stock_movements_select  on public.stock_movements;
drop policy invoices_select         on public.invoices;
drop policy invoice_lines_select    on public.invoice_lines;
drop policy audit_logs_select       on public.audit_logs;
drop policy branches_select         on public.branches;

create policy fy_select on public.financial_years for select to authenticated
  using (public.is_business_member(business_id));

create policy account_groups_select on public.account_groups for select to authenticated
  using (public.has_permission(business_id, 'accounts', 'view') or public.has_permission(business_id, 'vouchers', 'create'));

create policy accounts_select on public.accounts for select to authenticated
  using (
    public.has_permission(business_id, 'accounts', 'view')
    or public.has_permission(business_id, 'vouchers', 'create')
    or ((is_cash or is_bank) and (
          public.has_permission(business_id, 'sales', 'create')
          or public.has_permission(business_id, 'purchases', 'create')
          or public.has_permission(business_id, 'parties', 'create')))
  );

create policy vouchers_select on public.vouchers for select to authenticated
  using (public.has_permission(business_id, 'vouchers', 'view') and public.branch_allowed(business_id, branch_id));

create policy voucher_entries_select on public.voucher_entries for select to authenticated
  using (public.has_permission(business_id, 'vouchers', 'view')
         and exists (select 1 from public.vouchers v where v.id = voucher_id));

create policy bank_recon_select on public.bank_reconciliations for select to authenticated
  using (public.has_permission(business_id, 'banking', 'view'));
create policy reconciled_entries_select on public.reconciled_entries for select to authenticated
  using (public.has_permission(business_id, 'banking', 'view'));

create policy parties_select on public.parties for select to authenticated
  using (public.has_permission(business_id, 'parties', 'view'));
create policy products_select on public.products for select to authenticated
  using (public.has_permission(business_id, 'inventory', 'view'));
create policy stock_balances_select on public.stock_balances for select to authenticated
  using (public.has_permission(business_id, 'inventory', 'view') and public.branch_allowed(business_id, branch_id));
create policy stock_movements_select on public.stock_movements for select to authenticated
  using (public.has_permission(business_id, 'inventory', 'view') and public.branch_allowed(business_id, branch_id));

create policy invoices_select on public.invoices for select to authenticated
  using (
    public.branch_allowed(business_id, branch_id)
    and case when invoice_type = 'sale'
             then public.has_permission(business_id, 'sales', 'view')
             else public.has_permission(business_id, 'purchases', 'view') end
  );
create policy invoice_lines_select on public.invoice_lines for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_id));

create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.has_permission(business_id, 'audit', 'view') or public.is_super_admin());

create policy branches_select on public.branches for select to authenticated
  using (public.is_business_member(business_id) and public.branch_allowed(business_id, id));

alter table public.business_roles       enable row level security;
alter table public.role_permissions     enable row level security;
alter table public.member_branches      enable row level security;
alter table public.business_invitations enable row level security;

create policy business_roles_select on public.business_roles for select to authenticated
  using (public.is_business_member(business_id));
create policy role_permissions_select on public.role_permissions for select to authenticated
  using (exists (select 1 from public.business_roles r where r.id = role_id));
create policy business_invitations_select on public.business_invitations for select to authenticated
  using (public.has_permission(business_id, 'team', 'view'));
-- member_branches par koi select policy nahi: sirf functions padhte hain.

-- is_business_owner ab role_id se
create or replace function public.is_business_owner(p_business uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.business_members m
    join public.profiles p on p.id = m.user_id
    join public.business_roles r on r.id = m.role_id
    where m.business_id = p_business and m.user_id = auth.uid()
      and r.code = 'owner' and m.is_active and p.status = 'active'
  )
$$;

-- Purani column aur purane helpers khatam
alter table public.business_members drop column role;
drop function public.has_business_role(uuid, text[]);
drop function public.require_accounting_access(uuid);

-- Self-check: koi function purane helpers par nirbhar na reh gaya ho
do $$
declare r record; n int := 0;
begin
  for r in
    select p.oid, p.proname
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.prokind = 'f'
  loop
    if pg_get_functiondef(r.oid) like '%require_accounting_access%'
       or pg_get_functiondef(r.oid) like '%has_business_role%' then
      n := n + 1;
      raise warning 'Still uses old permission helpers: %', r.proname;
    end if;
  end loop;
  if n > 0 then
    raise exception 'Migration 005 self-check failed: % function(s) still use the old permission helpers', n;
  end if;
end $$;

-- ---------- TEAM FUNCTIONS (owner-only changes) ---------------------

create or replace function public.my_access(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_role public.business_roles; v_perms jsonb;
begin
  select r.* into v_role
  from public.business_members m
  join public.business_roles r on r.id = m.role_id
  join public.profiles p on p.id = m.user_id
  where m.business_id = p_business and m.user_id = auth.uid() and m.is_active and p.status = 'active';
  if not found then return null; end if;

  if v_role.code = 'owner' then
    select jsonb_object_agg(x, to_jsonb(public.permission_actions())) into v_perms
    from unnest(public.permission_resources()) x;
  else
    select coalesce(jsonb_object_agg(rp.resource, to_jsonb(array_remove(array[
             case when rp.can_view then 'view' end, case when rp.can_create then 'create' end,
             case when rp.can_edit then 'edit' end, case when rp.can_delete then 'delete' end,
             case when rp.can_approve then 'approve' end, case when rp.can_export then 'export' end,
             case when rp.can_print then 'print' end], null))), '{}'::jsonb)
    into v_perms
    from public.role_permissions rp where rp.role_id = v_role.id;
  end if;

  return jsonb_build_object('role', v_role.name, 'is_owner', v_role.code = 'owner', 'permissions', v_perms,
                            'branch_ids', public.allowed_branches(p_business));
end $$;

create or replace function public.team_members(p_business uuid)
returns table (tm_member_id uuid, tm_user_id uuid, tm_name text, tm_email text, tm_role_id uuid,
               tm_role_name text, tm_role_code text, tm_active boolean, tm_joined timestamptz,
               tm_last_login timestamptz, tm_branch_ids uuid[])
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_permission(p_business, 'team', 'view');
  return query
  select m.id, m.user_id, p.full_name, p.email, m.role_id, r.name, r.code, m.is_active, m.created_at,
         p.last_login_at,
         coalesce((select array_agg(mb.branch_id) from public.member_branches mb where mb.member_id = m.id), '{}'::uuid[])
  from public.business_members m
  join public.profiles p on p.id = m.user_id
  join public.business_roles r on r.id = m.role_id
  where m.business_id = p_business
  order by (r.code = 'owner') desc, p.full_name;
end $$;

create or replace function public.invite_member(p_business uuid, p_email text, p_role_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(coalesce(p_email, ''))); v_plan public.plans; v_count int; v_id uuid;
begin
  if not public.is_business_owner(p_business) then raise exception 'Only the owner can invite team members.'; end if;
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Enter a valid email address.'; end if;
  if not exists (select 1 from public.business_roles r where r.id = p_role_id and r.business_id = p_business and r.code is distinct from 'owner') then
    raise exception 'Choose a role.';
  end if;
  if exists (select 1 from public.business_members m join auth.users u on u.id = m.user_id
             where m.business_id = p_business and lower(u.email) = v_email) then
    raise exception 'This person is already on your team.';
  end if;

  v_plan := public.owner_plan(p_business);
  if v_plan.max_users is not null then
    select (select count(*) from public.business_members where business_id = p_business and is_active)
         + (select count(*) from public.business_invitations where business_id = p_business and status = 'pending' and expires_at > now())
    into v_count;
    if v_count >= v_plan.max_users then
      raise exception 'Your % plan allows % user(s) including pending invitations. Upgrade your plan to add more.', v_plan.name, v_plan.max_users;
    end if;
  end if;

  begin
    insert into public.business_invitations (business_id, email, role_id, invited_by)
    values (p_business, v_email, p_role_id, auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'An invitation to % is already pending.', v_email;
  end;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'invite', 'team', v_id, jsonb_build_object('email', v_email, 'role_id', p_role_id));
  return v_id;
end $$;

create or replace function public.cancel_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_inv public.business_invitations;
begin
  select * into v_inv from public.business_invitations where id = p_invitation;
  if not found then raise exception 'Invitation not found.'; end if;
  if not public.is_business_owner(v_inv.business_id) then raise exception 'Only the owner can cancel invitations.'; end if;
  update public.business_invitations set status = 'cancelled' where id = p_invitation and status = 'pending';
  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_inv.business_id, auth.uid(), 'cancel_invite', 'team', p_invitation, jsonb_build_object('email', v_inv.email));
end $$;

create or replace function public.my_invitations()
returns table (mi_id uuid, mi_business_id uuid, mi_business_name text, mi_role_name text,
               mi_created timestamptz, mi_expires timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_email text;
begin
  select lower(u.email) into v_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null then return; end if;
  return query
  select i.id, i.business_id, b.name, r.name, i.created_at, i.expires_at
  from public.business_invitations i
  join public.businesses b on b.id = i.business_id
  join public.business_roles r on r.id = i.role_id
  where lower(i.email) = v_email and i.status = 'pending' and i.expires_at > now()
  order by i.created_at desc;
end $$;

create or replace function public.accept_invitation(p_invitation uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_inv public.business_invitations; v_email text; v_plan public.plans; v_active int; v_member uuid;
begin
  if auth.uid() is null then raise exception 'You must be signed in.'; end if;
  select lower(u.email) into v_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null then raise exception 'Verify your email first.'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and status = 'active') then
    raise exception 'Your account is not active.';
  end if;

  select * into v_inv from public.business_invitations where id = p_invitation for update;
  if not found or lower(v_inv.email) <> v_email then raise exception 'Invitation not found.'; end if;
  if v_inv.status <> 'pending' then raise exception 'This invitation is no longer available.'; end if;
  if v_inv.expires_at <= now() then raise exception 'This invitation has expired. Ask the owner to send a new one.'; end if;
  if exists (select 1 from public.business_members where business_id = v_inv.business_id and user_id = auth.uid()) then
    raise exception 'You are already a member of this business.';
  end if;

  v_plan := public.owner_plan(v_inv.business_id);
  select count(*) into v_active from public.business_members where business_id = v_inv.business_id and is_active;
  if v_plan.max_users is not null and v_active >= v_plan.max_users then
    raise exception 'This business has reached its user limit. Ask the owner to upgrade the plan.';
  end if;

  insert into public.business_members (business_id, user_id, role_id)
  values (v_inv.business_id, auth.uid(), v_inv.role_id) returning id into v_member;
  update public.business_invitations set status = 'accepted', accepted_by = auth.uid() where id = p_invitation;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_inv.business_id, auth.uid(), 'join', 'team', v_member, jsonb_build_object('email', v_email));
  return v_inv.business_id;
end $$;

create or replace function public.decline_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  select lower(u.email) into v_email from auth.users u where u.id = auth.uid();
  update public.business_invitations set status = 'declined'
  where id = p_invitation and lower(email) = v_email and status = 'pending';
end $$;

create or replace function public.set_member_role(p_member uuid, p_role_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_m public.business_members; v_cur text;
begin
  select * into v_m from public.business_members where id = p_member;
  if not found then raise exception 'Member not found.'; end if;
  if not public.is_business_owner(v_m.business_id) then raise exception 'Only the owner can change roles.'; end if;
  select code into v_cur from public.business_roles where id = v_m.role_id;
  if v_cur = 'owner' then raise exception 'The owner role cannot be changed.'; end if;
  if not exists (select 1 from public.business_roles r where r.id = p_role_id and r.business_id = v_m.business_id and r.code is distinct from 'owner') then
    raise exception 'Choose a role.';
  end if;
  update public.business_members set role_id = p_role_id where id = p_member;
  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_m.business_id, auth.uid(), 'change_role', 'team', p_member, jsonb_build_object('role_id', p_role_id));
end $$;

create or replace function public.set_member_active(p_member uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_m public.business_members; v_cur text; v_plan public.plans; v_active int;
begin
  select * into v_m from public.business_members where id = p_member;
  if not found then raise exception 'Member not found.'; end if;
  if not public.is_business_owner(v_m.business_id) then raise exception 'Only the owner can activate or deactivate members.'; end if;
  select code into v_cur from public.business_roles where id = v_m.role_id;
  if v_cur = 'owner' then raise exception 'The owner cannot be deactivated.'; end if;

  if p_active and not v_m.is_active then
    v_plan := public.owner_plan(v_m.business_id);
    select count(*) into v_active from public.business_members where business_id = v_m.business_id and is_active;
    if v_plan.max_users is not null and v_active >= v_plan.max_users then
      raise exception 'Your % plan allows % user(s). Upgrade your plan to add more.', v_plan.name, v_plan.max_users;
    end if;
  end if;

  update public.business_members set is_active = p_active where id = p_member;
  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_m.business_id, auth.uid(), case when p_active then 'activate' else 'deactivate' end, 'team', p_member, '{}'::jsonb);
end $$;

create or replace function public.set_member_branches(p_member uuid, p_branch_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare v_m public.business_members; v_cur text; v_ids uuid[] := coalesce(p_branch_ids, '{}'::uuid[]);
begin
  select * into v_m from public.business_members where id = p_member;
  if not found then raise exception 'Member not found.'; end if;
  if not public.is_business_owner(v_m.business_id) then raise exception 'Only the owner can assign branches.'; end if;
  select code into v_cur from public.business_roles where id = v_m.role_id;
  if v_cur = 'owner' then raise exception 'The owner always has access to all branches.'; end if;
  if exists (select 1 from unnest(v_ids) b where not exists
             (select 1 from public.branches br where br.id = b and br.business_id = v_m.business_id)) then
    raise exception 'Choose valid branches.';
  end if;

  delete from public.member_branches where member_id = p_member;
  insert into public.member_branches (member_id, branch_id) select p_member, x from (select distinct unnest(v_ids) x) s;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_m.business_id, auth.uid(), 'assign_branches', 'team', p_member, jsonb_build_object('branches', v_ids));
end $$;

-- ---------- CUSTOM ROLES (owner-only) -------------------------------

create or replace function public.create_role(p_business uuid, p_name text, p_permissions jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_business_owner(p_business) then raise exception 'Only the owner can create roles.'; end if;
  p_name := trim(coalesce(p_name, ''));
  if char_length(p_name) < 2 then raise exception 'Role name is required.'; end if;
  perform public.validate_permissions(p_permissions);

  begin
    insert into public.business_roles (business_id, name) values (p_business, p_name) returning id into v_id;
  exception when unique_violation then
    raise exception 'A role named % already exists.', p_name;
  end;
  perform public.set_role_permissions(v_id, p_permissions);

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'create', 'role', v_id, jsonb_build_object('name', p_name));
  return v_id;
end $$;

create or replace function public.update_role(p_role uuid, p_name text, p_permissions jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_r public.business_roles;
begin
  select * into v_r from public.business_roles where id = p_role;
  if not found then raise exception 'Role not found.'; end if;
  if not public.is_business_owner(v_r.business_id) then raise exception 'Only the owner can edit roles.'; end if;
  if v_r.is_system then raise exception 'Built-in roles cannot be edited. Create a custom role instead.'; end if;
  p_name := trim(coalesce(p_name, ''));
  if char_length(p_name) < 2 then raise exception 'Role name is required.'; end if;
  perform public.validate_permissions(p_permissions);

  begin
    update public.business_roles set name = p_name where id = p_role;
  exception when unique_violation then
    raise exception 'A role named % already exists.', p_name;
  end;
  perform public.set_role_permissions(p_role, p_permissions);

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_r.business_id, auth.uid(), 'update', 'role', p_role, jsonb_build_object('name', p_name));
end $$;

create or replace function public.delete_role(p_role uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_r public.business_roles;
begin
  select * into v_r from public.business_roles where id = p_role;
  if not found then raise exception 'Role not found.'; end if;
  if not public.is_business_owner(v_r.business_id) then raise exception 'Only the owner can delete roles.'; end if;
  if v_r.is_system then raise exception 'Built-in roles cannot be deleted.'; end if;
  if exists (select 1 from public.business_members where role_id = p_role)
     or exists (select 1 from public.business_invitations where role_id = p_role and status = 'pending') then
    raise exception 'This role is still assigned to team members or invitations.';
  end if;
  delete from public.business_roles where id = p_role;
  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_r.business_id, auth.uid(), 'delete', 'role', p_role, jsonb_build_object('name', v_r.name));
end $$;

-- ---------- BRANCHES -------------------------------------------------

create or replace function public.create_branch(p_business uuid, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_plan public.plans; v_count int; v_id uuid;
begin
  perform public.require_permission(p_business, 'branches', 'create');
  p_name := trim(coalesce(p_name, ''));
  if char_length(p_name) < 2 then raise exception 'Branch name is required.'; end if;

  v_plan := public.owner_plan(p_business);
  select count(*) into v_count from public.branches where business_id = p_business and is_active;
  if v_plan.max_branches is not null and v_count >= v_plan.max_branches then
    raise exception 'Your % plan allows % branch(es). Upgrade your plan to add more.', v_plan.name, v_plan.max_branches;
  end if;

  begin
    insert into public.branches (business_id, name) values (p_business, p_name) returning id into v_id;
  exception when unique_violation then
    raise exception 'A branch named % already exists.', p_name;
  end;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'create', 'branch', v_id, jsonb_build_object('name', p_name));
  return v_id;
end $$;

create or replace function public.update_branch(p_branch uuid, p_name text, p_is_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_b public.branches; v_plan public.plans; v_count int;
begin
  select * into v_b from public.branches where id = p_branch;
  if not found then raise exception 'Branch not found.'; end if;
  perform public.require_permission(v_b.business_id, 'branches', 'edit');
  p_name := trim(coalesce(p_name, ''));
  if char_length(p_name) < 2 then raise exception 'Branch name is required.'; end if;

  if v_b.is_active and not p_is_active then
    if v_b.is_head_office then raise exception 'The head office cannot be deactivated.'; end if;
    if exists (select 1 from public.stock_balances s where s.branch_id = p_branch and s.qty > 0) then
      raise exception 'This branch still has stock. Move or write it off before deactivating.';
    end if;
  end if;
  if (not v_b.is_active) and p_is_active then
    v_plan := public.owner_plan(v_b.business_id);
    select count(*) into v_count from public.branches where business_id = v_b.business_id and is_active;
    if v_plan.max_branches is not null and v_count >= v_plan.max_branches then
      raise exception 'Your % plan allows % branch(es). Upgrade your plan to add more.', v_plan.name, v_plan.max_branches;
    end if;
  end if;

  begin
    update public.branches set name = p_name, is_active = p_is_active where id = p_branch;
  exception when unique_violation then
    raise exception 'A branch named % already exists.', p_name;
  end;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_b.business_id, auth.uid(), 'update', 'branch', p_branch, jsonb_build_object('name', p_name, 'is_active', p_is_active));
end $$;

-- ---------- ACTIVITY LOG --------------------------------------------

create or replace function public.audit_feed(p_business uuid, p_limit int default 200)
returns table (af_at timestamptz, af_actor text, af_action text, af_entity text, af_details jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_permission(p_business, 'audit', 'view');
  return query
  select a.created_at, coalesce(nullif(p.full_name, ''), p.email, 'System'), a.action, a.entity, a.details
  from public.audit_logs a
  left join public.profiles p on p.id = a.actor_id
  where a.business_id = p_business
  order by a.id desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
end $$;

-- ---------- GRANTS ---------------------------------------------------

revoke all on public.business_roles, public.role_permissions, public.member_branches, public.business_invitations from anon;
revoke insert, update, delete on
  public.business_roles, public.role_permissions, public.member_branches, public.business_invitations
from authenticated;

revoke execute on function
  public.permission_resources(), public.permission_actions(),
  public.has_permission(uuid, text, text), public.require_permission(uuid, text, text),
  public.allowed_branches(uuid), public.branch_allowed(uuid, uuid), public.enforce_branch(uuid, uuid),
  public.owner_plan(uuid), public.validate_permissions(jsonb), public.set_role_permissions(uuid, jsonb),
  public.seed_business_roles(uuid), public.on_business_created_roles(),
  public._post_voucher_core(uuid, uuid, text, date, text, jsonb), public._reverse_voucher_core(uuid, date, text),
  public.my_access(uuid), public.team_members(uuid), public.invite_member(uuid, text, uuid),
  public.cancel_invitation(uuid), public.my_invitations(), public.accept_invitation(uuid),
  public.decline_invitation(uuid), public.set_member_role(uuid, uuid), public.set_member_active(uuid, boolean),
  public.set_member_branches(uuid, uuid[]), public.create_role(uuid, text, jsonb),
  public.update_role(uuid, text, jsonb), public.delete_role(uuid), public.create_branch(uuid, text),
  public.update_branch(uuid, text, boolean), public.audit_feed(uuid, int)
from public, anon, authenticated;

grant execute on function
  public.has_permission(uuid, text, text), public.branch_allowed(uuid, uuid),
  public.my_access(uuid), public.team_members(uuid), public.invite_member(uuid, text, uuid),
  public.cancel_invitation(uuid), public.my_invitations(), public.accept_invitation(uuid),
  public.decline_invitation(uuid), public.set_member_role(uuid, uuid), public.set_member_active(uuid, boolean),
  public.set_member_branches(uuid, uuid[]), public.create_role(uuid, text, jsonb),
  public.update_role(uuid, text, jsonb), public.delete_role(uuid), public.create_branch(uuid, text),
  public.update_branch(uuid, text, boolean), public.audit_feed(uuid, int)
to authenticated;
