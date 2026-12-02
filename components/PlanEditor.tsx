'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export type PlanData = {
  id: string
  code: string
  name: string
  monthly_price: number
  yearly_price: number
  max_businesses: number | null
  max_branches: number | null
  max_users: number | null
  monthly_entry_limit: number | null
  storage_mb: number | null
  is_active: boolean
  sort_order: number
}

const txt = (v: number | null) => (v === null || v === undefined ? '' : String(v))
const intOrNull = (v: string) => (v.trim() === '' ? null : Math.floor(Number(v)))

export default function PlanEditor({ plan }: { plan?: PlanData }) {
  const router = useRouter()
  const isNew = !plan
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({
    code: plan?.code ?? '',
    name: plan?.name ?? '',
    monthly: txt(plan?.monthly_price ?? 0),
    yearly: txt(plan?.yearly_price ?? 0),
    businesses: txt(plan?.max_businesses ?? null),
    branches: txt(plan?.max_branches ?? null),
    users: txt(plan?.max_users ?? null),
    entries: txt(plan?.monthly_entry_limit ?? null),
    storage: txt(plan?.storage_mb ?? null),
    sort: txt(plan?.sort_order ?? 0),
    active: plan?.is_active ?? true,
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const set = (k: keyof typeof f, v: string | boolean) => setF({ ...f, [k]: v })

  async function save(e: FormEvent) {
    e.preventDefault()
    setError('')
    const numbers = [f.monthly, f.yearly, f.businesses, f.branches, f.users, f.entries, f.storage, f.sort]
    if (numbers.some((n) => n.trim() !== '' && (Number.isNaN(Number(n)) || Number(n) < 0))) {
      return setError('Prices and limits must be numbers of zero or more.')
    }
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('admin_save_plan', {
      p_id: plan?.id ?? null,
      p_code: f.code,
      p_name: f.name,
      p_monthly: Number(f.monthly) || 0,
      p_yearly: Number(f.yearly) || 0,
      p_max_businesses: intOrNull(f.businesses),
      p_max_branches: intOrNull(f.branches),
      p_max_users: intOrNull(f.users),
      p_monthly_entries: intOrNull(f.entries),
      p_storage_mb: intOrNull(f.storage),
      p_is_active: f.active,
      p_sort: intOrNull(f.sort) ?? 0,
    })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    setOpen(false)
    if (isNew) setF({ ...f, code: '', name: '' })
    router.refresh()
  }

  if (!open) {
    return (
      <button type="button" className={isNew ? 'btn btn-primary' : 'btn'} onClick={() => setOpen(true)}>
        {isNew ? 'Add a plan' : 'Edit'}
      </button>
    )
  }

  const field = (id: string, label: string, key: keyof typeof f, hint?: string) => (
    <div className="field">
      <label htmlFor={`${id}-${plan?.id ?? 'new'}`}>{label}</label>
      <input id={`${id}-${plan?.id ?? 'new'}`} inputMode="decimal" value={String(f[key])} onChange={(e) => set(key, e.target.value)} />
      {hint && <span className="hint">{hint}</span>}
    </div>
  )

  return (
    <form onSubmit={save} noValidate className="card" style={{ width: '100%' }}>
      <h3>{isNew ? 'New plan' : `Edit ${plan!.name}`}</h3>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="form-grid">
        <div className="field">
          <label htmlFor={`code-${plan?.id ?? 'new'}`}>Code</label>
          <input id={`code-${plan?.id ?? 'new'}`} value={f.code} onChange={(e) => set('code', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`name-${plan?.id ?? 'new'}`}>Name</label>
          <input id={`name-${plan?.id ?? 'new'}`} value={f.name} onChange={(e) => set('name', e.target.value)} />
        </div>
        {field('monthly', 'Monthly price', 'monthly')}
        {field('yearly', 'Yearly price', 'yearly')}
        {field('businesses', 'Businesses', 'businesses', 'Empty means unlimited')}
        {field('branches', 'Branches', 'branches', 'Empty means unlimited')}
        {field('users', 'Team members', 'users', 'Empty means unlimited')}
        {field('entries', 'Entries per month', 'entries', 'Empty means unlimited')}
        {field('storage', 'Storage (MB)', 'storage', 'Empty means unlimited')}
        {field('sort', 'Display order', 'sort')}
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        <input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} />
        Plan is active (customers can choose it)
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary" disabled={loading}>{loading ? 'Saving...' : 'Save plan'}</button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  )
}
