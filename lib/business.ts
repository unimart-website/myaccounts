import { cache } from 'react'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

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

export async function requireModule(id: string, code: string): Promise<void> {
  const modules = await getModules(id)
  if (!modules.includes(code)) notFound()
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
