import { expect, test } from 'vitest'
import { discoveryReport } from '../src/discovery.ts'
import { buildSessions } from '../src/journey.ts'
import type { StoredEvent } from '../src/events.ts'

const session = (...events: Partial<StoredEvent>[]) => buildSessions(events.map((e, i) => ({
  ts: i, kind: 'request', source: 'http', siteId: 'a', ipHash: 'a', id: String(i), userAgent: 'Claude-User', status: 200, ...e,
})))
const ended = 3_600_000

test('only pages opened after each search count toward its distinct returned paths', () => {
  const visits = session(
    { path: '/docs/pricing' },
    { kind: 'intent', source: 'intake', path: '/api/docs/find', text: 'Start checkout', resultPaths: ['/docs/pricing', '/docs/pay', '/docs/pay/', '/gone', '/error', '/unknown'] },
    { path: '/docs/pay', method: 'POST' },
    { path: '/docs/pay/' },
    { path: '/gone', status: 404 },
    { path: '/error', status: 500 },
    { path: '/unknown', status: 302 },
    { path: '/docs/other' },
    { kind: 'search', source: 'track', text: 'Plan cost', resultPaths: ['/docs/pricing'] },
    { path: '/docs/pricing' },
    { path: '/docs/pricing' },
    { path: '/api/products' },
    { path: '/download/sdk.zip' },
  )
  expect(visits[0]!.searches).toEqual(['Start checkout', 'Plan cost'])
  const report = discoveryReport(visits, ended)
  expect(report.totals).toMatchObject({ searches: 2, searching: 1, opened: 2, skipped: 1, failed: 1, unknown: 1, missing: 1, notFound: 1 })
  expect(report.searches[1]).toMatchObject({ kind: 'Docs finder', query: 'Start checkout', nextPages: ['/docs/other'] })
  expect(report.pages[0]).toMatchObject({ path: '/docs/pricing', landed: 1, opened: 1 })
  expect(report.pages.map((p) => p.path)).not.toContain('/api/products')
  expect(report.pages.map((p) => p.path)).not.toContain('/download/sdk.zip')
  expect(discoveryReport(visits, ended, { outcome: 'skipped' }).searches.map((s) => s.query)).toEqual(['Start checkout'])
  expect(discoveryReport(visits, ended, { source: 'llms.txt' }).totals.sessions).toBe(0)
  expect(discoveryReport(visits, ended, { page: '/docs/pay', query: 'COST' }).searches[0]?.kind).toBe('Docs search')
})

test('live, untracked, empty and unrelated searches remain distinct', () => {
  const visits = session(
    { kind: 'intent', source: 'intake', text: 'No results', path: '/custom/finder', resultPaths: [] },
    { kind: 'intent', source: 'intake', path: '/.well-known/agent-task', text: 'A standalone task' },
    { path: '/docs/search', query: 'q=upgrade+my%20plan' },
    { path: '/docs/plans' },
    { kind: 'search', text: 'pro', resultPaths: ['/docs/pro'] },
  )
  const live = discoveryReport(visits, 10)
  expect(live.sources[0]?.via).toBe('docs finder')
  expect(live.totals).toMatchObject({ searches: 3, pending: 1, skipped: 0, empty: 1, untracked: 1 })
  expect(live.searches[1]).toMatchObject({ query: 'upgrade my plan', nextPages: ['/docs/plans'] })
  expect(live.searches[1]?.results).toBeUndefined()
  expect(discoveryReport(visits, ended, { limit: 1, offset: 2 }).searches[0]?.results).toEqual([])
  expect(discoveryReport(visits, ended).totals).toMatchObject({ pending: 0, skipped: 1 })
})

test('published redirects are guided only when the target is later opened', () => {
  const visits = session(
    { path: '/docs/right' },
    { path: '/docs/wrong', status: 308, redirectPath: '/docs/right' },
    { path: '/docs/other', status: 308, redirectPath: '/docs/right' , ipHash: 'b' },
    { path: '/docs/right', ipHash: 'b' },
    { path: '/docs/missing', status: 404, ipHash: 'c' },
    { path: '/docs/right', ipHash: 'c' },
    { path: '/docs/ordinary', status: 301, ipHash: 'd' },
  )
  const report = discoveryReport(visits, ended)
  expect(report.totals).toMatchObject({ sessions: 4, redirected: 2, guided: 1, notFound: 1 })
  expect(report.gaps.find((g) => g.path === '/docs/wrong')?.guided).toBe(0)
  expect(report.gaps.find((g) => g.path === '/docs/other')).toMatchObject({ guided: 1, target: '/docs/right' })
})

test('an unjoinable search and an observation cut short by the date filter are not skips', () => {
  const [linked] = session({ kind: 'search', text: 'pro', resultPaths: ['/docs/pro'] })
  const [unlinked] = session({ kind: 'search', text: 'pro', resultPaths: ['/docs/pro'], ipHash: '' })
  expect(discoveryReport([linked!], ended, { windowEnd: 100 }).totals).toMatchObject({ skipped: 0, pending: 0, unknown: 1 })
  expect(discoveryReport([unlinked!], ended).totals).toMatchObject({ skipped: 0, pending: 0, unknown: 1 })
})
