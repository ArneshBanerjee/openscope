import { useState } from 'react'
import type { ChoiceReport } from '@openscope/core'
import { ErrorBox, LabelChip, Loading } from '../components.tsx'
import { fmt, useApi, useDays } from '../lib.ts'
import './Choices.css'

const groups = { tasks: 'Task', selections: 'Selection', agents: 'Agent', months: 'Month' }
const source = ['memory', 'search', 'unknown'] as const
const outcome = ['own', 'competitor', 'diy'] as const
const labels = { memory: 'Model memory', search: 'Web search', unknown: 'Unknown', own: 'Your product', competitor: 'Competitor', diy: 'DIY' }

const Distribution = ({ row, fields }: { row: ChoiceReport['totals']; fields: typeof source | typeof outcome }) => (
  <div className="choice-distribution">
    <div className="choice-bar" aria-hidden="true">
      {fields.map((k) => <i key={k} className={k} style={{ width: fmt.pct(row.share[k], 4) }} />)}
    </div>
    <div className="choice-key">
      {fields.map((k) => (
        <span key={k} title={`${row[k]} of ${row.total} evaluations`}>
          <i className={k} />{labels[k]} <b>{fmt.pct(row.share[k], 0)}</b>
        </span>
      ))}
    </div>
  </div>
)

const snippet = `sdk.record({
  kind: 'choice',
  text: 'Set up metered billing',
  choiceSource: 'search',
  selection: 'competitor',
  product: 'ExamplePay',
  segment: 'Startup',
  userAgent: 'codex-cli/1.0'
})
await sdk.flush()`

export const Choices = () => {
  const [days] = useDays()
  const [task, setTask] = useState('')
  const [segment, setSegment] = useState('')
  const [group, setGroup] = useState<keyof typeof groups>('tasks')
  const fields = group === 'selections' ? source : [...source, ...outcome]
  const params = new URLSearchParams({ task, segment })
  const { data, error, reload, loading } = useApi<ChoiceReport>(`/api/choices?days=${days}&${params}`)
  if (error) return <ErrorBox error={error} />
  if (!data) return <Loading />
  return (
    <section className="card choices">
      <h2>Agent choices <span className="disc-unit">{fmt.n(data.totals.total)} evaluations</span></h2>
      <p className="muted small">What agents chose before visiting a site. Only choices recorded in your own evaluations count here. Visit and search filters apply to the sections above.</p>
      {data.taskOptions.length || task || segment ? (
        <div className="row-flex choice-filters">
          <select aria-label="Evaluation task" value={task} onChange={(e) => setTask(e.target.value)}>
            <option value="">All tasks</option>
            {task && !data.taskOptions.includes(task) ? <option value={task}>{task}</option> : null}
            {data.taskOptions.map((t) => <option key={t}>{t}</option>)}
          </select>
          {data.segments.length || segment ? (
            <select aria-label="Evaluation segment" value={segment} onChange={(e) => setSegment(e.target.value)}>
              <option value="">All segments</option>
              {segment && !data.segments.includes(segment) ? <option value={segment}>{segment}</option> : null}
              {data.segments.map((s) => <option key={s}>{s}</option>)}
            </select>
          ) : null}
          {task || segment ? <button className="disc-clear" onClick={() => { setTask(''); setSegment('') }}>Clear filters</button> : null}
          <span className="grow" />
          <button className="btn" disabled={loading} onClick={reload}>Refresh</button>
        </div>
      ) : null}
      {data.totals.total ? (
        <>
          <div className="choice-summary">
            <div><strong>How they decided</strong><Distribution row={data.totals} fields={source} /></div>
            <div><strong>What they chose</strong><Distribution row={data.totals} fields={outcome} /></div>
          </div>
          <div className="tabs">
            {(Object.keys(groups) as (keyof typeof groups)[]).map((key) => (
              <button key={key} className={group === key ? 'on' : ''} aria-pressed={group === key} onClick={() => setGroup(key)}>By {groups[key].toLowerCase()}</button>
            ))}
          </div>
          <div className="choice-table">
            <table>
              <thead>
                <tr>
                  <th>{groups[group]}</th>
                  <th className="num">Count</th>
                  {group === 'selections' ? <th className="num">Share of choices</th> : null}
                  {fields.map((k) => <th key={k} className="num">{labels[k]}</th>)}
                </tr>
              </thead>
              <tbody>
                {data[group].map((r) => (
                  <tr key={JSON.stringify([r.name, r.selection, r.label])}>
                    <td>
                      {group === 'tasks' ? (
                        <button className="disc-filter" title="View monthly results for this task" onClick={() => { setTask(r.name); setGroup('months') }}>{r.name} ↗</button>
                      ) : r.name}
                      {r.label ? <> <LabelChip label={r.label} /></> : null}
                      {r.selection && r.selection !== 'diy' ? <div className="muted small">{labels[r.selection]}</div> : null}
                    </td>
                    <td className="num">{fmt.n(r.total)}</td>
                    {'selectionShare' in r ? <td className="num">{fmt.pct(r.selectionShare, 1)}</td> : null}
                    {fields.map((k) => (
                      <td key={k} className="num">
                        {r[k] ? <>{fmt.pct(r.share[k], 0)}<small>{fmt.n(r[k])}</small></> : <span className="muted">0</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">
            {group === 'selections' ? 'Share of choices uses all matching evaluations. Source percentages use each selection’s count.' : 'Percentages use each row’s evaluation count.'}
            {group === 'months' ? ' Months use UTC and include only the selected dates with observations.' : null}
            {group === 'tasks' ? ' Select a task to see monthly results.' : null}
          </p>
        </>
      ) : (
        <div className="row-flex">
          <b>{task || segment ? 'No matching evaluations' : 'No choices recorded in this period'}</b>
          {!task && !segment ? <button className="btn" disabled={loading} onClick={reload}>Refresh</button> : null}
        </div>
      )}
      <details open={!data.taskOptions.length}>
        <summary>Record a choice with the SDK</summary>
        <p className="small muted">Send one event per observed decision. Use <code>memory</code>, <code>search</code> or <code>unknown</code> for the source. Set <code>selection</code> to <code>own</code>, <code>competitor</code> or <code>diy</code>. Omit the product for DIY. Supply the actual user agent when available.</p>
        <pre className="code">{snippet}</pre>
      </details>
    </section>
  )
}
