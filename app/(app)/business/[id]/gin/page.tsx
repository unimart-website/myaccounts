import { createClient } from '@/lib/supabase/server'
import { getBranches, getParties, getPayAccounts, requireModule } from '@/lib/business'
import GinForms from '@/components/GinForms'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requireModule(id, 'gin')
  const supabase = await createClient()
  const [parties, accounts, branches, w, b] = await Promise.all([
    getParties(id), getPayAccounts(id), getBranches(id),
    supabase.from('gin_weighments').select('*, invoices(invoice_no,invoice_date,status,total)').eq('business_id', id),
    supabase.from('gin_batches').select('*').eq('business_id', id).order('batch_date', { ascending: false }).limit(50),
  ])
  const slips = [...(w.data ?? [])].sort((x, y) => y.invoices.invoice_no - x.invoices.invoice_no).slice(0, 50)

  return (
    <div className="stack">
      <h2>Kanda and production</h2>
      <GinForms businessId={id} parties={parties.filter((p) => p.party_type !== 'customer')} accounts={accounts} branches={branches} />
      <div className="card" style={{ overflowX: 'auto' }}>
        <h3>Weighment slips</h3>
        <table><thead><tr><th>No</th><th>Date</th><th>Vehicle</th><th>Gross</th><th>Tare</th><th>Katoti</th><th>Net kg</th><th>Rate</th><th>Total</th><th>Status</th></tr></thead>
          <tbody>{slips.map((s) => <tr key={s.invoice_id}><td>{s.invoices.invoice_no}</td><td>{s.invoices.invoice_date}</td><td>{s.vehicle_no}</td><td>{s.gross_kg}</td><td>{s.tare_kg}</td><td>{s.cut_kg}</td><td>{s.net_kg}</td><td>{s.rate}</td><td>{s.invoices.total}</td><td>{s.invoices.status}</td></tr>)}</tbody></table>
      </div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <h3>Production batches</h3>
        <table><thead><tr><th>Date</th><th>Phutti kg</th><th>Rui</th><th>Binola</th><th>Waste</th><th>Cost</th></tr></thead>
          <tbody>{(b.data ?? []).map((x) => <tr key={x.id}><td>{x.batch_date}</td><td>{x.used_kg}</td><td>{x.lint_kg}</td><td>{x.seed_kg}</td><td>{x.waste_kg}</td><td>{x.cost}</td></tr>)}</tbody></table>
      </div>
    </div>
  )
}
