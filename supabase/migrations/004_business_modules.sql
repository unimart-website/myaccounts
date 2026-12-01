-- =====================================================================
-- Rising Ledger | Phase 4a | Migration 004 - Business modules
-- Module registry, parties, products/stock, sales & purchase invoices.
-- 001, 002, 003 ke BAAD chalayein. (supabase_full_setup.sql mein shamil hai.)
-- =====================================================================

-- ---------- MODULE REGISTRY -----------------------------------------
-- is_available = false wale modules menu mein nahi aate (jab tak bane nahi).

create table public.modules (
  code         text primary key,
  name         text not null,
  description  text,
  is_available boolean not null default true,
  sort_order   int not null default 0
);

create table public.business_type_modules (
  business_type_id uuid not null references public.business_types(id) on delete cascade,
  module_code      text not null references public.modules(code) on delete cascade,
  primary key (business_type_id, module_code)
);

insert into public.modules (code, name, description, sort_order) values
  ('quick_entry', 'Income and expenses',    'Record money in, money out and transfers.', 10),
  ('parties',     'Customers and suppliers','Party accounts, receipts and payments.',    20),
  ('inventory',   'Products and stock',     'Products, stock levels and valuation.',     30),
  ('sales',       'Sales',                  'Sale invoices with stock and cost of goods.', 40),
  ('purchases',   'Purchases',              'Purchase invoices with stock and payables.',  50);

insert into public.business_type_modules (business_type_id, module_code)
select bt.id, 'quick_entry' from public.business_types bt;

insert into public.business_type_modules (business_type_id, module_code)
select bt.id, 'parties' from public.business_types bt where bt.code not in ('personal', 'ngo');

insert into public.business_type_modules (business_type_id, module_code)
select bt.id, m.code
from public.business_types bt
cross join (values ('inventory'), ('sales'), ('purchases')) as m(code)
where bt.code in ('trading','wholesale','import_export','manufacturing','textile_cotton','retail',
                  'supermarket','mall','garments','electronics','pharmacy','distribution',
                  'commission_agent','agriculture','dairy_poultry','hospitality');

-- ---------- PARTIES, PRODUCTS, STOCK, INVOICES ----------------------

create table public.parties (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  party_type  text not null check (party_type in ('customer','supplier','both')),
  name        text not null check (char_length(name) between 2 and 120),
  phone       text,
  email       text,
  address     text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
create unique index parties_name_key on public.parties (business_id, lower(name));

alter table public.voucher_entries add column party_id uuid references public.parties(id);
create index voucher_entries_party_idx on public.voucher_entries(party_id) where party_id is not null;

create table public.products (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses(id) on delete cascade,
  sku           text,
  name          text not null check (char_length(name) between 2 and 120),
  unit          text not null default 'pcs',
  sale_price    numeric(18,2) not null default 0 check (sale_price >= 0),
  reorder_level numeric(18,3) not null default 0 check (reorder_level >= 0),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);
create unique index products_name_key on public.products (business_id, lower(name));
create unique index products_sku_key  on public.products (business_id, lower(sku)) where sku is not null;

create table public.stock_balances (
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id   uuid not null references public.branches(id),
  product_id  uuid not null references public.products(id),
  qty         numeric(18,3) not null default 0 check (qty >= 0),
  avg_cost    numeric(18,6) not null default 0 check (avg_cost >= 0),
  primary key (product_id, branch_id)
);

create table public.invoices (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id) on delete cascade,
  branch_id    uuid not null references public.branches(id),
  invoice_type text not null check (invoice_type in ('sale','purchase')),
  invoice_no   int  not null,
  invoice_date date not null,
  party_id     uuid references public.parties(id),
  voucher_id   uuid not null references public.vouchers(id),
  total        numeric(18,2) not null check (total > 0),
  paid         numeric(18,2) not null default 0 check (paid >= 0),
  cost_total   numeric(18,2) not null default 0,
  status       text not null default 'active' check (status in ('active','void')),
  narration    text,
  created_by   uuid not null references auth.users(id),
  created_at   timestamptz not null default now(),
  unique (business_id, invoice_type, invoice_no)
);
create index invoices_business_date_idx on public.invoices(business_id, invoice_date desc);

create table public.invoice_lines (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references public.invoices(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id  uuid not null references public.products(id),
  line_no     int not null,
  qty         numeric(18,3) not null check (qty > 0),
  unit_price  numeric(18,2) not null check (unit_price >= 0),
  line_total  numeric(18,2) not null,
  unit_cost   numeric(18,6) not null default 0
);
create index invoice_lines_invoice_idx on public.invoice_lines(invoice_id);

create table public.stock_movements (
  id            bigint generated always as identity primary key,
  business_id   uuid not null references public.businesses(id) on delete cascade,
  branch_id     uuid not null references public.branches(id),
  product_id    uuid not null references public.products(id),
  movement_date date not null,
  movement_type text not null check (movement_type in ('purchase','sale','sale_void','purchase_void','adjustment')),
  qty           numeric(18,3) not null,
  unit_cost     numeric(18,6) not null default 0,
  invoice_id    uuid references public.invoices(id),
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now()
);
create index stock_movements_product_idx on public.stock_movements(product_id, movement_date);

-- ---------- INTERNAL HELPERS (kisi ko execute grant nahi) -----------

create or replace function public.module_enabled(p_business uuid, p_code text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.businesses b
    join public.business_type_modules btm on btm.business_type_id = b.business_type_id
    join public.modules m on m.code = btm.module_code
    where b.id = p_business and m.code = p_code and m.is_available
  )
$$;

create or replace function public.system_account(p_business uuid, p_code text)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from public.accounts where business_id = p_business and code = p_code and is_active;
  if v is null then raise exception 'Required account % is missing or inactive.', p_code; end if;
  return v;
end $$;

create or replace function public.resolve_branch(p_business uuid, p_branch uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  if p_branch is null then
    select id into v from public.branches where business_id = p_business and is_head_office and is_active limit 1;
  else
    select id into v from public.branches where id = p_branch and business_id = p_business and is_active;
  end if;
  if v is null then raise exception 'Choose a valid branch.'; end if;
  return v;
end $$;

-- p_qty signed. Moving-average: naya cost = (purani value + qty*cost) / nayi qty.
create or replace function public.stock_apply(
  p_business uuid, p_branch uuid, p_product uuid, p_qty numeric, p_unit_cost numeric
) returns void language plpgsql security definer set search_path = public as $$
declare v_bal public.stock_balances; v_qty numeric; v_val numeric;
begin
  select * into v_bal from public.stock_balances where product_id = p_product and branch_id = p_branch for update;
  if not found then
    if p_qty < 0 then
      raise exception 'Not enough stock for %.', (select name from public.products where id = p_product);
    end if;
    insert into public.stock_balances (business_id, branch_id, product_id, qty, avg_cost)
    values (p_business, p_branch, p_product, p_qty, p_unit_cost);
    return;
  end if;

  v_qty := v_bal.qty + p_qty;
  if v_qty < 0 then
    raise exception 'Not enough stock for %. Available %, needed %.',
      (select name from public.products where id = p_product), v_bal.qty, -p_qty;
  end if;
  v_val := v_bal.qty * v_bal.avg_cost + p_qty * p_unit_cost;

  update public.stock_balances
  set qty = v_qty,
      avg_cost = case when v_qty > 0 then round(greatest(v_val, 0) / v_qty, 6) else 0 end
  where product_id = p_product and branch_id = p_branch;
end $$;

-- ---------- UPDATED: post_voucher (party_id support) ----------------

create or replace function public.post_voucher(
  p_business uuid, p_branch uuid, p_type text, p_date date, p_narration text, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_line record; v_n int := 0; v_d numeric; v_c numeric;
  v_debit numeric := 0; v_credit numeric := 0;
  v_branch uuid; v_fy uuid; v_id uuid; v_no int; v_code text;
begin
  perform public.require_accounting_access(p_business);
  -- Phase 6: yahan monthly entry limit check judega.

  if p_type not in ('journal','payment','receipt','contra','sales','purchase','debit_note','credit_note') then
    raise exception 'Invalid voucher type.';
  end if;
  if p_date is null then raise exception 'Voucher date is required.'; end if;

  v_branch := public.resolve_branch(p_business, p_branch);

  select id into v_fy from public.financial_years
  where business_id = p_business and status = 'open' and p_date between start_date and end_date;
  if v_fy is null then
    raise exception 'No open financial year covers %. Choose a date inside an open financial year.', p_date;
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then raise exception 'Voucher lines are required.'; end if;
  if jsonb_array_length(p_lines) < 2 then raise exception 'A voucher needs at least two lines.'; end if;
  if jsonb_array_length(p_lines) > 200 then raise exception 'A voucher can have at most 200 lines.'; end if;

  for v_line in
    select * from jsonb_to_recordset(p_lines)
      as x(account_id uuid, debit numeric, credit numeric, description text, party_id uuid)
  loop
    v_n := v_n + 1;
    v_d := coalesce(v_line.debit, 0);
    v_c := coalesce(v_line.credit, 0);
    if v_d < 0 or v_c < 0 then raise exception 'Line %: amounts cannot be negative.', v_n; end if;
    if (v_d > 0) = (v_c > 0) then raise exception 'Line %: enter either a debit or a credit amount.', v_n; end if;
    if round(v_d, 2) <> v_d or round(v_c, 2) <> v_c then raise exception 'Line %: use at most 2 decimal places.', v_n; end if;

    select a.code into v_code from public.accounts a
    where a.id = v_line.account_id and a.business_id = p_business and a.is_active;
    if v_code is null then raise exception 'Line %: choose an active account of this business.', v_n; end if;

    if v_line.party_id is not null then
      if not exists (select 1 from public.parties p
                     where p.id = v_line.party_id and p.business_id = p_business and p.is_active) then
        raise exception 'Line %: choose an active party of this business.', v_n;
      end if;
      if v_code not in ('1100', '2001') then
        raise exception 'Line %: a party can only be used on Accounts Receivable or Accounts Payable lines.', v_n;
      end if;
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
      as x(account_id uuid, debit numeric, credit numeric, description text, party_id uuid)
  loop
    v_n := v_n + 1;
    insert into public.voucher_entries (voucher_id, business_id, account_id, line_no, debit, credit, description, party_id)
    values (v_id, p_business, v_line.account_id, v_n,
            coalesce(v_line.debit, 0), coalesce(v_line.credit, 0),
            nullif(trim(coalesce(v_line.description, '')), ''), v_line.party_id);
  end loop;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'post', 'voucher', v_id,
          jsonb_build_object('type', p_type, 'no', v_no, 'date', p_date, 'amount', v_debit));

  return v_id;
end $$;

-- ---------- UPDATED: reverse_voucher (party_id bhi ulta hota hai) ---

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

  if exists (select 1 from public.invoices i where i.voucher_id = v_orig.id and i.status = 'active')
     and coalesce(current_setting('rl.allow_invoice_reverse', true), '') <> 'on' then
    raise exception 'This voucher belongs to an invoice. Void the invoice instead.';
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

  insert into public.voucher_entries (voucher_id, business_id, account_id, line_no, debit, credit, description, party_id)
  select v_new, business_id, account_id, line_no, credit, debit, description, party_id
  from public.voucher_entries where voucher_id = v_orig.id;

  update public.vouchers set status = 'reversed', reversed_by_voucher_id = v_new where id = v_orig.id;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_orig.business_id, auth.uid(), 'reverse', 'voucher', v_orig.id,
          jsonb_build_object('reversal_voucher_id', v_new, 'reason', p_reason));

  return v_new;
end $$;

-- ---------- MODULES FOR A BUSINESS ----------------------------------

create or replace function public.business_modules(p_business uuid)
returns text[] language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_business_member(p_business) then
    raise exception 'You do not have access to this business.';
  end if;
  return coalesce((
    select array_agg(m.code order by m.sort_order)
    from public.businesses b
    join public.business_type_modules btm on btm.business_type_id = b.business_type_id
    join public.modules m on m.code = btm.module_code
    where b.id = p_business and m.is_available
  ), '{}'::text[]);
end $$;

-- ---------- PARTIES --------------------------------------------------

create or replace function public.create_party(
  p_business uuid, p_type text, p_name text, p_phone text, p_email text, p_address text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.require_accounting_access(p_business);
  if not public.module_enabled(p_business, 'parties') then
    raise exception 'Customers and suppliers are not enabled for this business type.';
  end if;
  if p_type not in ('customer','supplier','both') then raise exception 'Choose customer, supplier or both.'; end if;
  p_name := trim(coalesce(p_name, ''));
  if char_length(p_name) < 2 then raise exception 'Name is required.'; end if;

  begin
    insert into public.parties (business_id, party_type, name, phone, email, address)
    values (p_business, p_type, p_name,
            nullif(trim(coalesce(p_phone, '')), ''), nullif(lower(trim(coalesce(p_email, ''))), ''),
            nullif(trim(coalesce(p_address, '')), ''))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'A party named % already exists.', p_name;
  end;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'create', 'party', v_id, jsonb_build_object('name', p_name, 'type', p_type));
  return v_id;
end $$;

create or replace function public.update_party(
  p_party uuid, p_name text, p_phone text, p_email text, p_address text, p_is_active boolean
) returns void language plpgsql security definer set search_path = public as $$
declare v_p public.parties;
begin
  select * into v_p from public.parties where id = p_party;
  if not found then raise exception 'Party not found.'; end if;
  perform public.require_accounting_access(v_p.business_id);
  p_name := trim(coalesce(p_name, ''));
  if char_length(p_name) < 2 then raise exception 'Name is required.'; end if;

  begin
    update public.parties
    set name = p_name,
        phone = nullif(trim(coalesce(p_phone, '')), ''),
        email = nullif(lower(trim(coalesce(p_email, ''))), ''),
        address = nullif(trim(coalesce(p_address, '')), ''),
        is_active = p_is_active
    where id = p_party;
  exception when unique_violation then
    raise exception 'A party named % already exists.', p_name;
  end;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_p.business_id, auth.uid(), 'update', 'party', p_party,
          jsonb_build_object('name', p_name, 'is_active', p_is_active));
end $$;

-- Customer se receipt ya supplier ko payment.
create or replace function public.record_party_payment(
  p_business uuid, p_branch uuid, p_party uuid, p_kind text, p_account uuid,
  p_amount numeric, p_date date, p_narration text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_party public.parties; v_lines jsonb; v_ctrl uuid;
begin
  perform public.require_accounting_access(p_business);
  if p_kind not in ('receipt','payment') then raise exception 'Invalid payment kind.'; end if;

  select * into v_party from public.parties where id = p_party and business_id = p_business and is_active;
  if not found then raise exception 'Choose an active party.'; end if;
  if p_kind = 'receipt' and v_party.party_type = 'supplier' then raise exception 'This party is a supplier, not a customer.'; end if;
  if p_kind = 'payment' and v_party.party_type = 'customer' then raise exception 'This party is a customer, not a supplier.'; end if;

  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then
    raise exception 'Enter a valid amount with at most 2 decimal places.';
  end if;
  if not exists (select 1 from public.accounts a where a.id = p_account and a.business_id = p_business
                 and a.is_active and (a.is_cash or a.is_bank)) then
    raise exception 'Choose a cash or bank account.';
  end if;

  if p_kind = 'receipt' then
    v_ctrl := public.system_account(p_business, '1100');
    v_lines := jsonb_build_array(
      jsonb_build_object('account_id', p_account, 'debit', p_amount),
      jsonb_build_object('account_id', v_ctrl, 'credit', p_amount, 'party_id', p_party));
  else
    v_ctrl := public.system_account(p_business, '2001');
    v_lines := jsonb_build_array(
      jsonb_build_object('account_id', v_ctrl, 'debit', p_amount, 'party_id', p_party),
      jsonb_build_object('account_id', p_account, 'credit', p_amount));
  end if;

  return public.post_voucher(p_business, p_branch, p_kind, p_date,
    coalesce(nullif(trim(coalesce(p_narration, '')), ''),
             case when p_kind = 'receipt' then 'Received from ' else 'Paid to ' end || v_party.name),
    v_lines);
end $$;

-- ---------- PRODUCTS -------------------------------------------------

create or replace function public.create_product(
  p_business uuid, p_sku text, p_name text, p_unit text, p_sale_price numeric, p_reorder_level numeric
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.require_accounting_access(p_business);
  if not public.module_enabled(p_business, 'inventory') then
    raise exception 'Inventory is not enabled for this business type.';
  end if;
  p_name := trim(coalesce(p_name, ''));
  if char_length(p_name) < 2 then raise exception 'Product name is required.'; end if;
  if coalesce(p_sale_price, 0) < 0 or round(coalesce(p_sale_price, 0), 2) <> coalesce(p_sale_price, 0) then
    raise exception 'Enter a valid sale price.';
  end if;
  if coalesce(p_reorder_level, 0) < 0 then raise exception 'Reorder level cannot be negative.'; end if;

  begin
    insert into public.products (business_id, sku, name, unit, sale_price, reorder_level)
    values (p_business, nullif(trim(coalesce(p_sku, '')), ''), p_name,
            coalesce(nullif(trim(coalesce(p_unit, '')), ''), 'pcs'),
            coalesce(p_sale_price, 0), coalesce(p_reorder_level, 0))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'A product with this name or SKU already exists.';
  end;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'create', 'product', v_id, jsonb_build_object('name', p_name));
  return v_id;
end $$;

create or replace function public.update_product(
  p_product uuid, p_name text, p_unit text, p_sale_price numeric, p_reorder_level numeric, p_is_active boolean
) returns void language plpgsql security definer set search_path = public as $$
declare v_p public.products;
begin
  select * into v_p from public.products where id = p_product;
  if not found then raise exception 'Product not found.'; end if;
  perform public.require_accounting_access(v_p.business_id);
  p_name := trim(coalesce(p_name, ''));
  if char_length(p_name) < 2 then raise exception 'Product name is required.'; end if;
  if coalesce(p_sale_price, 0) < 0 or round(coalesce(p_sale_price, 0), 2) <> coalesce(p_sale_price, 0) then
    raise exception 'Enter a valid sale price.';
  end if;
  if coalesce(p_reorder_level, 0) < 0 then raise exception 'Reorder level cannot be negative.'; end if;
  if v_p.is_active and not p_is_active
     and exists (select 1 from public.stock_balances b where b.product_id = p_product and b.qty > 0) then
    raise exception 'This product still has stock. Sell or write it off before deactivating.';
  end if;

  begin
    update public.products
    set name = p_name, unit = coalesce(nullif(trim(coalesce(p_unit, '')), ''), 'pcs'),
        sale_price = coalesce(p_sale_price, 0), reorder_level = coalesce(p_reorder_level, 0),
        is_active = p_is_active
    where id = p_product;
  exception when unique_violation then
    raise exception 'A product with this name already exists.';
  end;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_p.business_id, auth.uid(), 'update', 'product', p_product,
          jsonb_build_object('name', p_name, 'is_active', p_is_active));
end $$;

-- Opening stock / izafa (Dr Inventory, Cr Owner's Capital) ya kami (Dr Expense, Cr Inventory).
create or replace function public.adjust_stock(
  p_business uuid, p_branch uuid, p_product uuid, p_qty numeric, p_unit_cost numeric, p_date date, p_reason text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_branch uuid; v_inv uuid; v_amt numeric; v_avg numeric; v_voucher uuid; v_lines jsonb;
begin
  perform public.require_accounting_access(p_business);
  if not public.module_enabled(p_business, 'inventory') then raise exception 'Inventory is not enabled for this business type.'; end if;
  if not exists (select 1 from public.products where id = p_product and business_id = p_business and is_active) then
    raise exception 'Choose an active product.';
  end if;
  if p_qty is null or p_qty = 0 or round(p_qty, 3) <> p_qty then raise exception 'Enter a quantity (up to 3 decimals), not zero.'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Enter a reason.'; end if;
  if p_date is null then raise exception 'Date is required.'; end if;

  v_branch := public.resolve_branch(p_business, p_branch);
  v_inv := public.system_account(p_business, '1200');

  if p_qty > 0 then
    if p_unit_cost is null or p_unit_cost < 0 then raise exception 'Enter the unit cost.'; end if;
    v_amt := round(p_qty * p_unit_cost, 2);
    if v_amt > 0 then
      v_lines := jsonb_build_array(
        jsonb_build_object('account_id', v_inv, 'debit', v_amt),
        jsonb_build_object('account_id', public.system_account(p_business, '3001'), 'credit', v_amt));
      v_voucher := public.post_voucher(p_business, v_branch, 'journal', p_date, 'Stock addition: ' || trim(p_reason), v_lines);
    end if;
    perform public.stock_apply(p_business, v_branch, p_product, p_qty, p_unit_cost);
    insert into public.stock_movements (business_id, branch_id, product_id, movement_date, movement_type, qty, unit_cost, created_by)
    values (p_business, v_branch, p_product, p_date, 'adjustment', p_qty, p_unit_cost, auth.uid());
  else
    select avg_cost into v_avg from public.stock_balances where product_id = p_product and branch_id = v_branch;
    if v_avg is null then raise exception 'There is no stock to write off.'; end if;
    v_amt := round(-p_qty * v_avg, 2);
    perform public.stock_apply(p_business, v_branch, p_product, p_qty, v_avg);
    if v_amt > 0 then
      v_lines := jsonb_build_array(
        jsonb_build_object('account_id', public.system_account(p_business, '6004'), 'debit', v_amt),
        jsonb_build_object('account_id', v_inv, 'credit', v_amt));
      v_voucher := public.post_voucher(p_business, v_branch, 'journal', p_date, 'Stock write-off: ' || trim(p_reason), v_lines);
    end if;
    insert into public.stock_movements (business_id, branch_id, product_id, movement_date, movement_type, qty, unit_cost, created_by)
    values (p_business, v_branch, p_product, p_date, 'adjustment', p_qty, v_avg, auth.uid());
  end if;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'adjust', 'stock', p_product,
          jsonb_build_object('qty', p_qty, 'unit_cost', p_unit_cost, 'reason', trim(p_reason)));
  return v_voucher;
end $$;

-- ---------- SALES INVOICE -------------------------------------------

create or replace function public.post_sale(
  p_business uuid, p_branch uuid, p_party uuid, p_date date, p_lines jsonb,
  p_paid numeric, p_pay_account uuid, p_narration text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_branch uuid; v_row record; v_line record; v_n int := 0;
  v_avgs jsonb := '{}'::jsonb; v_bal public.stock_balances;
  v_total numeric; v_cost numeric; v_paid numeric := coalesce(p_paid, 0);
  v_no int; v_inv uuid; v_voucher uuid; v_vlines jsonb := '[]'::jsonb; v_party public.parties;
  v_avg numeric; v_narr text;
begin
  perform public.require_accounting_access(p_business);
  if not (public.module_enabled(p_business, 'sales') and public.module_enabled(p_business, 'inventory')) then
    raise exception 'Sales are not enabled for this business type.';
  end if;
  if p_date is null then raise exception 'Invoice date is required.'; end if;
  v_branch := public.resolve_branch(p_business, p_branch);

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one product line.';
  end if;
  if jsonb_array_length(p_lines) > 100 then raise exception 'An invoice can have at most 100 lines.'; end if;

  for v_line in select * from jsonb_to_recordset(p_lines) as x(product_id uuid, qty numeric, unit_price numeric) loop
    v_n := v_n + 1;
    if v_line.qty is null or v_line.qty <= 0 or round(v_line.qty, 3) <> v_line.qty then
      raise exception 'Line %: enter a quantity above zero (up to 3 decimals).', v_n;
    end if;
    if v_line.unit_price is null or v_line.unit_price < 0 or round(v_line.unit_price, 2) <> v_line.unit_price then
      raise exception 'Line %: enter a valid price.', v_n;
    end if;
    if not exists (select 1 from public.products p where p.id = v_line.product_id and p.business_id = p_business and p.is_active) then
      raise exception 'Line %: choose an active product.', v_n;
    end if;
  end loop;

  if p_party is not null then
    select * into v_party from public.parties where id = p_party and business_id = p_business and is_active;
    if not found then raise exception 'Choose an active customer.'; end if;
    if v_party.party_type = 'supplier' then raise exception 'This party is a supplier, not a customer.'; end if;
  end if;

  select coalesce(sum(round(x.qty * x.unit_price, 2)), 0) into v_total
  from jsonb_to_recordset(p_lines) as x(product_id uuid, qty numeric, unit_price numeric);
  if v_total <= 0 then raise exception 'Invoice total must be above zero.'; end if;

  if v_paid < 0 or round(v_paid, 2) <> v_paid or v_paid > v_total then
    raise exception 'Amount received must be between 0 and the invoice total.';
  end if;
  if v_paid > 0 and not exists (select 1 from public.accounts a where a.id = p_pay_account and a.business_id = p_business
                                and a.is_active and (a.is_cash or a.is_bank)) then
    raise exception 'Choose a cash or bank account for the payment.';
  end if;
  if v_paid < v_total and p_party is null then
    raise exception 'Choose a customer for the unpaid amount.';
  end if;

  -- Products ko ID order mein lock karo (deadlock se bachao) aur stock check karo.
  for v_row in
    select x.product_id, sum(x.qty) as qty
    from jsonb_to_recordset(p_lines) as x(product_id uuid, qty numeric, unit_price numeric)
    group by x.product_id order by x.product_id
  loop
    select * into v_bal from public.stock_balances
    where product_id = v_row.product_id and branch_id = v_branch for update;
    if not found or v_bal.qty < v_row.qty then
      raise exception 'Not enough stock for %. Available %, needed %.',
        (select name from public.products where id = v_row.product_id), coalesce(v_bal.qty, 0), v_row.qty;
    end if;
    v_avgs := v_avgs || jsonb_build_object(v_row.product_id::text, v_bal.avg_cost);
  end loop;

  select coalesce(sum(round(x.qty * (v_avgs ->> x.product_id::text)::numeric, 2)), 0) into v_cost
  from jsonb_to_recordset(p_lines) as x(product_id uuid, qty numeric, unit_price numeric);

  perform pg_advisory_xact_lock(hashtext(p_business::text || ':sale'));
  select coalesce(max(invoice_no), 0) + 1 into v_no from public.invoices
  where business_id = p_business and invoice_type = 'sale';
  v_narr := 'Sale invoice SI-' || lpad(v_no::text, 5, '0')
            || coalesce(' - ' || nullif(trim(coalesce(p_narration, '')), ''), '');

  if v_paid > 0 then
    v_vlines := v_vlines || jsonb_build_array(jsonb_build_object('account_id', p_pay_account, 'debit', v_paid));
  end if;
  if v_total - v_paid > 0 then
    v_vlines := v_vlines || jsonb_build_array(jsonb_build_object(
      'account_id', public.system_account(p_business, '1100'), 'debit', v_total - v_paid, 'party_id', p_party));
  end if;
  v_vlines := v_vlines || jsonb_build_array(jsonb_build_object(
    'account_id', public.system_account(p_business, '4001'), 'credit', v_total));
  if v_cost > 0 then
    v_vlines := v_vlines || jsonb_build_array(
      jsonb_build_object('account_id', public.system_account(p_business, '5001'), 'debit', v_cost),
      jsonb_build_object('account_id', public.system_account(p_business, '1200'), 'credit', v_cost));
  end if;

  v_voucher := public.post_voucher(p_business, v_branch, 'sales', p_date, v_narr, v_vlines);

  insert into public.invoices (business_id, branch_id, invoice_type, invoice_no, invoice_date, party_id,
                               voucher_id, total, paid, cost_total, narration, created_by)
  values (p_business, v_branch, 'sale', v_no, p_date, p_party, v_voucher, v_total, v_paid, v_cost,
          nullif(trim(coalesce(p_narration, '')), ''), auth.uid())
  returning id into v_inv;

  v_n := 0;
  for v_line in select * from jsonb_to_recordset(p_lines) as x(product_id uuid, qty numeric, unit_price numeric) loop
    v_n := v_n + 1;
    v_avg := (v_avgs ->> v_line.product_id::text)::numeric;
    insert into public.invoice_lines (invoice_id, business_id, product_id, line_no, qty, unit_price, line_total, unit_cost)
    values (v_inv, p_business, v_line.product_id, v_n, v_line.qty, v_line.unit_price,
            round(v_line.qty * v_line.unit_price, 2), v_avg);
    perform public.stock_apply(p_business, v_branch, v_line.product_id, -v_line.qty, v_avg);
    insert into public.stock_movements (business_id, branch_id, product_id, movement_date, movement_type, qty, unit_cost, invoice_id, created_by)
    values (p_business, v_branch, v_line.product_id, p_date, 'sale', -v_line.qty, v_avg, v_inv, auth.uid());
  end loop;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'post', 'invoice', v_inv,
          jsonb_build_object('type', 'sale', 'no', v_no, 'total', v_total, 'paid', v_paid));
  return v_inv;
end $$;

-- ---------- PURCHASE INVOICE ----------------------------------------

create or replace function public.post_purchase(
  p_business uuid, p_branch uuid, p_party uuid, p_date date, p_lines jsonb,
  p_paid numeric, p_pay_account uuid, p_narration text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_branch uuid; v_line record; v_n int := 0; v_total numeric; v_paid numeric := coalesce(p_paid, 0);
  v_no int; v_inv uuid; v_voucher uuid; v_vlines jsonb := '[]'::jsonb; v_party public.parties; v_narr text;
begin
  perform public.require_accounting_access(p_business);
  if not (public.module_enabled(p_business, 'purchases') and public.module_enabled(p_business, 'inventory')) then
    raise exception 'Purchases are not enabled for this business type.';
  end if;
  if p_date is null then raise exception 'Invoice date is required.'; end if;
  v_branch := public.resolve_branch(p_business, p_branch);

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one product line.';
  end if;
  if jsonb_array_length(p_lines) > 100 then raise exception 'An invoice can have at most 100 lines.'; end if;

  for v_line in select * from jsonb_to_recordset(p_lines) as x(product_id uuid, qty numeric, unit_price numeric) loop
    v_n := v_n + 1;
    if v_line.qty is null or v_line.qty <= 0 or round(v_line.qty, 3) <> v_line.qty then
      raise exception 'Line %: enter a quantity above zero (up to 3 decimals).', v_n;
    end if;
    if v_line.unit_price is null or v_line.unit_price < 0 or round(v_line.unit_price, 2) <> v_line.unit_price then
      raise exception 'Line %: enter a valid cost.', v_n;
    end if;
    if not exists (select 1 from public.products p where p.id = v_line.product_id and p.business_id = p_business and p.is_active) then
      raise exception 'Line %: choose an active product.', v_n;
    end if;
  end loop;

  if p_party is not null then
    select * into v_party from public.parties where id = p_party and business_id = p_business and is_active;
    if not found then raise exception 'Choose an active supplier.'; end if;
    if v_party.party_type = 'customer' then raise exception 'This party is a customer, not a supplier.'; end if;
  end if;

  select coalesce(sum(round(x.qty * x.unit_price, 2)), 0) into v_total
  from jsonb_to_recordset(p_lines) as x(product_id uuid, qty numeric, unit_price numeric);
  if v_total <= 0 then raise exception 'Invoice total must be above zero.'; end if;

  if v_paid < 0 or round(v_paid, 2) <> v_paid or v_paid > v_total then
    raise exception 'Amount paid must be between 0 and the invoice total.';
  end if;
  if v_paid > 0 and not exists (select 1 from public.accounts a where a.id = p_pay_account and a.business_id = p_business
                                and a.is_active and (a.is_cash or a.is_bank)) then
    raise exception 'Choose a cash or bank account for the payment.';
  end if;
  if v_paid < v_total and p_party is null then
    raise exception 'Choose a supplier for the unpaid amount.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_business::text || ':purchase'));
  select coalesce(max(invoice_no), 0) + 1 into v_no from public.invoices
  where business_id = p_business and invoice_type = 'purchase';
  v_narr := 'Purchase invoice PI-' || lpad(v_no::text, 5, '0')
            || coalesce(' - ' || nullif(trim(coalesce(p_narration, '')), ''), '');

  v_vlines := jsonb_build_array(jsonb_build_object(
    'account_id', public.system_account(p_business, '1200'), 'debit', v_total));
  if v_total - v_paid > 0 then
    v_vlines := v_vlines || jsonb_build_array(jsonb_build_object(
      'account_id', public.system_account(p_business, '2001'), 'credit', v_total - v_paid, 'party_id', p_party));
  end if;
  if v_paid > 0 then
    v_vlines := v_vlines || jsonb_build_array(jsonb_build_object('account_id', p_pay_account, 'credit', v_paid));
  end if;

  v_voucher := public.post_voucher(p_business, v_branch, 'purchase', p_date, v_narr, v_vlines);

  insert into public.invoices (business_id, branch_id, invoice_type, invoice_no, invoice_date, party_id,
                               voucher_id, total, paid, narration, created_by)
  values (p_business, v_branch, 'purchase', v_no, p_date, p_party, v_voucher, v_total, v_paid,
          nullif(trim(coalesce(p_narration, '')), ''), auth.uid())
  returning id into v_inv;

  v_n := 0;
  for v_line in select * from jsonb_to_recordset(p_lines) as x(product_id uuid, qty numeric, unit_price numeric) loop
    v_n := v_n + 1;
    insert into public.invoice_lines (invoice_id, business_id, product_id, line_no, qty, unit_price, line_total, unit_cost)
    values (v_inv, p_business, v_line.product_id, v_n, v_line.qty, v_line.unit_price,
            round(v_line.qty * v_line.unit_price, 2), v_line.unit_price);
    perform public.stock_apply(p_business, v_branch, v_line.product_id, v_line.qty, v_line.unit_price);
    insert into public.stock_movements (business_id, branch_id, product_id, movement_date, movement_type, qty, unit_cost, invoice_id, created_by)
    values (p_business, v_branch, v_line.product_id, p_date, 'purchase', v_line.qty, v_line.unit_price, v_inv, auth.uid());
  end loop;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (p_business, auth.uid(), 'post', 'invoice', v_inv,
          jsonb_build_object('type', 'purchase', 'no', v_no, 'total', v_total, 'paid', v_paid));
  return v_inv;
end $$;

-- ---------- VOID INVOICE --------------------------------------------

create or replace function public.void_invoice(p_invoice uuid, p_date date, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_inv public.invoices; v_line record; v_sign int;
begin
  select * into v_inv from public.invoices where id = p_invoice for update;
  if not found then raise exception 'Invoice not found.'; end if;
  perform public.require_accounting_access(v_inv.business_id);
  if v_inv.status <> 'active' then raise exception 'This invoice is already void.'; end if;
  if p_date is null then raise exception 'Date is required.'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Enter a reason.'; end if;

  -- Sale void: stock wapas aata hai. Purchase void: stock nikalta hai.
  v_sign := case when v_inv.invoice_type = 'sale' then 1 else -1 end;

  perform set_config('rl.allow_invoice_reverse', 'on', true);
  perform public.reverse_voucher(v_inv.voucher_id, p_date, p_reason);
  perform set_config('rl.allow_invoice_reverse', 'off', true);

  for v_line in select * from public.invoice_lines where invoice_id = p_invoice order by product_id, line_no loop
    perform public.stock_apply(v_inv.business_id, v_inv.branch_id, v_line.product_id,
                               v_sign * v_line.qty, v_line.unit_cost);
    insert into public.stock_movements (business_id, branch_id, product_id, movement_date, movement_type, qty, unit_cost, invoice_id, created_by)
    values (v_inv.business_id, v_inv.branch_id, v_line.product_id, p_date,
            case when v_inv.invoice_type = 'sale' then 'sale_void' else 'purchase_void' end,
            v_sign * v_line.qty, v_line.unit_cost, p_invoice, auth.uid());
  end loop;

  update public.invoices set status = 'void' where id = p_invoice;

  insert into public.audit_logs (business_id, actor_id, action, entity, entity_id, details)
  values (v_inv.business_id, auth.uid(), 'void', 'invoice', p_invoice,
          jsonb_build_object('reason', trim(p_reason)));
end $$;

-- ---------- REPORTS --------------------------------------------------

create or replace function public.party_balances(p_business uuid, p_as_of date)
returns table (pb_party_id uuid, pb_name text, pb_type text, pb_balance numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_accounting_access(p_business);
  return query
  select p.id, p.name, p.party_type, s.bal::numeric
  from public.parties p
  join (
    select e.party_id, sum(e.debit - e.credit) as bal
    from public.voucher_entries e
    join public.vouchers v on v.id = e.voucher_id
    where e.business_id = p_business and e.party_id is not null and v.voucher_date <= p_as_of
    group by e.party_id
  ) s on s.party_id = p.id
  where p.business_id = p_business and s.bal <> 0
  order by p.name;
end $$;

create or replace function public.party_ledger(p_business uuid, p_party uuid, p_from date, p_to date)
returns table (pt_date date, pt_voucher_id uuid, pt_voucher_type text, pt_voucher_no int,
               pt_narration text, pt_debit numeric, pt_credit numeric, pt_balance numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_accounting_access(p_business);
  if not exists (select 1 from public.parties p where p.id = p_party and p.business_id = p_business) then
    raise exception 'Party not found.';
  end if;

  return query
  with opening as (
    select coalesce(sum(e.debit - e.credit), 0) as amt
    from public.voucher_entries e join public.vouchers v on v.id = e.voucher_id
    where e.business_id = p_business and e.party_id = p_party and v.voucher_date < p_from
  ),
  lines as (
    select v.voucher_date as d, v.id as vid, v.voucher_type as vt, v.voucher_no as vn,
           coalesce(nullif(e.description, ''), v.narration) as nar,
           e.debit as db, e.credit as cr, v.created_at as ca, e.line_no as ln
    from public.voucher_entries e join public.vouchers v on v.id = e.voucher_id
    where e.business_id = p_business and e.party_id = p_party
      and v.voucher_date between p_from and p_to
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
  select u.d, u.vid, u.vt, u.vn, u.nar, u.db, u.cr, u.bal from u order by u.s1, u.d, u.ca, u.ln;
end $$;

create or replace function public.stock_report(p_business uuid, p_branch uuid default null)
returns table (sr_product_id uuid, sr_sku text, sr_name text, sr_unit text, sr_qty numeric, sr_avg_cost numeric,
               sr_value numeric, sr_reorder_level numeric, sr_sale_price numeric, sr_active boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_accounting_access(p_business);
  return query
  select p.id, p.sku, p.name, p.unit,
         coalesce(sum(b.qty), 0)::numeric,
         (case when coalesce(sum(b.qty), 0) > 0 then sum(b.qty * b.avg_cost) / sum(b.qty) else 0 end)::numeric,
         coalesce(sum(round(b.qty * b.avg_cost, 2)), 0)::numeric,
         p.reorder_level, p.sale_price, p.is_active
  from public.products p
  left join public.stock_balances b on b.product_id = p.id and (p_branch is null or b.branch_id = p_branch)
  where p.business_id = p_business
  group by p.id
  order by p.name;
end $$;

-- ---------- RLS + GRANTS --------------------------------------------

alter table public.modules               enable row level security;
alter table public.business_type_modules enable row level security;
alter table public.parties               enable row level security;
alter table public.products              enable row level security;
alter table public.stock_balances        enable row level security;
alter table public.stock_movements       enable row level security;
alter table public.invoices              enable row level security;
alter table public.invoice_lines         enable row level security;

create policy modules_select on public.modules for select to authenticated using (true);
create policy business_type_modules_select on public.business_type_modules for select to authenticated using (true);

create policy parties_select on public.parties for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));
create policy products_select on public.products for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));
create policy stock_balances_select on public.stock_balances for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));
create policy stock_movements_select on public.stock_movements for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));
create policy invoices_select on public.invoices for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));
create policy invoice_lines_select on public.invoice_lines for select to authenticated
  using (public.has_business_role(business_id, array['owner','manager','accountant']));

revoke all on public.modules, public.business_type_modules, public.parties, public.products, public.stock_balances, public.invoices, public.invoice_lines, public.stock_movements from anon;
revoke insert, update, delete on
  public.modules, public.business_type_modules, public.parties, public.products,
  public.stock_balances, public.stock_movements, public.invoices, public.invoice_lines
from authenticated;

revoke execute on function
  public.module_enabled(uuid, text),
  public.system_account(uuid, text),
  public.resolve_branch(uuid, uuid),
  public.stock_apply(uuid, uuid, uuid, numeric, numeric),
  public.business_modules(uuid),
  public.create_party(uuid, text, text, text, text, text),
  public.update_party(uuid, text, text, text, text, boolean),
  public.record_party_payment(uuid, uuid, uuid, text, uuid, numeric, date, text),
  public.create_product(uuid, text, text, text, numeric, numeric),
  public.update_product(uuid, text, text, numeric, numeric, boolean),
  public.adjust_stock(uuid, uuid, uuid, numeric, numeric, date, text),
  public.post_sale(uuid, uuid, uuid, date, jsonb, numeric, uuid, text),
  public.post_purchase(uuid, uuid, uuid, date, jsonb, numeric, uuid, text),
  public.void_invoice(uuid, date, text),
  public.party_balances(uuid, date),
  public.party_ledger(uuid, uuid, date, date),
  public.stock_report(uuid, uuid)
from public, anon, authenticated;

grant execute on function
  public.business_modules(uuid),
  public.create_party(uuid, text, text, text, text, text),
  public.update_party(uuid, text, text, text, text, boolean),
  public.record_party_payment(uuid, uuid, uuid, text, uuid, numeric, date, text),
  public.create_product(uuid, text, text, text, numeric, numeric),
  public.update_product(uuid, text, text, numeric, numeric, boolean),
  public.adjust_stock(uuid, uuid, uuid, numeric, numeric, date, text),
  public.post_sale(uuid, uuid, uuid, date, jsonb, numeric, uuid, text),
  public.post_purchase(uuid, uuid, uuid, date, jsonb, numeric, uuid, text),
  public.void_invoice(uuid, date, text),
  public.party_balances(uuid, date),
  public.party_ledger(uuid, uuid, date, date),
  public.stock_report(uuid, uuid)
to authenticated;
