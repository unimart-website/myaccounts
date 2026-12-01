import { createClient } from '@/lib/supabase/server'
import { getBranches, getBusiness, requirePermission } from '@/lib/business'
import { ACCOUNT_TYPE_LABELS } from '@/lib/accounting'
import { formatMoney, one, todayISO } from '@/lib/format'
import ReportFilter from '@/components/ReportFilter'
import PrintButton from '@/components/PrintButton'

type Row = { acc_id: string; acc_code: string; acc_name: string; acc_type: string; debit_total: number; credit_total: number }

export default async function TrialBalancePage({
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
  const { data, error } = await supabase.rpc('trial_balance', {
    p_business: id,
    p_as_of: asOf,
    p_branch: branchId || null,
  })
  const rows = (data ?? []) as Row[]
  const totalDebit = rows.reduce((s, r) => s + Number(r.debit_total), 0)
  const totalCredit = rows.reduce((s, r) => s + Number(r.credit_total), 0)
  const balanced = Math.round(totalDebit * 100) === Math.round(totalCredit * 100)

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="report-title">Trial balance</h2>
          <p className="usage">As of {asOf}. Amounts in {business?.currency}.</p>
        </div>
        <PrintButton />
      </div>
      <ReportFilter mode="asof" asOf={asOf} branchId={branchId} branches={branches} />

      {error && <div className="alert alert-error">{error.message}</div>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Account</th>
              <th>Type</th>
              <th className="num">Debit</th>
              <th className="num">Credit</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={5} className="muted">No balances up to this date.</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.acc_id}>
                <td>{r.acc_code}</td>
                <td>{r.acc_name}</td>
                <td>{ACCOUNT_TYPE_LABELS[r.acc_type] ?? r.acc_type}</td>
                <td className="num">{Number(r.debit_total) > 0 ? formatMoney(r.debit_total) : ''}</td>
                <td className="num">{Number(r.credit_total) > 0 ? formatMoney(r.credit_total) : ''}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3}>Total</td>
              <td className="num">{formatMoney(totalDebit)}</td>
              <td className="num">{formatMoney(totalCredit)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={balanced ? 'balance-ok' : 'balance-bad'}>
        {balanced ? 'Debits equal credits.' : 'Debits and credits do not match. Contact support.'}
      </p>
    </div>
  )
}
