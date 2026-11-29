'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Group = { id: string; code: string; name: string }

export function AccountForm({ businessId, groups }: { businessId: string; groups: Group[] }) {
  const router = useRouter()
  const [groupId, setGroupId] = useState('')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!groupId) return setError('Choose an account group.')
    if (!code.trim()) return setError('Enter an account code.')
    if (name.trim().length < 2) return setError('Enter an account name.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('create_account', {
      p_business: businessId,
      p_group_id: groupId,
      p_code: code,
      p_name: name,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    setCode('')
    setName('')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card">
      <h2>Add an account</h2>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="group">Group</label>
          <select id="group" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">Select a group</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.code} {g.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="code">Account code</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. 6010" />
        </div>
        <div className="field full">
          <label htmlFor="name">Account name</label>
          <input id="name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      </div>
      <button className="btn btn-primary" disabled={loading}>
        {loading ? 'Adding...' : 'Add account'}
      </button>
    </form>
  )
}

export function AccountToggle({
  accountId,
  name,
  isActive,
}: {
  accountId: string
  name: string
  isActive: boolean
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function toggle() {
    setError('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('update_account', {
      p_account: accountId,
      p_name: name,
      p_is_active: !isActive,
    })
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
