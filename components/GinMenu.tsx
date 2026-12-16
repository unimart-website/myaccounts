import Link from 'next/link'
import { can, type Access } from '@/lib/permissions'

type Item = [label: string, path: string, icon: string, resource: string, action?: string]

const GROUPS: [string, string, Item[]][] = [
  ['Purchase', '#1d6b47', [['Kanda and production', 'gin', '⚖️', 'purchases'], ['Purchase bills', 'purchases', '🧾', 'purchases'], ['Parties', 'parties', '👥', 'parties']]],
  ['Sale and stock', '#1f5f99', [['New sale', 'sales/new', '🛒', 'sales', 'create'], ['Sale bills', 'sales', '📄', 'sales'], ['Stock', 'inventory', '📦', 'inventory']]],
  ['Accounts', '#8a5a0a', [['Cash and expenses', 'quick-entry', '💵', 'vouchers', 'create'], ['New voucher', 'vouchers/new', '✍️', 'vouchers', 'create'], ['Ledger', 'reports/ledger', '📒', 'reports'], ['Chart of accounts', 'accounts', '🗂️', 'accounts']]],
  ['Reports', '#6b3f8f', [['Ginning reports', 'gin/reports', '📊', 'reports'], ['Lene dene', 'reports/receivables-payables', '🤝', 'parties'], ['Trial balance', 'reports/trial-balance', '🧮', 'reports'], ['Profit and loss', 'reports/profit-loss', '📈', 'reports'], ['Balance sheet', 'reports/balance-sheet', '🏦', 'reports']]],
]

export default function GinMenu({ base, access }: { base: string; access: Access | null }) {
  return (
    <div className="stack">
      {GROUPS.map(([title, color, items]) => {
        const shown = access ? items.filter(([, , , resource, action]) => can(access, resource, action ?? 'view')) : []
        if (!shown.length) return null
        return (
          <section key={title}>
            <h2 className="gin-title" style={{ borderColor: color }}>{title}</h2>
            <div className="gin-grid">
              {shown.map(([label, path, icon]) => (
                <Link key={path} href={`${base}/${path}`} className="gin-tile" style={{ borderTopColor: color }}>
                  <span aria-hidden="true">{icon}</span>
                  {label}
                </Link>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
