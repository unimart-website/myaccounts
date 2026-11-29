'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { todayISO } from '@/lib/format'

export default function ReverseVoucher({ businessId, voucherId }: { businessId: string; voucherId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(() => todayISO())
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (reason.trim().length < 3) return setError('Enter a reason for the reversal.')

    setLoading(true)
    const { data, error: rpcError } = await createClient().rpc('reverse_voucher', {
      p_voucher: voucherId,
      p_date: date,
      p_reason: reason,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    router.push(`/business/${businessId}/vouchers/${data}`)
    router.refresh()
  }

  if (!open) {
    return (
      <button type="button" className="btn no-print" onClick={() => setOpen(true)}>
        Reverse voucher
      </button>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card no-print" style={{ maxWidth: 520 }}>
      <h2>Reverse this voucher</h2>
      <p className="hint">
        A new voucher with opposite debits and credits is posted. The original stays on record as reversed.
      </p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="rdate">Reversal date</label>
        <input id="rdate" type="date" value={date} onChange={(e) => setDate(e.target.value)} suppressHydrationWarning />
      </div>
      <div className="field">
        <label htmlFor="reason">Reason</label>
        <input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary" disabled={loading}>
          {loading ? 'Reversing...' : 'Reverse voucher'}
        </button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  )
}
