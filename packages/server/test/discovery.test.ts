import { expect, test } from 'vitest'
import { extend } from '../src/features.ts'
import { setup, T0 } from './helpers.ts'

test('discovery returns redacted search evidence scoped to workspace, site and window', async () => {
  const { get, send, store, site } = setup({ extend, now: () => T0 + 3_600_000 })
  const base = { source: 'http', kind: 'request', host: 'docs.test', ip: '203.0.113.1', userAgent: 'Claude-User (contact@example.org)' }
  const response = await send([
    { ...base, id: '1', ts: T0, kind: 'intent', source: 'intake', path: '/api/docs/find', text: 'Refund a@example.com',
      resultPaths: ['/docs/a%40example.com?token=abc', 'https://docs.test/docs/refund#examples', '//external.test/docs', 'https://external.test/'],
      accept: 'text/markdown, a@example.com', contentType: 'text/plain a@example.com', mcpClient: 'a@example.com',
      tool: 'a@example.com', mcpClientVersion: 'a@example.com', signatureAgent: 'a@example.com', step: 'a@example.com',
      referrer: 'https://user:pass@docs.test/a%40example.com?token=abc' },
    { ...base, id: '2', ts: T0 + 1, path: '/docs/refund/', status: 200 },
    { ...base, id: '3', ts: T0 + 2, path: '/docs/nope', status: 308, redirectPath: '/docs/a%40example.com?token=abc' },
    { ...base, id: '4', ts: T0 + 3, path: '/docs/a%40example.com', status: 200 },
    { ...base, id: '5', ts: T0 + 4, kind: 'search', text: 'trial', runId: 'test-run' },
  ])
  expect(response.status).toBe(202)
  const stored = store.events([site.id], T0, T0 + 5)
  expect(JSON.stringify(stored)).not.toMatch(/example\.(com|org)|external\.test|token=abc|user:pass|signatureAgent|203\.0\.113\.1/)
  expect(stored[0]!.resultPaths).toEqual(['/docs/[EMAIL_1]', '/docs/refund'])
  const result = await get('/api/discovery?days=1')
  expect(result.status).toBe(200)
  expect(result.body.totals).toMatchObject({ sessions: 1, searches: 1, opened: 2, redirected: 1, guided: 1 })
  expect(result.body.searches[0]).toMatchObject({ query: 'Refund [EMAIL_1]', agent: { label: 'declared' } })
  expect((await get('/api/discovery?site=absent')).body.allSessions).toBe(0)
  expect((await get(`/api/discovery?from=${T0 - 5000}&to=${T0 - 1}`)).body.allSessions).toBe(0)
  const other = store.createWorkspace('Other', T0 + 1)
  expect((await get('/api/discovery', { 'x-workspace': other.id })).body.allSessions).toBe(0)
})
