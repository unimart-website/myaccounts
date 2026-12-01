import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAccess } from '@/lib/business'
import { can } from '@/lib/permissions'
import { formatInvoiceNo } from '@/lib/accounting'
import { formatDate, formatMoney } from '@/lib/format'
import PrintButton from '@/components/PrintButton'
import VoidInvoice from '@/components/VoidInvoice'

type Line = {
  id: string
  line_no: number
  qty: number
  unit_price: number
  line_total: number
  products: { name: string; unit: string } | null
}

type Invoice = {
  id: string
  invoice_no: number
  invoice_date: string
  total: number
  paid: number
  cost_total: number
  status: string
  narration: string | null
  voucher_id: string
  parties: { name: string } | null
  branches: { name: string } | null
  invoice_lines: Line[]
}

export default async function InvoiceDetail({
  kind,
  businessId,
  invoiceId,
}: {
  kind: 'sale' | 'purchase'
  businessId: string
  invoiceId: string
}) {
  const supabase = await createClient()
  const access = await getAccess(businessId)
  const { data } = await supabase
    .from('invoices')
    .select(
      'id,invoice_no,invoice_date,total,paid,cost_total,status,narration,voucher_id,parties(name),branches(name),invoice_lines(id,line_no,qty,unit_price,line_total,products(name,unit))'
    )
    .eq('id', invoiceId)
    .eq('business_id', businessId)
    .eq('invoice_type', kind)
    .maybeSingle()
  if (!data) notFound()

  const inv = data as unknown as Invoice
  const lines = [...inv.invoice_lines].sort((a, b) => a.line_no - b.line_no)
  const due = Number(inv.total) - Number(inv.paid)
  const section = kind === 'sale' ? 'sales' : 'purchases'

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2>{formatInvoiceNo(kind, inv.invoice_no)}</h2>
          <p className="usage">
            {formatDate(inv.invoice_date)}
            {inv.parties ? `, ${inv.parties.name}` : kind === 'sale' ? ', Walk-in customer' : ''}
            {inv.branches ? `, ${inv.branches.name}` : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className={`status ${inv.status === 'active' ? 'status-posted' : 'status-reversed'}`}>
            {inv.status === 'active' ? 'Active' : 'Void'}
          </span>
          <PrintButton />
        </div>
      </div>

      {inv.narration && <p>{inv.narration}</p>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Product</th>
              <th className="num">Quantity</th>
              <th className="num">{kind === 'sale' ? 'Price' : 'Cost'}</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td>{l.products?.name}</td>
                <td className="num">{Number(l.qty)} {l.products?.unit}</td>
                <td className="num">{formatMoney(l.unit_price)}</td>
                <td className="num">{formatMoney(l.line_total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={3}>Total</td><td className="num">{formatMoney(inv.total)}</td></tr>
            <tr><td colSpan={3}>{kind === 'sale' ? 'Received' : 'Paid'}</td><td className="num">{formatMoney(inv.paid)}</td></tr>
            <tr><td colSpan={3}>Balance due</td><td className="num">{formatMoney(due)}</td></tr>
          </tfoot>
        </table>
      </div>

      {kind === 'sale' && (
        <p className="hint no-print">
          Cost of goods {formatMoney(inv.cost_total)}. Gross profit {formatMoney(Number(inv.total) - Number(inv.cost_total))}.
        </p>
      )}
      <p className="no-print">
        {can(access, 'vouchers', 'view') && (
          <>
            <Link href={`/business/${businessId}/vouchers/${inv.voucher_id}`}>View accounting voucher</Link>
            {' | '}
          </>
        )}
        <Link href={`/business/${businessId}/${section}`}>Back to {section}</Link>
      </p>

      {inv.status === 'active' && can(access, section, 'delete') && <VoidInvoice invoiceId={inv.id} />}
    </div>
  )
}
