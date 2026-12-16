import { cache } from 'react'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { can, type Access } from '@/lib/permissions'

export type Business = {
  id: string
  name: string
  currency: string
  fy_start_month: number
  business_types: { name: string } | null
}

export const getBusiness = cache(async (id: string): Promise<Business | null> => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('businesses')
    .select('id,name,currency,fy_start_month,business_types(name)')
    .eq('id', id)
    .maybeSingle()
  return (data as unknown as Business) ?? null
})

export const getBranches = cache(async (id: string) => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('branches')
    .select('id,name,is_head_office')
    .eq('business_id', id)
    .eq('is_active', true)
    .order('is_head_office', { ascending: false })
    .order('name')
  return (data ?? []) as { id: string; name: string; is_head_office: boolean }[]
})

export const getOpenYear = cache(async (id: string) => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('financial_years')
    .select('id,name,start_date,end_date')
    .eq('business_id', id)
    .eq('status', 'open')
    .order('start_date', { ascending: false })
    .limit(1)
    .maybeSingle()
  return data as { id: string; name: string; start_date: string; end_date: string } | null
})

// Is business type ke liye kaun se modules khule hain (modules table se).
export const getModules = cache(async (id: string): Promise<string[]> => {
  const supabase = await createClient()
  const { data } = await supabase.rpc('business_modules', { p_business: id })
  return (data ?? []) as string[]
})

// Is user ke role ki permissions (my_access function se).
export const getAccess = cache(async (id: string): Promise<Access | null> => {
  const supabase = await createClient()
  const { data } = await supabase.rpc('my_access', { p_business: id })
  return (data as Access | null) ?? null
})

export async function requirePermission(id: string, resource: string, action: string): Promise<void> {
  const access = await getAccess(id)
  if (!can(access, resource, action)) redirect(`/business/${id}?denied=1`)
}

const MODULE_PERMISSION: Record<string, [string, string]> = {
  quick_entry: ['vouchers', 'create'],
  parties: ['parties', 'view'],
  inventory: ['inventory', 'view'],
  sales: ['sales', 'view'],
  purchases: ['purchases', 'view'],
  gin: ['purchases', 'view'],
}

// Module is business type ke liye khula ho AND user ke paas uski permission ho.
export async function requireModule(id: string, code: string): Promise<void> {
  const modules = await getModules(id)
  if (!modules.includes(code)) notFound()
  const [resource, action] = MODULE_PERMISSION[code] ?? ['vouchers', 'view']
  await requirePermission(id, resource, action)
}

export const getPayAccounts = cache(async (id: string) => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('accounts')
    .select('id,code,name,is_cash,is_bank')
    .eq('business_id', id)
    .eq('is_active', true)
    .or('is_cash.eq.true,is_bank.eq.true')
    .order('code')
  return (data ?? []) as { id: string; code: string; name: string; is_cash: boolean; is_bank: boolean }[]
})

export const getParties = cache(async (id: string) => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('parties')
    .select('id,name,party_type')
    .eq('business_id', id)
    .eq('is_active', true)
    .order('name')
  return (data ?? []) as { id: string; name: string; party_type: string }[]
})
