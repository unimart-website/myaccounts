import { createClient } from '@/lib/supabase/server'
import { getBranches, getModules, getOpenYear, getParties, requirePermission } from '@/lib/business'
import VoucherForm from '@/components/VoucherForm'

export default async function NewVoucherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission(id, 'vouchers', 'create')
  const supabase = await createClient()

  const { data } = await supabase
    .from('accounts')
    .select('id,code,name')
    .eq('business_id', id)
    .eq('is_active', true)
    .order('code')
  const branches = await getBranches(id)
  const year = await getOpenYear(id)
  const modules = await getModules(id)
  const parties = modules.includes('parties') ? await getParties(id) : []

  return (
    <div className="stack">
      <div>
        <h2>New voucher</h2>
        <p className="usage">Every voucher must balance. Once posted it cannot be edited; you can reverse it instead.</p>
      </div>
      {!year && (
        <div className="alert alert-error">No open financial year. You cannot post vouchers right now.</div>
      )}
      <VoucherForm businessId={id} accounts={data ?? []} branches={branches} parties={parties} />
    </div>
  )
}
