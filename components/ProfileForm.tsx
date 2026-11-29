'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function ProfileForm({
  userId,
  email,
  fullName,
}: {
  userId: string
  email: string
  fullName: string
}) {
  const router = useRouter()
  const [name, setName] = useState(fullName)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [saving, setSaving] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    if (name.trim().length < 2) return setError('Enter your full name.')

    setSaving(true)
    const { error: updateError } = await createClient()
      .from('profiles')
      .update({ full_name: name.trim() })
      .eq('id', userId)
    setSaving(false)

    if (updateError) return setError(updateError.message)
    setInfo('Profile saved.')
    router.refresh()
  }

  async function signOutEverywhere() {
    await createClient().auth.signOut({ scope: 'global' })
    router.push('/login')
    router.refresh()
  }

  return (
    <div style={{ maxWidth: 560, display: 'grid', gap: 20 }}>
      <form onSubmit={save} noValidate className="card">
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {info && <div className="alert alert-ok" role="status">{info}</div>}
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input id="email" value={email} disabled readOnly />
        </div>
        <div className="field">
          <label htmlFor="fullName">Full name</label>
          <input id="fullName" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <button className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving...' : 'Save changes'}
        </button>
      </form>

      <div className="card">
        <h2>Sessions</h2>
        <p className="hint">Log out of every device where you are signed in, including this one.</p>
        <button type="button" className="btn" onClick={signOutEverywhere}>
          Log out of all devices
        </button>
      </div>
    </div>
  )
}
