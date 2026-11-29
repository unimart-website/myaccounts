import { cache } from 'react'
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
