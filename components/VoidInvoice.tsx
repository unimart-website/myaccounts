'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { todayISO } from '@/lib/format'

export default function VoidInvoice({ invoiceId }: { invoiceId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(() => todayISO())
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (reason.trim().length < 3) return setError('Enter a reason.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('void_invoice', {
      p_invoice: invoiceId,
      p_date: date,
      p_reason: reason,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    router.refresh()
  }

  if (!open) {
    return <button type="button" className="btn no-print" onClick={() => setOpen(true)}>Void invoice</button>
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card no-print" style={{ maxWidth: 520 }}>
      <h2>Void this invoice</h2>
      <p className="hint">The accounting entry is reversed and stock is put back (or removed for purchases). The invoice stays on record as void.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="vdate">Date</label>
        <input id="vdate" type="date" value={date} onChange={(e) => setDate(e.target.value)} suppressHydrationWarning />
      </div>
      <div className="field">
        <label htmlFor="vreason">Reason</label>
        <input id="vreason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary" disabled={loading}>{loading ? 'Voiding...' : 'Void invoice'}</button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  )
}
