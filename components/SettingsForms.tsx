'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Bank = { bank_name: string; account_title: string; account_number: string; iban: string; instructions: string }

export function BankDetailsForm({ initial }: { initial: Partial<Bank> }) {
  const router = useRouter()
  const [f, setF] = useState<Bank>({
    bank_name: initial.bank_name ?? '',
    account_title: initial.account_title ?? '',
    account_number: initial.account_number ?? '',
    iban: initial.iban ?? '',
    instructions: initial.instructions ?? '',
  })
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)
  const set = (k: keyof Bank, v: string) => setF({ ...f, [k]: v })

  async function save(e: FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('admin_save_setting', { p_key: 'bank_details', p_value: f })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    setInfo('Bank details saved. Customers see them on the Subscription page.')
    router.refresh()
  }

  return (
    <form onSubmit={save} noValidate className="card">
      <h2>Bank details for customer payments</h2>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {info && <div className="alert alert-ok" role="status">{info}</div>}
      <div className="form-grid">
        <div className="field"><label htmlFor="bn">Bank name</label><input id="bn" value={f.bank_name} onChange={(e) => set('bank_name', e.target.value)} /></div>
        <div className="field"><label htmlFor="at">Account title</label><input id="at" value={f.account_title} onChange={(e) => set('account_title', e.target.value)} /></div>
        <div className="field"><label htmlFor="an">Account number</label><input id="an" value={f.account_number} onChange={(e) => set('account_number', e.target.value)} /></div>
        <div className="field"><label htmlFor="ib">IBAN</label><input id="ib" value={f.iban} onChange={(e) => set('iban', e.target.value)} /></div>
        <div className="field full"><label htmlFor="in">Instructions for customers</label><input id="in" value={f.instructions} onChange={(e) => set('instructions', e.target.value)} /></div>
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Saving...' : 'Save bank details'}</button>
    </form>
  )
}

export function NumberSettingForm({
  settingKey,
  label,
  help,
  initial,
}: {
  settingKey: string
  label: string
  help: string
  initial: number
}) {
  const router = useRouter()
  const [value, setValue] = useState(String(initial))
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    const n = Number(value)
    if (!Number.isInteger(n)) return setError('Enter a whole number.')
    setLoading(true)
    const { error: rpcError } = await createClient().rpc('admin_save_setting', { p_key: settingKey, p_value: n })
    setLoading(false)
    if (rpcError) return setError(rpcError.message)
    setInfo('Saved.')
    router.refresh()
  }

  return (
    <form onSubmit={save} noValidate className="card" style={{ maxWidth: 520 }}>
      <h3>{label}</h3>
      <p className="hint">{help}</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {info && <div className="alert alert-ok" role="status">{info}</div>}
      <div className="field">
        <label htmlFor={settingKey}>Days</label>
        <input id={settingKey} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))} />
      </div>
      <button className="btn btn-primary" disabled={loading}>{loading ? 'Saving...' : 'Save'}</button>
    </form>
  )
}
