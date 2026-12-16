-- Cotton Ginner: category, kanda khareed, production. 001-007 ke baad chalayein. 1 maund = 40 kg.
begin;
insert into public.business_types (code,name,sort_order) values ('cotton_ginner','Cotton Ginner',25);
insert into public.modules (code,name,description,sort_order) values ('gin','Kanda and production','Weighbridge purchase and ginning.',45);
insert into public.business_type_modules (business_type_id,module_code)
select t.id,m.code from public.business_types t, public.modules m
where t.code='cotton_ginner' and m.code in ('quick_entry','parties','inventory','sales','purchases','gin');
alter table public.stock_movements drop constraint stock_movements_movement_type_check;
alter table public.stock_movements add constraint stock_movements_movement_type_check
  check (movement_type in ('purchase','sale','sale_void','purchase_void','adjustment','production'));

create table public.gin_weighments (
  invoice_id uuid primary key references public.invoices(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  vehicle_no text, gross_kg int not null, tare_kg int not null, cut_kg int not null, net_kg int not null,
  rate numeric(18,2) not null);
create table public.gin_batches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  batch_date date not null, used_kg int not null, lint_kg int not null, seed_kg int not null,
  waste_kg int not null, cost numeric(18,2) not null, created_at timestamptz not null default now());
alter table public.gin_weighments enable row level security;
alter table public.gin_batches enable row level security;
create policy gw_select on public.gin_weighments for select to authenticated using (public.has_permission(business_id,'purchases','view')
  and exists (select 1 from public.invoices i where i.id=invoice_id));
create policy gb_select on public.gin_batches for select to authenticated using (public.has_permission(business_id,'purchases','view'));
revoke all on public.gin_weighments, public.gin_batches from anon, authenticated;
grant select on public.gin_weighments, public.gin_batches to authenticated;

create function public.gin_product(p_business uuid, p_name text) returns uuid
language plpgsql security definer set search_path=public as $$
declare v uuid;
begin
  insert into public.products (business_id,name,unit) values (p_business,p_name,'maund') on conflict do nothing;
  select id into v from public.products where business_id=p_business and lower(name)=lower(p_name) and is_active and unit='maund';
  if v is null then raise exception 'Product % must be active with unit maund.', p_name; end if;
  return v;
end $$;

create function public.gin_purchase(p_business uuid, p_branch uuid, p_party uuid, p_date date, p_vehicle text,
  p_gross int, p_tare int, p_cut int, p_rate numeric, p_paid numeric, p_account uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare v_net int; v_inv uuid;
begin
  perform public.require_permission(p_business,'purchases','create');
  if not public.module_enabled(p_business,'gin') then raise exception 'Not a Cotton Ginner business.'; end if;
  v_net := p_gross - p_tare - coalesce(p_cut,0);
  if v_net is null or p_tare < 0 or coalesce(p_cut,0) < 0 or v_net <= 0 then raise exception 'Check the weights.'; end if;
  v_inv := public.post_purchase(p_business,p_branch,p_party,p_date,
    jsonb_build_array(jsonb_build_object('product_id',public.gin_product(p_business,'Phutti'),'qty',round(v_net/40.0,3),'unit_price',p_rate)),
    p_paid,p_account,'Kanda '||coalesce(p_vehicle,''));
  insert into public.gin_weighments values (v_inv,p_business,p_vehicle,p_gross,p_tare,coalesce(p_cut,0),v_net,p_rate);
  return v_inv;
end $$;

-- Phutti ki lagat rui, binola, waste par un ki bazari qeemat ke hisaab se taqseem hoti hai.
create function public.gin_produce(p_business uuid, p_branch uuid, p_date date, p_used int,
  p_lint int, p_seed int, p_waste int, p_lint_rate numeric, p_seed_rate numeric, p_waste_rate numeric) returns uuid
language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_raw uuid; v_avg numeric; v_cost numeric; v_worth numeric; v_id uuid; r record; v_p uuid;
begin
  perform public.require_permission(p_business,'purchases','create');
  if not public.module_enabled(p_business,'gin') then raise exception 'Not a Cotton Ginner business.'; end if;
  if p_date is null or p_used is null or p_used <= 0 or least(p_lint,p_seed,p_waste) < 0
     or p_lint+p_seed+p_waste > p_used or least(p_lint_rate,p_seed_rate,p_waste_rate) < 0 then
    raise exception 'Check date, weights and rates.'; end if;
  v_worth := p_lint*p_lint_rate + p_seed*p_seed_rate + p_waste*p_waste_rate;
  if v_worth is null or v_worth <= 0 then raise exception 'Enter market rates for the output.'; end if;
  v_branch := public.resolve_branch(p_business,p_branch);
  v_raw := public.gin_product(p_business,'Phutti');
  select avg_cost into v_avg from public.stock_balances where product_id=v_raw and branch_id=v_branch for update;
  if v_avg is null then raise exception 'No Phutti stock.'; end if;
  v_cost := round(p_used/40.0*v_avg,2);
  perform public.stock_apply(p_business,v_branch,v_raw,-round(p_used/40.0,3),v_avg);
  insert into public.stock_movements (business_id,branch_id,product_id,movement_date,movement_type,qty,unit_cost,created_by)
  values (p_business,v_branch,v_raw,p_date,'production',-round(p_used/40.0,3),v_avg,auth.uid());
  for r in select * from (values ('Rui (Lint)',p_lint,p_lint_rate),('Binola',p_seed,p_seed_rate),('Waste',p_waste,p_waste_rate)) x(n,kg,rate) loop
    continue when r.kg = 0;
    v_p := public.gin_product(p_business,r.n);
    v_avg := round(v_cost * (r.kg*r.rate/v_worth) / (r.kg/40.0), 6);
    perform public.stock_apply(p_business,v_branch,v_p,round(r.kg/40.0,3),v_avg);
    insert into public.stock_movements (business_id,branch_id,product_id,movement_date,movement_type,qty,unit_cost,created_by)
    values (p_business,v_branch,v_p,p_date,'production',round(r.kg/40.0,3),v_avg,auth.uid());
  end loop;
  insert into public.gin_batches (business_id,batch_date,used_kg,lint_kg,seed_kg,waste_kg,cost)
  values (p_business,p_date,p_used,p_lint,p_seed,p_waste,v_cost) returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.gin_product(uuid,text),
  public.gin_purchase(uuid,uuid,uuid,date,text,int,int,int,numeric,numeric,uuid),
  public.gin_produce(uuid,uuid,date,int,int,int,int,numeric,numeric,numeric) from public, anon, authenticated;
grant execute on function
  public.gin_purchase(uuid,uuid,uuid,date,text,int,int,int,numeric,numeric,uuid),
  public.gin_produce(uuid,uuid,date,int,int,int,int,numeric,numeric,numeric) to authenticated;
commit;
