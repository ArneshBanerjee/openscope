import type { revenueTotals } from '@openscope/core'
import { AgentName, evidenceLabels, ErrorBox, Loading, Stat } from '../components.tsx'
import { fmt, navigate, setQuery, useApi, useDays, useLive, useQuery } from '../lib.ts'
import type { BreakdownRow } from '../types.ts'

type RevenueData = ReturnType<typeof revenueTotals> & {
  sessions: number
  converted: number
  conversionLabel: string
  byAgent: BreakdownRow[]
  byIntent: BreakdownRow[]
  byPage: BreakdownRow[]
}

const Table = ({ title, rows, currency, first, agent, onRow }: { title: string; rows: BreakdownRow[]; currency: string; first: string; agent?: boolean; onRow: (r: BreakdownRow) => void }) => (
  <div className="card">
    <h2>{title}</h2>
    <table>
      <thead>
        <tr>
          <th>{first}</th>
          <th className="num">Sessions</th>
          <th className="num">Converted</th>
          <th className="num">{currency.toUpperCase()}</th>
        </tr>
      </thead>
      <tbody>
        {rows.slice(0, 12).map((r) => (
          <tr key={r.key} className="click" tabIndex={0} onClick={() => onRow(r)} onKeyDown={(e) => { if (e.key === 'Enter') onRow(r) }}>
            <td className={agent ? '' : 'small mono'} style={{ maxWidth: 260, overflowWrap: 'anywhere' }}>
              {agent ? <><AgentName name={r.label} /><div className="small muted">{evidenceLabels(r)}</div></> : r.label}
            </td>
            <td className="num">{fmt.n(r.sessions)}</td>
            <td className="num">{fmt.pct(r.conversion, 0)}</td>
            <td className="num">{fmt.money(r.revenue, currency)}</td>
          </tr>
        ))}
        {!rows.length && <tr><td colSpan={4} className="small muted">No sessions with a recorded {first.toLowerCase()}.</td></tr>}
      </tbody>
    </table>
  </div>
)

export const Revenue = () => {
  const [days] = useDays()
  const requested = useQuery().get('currency')
  const { data, error, reload } = useApi<RevenueData>(`/api/revenue?days=${days}&currency=${encodeURIComponent(requested ?? '')}`)
  useLive(undefined, reload)
  if (error) return <ErrorBox error={error} />
  if (!data) return <Loading />
  const code = data.currency.toUpperCase()
  return (
    <>
      {data.byCurrency.length > 1 && (
        <section className="card" style={{ marginBottom: 16 }}>
          <h2>Revenue by currency</h2>
          <div className="row-flex">
            {data.byCurrency.map((row) => (
              <button key={row.currency} type="button" aria-pressed={row.currency === data.currency}
                className={`btn${row.currency === data.currency ? ' primary' : ''}`}
                onClick={() => setQuery({ currency: row.currency })}>
                {row.currency.toUpperCase()} · {fmt.money(row.total, row.currency)}
              </button>
            ))}
          </div>
          <p className="small muted" style={{ margin: '10px 0 0' }}>
            Amounts and paying sessions use the selected currency. Conversion includes all sessions. Other reports use {data.primary.toUpperCase()} only.
          </p>
        </section>
      )}
      <div className="grid g4">
        <Stat label="Revenue from agents" value={fmt.money(data.total, data.currency)} sub={`${code} · ${days} days`} />
        <Stat label="Paying sessions" value={fmt.n(data.paying)} sub={`of ${fmt.n(data.sessions)} sessions · ${code}`} />
        <Stat label="Conversion" value={fmt.pct(data.sessions ? data.converted / data.sessions : 0)} sub={`${fmt.n(data.converted)} reached ${data.conversionLabel}`} />
        <Stat label="Per paying session" value={data.paying ? fmt.money(data.perPaying, data.currency) : '—'} sub={code} />
      </div>
      <div className="section">
        <Table title="By agent" rows={data.byAgent} currency={data.currency} first="Agent" agent onRow={(r) => navigate(`/sessions?agent=${encodeURIComponent(r.key)}`)} />
      </div>
      <div className="grid g2 section">
        <Table title="By intent" rows={data.byIntent} currency={data.currency} first="Intent" onRow={(r) => navigate(`/sessions?intent=${encodeURIComponent(r.key)}`)} />
        <Table title="By landing page" rows={data.byPage} currency={data.currency} first="Page" onRow={(r) => navigate(`/sessions?landing=${encodeURIComponent(r.key)}`)} />
      </div>
    </>
  )
}
