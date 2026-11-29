'use client'

import { useState, type ChangeEvent, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import AuthCard from '@/components/AuthCard'
import { isEmail, passwordError } from '@/lib/validation'

export default function RegisterPage() {
  const router = useRouter()
  const [form, setForm] = useState({ fullName: '', email: '', password: '', confirm: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const update = (key: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: e.target.value })

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')

    const email = form.email.trim().toLowerCase()
    if (form.fullName.trim().length < 2) return setError('Enter your full name.')
    if (!isEmail(email)) return setError('Enter a valid email address.')
    const pwError = passwordError(form.password)
    if (pwError) return setError(pwError)
    if (form.password !== form.confirm) return setError('Passwords do not match.')

    setLoading(true)
    const { data, error: signUpError } = await createClient().auth.signUp({
      email,
      password: form.password,
      options: { data: { full_name: form.fullName.trim() } },
    })
    setLoading(false)

    if (signUpError) return setError(signUpError.message)

    // Supabase already-registered email par fake user (khali identities) lautata hai.
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      return setError('This email is already registered. Log in or reset your password.')
    }

    router.push(`/verify-email?email=${encodeURIComponent(email)}`)
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="We will email you a verification code."
      footer={<>Already have an account? <Link href="/login">Log in</Link></>}
    >
      <form onSubmit={onSubmit} noValidate>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="fullName">Full name</label>
          <input id="fullName" autoComplete="name" value={form.fullName} onChange={update('fullName')} />
        </div>
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" autoComplete="email" value={form.email} onChange={update('email')} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="new-password" value={form.password} onChange={update('password')} />
          <span className="hint">At least 8 characters, with a letter and a number.</span>
        </div>
        <div className="field">
          <label htmlFor="confirm">Confirm password</label>
          <input id="confirm" type="password" autoComplete="new-password" value={form.confirm} onChange={update('confirm')} />
        </div>
        <button className="btn btn-primary btn-block" disabled={loading}>
          {loading ? 'Creating account...' : 'Create account'}
        </button>
      </form>
    </AuthCard>
  )
}
