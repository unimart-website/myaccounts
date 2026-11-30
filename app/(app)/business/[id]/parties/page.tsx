import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireModule } from '@/lib/business'
import { formatMoney, todayISO } from '@/lib/format'
import { PartyActiveToggle, PartyForm } from '@/components/PartyTools'

type Party = {
  id: string
  party_type: string
  name: string
  phone: string | null
  email: string | null
  address: string | null
  is_active: boolean
}

export default async function PartiesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requireModule(id, 'parties')
  const supabase = await createClient()

  const { data } = await supabase
    .from('parties')
    .select('id,party_type,name,phone,email,address,is_active')
    .eq('business_id', id)
    .order('name')
  const parties = (data ?? []) as Party[]

  const { data: bal } = await supabase.rpc('party_balances', { p_business: id, p_as_of: todayISO() })
  const balances = new Map<string, number>(
    ((bal ?? []) as { pb_party_id: string; pb_balance: number }[]).map((b) => [b.pb_party_id, Number(b.pb_balance)])
  )

  return (
    <div className="stack">
      <div>
        <h2>Customers and suppliers</h2>
        <p className="usage">A positive balance means they owe you. A negative balance means you owe them.</p>
      </div>

      {parties.length === 0 ? (
        <div className="empty"><p className="hint" style={{ marginBottom: 0 }}>No parties yet. Add your first one below.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Name</th><th>Type</th><th>Phone</th><th className="num">Balance</th><th>Status</th><th className="no-print"></th></tr>
            </thead>
            <tbody>
              {parties.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/business/${id}/parties/${p.id}`}>{p.name}</Link></td>
                  <td style={{ textTransform: 'capitalize' }}>{p.party_type}</td>
                  <td className="muted">{p.phone ?? ''}</td>
                  <td className="num">{formatMoney(balances.get(p.id) ?? 0)}</td>
                  <td>
                    <span className={`status ${p.is_active ? 'status-posted' : 'status-off'}`}>
                      {p.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="no-print"><PartyActiveToggle party={p} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PartyForm businessId={id} />
    </div>
  )
}
