'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Opt = { id: string; name: string }
type Field = [name: string, label: string, type: string]

const BUY: Field[] = [['p_date', 'Date', 'date'], ['p_vehicle', 'Vehicle number', 'text'], ['p_gross', 'Gross weight (kg)', 'number'],
  ['p_tare', 'Tare weight (kg)', 'number'], ['p_cut', 'Katoti (kg)', 'number'], ['p_rate', 'Rate per maund (40 kg)', 'number'], ['p_paid', 'Paid now', 'number']]
const MAKE: Field[] = [['p_date', 'Date', 'date'], ['p_used', 'Phutti used (kg)', 'number'], ['p_lint', 'Rui (kg)', 'number'], ['p_seed', 'Binola (kg)', 'number'],
  ['p_waste', 'Waste (kg)', 'number'], ['p_lint_rate', 'Rui market rate / maund', 'number'], ['p_seed_rate', 'Binola market rate / maund', 'number'], ['p_waste_rate', 'Waste market rate / maund', 'number']]

export default function GinForms({ businessId, parties, accounts, branches }: { businessId: string; parties: Opt[]; accounts: Opt[]; branches: Opt[] }) {
  const router = useRouter()
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>, fn: string) {
    e.preventDefault()
    const form = e.currentTarget
    const values = Object.fromEntries(new FormData(form))
    setBusy(true)
    const args = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === '' ? (k === 'p_paid' || k === 'p_cut' ? 0 : null) : v]))
    const { error } = await createClient().rpc(fn, { p_business: businessId, ...args })
    setBusy(false)
    setMsg(error ? error.message : 'Saved.')
    if (!error) { form.reset(); router.refresh() }
  }

  const select = (name: string, label: string, options: Opt[]) => (
    <div className="field"><label>{label}<select name={name}>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label></div>
  )
  const inputs = (fields: Field[]) => fields.map(([name, label, type]) => (
    <div className="field" key={name}><label>{label}<input name={name} type={type} min="0" step={name.includes('rate') || name === 'p_paid' ? '0.01' : '1'} required={!['p_vehicle', 'p_cut', 'p_paid'].includes(name)} /></label></div>
  ))

  return (
    <div className="stack">
      {msg && <div className="alert" role="status">{msg}</div>}
      <form className="card" onSubmit={(e) => submit(e, 'gin_purchase')}>
        <h3>Kanda purchase</h3>
        <div className="form-grid">{select('p_branch', 'Branch', branches)}{select('p_party', 'Supplier', parties)}{inputs(BUY)}{select('p_account', 'Paid from', accounts)}</div>
        <button className="btn btn-primary" disabled={busy}>Save purchase</button>
      </form>
      <form className="card" onSubmit={(e) => submit(e, 'gin_produce')}>
        <h3>Production</h3>
        <div className="form-grid">{select('p_branch', 'Branch', branches)}{inputs(MAKE)}</div>
        <button className="btn btn-primary" disabled={busy}>Save production</button>
      </form>
    </div>
  )
}
