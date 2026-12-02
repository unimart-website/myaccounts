'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { todayISO } from '@/lib/format'

export function AccountStatusForm({ userId, status }: { userId: string; status: string }) {
  const router = useRouter()
  const options = ['active', 'suspended', 'banned'].filter((s) => s !== status)
  const [next, setNext] = useState(options[0])
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (next !== 'active' && reason.trim().length < 3) return setError('Enter a reason.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('admin_set_account_status', {
      p_user: userId,
      p_status: next,
      p_reason: reason || null,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    setReason('')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card" style={{ maxWidth: 560 }}>
      <h3>Change account status</h3>
      <p className="hint">Suspending or banning never deletes the customer&apos;s data.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="newstatus">New status</label>
        <select id="newstatus" value={next} onChange={(e) => setNext(e.target.value)}>
          {options.map((o) => (
            <option key={o} value={o}>{o === 'active' ? 'Reactivate' : o === 'suspended' ? 'Suspend' : 'Ban'}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="reason">Reason {next === 'active' ? '(optional)' : ''}</label>
        <input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Saving...' : 'Apply'}</button>
    </form>
  )
}

export function AccountNoteForm({ userId }: { userId: string }) {
  const router = useRouter()
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (note.trim().length < 2) return setError('Enter a note.')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('admin_add_note', { p_user: userId, p_note: note })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    setNote('')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card" style={{ maxWidth: 560 }}>
      <h3>Add an internal note</h3>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="note">Note (only admins can see it)</label>
        <input id="note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <button className="btn" disabled={loading}>{loading ? 'Saving...' : 'Add note'}</button>
    </form>
  )
}

export function SetSubscriptionForm({
  userId,
  plans,
}: {
  userId: string
  plans: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [planId, setPlanId] = useState('')
  const [start, setStart] = useState(() => todayISO())
  const [expiry, setExpiry] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!planId) return setError('Choose a plan.')
    if (!start) return setError('Choose the start date.')
    if (notes.trim().length < 3) return setError('Enter a note explaining this change.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('admin_set_subscription', {
      p_user: userId,
      p_plan: planId,
      p_start: start,
      p_expiry: expiry || null,
      p_notes: notes,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    setNotes('')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card" style={{ maxWidth: 560 }}>
      <h3>Set subscription manually</h3>
      <p className="hint">Use this to extend, upgrade, downgrade or gift a plan without a payment. It replaces the current plan.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="form-grid">
        <div className="field full">
          <label htmlFor="mplan">Plan</label>
          <select id="mplan" value={planId} onChange={(e) => setPlanId(e.target.value)}>
            <option value="">Select a plan</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="mstart">Start date</label>
          <input id="mstart" type="date" value={start} onChange={(e) => setStart(e.target.value)} suppressHydrationWarning />
        </div>
        <div className="field">
          <label htmlFor="mexp">Expiry date (empty = no expiry)</label>
          <input id="mexp" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        </div>
        <div className="field full">
          <label htmlFor="mnotes">Note (required)</label>
          <input id="mnotes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Saving...' : 'Save subscription'}</button>
    </form>
  )
}
