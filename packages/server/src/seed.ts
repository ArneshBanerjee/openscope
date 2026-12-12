import { join } from 'node:path'
import { loadConfig } from './config.ts'
import { demoEvents } from './demo.ts'
import { ingestEvents } from './ingest.ts'
import { Store } from './store.ts'

/**
 * `npm run seed`: a demo workspace beside your own, so the dashboard can be seen before any agent
 * has visited. It goes through the same ingest path as real traffic, redaction included.
 */
export const seedDemo = async (store: Store, secret: string, now: number) => {
  const existing = store.workspaces().find((w) => w.name === 'Ledgerly (demo)')
  const workspace = existing ?? store.createWorkspace('Ledgerly (demo)', now)
  const site = store.sites(workspace.id)[0] ?? store.createSite(workspace.id, 'docs.ledgerly.dev', 'docs.ledgerly.dev')
  store.saveSettings(workspace.id, {
    ...store.settings(workspace.id),
    intents: [
      { id: 'subscriptions', label: 'Subscriptions', keywords: ['subscription', 'usage', 'meter', 'seat', 'trial', 'plan', 'bill'] },
      { id: 'checkout', label: 'Checkout', keywords: ['checkout', 'pay', 'link', 'store'] },
      { id: 'refunds', label: 'Refunds', keywords: ['refund'] },
      { id: 'webhooks', label: 'Webhooks', keywords: ['webhook', 'signature'] },
      { id: 'invoices', label: 'Invoices', keywords: ['invoice', 'contract'] },
    ],
  })
  const events = demoEvents({ now })
  const tasks = ['Set up metered billing', 'Create a hosted checkout', 'Send recurring invoices']
  for (let i = 0; i < 72; i++) {
    const selection = i % 7 === 0 ? 'diy' : i % 5 < 2 ? 'competitor' : 'own'
    events.push({
      id: `demo-choice-${i}`, ts: now - (i * 86_400_000 + 600_000),
      source: 'track', kind: 'choice', text: tasks[i % tasks.length]!,
      choiceSource: i % 11 === 0 ? 'unknown' : i % 4 === 0 || i % 5 === 1 ? 'search' : 'memory',
      selection, ...(selection === 'diy' ? {} : { product: selection === 'own' ? 'Ledgerly' : i % 2 ? 'Meter Studio' : 'PayGarden' }),
      segment: i % 2 ? 'Demo · Startup' : 'Demo · Enterprise',
      userAgent: i % 4 < 2 ? 'codex-cli/1.0' : 'claude-cli/1.0',
    })
  }
  let stored = 0
  for (let i = 0; i < events.length; i += 500) {
    const result = await ingestEvents({ store, secret }, site, events.slice(i, i + 500))
    if (result.ok) stored += result.stored
  }
  // Sample results stay separate from real runs and never configure a test deployment.
  if (!existing) {
    const experiment = {
      id: `demo_${workspace.id}`,
      illustrative: true,
      title: 'Correct the authentication example in the API keys guide',
      baselineUrl: 'https://baseline.ledgerly.example',
      previewUrl: 'https://preview.ledgerly.example',
      agentLabel: 'Claude Code',
      goal: 'first_payment',
      goalLabel: 'First payment',
    }
    const createdAt = now - 3_600_000
    for (let i = 0; i < 12; i++) {
      for (const phase of ['before', 'after'] as const) {
        const converted = i < (phase === 'before' ? 5 : 10)
        store.saveRun({
          id: `${experiment.id}_${phase}_${i}`,
          workspaceId: workspace.id,
          fixKey: 'failed_call:auth:401:X-Api-Key rejected',
          experiment, phase, createdAt, converted,
          agent: 'claude-code',
          task: 'Set up usage-based billing with meter events for our API',
          status: 'done',
          reachedStep: converted ? 'first_payment' : 'signed_in',
          measuredBy: 'collector',
          finishedAt: createdAt + (2 * i + (phase === 'before' ? 1 : 2)) * 30_000,
        })
      }
    }
  }
  return { workspace, site, events: events.length, stored }
}

if (import.meta.main) {
  const config = loadConfig()
  const store = new Store(join(config.dataDir, 'openscope.sqlite'))
  store.ensureDefaults(Date.now())
  const result = await seedDemo(store, config.secret, Date.now())
  console.log(`Demo workspace "${result.workspace.name}": ${result.stored} of ${result.events} events stored.`)
}
