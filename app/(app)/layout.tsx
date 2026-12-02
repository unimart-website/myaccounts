import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getAdminRole } from '@/lib/admin'
import SignOutButton from '@/components/SignOutButton'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('full_name,status')
    .eq('id', user.id)
    .maybeSingle()

  // Asli wajah dikhao, taake "suspended" ka galat paigham na aaye.
  if (error || !profile) {
    return (
      <main className="auth-wrap">
        <div className="auth-card">
          <span className="brand">Rising Ledger</span>
          <h1>Account setup problem</h1>
          {error ? (
            <div className="alert alert-error" role="alert">
              The database refused to read your profile: {error.message}
            </div>
          ) : (
            <div className="alert alert-error" role="alert">
              You are signed in as {user.email}, but no profile record exists for this account.
            </div>
          )}
          <p className="hint">
            This is a setup problem, not a suspension. Your data is safe. Send this message to support so it can be fixed.
          </p>
          <SignOutButton />
        </div>
      </main>
    )
  }

  if (profile.status !== 'active') redirect('/suspended')
  const adminRole = await getAdminRole()

  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link href="/dashboard" className="brand">Rising Ledger</Link>
          <nav className="nav">
            <Link href="/dashboard">Businesses</Link>
            <Link href="/subscription">Subscription</Link>
            {adminRole && <Link href="/admin">Admin</Link>}
            <Link href="/profile">{profile.full_name || 'Profile'}</Link>
            <SignOutButton />
          </nav>
        </div>
      </header>
      <main className="container page">{children}</main>
    </>
  )
}
