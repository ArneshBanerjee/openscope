import { discoveryRows, parseTrials, ranked, summarize, tasks } from './bench-model.js'

const id = (name) => document.getElementById(name)
const node = (tag, content, className) => {
  const el = document.createElement(tag)
  if (content != null) el.textContent = content
  if (className) el.className = className
  return el
}
const percent = (value) => (value * 100).toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%'
const cost = (amount) => amount == null ? '—' : amount.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 })
const topicLabels = ['Sign-up', 'Migration', 'Billing']
const trialLabels = ['Sign up', 'Migrate', 'Pay']
const publicTitle = id('bench-title').textContent
const publicDescription = id('bench-description').textContent
let snapshot
let trials
let dimension = 'provider'
let sortBy = 'score'
let ascending = false
let expanded
const filter = id('bench-filter')

function source(href, label) {
  const url = new URL(href)
  if (url.protocol !== 'https:' || url.username || url.password) return node('span', 'Unavailable')
  const link = node('a', label + ' ↗')
  link.href = url.href
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.title = url.href
  return link
}

function bar(fraction) {
  const track = node('span', null, 'bench-bar')
  const filled = node('span')
  filled.style.width = percent(fraction)
  track.append(filled)
  return track
}

function metrics(rows) {
  const totals = summarize(rows)
  const labels = trials ? trialLabels : topicLabels
  id('bench-metrics').replaceChildren(...tasks.map((key, i) => {
    const block = node('div')
    const heading = node('p', labels[i] + (trials ? ' success' : ' links'))
    heading.append(node('strong', percent(totals[key])))
    const caption = totals.totals[key] + ' of ' + totals.runs + (trials ? ' trials succeeded' : ' checks found a link')
    block.append(heading, bar(totals[key]), node('small', caption))
    return block
  }))
}

function details(group, width) {
  const row = node('tr', null, 'bench-detail')
  const cell = node('td')
  cell.colSpan = width
  const section = node('div', null, 'bench-evidence')
  const other = dimension === 'provider' ? 'profile' : 'provider'
  if (trials) {
    const meta = group.priced + ' of ' + group.runs + ' trials reported a cost.'
    section.append(node('p', meta + (group.blocked ? ' Most common blocker reported in ' + group.blocked + ' trials.' : '')))
  }
  for (const record of group.rows) {
    const entry = node('div', null, 'bench-entry')
    const heading = node('p')
    heading.append(node('strong', record[other]))
    if (trials) {
      heading.append(' · Trial ' + record.number + ' · ' + (record.costUsd == null ? 'Cost unknown' : cost(record.costUsd)))
      entry.append(heading)
      const outcomes = tasks.map((key, i) => trialLabels[i] + (record[key] ? ' ✓' : ' ×')).join('  ·  ')
      entry.append(node('p', outcomes + (record.blocker ? '  ·  ' + record.blocker : '')))
    } else {
      heading.append(' · ' + record.read + ' links read · ', source(record.page, 'Source'))
      entry.append(heading)
      const links = node('div', null, 'bench-links')
      tasks.forEach((key, i) => {
        const match = record.evidence[key]
        links.append(match ? source(match, topicLabels[i]) : node('span', topicLabels[i] + ' —'))
      })
      entry.append(links)
    }
    section.append(entry)
  }
  cell.append(section)
  row.append(cell)
  return row
}

function columns() {
  const byProvider = dimension === 'provider'
  const labels = trials ? trialLabels : topicLabels
  return [
    ['rank', '#'],
    ['name', byProvider ? 'Provider' : trials ? 'Agent configuration' : 'Reading profile'],
    ['score', trials ? 'Task success' : 'Coverage'],
    ...tasks.map((key, i) => [key, labels[i]]),
    ...(trials ? [['runs', 'Trials'], ['cost', 'Mean cost'], ['blocker', 'Main blocker']] : [['runs', byProvider ? 'Profiles' : 'Providers']]),
  ]
}

function tableHeader(fields) {
  const row = node('tr')
  for (const [key, label] of fields) {
    const th = node('th')
    th.scope = 'col'
    const active = sortBy === key
    if (active) th.setAttribute('aria-sort', ascending ? 'ascending' : 'descending')
    const button = node('button', label)
    const arrow = node('span', active ? ascending ? '↑' : '↓' : '↕')
    arrow.setAttribute('aria-hidden', 'true')
    button.append(arrow)
    button.addEventListener('click', () => {
      ascending = active ? !ascending : ['rank', 'name', 'blocker', 'cost'].includes(key)
      sortBy = key
      render()
      id('bench-head').querySelector('[aria-sort] button').focus({ preventScroll: true })
    })
    th.append(button)
    row.append(th)
  }
  id('bench-head').replaceChildren(row)
}

function render() {
  if (!snapshot && !trials) return
  const other = dimension === 'provider' ? 'profile' : 'provider'
  const rows = (trials ?? discoveryRows(snapshot)).filter((item) => !filter.value || item[other] === filter.value)
  const fields = columns()
  metrics(rows)
  tableHeader(fields)
  const body = document.createDocumentFragment()
  const groups = ranked(rows, dimension, sortBy, ascending)
  for (const [index, group] of groups.entries()) {
    const entry = node('tr')
    for (const [key] of fields) {
      const cell = node(key === 'name' ? 'th' : 'td')
      if (key === 'name') {
        cell.scope = 'row'
        const button = node('button', group.name, 'bench-name')
        const isOpen = expanded === group.name
        const icon = node('span', isOpen ? '−' : '+')
        icon.setAttribute('aria-hidden', 'true')
        button.prepend(icon)
        button.setAttribute('aria-expanded', isOpen)
        button.addEventListener('click', () => {
          expanded = isOpen ? undefined : group.name
          render()
          id('bench-body').querySelectorAll('button')[index]?.focus({ preventScroll: true })
        })
        cell.append(button)
      } else if (key === 'score') {
        const score = node('div', percent(group.score), 'bench-score')
        score.prepend(bar(group.score))
        cell.append(score)
        cell.title = group.hits + ' of ' + (group.runs * 3) + (trials ? ' tasks succeeded' : ' links found')
      } else if (tasks.includes(key)) {
        cell.textContent = percent(group[key])
        cell.title = group.totals[key] + ' of ' + group.runs
        if (group[key] === 0) cell.className = 'bench-zero'
      } else if (key === 'cost') {
        cell.textContent = cost(group.cost)
        cell.title = group.priced + ' trials reported a cost'
      } else if (key === 'blocker') {
        cell.className = 'bench-blocker'
        cell.textContent = group.blocker ? group.blocker + ' (' + group.blocked + ')' : '—'
      } else cell.textContent = group[key]
      entry.append(cell)
    }
    body.append(entry)
    if (expanded === group.name) body.append(details(group, fields.length))
  }
  id('bench-body').replaceChildren(body)
  id('bench-results').hidden = false
}

function configure(by = 'provider') {
  dimension = by
  expanded = undefined
  sortBy = 'score'
  ascending = false
  const byProvider = dimension === 'provider'
  id('by-provider').setAttribute('aria-pressed', byProvider)
  id('by-profile').setAttribute('aria-pressed', !byProvider)
  id('by-profile').textContent = trials ? 'Agent configurations' : 'Reading profiles'
  id('bench-title').textContent = trials ? 'Your agent trial results' : publicTitle
  id('bench-description').textContent = trials
    ? 'These results come from your file. Each trial contributes three outcomes. Compare providers and the agent configurations you declared.'
    : publicDescription
  id('bench-clear').hidden = !trials
  id('bench-source').textContent = trials
    ? 'Local data · ' + trials.length + ' trials · Declared agent names'
    : 'Public docs · ' + snapshot.results.filter((r) => !r.unavailable).length + ' providers · ' + snapshot.date
  id('bench-hint').textContent = trials
    ? 'Task success averages the three step rates. Expand a row for individual trial results.'
    : 'Coverage is the share of topics found across the selected checks. Expand a row to see the matching links.'
  const unavailable = snapshot?.results.filter((s) => s.unavailable).map((s) => s.name) ?? []
  id('bench-unavailable').hidden = !!trials || !unavailable.length
  id('bench-unavailable').textContent = 'Excluded due to fetch errors · ' + unavailable.join(', ')
  const options = new Set((trials ?? discoveryRows(snapshot)).map((row) => byProvider ? row.profile : row.provider))
  id('filter-label').textContent = byProvider ? trials ? 'Agent' : 'Reading profile' : 'Provider'
  const all = byProvider ? trials ? 'All agents' : 'All profiles' : 'All providers'
  filter.replaceChildren(new Option(all, ''), ...[...options].map((label) => new Option(label, label)))
  render()
}

function fail(message) {
  id('bench-error').textContent = message
  id('bench-error').hidden = false
}

id('by-provider').onclick = () => configure('provider')
id('by-profile').onclick = () => configure('profile')
filter.onchange = () => {
  expanded = undefined
  render()
}
id('trials').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    if (file.size > 1024 * 1024) throw new Error('Select a JSON file of 1 MB or less.')
    trials = parseTrials(await file.text())
    id('bench-error').hidden = true
    id('trial-import').open = false
    configure()
  } catch (error) { fail(error.message) }
}
id('bench-clear').onclick = () => {
  trials = undefined
  id('bench-error').hidden = true
  if (snapshot) configure()
  else location.reload()
}
try {
  const response = await fetch('/benchmark.json')
  if (!response.ok) throw new Error()
  snapshot = await response.json()
  if (!trials) configure()
} catch {
  if (!trials) fail('Could not load the public snapshot. Refresh the page or open a local trial file.')
}
