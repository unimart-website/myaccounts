import { notFound, redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getBusiness, getModules } from '@/lib/business'
import { ACCOUNTING_ROLES } from '@/lib/accounting'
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

  const { data: member } = await supabase
    .from('business_members')
    .select('role')
    .eq('business_id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  const allowed = !!member && ACCOUNTING_ROLES.includes(member.role)
  const modules = allowed ? await getModules(id) : []

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>{business.name}</h1>
          <p className="usage">
            {business.business_types?.name ?? 'Business'} - {business.currency}
          </p>
        </div>
      </div>

      {allowed ? (
        <div className="workspace">
          <SideNav id={id} modules={modules} />
          <div className="workspace-main">{children}</div>
        </div>
      ) : (
        <div className="empty">
          <h2>No access to accounting</h2>
          <p className="hint">Your role in this business does not include accounting. Ask the owner for access.</p>
        </div>
      )}
    </>
  )
}
