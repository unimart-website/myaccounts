import { createClient } from '@/lib/supabase/server'
import { formatDate, formatMoney, one } from '@/lib/format'
import BankReconForm, { type ReconEntry } from '@/components/BankReconForm'
import { requirePermission } from '@/lib/business'

type Row = {
  bu_entry_id: string
  bu_date: string
  bu_voucher_type: string
  bu_voucher_no: number
  bu_narration: string | null
  bu_debit: number
  bu_credit: number
}

export default async function BankReconciliationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  await requirePermission(id, 'banking', 'view')
  const sp = await searchParams
  const supabase = await createClient()

  const { data: accData } = await supabase
    .from('accounts')
    .select('id,code,name')
    .eq('business_id', id)
    .eq('is_bank', true)
    .order('code')
  const banks = (accData ?? []) as { id: string; code: string; name: string }[]

  const accountId = one(sp.account) || (banks.length === 1 ? banks[0].id : '')
  const account = banks.find((b) => b.id === accountId)

  let entries: ReconEntry[] = []
  let reconciledBalance = 0
  let history: { id: string; statement_date: string; statement_balance: number; entries_count: number }[] = []

  if (account) {
    const [unrec, bal, hist] = await Promise.all([
      supabase.rpc('bank_unreconciled', { p_business: id, p_account: accountId }),
      supabase.rpc('bank_reconciled_balance', { p_business: id, p_account: accountId }),
      supabase
        .from('bank_reconciliations')
        .select('id,statement_date,statement_balance,entries_count')
        .eq('business_id', id)
        .eq('account_id', accountId)
        .order('statement_date', { ascending: false })
        .limit(10),
    ])
    entries = ((unrec.data ?? []) as Row[]).map((r) => ({
      id: r.bu_entry_id,
      date: r.bu_date,
      voucherType: r.bu_voucher_type,
      voucherNo: r.bu_voucher_no,
      narration: r.bu_narration,
      debit: Number(r.bu_debit),
      credit: Number(r.bu_credit),
    }))
    reconciledBalance = Number(bal.data ?? 0)
    history = (hist.data ?? []) as typeof history
  }

  return (
    <div className="stack">
      <div>
        <h2>Bank reconciliation</h2>
        <p className="usage">Match your books with the bank statement.</p>
      </div>

      {banks.length === 0 ? (
        <div className="empty">
          <h2>No bank account</h2>
          <p className="hint">Mark an account as a bank account to reconcile it. The default Bank Account is created for every business.</p>
        </div>
      ) : (
        <>
          <form method="get" className="toolbar no-print">
            <div className="field">
              <label htmlFor="account">Bank account</label>
              <select id="account" name="account" defaultValue={accountId}>
                <option value="">Select a bank account</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>{b.code} {b.name}</option>
                ))}
              </select>
            </div>
            <button className="btn">Open</button>
          </form>

          {account && (
            <>
              <BankReconForm
                key={accountId}
                businessId={id}
                accountId={accountId}
                reconciledBalance={reconciledBalance}
                entries={entries}
              />
              {history.length > 0 && (
                <div>
                  <h3>Past reconciliations</h3>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr><th>Statement date</th><th className="num">Statement balance</th><th className="num">Entries</th></tr>
                      </thead>
                      <tbody>
                        {history.map((h) => (
                          <tr key={h.id}>
                            <td>{formatDate(h.statement_date)}</td>
                            <td className="num">{formatMoney(h.statement_balance)}</td>
                            <td className="num">{h.entries_count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
          {!account && <p className="hint">Choose a bank account above to start.</p>}
        </>
      )}
    </div>
  )
}
