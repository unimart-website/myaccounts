import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { can } from '@/lib/permissions'
import { formatVoucherNo, voucherLabel } from '@/lib/accounting'
import { formatDate, formatMoney } from '@/lib/format'
import ReverseVoucher from '@/components/ReverseVoucher'
import PrintButton from '@/components/PrintButton'
import { getAccess, requirePermission } from '@/lib/business'

type Entry = {
  id: string
  line_no: number
  debit: number
  credit: number
  description: string | null
  accounts: { code: string; name: string } | null
  parties: { name: string } | null
}

type Voucher = {
  id: string
  voucher_type: string
  voucher_no: number
  voucher_date: string
  narration: string | null
  status: string
  reverses_voucher_id: string | null
  reversed_by_voucher_id: string | null
  is_closing: boolean
  branches: { name: string } | null
  voucher_entries: Entry[]
}

export default async function VoucherDetailPage({
  params,
}: {
  params: Promise<{ id: string; voucherId: string }>
}) {
  const { id, voucherId } = await params
  await requirePermission(id, 'vouchers', 'view')
  const supabase = await createClient()
  const access = await getAccess(id)

  const { data } = await supabase
    .from('vouchers')
    .select(
      'id,voucher_type,voucher_no,voucher_date,narration,status,reverses_voucher_id,reversed_by_voucher_id,is_closing,branches(name),voucher_entries(id,line_no,debit,credit,description,accounts(code,name),parties(name))'
    )
    .eq('id', voucherId)
    .eq('business_id', id)
    .maybeSingle()
  if (!data) notFound()

  const v = data as unknown as Voucher
  const entries = [...v.voucher_entries].sort((a, b) => a.line_no - b.line_no)
  const totalDebit = entries.reduce((s, e) => s + Number(e.debit), 0)
  const totalCredit = entries.reduce((s, e) => s + Number(e.credit), 0)
  const canReverse = v.status === 'posted' && !v.reverses_voucher_id && !v.is_closing && can(access, 'vouchers', 'delete')

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2>{formatVoucherNo(v.voucher_type, v.voucher_no)}</h2>
          <p className="usage">
            {voucherLabel(v.voucher_type)} dated {formatDate(v.voucher_date)}
            {v.branches ? `, ${v.branches.name}` : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className={`status status-${v.status}`}>{v.status === 'posted' ? 'Posted' : 'Reversed'}</span>
          <PrintButton />
        </div>
      </div>

      {v.reversed_by_voucher_id && (
        <div className="alert alert-error">
          This voucher was reversed. <Link href={`/business/${id}/vouchers/${v.reversed_by_voucher_id}`}>View the reversal voucher</Link>.
        </div>
      )}
      {v.reverses_voucher_id && (
        <div className="alert alert-ok">
          This is a reversal. <Link href={`/business/${id}/vouchers/${v.reverses_voucher_id}`}>View the original voucher</Link>.
        </div>
      )}

      {v.narration && <p>{v.narration}</p>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Account</th>
              <th>Note</th>
              <th className="num">Debit</th>
              <th className="num">Credit</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td>
                  {e.accounts ? `${e.accounts.code} ${e.accounts.name}` : ''}
                  {e.parties && <span className="muted"> - {e.parties.name}</span>}
                </td>
                <td className="muted">{e.description ?? ''}</td>
                <td className="num">{Number(e.debit) > 0 ? formatMoney(e.debit) : ''}</td>
                <td className="num">{Number(e.credit) > 0 ? formatMoney(e.credit) : ''}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Total</td>
              <td className="num">{formatMoney(totalDebit)}</td>
              <td className="num">{formatMoney(totalCredit)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {canReverse && <ReverseVoucher businessId={id} voucherId={v.id} />}
    </div>
  )
}
