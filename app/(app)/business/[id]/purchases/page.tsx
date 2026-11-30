import { requireModule } from '@/lib/business'
import InvoiceList from '@/components/InvoiceList'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requireModule(id, 'purchases')
  return <InvoiceList kind="purchase" businessId={id} />
}
