'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { VOUCHER_TYPES } from '@/lib/accounting'
import { formatMoney, todayISO } from '@/lib/format'

type Account = { id: string; code: string; name: string }
type Branch = { id: string; name: string; is_head_office: boolean }
type Party = { id: string; name: string }
type Line = { key: number; accountId: string; partyId: string; debit: string; credit: string; description: string }

const cents = (v: string) => Math.round((parseFloat(v) || 0) * 100)
const PARTY_ACCOUNT_CODES = ['1100', '2001'] // Accounts Receivable / Accounts Payable

export default function VoucherForm({
  businessId,
  accounts,
  branches,
  parties = [],
}: {
  businessId: string
  accounts: Account[]
  branches: Branch[]
  parties?: Party[]
}) {
  const router = useRouter()
  const [type, setType] = useState<string>('journal')
  const [date, setDate] = useState(() => todayISO())
  const [branchId, setBranchId] = useState(branches.find((b) => b.is_head_office)?.id ?? branches[0]?.id ?? '')
  const [narration, setNarration] = useState('')
  const [nextKey, setNextKey] = useState(3)
  const [lines, setLines] = useState<Line[]>([
    { key: 1, accountId: '', partyId: '', debit: '', credit: '', description: '' },
    { key: 2, accountId: '', partyId: '', debit: '', credit: '', description: '' },
  ])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const codeOf = (accountId: string) => accounts.find((a) => a.id === accountId)?.code ?? ''
  const needsParty = (accountId: string) => parties.length > 0 && PARTY_ACCOUNT_CODES.includes(codeOf(accountId))

  const totals = useMemo(() => {
    const debit = lines.reduce((s, l) => s + cents(l.debit), 0)
    const credit = lines.reduce((s, l) => s + cents(l.credit), 0)
    return { debit: debit / 100, credit: credit / 100, balanced: debit === credit && debit > 0 }
  }, [lines])

  const hint = VOUCHER_TYPES.find((t) => t.value === type)?.hint

  function setLine(key: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }

  function addLine() {
    setLines((prev) => [...prev, { key: nextKey, accountId: '', partyId: '', debit: '', credit: '', description: '' }])
    setNextKey(nextKey + 1)
  }

  function removeLine(key: number) {
    setLines((prev) => (prev.length > 2 ? prev.filter((l) => l.key !== key) : prev))
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')

    if (!date) return setError('Choose the voucher date.')
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      if (!l.accountId) return setError(`Line ${i + 1}: choose an account.`)
      const d = cents(l.debit)
      const c = cents(l.credit)
      if (d < 0 || c < 0) return setError(`Line ${i + 1}: amounts cannot be negative.`)
      if ((d > 0) === (c > 0)) return setError(`Line ${i + 1}: enter either a debit or a credit amount.`)
    }
    if (!totals.balanced) return setError('Debit and credit totals must be equal before you can post.')

    setLoading(true)
    const { data, error: rpcError } = await createClient().rpc('post_voucher', {
      p_business: businessId,
      p_branch: branchId || null,
      p_type: type,
      p_date: date,
      p_narration: narration || null,
      p_lines: lines.map((l) => ({
        account_id: l.accountId,
        debit: cents(l.debit) / 100,
        credit: cents(l.credit) / 100,
        description: l.description || null,
        party_id: needsParty(l.accountId) && l.partyId ? l.partyId : null,
      })),
    })
    setLoading(false)

    if (rpcError) return setError(rpcError.message)
    router.push(`/business/${businessId}/vouchers/${data}`)
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card">
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="form-grid">
        <div className="field">
          <label htmlFor="type">Voucher type</label>
          <select id="type" value={type} onChange={(e) => setType(e.target.value)}>
            {VOUCHER_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          {hint && <span className="hint">{hint}</span>}
        </div>
        <div className="field">
          <label htmlFor="date">Voucher date</label>
          <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} suppressHydrationWarning />
        </div>
        {branches.length > 1 && (
          <div className="field">
            <label htmlFor="branch">Branch</label>
            <select id="branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="field full">
          <label htmlFor="narration">Narration</label>
          <input id="narration" value={narration} onChange={(e) => setNarration(e.target.value)} />
        </div>
      </div>

      <h2>Entries</h2>
      <div className="line-row line-head">
        <div>Account</div>
        <div>Debit</div>
        <div>Credit</div>
        <div>Line note</div>
        <div />
      </div>
      {lines.map((l, i) => (
        <div key={l.key} className="line-row">
          <div style={{ display: 'grid', gap: 6 }}>
            <select
              aria-label={`Line ${i + 1} account`}
              value={l.accountId}
              onChange={(e) => setLine(l.key, { accountId: e.target.value, partyId: '' })}
            >
              <option value="">Select account</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.code} {a.name}</option>
              ))}
            </select>
            {needsParty(l.accountId) && (
              <select
                aria-label={`Line ${i + 1} customer or supplier`}
                value={l.partyId}
                onChange={(e) => setLine(l.key, { partyId: e.target.value })}
              >
                <option value="">Customer or supplier (optional)</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            )}
          </div>
          <input
            className="num"
            aria-label={`Line ${i + 1} debit`}
            inputMode="decimal"
            placeholder="0.00"
            value={l.debit}
            onChange={(e) => setLine(l.key, { debit: e.target.value, credit: e.target.value ? '' : l.credit })}
          />
          <input
            className="num"
            aria-label={`Line ${i + 1} credit`}
            inputMode="decimal"
            placeholder="0.00"
            value={l.credit}
            onChange={(e) => setLine(l.key, { credit: e.target.value, debit: e.target.value ? '' : l.debit })}
          />
          <input
            aria-label={`Line ${i + 1} note`}
            value={l.description}
            onChange={(e) => setLine(l.key, { description: e.target.value })}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label={`Remove line ${i + 1}`}
            onClick={() => removeLine(l.key)}
            disabled={lines.length <= 2}
          >
            X
          </button>
        </div>
      ))}

      <button type="button" className="btn" onClick={addLine}>Add line</button>

      <div className="balance-bar" aria-live="polite">
        <span>Debit {formatMoney(totals.debit)}</span>
        <span>Credit {formatMoney(totals.credit)}</span>
        <span className={totals.balanced ? 'balance-ok' : 'balance-bad'}>
          {totals.balanced
            ? 'Balanced'
            : `Difference ${formatMoney(Math.abs(totals.debit - totals.credit))}`}
        </span>
      </div>

      <button className="btn btn-primary" disabled={loading || !totals.balanced}>
        {loading ? 'Posting...' : 'Post voucher'}
      </button>
    </form>
  )
}
