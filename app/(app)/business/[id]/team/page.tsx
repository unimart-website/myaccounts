import { createClient } from '@/lib/supabase/server'
import { getAccess, getBranches, requirePermission } from '@/lib/business'
import { formatDate } from '@/lib/format'
import { BranchAssign, CancelInviteButton, InviteForm, MemberActiveToggle, MemberRoleSelect } from '@/components/TeamTools'

type Member = {
  tm_member_id: string
  tm_user_id: string
  tm_name: string
  tm_email: string
  tm_role_id: string
  tm_role_name: string
  tm_role_code: string | null
  tm_active: boolean
  tm_joined: string
  tm_last_login: string | null
  tm_branch_ids: string[]
}

type Invite = { id: string; email: string; created_at: string; expires_at: string; business_roles: { name: string } | null }

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission(id, 'team', 'view')
  const access = await getAccess(id)
  const isOwner = !!access?.is_owner
  const supabase = await createClient()

  const [members, invites, roles, branches] = await Promise.all([
    supabase.rpc('team_members', { p_business: id }),
    supabase
      .from('business_invitations')
      .select('id,email,created_at,expires_at,business_roles(name)')
      .eq('business_id', id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
    supabase.from('business_roles').select('id,name,code').eq('business_id', id).order('is_system', { ascending: false }).order('name'),
    getBranches(id),
  ])
  const list = (members.data ?? []) as Member[]
  const pending = ((invites.data ?? []) as unknown as Invite[]).filter((i) => new Date(i.expires_at) > new Date())
  const roleList = (roles.data ?? []) as { id: string; name: string; code: string | null }[]

  return (
    <div className="stack">
      <div>
        <h2>Team</h2>
        <p className="usage">
          {isOwner ? 'Invite people, set their role and limit them to branches.' : 'You can see the team. Only the owner can change it.'}
        </p>
      </div>
      {members.error && <div className="alert alert-error">{members.error.message}</div>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Person</th><th>Role</th><th>Branches</th><th>Last login</th><th>Status</th>{isOwner && <th></th>}</tr>
          </thead>
          <tbody>
            {list.map((m) => {
              const ownerRow = m.tm_role_code === 'owner'
              return (
                <tr key={m.tm_member_id}>
                  <td>{m.tm_name || m.tm_email}<div className="muted">{m.tm_email}</div></td>
                  <td>
                    {isOwner && !ownerRow ? (
                      <MemberRoleSelect memberId={m.tm_member_id} roleId={m.tm_role_id} roles={roleList} />
                    ) : (
                      m.tm_role_name
                    )}
                  </td>
                  <td>
                    {isOwner && !ownerRow ? (
                      <BranchAssign memberId={m.tm_member_id} branches={branches} assigned={m.tm_branch_ids} />
                    ) : (
                      'All branches'
                    )}
                  </td>
                  <td className="muted">{m.tm_last_login ? formatDate(m.tm_last_login.slice(0, 10)) : 'Never'}</td>
                  <td>
                    <span className={`status ${m.tm_active ? 'status-posted' : 'status-off'}`}>{m.tm_active ? 'Active' : 'Inactive'}</span>
                  </td>
                  {isOwner && (
                    <td>{!ownerRow && <MemberActiveToggle memberId={m.tm_member_id} isActive={m.tm_active} />}</td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {pending.length > 0 && (
        <div>
          <h3>Pending invitations</h3>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Email</th><th>Role</th><th>Expires</th>{isOwner && <th></th>}</tr></thead>
              <tbody>
                {pending.map((i) => (
                  <tr key={i.id}>
                    <td>{i.email}</td>
                    <td>{i.business_roles?.name}</td>
                    <td>{formatDate(i.expires_at.slice(0, 10))}</td>
                    {isOwner && <td><CancelInviteButton invitationId={i.id} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isOwner && <InviteForm businessId={id} roles={roleList} />}
    </div>
  )
}
