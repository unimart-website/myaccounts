import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export type AdminRole =
  | 'super_admin'
  | 'payment_manager'
  | 'customer_support'
  | 'account_manager'
  | 'subscription_manager'
  | 'technical_support'

export const ADMIN_ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  payment_manager: 'Payment Manager',
  customer_support: 'Customer Support',
  account_manager: 'Account Manager',
  subscription_manager: 'Subscription Manager',
  technical_support: 'Technical Support',
}

// Sirf menu dikhane ke liye. Asli check database mein hota hai (admin_can function).
export function adminCan(role: string | null, area: string, action: string): boolean {
  switch (role) {
    case 'super_admin':
      return true
    case 'payment_manager':
      return (area === 'payments' && (action === 'view' || action === 'edit')) ||
        ((area === 'subscriptions' || area === 'dashboard') && action === 'view')
    case 'customer_support':
      return (area === 'accounts' || area === 'dashboard') && action === 'view'
    case 'account_manager':
      return (area === 'accounts' && (action === 'view' || action === 'edit')) || (area === 'dashboard' && action === 'view')
    case 'subscription_manager':
      return (area === 'subscriptions' && (action === 'view' || action === 'edit')) ||
        ((area === 'plans' || area === 'payments' || area === 'dashboard') && action === 'view')
    case 'technical_support':
      return (area === 'accounts' || area === 'logs' || area === 'dashboard') && action === 'view'
    default:
      return false
  }
}

export const getAdminRole = cache(async (): Promise<string | null> => {
  const supabase = await createClient()
  const { data } = await supabase.rpc('admin_role')
  return (data as string | null) ?? null
})

export async function requireAdmin(area: string, action: string): Promise<string> {
  const role = await getAdminRole()
  if (!role) redirect('/dashboard')
  if (!adminCan(role, area, action)) redirect('/admin?denied=1')
  return role
}
