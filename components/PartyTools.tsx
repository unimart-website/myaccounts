'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { todayISO } from '@/lib/format'

export function PartyForm({ businessId }: { businessId: string }) {
  const router = useRouter()
  const [form, setForm] = useState({ type: 'customer', name: '', phone: '', email: '', address: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (form.name.trim().length < 2) return setError('Enter a name.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('create_party', {
      p_business: businessId,
      p_type: form.type,
      p_name: form.name,
      p_phone: form.phone || null,
      p_email: form.email || null,
      p_address: form.address || null,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    setForm({ type: form.type, name: '', phone: '', email: '', address: '' })
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card">
      <h2>Add a customer or supplier</h2>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="ptype">Type</label>
          <select id="ptype" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="customer">Customer</option>
            <option value="supplier">Supplier</option>
            <option value="both">Both</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="pname">Name</label>
          <input id="pname" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pphone">Phone (optional)</label>
          <input id="pphone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pemail">Email (optional)</label>
          <input id="pemail" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="field full">
          <label htmlFor="paddress">Address (optional)</label>
          <input id="paddress" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </div>
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Adding...' : 'Add'}</button>
    </form>
  )
}

export function PartyActiveToggle({
  party,
}: {
  party: { id: string; name: string; phone: string | null; email: string | null; address: string | null; is_active: boolean }
}) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function toggle() {
    setError('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('update_party', {
      p_party: party.id,
      p_name: party.name,
      p_phone: party.phone,
      p_email: party.email,
      p_address: party.address,
      p_is_active: !party.is_active,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    router.refresh()
  }

  return (
    <>
      <button type="button" className="btn-link" onClick={toggle} disabled={loading}>
        {party.is_active ? 'Deactivate' : 'Activate'}
      </button>
      {error && <div className="hint" style={{ color: 'var(--danger)' }}>{error}</div>}
    </>
  )
}

type PayAccount = { id: string; code: string; name: string }

export function PaymentForm({
  businessId,
  partyId,
  partyType,
  accounts,
}: {
  businessId: string
  partyId: string
  partyType: string
  accounts: PayAccount[]
}) {
  const router = useRouter()
  const [kind, setKind] = useState(partyType === 'supplier' ? 'payment' : 'receipt')
  const [accountId, setAccountId] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(() => todayISO())
  const [narration, setNarration] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const value = Math.round((parseFloat(amount) || 0) * 100) / 100
    if (!accountId) return setError('Choose a cash or bank account.')
    if (value <= 0) return setError('Enter an amount above zero.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('record_party_payment', {
      p_business: businessId,
      p_branch: null,
      p_party: partyId,
      p_kind: kind,
      p_account: accountId,
      p_amount: value,
      p_date: date,
      p_narration: narration || null,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    setAmount('')
    setNarration('')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card" style={{ maxWidth: 640 }}>
      <h2>Record a payment</h2>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="form-grid">
        {partyType === 'both' && (
          <div className="field">
            <label htmlFor="kind">Direction</label>
            <select id="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="receipt">Received from party</option>
              <option value="payment">Paid to party</option>
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="acct">{kind === 'receipt' ? 'Deposit to' : 'Pay from'}</label>
          <select id="acct" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Select account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.code} {a.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="amt">Amount</label>
          <input id="amt" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pdate">Date</label>
          <input id="pdate" type="date" value={date} onChange={(e) => setDate(e.target.value)} suppressHydrationWarning />
        </div>
        <div className="field full">
          <label htmlFor="pnote">Note (optional)</label>
          <input id="pnote" value={narration} onChange={(e) => setNarration(e.target.value)} />
        </div>
      </div>
      <button className="btn btn-primary" disabled={loading}>
        {loading ? 'Saving...' : kind === 'receipt' ? 'Record receipt' : 'Record payment'}
      </button>
    </form>
  )
}
