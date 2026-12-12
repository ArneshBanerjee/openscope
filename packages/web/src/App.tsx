import { useEffect, useState, type ReactNode } from 'react'
import { Link, Toasts } from './components.tsx'
import { api, ApiError, connectLive, session, useApi, useDays, useLiveState, useLocation, useRange } from './lib.ts'
import { Discovery } from './pages/Discovery.tsx'
import { Experiments } from './pages/Experiments.tsx'
import { Agents } from './pages/Agents.tsx'
import { Arrivals } from './pages/Arrivals.tsx'
import { FixDetail, Fixes } from './pages/Fixes.tsx'
import { Intents } from './pages/Intents.tsx'
import { Overview } from './pages/Overview.tsx'
import { Revenue } from './pages/Revenue.tsx'
import { Session, Sessions } from './pages/Sessions.tsx'
import { Settings } from './pages/Settings.tsx'
import { Setup } from './pages/Setup.tsx'
import type { Me } from './types.ts'

const NAV = [
  { to: '/', label: 'Overview', icon: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z' },
  { to: '/arrivals', label: 'Arrivals', icon: 'M2 12h5l3-8 4 16 3-8h5' },
  { to: '/sessions', label: 'Sessions', icon: 'M5 5h11a3.5 3.5 0 0 1 0 7H8a3.5 3.5 0 0 0 0 7h11 M16 16l3 3-3 3' },
  { to: '/discovery', label: 'Discovery', icon: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M16 8l-2 6-6 2 2-6z' },
  { to: '/agents', label: 'Agents', icon: 'M5 7h14a2 2 0 0 1 2 2v9H3V9a2 2 0 0 1 2-2ZM12 3v4M8 11v3M16 11v3' },
  { to: '/intents', label: 'Intents', icon: 'M4 4h16v13H9l-5 4z M8 9h8M8 12h4' },
  { to: '/revenue', label: 'Revenue', icon: 'M3 20h18M6 16v-4m6 4V8m6 8V4' },
  { to: '/fixes', label: 'Fixes', icon: 'M21 4l-5 5-2-2 4-5a6 6 0 0 0-8 7l-7 8a2.8 2.8 0 1 0 4 4l8-8a6 6 0 0 0 6-9z' },
  { to: '/experiments', label: 'Experiments', icon: 'M8 3h8M10 3v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M8 14h8' },
  { to: '/setup', label: 'Setup', icon: 'M8 7l-5 5 5 5m8-10 5 5-5 5M14 4l-4 16' },
  { to: '/settings', label: 'Settings', icon: 'M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z' },
]

const route = (path: string): { title: string; crumb?: string; node: ReactNode } => {
  const [, first, second] = path.split('?')[0]!.split('/')
  switch (first) {
    case '':
    case undefined:
      return { title: 'Overview', node: <Overview /> }
    case 'arrivals':
      return { title: 'Arrivals', node: <Arrivals /> }
    case 'discovery':
      return { title: 'Discovery', node: <Discovery /> }
    case 'experiments':
      return { title: 'Experiments', node: <Experiments /> }
    case 'agents':
      return { title: 'Agents', node: <Agents /> }
    case 'sessions':
    case 'journeys':
      return second ? { title: 'Sessions', crumb: 'One session', node: <Session id={decodeURIComponent(second)} /> } : { title: 'Sessions', node: <Sessions /> }
    case 'intents':
      return { title: 'Intents', node: <Intents /> }
    case 'revenue':
      return { title: 'Revenue', node: <Revenue /> }
    case 'fixes':
      return second ? { title: 'Fixes', crumb: 'One fix', node: <FixDetail fixKey={decodeURIComponent(second)} /> } : { title: 'Fixes', node: <Fixes /> }
    case 'setup':
      return { title: 'Setup', node: <Setup /> }
    case 'settings':
      return { title: 'Settings', node: <Settings /> }
    default:
      return { title: 'Not found', node: <div className="empty">No such page.</div> }
  }
}

const SignIn = ({ onDone }: { onDone: () => void }) => {
  const [token, setToken] = useState('')
  const [error, setError] = useState<string>()
  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '100%' }}>
      <form
        className="card stack"
        style={{ width: 360 }}
        onSubmit={async (e) => {
          e.preventDefault()
          session.setToken(token)
          try {
            await api('/api/me')
            onDone()
          } catch {
            session.setToken(undefined)
            setError('That token was not accepted.')
          }
        }}
      >
        <div className="brand">
          <img src="/favicon.svg" alt="" /> OpenScope
        </div>
        <label className="field">
          Admin token
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoFocus />
        </label>
        <span className="muted small">The value of OPENSCOPE_ADMIN_TOKEN on your server.</span>
        {error ? <span className="down small">{error}</span> : null}
        <button className="btn primary" type="submit">
          Open dashboard
        </button>
      </form>
    </div>
  )
}

export const App = () => {
  const location = useLocation()
  const [days, setDays] = useDays()
  const [range, setRange, custom] = useRange()
  const [picking, setPicking] = useState(false)
  const day = (ts: number) => new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const iso = (ts: number) => new Date(ts - new Date(ts).getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  const live = useLiveState()
  const [authed, setAuthed] = useState(0)
  const me = useApi<Me>('/api/me', [authed])
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('openscope.sidebar') === 'collapsed'
    } catch {
      return false
    }
  })
  const [mobileMenu, setMobileMenu] = useState(false)
  useEffect(() => { setMobileMenu(false) }, [location])
  const [demoBusy, setDemoBusy] = useState(false)
  const demo = me.data?.workspaces.find((w) => w.name === 'Ledgerly (demo)')
  const inDemo = !!demo && me.data?.workspaceId === demo.id
  const toggleDemo = async () => {
    setDemoBusy(true)
    try {
      const target = inDemo ? me.data!.workspaces.find((w) => w.id !== demo!.id) : (demo ?? (await api<{ id: string }>('/api/demo', { method: 'POST' })))
      if (target) {
        session.setWorkspace(target.id)
        window.location.href = '/'
      }
    } finally {
      setDemoBusy(false)
    }
  }
  const toggleSidebar = () => {
    if (window.matchMedia('(max-width: 760px)').matches) {
      setMobileMenu((v) => !v)
      return
    }
    setCollapsed((c) => {
      try {
        localStorage.setItem('openscope.sidebar', c ? 'open' : 'collapsed')
      } catch {
        // Not remembered, which is fine.
      }
      return !c
    })
  }
  useEffect(() => {
    if (me.data) {
      session.setWorkspace(me.data.workspaceId)
      connectLive()
    }
  }, [me.data])
  if (me.error instanceof ApiError && me.error.status === 401) return <SignIn onDone={() => setAuthed((n) => n + 1)} />
  const { title, crumb, node } = route(location)
  const path = location.split('?')[0]!
  return (
    <div className={`shell ${collapsed ? 'collapsed' : ''} ${mobileMenu ? 'menu-open' : ''}`}>
      {mobileMenu && <button className="menu-shade" aria-label="Close menu" onClick={() => setMobileMenu(false)} />}
      <aside className="side">
        <div className="brand">
          <img src="/favicon.svg" alt="" /> OpenScope
        </div>
        <nav className="nav" aria-label="Dashboard">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} className={(n.to === '/' ? path === '/' : path.startsWith(n.to)) ? 'active' : ''}>
              <svg width="17" height="17" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={n.icon} /></svg>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="spacer" />
        {me.data && me.data.workspaces.length > 1 ? (
          <label className="field">
            Workspace
            <select
              value={me.data.workspaceId}
              onChange={(e) => {
                session.setWorkspace(e.target.value)
                location.includes('/sessions/') || location.includes('/fixes/') ? (window.location.href = '/') : window.location.reload()
              }}
            >
              {me.data.workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="row-flex small" style={{ padding: '4px 8px', cursor: 'pointer' }} title="Look around with a month of sample traffic">
          <input type="checkbox" checked={inDemo} disabled={demoBusy} onChange={() => void toggleDemo()} />
          <span className="muted">{demoBusy ? 'Loading demo…' : 'Demo'}</span>
        </label>
        <a className="faint small" href="https://github.com/ArneshBanerjee/openscope" target="_blank" rel="noreferrer" style={{ padding: '4px 8px' }}>
          {me.data?.version ? `v${me.data.version} · ` : ''}open source · MIT
        </a>
      </aside>
      <div className="main">
        <header className="top">
          <button className="btn" aria-label="Toggle navigation" title={collapsed ? 'Show the sidebar' : 'Hide the sidebar'} onClick={toggleSidebar} style={{ padding: '4px 8px' }}>
            ☰
          </button>
          <h1>
            {title}
            {crumb ? <span className="crumb"> / {crumb}</span> : null}
          </h1>
          <div className="grow" />
          <span className="live" title={live === 'on' ? 'Receiving arrivals live' : 'Live updates are not connected'}>
            <span className={`dot ${live === 'on' ? 'on' : ''}`} /> {live === 'on' ? 'Live' : 'Offline'}
          </span>
          <span className="muted small window-date" title="The time window">
            {day(range.from)} – {day(range.to)}
          </span>
          {picking ? (
            <span className="row-flex date-picker">
              <input type="date" aria-label="From" defaultValue={iso(range.from)} max={iso(Date.now())} id="range-from" />
              <input type="date" aria-label="To" defaultValue={iso(range.to)} max={iso(Date.now())} id="range-to" />
              <button
                className="btn"
                onClick={() => {
                  // Dates are the person's own days, so read them in local time. The end date counts in full.
                  const local = (id: string) => new Date(`${(document.getElementById(id) as HTMLInputElement).value}T00:00`).getTime()
                  const from = local('range-from')
                  const to = local('range-to') + 86_399_999
                  if (from > 0 && to > from) setRange({ from, to: Math.min(to, Date.now()) })
                  setPicking(false)
                }}
              >
                Apply
              </button>
            </span>
          ) : null}
          <div className="seg" role="group" aria-label="Time window">
            {[1, 7, 30, 90].map((d) => (
              <button key={d} className={!custom && days === d ? 'on' : ''} onClick={() => setDays(d)}>
                {d === 1 ? '24h' : `${d}d`}
              </button>
            ))}
            <button className={custom ? 'on' : ''} onClick={() => setPicking((p) => !p)}>
              Custom
            </button>
          </div>
        </header>
        <Toasts />
        <main className="page" key={path}>{me.error && !(me.error instanceof ApiError && me.error.status === 401) ? <div className="banner warn">Cannot reach the OpenScope server: {me.error.message}</div> : node}</main>
      </div>
    </div>
  )
}
