import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { adminCan, requireAdmin } from '@/lib/admin'
import { formatDate, formatMoney } from '@/lib/format'
import PaymentDecision from '@/components/PaymentDecision'

type Payment = {
  id: string
  user_id: string
  customer_name: string
  customer_email: string
  business_name: string | null
  bank_name: string
  account_number: string
  amount: number
  payment_date: string
  reference: string | null
  notes: string | null
  slip_path: string
  status: string
  verified_at: string | null
  verification_notes: string | null
  created_at: string
  plans: { name: string; monthly_price: number; yearly_price: number } | null
}

export default async function PaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const role = await requireAdmin('payments', 'view')
  const { id } = await params
  const supabase = await createClient()
  const { data } = await supabase
    .from('payment_requests')
    .select('id,user_id,customer_name,customer_email,business_name,bank_name,account_number,amount,payment_date,reference,notes,slip_path,status,verified_at,verification_notes,created_at,plans(name,monthly_price,yearly_price)')
    .eq('id', id)
    .maybeSingle()
  if (!data) notFound()
  const p = data as unknown as Payment

  // Slip private bucket mein hai: 5 minute ka signed link.
  const { data: signed } = await supabase.storage.from('payment-slips').createSignedUrl(p.slip_path, 300)
  const isPdf = p.slip_path.toLowerCase().endsWith('.pdf')

  const rows: [string, string][] = [
    ['Customer', `${p.customer_name} (${p.customer_email})`],
    ['Business', p.business_name ?? ''],
    ['Plan', p.plans ? `${p.plans.name} (monthly ${formatMoney(p.plans.monthly_price)}, yearly ${formatMoney(p.plans.yearly_price)})` : ''],
    ['Amount paid', formatMoney(p.amount)],
    ['Payment date', formatDate(p.payment_date)],
    ['Bank', p.bank_name],
    ['Account or transaction number', p.account_number],
    ['Reference', p.reference ?? ''],
    ['Customer notes', p.notes ?? ''],
    ['Submitted', formatDate(p.created_at.slice(0, 10))],
  ]

  return (
    <div className="stack">
      <p><Link href="/admin/payments">Back to payments</Link></p>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1 style={{ fontSize: '1.6rem' }}>Payment of {formatMoney(p.amount)}</h1>
        <span className={`status ${p.status === 'verified' ? 'status-posted' : p.status === 'rejected' ? 'status-reversed' : 'status-off'}`}
          style={{ textTransform: 'capitalize' }}>{p.status}</span>
      </div>

      <div className="table-wrap">
        <table className="table">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}><td style={{ width: 240 }}>{k}</td><td>{v}</td></tr>
            ))}
            <tr>
              <td>Customer account</td>
              <td><Link href={`/admin/accounts/${p.user_id}`}>Open account</Link></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3>Payment slip</h3>
        {signed?.signedUrl ? (
          isPdf ? (
            <a className="btn" href={signed.signedUrl} target="_blank" rel="noopener noreferrer">Open the PDF slip</a>
          ) : (
            <a href={signed.signedUrl} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={signed.signedUrl} alt="Payment slip" style={{ maxWidth: '100%', maxHeight: 560, borderRadius: 8, border: '1px solid var(--border)' }} />
            </a>
          )
        ) : (
          <div className="alert alert-error">Could not open the slip. It may have been removed.</div>
        )}
        <p className="hint" style={{ marginTop: 8, marginBottom: 0 }}>This link works for 5 minutes. Reload the page for a new one.</p>
      </div>

      {p.status !== 'pending' && (
        <div className="card">
          <h3>Decision</h3>
          <p>{p.status === 'verified' ? 'Verified' : 'Rejected'}{p.verified_at ? ` on ${formatDate(p.verified_at.slice(0, 10))}` : ''}.</p>
          {p.verification_notes && <p className="hint" style={{ marginBottom: 0 }}>Notes: {p.verification_notes}</p>}
        </div>
      )}

      {p.status === 'pending' && adminCan(role, 'payments', 'edit') && <PaymentDecision requestId={p.id} />}
    </div>
  )
}
