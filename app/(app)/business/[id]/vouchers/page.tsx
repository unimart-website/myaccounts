import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { formatVoucherNo, voucherLabel } from '@/lib/accounting'
import { formatDate, formatMoney } from '@/lib/format'
import { getBusiness, requirePermission } from '@/lib/business'

type Row = {
  id: string
  voucher_type: string
  voucher_no: number
  voucher_date: string
  narration: string | null
  status: string
  voucher_entries: { debit: number }[]
}

export default async function VouchersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission(id, 'vouchers', 'view')
  const business = await getBusiness(id)
  const supabase = await createClient()

  const { data } = await supabase
    .from('vouchers')
    .select('id,voucher_type,voucher_no,voucher_date,narration,status,voucher_entries(debit)')
    .eq('business_id', id)
    .order('voucher_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(100)
  const rows = (data ?? []) as unknown as Row[]

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2>Vouchers</h2>
          <p className="usage">Latest 100 vouchers. Amounts in {business?.currency}.</p>
        </div>
        <Link href={`/business/${id}/vouchers/new`} className="btn btn-primary">New voucher</Link>
      </div>

      {rows.length === 0 ? (
        <div className="empty">
          <h2>No vouchers yet</h2>
          <p className="hint">Post your first voucher to start your books.</p>
          <Link href={`/business/${id}/vouchers/new`} className="btn btn-primary">New voucher</Link>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Voucher</th>
                <th>Date</th>
                <th>Type</th>
                <th>Narration</th>
                <th className="num">Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr key={v.id}>
                  <td><Link href={`/business/${id}/vouchers/${v.id}`}>{formatVoucherNo(v.voucher_type, v.voucher_no)}</Link></td>
                  <td>{formatDate(v.voucher_date)}</td>
                  <td>{voucherLabel(v.voucher_type)}</td>
                  <td className="muted">{v.narration ?? ''}</td>
                  <td className="num">{formatMoney(v.voucher_entries.reduce((s, e) => s + Number(e.debit), 0))}</td>
                  <td><span className={`status status-${v.status}`}>{v.status === 'posted' ? 'Posted' : 'Reversed'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
