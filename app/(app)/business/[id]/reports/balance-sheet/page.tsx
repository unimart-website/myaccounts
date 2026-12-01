import { createClient } from '@/lib/supabase/server'
import { getBranches, getBusiness, requirePermission } from '@/lib/business'
import { formatMoney, one, todayISO } from '@/lib/format'
import ReportFilter from '@/components/ReportFilter'
import PrintButton from '@/components/PrintButton'

type Row = { bs_group: string; bs_code: string; bs_name: string; bs_type: string; bs_amount: number }

function Section({ title, rows, total }: { title: string; rows: Row[]; total: number }) {
  return (
    <>
      <tr className="section"><td colSpan={2}>{title}</td></tr>
      {rows.length === 0 && <tr><td colSpan={2} className="muted">Nothing to show.</td></tr>}
      {rows.map((r) => (
        <tr key={r.bs_code}>
          <td>{r.bs_name} <span className="muted">({r.bs_group})</span></td>
          <td className="num">{formatMoney(r.bs_amount)}</td>
        </tr>
      ))}
      <tr>
        <td><strong>Total {title.toLowerCase()}</strong></td>
        <td className="num"><strong>{formatMoney(total)}</strong></td>
      </tr>
    </>
  )
}

export default async function BalanceSheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  await requirePermission(id, 'reports', 'view')
  const sp = await searchParams
  const asOf = one(sp.as_of) || todayISO()
  const branchId = one(sp.branch)

  const business = await getBusiness(id)
  const branches = await getBranches(id)
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('balance_sheet', {
    p_business: id,
    p_as_of: asOf,
    p_branch: branchId || null,
  })
  const rows = (data ?? []) as Row[]
  const assets = rows.filter((r) => r.bs_type === 'asset')
  const liabilities = rows.filter((r) => r.bs_type === 'liability')
  const equity = rows.filter((r) => r.bs_type === 'equity')
  const sum = (list: Row[]) => list.reduce((s, r) => s + Number(r.bs_amount), 0)
  const totalAssets = sum(assets)
  const totalLiabilities = sum(liabilities)
  const totalEquity = sum(equity)
  const balanced = Math.round(totalAssets * 100) === Math.round((totalLiabilities + totalEquity) * 100)

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="report-title">Balance sheet</h2>
          <p className="usage">
            As of {asOf}. Amounts in {business?.currency}. Net profit includes all periods until year closing is added.
          </p>
        </div>
        <PrintButton />
      </div>
      <ReportFilter mode="asof" asOf={asOf} branchId={branchId} branches={branches} />

      {error && <div className="alert alert-error">{error.message}</div>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Account</th><th className="num">Amount</th></tr>
          </thead>
          <tbody>
            <Section title="Assets" rows={assets} total={totalAssets} />
            <Section title="Liabilities" rows={liabilities} total={totalLiabilities} />
            <Section title="Equity" rows={equity} total={totalEquity} />
          </tbody>
          <tfoot>
            <tr>
              <td>Liabilities plus equity</td>
              <td className="num">{formatMoney(totalLiabilities + totalEquity)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={balanced ? 'balance-ok' : 'balance-bad'}>
        {balanced ? 'Assets equal liabilities plus equity.' : 'Assets do not equal liabilities plus equity. Contact support.'}
      </p>
    </div>
  )
}
