import { createClient } from '@/lib/supabase/server'
import { formatDate, formatMoney } from '@/lib/format'
import PaymentSubmitForm from '@/components/PaymentSubmitForm'

type Plan = {
  id: string
  code: string
  name: string
  monthly_price: number
  yearly_price: number
  max_businesses: number | null
  max_branches: number | null
  max_users: number | null
  monthly_entry_limit: number | null
  storage_mb: number | null
}

type Payment = {
  id: string
  created_at: string
  amount: number
  status: string
  verification_notes: string | null
  plans: { name: string } | null
}

const lim = (v: number | null) => (v === null ? 'Unlimited' : String(v))

export default async function SubscriptionPage() {
  const supabase = await createClient()
  const [subRes, plansRes, bankRes, payRes] = await Promise.all([
    supabase.rpc('my_subscription'),
    supabase
      .from('plans')
      .select('id,code,name,monthly_price,yearly_price,max_businesses,max_branches,max_users,monthly_entry_limit,storage_mb')
      .eq('is_active', true)
      .order('sort_order'),
    supabase.from('system_settings').select('value').eq('key', 'bank_details').maybeSingle(),
    supabase
      .from('payment_requests')
      .select('id,created_at,amount,status,verification_notes,plans(name)')
      .order('created_at', { ascending: false })
      .limit(20),
  ])

  const sub = subRes.data as {
    plan: Plan
    start: string | null
    expiry: string | null
    usage: { businesses: number; branches: number; users: number }
  } | null
  const plans = (plansRes.data ?? []) as Plan[]
  const paid = plans.filter((p) => p.code !== 'free')
  const bank = (bankRes.data?.value ?? {}) as Record<string, string>
  const payments = (payRes.data ?? []) as unknown as Payment[]

  return (
    <div className="stack">
      <div>
        <h1>Subscription</h1>
        <p className="usage">Your plan, your limits, and how to upgrade.</p>
      </div>

      {sub && (
        <div className="card">
          <h2>Current plan: {sub.plan.name}</h2>
          <p className="usage">
            {sub.expiry ? `Valid until ${formatDate(sub.expiry)}.` : sub.plan.code === 'free' ? 'The Free plan does not expire.' : 'No expiry date.'}
          </p>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Limit</th><th className="num">Used</th><th className="num">Allowed</th></tr></thead>
              <tbody>
                <tr><td>Businesses</td><td className="num">{sub.usage.businesses}</td><td className="num">{lim(sub.plan.max_businesses)}</td></tr>
                <tr><td>Branches</td><td className="num">{sub.usage.branches}</td><td className="num">{lim(sub.plan.max_branches)}</td></tr>
                <tr><td>Team members</td><td className="num">{sub.usage.users}</td><td className="num">{lim(sub.plan.max_users)}</td></tr>
                <tr><td>Entries per month</td><td className="num">-</td><td className="num">{lim(sub.plan.monthly_entry_limit)}</td></tr>
                <tr><td>Storage (MB)</td><td className="num">-</td><td className="num">{lim(sub.plan.storage_mb)}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div>
        <h2>Plans</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Plan</th><th className="num">Monthly</th><th className="num">Yearly</th><th className="num">Businesses</th><th className="num">Branches</th><th className="num">Team</th><th className="num">Entries / month</th></tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td className="num">{formatMoney(p.monthly_price)}</td>
                  <td className="num">{formatMoney(p.yearly_price)}</td>
                  <td className="num">{lim(p.max_businesses)}</td>
                  <td className="num">{lim(p.max_branches)}</td>
                  <td className="num">{lim(p.max_users)}</td>
                  <td className="num">{lim(p.monthly_entry_limit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>How to pay</h2>
        {bank.bank_name || bank.account_number ? (
          <>
            <p>Transfer the plan amount to this bank account, then submit your payment slip below.</p>
            <div className="table-wrap">
              <table className="table">
                <tbody>
                  {bank.bank_name && <tr><td>Bank</td><td>{bank.bank_name}</td></tr>}
                  {bank.account_title && <tr><td>Account title</td><td>{bank.account_title}</td></tr>}
                  {bank.account_number && <tr><td>Account number</td><td>{bank.account_number}</td></tr>}
                  {bank.iban && <tr><td>IBAN</td><td>{bank.iban}</td></tr>}
                </tbody>
              </table>
            </div>
            {bank.instructions && <p className="hint" style={{ marginTop: 12, marginBottom: 0 }}>{bank.instructions}</p>}
          </>
        ) : (
          <p className="hint" style={{ marginBottom: 0 }}>Bank details have not been added yet. Please contact support.</p>
        )}
      </div>

      {paid.length > 0 && <PaymentSubmitForm plans={paid} />}

      {payments.length > 0 && (
        <div>
          <h2>Your payments</h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Plan</th><th className="num">Amount</th><th>Status</th><th>Note</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td>{formatDate(p.created_at.slice(0, 10))}</td>
                    <td>{p.plans?.name}</td>
                    <td className="num">{formatMoney(p.amount)}</td>
                    <td>
                      <span className={`status ${p.status === 'verified' ? 'status-posted' : p.status === 'rejected' ? 'status-reversed' : 'status-off'}`}
                        style={{ textTransform: 'capitalize' }}>{p.status}</span>
                    </td>
                    <td className="muted">{p.verification_notes ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
