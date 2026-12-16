import Link from 'next/link'
import GinMenu from '@/components/GinMenu'
import { getAccess, getBusiness, getModules, getOpenYear } from '@/lib/business'
import { can } from '@/lib/permissions'
import { formatDate, one } from '@/lib/format'

export default async function BusinessOverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  const sp = await searchParams
  const business = await getBusiness(id)
  const year = await getOpenYear(id)
  const modules = await getModules(id)
  const access = await getAccess(id)
  const base = `/business/${id}`
  const has = (code: string) => modules.includes(code)
  const allow = (resource: string, action = 'view') => can(access, resource, action)

  // Cotton Ginner ke liye software jaisa menu.
  if (has('gin')) return <GinMenu base={base} access={access} />

  const actions: { href: string; title: string; text: string }[] = []
  if (has('sales') && allow('sales', 'create')) actions.push({ href: `${base}/sales/new`, title: 'New sale', text: 'Sell products, take payment and update stock.' })
  if (has('purchases') && allow('purchases', 'create')) actions.push({ href: `${base}/purchases/new`, title: 'New purchase', text: 'Buy stock from a supplier on cash or credit.' })
  if (has('quick_entry') && allow('vouchers', 'create')) actions.push({ href: `${base}/quick-entry`, title: 'Income and expenses', text: 'Record money in, money out or a transfer in seconds.' })
  if (has('parties') && allow('parties')) actions.push({ href: `${base}/parties`, title: 'Customers and suppliers', text: 'See who owes you and who you owe.' })
  if (has('inventory') && allow('inventory')) actions.push({ href: `${base}/inventory`, title: 'Products and stock', text: 'Manage products, stock levels and valuation.' })
  if (allow('vouchers', 'create')) actions.push({ href: `${base}/vouchers/new`, title: 'Post a voucher', text: 'Record any entry between accounts.' })
  if (allow('accounts')) actions.push({ href: `${base}/accounts`, title: 'Chart of accounts', text: 'See your accounts and add new ones.' })
  if (allow('reports')) {
    actions.push(
      { href: `${base}/reports/profit-loss`, title: 'Profit and loss', text: 'See income and expenses for a period.' },
      { href: `${base}/reports/balance-sheet`, title: 'Balance sheet', text: 'See assets, liabilities and equity.' },
      { href: `${base}/reports/trial-balance`, title: 'Trial balance', text: 'Check that debits and credits agree.' }
    )
  }
  if (allow('team')) actions.push({ href: `${base}/team`, title: 'Team', text: 'Invite people and control what they can do.' })

  return (
    <div className="stack">
      {one(sp.denied) && (
        <div className="alert alert-error" role="alert">
          Your role does not include access to that page.
        </div>
      )}
      <div className="card">
        <h2>Financial year</h2>
        {year ? (
          <p>
            {year.name}: {formatDate(year.start_date)} to {formatDate(year.end_date)}.
            Starts in month {business?.fy_start_month}.
          </p>
        ) : (
          <div className="alert alert-error">
            No open financial year. You cannot post vouchers until one is open.
          </div>
        )}
      </div>
      <div className="grid">
        {actions.map((a) => (
          <Link key={a.href} href={a.href} className="card link-card">
            <h3>{a.title}</h3>
            <p className="hint" style={{ marginBottom: 0 }}>{a.text}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
