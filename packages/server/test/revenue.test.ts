import { expect, test } from 'vitest'
import { setup, T0 } from './helpers.ts'

const mixed = [
  { id: 'a', ts: T0, source: 'http', kind: 'request', userAgent: 'Claude-User', path: '/docs/checkout', accountId: 'a' },
  { id: 'b', ts: T0 + 1, source: 'track', kind: 'intent', text: 'checkout', accountId: 'a' },
  { id: 'c', ts: T0 + 2, source: 'track', kind: 'payment', amount: 1000, currency: 'USD', accountId: 'a' },
  { id: 'd', ts: T0 + 3, source: 'track', kind: 'payment', amount: 300, currency: 'usd', accountId: 'a' },
  { id: 'e', ts: T0 + 4, source: 'track', kind: 'payment', amount: 4900, currency: 'eur', accountId: 'a' },
  { id: 'f', ts: T0 + 5, source: 'http', kind: 'request', userAgent: 'codex-cli', path: '/docs/usage', accountId: 'b' },
  { id: 'g', ts: T0 + 6, source: 'track', kind: 'payment', amount: 1100, currency: 'eur', accountId: 'b' },
  { id: 'h', ts: T0 + 7, source: 'track', kind: 'payment', amount: 3200, currency: 'usd', ok: false, accountId: 'b' },
  { id: 'i', ts: T0 + 8, source: 'http', kind: 'request', userAgent: 'codex-cli', path: '/docs/error', status: 404, accountId: 'c' },
]

test('currency selection keeps per-agent, intent and landing totals separate from conversions', async () => {
  const { get, send, store, workspace } = setup()
  store.saveSettings(workspace.id, { ...store.settings(workspace.id), currency: 'usd', conversionStep: 'discovered' })
  expect((await send(mixed)).status).toBe(202)
  const { body } = await get('/api/revenue')
  expect(body).toMatchObject({
    sessions: 3, paying: 1, converted: 3, conversionLabel: 'Discovered', currency: 'usd', total: 1300, perPaying: 1300,
    byCurrency: [{ currency: 'usd', total: 1300, paying: 1 }, { currency: 'eur', total: 6000, paying: 2 }],
  })
  expect(body.byAgent[0]).toMatchObject({ key: 'claude', revenue: 1300, labels: { declared: 1 } })
  expect(body.byPage[0]).toMatchObject({ key: '/docs/checkout', revenue: 1300 })
  expect(body.byIntent[0]).toMatchObject({ revenue: 1300 })
  const euro = (await get('/api/revenue?currency=EUR')).body
  expect(euro).toMatchObject({ currency: 'eur', total: 6000, paying: 2, converted: 3, perPaying: 3000 })
  expect(euro.byAgent[1]).toMatchObject({ key: 'codex', revenue: 1100, labels: { declared: 2 } })
  expect(euro.byPage[0]).toMatchObject({ key: '/docs/checkout', revenue: 4900 })
  expect(euro.byIntent[0]).toMatchObject({ revenue: 4900 })
  expect((await get('/api/revenue?currency=missing')).body.total).toBe(1300)
  expect((await get('/api/sessions/a')).body.revenueByCurrency).toEqual({ usd: 1300, eur: 4900 })
  expect((await get('/api/sessions?landing=%2Fdocs%2Fcheckout')).body.total).toBe(1)
})

test('other dashboards and fix estimates include only their reporting currency', async () => {
  const { get, send, store, workspace } = setup()
  await send(mixed)
  for (const [currency, amount] of [['eur', 6000], ['usd', 1300], ['inr', 0]] as const) {
    store.saveSettings(workspace.id, { ...store.settings(workspace.id), currency })
    const { body } = await get('/api/summary')
    expect(body).toMatchObject({ currency, overview: { revenue: amount } })
    expect(body.fixes[0].revenuePerConversion).toBe(amount / 2)
    const { body: agents } = await get('/api/agents')
    expect(agents.agents.reduce((sum: number, a: { revenue: number }) => sum + a.revenue, 0)).toBe(amount)
    const { body: intents } = await get('/api/intents')
    expect(intents.intents[0].revenue).toBe(currency === 'eur' ? 4900 : amount)
  }
})

test('later Stripe payments keep the original activity duration and timeline order', async () => {
  const now = T0 + 7 * 86_400_000
  const { send, get } = setup({ now: () => now })
  await send([
    ...mixed.slice(0, 2),
    { id: 'late', ts: now, source: 'stripe', kind: 'payment', amount: 2500, currency: 'JPY', accountId: 'a' },
  ])
  const summary = (await get('/api/summary')).body
  expect(summary.overview).toMatchObject({ live: 0, revenue: 2500, converted: 1 })
  const detail = (await get('/api/sessions/a')).body
  expect(detail).toMatchObject({ live: false, endedAt: T0 + 1, durationMs: 1, revenue: 2500, payments: 1 })
  expect(detail.timeline.slice(-2)).toMatchObject([
    { name: 'session ended', ts: T0 + 1 },
    { name: 'payment', ts: now, phase: 'Attributed payments', detail: 'paid 2500 JPY' },
  ])
  expect((await get('/api/arrivals')).body.arrivals[0]).toMatchObject({ live: false, durationMs: 1 })
})
