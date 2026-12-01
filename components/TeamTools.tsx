'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Role = { id: string; name: string; code: string | null }
type Branch = { id: string; name: string }

export function InviteForm({ businessId, roles }: { businessId: string; roles: Role[] }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [roleId, setRoleId] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)
  const choices = roles.filter((r) => r.code !== 'owner')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    if (!email.trim()) return setError('Enter an email address.')
    if (!roleId) return setError('Choose a role.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('invite_member', {
      p_business: businessId,
      p_email: email,
      p_role_id: roleId,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    setInfo(`Invitation saved for ${email.trim().toLowerCase()}. Ask them to register or log in with this email; the invitation will appear on their dashboard.`)
    setEmail('')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card" style={{ maxWidth: 640 }}>
      <h2>Invite a team member</h2>
      <p className="hint">The invitation is valid for 7 days. No email is sent yet, so tell the person to sign in with the email you enter.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {info && <div className="alert alert-ok" role="status">{info}</div>}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="iemail">Email address</label>
          <input id="iemail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="irole">Role</label>
          <select id="irole" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
            <option value="">Select a role</option>
            {choices.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Saving...' : 'Send invitation'}</button>
    </form>
  )
}

export function CancelInviteButton({ invitationId }: { invitationId: string }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function cancel() {
    setLoading(true)
    await createClient().rpc('cancel_invitation', { p_invitation: invitationId })
    setLoading(false)
    router.refresh()
  }

  return (
    <button type="button" className="btn-link" onClick={cancel} disabled={loading}>
      Cancel
    </button>
  )
}

export function MemberRoleSelect({
  memberId,
  roleId,
  roles,
}: {
  memberId: string
  roleId: string
  roles: Role[]
}) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function change(next: string) {
    setError('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('set_member_role', { p_member: memberId, p_role_id: next })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    router.refresh()
  }

  return (
    <>
      <select aria-label="Role" value={roleId} disabled={loading} onChange={(e) => change(e.target.value)} style={{ maxWidth: 180 }}>
        {roles.filter((r) => r.code !== 'owner').map((r) => (
          <option key={r.id} value={r.id}>{r.name}</option>
        ))}
      </select>
      {error && <div className="hint" style={{ color: 'var(--danger)' }}>{error}</div>}
    </>
  )
}

export function MemberActiveToggle({ memberId, isActive }: { memberId: string; isActive: boolean }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function toggle() {
    setError('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('set_member_active', { p_member: memberId, p_active: !isActive })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    router.refresh()
  }

  return (
    <>
      <button type="button" className="btn-link" onClick={toggle} disabled={loading}>
        {isActive ? 'Deactivate' : 'Activate'}
      </button>
      {error && <div className="hint" style={{ color: 'var(--danger)' }}>{error}</div>}
    </>
  )
}

export function BranchAssign({
  memberId,
  branches,
  assigned,
}: {
  memberId: string
  branches: Branch[]
  assigned: string[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set(assigned))
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const names = assigned.length === 0 ? 'All branches' : branches.filter((b) => assigned.includes(b.id)).map((b) => b.name).join(', ')

  async function save() {
    setError('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('set_member_branches', {
      p_member: memberId,
      p_branch_ids: Array.from(selected),
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    setOpen(false)
    router.refresh()
  }

  if (!open) {
    return (
      <>
        <div>{names}</div>
        <button type="button" className="btn-link" onClick={() => setOpen(true)}>Change</button>
      </>
    )
  }

  return (
    <div>
      <p className="hint" style={{ marginBottom: 6 }}>Tick branches to limit access. Leave all unticked for every branch.</p>
      {branches.map((b) => (
        <label key={b.id} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
          <input
            type="checkbox"
            checked={selected.has(b.id)}
            onChange={() =>
              setSelected((prev) => {
                const next = new Set(prev)
                if (next.has(b.id)) next.delete(b.id)
                else next.add(b.id)
                return next
              })
            }
          />
          {b.name}
        </label>
      ))}
      {error && <div className="hint" style={{ color: 'var(--danger)' }}>{error}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <button type="button" className="btn btn-primary" onClick={save} disabled={loading}>{loading ? 'Saving...' : 'Save'}</button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  )
}
