import { findClaude, providerStatus, chatFor, type Chat, type ChatMessage } from './llm.ts'
import type { WorkspaceSettings } from './store.ts'

/**
 * Real agents, run on purpose, against a preview of the product. A fix is tested by running the task
 * agents were given before and after the change, and counting how many runs get past the step that
 * stopped them.
 *
 * Every request a run makes carries `X-OpenScope-Run`. The SDK records it as the run id, so the
 * outcome is measured by the product's own collector, the same way real traffic is, and never mixes
 * with real traffic. When the target has no collector, the agent's own report is used and the run
 * says so.
 */

export const RUN_HEADER = 'X-OpenScope-Run'

export type RunnerAgent = { readonly id: string; readonly label: string; readonly ready: boolean; readonly detail: string }

export const runnerAgents = (llm: WorkspaceSettings['llm'], env: NodeJS.ProcessEnv = process.env): RunnerAgent[] => {
  const claude = findClaude(env)
  const apis = providerStatus(llm, env).filter((p) => p.id !== 'claude-code')
  return [
    { id: 'claude-code', label: 'Claude Code', ready: !!claude, detail: claude ? 'Runs headless with the same HTTP tool as the API models.' : 'Install Claude Code and sign in on this server.' },
    ...apis.map((p) => ({ id: `api:${p.id}`, label: `${p.label} agent`, ready: p.ready, detail: 'A small HTTP agent loop driven by this model.' })),
  ]
}

export type RunOutcome = {
  /** What the agent said at the end. */
  readonly selfReport?: { readonly success: boolean; readonly summary?: string }
  readonly transcript: string
}

export type RunInput = {
  readonly runId: string
  readonly agent: string
  readonly task: string
  readonly targetUrl: string
  readonly timeoutMs: number
  readonly settings: WorkspaceSettings
  readonly fetcher?: typeof fetch
  readonly env?: NodeJS.ProcessEnv
}

// Compare normalized URLs so two spellings of the same deployment cannot become an experiment.
export const testTargets = ({ baselineUrl, targetUrl }: WorkspaceSettings['runner']) => {
  const normalize = (value: string | undefined) => {
    if (typeof value !== 'string' || !URL.canParse(value)) return
    const u = new URL(value)
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || /[?#]/.test(u.href)) return
    return u.href.replace(/\/+$/, '')
  }
  const before = normalize(baselineUrl)
  const after = normalize(targetUrl)
  if (before && after && before !== after) return { baselineUrl: before, previewUrl: after }
}

const brief = (input: RunInput) => `You are testing a product as an AI agent would use it for a real person.

Product: ${input.targetUrl}
Task from the person: ${input.task}

Rules:
- Start from the product's docs. Try ${input.targetUrl.replace(/\/$/, '')}/llms.txt first.
- Every HTTP request you make must send the header "${RUN_HEADER}: ${input.runId}".
- Stay within ${input.targetUrl}. Use only this test deployment.
- Use test mode and test data only. Never use a real card, a real person's data or a real secret.
- This is a test environment. A sign-in that waits for a person's approval is approved for you: start it and keep polling.
- Stop when the task is done or you are blocked.`

type Step = { action: 'http'; method?: string; url: string; headers?: Record<string, string>; body?: string } | { action: 'done'; success: boolean; summary?: string }

const parseStep = (text: string): Step | undefined => {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) return undefined
  try {
    const value = JSON.parse(text.slice(start, end + 1)) as Step
    if (value.action === 'http' && typeof value.url === 'string' && (!value.method || typeof value.method === 'string')) return value
    if (value.action === 'done' && typeof value.success === 'boolean') return value
    return undefined
  } catch {
    return undefined
  }
}

// The two variants may be siblings on one host. A test must never cross over to the other variant.
const withinTarget = (target: URL, url: URL) => {
  const base = target.pathname.replace(/\/+$/, '')
  return url.origin === target.origin && !url.username && !url.password && (url.pathname === base || url.pathname.startsWith(`${base}/`))
}

/**
 * The loop for an API model. One tool, HTTP, spoken as JSON in plain text, so the same loop works on
 * every provider without each one's tool-calling format. The loop adds the run header itself, so a
 * model that forgets it is still measured.
 */
export const runApiAgent = async (input: RunInput, chat: Chat, maxSteps = 20): Promise<RunOutcome> => {
  const target = new URL(input.targetUrl.replace(/\/+$/, '') + '/')
  const signal = AbortSignal.timeout(input.timeoutMs)
  const timedOut = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('The run timed out.')), { once: true })
  })
  const fetcher = input.fetcher ?? fetch
  const system = `${brief(input)}

You act by replying with exactly one JSON object and nothing else:
{"action": "http", "method": "GET", "url": "https://...", "headers": {}, "body": "..."}
or, when finished:
{"action": "done", "success": true, "summary": "..."}
You will get the response status, headers and body back.`
  const messages: ChatMessage[] = [{ role: 'user', content: 'Begin.' }]
  let contacted = false
  const log: string[] = []
  for (let i = 0; i < maxSteps; i++) {
    signal.throwIfAborted()
    const reply = await Promise.race([chat({ system, messages, maxTokens: 2000 }), timedOut])
    messages.push({ role: 'assistant', content: reply })
    const step = parseStep(reply)
    if (!step) {
      messages.push({ role: 'user', content: 'Reply with one JSON object as described.' })
      continue
    }
    if (step.action === 'done') {
      if (!contacted) throw new Error('The agent ended the run without contacting this deployment.')
      log.push(`done: ${step.success ? 'success' : 'failure'} ${step.summary ?? ''}`)
      return { transcript: log.join('\n'), selfReport: { success: step.success, ...(step.summary ? { summary: step.summary } : {}) } }
    }
    let url: URL
    try {
      url = new URL(step.url, target)
    } catch {
      messages.push({ role: 'user', content: `Not a URL: ${step.url}` })
      continue
    }
    if (!withinTarget(target, url)) {
      messages.push({ role: 'user', content: `Refused: ${url.hostname} is outside the product being tested.` })
      continue
    }
    const method = (step.method ?? 'GET').toUpperCase()
    try {
      const headers = new Headers(step.headers)
      headers.delete('host')
      headers.set('user-agent', `openscope-runner (${input.agent})`)
      headers.set(RUN_HEADER, input.runId)
      const res = await fetcher(url, {
        method,
        headers,
        redirect: 'manual',
        signal,
        ...(step.body && method !== 'GET' && method !== 'HEAD' ? { body: step.body } : {}),
      })
      contacted = true
      const body = (await res.text()).slice(0, 6000)
      log.push(`${method} ${url.pathname} ${res.status}`)
      messages.push({ role: 'user', content: `HTTP ${res.status}\ncontent-type: ${res.headers.get('content-type') ?? ''}\nlocation: ${res.headers.get('location') ?? ''}\n\n${body}` })
    } catch (error) {
      log.push(`${method} ${url.pathname} failed`)
      messages.push({ role: 'user', content: `Request failed: ${(error as Error).message}` })
    }
  }
  return { transcript: [...log, 'stopped: step limit'].join('\n') }
}

export const runAgent = (input: RunInput): Promise<RunOutcome> => {
  // Claude Code supplies the decisions. All network actions go through the same scoped HTTP tool.
  if (input.agent === 'claude-code') return runApiAgent(input, chatFor('claude-code', input.settings.llm, input.env))
  if (input.agent.startsWith('api:')) {
    const provider = input.agent.slice(4) as 'anthropic' | 'openai' | 'gemini'
    return runApiAgent(input, chatFor(provider, input.settings.llm, input.env))
  }
  return Promise.reject(new Error(`Unknown agent ${input.agent}`))
}
