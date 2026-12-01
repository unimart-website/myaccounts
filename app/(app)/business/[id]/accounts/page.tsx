import { createClient } from '@/lib/supabase/server'
import { ACCOUNT_TYPE_LABELS } from '@/lib/accounting'
import { AccountForm, AccountToggle } from '@/components/AccountTools'
import { requirePermission } from '@/lib/business'

type Account = {
  id: string
  code: string
  name: string
  type: string
  group_id: string
  is_active: boolean
  is_system: boolean
  is_cash: boolean
  is_bank: boolean
}

export default async function AccountsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission(id, 'accounts', 'view')
  const supabase = await createClient()

  const { data: groupsData } = await supabase
    .from('account_groups')
    .select('id,code,name,type')
    .eq('business_id', id)
    .order('code')
  const { data: accountsData } = await supabase
    .from('accounts')
    .select('id,code,name,type,group_id,is_active,is_system,is_cash,is_bank')
    .eq('business_id', id)
    .order('code')

  const groups = (groupsData ?? []) as { id: string; code: string; name: string; type: string }[]
  const accounts = (accountsData ?? []) as Account[]

  return (
    <div className="stack">
      <h2>Chart of accounts</h2>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Account</th>
              <th>Type</th>
              <th>Status</th>
              <th className="no-print"></th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <GroupRows key={g.id} group={g} accounts={accounts.filter((a) => a.group_id === g.id)} />
            ))}
          </tbody>
        </table>
      </div>
      <AccountForm businessId={id} groups={groups} />
    </div>
  )
}

function GroupRows({
  group,
  accounts,
}: {
  group: { id: string; code: string; name: string }
  accounts: Account[]
}) {
  return (
    <>
      <tr className="section">
        <td colSpan={5}>{group.code} {group.name}</td>
      </tr>
      {accounts.map((a) => (
        <tr key={a.id}>
          <td>{a.code}</td>
          <td>
            {a.name}
            {a.is_cash && <span className="badge" style={{ marginLeft: 8 }}>Cash</span>}
            {a.is_bank && <span className="badge" style={{ marginLeft: 8 }}>Bank</span>}
          </td>
          <td>{ACCOUNT_TYPE_LABELS[a.type] ?? a.type}</td>
          <td>
            <span className={`status ${a.is_active ? 'status-posted' : 'status-off'}`}>
              {a.is_active ? 'Active' : 'Inactive'}
            </span>
          </td>
          <td className="no-print">
            {!a.is_system && <AccountToggle accountId={a.id} name={a.name} isActive={a.is_active} />}
          </td>
        </tr>
      ))}
    </>
  )
}
