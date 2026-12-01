'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function BranchForm({ businessId }: { businessId: string }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (name.trim().length < 2) return setError('Enter the branch name.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('create_branch', { p_business: businessId, p_name: name })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    setName('')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card" style={{ maxWidth: 520 }}>
      <h2>Add a branch</h2>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="bname">Branch name</label>
        <input id="bname" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bahawalpur Shop" />
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Adding...' : 'Add branch'}</button>
    </form>
  )
}

export function BranchEditor({
  branch,
}: {
  branch: { id: string; name: string; is_active: boolean; is_head_office: boolean }
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(branch.name)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function update(nextName: string, nextActive: boolean) {
    setError('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('update_branch', {
      p_branch: branch.id,
      p_name: nextName,
      p_is_active: nextActive,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    setEditing(false)
    router.refresh()
  }

  return (
    <div>
      {editing ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input aria-label="Branch name" value={name} onChange={(e) => setName(e.target.value)} style={{ maxWidth: 220 }} />
          <button type="button" className="btn btn-primary" disabled={loading} onClick={() => update(name, branch.is_active)}>Save</button>
          <button type="button" className="btn" onClick={() => { setEditing(false); setName(branch.name) }}>Cancel</button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 12 }}>
          <button type="button" className="btn-link" onClick={() => setEditing(true)}>Rename</button>
          {!branch.is_head_office && (
            <button type="button" className="btn-link" disabled={loading} onClick={() => update(branch.name, !branch.is_active)}>
              {branch.is_active ? 'Deactivate' : 'Activate'}
            </button>
          )}
        </div>
      )}
      {error && <div className="hint" style={{ color: 'var(--danger)' }}>{error}</div>}
    </div>
  )
}
