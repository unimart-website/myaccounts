import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/admin'
import { formatMoney, one } from '@/lib/format'

type Stats = {
  customers: number
  businesses: number
  free: number
  paid: number
  active: number
  suspended: number
  banned: number
  revenue: number
  pending_payments: number
  expired: number
  near_expiry: number
  near_expiry_days: number
}

export default async function AdminDashboard({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdmin('dashboard', 'view')
  const sp = await searchParams
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('admin_dashboard_stats')
  const s = data as Stats | null

  const cards: { label: string; value: string | number; href?: string }[] = s
    ? [
        { label: 'Total customers', value: s.customers, href: '/admin/accounts' },
        { label: 'Total businesses', value: s.businesses },
        { label: 'Free accounts', value: s.free, href: '/admin/accounts?filter=free' },
        { label: 'Paid accounts', value: s.paid, href: '/admin/accounts?filter=paid' },
        { label: 'Active accounts', value: s.active },
        { label: 'Suspended accounts', value: s.suspended, href: '/admin/accounts?filter=suspended' },
        { label: 'Banned accounts', value: s.banned, href: '/admin/accounts?filter=banned' },
        { label: 'Total revenue (verified)', value: formatMoney(s.revenue) },
        { label: 'Pending payments', value: s.pending_payments, href: '/admin/payments?status=pending' },
        { label: 'Expired subscriptions', value: s.expired, href: '/admin/subscriptions?filter=expired' },
        { label: `Expiring in ${s.near_expiry_days} days`, value: s.near_expiry, href: '/admin/subscriptions?filter=near' },
      ]
    : []

  return (
    <div className="stack">
      <div>
        <h1>Dashboard</h1>
        <p className="usage">A live summary of the platform.</p>
      </div>
      {one(sp.denied) && <div className="alert alert-error" role="alert">Your admin role does not include that page.</div>}
      {error && <div className="alert alert-error">{error.message}</div>}
      <div className="grid">
        {cards.map((c) => {
          const body = (
            <>
              <p className="hint" style={{ marginBottom: 4 }}>{c.label}</p>
              <h2 style={{ marginBottom: 0 }}>{c.value}</h2>
            </>
          )
          return c.href ? (
            <Link key={c.label} href={c.href} className="card link-card">{body}</Link>
          ) : (
            <div key={c.label} className="card">{body}</div>
          )
        })}
      </div>
    </div>
  )
}
