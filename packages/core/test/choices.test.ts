import { expect, test } from 'vitest'
import { buildSessions, choiceReport, IncomingEvent, type StoredEvent } from '../src/index.ts'

const first = Date.UTC(2026, 0, 1)
const sample: StoredEvent = {
  id: 'a', siteId: 's', ts: first, source: 'track', kind: 'choice', userAgent: 'codex-cli/1.0',
  text: 'Create invoices', choiceSource: 'memory', selection: 'own', product: 'Acme', segment: 'Startup',
}

test('only explicit evaluations count, including unknown sources and DIY alternatives', () => {
  const evaluations: StoredEvent[] = [
    sample,
    { ...sample, id: 'b', ts: first - 1, choiceSource: 'search', selection: 'competitor', product: 'ExamplePay', text: ' Create   invoices ' },
    { ...sample, id: 'c', ts: first + 5, choiceSource: 'unknown', selection: 'diy', product: undefined, text: 'Set up billing', segment: 'Enterprise' },
    { ...sample, id: 'd', kind: 'request', path: '/pricing' },
  ]
  const report = choiceReport(evaluations)
  expect(report.totals).toMatchObject({ total: 3, memory: 1, search: 1, unknown: 1, own: 1, competitor: 1, diy: 1 })
  expect(report.totals.share.memory).toBeCloseTo(1 / 3)
  expect(report.selections).toContainEqual(expect.objectContaining({ name: 'ExamplePay', selection: 'competitor', selectionShare: 1 / 3 }))
  expect(report.tasks[0]).toMatchObject({ name: 'Create invoices', total: 2, share: { own: 0.5 } })
  expect(report.months).toMatchObject([{ name: '2026-01', total: 2 }, { name: '2025-12', total: 1 }])
  const filtered = choiceReport(evaluations, { task: 'Create invoices', segment: 'Startup' })
  expect(filtered.months).toMatchObject([{ name: '2026-01', share: { own: 1 } }, { name: '2025-12', share: { own: 0 } }])
  expect(filtered.segments).toEqual(['Enterprise', 'Startup'])
  expect(choiceReport(evaluations, { segment: 'Enterprise', task: 'Create invoices' }).totals.total).toBe(0)
})

test('evaluations cannot create visits or change the attribution of an existing visit', () => {
  const choice = { ...sample, sessionHint: 'same-hint', verifiedOperator: 'openai.com' }
  const request: StoredEvent = { id: 'visit', siteId: 's', ts: first + 1, kind: 'request', source: 'http', userAgent: 'curl/8', sessionHint: 'same-hint' }
  expect(buildSessions([choice])).toEqual([])
  expect(buildSessions([choice, request])).toEqual(buildSessions([request]))
  expect(choiceReport([request]).totals.total).toBe(0)
  const agents = choiceReport([choice, sample, { ...sample, id: 'other', userAgent: undefined }]).agents
  expect(agents).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'ChatGPT', label: 'verified' }),
    expect.objectContaining({ name: 'Codex', label: 'declared' }),
    expect.objectContaining({ name: 'Unnamed', label: 'inferred' }),
  ]))
})

test('the choice schema rejects missing observations and contradictory DIY selections', () => {
  expect(IncomingEvent.safeParse(sample).success).toBe(true)
  for (const patch of [{ text: '  ' }, { selection: undefined }, { selection: 'diy' }, { product: undefined }, { choiceSource: undefined }, { choiceSource: 'guessed' }]) {
    expect(IncomingEvent.safeParse({ ...sample, ...patch }).success).toBe(false)
  }
  expect(IncomingEvent.safeParse({ ...sample, selection: 'diy', product: undefined }).success).toBe(true)
})
