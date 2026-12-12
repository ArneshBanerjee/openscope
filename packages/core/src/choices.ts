import { attribute, type Label } from './attribution.ts'
import type { StoredEvent } from './events.ts'

const counts = () => ({ total: 0, memory: 0, search: 0, unknown: 0, own: 0, competitor: 0, diy: 0 })
type Counts = ReturnType<typeof counts>
type Selection = NonNullable<StoredEvent['selection']>
type Group = Counts & { name: string; label?: Label; selection?: Selection }
type Options = { task?: string | undefined; segment?: string | undefined }

const rates = <T extends Counts>(row: T) => {
  const ofAll = (n: number) => row.total ? n / row.total : 0
  return {
    ...row,
    share: {
      memory: ofAll(row.memory), search: ofAll(row.search), unknown: ofAll(row.unknown),
      own: ofAll(row.own), competitor: ofAll(row.competitor), diy: ofAll(row.diy),
    },
  }
}

const rows = (map: Map<string, Group>) =>
  [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)).map(rates)

/** Each observation has two independent dimensions. An unknown source stays in the denominator. */
export const choiceReport = (events: readonly StoredEvent[], options: Options = {}) => {
  const totals = counts()
  const tasks = new Map<string, Group>()
  const months = new Map<string, Group>()
  const agents = new Map<string, Group>()
  const selections = new Map<string, Group>()
  const taskOptions = new Set<string>()
  const segments = new Set<string>()
  for (const event of events) {
    const { selection, choiceSource, product, segment } = event
    if (event.kind !== 'choice' || !event.text || !choiceSource || !selection) continue
    const task = event.text.trim().replace(/\s+/g, ' ')
    taskOptions.add(task)
    if (segment) segments.add(segment)
    if ((options.task && task !== options.task) || (options.segment && segment !== options.segment)) continue

    const agent = attribute(event)
    const add = (row: Counts) => {
      row.total++
      row[choiceSource]++
      row[selection]++
    }
    const group = (map: Map<string, Group>, name: string, meta: { label?: Label; selection?: Selection } = {}) => {
      const key = JSON.stringify([name, meta.label, meta.selection])
      const row = map.get(key) ?? { ...counts(), name, ...meta }
      add(row)
      map.set(key, row)
    }
    add(totals)
    group(tasks, task)
    // UTC is stable across server and dashboard time zones. Missing months have no observations.
    group(months, new Date(event.ts).toISOString().slice(0, 7))
    group(selections, product ?? 'DIY', { selection })
    if (agent?.kind === 'agent') group(agents, agent.name, { label: agent.label })
    else group(agents, 'No agent signal')
  }
  return {
    totals: rates(totals), tasks: rows(tasks), agents: rows(agents),
    selections: rows(selections).map((r) => ({ ...r, selectionShare: r.total / totals.total })),
    months: [...months.values()].sort((a, b) => b.name.localeCompare(a.name)).map(rates),
    taskOptions: [...taskOptions].sort(), segments: [...segments].sort(),
  }
}

export type ChoiceReport = ReturnType<typeof choiceReport>
