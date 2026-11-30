import { requireModule } from '@/lib/business'
import InvoiceDetail from '@/components/InvoiceDetail'

export default async function Page({ params }: { params: Promise<{ id: string; invoiceId: string }> }) {
  const { id, invoiceId } = await params
  await requireModule(id, 'purchases')
  return <InvoiceDetail kind="purchase" businessId={id} invoiceId={invoiceId} />
}
