import { notFound, redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getAccess, getBusiness, getModules } from '@/lib/business'
import SideNav from '@/components/SideNav'

export default async function BusinessLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const business = await getBusiness(id)
  if (!business) notFound()

  const access = await getAccess(id)
  const modules = access ? await getModules(id) : []

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>{business.name}</h1>
          <p className="usage">
            {business.business_types?.name ?? 'Business'} - {business.currency}
            {access ? ` - You are ${access.is_owner ? 'the owner' : `a ${access.role}`}` : ''}
          </p>
        </div>
      </div>

      {access ? (
        <div className="workspace">
          <SideNav id={id} modules={modules} access={access} />
          <div className="workspace-main">{children}</div>
        </div>
      ) : (
        <div className="empty">
          <h2>No access</h2>
          <p className="hint">Your access to this business is switched off. Ask the owner.</p>
        </div>
      )}
    </>
  )
}
