import { requireModule } from '@/lib/business'
import InvoiceDetail from '@/components/InvoiceDetail'

export default async function Page({ params }: { params: Promise<{ id: string; invoiceId: string }> }) {
  const { id, invoiceId } = await params
  await requireModule(id, 'sales')
  return <InvoiceDetail kind="sale" businessId={id} invoiceId={invoiceId} />
}
