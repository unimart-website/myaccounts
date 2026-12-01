import { createClient } from '@/lib/supabase/server'
import { formatDate } from '@/lib/format'
import { can } from '@/lib/permissions'
import { CloseYearButton, CreateYearForm } from '@/components/FinancialYearTools'
import { getAccess, requirePermission } from '@/lib/business'

type Year = { id: string; name: string; start_date: string; end_date: string; status: string }

export default async function FinancialYearsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission(id, 'financial_years', 'view')
  const access = await getAccess(id)
  const supabase = await createClient()
  const { data } = await supabase
    .from('financial_years')
    .select('id,name,start_date,end_date,status')
    .eq('business_id', id)
    .order('start_date', { ascending: false })
  const years = (data ?? []) as Year[]
  const oldestOpen = [...years].filter((y) => y.status === 'open').sort((a, b) => a.start_date.localeCompare(b.start_date))[0]

  return (
    <div className="stack">
      <div>
        <h2>Financial years</h2>
        <p className="usage">Close a year when its books are final. Years must be closed in order, oldest first.</p>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Year</th><th>From</th><th>To</th><th>Status</th><th className="no-print"></th></tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.id}>
                <td>{y.name}</td>
                <td>{formatDate(y.start_date)}</td>
                <td>{formatDate(y.end_date)}</td>
                <td>
                  <span className={`status ${y.status === 'open' ? 'status-posted' : 'status-off'}`}>
                    {y.status === 'open' ? 'Open' : 'Closed'}
                  </span>
                </td>
                <td className="no-print">
                  {oldestOpen?.id === y.id && can(access, 'financial_years', 'approve') && (
                    <CloseYearButton businessId={id} yearId={y.id} yearName={y.name} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {can(access, 'financial_years', 'create') && <CreateYearForm businessId={id} />}
    </div>
  )
}
