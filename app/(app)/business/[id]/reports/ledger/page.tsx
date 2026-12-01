import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getBranches, getBusiness, getOpenYear, requirePermission } from '@/lib/business'
import { formatVoucherNo } from '@/lib/accounting'
import { formatDate, formatMoney, one, todayISO } from '@/lib/format'
import ReportFilter from '@/components/ReportFilter'
import PrintButton from '@/components/PrintButton'

type Row = {
  gl_date: string
  gl_voucher_id: string | null
  gl_voucher_type: string | null
  gl_voucher_no: number | null
  gl_narration: string | null
  gl_debit: number
  gl_credit: number
  gl_balance: number
}

export default async function LedgerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  await requirePermission(id, 'reports', 'view')
  const sp = await searchParams
  const year = await getOpenYear(id)
  const from = one(sp.from) || year?.start_date || todayISO()
  const to = one(sp.to) || todayISO()
  const accountId = one(sp.account)
  const branchId = one(sp.branch)

  const business = await getBusiness(id)
  const branches = await getBranches(id)
  const supabase = await createClient()

  const { data: accountsData } = await supabase
    .from('accounts')
    .select('id,code,name,is_cash,is_bank')
    .eq('business_id', id)
    .order('code')
  const accounts = (accountsData ?? []) as { id: string; code: string; name: string; is_cash: boolean; is_bank: boolean }[]
  const account = accounts.find((a) => a.id === accountId)

  let rows: Row[] = []
  let errorMessage = ''
  if (account) {
    const { data, error } = await supabase.rpc('general_ledger', {
      p_business: id,
      p_account: accountId,
      p_from: from,
      p_to: to,
      p_branch: branchId || null,
    })
    rows = (data ?? []) as Row[]
    errorMessage = error?.message ?? ''
  }

  const totalDebit = rows.reduce((s, r) => s + Number(r.gl_debit), 0)
  const totalCredit = rows.reduce((s, r) => s + Number(r.gl_credit), 0)
  const closing = rows.length ? Number(rows[rows.length - 1].gl_balance) : 0

  const accountPicker = (
    <div className="field">
      <label htmlFor="account">Account</label>
      <select id="account" name="account" defaultValue={accountId} required>
        <option value="">Select an account</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.code} {a.name}{a.is_cash ? ' (cash book)' : a.is_bank ? ' (bank book)' : ''}
          </option>
        ))}
      </select>
    </div>
  )

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="report-title">General ledger</h2>
          <p className="usage">
            {account ? `${account.code} ${account.name}, ` : ''}
            {from} to {to}. Amounts in {business?.currency}. Positive balance is debit.
          </p>
        </div>
        {account && <PrintButton />}
      </div>
      <ReportFilter mode="range" from={from} to={to} branchId={branchId} branches={branches} extra={accountPicker} />

      {errorMessage && <div className="alert alert-error">{errorMessage}</div>}

      {!account ? (
        <div className="empty"><p className="hint" style={{ marginBottom: 0 }}>Choose an account to see its ledger.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Voucher</th>
                <th>Narration</th>
                <th className="num">Debit</th>
                <th className="num">Credit</th>
                <th className="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{formatDate(r.gl_date)}</td>
                  <td>
                    {r.gl_voucher_id && r.gl_voucher_type && r.gl_voucher_no ? (
                      <Link href={`/business/${id}/vouchers/${r.gl_voucher_id}`}>
                        {formatVoucherNo(r.gl_voucher_type, r.gl_voucher_no)}
                      </Link>
                    ) : ''}
                  </td>
                  <td className="muted">{r.gl_narration ?? ''}</td>
                  <td className="num">{Number(r.gl_debit) > 0 ? formatMoney(r.gl_debit) : ''}</td>
                  <td className="num">{Number(r.gl_credit) > 0 ? formatMoney(r.gl_credit) : ''}</td>
                  <td className="num">{formatMoney(r.gl_balance)}</td>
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
      )}
    </div>
  )
}
