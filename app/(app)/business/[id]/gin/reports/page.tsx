import { createClient } from '@/lib/supabase/server'
import { requireModule, requirePermission } from '@/lib/business'
import PrintButton from '@/components/PrintButton'

type Row = (string | number)[]
const n = (v: number) => v.toLocaleString('en-PK', { maximumFractionDigits: 2 })
const add = (rows: any[], f: (r: any) => number) => rows.reduce((t, r) => t + f(r), 0)

function group(rows: any[], key: (r: any) => string, vals: ((r: any) => number)[]): Row[] {
  const map = new Map<string, number[]>()
  for (const r of rows) {
    const k = key(r)
    const old = map.get(k) ?? [0, ...vals.map(() => 0)]
    map.set(k, [old[0] + 1, ...vals.map((f, i) => old[i + 1] + f(r))])
  }
  return [...map].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, ...v.map(n)])
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: Row[] }) {
  return (
    <div className="card" style={{ overflowX: 'auto' }}>
      <h3>{title}</h3>
      {rows.length === 0 ? <p>No entries in these dates.</p> : (
        <table>
          <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table>
      )}
    </div>
  )
}

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string; to?: string }>
}) {
  const { id } = await params
  await requireModule(id, 'gin')
  await requirePermission(id, 'reports', 'view')
  const q = await searchParams
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' })
  const from = q.from || today.slice(0, 8) + '01'
  const to = q.to || today

  const supabase = await createClient()
  const [w, b, s, st] = await Promise.all([
    supabase.from('gin_weighments').select('*, invoices!inner(invoice_no,invoice_date,status,total,paid,parties(name))')
      .eq('business_id', id).eq('invoices.status', 'active').gte('invoices.invoice_date', from).lte('invoices.invoice_date', to),
    supabase.from('gin_batches').select('*').eq('business_id', id).gte('batch_date', from).lte('batch_date', to),
    supabase.from('invoice_lines').select('qty,line_total,unit_cost, products(name), invoices!inner(invoice_date,invoice_type,status,parties(name))')
      .eq('business_id', id).eq('invoices.invoice_type', 'sale').eq('invoices.status', 'active')
      .gte('invoices.invoice_date', from).lte('invoices.invoice_date', to),
    supabase.rpc('stock_report', { p_business: id }),
  ])
  const failed = w.error || b.error || s.error || st.error
  const slips: any[] = w.data ?? []
  const batches: any[] = b.data ?? []
  const gin = ['Phutti', 'Rui (Lint)', 'Binola', 'Waste']
  const sales: any[] = (s.data ?? []).filter((r: any) => gin.includes(r.products.name))
  const buy = [(r: any) => r.net_kg, (r: any) => r.net_kg / 40, (r: any) => Number(r.invoices.total)]
  const buyHead = ['Slips', 'Net kg', 'Maund', 'Amount']
  const sold = [(r: any) => Number(r.qty), (r: any) => Number(r.line_total), (r: any) => Number(r.line_total) - r.qty * r.unit_cost]
  const used = add(batches, (r) => r.used_kg)
  const pct = (kg: number) => (used ? n((kg / used) * 100) + '%' : '-')
  const out = [['Rui (Lint)', 'lint_kg'], ['Binola', 'seed_kg'], ['Waste', 'waste_kg']].map(([name, k]) => [name, add(batches, (r) => r[k])] as const)

  return (
    <div className="stack">
      <h2>Ginning reports: {from} to {to}</h2>
      <form className="card no-print" method="get">
        <label>From <input type="date" name="from" defaultValue={from} /></label>{' '}
        <label>To <input type="date" name="to" defaultValue={to} /></label>{' '}
        <button className="btn btn-primary">Show</button> <PrintButton />
      </form>
      {failed && <div className="alert alert-error">Some report data could not be loaded: {failed.message}</div>}
      {[w.data, b.data, s.data].some((d) => (d?.length ?? 0) >= 1000) && (
        <div className="alert alert-error">Too many entries. Totals may be incomplete, so choose a shorter date range.</div>
      )}
      <Table title="Daily kanda" head={['Date', ...buyHead]} rows={group(slips, (r) => r.invoices.invoice_date, buy)} />
      <Table title="Supplier wise phutti purchase" head={['Supplier', ...buyHead]} rows={group(slips, (r) => r.invoices.parties?.name ?? 'Cash', buy)} />
      <Table title="Vehicle wise" head={['Vehicle', ...buyHead]} rows={group(slips, (r) => r.vehicle_no || 'Not entered', buy)} />
      <Table title="Weighment register" head={['No', 'Date', 'Supplier', 'Vehicle', 'Gross', 'Tare', 'Katoti', 'Net kg', 'Rate', 'Amount', 'Paid at purchase']}
        rows={[...slips].sort((x, y) => x.invoices.invoice_no - y.invoices.invoice_no).map((r) => [r.invoices.invoice_no, r.invoices.invoice_date, r.invoices.parties?.name ?? 'Cash', r.vehicle_no ?? '', r.gross_kg, r.tare_kg, r.cut_kg, r.net_kg, n(Number(r.rate)), n(Number(r.invoices.total)), n(Number(r.invoices.paid))])} />
      <Table title="Production yield" head={['Item', 'Kg', 'Share of phutti used']}
        rows={used ? [['Phutti used', n(used), '100%'], ...out.map(([name, kg]) => [name, n(kg), pct(kg)]), ['Weight loss', n(used - add([...out], (o) => o[1])), pct(used - add([...out], (o) => o[1]))]] : []} />
      <Table title="Daily production" head={['Date', 'Batches', 'Phutti kg', 'Rui kg', 'Binola kg', 'Waste kg', 'Phutti cost']}
        rows={group(batches, (r) => r.batch_date, [(r) => r.used_kg, (r) => r.lint_kg, (r) => r.seed_kg, (r) => r.waste_kg, (r) => Number(r.cost)])} />
      <Table title="Item wise sale and gross profit" head={['Item', 'Lines', 'Maund', 'Sale amount', 'Gross profit']} rows={group(sales, (r) => r.products.name, sold)} />
      <Table title="Customer wise sale" head={['Customer', 'Lines', 'Maund', 'Sale amount', 'Gross profit']} rows={group(sales, (r) => r.invoices.parties?.name ?? 'Cash', sold)} />
      <Table title="Current stock (all branches, as of now)" head={['Item', 'Maund', 'Kg', 'Value']}
        rows={(st.data ?? []).filter((r: any) => gin.includes(r.sr_name)).map((r: any) => [r.sr_name, n(Number(r.sr_qty)), n(r.sr_qty * 40), n(Number(r.sr_value))])} />
    </div>
  )
}
