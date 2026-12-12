import { writeFile } from 'node:fs/promises'

// The same public entrance and response are used for every profile. Never create accounts,
// follow onboarding links or run a command from a page.
const pages = {
  'ClickHouse': 'https://clickhouse.com/docs',
  'CockroachDB': 'https://www.cockroachlabs.com/docs/',
  'Convex': 'https://docs.convex.dev/',
  'MongoDB': 'https://www.mongodb.com/docs/',
  'Neon': 'https://neon.com/docs',
  'PlanetScale': 'https://planetscale.com/docs',
  'Prisma': 'https://www.prisma.io/docs',
  'Redis': 'https://redis.io/docs/latest/',
  'Supabase': 'https://supabase.com/docs',
  'TiDB Cloud': 'https://docs.pingcap.com/tidbcloud/',
  'Turso': 'https://docs.turso.tech/introduction',
  'Upstash': 'https://upstash.com/docs/redis',
}
const topics = {
  signup: /\b(sign[ -]?up|create (?:an? )?account|quick[ -]?start|get(?:ting)?[ -]started|start (?:for )?free)\b/i,
  migrate: /\b(migrat(?:e|ion|ions|ing)|import[ -]data|data[ -]import)\b/i,
  pay: /\b(pricing|billing|upgrade (?:your )?plan|paid[ -]plans?|payment|subscription)\b/i,
}

export function linksFrom(html, base) {
  const clean = html.replace(/<!--[^]*?-->|<(script|style|template|svg)\b[^>]*>[^]*?<\/\1>/gi, '')
  const links = []
  for (const match of clean.matchAll(/<a\b[^>]*?\bhref\s*=\s*(["'])(.*?)\1[^>]*>([^]*?)<\/a>/gi)) {
    const label = match[3].replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;|\s+/gi, ' ').trim()
    if (!label || !match[2] || match[2].startsWith('#')) continue
    try {
      const url = new URL(match[2].replaceAll('&amp;', '&'), base)
      if (url.protocol !== 'https:' || url.username || url.password) continue
      url.search = ''
      if (url.href === base || /api[- ]keys?|auth tokens?/i.test(label)) continue
      links.push({ label, url: url.href })
    } catch {
      // A broken link gives a reader no way forward.
    }
  }
  return links
}

export function measure(html, base) {
  const links = linksFrom(html, base)
  return [10, 30, Infinity].map((depth) => {
    const read = links.slice(0, depth)
    const evidence = {}
    for (const [task, pattern] of Object.entries(topics)) {
      const result = read.find((link) => pattern.test(link.label))
      if (result) evidence[task] = result.url
    }
    return { profile: isFinite(depth) ? 'First ' + depth + ' links' : 'All links', read: read.length, evidence }
  })
}

if (import.meta.main) {
  const results = []
  for (const [name, page] of Object.entries(pages)) {
    try {
      const response = await fetch(page, { headers: { accept: 'text/html', 'user-agent': 'OpenScope-Docs/1.0 (+https://openscope-oss.vercel.app/benchmark)' }, signal: AbortSignal.timeout(15000) })
      if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('HTTP ' + response.status)
      const profiles = measure(await response.text(), response.url)
      results.push({ name, page: response.url, profiles })
      console.log(name, profiles.map(x => [x.read, Object.keys(x.evidence)]))
    } catch (error) {
      console.warn(name, error.message, error.cause?.message ?? '')
      results.push({ name, page, unavailable: true })
    }
  }
  if (results.filter(x => !x.unavailable).length < 5) throw new Error('Too few pages available to replace the snapshot')
  const snapshot = { date: new Date().toISOString().slice(0, 10), results }
  await writeFile(new URL('../website/benchmark.json', import.meta.url), JSON.stringify(snapshot, null, 2) + '\n')
}
