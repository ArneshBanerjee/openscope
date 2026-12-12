import { expect, test } from 'vitest'

const { parseTrials, discoveryRows, summarize, ranked } = await import(new URL('../../../website/bench-model.js', import.meta.url).href)
const { measure } = await import(new URL('../../../scripts/benchmark.mjs', import.meta.url).href)
const trial = { provider: 'A', agent: 'Config A', signup: true, migrate: true, pay: false }

test('public benchmark counts only the first relevant link per topic and respects the reading limit', () => {
  const html = '<script><a href="/ignored">Pricing</a></script>' +
    '<a href="/start?t=1">Quickstart</a>'.repeat(10) +
    '<a href="/data">Import data</a><a href="/plans">Pricing</a>'
  const page = 'https://docs.example.org/'
  const profiles = measure(html, page)
  expect(profiles[0]).toMatchObject({ read: 10, evidence: { signup: page + 'start' } })
  expect(profiles[0].evidence.pay).toBeUndefined()
  expect(profiles[1].evidence).toEqual({ signup: page + 'start', migrate: page + 'data', pay: page + 'plans' })
  const snapshot = { results: [{ name: 'Docs', page, profiles }, { name: 'Unavailable', unavailable: true }, { name: 'Empty', profiles: measure('', page) }] }
  const rows = discoveryRows(snapshot)
  expect(summarize(rows)).toMatchObject({ hits: 7, runs: 6, score: 7 / 18 })
  expect(ranked(rows, 'profile')).toHaveLength(3)
  expect(ranked(rows, 'provider')[1]).toMatchObject({ name: 'Empty', score: 0 })
})

test('import requires one boolean per outcome and rejects ambiguous or invalid trial data', () => {
  expect(() => parseTrials('[')).toThrow('JSON')
  expect(() => parseTrials('[]')).toThrow('records')
  for (const invalid of [null, { ...trial, pay: 'false' }, { ...trial, agent: ' ' }, { ...trial, costUsd: -1 },
    { ...trial, cost: 4 }, { ...trial, blocker: 123 }, { ...trial, blocker: 'a'.repeat(251) }]) {
    expect(() => parseTrials(JSON.stringify([trial, invalid]))).toThrow('Trial 2')
  }
})

test('per-provider and per-configuration rankings use reported costs and preserve ties when sorted', () => {
  const rows = parseTrials(JSON.stringify([
    { ...trial, costUsd: 0, blocker: 'Approval' },
    { ...trial, agent: 'Config B', costUsd: 0.4, blocker: 'Approval' },
    { ...trial, provider: 'B', blocker: 'Approval' },
    { ...trial, provider: 'C', pay: true, costUsd: 0.6 },
  ]))
  const providers = ranked(rows, 'provider')
  expect(providers[0]).toMatchObject({ name: 'C', rank: 1, score: 1, pay: 1 })
  expect(providers[1]).toMatchObject({ name: 'A', rank: 2, score: 2 / 3, cost: 0.2, blocked: 2, blocker: 'Approval' })
  expect(providers[2]).toMatchObject({ name: 'B', rank: 2, cost: null })
  expect(ranked(rows, 'provider', 'cost', true)[0].name).toBe('A')
  expect(ranked(rows, 'provider', 'cost', false)[2].name).toBe('B')
  expect(ranked(rows, 'profile')[0]).toMatchObject({ name: 'Config A', runs: 3, score: 7 / 9, cost: 0.3, pay: 1 / 3 })
})
