import type { ReactNode } from 'react'

type Branch = { id: string; name: string }

export default function ReportFilter({
  mode,
  from,
  to,
  asOf,
  branchId,
  branches,
  extra,
}: {
  mode: 'asof' | 'range'
  from?: string
  to?: string
  asOf?: string
  branchId: string
  branches: Branch[]
  extra?: ReactNode
}) {
  return (
    <form method="get" className="toolbar no-print">
      {extra}
      {mode === 'asof' ? (
        <div className="field">
          <label htmlFor="as_of">As of</label>
          <input id="as_of" type="date" name="as_of" defaultValue={asOf} required />
        </div>
      ) : (
        <>
          <div className="field">
            <label htmlFor="from">From</label>
            <input id="from" type="date" name="from" defaultValue={from} required />
          </div>
          <div className="field">
            <label htmlFor="to">To</label>
            <input id="to" type="date" name="to" defaultValue={to} required />
          </div>
        </>
      )}
      {branches.length > 1 && (
        <div className="field">
          <label htmlFor="branch">Branch</label>
          <select id="branch" name="branch" defaultValue={branchId}>
            <option value="">All branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
      )}
      <button className="btn btn-primary">Run report</button>
    </form>
  )
}
