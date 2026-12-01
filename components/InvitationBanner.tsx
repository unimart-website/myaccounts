'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatDate } from '@/lib/format'

export type Invitation = {
  id: string
  businessName: string
  roleName: string
  expires: string
}

export default function InvitationBanner({ invitations }: { invitations: Invitation[] }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  async function accept(id: string) {
    setError('')
    setBusy(id)
    const { data, error: rpcError } = await createClient().rpc('accept_invitation', { p_invitation: id })
    setBusy('')
    if (rpcError) return setError(rpcError.message)
    router.push(`/business/${data}`)
    router.refresh()
  }

  async function decline(id: string) {
    setError('')
    setBusy(id)
    await createClient().rpc('decline_invitation', { p_invitation: id })
    setBusy('')
    router.refresh()
  }

  if (invitations.length === 0) return null

  return (
    <div className="card" style={{ marginBottom: 24 }}>
      <h2>You have been invited</h2>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {invitations.map((i) => (
        <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', padding: '8px 0' }}>
          <div>
            <strong>{i.businessName}</strong> as {i.roleName}
            <div className="hint" style={{ marginBottom: 0 }}>Expires {formatDate(i.expires.slice(0, 10))}</div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary" disabled={busy === i.id} onClick={() => accept(i.id)}>Accept</button>
            <button type="button" className="btn" disabled={busy === i.id} onClick={() => decline(i.id)}>Decline</button>
          </div>
        </div>
      ))}
    </div>
  )
}
