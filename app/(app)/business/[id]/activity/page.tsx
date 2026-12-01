import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/business'

type Row = { af_at: string; af_actor: string; af_action: string; af_entity: string; af_details: Record<string, unknown> }

function summary(details: Record<string, unknown>): string {
  return Object.entries(details ?? {})
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(', ')
}

export default async function ActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission(id, 'audit', 'view')
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('audit_feed', { p_business: id, p_limit: 200 })
  const rows = (data ?? []) as Row[]

  return (
    <div className="stack">
      <div>
        <h2>Activity log</h2>
        <p className="usage">The latest 200 actions in this business. Entries cannot be changed or deleted.</p>
      </div>
      {error && <div className="alert alert-error">{error.message}</div>}
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={4} className="muted">No activity yet.</td></tr>}
            {rows.map((r, i) => (
              <tr key={i}>
                <td style={{ whiteSpace: 'nowrap' }}>{new Date(r.af_at).toLocaleString('en-GB')}</td>
                <td>{r.af_actor}</td>
                <td style={{ textTransform: 'capitalize' }}>{r.af_action.replace(/_/g, ' ')} {r.af_entity.replace(/_/g, ' ')}</td>
                <td className="muted">{summary(r.af_details)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
