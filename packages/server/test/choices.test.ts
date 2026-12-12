import { expect, test } from 'vitest'
import { OpenScope } from '@openscope/sdk'
import { extend } from '../src/features.ts'
import { setup, T0 } from './helpers.ts'

test('recorded choices are redacted, deduplicated and isolated from live traffic and analytics', async () => {
  const { app, store, site, ctx, get, send } = setup({ extend })
  const arrivals: unknown[] = []
  ctx.live.on('arrival', (a) => arrivals.push(a))
  const sdk = new OpenScope({
    key: site.ingestKey, endpoint: 'http://openscope.test', flushIntervalMs: 0,
    fetch: ((url: string, init: RequestInit) => app.request(url, init)) as typeof fetch,
  })
  for (let i = 0; i < 2; i++) {
    sdk.record({
      kind: 'choice', host: 'assessment.test', ts: T0, id: 'evaluation-1', text: 'Invoice a@example.com',
      selection: 'competitor', product: 'Pay a%40example.com', segment: 'Contact a@example.com',
      choiceSource: 'search', mcpClient: 'codex', sessionHint: 'private', accountId: 'secret-id', ip: '203.0.113.1',
    })
  }
  await sdk.flush()
  const stored = store.events([site.id], T0, T0)
  expect(stored).toHaveLength(1)
  expect(JSON.stringify(stored)).not.toMatch(/example\.com|private|secret-id|203\.0\.113\.1/)
  expect(arrivals).toEqual([])
  expect(store.siteByKey(site.ingestKey)?.host).toBe('localhost')
  const report = await get('/api/choices?days=1')
  expect(report.status).toBe(200)
  expect(report.body.totals).toMatchObject({ total: 1, competitor: 1, search: 1 })
  expect(report.body.tasks[0].name).toBe('Invoice [EMAIL_1]')
  expect(report.body.selections[0].name).toBe('Pay [EMAIL_1]')
  expect(report.body.segments).toEqual(['Contact [EMAIL_1]'])
  expect(report.body.agents[0]).toMatchObject({ name: 'Codex', label: 'declared' })
  expect((await get('/api/summary')).body.overview.sessions).toBe(0)
  expect((await get('/api/arrivals')).body.arrivals).toEqual([])
  expect((await get('/api/discovery')).body.allSessions).toBe(0)
  expect((await get('/api/choices?site=other')).body.totals.total).toBe(0)
  expect((await get('/api/choices?task=unrelated')).body.totals.total).toBe(0)
  expect((await get('/api/choices?segment=unrelated')).body.totals.total).toBe(0)
  expect((await get(`/api/choices?from=${T0 + 1}&to=${T0 + 2}`)).body.totals.total).toBe(0)
  const other = store.createWorkspace('Other', T0 + 1)
  expect((await get('/api/choices', { 'x-workspace': other.id })).body.totals.total).toBe(0)
  expect((await send([{ id: 'invalid', ts: T0, kind: 'choice', source: 'track' }])).status).toBe(400)
})
