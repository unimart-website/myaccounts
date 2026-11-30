import { createClient } from '@/lib/supabase/server'
import { getBranches, getBusiness, requireModule } from '@/lib/business'
import { formatMoney } from '@/lib/format'
import { AdjustStockForm, ProductActiveToggle, ProductForm } from '@/components/ProductTools'

type Row = {
  sr_product_id: string
  sr_sku: string | null
  sr_name: string
  sr_unit: string
  sr_qty: number
  sr_avg_cost: number
  sr_value: number
  sr_reorder_level: number
  sr_sale_price: number
  sr_active: boolean
}

export default async function InventoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requireModule(id, 'inventory')
  const business = await getBusiness(id)
  const branches = await getBranches(id)
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('stock_report', { p_business: id })
  const rows = (data ?? []) as Row[]
  const totalValue = rows.reduce((s, r) => s + Number(r.sr_value), 0)

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2>Products and stock</h2>
          <p className="usage">
            Stock value {formatMoney(totalValue)} {business?.currency}, valued at moving average cost.
          </p>
        </div>
      </div>
      {error && <div className="alert alert-error">{error.message}</div>}

      {rows.length === 0 ? (
        <div className="empty"><p className="hint" style={{ marginBottom: 0 }}>No products yet. Add your first product below.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Product</th><th>Code</th>
                <th className="num">In stock</th><th className="num">Avg cost</th><th className="num">Value</th>
                <th className="num">Sale price</th><th>Status</th><th className="no-print"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const low = r.sr_active && Number(r.sr_reorder_level) > 0 && Number(r.sr_qty) <= Number(r.sr_reorder_level)
                return (
                  <tr key={r.sr_product_id}>
                    <td>{r.sr_name}</td>
                    <td className="muted">{r.sr_sku ?? ''}</td>
                    <td className="num">
                      {Number(r.sr_qty)} {r.sr_unit}
                      {low && <span className="status status-reversed" style={{ marginLeft: 8 }}>Low</span>}
                    </td>
                    <td className="num">{formatMoney(r.sr_avg_cost)}</td>
                    <td className="num">{formatMoney(r.sr_value)}</td>
                    <td className="num">{formatMoney(r.sr_sale_price)}</td>
                    <td>
                      <span className={`status ${r.sr_active ? 'status-posted' : 'status-off'}`}>
                        {r.sr_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="no-print">
                      <ProductActiveToggle
                        product={{
                          id: r.sr_product_id,
                          name: r.sr_name,
                          unit: r.sr_unit,
                          sale_price: Number(r.sr_sale_price),
                          reorder_level: Number(r.sr_reorder_level),
                          is_active: r.sr_active,
                        }}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr><td colSpan={4}>Total stock value</td><td className="num">{formatMoney(totalValue)}</td><td colSpan={3}></td></tr>
            </tfoot>
          </table>
        </div>
      )}

      <ProductForm businessId={id} />
      <AdjustStockForm
        businessId={id}
        products={rows.filter((r) => r.sr_active).map((r) => ({ id: r.sr_product_id, name: r.sr_name, unit: r.sr_unit }))}
        branches={branches}
      />
    </div>
  )
}
