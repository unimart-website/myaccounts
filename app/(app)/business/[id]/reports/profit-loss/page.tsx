import { createClient } from '@/lib/supabase/server'
import { getBranches, getBusiness, getOpenYear, requirePermission } from '@/lib/business'
import { formatMoney, one, todayISO } from '@/lib/format'
import ReportFilter from '@/components/ReportFilter'
import PrintButton from '@/components/PrintButton'

type Row = { pl_group: string; pl_code: string; pl_name: string; pl_type: string; pl_amount: number }

function Section({ title, rows, total }: { title: string; rows: Row[]; total: number }) {
  return (
    <>
      <tr className="section"><td colSpan={3}>{title}</td></tr>
      {rows.length === 0 && <tr><td colSpan={3} className="muted">Nothing in this period.</td></tr>}
      {rows.map((r) => (
        <tr key={r.pl_code}>
          <td>{r.pl_code}</td>
          <td>{r.pl_name} <span className="muted">({r.pl_group})</span></td>
          <td className="num">{formatMoney(r.pl_amount)}</td>
        </tr>
      ))}
      <tr>
        <td colSpan={2}><strong>Total {title.toLowerCase()}</strong></td>
        <td className="num"><strong>{formatMoney(total)}</strong></td>
      </tr>
    </>
  )
}

export default async function ProfitLossPage({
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

  const business = await getBusiness(id)
  const branches = await getBranches(id)
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('profit_and_loss', {
    p_business: id,
    p_from: from,
    p_to: to,
    p_branch: branchId || null,
  })
  const rows = (data ?? []) as Row[]
  const income = rows.filter((r) => r.pl_type === 'income')
  const expenses = rows.filter((r) => r.pl_type === 'expense')
  const totalIncome = income.reduce((s, r) => s + Number(r.pl_amount), 0)
  const totalExpenses = expenses.reduce((s, r) => s + Number(r.pl_amount), 0)
  const net = totalIncome - totalExpenses

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="report-title">Profit and loss</h2>
          <p className="usage">{from} to {to}. Amounts in {business?.currency}.</p>
        </div>
        <PrintButton />
      </div>
      <ReportFilter mode="range" from={from} to={to} branchId={branchId} branches={branches} />

      {error && <div className="alert alert-error">{error.message}</div>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Code</th><th>Account</th><th className="num">Amount</th></tr>
          </thead>
          <tbody>
            <Section title="Income" rows={income} total={totalIncome} />
            <Section title="Expenses" rows={expenses} total={totalExpenses} />
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>{net >= 0 ? 'Net profit' : 'Net loss'}</td>
              <td className="num">{formatMoney(Math.abs(net))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}
