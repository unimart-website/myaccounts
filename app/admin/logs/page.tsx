import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/admin'

type Row = { al_at: string; al_admin: string; al_action: string; al_entity: string; al_details: Record<string, unknown> }

function summary(details: Record<string, unknown>): string {
  return Object.entries(details ?? {})
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(', ')
}

export default async function AdminLogsPage() {
  await requireAdmin('logs', 'view')
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('admin_logs', { p_limit: 200 })
  const rows = (data ?? []) as Row[]

  return (
    <div className="stack">
      <div>
        <h1>Activity log</h1>
        <p className="usage">The latest 200 admin actions. Entries cannot be changed or deleted.</p>
      </div>
      {error && <div className="alert alert-error">{error.message}</div>}
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={4} className="muted">No activity yet.</td></tr>}
            {rows.map((r, i) => (
              <tr key={i}>
                <td style={{ whiteSpace: 'nowrap' }}>{new Date(r.al_at).toLocaleString('en-GB')}</td>
                <td>{r.al_admin}</td>
                <td style={{ textTransform: 'capitalize' }}>{r.al_action.replace(/_/g, ' ')} {r.al_entity}</td>
                <td className="muted">{summary(r.al_details)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
