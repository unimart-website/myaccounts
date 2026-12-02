'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { todayISO } from '@/lib/format'

type Plan = { id: string; name: string; monthly_price: number; yearly_price: number }

const SLIP_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}
const MAX_SLIP_BYTES = 5 * 1024 * 1024

export default function PaymentSubmitForm({ plans }: { plans: Plan[] }) {
  const router = useRouter()
  const [form, setForm] = useState({
    planId: '',
    businessName: '',
    bank: '',
    account: '',
    amount: '',
    date: '',
    reference: '',
    notes: '',
  })
  const [slip, setSlip] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)
  const dateValue = form.date || todayISO()

  function onSlip(file: File | null, input: HTMLInputElement) {
    setError('')
    if (file) {
      if (!SLIP_TYPES[file.type]) {
        input.value = ''
        setSlip(null)
        return setError('The slip must be an image (PNG, JPG, WebP) or a PDF.')
      }
      if (file.size > MAX_SLIP_BYTES) {
        input.value = ''
        setSlip(null)
        return setError('The slip must be 5 MB or smaller.')
      }
    }
    setSlip(file)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')

    const amount = Math.round((parseFloat(form.amount) || 0) * 100) / 100
    if (!form.planId) return setError('Choose the plan you paid for.')
    if (form.bank.trim().length < 2) return setError('Enter the bank name.')
    if (form.account.trim().length < 2) return setError('Enter the account or transaction number.')
    if (amount <= 0) return setError('Enter the amount you paid.')
    if (!slip) return setError('Attach your payment slip.')

    setLoading(true)
    const supabase = createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      setLoading(false)
      return setError('Your session expired. Log in again.')
    }

    const path = `${user.id}/${crypto.randomUUID()}.${SLIP_TYPES[slip.type]}`
    const { error: uploadError } = await supabase.storage.from('payment-slips').upload(path, slip, { contentType: slip.type })
    if (uploadError) {
      setLoading(false)
      return setError('Could not upload the slip. Try again.')
    }

    const { error: rpcError } = await supabase.rpc('submit_payment', {
      p_plan: form.planId,
      p_business_name: form.businessName || null,
      p_bank: form.bank,
      p_account: form.account,
      p_amount: amount,
      p_date: dateValue,
      p_reference: form.reference || null,
      p_notes: form.notes || null,
      p_slip_path: path,
    })
    setLoading(false)

    if (rpcError) {
      await supabase.storage.from('payment-slips').remove([path])
      return setError(rpcError.message)
    }

    setInfo('Payment submitted. We will verify it and activate your plan. Your plan does not change until then.')
    setForm({ planId: '', businessName: '', bank: '', account: '', amount: '', date: '', reference: '', notes: '' })
    setSlip(null)
    router.refresh()
  }

  const set = (key: keyof typeof form) => (value: string) => setForm({ ...form, [key]: value })

  return (
    <form onSubmit={onSubmit} noValidate className="card">
      <h2>I have paid. Submit my payment</h2>
      <p className="hint">Your plan starts only after our team verifies the payment against the bank.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {info && <div className="alert alert-ok" role="status">{info}</div>}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="plan">Plan</label>
          <select id="plan" value={form.planId} onChange={(e) => set('planId')(e.target.value)}>
            <option value="">Select a plan</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="pbiz">Business name (optional)</label>
          <input id="pbiz" value={form.businessName} onChange={(e) => set('businessName')(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pbank">Bank you paid from</label>
          <input id="pbank" value={form.bank} onChange={(e) => set('bank')(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pacct">Account or transaction number</label>
          <input id="pacct" value={form.account} onChange={(e) => set('account')(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pamount">Amount paid</label>
          <input id="pamount" inputMode="decimal" placeholder="0.00" value={form.amount} onChange={(e) => set('amount')(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pdate">Payment date</label>
          <input id="pdate" type="date" value={dateValue} max={todayISO()} onChange={(e) => set('date')(e.target.value)} suppressHydrationWarning />
        </div>
        <div className="field">
          <label htmlFor="pref">Transaction reference (optional)</label>
          <input id="pref" value={form.reference} onChange={(e) => set('reference')(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pslip">Payment slip (image or PDF)</label>
          <input id="pslip" type="file" accept="image/png,image/jpeg,image/webp,application/pdf"
            onChange={(e) => onSlip(e.target.files?.[0] ?? null, e.target)} />
          <span className="hint">Up to 5 MB.</span>
        </div>
        <div className="field full">
          <label htmlFor="pnotes">Notes (optional)</label>
          <input id="pnotes" value={form.notes} onChange={(e) => set('notes')(e.target.value)} />
        </div>
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Submitting...' : 'Submit payment'}</button>
    </form>
  )
}
