'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { can, type Access } from '@/lib/permissions'

type Item = { href: string; label: string }

export default function SideNav({ id, modules, access }: { id: string; modules: string[]; access: Access }) {
  const pathname = usePathname()
  const base = `/business/${id}`
  const has = (code: string) => modules.includes(code)
  const allow = (resource: string, action = 'view') => can(access, resource, action)

  const daily: Item[] = []
  if (has('quick_entry') && allow('vouchers', 'create')) daily.push({ href: `${base}/quick-entry`, label: 'Income and expenses' })
  if (has('gin') && allow('purchases')) daily.push({ href: `${base}/gin`, label: 'Kanda and production' })
  if (has('gin') && allow('reports')) daily.push({ href: `${base}/gin/reports`, label: 'Ginning reports' })
  if (has('sales') && allow('sales')) daily.push({ href: `${base}/sales`, label: 'Sales' })
  if (has('purchases') && allow('purchases')) daily.push({ href: `${base}/purchases`, label: 'Purchases' })
  if (has('parties') && allow('parties')) daily.push({ href: `${base}/parties`, label: 'Customers and suppliers' })
  if (has('inventory') && allow('inventory')) daily.push({ href: `${base}/inventory`, label: 'Products and stock' })

  const accounting: Item[] = []
  if (allow('accounts')) accounting.push({ href: `${base}/accounts`, label: 'Chart of accounts' })
  if (allow('vouchers')) accounting.push({ href: `${base}/vouchers`, label: 'Vouchers' })
  if (allow('vouchers', 'create')) accounting.push({ href: `${base}/vouchers/new`, label: 'New voucher' })
  if (allow('banking')) accounting.push({ href: `${base}/bank-reconciliation`, label: 'Bank reconciliation' })
  if (allow('financial_years')) accounting.push({ href: `${base}/financial-years`, label: 'Financial years' })

  const reports: Item[] = []
  if (allow('reports')) {
    reports.push(
      { href: `${base}/reports/trial-balance`, label: 'Trial balance' },
      { href: `${base}/reports/ledger`, label: 'General ledger' },
      { href: `${base}/reports/profit-loss`, label: 'Profit and loss' },
      { href: `${base}/reports/balance-sheet`, label: 'Balance sheet' },
      { href: `${base}/reports/cash-flow`, label: 'Cash flow' }
    )
  }
  if (has('parties') && allow('parties')) reports.push({ href: `${base}/reports/receivables-payables`, label: 'Receivables and payables' })

  const manage: Item[] = []
  if (allow('team')) {
    manage.push({ href: `${base}/team`, label: 'Team' }, { href: `${base}/team/roles`, label: 'Roles and permissions' })
  }
  if (allow('branches')) manage.push({ href: `${base}/branches`, label: 'Branches' })
  if (allow('audit')) manage.push({ href: `${base}/activity`, label: 'Activity log' })

  const groups: { title: string; items: Item[] }[] = [{ title: '', items: [{ href: base, label: 'Overview' }] }]
  if (daily.length) groups.push({ title: 'Daily work', items: daily })
  if (accounting.length) groups.push({ title: 'Accounting', items: accounting })
  if (reports.length) groups.push({ title: 'Reports', items: reports })
  if (manage.length) groups.push({ title: 'Manage', items: manage })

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
