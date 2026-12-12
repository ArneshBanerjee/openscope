import { useEffect } from 'react'
import type { DiscoveryReport } from '@openscope/core'
import { AgentName, Empty, ErrorBox, LabelChip, Link, Loading, Stat } from '../components.tsx'
import { fmt, setQuery, useApi, useDays, useLive, useQuery } from '../lib.ts'
import { Choices } from './Choices.tsx'
import './Discovery.css'

const SIZE = 12
const journey = (id: string) => `/sessions/${encodeURIComponent(id)}`

const SearchRow = ({ row }: { row: DiscoveryReport['searches'][number] }) => (
  <article className="disc-search">
    <div>
      <Link to={journey(row.sessionId)} className="disc-query">{row.query}</Link>
      <div className="row-flex small muted">
        <span>{row.kind}</span>
        <span>·</span>
        {row.live ? <span className="live"><i className="dot on" />Live</span> : <time title={new Date(row.ts).toLocaleString()}>{fmt.ago(row.ts)}</time>}
      </div>
      <div className="row-flex small disc-agent">
        <AgentName name={row.agent.name} />
        <LabelChip label={row.agent.label} />
      </div>
    </div>
    <div className="disc-results">
      {!row.results ? <span className="muted small">Results untracked</span> : row.results.length === 0 ? <strong className="down small">No results</strong> : null}
      {row.results?.map((r) => (
        <div key={r.path} className="disc-result">
          <span className={`disc-state ${r.state}`}>{r.state}</span>
          <code>{r.path}</code>
        </div>
      ))}
      {row.nextPages.map((p) => <div className="disc-result" key={p}><span className="disc-state">Also read</span><code>{p}</code></div>)}
    </div>
    <Link to={journey(row.sessionId)} className="disc-link">Session ↗</Link>
  </article>
)

const SessionLink = ({ id }: { id: string }) => (
  <Link to={journey(id)} className="disc-link">Latest ↗</Link>
)

export const Discovery = () => {
  const [days] = useDays()
  const params = useQuery()
  const source = params.get('source') ?? ''
  const page = params.get('page') ?? ''
  const q = params.get('q') ?? ''
  const outcome = params.get('outcome') ?? ''
  const offset = Math.max(0, Number(params.get('offset')) || 0)
  const filters = new URLSearchParams({ source, page, q, outcome, offset: String(offset), limit: String(SIZE) })
  const { data, error, reload, loading } = useApi<DiscoveryReport>(`/api/discovery?days=${days}&${filters}`)
  useLive(undefined, reload)
  const pending = data && (data.totals.pending > 0 || data.searches.some((row) => row.live))
  useEffect(() => {
    if (!pending) return
    const timer = setInterval(reload, 30_000)
    return () => clearInterval(timer)
  }, [pending, reload])
  useEffect(() => {
    if (!loading && data && offset && offset >= data.matching) setQuery({ offset: undefined })
  }, [data, loading, offset])
  if (error) return <ErrorBox error={error} />
  if (!data) return <Loading />
  if (!data.allSessions) return (
    <div className="discovery grid">
      <div className="card"><Empty title="No agent visits in this period">
        <p>Connect your docs or send search events to see how agents find pages.</p>
        <Link to="/setup" className="btn">Set up collection</Link>
      </Empty></div>
      <Choices />
    </div>
  )
  const { totals: t } = data
  const filter = (patch: Record<string, string | undefined>) => setQuery({ ...patch, offset: undefined })
  return (
    <div className="discovery grid">
      {source || page ? (
        <div className="row-flex small">
          <span className="muted">Showing sessions matching</span>
          {source && <button className="btn" onClick={() => filter({ source: undefined })}>{source} ×</button>}
          {page && <button className="btn mono" onClick={() => filter({ page: undefined })}>{page} ×</button>}
          <button className="disc-clear" onClick={() => filter({ source: undefined, page: undefined })}>Clear filters</button>
        </div>
      ) : null}
      <div className="grid g4">
        <Stat label="Sessions" value={fmt.n(t.sessions)} sub={`${fmt.n(t.searching)} used search`} />
        <Stat label="Searches" value={fmt.n(t.searches)} sub={`${fmt.n(t.empty)} returned no results`} />
        <Stat label="Results opened" value={fmt.n(t.opened)} sub={`${fmt.n(t.missing)} returned 404`} />
        <Stat label="Results skipped" value={fmt.n(t.skipped)} sub={`${fmt.n(t.pending)} still pending`} />
      </div>

      <div className="grid g2">
        <section className="card">
          <h2>How agents found you <span className="disc-unit">All sessions</span></h2>
          <div className="disc-scroll">
            <div className="disc-source disc-head"><span>Source</span><span>Sessions</span><span>Converted</span><span /></div>
            {data.sources.map((r) => (
              <div className="disc-source" key={r.via}>
                <button className="disc-filter" aria-pressed={r.via === source} onClick={() => filter({ source: r.via === source ? undefined : r.via, page: undefined })}>
                  <span>{r.via}</span>
                  {r.detail && !r.detail.startsWith('/') && <span className="disc-evidence">Latest · {r.detail}</span>}
                  <span className="bar"><i style={{ width: fmt.pct(r.sessions / data.allSessions, 1) }} /></span>
                </button>
                <span>{fmt.n(r.sessions)}</span>
                <span>{fmt.pct(r.converted / r.sessions, 0)}</span>
                <SessionLink id={r.sessionId} />
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <h2>Pages visited <span className="disc-unit">Sessions by path</span></h2>
          <div className="disc-scroll">
            <div className="disc-source disc-head"><span>Page</span><span>First visit</span><span>Opened</span><span /></div>
            {data.pages.map((p) => (
              <div className="disc-source" key={p.path}>
                <button className="disc-filter mono" aria-pressed={p.path === page} onClick={() => filter({ page: p.path === page ? undefined : p.path })}>
                  {p.path}
                </button>
                <span>{fmt.n(p.landed)}</span>
                <span>{fmt.n(p.opened)}</span>
                <SessionLink id={p.sessionId} />
              </div>
            ))}
            {!data.pages.length && <p className="small muted">No page requests from this source.</p>}
          </div>
        </section>
      </div>

      <section className="card">
        <h2>Missing pages and redirects <span className="disc-unit">{fmt.n(t.notFound)} sessions hit a 404</span></h2>
        {data.gaps.length ? (
          <>
            <p className="small muted">{fmt.n(t.guided)} of {fmt.n(t.redirected)} redirected sessions opened the suggested page. A redirect counts as guided only after the agent loads its destination.</p>
            <div className="disc-scroll">
              <div className="disc-gap disc-head"><span>Requested → destination</span><span>404</span><span>Redirected</span><span>Guided</span><span /></div>
              {data.gaps.map((g) => (
                <div className="disc-gap" key={g.path}>
                  <button className="disc-filter mono" aria-pressed={g.path === page} onClick={() => filter({ page: g.path === page ? undefined : g.path })}>
                    {g.path}{g.target && <span className="muted"> → {g.target}</span>}
                  </button>
                  <span className={g.missing ? 'down' : ''}>{fmt.n(g.missing)}</span>
                  <span>{fmt.n(g.redirected)}</span>
                  <span className={g.guided ? 'up' : ''}>{fmt.n(g.guided)}</span>
                  <SessionLink id={g.sessionId} />
                </div>
              ))}
            </div>
          </>
        ) : <p className="muted small">No missing pages or published redirects in these sessions.</p>}
      </section>

      <section className="card">
        <h2>What agents searched for <span className="disc-unit">{fmt.n(data.matching)} searches</span></h2>
        <div className="disc-controls">
          <form className="row-flex" onSubmit={(e) => {
            e.preventDefault()
            filter({ q: String(new FormData(e.currentTarget).get('term') ?? '').trim() })
          }}>
            <input key={q} type="text" name="term" defaultValue={q} placeholder="Find a query" aria-label="Search queries" />
            <button className="btn" type="submit">Search</button>
            {q && <button type="button" className="disc-clear" onClick={() => filter({ q: undefined })}>Clear</button>}
          </form>
          <select aria-label="Result outcome" value={outcome} onChange={(e) => filter({ outcome: e.target.value })}>
            <option value="">All outcomes</option>
            <option value="opened">Opened a result</option>
            <option value="skipped">Skipped a result</option>
            <option value="missing">Result returned 404</option>
            <option value="failed">Result failed</option>
            <option value="empty">No results</option>
            <option value="untracked">Results untracked</option>
            <option value="pending">Still pending</option>
            <option value="unknown">Unknown outcome</option>
          </select>
        </div>
        <p className="muted small">Skipped means a returned path had no recorded visit before the next search or session end. {fmt.n(t.untracked)} searches had no recorded result list.{t.unknown > 0 && ' Unknown outcomes lack a response, a session link or enough observation time.'}</p>
        {!data.matching ? <Empty title={t.searches ? 'No searches match those filters' : 'No searches in these sessions'} /> : null}
        {data.searches.map((r) => <SearchRow key={r.id} row={r} />)}
        {data.matching > SIZE && <div className="between disc-pager">
          <button className="btn" disabled={!offset} onClick={() => setQuery({ offset: String(Math.max(0, offset - SIZE)) })}>Previous</button>
          <span className="small muted">{fmt.n(offset + 1)}–{fmt.n(offset + data.searches.length)} of {fmt.n(data.matching)}</span>
          <button className="btn" disabled={offset + SIZE >= data.matching} onClick={() => setQuery({ offset: String(offset + SIZE) })}>Next</button>
        </div>}
      </section>
      <Choices />
    </div>
  )
}
