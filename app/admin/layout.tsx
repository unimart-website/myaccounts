import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { createClient } from '@/lib/supabase/server'
import { ADMIN_ROLE_LABELS, adminCan, getAdminRole } from '@/lib/admin'
import AdminNav from '@/components/AdminNav'
import SignOutButton from '@/components/SignOutButton'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // Customer ya suspended user ko admin_role null milta hai: wapas customer app mein.
  const role = await getAdminRole()
  if (!role) redirect('/dashboard')

  const items = [
    adminCan(role, 'dashboard', 'view') && { href: '/admin', label: 'Dashboard' },
    adminCan(role, 'accounts', 'view') && { href: '/admin/accounts', label: 'Accounts' },
    adminCan(role, 'payments', 'view') && { href: '/admin/payments', label: 'Payments' },
    adminCan(role, 'subscriptions', 'view') && { href: '/admin/subscriptions', label: 'Subscriptions' },
    adminCan(role, 'plans', 'view') && { href: '/admin/plans', label: 'Plans and limits' },
    adminCan(role, 'setup', 'view') && { href: '/admin/setup', label: 'Setup' },
    adminCan(role, 'logs', 'view') && { href: '/admin/logs', label: 'Activity log' },
  ].filter(Boolean) as { href: string; label: string }[]

  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link href="/admin" className="brand">Rising Ledger Admin</Link>
          <nav className="nav">
            <span className="badge">{ADMIN_ROLE_LABELS[role] ?? role}</span>
            <Link href="/dashboard">Back to app</Link>
            <SignOutButton />
          </nav>
        </div>
      </header>
      <main className="container page">
        <div className="workspace">
          <AdminNav items={items} />
          <div className="workspace-main">{children}</div>
        </div>
      </main>
    </>
  )
}
