'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import AuthCard from '@/components/AuthCard'
import { isEmail } from '@/lib/validation'

export default function ForgotPasswordPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const cleanEmail = email.trim().toLowerCase()
    if (!isEmail(cleanEmail)) return setError('Enter a valid email address.')

    setLoading(true)
    const { error: resetError } = await createClient().auth.resetPasswordForEmail(cleanEmail)
    setLoading(false)
    if (resetError) return setError(resetError.message)

    // Account exist kare ya na kare, same page: email enumeration se bachao.
    router.push(`/reset-password?email=${encodeURIComponent(cleanEmail)}`)
  }

  return (
    <AuthCard
      title="Reset your password"
      subtitle="We will email you a code to set a new password."
      footer={<Link href="/login">Back to log in</Link>}
    >
      <form onSubmit={onSubmit} noValidate>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <button className="btn btn-primary btn-block" disabled={loading}>
          {loading ? 'Sending code...' : 'Send code'}
        </button>
      </form>
    </AuthCard>
  )
}
