'use client'

import { Suspense, useState, type FormEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import AuthCard from '@/components/AuthCard'
import { passwordError } from '@/lib/validation'

function ResetForm() {
  const router = useRouter()
  const email = useSearchParams().get('email') ?? ''
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!/^\d{6,8}$/.test(code.trim())) return setError('Enter the code from your email.')
    const pwError = passwordError(password)
    if (pwError) return setError(pwError)
    if (password !== confirm) return setError('Passwords do not match.')

    setLoading(true)
    const supabase = createClient()
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email,
      token: code.trim(),
      type: 'recovery',
    })
    if (verifyError) {
      setLoading(false)
      return setError('That code is invalid or has expired. Request a new one.')
    }

    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) {
      setLoading(false)
      return setError(updateError.message)
    }

    // Purani sab sessions band; naye password se sirf yeh device chalta rahe.
    await supabase.auth.signOut({ scope: 'others' })
    await supabase.rpc('touch_last_login')
    router.push('/dashboard')
    router.refresh()
  }

  if (!email) {
    return <div className="alert alert-error">Email missing. Start again from Forgot password.</div>
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="code">Code</label>
        <input
          id="code"
          className="code-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
        <span className="hint">Sent to {email}</span>
      </div>
      <div className="field">
        <label htmlFor="password">New password</label>
        <input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <span className="hint">At least 8 characters, with a letter and a number.</span>
      </div>
      <div className="field">
        <label htmlFor="confirm">Confirm new password</label>
        <input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      <button className="btn btn-primary btn-block" disabled={loading}>
        {loading ? 'Saving...' : 'Save new password'}
      </button>
    </form>
  )
}

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Set a new password">
      <Suspense fallback={null}>
        <ResetForm />
      </Suspense>
    </AuthCard>
  )
}
