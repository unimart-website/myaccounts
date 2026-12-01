-- =====================================================================
-- Rising Ledger | Migration 006 - Table grants for logged-in users
-- Naye Supabase projects tables ko khud ba khud "authenticated" ko nahi dete.
-- Iske baghair login ke baad profile/business padhna "permission denied" deta hai.
-- RLS policies phir bhi lagi rehti hain: user sirf wahi rows dekhta hai jo uski hon.
-- Ye file dobara chalane mein koi nuqsan nahi (idempotent).
-- =====================================================================

grant usage on schema public to anon, authenticated;

grant select on
  public.profiles, public.admin_users, public.business_types, public.plans, public.subscriptions,
  public.businesses, public.business_members, public.branches, public.audit_logs,
  public.financial_years, public.account_groups, public.accounts, public.vouchers, public.voucher_entries,
  public.bank_reconciliations, public.reconciled_entries,
  public.modules, public.business_type_modules, public.parties, public.products,
  public.stock_balances, public.stock_movements, public.invoices, public.invoice_lines,
  public.business_roles, public.role_permissions, public.business_invitations
to authenticated;

-- Column-level update (migration 001) ke liye select bhi chahiye tha; upar mil gaya.
grant update (full_name) on public.profiles to authenticated;
grant update (name, logo_path, owner_name, email, phone, country, city, address,
              currency, fy_start_month, tax_info, registration_number)
  on public.businesses to authenticated;
