'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { ACTIONS, RESOURCES } from '@/lib/permissions'

type Perms = Record<string, string[]>

export default function RoleEditor({
  businessId,
  role,
}: {
  businessId: string
  role?: { id: string; name: string; permissions: Perms }
}) {
  const router = useRouter()
  const editing = !!role
  const [open, setOpen] = useState(!editing ? false : false)
  const [name, setName] = useState(role?.name ?? '')
  const [perms, setPerms] = useState<Perms>(role?.permissions ?? {})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  function toggle(resource: string, action: string) {
    setPerms((prev) => {
      const current = new Set(prev[resource] ?? [])
      if (current.has(action)) current.delete(action)
      else current.add(action)
      // view ke baghair baqi actions ka koi matlab nahi: view hatao to sab hatao.
      if (action === 'view' && !current.has('view')) current.clear()
      if (action !== 'view' && current.has(action)) current.add('view')
      return { ...prev, [resource]: Array.from(current) }
    })
  }

  function payload(): Perms {
    const out: Perms = {}
    for (const [k, v] of Object.entries(perms)) if (v.length > 0) out[k] = v
    return out
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (name.trim().length < 2) return setError('Enter a role name.')
    if (Object.keys(payload()).length === 0) return setError('Tick at least one permission.')

    setLoading(true)
    const supabase = createClient()
    const { error: rpcError } = editing
      ? await supabase.rpc('update_role', { p_role: role!.id, p_name: name, p_permissions: payload() })
      : await supabase.rpc('create_role', { p_business: businessId, p_name: name, p_permissions: payload() })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    if (!editing) {
      setName('')
      setPerms({})
    }
    setOpen(false)
    router.refresh()
  }

  async function remove() {
    if (!role) return
    setError('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('delete_role', { p_role: role.id })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    router.refresh()
  }

  if (!open) {
    return (
      <button type="button" className={editing ? 'btn' : 'btn btn-primary'} onClick={() => setOpen(true)}>
        {editing ? 'Edit role' : 'Create a custom role'}
      </button>
    )
  }

  return (
    <form onSubmit={save} noValidate className="card">
      <h3>{editing ? `Edit ${role!.name}` : 'New custom role'}</h3>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field" style={{ maxWidth: 360 }}>
        <label htmlFor={`rname-${role?.id ?? 'new'}`}>Role name</label>
        <input id={`rname-${role?.id ?? 'new'}`} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="table-wrap" style={{ marginBottom: 16 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Area</th>
              {ACTIONS.map((a) => (
                <th key={a} style={{ textTransform: 'capitalize' }}>{a}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RESOURCES.map((r) => (
              <tr key={r.key}>
                <td>{r.label}</td>
                {ACTIONS.map((a) => (
                  <td key={a}>
                    <input
                      type="checkbox"
                      aria-label={`${r.label}: ${a}`}
                      checked={(perms[r.key] ?? []).includes(a)}
                      onChange={() => toggle(r.key, a)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn btn-primary" disabled={loading}>{loading ? 'Saving...' : 'Save role'}</button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
        {editing && (
          <button type="button" className="btn" onClick={remove} disabled={loading}>Delete role</button>
        )}
      </div>
    </form>
  )
}
