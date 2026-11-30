import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getBusiness, requireModule } from '@/lib/business'
import { formatMoney, one, todayISO } from '@/lib/format'
import ReportFilter from '@/components/ReportFilter'
import PrintButton from '@/components/PrintButton'

type Row = { pb_party_id: string; pb_name: string; pb_type: string; pb_balance: number }

export default async function ReceivablesPayablesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  await requireModule(id, 'parties')
  const sp = await searchParams
  const asOf = one(sp.as_of) || todayISO()
  const business = await getBusiness(id)
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('party_balances', { p_business: id, p_as_of: asOf })
  const rows = (data ?? []) as Row[]
  const receivables = rows.filter((r) => Number(r.pb_balance) > 0)
  const payables = rows.filter((r) => Number(r.pb_balance) < 0)
  const totalR = receivables.reduce((s, r) => s + Number(r.pb_balance), 0)
  const totalP = payables.reduce((s, r) => s + Math.abs(Number(r.pb_balance)), 0)

  const table = (list: Row[], total: number, title: string, sign: 1 | -1) => (
    <div>
      <h3>{title}</h3>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={2} className="muted">Nothing outstanding.</td></tr>}
            {list.map((r) => (
              <tr key={r.pb_party_id}>
                <td><Link href={`/business/${id}/parties/${r.pb_party_id}`}>{r.pb_name}</Link></td>
                <td className="num">{formatMoney(Number(r.pb_balance) * sign)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total</td><td className="num">{formatMoney(total)}</td></tr></tfoot>
        </table>
      </div>
    </div>
  )

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="report-title">Receivables and payables</h2>
          <p className="usage">As of {asOf}. Amounts in {business?.currency}.</p>
        </div>
        <PrintButton />
      </div>
      <ReportFilter mode="asof" asOf={asOf} branchId="" branches={[]} />
      {error && <div className="alert alert-error">{error.message}</div>}
      {table(receivables, totalR, 'Outstanding receivables (owed to you)', 1)}
      {table(payables, totalP, 'Outstanding payables (you owe)', -1)}
    </div>
  )
}
