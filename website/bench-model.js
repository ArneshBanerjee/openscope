export const tasks = ['signup', 'migrate', 'pay']
const fields = ['provider', 'agent', ...tasks, 'costUsd', 'blocker']
const validText = (s, size) => typeof s === 'string' && s.trim().length > 0 && s.length <= size && !/[\u0000-\u001f\u007f]/.test(s)

export function parseTrials(text) {
  let trials
  try { trials = JSON.parse(text) } catch { throw new Error('The file must contain valid JSON.') }
  if (!Array.isArray(trials) || trials.length === 0 || trials.length > 2500) throw new Error('Provide a JSON array of 1 to 2,500 trial records.')
  return trials.map((row, i) => {
    const invalid = (message) => { throw new Error('Trial ' + (i + 1) + ' ' + message) }
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some((key) => !fields.includes(key))) {
      invalid('must use only the fields shown in the example.')
    }
    if (!validText(row.provider, 100) || !validText(row.agent, 100)) invalid('needs a provider and an agent, each up to 100 characters.')
    if (tasks.some((task) => typeof row[task] !== 'boolean')) invalid('needs true or false for each of signup, migrate and pay.')
    if ('costUsd' in row && (!Number.isFinite(row.costUsd) || row.costUsd < 0 || row.costUsd > Number.MAX_SAFE_INTEGER)) {
      invalid('needs a nonnegative number for costUsd. Omit it if unknown.')
    }
    if ('blocker' in row && !validText(row.blocker, 250)) invalid('needs a blocker of 1 to 250 characters. Omit it if unknown.')
    return {
      provider: row.provider.trim(), profile: row.agent.trim(),
      signup: row.signup, migrate: row.migrate, pay: row.pay,
      costUsd: row.costUsd, blocker: row.blocker?.trim(), number: i + 1,
    }
  })
}

export function discoveryRows(snapshot) {
  // A failed fetch has no measurable denominator. A successful fetch with no links counts.
  return snapshot.results.filter((site) => !site.unavailable).flatMap((site) => site.profiles.map(({ profile, evidence, read }) => ({
    provider: site.name, page: site.page, profile, read, evidence,
    signup: !!evidence.signup, migrate: !!evidence.migrate, pay: !!evidence.pay,
  })))
}

export function summarize(rows) {
  const totals = { signup: 0, migrate: 0, pay: 0 }
  const blockers = new Map()
  let amount = 0, priced = 0
  for (const row of rows) {
    for (const key of tasks) if (row[key]) totals[key]++
    if (row.costUsd !== undefined) {
      amount += row.costUsd
      priced++
    }
    if (row.blocker) blockers.set(row.blocker, (blockers.get(row.blocker) ?? 0) + 1)
  }
  const [blocker, blocked] = [...blockers].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? [null, 0]
  const hits = totals.signup + totals.migrate + totals.pay
  const runs = rows.length
  return {
    rows, runs, hits, totals, priced, blocked, blocker,
    score: runs ? hits / (runs * tasks.length) : null,
    signup: runs ? totals.signup / runs : null,
    migrate: runs ? totals.migrate / runs : null,
    pay: runs ? totals.pay / runs : null,
    cost: priced ? amount / priced : null,
  }
}

export function ranked(rows, dimension, sortBy = 'score', ascending = false) {
  const groups = new Map()
  for (const row of rows) {
    if (!groups.has(row[dimension])) groups.set(row[dimension], [])
    groups.get(row[dimension]).push(row)
  }
  const results = [...groups].map(([name, items]) => ({ name, ...summarize(items) }))
  // Sorting by another column should preserve the original score rank, including ties.
  results.sort((a, b) => b.score - a.score)
  results.forEach((group, i) => { group.rank = results[i - 1]?.score === group.score ? results[i - 1].rank : i + 1 })
  return results.sort((a, b) => {
    const x = a[sortBy], y = b[sortBy]
    if (x === null && y !== null) return 1
    if (y === null && x !== null) return -1
    const diff = typeof x === 'string' ? x.localeCompare(y) : x - y
    return diff * (ascending ? 1 : -1) || a.name.localeCompare(b.name)
  })
}
