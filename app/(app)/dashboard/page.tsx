import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'

type BusinessRow = {
  id: string
  name: string
  city: string
  country: string
  currency: string
  business_types: { name: string } | null
}

export default async function DashboardPage() {
  const supabase = await createClient()

  // RLS ki wajah se sirf wahi businesses aati hain jin ka user member hai.
  const { data } = await supabase
    .from('businesses')
    .select('id,name,city,country,currency,business_types(name)')
    .order('created_at', { ascending: false })
  const businesses = (data ?? []) as unknown as BusinessRow[]

  const { data: plan } = await supabase.rpc('my_plan').single<{
    name: string
    max_businesses: number | null
  }>()

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Your businesses</h1>
          {plan && (
            <p className="usage">
              {plan.name} plan: {businesses.length} of {plan.max_businesses ?? 'unlimited'} businesses used
            </p>
          )}
        </div>
        <Link href="/businesses/new" className="btn btn-primary">Add business</Link>
      </div>

      {businesses.length === 0 ? (
        <div className="empty">
          <h2>Create your first business</h2>
          <p className="hint">Choose a business type and we will set up the right modules for it.</p>
          <Link href="/businesses/new" className="btn btn-primary">Add business</Link>
        </div>
      ) : (
        <div className="grid">
          {businesses.map((b) => (
            <Link key={b.id} href={`/business/${b.id}`} className="card biz-card link-card">
              <div className="biz-avatar" aria-hidden="true">{b.name.charAt(0).toUpperCase()}</div>
              <div>
                <h3>{b.name}</h3>
                <div className="biz-meta">{b.city}, {b.country} - {b.currency}</div>
                {b.business_types && <span className="badge">{b.business_types.name}</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
