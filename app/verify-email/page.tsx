'use client'

import { Suspense, useEffect, useState, type FormEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import AuthCard from '@/components/AuthCard'

function VerifyForm() {
  const router = useRouter()
  const email = useSearchParams().get('email') ?? ''
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)
  const [cooldown, setCooldown] = useState(60)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    if (!/^\d{6,8}$/.test(code.trim())) return setError('Enter the code from your email.')

    setLoading(true)
    const supabase = createClient()
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email,
      token: code.trim(),
      type: 'signup',
    })
    if (verifyError) {
      setLoading(false)
      return setError('That code is invalid or has expired. Request a new one.')
    }
    await supabase.rpc('touch_last_login')
    router.push('/dashboard')
    router.refresh()
  }

  async function resend() {
    setError('')
    setInfo('')
    const { error: resendError } = await createClient().auth.resend({ type: 'signup', email })
    if (resendError) return setError(resendError.message)
    setCooldown(60)
    setInfo('A new code is on its way.')
  }

  if (!email) {
    return <div className="alert alert-error">Email missing. Go back and register again.</div>
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {info && <div className="alert alert-ok" role="status">{info}</div>}
      <div className="field">
        <label htmlFor="code">Verification code</label>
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
      <button className="btn btn-primary btn-block" disabled={loading}>
        {loading ? 'Verifying...' : 'Verify email'}
      </button>
      <div className="auth-footer">
        Did not get a code?{' '}
        <button type="button" className="btn-link" onClick={resend} disabled={cooldown > 0}>
          {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
        </button>
      </div>
    </form>
  )
}

export default function VerifyEmailPage() {
  return (
    <AuthCard title="Verify your email" subtitle="Enter the code we emailed you to activate your account.">
      <Suspense fallback={null}>
        <VerifyForm />
      </Suspense>
    </AuthCard>
  )
}
