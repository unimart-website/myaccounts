import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/admin'
import { formatDate, formatMoney, one } from '@/lib/format'

type Row = {
  id: string
  created_at: string
  customer_name: string
  customer_email: string
  amount: number
  status: string
  payment_date: string
  plans: { name: string } | null
}

const TABS = [
  { key: 'all', label: 'All payments' },
  { key: 'pending', label: 'New (pending)' },
  { key: 'verified', label: 'Verified' },
  { key: 'rejected', label: 'Rejected' },
]

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdmin('payments', 'view')
  const sp = await searchParams
  const status = TABS.some((t) => t.key === one(sp.status)) ? one(sp.status) : 'all'

  const supabase = await createClient()
  let query = supabase
    .from('payment_requests')
    .select('id,created_at,customer_name,customer_email,amount,status,payment_date,plans(name)')
    .order('created_at', { ascending: false })
    .limit(200)
  if (status !== 'all') query = query.eq('status', status)
  const { data, error } = await query
  const rows = (data ?? []) as unknown as Row[]

  return (
    <div className="stack">
      <div>
        <h1>Payments</h1>
        <p className="usage">Bank transfers submitted by customers. Open one to see the slip and verify it.</p>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/payments?status=${t.key}`} className={t.key === status ? 'btn btn-primary' : 'btn'}>{t.label}</Link>
        ))}
      </div>
      {error && <div className="alert alert-error">{error.message}</div>}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Submitted</th><th>Customer</th><th>Plan</th><th className="num">Amount</th><th>Paid on</th><th>Status</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="muted">No payments here.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td><Link href={`/admin/payments/${r.id}`}>{formatDate(r.created_at.slice(0, 10))}</Link></td>
                <td>{r.customer_name || r.customer_email}<div className="muted">{r.customer_email}</div></td>
                <td>{r.plans?.name}</td>
                <td className="num">{formatMoney(r.amount)}</td>
                <td>{formatDate(r.payment_date)}</td>
                <td>
                  <span className={`status ${r.status === 'verified' ? 'status-posted' : r.status === 'rejected' ? 'status-reversed' : 'status-off'}`}
                    style={{ textTransform: 'capitalize' }}>{r.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
