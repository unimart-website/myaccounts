import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getBranches, getOpenYear, requireModule } from '@/lib/business'
import QuickEntryForm from '@/components/QuickEntryForm'

export default async function QuickEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requireModule(id, 'quick_entry')
  const supabase = await createClient()
  const { data } = await supabase
    .from('accounts')
    .select('id,code,name,type,is_cash,is_bank')
    .eq('business_id', id)
    .eq('is_active', true)
    .order('code')
  const accounts = (data ?? []) as { id: string; code: string; name: string; type: string; is_cash: boolean; is_bank: boolean }[]
  const branches = await getBranches(id)
  const year = await getOpenYear(id)

  return (
    <div className="stack">
      <div>
        <h2>Income and expenses</h2>
        <p className="usage">
          Record everyday money movements. Each entry becomes a proper voucher in your books.
          Need something else? <Link href={`/business/${id}/vouchers/new`}>Post a full voucher</Link>.
        </p>
      </div>
      {!year && <div className="alert alert-error">No open financial year. You cannot post right now.</div>}
      <QuickEntryForm
        businessId={id}
        moneyAccounts={accounts.filter((a) => a.is_cash || a.is_bank)}
        incomeAccounts={accounts.filter((a) => a.type === 'income')}
        expenseAccounts={accounts.filter((a) => a.type === 'expense')}
        branches={branches}
      />
    </div>
  )
}
