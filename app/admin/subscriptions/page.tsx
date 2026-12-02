import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/admin'
import { formatDate, one } from '@/lib/format'

type Row = {
  sb_user_id: string
  sb_name: string
  sb_email: string
  sb_plan: string
  sb_start: string
  sb_expiry: string | null
  sb_status: string
  sb_days_left: number | null
}
type Hist = {
  sh_at: string
  sh_name: string
  sh_email: string
  sh_plan: string
  sh_action: string
  sh_start: string | null
  sh_expiry: string | null
  sh_notes: string | null
  sh_by: string
}

const TABS = [
  { key: 'all', label: 'All paid accounts' },
  { key: 'near', label: 'Near expiry' },
  { key: 'expired', label: 'Expired' },
  { key: 'renewed', label: 'Renewed' },
  { key: 'history', label: 'History' },
]

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdmin('subscriptions', 'view')
  const sp = await searchParams
  const tab = TABS.some((t) => t.key === one(sp.filter)) ? one(sp.filter) : 'all'
  const supabase = await createClient()

  const list = tab === 'history' ? null : await supabase.rpc('admin_subscriptions', { p_filter: tab, p_limit: 200 })
  const hist = tab === 'history' ? await supabase.rpc('admin_subscription_history', { p_limit: 200 }) : null
  const rows = (list?.data ?? []) as Row[]
  const history = (hist?.data ?? []) as Hist[]
  const error = list?.error ?? hist?.error

  return (
    <div className="stack">
      <div>
        <h1>Subscriptions</h1>
        <p className="usage">Paid plans only. Change dates or plans from an account&apos;s page.</p>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/subscriptions?filter=${t.key}`} className={t.key === tab ? 'btn btn-primary' : 'btn'}>{t.label}</Link>
        ))}
      </div>
      {error && <div className="alert alert-error">{error.message}</div>}

      {tab === 'history' ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>When</th><th>Customer</th><th>Plan</th><th>Action</th><th>From</th><th>To</th><th>By</th><th>Note</th></tr></thead>
            <tbody>
              {history.length === 0 && <tr><td colSpan={8} className="muted">No history yet.</td></tr>}
              {history.map((h, i) => (
                <tr key={i}>
                  <td>{formatDate(h.sh_at.slice(0, 10))}</td>
                  <td>{h.sh_name || h.sh_email}</td>
                  <td>{h.sh_plan}</td>
                  <td style={{ textTransform: 'capitalize' }}>{h.sh_action}</td>
                  <td>{h.sh_start ? formatDate(h.sh_start) : ''}</td>
                  <td>{h.sh_expiry ? formatDate(h.sh_expiry) : ''}</td>
                  <td>{h.sh_by}</td>
                  <td className="muted">{h.sh_notes ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Customer</th><th>Plan</th><th>Started</th><th>Expires</th><th className="num">Days left</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={5} className="muted">Nothing here.</td></tr>}
              {rows.map((r) => (
                <tr key={r.sb_user_id}>
                  <td>
                    <Link href={`/admin/accounts/${r.sb_user_id}`}>{r.sb_name || r.sb_email}</Link>
                    <div className="muted">{r.sb_email}</div>
                  </td>
                  <td>{r.sb_plan}</td>
                  <td>{formatDate(r.sb_start)}</td>
                  <td>{r.sb_expiry ? formatDate(r.sb_expiry) : 'No expiry'}</td>
                  <td className="num">{r.sb_days_left ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
