'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

type Item = { href: string; label: string }

export default function SideNav({ id, modules }: { id: string; modules: string[] }) {
  const pathname = usePathname()
  const base = `/business/${id}`
  const has = (code: string) => modules.includes(code)

  const daily: Item[] = []
  if (has('quick_entry')) daily.push({ href: `${base}/quick-entry`, label: 'Income and expenses' })
  if (has('sales')) daily.push({ href: `${base}/sales`, label: 'Sales' })
  if (has('purchases')) daily.push({ href: `${base}/purchases`, label: 'Purchases' })
  if (has('parties')) daily.push({ href: `${base}/parties`, label: 'Customers and suppliers' })
  if (has('inventory')) daily.push({ href: `${base}/inventory`, label: 'Products and stock' })

  const reports: Item[] = [
    { href: `${base}/reports/trial-balance`, label: 'Trial balance' },
    { href: `${base}/reports/ledger`, label: 'General ledger' },
    { href: `${base}/reports/profit-loss`, label: 'Profit and loss' },
    { href: `${base}/reports/balance-sheet`, label: 'Balance sheet' },
    { href: `${base}/reports/cash-flow`, label: 'Cash flow' },
  ]
  if (has('parties')) reports.push({ href: `${base}/reports/receivables-payables`, label: 'Receivables and payables' })

  const groups: { title: string; items: Item[] }[] = [
    { title: '', items: [{ href: base, label: 'Overview' }] },
  ]
  if (daily.length) groups.push({ title: 'Daily work', items: daily })
  groups.push(
    {
      title: 'Accounting',
      items: [
        { href: `${base}/accounts`, label: 'Chart of accounts' },
        { href: `${base}/vouchers`, label: 'Vouchers' },
        { href: `${base}/vouchers/new`, label: 'New voucher' },
        { href: `${base}/bank-reconciliation`, label: 'Bank reconciliation' },
        { href: `${base}/financial-years`, label: 'Financial years' },
      ],
    },
    { title: 'Reports', items: reports }
  )

  // Sab se lamba matching href active hota hai.
  const all = groups.flatMap((g) => g.items.map((i) => i.href))
  const active = all
    .filter((href) => pathname === href || pathname.startsWith(href + '/'))
    .sort((a, b) => b.length - a.length)[0]

  return (
    <nav className="sidenav" aria-label="Business navigation">
      {groups.map((g, idx) => (
        <div key={idx} style={{ display: 'contents' }}>
          {g.title && <div className="group-title">{g.title}</div>}
          {g.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={item.href === active ? 'active' : undefined}
              aria-current={item.href === active ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  )
}
