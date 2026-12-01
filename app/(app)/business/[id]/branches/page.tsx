import { createClient } from '@/lib/supabase/server'
import { getAccess, requirePermission } from '@/lib/business'
import { can } from '@/lib/permissions'
import { BranchEditor, BranchForm } from '@/components/BranchTools'

type Branch = { id: string; name: string; is_head_office: boolean; is_active: boolean }

export default async function BranchesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission(id, 'branches', 'view')
  const access = await getAccess(id)
  const supabase = await createClient()
  const { data } = await supabase
    .from('branches')
    .select('id,name,is_head_office,is_active')
    .eq('business_id', id)
    .order('is_head_office', { ascending: false })
    .order('name')
  const branches = (data ?? []) as Branch[]
  const canEdit = can(access, 'branches', 'edit')

  return (
    <div className="stack">
      <div>
        <h2>Branches</h2>
        <p className="usage">Each branch keeps its own sales, purchases, stock and cash. Your plan sets how many you can have.</p>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Branch</th><th>Status</th>{canEdit && <th></th>}</tr></thead>
          <tbody>
            {branches.map((b) => (
              <tr key={b.id}>
                <td>{b.name}{b.is_head_office && <span className="badge" style={{ marginLeft: 8 }}>Head office</span>}</td>
                <td>
                  <span className={`status ${b.is_active ? 'status-posted' : 'status-off'}`}>{b.is_active ? 'Active' : 'Inactive'}</span>
                </td>
                {canEdit && <td><BranchEditor branch={b} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {can(access, 'branches', 'create') && <BranchForm businessId={id} />}
    </div>
  )
}
