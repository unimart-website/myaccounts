'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export default function SideNav({ id }: { id: string }) {
  const pathname = usePathname()
  const base = `/business/${id}`

  const groups = [
    { title: '', items: [{ href: base, label: 'Overview' }] },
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
    {
      title: 'Reports',
      items: [
        { href: `${base}/reports/trial-balance`, label: 'Trial balance' },
        { href: `${base}/reports/ledger`, label: 'General ledger' },
        { href: `${base}/reports/profit-loss`, label: 'Profit and loss' },
        { href: `${base}/reports/balance-sheet`, label: 'Balance sheet' },
        { href: `${base}/reports/cash-flow`, label: 'Cash flow' },
      ],
    },
  ]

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
