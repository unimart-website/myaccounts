import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/admin'
import { formatDate, one } from '@/lib/format'

type Row = {
  ac_user_id: string
  ac_name: string
  ac_email: string
  ac_status: string
  ac_plan: string
  ac_expiry: string | null
  ac_businesses: number
  ac_last_login: string | null
  ac_created: string
  ac_total: number
}

const FILTERS = [
  { key: 'all', label: 'All accounts' },
  { key: 'paid', label: 'Paid' },
  { key: 'free', label: 'Free' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'banned', label: 'Banned' },
]
const PAGE = 50

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdmin('accounts', 'view')
  const sp = await searchParams
  const filter = FILTERS.some((f) => f.key === one(sp.filter)) ? one(sp.filter) : 'all'
  const q = one(sp.q)
  const page = Math.max(1, parseInt(one(sp.page)) || 1)

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('admin_accounts', {
    p_filter: filter,
    p_search: q || null,
    p_limit: PAGE,
    p_offset: (page - 1) * PAGE,
  })
  const rows = (data ?? []) as Row[]
  const total = rows.length ? Number(rows[0].ac_total) : 0
  const pages = Math.max(1, Math.ceil(total / PAGE))
  const href = (f: string, p = 1) => `/admin/accounts?filter=${f}${q ? `&q=${encodeURIComponent(q)}` : ''}${p > 1 ? `&page=${p}` : ''}`

  return (
    <div className="stack">
      <div>
        <h1>Accounts</h1>
        <p className="usage">{total} account{total === 1 ? '' : 's'} in this view.</p>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {FILTERS.map((f) => (
          <Link key={f.key} href={href(f.key)} className={f.key === filter ? 'btn btn-primary' : 'btn'}>{f.label}</Link>
        ))}
      </div>

      <form method="get" className="toolbar">
        <input type="hidden" name="filter" value={filter} />
        <div className="field">
          <label htmlFor="q">Search name or email</label>
          <input id="q" name="q" defaultValue={q} />
        </div>
        <button className="btn">Search</button>
      </form>

      {error && <div className="alert alert-error">{error.message}</div>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Customer</th><th>Plan</th><th>Expires</th><th className="num">Businesses</th><th>Status</th><th>Last login</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="muted">No accounts found.</td></tr>}
            {rows.map((r) => (
              <tr key={r.ac_user_id}>
                <td>
                  <Link href={`/admin/accounts/${r.ac_user_id}`}>{r.ac_name || r.ac_email}</Link>
                  <div className="muted">{r.ac_email}</div>
                </td>
                <td>{r.ac_plan}</td>
                <td>{r.ac_expiry ? formatDate(r.ac_expiry) : ''}</td>
                <td className="num">{r.ac_businesses}</td>
                <td>
                  <span className={`status ${r.ac_status === 'active' ? 'status-posted' : 'status-reversed'}`} style={{ textTransform: 'capitalize' }}>
                    {r.ac_status}
                  </span>
                </td>
                <td className="muted">{r.ac_last_login ? formatDate(r.ac_last_login.slice(0, 10)) : 'Never'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {page > 1 && <Link className="btn" href={href(filter, page - 1)}>Previous</Link>}
          <span className="hint" style={{ marginBottom: 0 }}>Page {page} of {pages}</span>
          {page < pages && <Link className="btn" href={href(filter, page + 1)}>Next</Link>}
        </div>
      )}
    </div>
  )
}
