import { createClient } from '@/lib/supabase/server'
import { getAccess, requirePermission } from '@/lib/business'
import { ACTIONS, RESOURCES } from '@/lib/permissions'
import RoleEditor from '@/components/RoleEditor'

type PermRow = {
  resource: string
  can_view: boolean
  can_create: boolean
  can_edit: boolean
  can_delete: boolean
  can_approve: boolean
  can_export: boolean
  can_print: boolean
}
type RoleRow = { id: string; name: string; code: string | null; is_system: boolean; role_permissions: PermRow[] }

function toPerms(rows: PermRow[]): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const r of rows) {
    const list: string[] = []
    if (r.can_view) list.push('view')
    if (r.can_create) list.push('create')
    if (r.can_edit) list.push('edit')
    if (r.can_delete) list.push('delete')
    if (r.can_approve) list.push('approve')
    if (r.can_export) list.push('export')
    if (r.can_print) list.push('print')
    if (list.length) out[r.resource] = list
  }
  return out
}

export default async function RolesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission(id, 'team', 'view')
  const access = await getAccess(id)
  const isOwner = !!access?.is_owner
  const supabase = await createClient()

  const { data } = await supabase
    .from('business_roles')
    .select('id,name,code,is_system,role_permissions(resource,can_view,can_create,can_edit,can_delete,can_approve,can_export,can_print)')
    .eq('business_id', id)
    .order('is_system', { ascending: false })
    .order('name')
  const roles = (data ?? []) as unknown as RoleRow[]

  return (
    <div className="stack">
      <div>
        <h2>Roles and permissions</h2>
        <p className="usage">
          Built-in roles are fixed. {isOwner ? 'Create a custom role to give someone exactly the access they need.' : 'Only the owner can create custom roles.'}
        </p>
      </div>

      {roles.map((r) => {
        const perms = toPerms(r.role_permissions)
        return (
          <div key={r.id} className="card">
            <div className="page-head" style={{ marginBottom: 8 }}>
              <div>
                <h3 style={{ marginBottom: 0 }}>{r.name}</h3>
                <span className="badge">{r.is_system ? 'Built-in' : 'Custom'}</span>
              </div>
              {isOwner && !r.is_system && <RoleEditor businessId={id} role={{ id: r.id, name: r.name, permissions: perms }} />}
            </div>
            {r.code === 'owner' ? (
              <p className="hint" style={{ marginBottom: 0 }}>The owner can do everything and manage the team.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Area</th>
                      {ACTIONS.map((a) => <th key={a} style={{ textTransform: 'capitalize' }}>{a}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {RESOURCES.filter((res) => (perms[res.key] ?? []).length > 0).map((res) => (
                      <tr key={res.key}>
                        <td>{res.label}</td>
                        {ACTIONS.map((a) => (
                          <td key={a}>{(perms[res.key] ?? []).includes(a) ? 'Yes' : ''}</td>
                        ))}
                      </tr>
                    ))}
                    {Object.keys(perms).length === 0 && (
                      <tr><td colSpan={ACTIONS.length + 1} className="muted">No permissions.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })}

      {isOwner && <RoleEditor businessId={id} />}
    </div>
  )
}
