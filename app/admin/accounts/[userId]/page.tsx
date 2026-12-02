import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { adminCan, requireAdmin } from '@/lib/admin'
import { formatDate, formatMoney } from '@/lib/format'
import { AccountNoteForm, AccountStatusForm, SetSubscriptionForm } from '@/components/AdminAccountTools'

type Detail = {
  profile: { id: string; name: string; email: string; status: string; status_reason: string | null; last_login: string | null; created: string; is_admin: boolean }
  businesses: { id: string; name: string; created: string }[]
  subscription: { plan: string; start: string; expiry: string | null } | null
  status_history: { at: string; old: string; new: string; reason: string | null; by: string }[]
  notes: { at: string; note: string; by: string }[]
  subscription_history: { at: string; action: string; plan: string; start: string | null; expiry: string | null; notes: string | null }[]
  payments: { id: string; at: string; amount: number; status: string; plan: string }[]
}

const day = (iso: string) => formatDate(iso.slice(0, 10))

export default async function AccountDetailPage({ params }: { params: Promise<{ userId: string }> }) {
  const role = await requireAdmin('accounts', 'view')
  const { userId } = await params
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('admin_account_detail', { p_user: userId })
  if (error || !data) notFound()
  const d = data as Detail
  const canEdit = adminCan(role, 'accounts', 'edit')
  const canSub = adminCan(role, 'subscriptions', 'edit')

  let plans: { id: string; name: string }[] = []
  if (canSub) {
    const res = await supabase.rpc('admin_list_plans')
    plans = ((res.data ?? []) as { id: string; name: string }[]).map((p) => ({ id: p.id, name: p.name }))
  }

  return (
    <div className="stack">
      <p><Link href="/admin/accounts">Back to accounts</Link></p>
      <div className="card">
        <h1 style={{ fontSize: '1.6rem' }}>{d.profile.name || d.profile.email}</h1>
        <p className="usage">{d.profile.email}</p>
        <p>
          <span className={`status ${d.profile.status === 'active' ? 'status-posted' : 'status-reversed'}`} style={{ textTransform: 'capitalize' }}>
            {d.profile.status}
          </span>
          {d.profile.is_admin && <span className="badge" style={{ marginLeft: 8 }}>Admin account</span>}
        </p>
        {d.profile.status_reason && <p className="hint">Reason: {d.profile.status_reason}</p>}
        <p className="hint" style={{ marginBottom: 0 }}>
          Joined {day(d.profile.created)}. Last login {d.profile.last_login ? day(d.profile.last_login) : 'never'}.
          Plan: {d.subscription ? `${d.subscription.plan}${d.subscription.expiry ? `, until ${formatDate(d.subscription.expiry)}` : ''}` : 'Free'}.
        </p>
      </div>

      {canEdit && !d.profile.is_admin && (
        <div style={{ display: 'grid', gap: 20 }}>
          <AccountStatusForm userId={userId} status={d.profile.status} />
          <AccountNoteForm userId={userId} />
        </div>
      )}
      {canSub && <SetSubscriptionForm userId={userId} plans={plans} />}

      <div>
        <h3>Businesses ({d.businesses.length})</h3>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Created</th></tr></thead>
            <tbody>
              {d.businesses.length === 0 && <tr><td colSpan={2} className="muted">None.</td></tr>}
              {d.businesses.map((b) => <tr key={b.id}><td>{b.name}</td><td>{day(b.created)}</td></tr>)}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3>Payments</h3>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Plan</th><th className="num">Amount</th><th>Status</th></tr></thead>
            <tbody>
              {d.payments.length === 0 && <tr><td colSpan={4} className="muted">None.</td></tr>}
              {d.payments.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/admin/payments/${p.id}`}>{day(p.at)}</Link></td>
                  <td>{p.plan}</td>
                  <td className="num">{formatMoney(p.amount)}</td>
                  <td style={{ textTransform: 'capitalize' }}>{p.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3>Subscription history</h3>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>When</th><th>Action</th><th>Plan</th><th>From</th><th>To</th><th>Note</th></tr></thead>
            <tbody>
              {d.subscription_history.length === 0 && <tr><td colSpan={6} className="muted">None.</td></tr>}
              {d.subscription_history.map((h, i) => (
                <tr key={i}>
                  <td>{day(h.at)}</td>
                  <td style={{ textTransform: 'capitalize' }}>{h.action}</td>
                  <td>{h.plan}</td>
                  <td>{h.start ? formatDate(h.start) : ''}</td>
                  <td>{h.expiry ? formatDate(h.expiry) : ''}</td>
                  <td className="muted">{h.notes ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3>Status history</h3>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>When</th><th>Change</th><th>Reason</th><th>By</th></tr></thead>
            <tbody>
              {d.status_history.length === 0 && <tr><td colSpan={4} className="muted">No changes.</td></tr>}
              {d.status_history.map((h, i) => (
                <tr key={i}>
                  <td>{day(h.at)}</td>
                  <td style={{ textTransform: 'capitalize' }}>{h.old} to {h.new}</td>
                  <td className="muted">{h.reason ?? ''}</td>
                  <td>{h.by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3>Internal notes</h3>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>When</th><th>Note</th><th>By</th></tr></thead>
            <tbody>
              {d.notes.length === 0 && <tr><td colSpan={3} className="muted">No notes.</td></tr>}
              {d.notes.map((n, i) => <tr key={i}><td>{day(n.at)}</td><td>{n.note}</td><td>{n.by}</td></tr>)}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
