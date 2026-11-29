import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { createClient } from '@/lib/supabase/server'
import SignOutButton from '@/components/SignOutButton'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name,status')
    .eq('id', user.id)
    .single()

  if (!profile || profile.status !== 'active') redirect('/suspended')

  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link href="/dashboard" className="brand">Rising Ledger</Link>
          <nav className="nav">
            <Link href="/dashboard">Businesses</Link>
            <Link href="/profile">{profile.full_name || 'Profile'}</Link>
            <SignOutButton />
          </nav>
        </div>
      </header>
      <main className="container page">{children}</main>
    </>
  )
}
