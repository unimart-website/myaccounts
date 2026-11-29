'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import AuthCard from '@/components/AuthCard'
import { isEmail } from '@/lib/validation'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const cleanEmail = email.trim().toLowerCase()
    if (!isEmail(cleanEmail) || !password) return setError('Enter your email and password.')

    setLoading(true)
    const supabase = createClient()
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    })

    if (signInError) {
      if (signInError.message.toLowerCase().includes('not confirmed')) {
        await supabase.auth.resend({ type: 'signup', email: cleanEmail })
        router.push(`/verify-email?email=${encodeURIComponent(cleanEmail)}`)
        return
      }
      setLoading(false)
      return setError('Incorrect email or password.')
    }

    await supabase.rpc('touch_last_login')
    router.push('/dashboard')
    router.refresh()
  }

  return (
    <AuthCard
      title="Log in"
      footer={<>New here? <Link href="/register">Create an account</Link></>}
    >
      <form onSubmit={onSubmit} noValidate>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <p style={{ textAlign: 'right' }}>
          <Link href="/forgot-password" className="btn-link">Forgot password?</Link>
        </p>
        <button className="btn btn-primary btn-block" disabled={loading}>
          {loading ? 'Logging in...' : 'Log in'}
        </button>
      </form>
    </AuthCard>
  )
}
