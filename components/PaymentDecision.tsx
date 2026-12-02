'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { todayISO } from '@/lib/format'

export default function PaymentDecision({ requestId }: { requestId: string }) {
  const router = useRouter()
  const [mode, setMode] = useState<'auto' | 'manual'>('auto')
  const [months, setMonths] = useState('1')
  const [customMonths, setCustomMonths] = useState('')
  const [start, setStart] = useState(() => todayISO())
  const [expiry, setExpiry] = useState('')
  const [notes, setNotes] = useState('')
  const [checked, setChecked] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState('')

  async function run(action: 'verify' | 'reject') {
    setError('')
    if (action === 'reject' && notes.trim().length < 3) return setError('Enter a reason for rejecting.')
    const monthCount = months === 'custom' ? parseInt(customMonths) || 0 : parseInt(months)
    if (action === 'verify' && mode === 'auto' && (monthCount < 1 || monthCount > 60)) return setError('Choose a duration from 1 to 60 months.')
    if (action === 'verify' && mode === 'manual' && (!start || !expiry || expiry <= start)) return setError('Enter a start date and a later expiry date.')

    setLoading(action)
    const { error: rpcError } = await createClient().rpc('admin_process_payment', {
      p_request: requestId,
      p_action: action,
      p_notes: notes || null,
      p_mode: mode,
      p_months: action === 'verify' && mode === 'auto' ? monthCount : null,
      p_start: action === 'verify' && mode === 'manual' ? start : null,
      p_expiry: action === 'verify' && mode === 'manual' ? expiry : null,
    })
    setLoading('')
    if (rpcError) return setError(rpcError.message)
    router.refresh()
  }

  return (
    <div className="card" style={{ maxWidth: 640 }}>
      <h2>Decision</h2>
      <p className="hint">Check the slip and your bank statement. The plan starts only when you verify.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="field">
        <label htmlFor="mode">Subscription dates</label>
        <select id="mode" value={mode} onChange={(e) => setMode(e.target.value as 'auto' | 'manual')}>
          <option value="auto">Automatic: choose a duration</option>
          <option value="manual">Manual: choose exact dates</option>
        </select>
      </div>

      {mode === 'auto' ? (
        <div className="form-grid">
          <div className="field">
            <label htmlFor="months">Duration</label>
            <select id="months" value={months} onChange={(e) => setMonths(e.target.value)}>
              <option value="1">1 month</option>
              <option value="3">3 months</option>
              <option value="6">6 months</option>
              <option value="12">1 year</option>
              <option value="custom">Custom</option>
            </select>
          </div>
          {months === 'custom' && (
            <div className="field">
              <label htmlFor="cmonths">Months</label>
              <input id="cmonths" inputMode="numeric" value={customMonths} onChange={(e) => setCustomMonths(e.target.value.replace(/\D/g, ''))} />
            </div>
          )}
        </div>
      ) : (
        <div className="form-grid">
          <div className="field">
            <label htmlFor="dstart">Start date</label>
            <input id="dstart" type="date" value={start} onChange={(e) => setStart(e.target.value)} suppressHydrationWarning />
          </div>
          <div className="field">
            <label htmlFor="dexp">Expiry date</label>
            <input id="dexp" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </div>
        </div>
      )}

      <div className="field">
        <label htmlFor="dnotes">Verification notes</label>
        <input id="dnotes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Required when rejecting" />
      </div>

      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        I have checked this payment against the bank record
      </label>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" disabled={!checked || !!loading} onClick={() => run('verify')}>
          {loading === 'verify' ? 'Verifying...' : 'Verify and activate'}
        </button>
        <button type="button" className="btn" disabled={!!loading} onClick={() => run('reject')}>
          {loading === 'reject' ? 'Rejecting...' : 'Reject'}
        </button>
      </div>
    </div>
  )
}
