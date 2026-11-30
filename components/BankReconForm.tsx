'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatVoucherNo } from '@/lib/accounting'
import { formatDate, formatMoney, todayISO } from '@/lib/format'

export type ReconEntry = {
  id: string
  date: string
  voucherType: string
  voucherNo: number
  narration: string | null
  debit: number
  credit: number
}

const cents = (v: number | string) => Math.round((Number(v) || 0) * 100)

export default function BankReconForm({
  businessId,
  accountId,
  reconciledBalance,
  entries,
}: {
  businessId: string
  accountId: string
  reconciledBalance: number
  entries: ReconEntry[]
}) {
  const router = useRouter()
  const [date, setDate] = useState(() => todayISO())
  const [balance, setBalance] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const visible = useMemo(() => entries.filter((e) => e.date <= date), [entries, date])
  const visibleIds = useMemo(() => new Set(visible.map((e) => e.id)), [visible])
  const chosen = visible.filter((e) => selected.has(e.id))

  const selectedNet = chosen.reduce((s, e) => s + cents(e.debit) - cents(e.credit), 0)
  const clearedBook = cents(reconciledBalance) + selectedNet
  const hasBalance = balance.trim() !== '' && !Number.isNaN(parseFloat(balance))
  const difference = hasBalance ? cents(balance) - clearedBook : null
  const ready = chosen.length > 0 && difference === 0

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setSelected((prev) => {
      const allOn = visible.length > 0 && visible.every((e) => prev.has(e.id))
      return allOn ? new Set() : new Set(visible.map((e) => e.id))
    })
  }

  async function submit() {
    setError('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('reconcile_bank', {
      p_business: businessId,
      p_account: accountId,
      p_date: date,
      p_statement_balance: cents(balance) / 100,
      p_entry_ids: chosen.filter((e) => visibleIds.has(e.id)).map((e) => e.id),
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    setSelected(new Set())
    setBalance('')
    router.refresh()
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="sdate">Statement date</label>
            <input id="sdate" type="date" value={date} onChange={(e) => setDate(e.target.value)} suppressHydrationWarning />
          </div>
          <div className="field">
            <label htmlFor="sbal">Statement closing balance</label>
            <input
              id="sbal"
              inputMode="decimal"
              placeholder="0.00"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
            />
          </div>
        </div>
        <p className="hint" style={{ marginBottom: 0 }}>
          Tick the entries that appear on your bank statement. The difference must be zero to save.
        </p>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {visible.length === 0 ? (
        <div className="empty"><p className="hint" style={{ marginBottom: 0 }}>No unreconciled entries up to this date.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all entries"
                    checked={visible.length > 0 && visible.every((e) => selected.has(e.id))}
                    onChange={toggleAll}
                  />
                </th>
                <th>Date</th>
                <th>Voucher</th>
                <th>Narration</th>
                <th className="num">Deposit</th>
                <th className="num">Withdrawal</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => (
                <tr key={e.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${formatVoucherNo(e.voucherType, e.voucherNo)}`}
                      checked={selected.has(e.id)}
                      onChange={() => toggle(e.id)}
                    />
                  </td>
                  <td>{formatDate(e.date)}</td>
                  <td>{formatVoucherNo(e.voucherType, e.voucherNo)}</td>
                  <td className="muted">{e.narration ?? ''}</td>
                  <td className="num">{e.debit > 0 ? formatMoney(e.debit) : ''}</td>
                  <td className="num">{e.credit > 0 ? formatMoney(e.credit) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="balance-bar" aria-live="polite">
        <span>Previously reconciled {formatMoney(reconciledBalance)}</span>
        <span>Cleared book balance {formatMoney(clearedBook / 100)}</span>
        <span className={difference === 0 ? 'balance-ok' : 'balance-bad'}>
          {difference === null ? 'Enter the statement balance' : difference === 0 ? 'Difference 0.00' : `Difference ${formatMoney(difference / 100)}`}
        </span>
      </div>

      <div>
        <button type="button" className="btn btn-primary" disabled={!ready || loading} onClick={submit}>
          {loading ? 'Saving...' : 'Save reconciliation'}
        </button>
      </div>
    </div>
  )
}
