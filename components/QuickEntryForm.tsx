'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { todayISO } from '@/lib/format'

type Acc = { id: string; code: string; name: string }
type Branch = { id: string; name: string; is_head_office: boolean }
type Mode = 'in' | 'out' | 'transfer'

export default function QuickEntryForm({
  businessId,
  moneyAccounts,
  incomeAccounts,
  expenseAccounts,
  branches,
}: {
  businessId: string
  moneyAccounts: Acc[]
  incomeAccounts: Acc[]
  expenseAccounts: Acc[]
  branches: Branch[]
}) {
  const [mode, setMode] = useState<Mode>('in')
  const [date, setDate] = useState(() => todayISO())
  const [branchId, setBranchId] = useState(branches.find((b) => b.is_head_office)?.id ?? branches[0]?.id ?? '')
  const [moneyId, setMoneyId] = useState('')
  const [otherId, setOtherId] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [posted, setPosted] = useState('')
  const [loading, setLoading] = useState(false)

  const categories = mode === 'in' ? incomeAccounts : mode === 'out' ? expenseAccounts : moneyAccounts.filter((a) => a.id !== moneyId)
  const labels = {
    in: { money: 'Received into', other: 'Income category' },
    out: { money: 'Paid from', other: 'Expense category' },
    transfer: { money: 'Transfer from', other: 'Transfer to' },
  }[mode]

  function changeMode(next: Mode) {
    setMode(next)
    setOtherId('')
    setError('')
    setPosted('')
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setPosted('')
    const value = Math.round((parseFloat(amount) || 0) * 100) / 100
    if (!moneyId) return setError(`Choose where the money ${mode === 'in' ? 'goes' : 'comes from'}.`)
    if (!otherId) return setError('Choose a category.')
    if (value <= 0) return setError('Enter an amount above zero.')

    // in: Dr money / Cr income. out: Dr expense / Cr money. transfer: Dr to / Cr from.
    const lines =
      mode === 'in'
        ? [{ account_id: moneyId, debit: value, credit: 0 }, { account_id: otherId, debit: 0, credit: value }]
        : mode === 'out'
          ? [{ account_id: otherId, debit: value, credit: 0 }, { account_id: moneyId, debit: 0, credit: value }]
          : [{ account_id: otherId, debit: value, credit: 0 }, { account_id: moneyId, debit: 0, credit: value }]

    setLoading(true)
    const { data, error: rpcError } = await createClient().rpc('post_voucher', {
      p_business: businessId,
      p_branch: branchId || null,
      p_type: mode === 'in' ? 'receipt' : mode === 'out' ? 'payment' : 'contra',
      p_date: date,
      p_narration: note || null,
      p_lines: lines,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    setAmount('')
    setNote('')
    setPosted(String(data))
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card" style={{ maxWidth: 640 }}>
      <div role="tablist" aria-label="Entry type" style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {([['in', 'Money in'], ['out', 'Money out'], ['transfer', 'Transfer']] as [Mode, string][]).map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            className={mode === m ? 'btn btn-primary' : 'btn'}
            onClick={() => changeMode(m)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {posted && (
        <div className="alert alert-ok" role="status">
          Saved. <Link href={`/business/${businessId}/vouchers/${posted}`}>View voucher</Link>
        </div>
      )}

      <div className="form-grid">
        <div className="field">
          <label htmlFor="qdate">Date</label>
          <input id="qdate" type="date" value={date} onChange={(e) => setDate(e.target.value)} suppressHydrationWarning />
        </div>
        <div className="field">
          <label htmlFor="qamount">Amount</label>
          <input id="qamount" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="qmoney">{labels.money}</label>
          <select id="qmoney" value={moneyId} onChange={(e) => setMoneyId(e.target.value)}>
            <option value="">Select account</option>
            {moneyAccounts.map((a) => (
              <option key={a.id} value={a.id}>{a.code} {a.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="qother">{labels.other}</label>
          <select id="qother" value={otherId} onChange={(e) => setOtherId(e.target.value)}>
            <option value="">Select</option>
            {categories.map((a) => (
              <option key={a.id} value={a.id}>{a.code} {a.name}</option>
            ))}
          </select>
        </div>
        {branches.length > 1 && (
          <div className="field">
            <label htmlFor="qbranch">Branch</label>
            <select id="qbranch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="field full">
          <label htmlFor="qnote">Note (optional)</label>
          <input id="qnote" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Saving...' : 'Save entry'}</button>
    </form>
  )
}
