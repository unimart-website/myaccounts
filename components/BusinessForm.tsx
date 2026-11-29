'use client'

import { useState, type ChangeEvent, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { isEmail } from '@/lib/validation'

type BusinessType = { id: string; name: string }

const CURRENCIES = ['PKR', 'USD', 'AED', 'SAR', 'GBP', 'EUR', 'INR']
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const LOGO_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}
const MAX_LOGO_BYTES = 2 * 1024 * 1024

export default function BusinessForm({ types }: { types: BusinessType[] }) {
  const router = useRouter()
  const [form, setForm] = useState({
    name: '',
    typeId: '',
    ownerName: '',
    email: '',
    phone: '',
    country: 'Pakistan',
    city: '',
    address: '',
    currency: 'PKR',
    fyStartMonth: '7',
    taxInfo: '',
    registrationNumber: '',
  })
  const [logo, setLogo] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const update =
    (key: keyof typeof form) =>
    (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [key]: e.target.value })

  function onLogoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null
    setError('')
    if (file) {
      if (!LOGO_TYPES[file.type]) {
        e.target.value = ''
        setLogo(null)
        return setError('Logo must be a PNG, JPG or WebP image.')
      }
      if (file.size > MAX_LOGO_BYTES) {
        e.target.value = ''
        setLogo(null)
        return setError('Logo must be 2 MB or smaller.')
      }
    }
    setLogo(file)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')

    if (form.name.trim().length < 2) return setError('Enter the business name.')
    if (!form.typeId) return setError('Choose a business type.')
    if (!form.ownerName.trim()) return setError('Enter the owner name.')
    if (!isEmail(form.email)) return setError('Enter a valid business email.')
    if (!form.phone.trim()) return setError('Enter a phone number.')
    if (!form.country.trim() || !form.city.trim()) return setError('Enter the country and city.')
    if (!form.address.trim()) return setError('Enter the complete address.')

    setLoading(true)
    const supabase = createClient()
    let logoPath: string | null = null

    if (logo) {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        setLoading(false)
        return setError('Your session expired. Log in again.')
      }
      logoPath = `${user.id}/${crypto.randomUUID()}.${LOGO_TYPES[logo.type]}`
      const { error: uploadError } = await supabase.storage
        .from('business-logos')
        .upload(logoPath, logo, { contentType: logo.type })
      if (uploadError) {
        setLoading(false)
        return setError('Could not upload the logo. Try a different image.')
      }
    }

    const { error: rpcError } = await supabase.rpc('create_business', {
      p_name: form.name,
      p_business_type_id: form.typeId,
      p_logo_path: logoPath,
      p_owner_name: form.ownerName,
      p_email: form.email,
      p_phone: form.phone,
      p_country: form.country,
      p_city: form.city,
      p_address: form.address,
      p_currency: form.currency,
      p_fy_start_month: Number(form.fyStartMonth),
      p_tax_info: form.taxInfo || null,
      p_registration_number: form.registrationNumber || null,
    })

    if (rpcError) {
      if (logoPath) await supabase.storage.from('business-logos').remove([logoPath])
      setLoading(false)
      return setError(rpcError.message)
    }

    router.push('/dashboard')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="card" style={{ maxWidth: 760 }}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="form-grid">
        <div className="field">
          <label htmlFor="name">Business name</label>
          <input id="name" value={form.name} onChange={update('name')} />
        </div>
        <div className="field">
          <label htmlFor="typeId">Business type</label>
          <select id="typeId" value={form.typeId} onChange={update('typeId')}>
            <option value="">Select a type</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="ownerName">Owner name</label>
          <input id="ownerName" value={form.ownerName} onChange={update('ownerName')} />
        </div>
        <div className="field">
          <label htmlFor="logo">Business logo (optional)</label>
          <input id="logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={onLogoChange} />
          <span className="hint">PNG, JPG or WebP, up to 2 MB.</span>
        </div>

        <div className="field">
          <label htmlFor="email">Business email</label>
          <input id="email" type="email" value={form.email} onChange={update('email')} />
        </div>
        <div className="field">
          <label htmlFor="phone">Phone number</label>
          <input id="phone" type="tel" value={form.phone} onChange={update('phone')} />
        </div>

        <div className="field">
          <label htmlFor="country">Country</label>
          <input id="country" value={form.country} onChange={update('country')} />
        </div>
        <div className="field">
          <label htmlFor="city">City</label>
          <input id="city" value={form.city} onChange={update('city')} />
        </div>

        <div className="field full">
          <label htmlFor="address">Complete address</label>
          <textarea id="address" value={form.address} onChange={update('address')} />
        </div>

        <div className="field">
          <label htmlFor="currency">Currency</label>
          <select id="currency" value={form.currency} onChange={update('currency')}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="fyStartMonth">Financial year starts in</label>
          <select id="fyStartMonth" value={form.fyStartMonth} onChange={update('fyStartMonth')}>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>{m}</option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="taxInfo">Tax information (optional)</label>
          <input id="taxInfo" value={form.taxInfo} onChange={update('taxInfo')} placeholder="NTN / STRN" />
        </div>
        <div className="field">
          <label htmlFor="registrationNumber">Registration number (optional)</label>
          <input id="registrationNumber" value={form.registrationNumber} onChange={update('registrationNumber')} />
        </div>
      </div>

      <button className="btn btn-primary" disabled={loading}>
        {loading ? 'Creating business...' : 'Create business'}
      </button>
    </form>
  )
}
