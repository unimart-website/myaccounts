import Link from 'next/link'
import { getBusiness, getOpenYear } from '@/lib/business'
import { formatDate } from '@/lib/format'

export default async function BusinessOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const business = await getBusiness(id)
  const year = await getOpenYear(id)
  const base = `/business/${id}`

  const actions = [
    { href: `${base}/vouchers/new`, title: 'Post a voucher', text: 'Record a payment, receipt, sale, purchase or journal entry.' },
    { href: `${base}/accounts`, title: 'Chart of accounts', text: 'See your accounts and add new ones.' },
    { href: `${base}/reports/trial-balance`, title: 'Trial balance', text: 'Check that debits and credits agree.' },
    { href: `${base}/reports/profit-loss`, title: 'Profit and loss', text: 'See income and expenses for a period.' },
    { href: `${base}/reports/balance-sheet`, title: 'Balance sheet', text: 'See assets, liabilities and equity.' },
    { href: `${base}/reports/ledger`, title: 'General ledger', text: 'Follow one account, line by line. Use it as a cash book or bank book.' },
  ]

  return (
    <div className="stack">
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
