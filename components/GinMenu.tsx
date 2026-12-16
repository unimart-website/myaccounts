import Link from 'next/link'
import { can, type Access } from '@/lib/permissions'
import { createClient } from '@/lib/supabase/server'

type Item = [label: string, path: string, resource: string, action?: string]

const GROUPS: [title: string, icon: string, items: Item[]][] = [
  ['Structure', '🗂️', [['Chart of accounts', 'accounts', 'accounts'], ['Parties', 'parties', 'parties'], ['Products and stock', 'inventory', 'inventory']]],
  ['Accounts', '👤', [['Cash and expenses', 'quick-entry', 'vouchers', 'create'], ['New voucher', 'vouchers/new', 'vouchers', 'create'], ['Vouchers', 'vouchers', 'vouchers'], ['Bank reconciliation', 'bank-reconciliation', 'banking']]],
  ['Accounts reports', '🖨️', [['Ledger', 'reports/ledger', 'reports'], ['Lene dene', 'reports/receivables-payables', 'parties'], ['Trial balance', 'reports/trial-balance', 'reports'], ['Cash flow', 'reports/cash-flow', 'reports'], ['Profit and loss', 'reports/profit-loss', 'reports'], ['Balance sheet', 'reports/balance-sheet', 'reports']]],
  ['Sales', '🏷️', [['New sale', 'sales/new', 'sales', 'create'], ['Sale bills', 'sales', 'sales']]],
  ['Purchases', '🧾', [['Kanda purchase', 'gin', 'purchases'], ['Purchase bills', 'purchases', 'purchases']]],
  ['Ginning reports', '📊', [['Ginning reports', 'gin/reports', 'reports']]],
  ['Production', '🏭', [['Production', 'gin', 'purchases']]],
  ['System', '⚙️', [['Team', 'team', 'team'], ['Roles', 'team/roles', 'team'], ['Branches', 'branches', 'branches'], ['Financial years', 'financial-years', 'financial_years'], ['Activity log', 'activity', 'audit']]],
]

// Supabase ek dafa mein 1000 rows deta hai, is liye tukron mein parhte hain.
async function all(query: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }>) {
  const rows: any[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await query(i, i + 999)
    if (error) return null
    rows.push(...(data ?? []))
    if ((data?.length ?? 0) < 1000) return rows
  }
}

export default async function GinMenu({ base, access }: { base: string; access: Access | null }) {
  const id = base.split('/').pop() as string
  const allow = (resource: string, action = 'view') => !!access && can(access, resource, action)
  const supabase = await createClient()
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' })
  const n = (v: number) => v.toLocaleString('en-PK', { maximumFractionDigits: 2 })
  const sum = (rows: any[], f: (r: any) => number) => rows.reduce((t, r) => t + f(r), 0)

  const [cash, slips, batches] = await Promise.all([
    allow('reports') ? all((a, b) => supabase.from('voucher_entries')
      .select('debit,credit,accounts!inner(is_cash),vouchers!inner(voucher_date,status,reverses_voucher_id)')
      .eq('business_id', id).eq('accounts.is_cash', true).lte('vouchers.voucher_date', today).order('id').range(a, b)) : null,
    allow('purchases') ? all((a, b) => supabase.from('gin_weighments').select('net_kg,invoices!inner(invoice_date,status)')
      .eq('business_id', id).eq('invoices.invoice_date', today).eq('invoices.status', 'active').order('invoice_id').range(a, b)) : null,
    allow('purchases') ? all((a, b) => supabase.from('gin_batches').select('used_kg,lint_kg,seed_kg')
      .eq('business_id', id).eq('batch_date', today).order('id').range(a, b)) : null,
  ])

  const activity: [string, string][] = []
  if (cash) {
    const todays = cash.filter((r) => r.vouchers.voucher_date === today && r.vouchers.status === 'posted' && !r.vouchers.reverses_voucher_id)
    const balance = sum(cash, (r) => Number(r.debit) - Number(r.credit))
    activity.push(['Cash in hand', `${n(Math.abs(balance))} ${balance < 0 ? 'Cr' : 'Dr'}`],
      ['Cash paid', n(sum(todays, (r) => Number(r.credit)))], ['Cash received', n(sum(todays, (r) => Number(r.debit)))])
  }
  if (slips) {
    const kg = sum(slips, (r) => r.net_kg)
    activity.push(['No. of weighments', n(slips.length)], ['Total weight (kg)', n(kg)], ['Total weight (maund-kg)', `${Math.floor(kg / 40)}-${kg % 40}`])
  }
  if (batches) {
    activity.push(['Phutti used (kg)', n(sum(batches, (r) => r.used_kg))], ['Rui produced (kg)', n(sum(batches, (r) => r.lint_kg))], ['Binola produced (kg)', n(sum(batches, (r) => r.seed_kg))])
  }

  return (
    <div className="gin-home">
      <nav className="gin-side" aria-label="Main menu">
        {GROUPS.map(([title, icon, items]) => {
          const shown = items.filter(([, , resource, action]) => allow(resource, action))
          if (!shown.length) return null
          return (
            <details key={title} name="gin-menu">
              <summary><span aria-hidden="true">{icon}</span>{title}</summary>
              {shown.map(([label, path]) => <Link key={label} href={`${base}/${path}`}>{label}</Link>)}
            </details>
          )
        })}
      </nav>
      <section className="card gin-activity">
        <h2>Daily activity</h2>
        <p className="usage">{today}</p>
        {activity.length === 0 ? <p>Nothing to show for your role.</p> : (
          <dl>{activity.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        )}
      </section>
    </div>
  )
}
