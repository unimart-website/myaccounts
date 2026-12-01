import { createClient } from '@/lib/supabase/server'
import { getBranches, getOpenYear, getParties, getPayAccounts, requireModule, requirePermission } from '@/lib/business'
import InvoiceForm from '@/components/InvoiceForm'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requireModule(id, 'purchases')
  await requirePermission(id, 'purchases', 'create')
  const supabase = await createClient()
  const { data } = await supabase
    .from('products')
    .select('id,name,unit,sale_price')
    .eq('business_id', id)
    .eq('is_active', true)
    .order('name')
  const products = ((data ?? []) as { id: string; name: string; unit: string; sale_price: number }[]).map((p) => ({
    ...p,
    sale_price: Number(p.sale_price),
  }))
  const [parties, payAccounts, branches, year] = await Promise.all([
    getParties(id),
    getPayAccounts(id),
    getBranches(id),
    getOpenYear(id),
  ])

  return (
    <div className="stack">
      <div>
        <h2>New purchase</h2>
        <p className="usage">Posts the accounting entry and updates stock in one step.</p>
      </div>
      {!year && <div className="alert alert-error">No open financial year. You cannot post right now.</div>}
      {products.length === 0 && (
        <div className="alert alert-error">Add products first under Products and stock.</div>
      )}
      <InvoiceForm kind="purchase" businessId={id} parties={parties} products={products} payAccounts={payAccounts} branches={branches} />
    </div>
  )
}
