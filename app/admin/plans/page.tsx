import { createClient } from '@/lib/supabase/server'
import { adminCan, requireAdmin } from '@/lib/admin'
import { formatMoney } from '@/lib/format'
import PlanEditor, { type PlanData } from '@/components/PlanEditor'

const lim = (v: number | null) => (v === null ? 'Unlimited' : String(v))

export default async function PlansPage() {
  const role = await requireAdmin('plans', 'view')
  const canEdit = adminCan(role, 'plans', 'edit')
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('admin_list_plans')
  const plans = (data ?? []) as PlanData[]

  return (
    <div className="stack">
      <div>
        <h1>Plans and limits</h1>
        <p className="usage">
          Every limit below is read from the database. Change a number here and it applies immediately. An empty limit means unlimited.
        </p>
      </div>
      {error && <div className="alert alert-error">{error.message}</div>}

      {plans.map((p) => (
        <div key={p.id} className="card">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <h3 style={{ marginBottom: 0 }}>{p.name} <span className="badge">{p.code}</span></h3>
              <span className={`status ${p.is_active ? 'status-posted' : 'status-off'}`}>{p.is_active ? 'Active' : 'Inactive'}</span>
            </div>
            {canEdit && <PlanEditor plan={p} />}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="num">Monthly</th><th className="num">Yearly</th><th className="num">Businesses</th>
                  <th className="num">Branches</th><th className="num">Team</th><th className="num">Entries / month</th><th className="num">Storage MB</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="num">{formatMoney(p.monthly_price)}</td>
                  <td className="num">{formatMoney(p.yearly_price)}</td>
                  <td className="num">{lim(p.max_businesses)}</td>
                  <td className="num">{lim(p.max_branches)}</td>
                  <td className="num">{lim(p.max_users)}</td>
                  <td className="num">{lim(p.monthly_entry_limit)}</td>
                  <td className="num">{lim(p.storage_mb)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {canEdit && <PlanEditor />}
      <p className="hint">
        Monthly entry limits are stored here now and will be enforced in the next update. Business, branch and team limits already apply.
      </p>
    </div>
  )
}
