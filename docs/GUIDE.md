# OpenScope guide

The details behind the [README](../README.md).

## Collectors

The SDK runs inside your product. Its default HTTP filter skips ordinary browser traffic.
Explicit calls such as `search` and `record` bypass that filter. Send only events you intend to track.

| Your server | Code |
|---|---|
| Express or Node `http` | `app.use(openscope.node())` |
| Hono | `app.use(openscope.hono())` |
| Next.js, Bun, Deno | `export default openscope.handler(yourHandler)` |
| Cloudflare Workers | `export default { fetch: openscope.worker(yourHandler) }` |
| MCP server | `instrument(new McpServer(...), openscope)` from `@openscope/sdk/mcp` |

The Setup page in the dashboard shows each one with your ingest key filled in.

Without code changes, you can also send logs:

| Source | Address or command |
|---|---|
| Vercel log drain | `/v1/drains/vercel/<ingest key>` |
| Cloudflare Logpush | `/v1/drains/cloudflare/<ingest key>` |
| nginx or Apache logs | `npx --no-install openscope import-log access.log --key <ingest key>` |
| Stripe payments | Webhook to `/v1/stripe/<ingest key>` for `charge.succeeded` and `charge.failed` |

## The docs finder

The SDK serves a docs finder at `/api/docs/find`. An agent sends what it is trying to do and gets
back the pages that answer it. The query it sends is its task, which is how OpenScope learns what
plain agents want. Add two lines to your `llms.txt`:

```ts
import { llmsTxtAgentNote, llmsTxtLine } from '@openscope/sdk'

const llmsTxt = `# Your product

${llmsTxtAgentNote('https://docs.example.com')}

${llmsTxtLine('https://docs.example.com')}

- [Quickstart](/docs/quickstart): ...`
```

The finder reads its pages from your `llms.txt`. When an agent states no task, OpenScope shows one
inferred from the docs it read, and marks it as inferred.

## Discovery

The docs finder records its result paths automatically. For your own search endpoint, call the
installed SDK with the query and the paths you returned to the agent.

```ts
openscope.search('metered billing', {
  sessionHint: 'demo-session-1',
  resultPaths: ['/docs/billing/usage', '/docs/billing/invoices'],
})
await openscope.flush()
```

Use a unique session hint and pass it on subsequent requests as `x-openscope-session`.
Alternatively, send the same `ip` and `userAgent` as the HTTP collector. Node middleware reads the
socket address. For a Fetch handler, supply a `remoteAddress` callback in the second argument of
`openscope.handler` if your runtime provides one. Only enable `trustProxy` behind a proxy you
control that sets the forwarded headers.

Use up to 100 local paths beginning with a single slash. Queries and fragments are removed.
An empty array means zero results. Omit the field if the list is unknown. Discovery matches
subsequent GETs to the latest search in that session. Unread links stay pending while live.
Missing identity or a time window that ends too early can leave outcomes unknown. A redirect
counts as guided only after a successful read of the target.

## Agent choices

For an unbranded task evaluation, record one observed choice per trial. Use the real agent's
user agent or MCP client name when available. Omit either if you have no evidence.

```ts
openscope.record({
  kind: 'choice',
  text: 'Set up metered billing',
  choiceSource: 'search',
  selection: 'competitor',
  product: 'ExamplePay',
  segment: 'Startup',
})
await openscope.flush()
```

Use `own` or `competitor` with a product name, or `diy` for an in-house solution without a
product name. Set `choiceSource` to `search`, `memory` or `unknown`. A visit alone cannot tell
you which alternatives the agent considered. These events stay out of the traffic funnel.
Open Discovery → Agent choices and select a task to see its monthly results in UTC.

## Funnel steps

Most steps show up in plain HTTP: a package download is Installed, and a device sign-in that
succeeds is Signed in. For other steps, call the SDK:

```ts
openscope.track('installed', { sessionHint: cliSessionId })
openscope.identify(account.id, { sessionHint: cliSessionId })
openscope.payment({ accountId: account.id, amount: 4900, currency: 'usd' })
```

You can change the funnel steps and name your intents in Settings. Send amounts in minor
currency units. Revenue reports one currency at a time without applying exchange rates.
Use a shared account ID for a payment that occurs after the visit.

## Who is who

Every agent name has a label:

- `verified`: a Web Bot Auth signature (RFC 9421) matched the operator's published keys.
- `declared`: the agent named itself, in its User-Agent or its MCP client name.
- `inferred`: nothing named it, but it is not a browser. It shows as Unnamed.

The agent rules are in [`packages/core/src/agents.ts`](../packages/core/src/agents.ts).

## Models

Fix drafts, intent names and test runs use one model. Choose it in Settings.

| Model | Needs |
|---|---|
| Claude Code | `claude` installed and signed in on the server machine. No API key |
| Anthropic | `ANTHROPIC_API_KEY`, or a key in Settings |
| OpenAI | `OPENAI_API_KEY`, or a base URL for a compatible server such as Ollama |
| Gemini | `GEMINI_API_KEY`, or a key in Settings |

With no model, fixes still show the problem and a rule-based change where one exists.

## Fixes

OpenScope groups what stopped agents and ranks it by the revenue at risk. A configured model can draft changes in the background.
Review the diff and publishing destination before confirming.

- A collector with `applyFixes: true` refreshes published changes about once a minute. It serves
  corrected Markdown to agents only. Redirects for missing pages can affect all visitors.
- With a GitHub repository and token configured, a pull request can carry a change to your docs.
  Review and merge that change to update the source.

## Experiments

Deploy the original and proposed versions to two distinct HTTP(S) test URLs you control. Use
isolated test data and a collector on each. Configure a model, then save both URLs under
**Settings → Agent test runs**. Open a fix, review its task, goal and run count, and start a
comparison. OpenScope expects you to deploy both versions yourself.

The runner uses Claude Code or a configured API model with an HTTP tool scoped to the test target.
It tags requests with `X-OpenScope-Run` to separate them from live traffic. Keep the server running
until both sets of runs finish. **Experiments** reports successes and percentage point change
separately for collector evidence and agent self-reports. The latter can be wrong. After publication,
use the fix page to inspect conversion on real traffic. New demo workspaces include an illustrative
comparison that uses no API credits.

## Privacy

- The default SDK filter is a heuristic. Review what your custom events and log drains include.
- Optional model providers receive task and drafting context. Use test data in experiments.
- Addresses, account ids and session hints are stored as keyed hashes.
- Emails, phone numbers, cards, Aadhaar, PAN, SSN, IBAN, IP addresses and API keys become tokens
  such as `[EMAIL_1]` before anything is stored. Names and street addresses are not detected.

## Server settings

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4318` | Port to listen on |
| `OPENSCOPE_DATA_DIR` | `./data` | Where the database and the hashing secret live |
| `OPENSCOPE_ADMIN_TOKEN` | unset | Password for the dashboard. Set it on any shared machine |
| `OPENSCOPE_PUBLIC_URL` | `http://localhost:<port>` | The address collectors send to |
| `OPENSCOPE_WEB_BOT_AUTH` | on | `off` stops checking agent signatures |
| `OPENSCOPE_CLAUDE_BIN` | `claude` | Where the Claude Code CLI is |

The Docker image has no Claude Code in it. To use Claude Code as the model, run the server where
`claude` is installed, or use an API key.

## Development

```bash
npm run check    # typecheck and all tests
npm run dev      # server and dashboard with hot reload, on :5173
npm run pack     # build the SDK packages into packages-dist/
```

## Public website

The public site lives in `website/` and deploys to Vercel from that root. The dashboard and
SQLite server run separately. [Fetch as Agent](https://openscope-oss.vercel.app/fetch-as-agent)
simulates five formats from one public HTTPS response or a local paste. Keep private URLs and tokens out of the reader.

Run `node scripts/benchmark.mjs` from the repository root to regenerate the public database docs
snapshot. Review the results before committing. The [benchmark](https://openscope-oss.vercel.app/benchmark)
also reads a local JSON file of observed trials. Each row needs `provider`, `agent`, and booleans
`signup`, `migrate`, `pay`. Optional fields are `costUsd` and `blocker`. The file stays in the browser.

## Limits

- The SDK is not on npm yet. Use `npm run pack` and install the files it makes.
- On `localhost` every client has the same address, so two agents can join one session. Set a short
  session gap in Settings when you test locally.
- Agents that run inside a normal browser (ChatGPT Atlas, Comet) look like people and are not counted.
