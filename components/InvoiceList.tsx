import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { formatInvoiceNo } from '@/lib/accounting'
import { formatDate, formatMoney } from '@/lib/format'

type Row = {
  id: string
  invoice_no: number
  invoice_date: string
  total: number
  paid: number
  status: string
  parties: { name: string } | null
}

export default async function InvoiceList({ kind, businessId }: { kind: 'sale' | 'purchase'; businessId: string }) {
  const supabase = await createClient()
  const { data } = await supabase
    .from('invoices')
    .select('id,invoice_no,invoice_date,total,paid,status,parties(name)')
    .eq('business_id', businessId)
    .eq('invoice_type', kind)
    .order('invoice_date', { ascending: false })
    .order('invoice_no', { ascending: false })
    .limit(100)
  const rows = (data ?? []) as unknown as Row[]
  const section = kind === 'sale' ? 'sales' : 'purchases'
  const label = kind === 'sale' ? 'sale' : 'purchase'

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2>{kind === 'sale' ? 'Sales' : 'Purchases'}</h2>
          <p className="usage">Latest 100 invoices.</p>
        </div>
        <Link href={`/business/${businessId}/${section}/new`} className="btn btn-primary">New {label}</Link>
      </div>

      {rows.length === 0 ? (
        <div className="empty">
          <h2>No {section} yet</h2>
          <Link href={`/business/${businessId}/${section}/new`} className="btn btn-primary">New {label}</Link>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Date</th>
                <th>{kind === 'sale' ? 'Customer' : 'Supplier'}</th>
                <th className="num">Total</th>
                <th className="num">{kind === 'sale' ? 'Received' : 'Paid'}</th>
                <th className="num">Due</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/business/${businessId}/${section}/${r.id}`}>{formatInvoiceNo(kind, r.invoice_no)}</Link></td>
                  <td>{formatDate(r.invoice_date)}</td>
                  <td>{r.parties?.name ?? (kind === 'sale' ? 'Walk-in' : '')}</td>
                  <td className="num">{formatMoney(r.total)}</td>
                  <td className="num">{formatMoney(r.paid)}</td>
                  <td className="num">{formatMoney(Number(r.total) - Number(r.paid))}</td>
                  <td>
                    <span className={`status ${r.status === 'active' ? 'status-posted' : 'status-reversed'}`}>
                      {r.status === 'active' ? 'Active' : 'Void'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
