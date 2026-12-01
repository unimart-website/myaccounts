import { createClient } from '@/lib/supabase/server'
import { getBranches, getBusiness, getOpenYear, requirePermission } from '@/lib/business'
import { formatMoney, one, todayISO } from '@/lib/format'
import ReportFilter from '@/components/ReportFilter'
import PrintButton from '@/components/PrintButton'

type Row = { cf_section: string; cf_group: string; cf_code: string; cf_name: string; cf_amount: number }

const SECTIONS = [
  { key: 'operating', title: 'Operating activities' },
  { key: 'investing', title: 'Investing activities' },
  { key: 'financing', title: 'Financing activities' },
]

function dayBefore(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

export default async function CashFlowPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  await requirePermission(id, 'reports', 'view')
  const sp = await searchParams
  const year = await getOpenYear(id)
  const from = one(sp.from) || year?.start_date || todayISO()
  const to = one(sp.to) || todayISO()
  const branchId = one(sp.branch)
  const branch = branchId || null

  const business = await getBusiness(id)
  const branches = await getBranches(id)
  const supabase = await createClient()

  const [flow, opening, closingBook] = await Promise.all([
    supabase.rpc('cash_flow', { p_business: id, p_from: from, p_to: to, p_branch: branch }),
    supabase.rpc('cash_balance', { p_business: id, p_as_of: dayBefore(from), p_branch: branch }),
    supabase.rpc('cash_balance', { p_business: id, p_as_of: to, p_branch: branch }),
  ])

  const rows = (flow.data ?? []) as Row[]
  const openingCash = Number(opening.data ?? 0)
  const closingCash = Number(closingBook.data ?? 0)
  const sum = (list: Row[]) => list.reduce((s, r) => s + Number(r.cf_amount), 0)
  const netChange = sum(rows)
  const matches = Math.round((openingCash + netChange) * 100) === Math.round(closingCash * 100)
  const error = flow.error?.message || opening.error?.message || closingBook.error?.message

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="report-title">Cash flow statement</h2>
          <p className="usage">
            {from} to {to}. Amounts in {business?.currency}. Direct method, from cash and bank accounts.
          </p>
        </div>
        <PrintButton />
      </div>
      <ReportFilter mode="range" from={from} to={to} branchId={branchId} branches={branches} />

      {error && <div className="alert alert-error">{error}</div>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Account</th><th className="num">Amount</th></tr>
          </thead>
          <tbody>
            {SECTIONS.map((s) => {
              const list = rows.filter((r) => r.cf_section === s.key)
              return (
                <SectionRows key={s.key} title={s.title} list={list} total={sum(list)} />
              )
            })}
          </tbody>
          <tfoot>
            <tr><td>Net change in cash</td><td className="num">{formatMoney(netChange)}</td></tr>
            <tr><td>Cash and bank at start</td><td className="num">{formatMoney(openingCash)}</td></tr>
            <tr><td>Cash and bank at end</td><td className="num">{formatMoney(openingCash + netChange)}</td></tr>
          </tfoot>
        </table>
      </div>
      <p className={matches ? 'balance-ok' : 'balance-bad'}>
        {matches
          ? 'Closing cash agrees with your cash and bank balances.'
          : 'Closing cash does not agree with cash and bank balances. Contact support.'}
      </p>
      <p className="hint">
        Activities are grouped by account group: Fixed Assets are investing; Long-term Liabilities and Equity are financing; everything else is operating.
      </p>
    </div>
  )
}

function SectionRows({ title, list, total }: { title: string; list: Row[]; total: number }) {
  return (
    <>
      <tr className="section"><td colSpan={2}>{title}</td></tr>
      {list.length === 0 && <tr><td colSpan={2} className="muted">No cash movement.</td></tr>}
      {list.map((r) => (
        <tr key={r.cf_code}>
          <td>{r.cf_code} {r.cf_name}</td>
          <td className="num">{formatMoney(r.cf_amount)}</td>
        </tr>
      ))}
      <tr>
        <td><strong>Net cash from {title.toLowerCase()}</strong></td>
        <td className="num"><strong>{formatMoney(total)}</strong></td>
      </tr>
    </>
  )
}
