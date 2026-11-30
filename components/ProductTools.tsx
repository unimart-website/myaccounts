'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { todayISO } from '@/lib/format'

export function ProductForm({ businessId }: { businessId: string }) {
  const router = useRouter()
  const [form, setForm] = useState({ sku: '', name: '', unit: 'pcs', price: '', reorder: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (form.name.trim().length < 2) return setError('Enter the product name.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('create_product', {
      p_business: businessId,
      p_sku: form.sku || null,
      p_name: form.name,
      p_unit: form.unit || 'pcs',
      p_sale_price: Math.round((parseFloat(form.price) || 0) * 100) / 100,
      p_reorder_level: parseFloat(form.reorder) || 0,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    setForm({ sku: '', name: '', unit: form.unit, price: '', reorder: '' })
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card">
      <h2>Add a product</h2>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="name">Product name</label>
          <input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="sku">SKU or code (optional)</label>
          <input id="sku" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="unit">Unit</label>
          <input id="unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="pcs, kg, bag" />
        </div>
        <div className="field">
          <label htmlFor="price">Sale price</label>
          <input id="price" inputMode="decimal" placeholder="0.00" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="reorder">Low stock alert at (optional)</label>
          <input id="reorder" inputMode="decimal" placeholder="0" value={form.reorder} onChange={(e) => setForm({ ...form, reorder: e.target.value })} />
        </div>
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Adding...' : 'Add product'}</button>
    </form>
  )
}

export function ProductActiveToggle({
  product,
}: {
  product: { id: string; name: string; unit: string; sale_price: number; reorder_level: number; is_active: boolean }
}) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function toggle() {
    setError('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('update_product', {
      p_product: product.id,
      p_name: product.name,
      p_unit: product.unit,
      p_sale_price: product.sale_price,
      p_reorder_level: product.reorder_level,
      p_is_active: !product.is_active,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    router.refresh()
  }

  return (
    <>
      <button type="button" className="btn-link" onClick={toggle} disabled={loading}>
        {product.is_active ? 'Deactivate' : 'Activate'}
      </button>
      {error && <div className="hint" style={{ color: 'var(--danger)' }}>{error}</div>}
    </>
  )
}

type Prod = { id: string; name: string; unit: string }
type Branch = { id: string; name: string; is_head_office: boolean }

export function AdjustStockForm({
  businessId,
  products,
  branches,
}: {
  businessId: string
  products: Prod[]
  branches: Branch[]
}) {
  const router = useRouter()
  const [mode, setMode] = useState<'add' | 'remove'>('add')
  const [productId, setProductId] = useState('')
  const [branchId, setBranchId] = useState(branches.find((b) => b.is_head_office)?.id ?? branches[0]?.id ?? '')
  const [qty, setQty] = useState('')
  const [cost, setCost] = useState('')
  const [date, setDate] = useState(() => todayISO())
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    const q = Math.round((parseFloat(qty) || 0) * 1000) / 1000
    if (!productId) return setError('Choose a product.')
    if (q <= 0) return setError('Enter a quantity above zero.')
    if (mode === 'add' && cost.trim() === '') return setError('Enter the unit cost.')
    if (reason.trim().length < 3) return setError('Enter a reason.')

    setLoading(true)
    const { error: rpcError } = await createClient().rpc('adjust_stock', {
      p_business: businessId,
      p_branch: branchId || null,
      p_product: productId,
      p_qty: mode === 'add' ? q : -q,
      p_unit_cost: mode === 'add' ? Math.round((parseFloat(cost) || 0) * 100) / 100 : null,
      p_date: date,
      p_reason: reason,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)

    setQty('')
    setCost('')
    setReason('')
    setInfo('Stock updated.')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card">
      <h2>Opening stock and adjustments</h2>
      <p className="hint">
        Add opening stock (credited to Owner&apos;s Capital) or write off damaged or lost stock (charged to expenses).
        Normal stock comes in through purchases.
      </p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {info && <div className="alert alert-ok" role="status">{info}</div>}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="mode">Action</label>
          <select id="mode" value={mode} onChange={(e) => setMode(e.target.value as 'add' | 'remove')}>
            <option value="add">Add stock</option>
            <option value="remove">Write off stock</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="prod">Product</label>
          <select id="prod" value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">Select product</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>
            ))}
          </select>
        </div>
        {branches.length > 1 && (
          <div className="field">
            <label htmlFor="br">Branch</label>
            <select id="br" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="qty">Quantity</label>
          <input id="qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
        </div>
        {mode === 'add' && (
          <div className="field">
            <label htmlFor="cost">Unit cost</label>
            <input id="cost" inputMode="decimal" placeholder="0.00" value={cost} onChange={(e) => setCost(e.target.value)} />
          </div>
        )}
        <div className="field">
          <label htmlFor="adate">Date</label>
          <input id="adate" type="date" value={date} onChange={(e) => setDate(e.target.value)} suppressHydrationWarning />
        </div>
        <div className="field full">
          <label htmlFor="reason">Reason</label>
          <input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Opening stock, damaged, stock count..." />
        </div>
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Saving...' : 'Save adjustment'}</button>
    </form>
  )
}
