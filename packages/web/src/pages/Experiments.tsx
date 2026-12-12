import { useEffect, useState } from 'react'
import { Empty, ErrorBox, Link, Loading } from '../components.tsx'
import { fmt, useApi, useDays } from '../lib.ts'
import type { Providers } from '../types.ts'
import './experiments.css'

export type Targets = { baselineUrl: string; previewUrl: string }
type Score = { total: number; passed: number; rate: number | null }
type Variant = { total: number; pending: number; failed: number; collector: Score; reported: Score; unknown: Score }
export type Experiment = Partial<Targets> & {
  id: string
  fixKey: string
  title?: string
  goalLabel?: string
  task: string
  agent: string
  agentLabel?: string
  illustrative?: boolean
  model?: string
  createdAt: number
  publishedAt?: number
  pending: number
  before: Variant
  after: Variant
  lift: number | null
  reportedLift: number | null
}

const Rate = ({ score, preview }: { score: Score; preview?: boolean }) => (
  <div className="trial-rate">
    <div>
      <b>{score.rate === null ? '—' : fmt.pct(score.rate, 0)}</b>
      <span className="small muted">{score.total ? `${score.passed} / ${score.total}` : ''}</span>
    </div>
    <div className="bar">
      <i style={{ width: fmt.pct(score.rate ?? 0), background: preview ? 'var(--accent)' : 'var(--faint)' }} />
    </div>
  </div>
)

export const ExperimentResults = ({ trial }: { trial: Experiment }) => {
  const { before, after, pending } = trial
  const failed = before.failed + after.failed
  const total = before.total + after.total
  const sources = [
    { key: 'collector', name: 'Collector', lift: trial.lift },
    { key: 'reported', name: 'Self-report', lift: trial.reportedLift },
    { key: 'unknown', name: 'Unspecified', lift: null },
  ] as const
  return (
    <div className="trial-results">
      <div className="row-flex small">
        {trial.illustrative ? <span className="chip inferred">Illustrative demo</span> : null}
        <span className={`chip ${pending ? 'accent' : failed === total ? 'bad' : 'neutral'}`}>
          {pending ? `${pending} pending` : failed === total ? 'Failed' : 'Finished'}
        </span>
        <span>{total - pending - failed} of {total} runs completed</span>
        {failed ? <span className="down">{failed} failed to run</span> : null}
      </div>
      <div className="trial-grid">
        <span>Success</span>
        <span>Baseline</span>
        <span>Preview</span>
        <span>Lift</span>
        {sources.filter(({ key }) => before[key].total || after[key].total || (key === 'collector' && pending)).map(({ key, name, lift }) => (
          <div key={key} className="trial-line">
            <span>{name}</span>
            <Rate score={before[key]} />
            <Rate score={after[key]} preview />
            <b className={lift === null || !lift ? 'muted' : lift > 0 ? 'up' : 'down'}>
              {lift === null ? '—' : `${lift > 0 ? '+' : ''}${(lift * 100).toFixed(1)} pts`}
            </b>
          </div>
        ))}
      </div>
      {before.reported.total + after.reported.total > 0 ? (
        <span className="small muted">Without collector events, success comes from the agent’s own report.</span>
      ) : null}
    </div>
  )
}

export const Experiments = () => {
  const [days] = useDays()
  const { data, reload, error } = useApi<{ experiments: Experiment[]; targets?: Targets }>(`/api/experiments?days=${days}`)
  const providers = useApi<Providers>('/api/providers')
  const [filter, setFilter] = useState('All')
  const running = data?.experiments.some((e) => e.pending > 0)
  useEffect(() => {
    if (!running) return
    const timer = setInterval(reload, 2500)
    return () => clearInterval(timer)
  }, [running, reload])
  if (error || providers.error) return <ErrorBox error={(error ?? providers.error)!} />
  if (!data || !providers.data) return <Loading />
  const ready = providers.data.agents.some((a) => a.ready)
  const trials = data.experiments.filter((e) => filter === 'All' || (filter === 'Running' ? e.pending : !e.pending))
  return (
    <div className="trials">
      <section className="card trial-intro">
        <div>
          <h2>Compare two deployments</h2>
          <p>Give the same agent the same task on your baseline and preview. Measure how often it reaches the step where sessions stopped.</p>
        </div>
        <div className="row-flex">
          <Link to="/settings#runner" className="btn">Test settings</Link>
          {ready && data.targets ? <Link to="/fixes" className="btn primary">Choose a fix →</Link> : <button className="btn primary" disabled>Choose a fix</button>}
        </div>
      </section>
      {!data.targets || !ready ? (
        <div className="card trial-setup">
          <h2>Set up a comparison</h2>
          <ol>
            <li>Deploy the original version to a test URL and deploy the proposed change to a separate preview. Use test data on both.</li>
            <li><Link to="/settings#runner">Save both URLs</Link> and install a collector on each to measure results. OpenScope runs the tests once you start them.</li>
            <li><Link to="/settings#model">Connect a model</Link>, then open a <Link to="/fixes">fix</Link> to review the task and run both variants.</li>
          </ol>
          <div className="row-flex">
            <span className={`chip ${data.targets ? 'good' : 'inferred'}`}>{data.targets ? 'URLs ready' : 'URLs needed'}</span>
            <span className={`chip ${ready ? 'good' : 'inferred'}`}>{ready ? 'Agent ready' : 'Agent needed'}</span>
          </div>
        </div>
      ) : null}
      {data.experiments.length > 0 ? (
        <div className="tabs">
          {['All', 'Running', 'Finished'].map((name) => (
            <button key={name} className={filter === name ? 'on' : ''} onClick={() => setFilter(name)}>{name}</button>
          ))}
        </div>
      ) : null}
      {trials.length === 0 ? (
        <div className="card">
          <Empty title={data.experiments.length ? 'No experiments match this filter' : 'No experiments in this period'}>
            {data.experiments.length ? <button className="btn" onClick={() => setFilter('All')}>Show all</button> :
              <>Start from a <Link to="/fixes">fix</Link> to compare success rates here, or select a wider time window.</>}
          </Empty>
        </div>
      ) : null}
      {trials.map((trial) => (
        <article className="card trial" key={trial.id}>
          <div>
            <div className="row-flex small muted">
              <span>{fmt.date(trial.createdAt)}</span>
              <span>·</span>
              <span>Runner · {trial.agentLabel ?? trial.agent}{trial.model ? ` · ${trial.model}` : ''}</span>
            </div>
            <h3><Link to={`/fixes/${encodeURIComponent(trial.fixKey)}`}>{trial.title ?? trial.fixKey} ↗</Link></h3>
            <div className="quote">“{trial.task}”</div>
            {trial.goalLabel ? <p className="small">Goal · <b>{trial.goalLabel}</b></p> : null}
            {trial.baselineUrl && trial.previewUrl ? (
              <details>
                <summary className="small">Test deployments</summary>
                <dl><dt>Baseline</dt><dd>{trial.baselineUrl}</dd><dt>Preview</dt><dd>{trial.previewUrl}</dd></dl>
              </details>
            ) : <span className="small muted">Earlier run · deployment details unavailable</span>}
            {trial.publishedAt ? (
              <Link className="small trial-impact" to={`/fixes/${encodeURIComponent(trial.fixKey)}`}>Published {fmt.day(trial.publishedAt)} · View impact →</Link>
            ) : null}
          </div>
          <ExperimentResults trial={trial} />
        </article>
      ))}
    </div>
  )
}
