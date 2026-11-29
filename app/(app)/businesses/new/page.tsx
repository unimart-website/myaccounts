import { createClient } from '@/lib/supabase/server'
import BusinessForm from '@/components/BusinessForm'

export default async function NewBusinessPage() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('business_types')
    .select('id,name')
    .eq('is_active', true)
    .order('sort_order')

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Add a business</h1>
          <p className="usage">Tell us about the business. You can edit most details later.</p>
        </div>
      </div>
      <BusinessForm types={data ?? []} />
    </>
  )
}
