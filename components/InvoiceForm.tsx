'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatMoney, todayISO } from '@/lib/format'

type Kind = 'sale' | 'purchase'
type Party = { id: string; name: string; party_type: string }
type Product = { id: string; name: string; unit: string; sale_price: number }
type PayAccount = { id: string; code: string; name: string }
type Branch = { id: string; name: string; is_head_office: boolean }
type Line = { key: number; productId: string; qty: string; price: string }

const cents = (v: string) => Math.round((parseFloat(v) || 0) * 100)

export default function InvoiceForm({
  kind,
  businessId,
  parties,
  products,
  payAccounts,
  branches,
}: {
  kind: Kind
  businessId: string
  parties: Party[]
  products: Product[]
  payAccounts: PayAccount[]
  branches: Branch[]
}) {
  const router = useRouter()
  const isSale = kind === 'sale'
  const partyChoices = parties.filter((p) => p.party_type === 'both' || p.party_type === (isSale ? 'customer' : 'supplier'))

  const [partyId, setPartyId] = useState('')
  const [date, setDate] = useState(() => todayISO())
  const [branchId, setBranchId] = useState(branches.find((b) => b.is_head_office)?.id ?? branches[0]?.id ?? '')
  const [narration, setNarration] = useState('')
  const [nextKey, setNextKey] = useState(2)
  const [lines, setLines] = useState<Line[]>([{ key: 1, productId: '', qty: '1', price: '' }])
  const [paid, setPaid] = useState('')
  const [payAccount, setPayAccount] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const totalCents = useMemo(
    () => lines.reduce((s, l) => s + Math.round((parseFloat(l.qty) || 0) * cents(l.price)), 0),
    [lines]
  )
  const paidCents = cents(paid)
  const dueCents = totalCents - paidCents

  function setLine(key: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }

  function pickProduct(key: number, productId: string) {
    const product = products.find((p) => p.id === productId)
    setLine(key, { productId, price: isSale && product ? String(product.sale_price) : '' })
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      if (!l.productId) return setError(`Line ${i + 1}: choose a product.`)
      if ((parseFloat(l.qty) || 0) <= 0) return setError(`Line ${i + 1}: enter a quantity above zero.`)
      if (l.price.trim() === '' || cents(l.price) < 0) return setError(`Line ${i + 1}: enter a ${isSale ? 'price' : 'cost'}.`)
    }
    if (totalCents <= 0) return setError('Invoice total must be above zero.')
    if (paidCents < 0 || paidCents > totalCents) return setError('Amount must be between 0 and the invoice total.')
    if (paidCents > 0 && !payAccount) return setError('Choose a cash or bank account for the payment.')
    if (dueCents > 0 && !partyId) return setError(`Choose a ${isSale ? 'customer' : 'supplier'} for the unpaid amount.`)

    setLoading(true)
    const { data, error: rpcError } = await createClient().rpc(isSale ? 'post_sale' : 'post_purchase', {
      p_business: businessId,
      p_branch: branchId || null,
      p_party: partyId || null,
      p_date: date,
      p_lines: lines.map((l) => ({
        product_id: l.productId,
        qty: Math.round((parseFloat(l.qty) || 0) * 1000) / 1000,
        unit_price: cents(l.price) / 100,
      })),
      p_paid: paidCents / 100,
      p_pay_account: paidCents > 0 ? payAccount : null,
      p_narration: narration || null,
    })
    setLoading(false)

    if (rpcError) return setError(rpcError.message)
    router.push(`/business/${businessId}/${isSale ? 'sales' : 'purchases'}/${data}`)
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card">
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="form-grid">
        <div className="field">
          <label htmlFor="party">{isSale ? 'Customer' : 'Supplier'} {dueCents > 0 ? '' : '(optional)'}</label>
          <select id="party" value={partyId} onChange={(e) => setPartyId(e.target.value)}>
            <option value="">{isSale ? 'Walk-in customer' : 'No supplier'}</option>
            {partyChoices.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="idate">Invoice date</label>
          <input id="idate" type="date" value={date} onChange={(e) => setDate(e.target.value)} suppressHydrationWarning />
        </div>
        {branches.length > 1 && (
          <div className="field">
            <label htmlFor="ibranch">Branch</label>
            <select id="ibranch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="field full">
          <label htmlFor="inote">Note (optional)</label>
          <input id="inote" value={narration} onChange={(e) => setNarration(e.target.value)} />
        </div>
      </div>

      <h2>Items</h2>
      <div className="line-row line-head" style={{ gridTemplateColumns: 'minmax(180px,2fr) 1fr 1fr 1fr 40px' }}>
        <div>Product</div><div>Quantity</div><div>{isSale ? 'Price' : 'Cost'}</div><div>Amount</div><div />
      </div>
      {lines.map((l, i) => (
        <div key={l.key} className="line-row" style={{ gridTemplateColumns: 'minmax(180px,2fr) 1fr 1fr 1fr 40px' }}>
          <select aria-label={`Line ${i + 1} product`} value={l.productId} onChange={(e) => pickProduct(l.key, e.target.value)}>
            <option value="">Select product</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>
            ))}
          </select>
          <input className="num" aria-label={`Line ${i + 1} quantity`} inputMode="decimal" value={l.qty}
            onChange={(e) => setLine(l.key, { qty: e.target.value })} />
          <input className="num" aria-label={`Line ${i + 1} price`} inputMode="decimal" placeholder="0.00" value={l.price}
            onChange={(e) => setLine(l.key, { price: e.target.value })} />
          <div className="num" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
            {formatMoney(Math.round((parseFloat(l.qty) || 0) * cents(l.price)) / 100)}
          </div>
          <button type="button" className="icon-btn" aria-label={`Remove line ${i + 1}`}
            disabled={lines.length <= 1} onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}>
            X
          </button>
        </div>
      ))}
      <button type="button" className="btn" onClick={() => { setLines((prev) => [...prev, { key: nextKey, productId: '', qty: '1', price: '' }]); setNextKey(nextKey + 1) }}>
        Add item
      </button>

      <h2 style={{ marginTop: 24 }}>{isSale ? 'Payment received' : 'Payment made'}</h2>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="paid">Amount {isSale ? 'received' : 'paid'} now</label>
          <input id="paid" inputMode="decimal" placeholder="0.00" value={paid} onChange={(e) => setPaid(e.target.value)} />
          <button type="button" className="btn-link" style={{ textAlign: 'left' }}
            onClick={() => setPaid(String(totalCents / 100))}>
            {isSale ? 'Received in full' : 'Paid in full'}
          </button>
        </div>
        {paidCents > 0 && (
          <div className="field">
            <label htmlFor="payacc">{isSale ? 'Deposit to' : 'Pay from'}</label>
            <select id="payacc" value={payAccount} onChange={(e) => setPayAccount(e.target.value)}>
              <option value="">Select account</option>
              {payAccounts.map((a) => (
                <option key={a.id} value={a.id}>{a.code} {a.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="balance-bar" aria-live="polite">
        <span>Total {formatMoney(totalCents / 100)}</span>
        <span>{isSale ? 'Received' : 'Paid'} {formatMoney(paidCents / 100)}</span>
        <span className={dueCents === 0 ? 'balance-ok' : undefined}>
          {dueCents < 0 ? 'Amount exceeds total' : `Balance due ${formatMoney(dueCents / 100)}`}
        </span>
      </div>

      <button className="btn btn-primary" disabled={loading || totalCents <= 0 || dueCents < 0}>
        {loading ? 'Posting...' : isSale ? 'Post sale' : 'Post purchase'}
      </button>
    </form>
  )
}
