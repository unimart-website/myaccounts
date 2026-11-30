import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getBranches, getOpenYear, getPayAccounts, requireModule } from '@/lib/business'
import { formatVoucherNo } from '@/lib/accounting'
import { formatDate, formatMoney, one, todayISO } from '@/lib/format'
import ReportFilter from '@/components/ReportFilter'
import PrintButton from '@/components/PrintButton'
import { PaymentForm } from '@/components/PartyTools'

type Row = {
  pt_date: string
  pt_voucher_id: string | null
  pt_voucher_type: string | null
  pt_voucher_no: number | null
  pt_narration: string | null
  pt_debit: number
  pt_credit: number
  pt_balance: number
}

export default async function PartyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; partyId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id, partyId } = await params
  await requireModule(id, 'parties')
  const sp = await searchParams
  const year = await getOpenYear(id)
  const from = one(sp.from) || year?.start_date || todayISO()
  const to = one(sp.to) || todayISO()

  const supabase = await createClient()
  const { data: party } = await supabase
    .from('parties')
    .select('id,name,party_type,phone,email,address,is_active')
    .eq('id', partyId)
    .eq('business_id', id)
    .maybeSingle()
  if (!party) notFound()

  const [ledger, accounts] = await Promise.all([
    supabase.rpc('party_ledger', { p_business: id, p_party: partyId, p_from: from, p_to: to }),
    getPayAccounts(id),
  ])
  const rows = (ledger.data ?? []) as Row[]
  const closing = rows.length ? Number(rows[rows.length - 1].pt_balance) : 0
  const totalDebit = rows.reduce((s, r) => s + Number(r.pt_debit), 0)
  const totalCredit = rows.reduce((s, r) => s + Number(r.pt_credit), 0)
  await getBranches(id)

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="report-title">{party.name}</h2>
          <p className="usage" style={{ textTransform: 'capitalize' }}>
            {party.party_type}{party.phone ? `, ${party.phone}` : ''}{party.is_active ? '' : ', inactive'}
          </p>
        </div>
        <PrintButton />
      </div>

      <div className="card">
        <p className="hint" style={{ marginBottom: 4 }}>Balance on {to}</p>
        <h2 style={{ marginBottom: 0 }}>
          {formatMoney(Math.abs(closing))} {closing > 0 ? 'owed to you' : closing < 0 ? 'you owe' : ''}
        </h2>
      </div>

      <ReportFilter mode="range" from={from} to={to} branchId="" branches={[]} />
      {ledger.error && <div className="alert alert-error">{ledger.error.message}</div>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Date</th><th>Voucher</th><th>Narration</th>
              <th className="num">Debit</th><th className="num">Credit</th><th className="num">Balance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{formatDate(r.pt_date)}</td>
                <td>
                  {r.pt_voucher_id && r.pt_voucher_type && r.pt_voucher_no ? (
                    <Link href={`/business/${id}/vouchers/${r.pt_voucher_id}`}>
                      {formatVoucherNo(r.pt_voucher_type, r.pt_voucher_no)}
                    </Link>
                  ) : ''}
                </td>
                <td className="muted">{r.pt_narration ?? ''}</td>
                <td className="num">{Number(r.pt_debit) > 0 ? formatMoney(r.pt_debit) : ''}</td>
                <td className="num">{Number(r.pt_credit) > 0 ? formatMoney(r.pt_credit) : ''}</td>
                <td className="num">{formatMoney(r.pt_balance)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3}>Totals and closing balance</td>
              <td className="num">{formatMoney(totalDebit)}</td>
              <td className="num">{formatMoney(totalCredit)}</td>
              <td className="num">{formatMoney(closing)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {party.is_active && (
        <PaymentForm businessId={id} partyId={partyId} partyType={party.party_type} accounts={accounts} />
      )}
    </div>
  )
}
