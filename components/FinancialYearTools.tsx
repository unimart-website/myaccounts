'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function CreateYearForm({ businessId }: { businessId: string }) {
  const router = useRouter()
  const [start, setStart] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!start) return setError('Choose the start date.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('create_financial_year', {
      p_business: businessId,
      p_start: start,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    setStart('')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card" style={{ maxWidth: 520 }}>
      <h2>Add a financial year</h2>
      <p className="hint">Use this to add an earlier year for old records. The year runs 12 months from the start date.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="start">Start date</label>
        <input id="start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
      </div>
      <button className="btn btn-primary" disabled={loading}>
        {loading ? 'Adding...' : 'Add financial year'}
      </button>
    </form>
  )
}

export function CloseYearButton({
  businessId,
  yearId,
  yearName,
}: {
  businessId: string
  yearId: string
  yearName: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function close() {
    setError('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('close_financial_year', {
      p_business: businessId,
      p_fy: yearId,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    router.refresh()
  }

  if (!open) {
    return (
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Close year
      </button>
    )
  }

  return (
    <div className="card" style={{ maxWidth: 520 }}>
      <h3>Close {yearName}?</h3>
      <p className="hint">
        Income and expense balances for this year are moved to Retained Earnings by a closing voucher.
        No more vouchers can be posted in this year, and the closing cannot be undone.
      </p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        I understand and want to close {yearName}
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn btn-primary" disabled={!confirmed || loading} onClick={close}>
          {loading ? 'Closing...' : 'Close year'}
        </button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  )
}
