import type { StoredEvent } from './events.ts'
import { searchText, type Session } from './journey.ts'
import { LIVE_WINDOW_MS } from './metrics.ts'
import { looksLikeApi } from './paths.ts'
import { isDownload } from './steps.ts'

export type DiscoveryOptions = {
  source?: string | undefined
  page?: string | undefined
  query?: string | undefined
  outcome?: string | undefined
  conversionStep?: string
  /** A historical window can cut off visits before the agent has finished. */
  windowEnd?: number
  offset?: number
  limit?: number
}

type ResultState = 'opened' | 'missing' | 'failed' | 'skipped' | 'pending' | 'unknown'
type Result = { path: string; state: ResultState }

type Search = {
  id: string
  sessionId: string
  ts: number
  agent: Pick<Session['agent'], 'name' | 'label'>
  query: string
  kind: 'Docs finder' | 'Docs search' | 'Search page'
  results?: Result[]
  nextPages: string[]
  live: boolean
}

type Source = { via: string; sessions: number; converted: number; sessionId: string; detail?: string }
type Page = { path: string; opened: number; landed: number; missing: number; redirected: number; guided: number; sessionId: string }
type Gap = { path: string; target?: string; missing: number; redirected: number; guided: number; sessionId: string }

const pageKey = (path: string) => path.split(/[?#]/)[0]!.replace(/\/+$/, '') || '/'
const isPage = (e: StoredEvent) => e.kind === 'request' && (e.method ?? 'GET').toUpperCase() === 'GET' &&
  !!e.path && !looksLikeApi(e.path, e.host) && !isDownload(e.path) && !searchText(e)
const opened = (e: StoredEvent) => e.ok !== false && e.status !== undefined && ((e.status >= 200 && e.status < 300) || e.status === 304)

/**
 * Attribute a read to the most recent search only. Without a recorded result list, the next
 * pages are still useful evidence, but we cannot infer which recommendations were skipped.
 */
const searchesOf = (s: Session, now: number, windowEnd: number): Search[] => {
  const rows: Search[] = []
  const results = new Map<string, Result>()
  let current: Search | undefined
  for (const e of s.events) {
    const query = searchText(e)?.trim()
    if (query) {
      results.clear()
      const live = now - s.endedAt <= LIVE_WINDOW_MS
      const truncated = !live && windowEnd - s.endedAt <= LIVE_WINDOW_MS
      const traceable = e.sessionHint || e.ipHash || e.accountId
      const unread = !traceable || truncated ? 'unknown' : live ? 'pending' : 'skipped'
      for (const path of e.resultPaths ?? []) {
        const key = pageKey(path)
        results.set(key, { path: key, state: unread })
      }
      current = {
        id: e.id, sessionId: s.id, ts: e.ts, agent: { name: s.agent.name, label: s.agent.label }, query,
        kind: e.kind === 'intent' ? 'Docs finder' : e.kind === 'search' ? 'Docs search' : 'Search page',
        ...(e.resultPaths ? { results: [...results.values()] } : {}),
        nextPages: [], live,
      }
      rows.push(current)
      continue
    }
    if (!current || e.kind !== 'request' || !e.path || (e.method ?? 'GET').toUpperCase() !== 'GET') continue
    const path = pageKey(e.path)
    const result = results.get(path)
    if (result && result.state !== 'opened') {
      result.state = opened(e) ? 'opened' : e.status === 404 ? 'missing' : (e.status ?? 0) >= 400 ? 'failed' : 'unknown'
    }
    if (!result && isPage(e) && opened(e) && current.nextPages.length < 5 && !current.nextPages.includes(path)) current.nextPages.push(path)
  }
  return rows
}

const matches = (row: Search, outcome?: string) => {
  if (outcome === 'untracked') return !row.results
  if (outcome === 'empty') return row.results?.length === 0
  return !outcome || row.results?.some((r) => r.state === outcome)
}

/** Page counts are unique sessions. Result counts are per search and distinct returned path. */
export const discoveryReport = (sessions: readonly Session[], asOf: number, options: DiscoveryOptions = {}) => {
  const sources = new Map<string, Source>()
  const pages = new Map<string, Page>()
  const gaps = new Map<string, Gap>()
  const searches: Search[] = []
  const totals = {
    sessions: 0, searching: 0, searches: 0, untracked: 0, empty: 0, opened: 0, skipped: 0,
    missing: 0, pending: 0, unknown: 0, failed: 0, redirected: 0, guided: 0, notFound: 0,
  }
  const needle = options.query?.trim().toLowerCase()
  for (const s of sessions) {
    const { via, detail } = s.discovery
    const source = sources.get(via) ?? { via, sessions: 0, converted: 0, sessionId: s.id, ...(detail ? { detail } : {}) }
    source.sessions++
    if ((options.conversionStep ?? 'first_payment') in s.reached) source.converted++
    sources.set(via, source)
    if (options.source && via !== options.source) continue

    const read = new Set<string>()
    const missing = new Set<string>()
    const redirected = new Map<string, string>()
    const guided = new Set<string>()
    const visited = new Set<string>()
    // A 3xx alone proves the redirect was served. Only a later successful read of its target
    // establishes that the agent reached the page.
    for (let i = s.events.length - 1; i >= 0; i--) {
      const e = s.events[i]!
      if (!isPage(e)) continue
      const path = pageKey(e.path!)
      visited.add(path)
      if (opened(e)) read.add(path)
      else if (e.status === 404) missing.add(path)
      else if (e.redirectPath && e.status && e.status >= 300 && e.status < 400) {
        const target = pageKey(e.redirectPath)
        redirected.set(path, target)
        if (read.has(target)) guided.add(path)
      }
    }
    const first = s.landingPath && pageKey(s.landingPath)
    for (const path of visited) {
      const page = pages.get(path) ?? { path, opened: 0, missing: 0, landed: 0, redirected: 0, guided: 0, sessionId: s.id }
      if (first === path) page.landed++
      if (read.has(path)) page.opened++
      if (missing.has(path)) page.missing++
      if (redirected.has(path)) page.redirected++
      if (guided.has(path)) page.guided++
      pages.set(path, page)
    }
    if (options.page && !visited.has(options.page)) continue
    totals.sessions++
    if (missing.size) totals.notFound++
    if (redirected.size) totals.redirected++
    if (guided.size) totals.guided++
    for (const path of new Set([...missing, ...redirected.keys()])) {
      const gap: Gap = gaps.get(path) ?? { path, missing: 0, redirected: 0, guided: 0, sessionId: s.id }
      if (missing.has(path)) gap.missing++
      if (redirected.has(path)) gap.redirected++
      if (guided.has(path)) gap.guided++
      const target = redirected.get(path)
      if (target && !gap.target) gap.target = target
      gaps.set(path, gap)
    }

    const rows = searchesOf(s, asOf, options.windowEnd ?? asOf)
    if (rows.length) totals.searching++
    for (const r of rows) {
      totals.searches++
      if (!r.results) totals.untracked++
      else if (!r.results.length) totals.empty++
      else for (const result of r.results) totals[result.state]++
      if (needle && !r.query.toLowerCase().includes(needle)) continue
      if (matches(r, options.outcome)) searches.push(r)
    }
  }
  const offset = Math.max(0, Math.floor(options.offset ?? 0))
  const limit = Math.min(100, Math.max(1, Math.floor(options.limit ?? 12)))
  return {
    totals, allSessions: sessions.length,
    sources: [...sources.values()].sort((a, b) => b.sessions - a.sessions),
    pages: [...pages.values()].sort((a, b) => b.landed - a.landed || b.opened - a.opened),
    gaps: [...gaps.values()].sort((a, b) => b.missing - a.missing || b.redirected - a.redirected),
    matching: searches.length,
    searches: searches.sort((a, b) => b.ts - a.ts).slice(offset, offset + limit),
  }
}

export type DiscoveryReport = ReturnType<typeof discoveryReport>
