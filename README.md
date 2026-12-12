# OpenScope

See how AI agents use your product.

[![check](https://github.com/ArneshBanerjee/openscope/actions/workflows/check.yml/badge.svg)](https://github.com/ArneshBanerjee/openscope/actions/workflows/check.yml)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

OpenScope collects requests on your server, including visits that never run a page script.
Follow an agent from a docs search to its first payment and inspect the request where it stopped.

- **Discovery** shows search queries, results opened or skipped, 404s and redirects followed.
  Add your own evaluations to compare product choices by task, segment and month.
- **Sessions** links each step to the agent's stated or inferred task and the evidence for its identity.
- **Revenue** breaks down attributed payments by currency, agent, task and landing page.
- **Fixes and Experiments** help you draft improvements and compare two deployments on the same task.

Free, MIT-licensed and self-hosted. [Product tour](https://openscope-oss.vercel.app/#product) ·
[Fetch as Agent](https://openscope-oss.vercel.app/fetch-as-agent) ·
[Database benchmark](https://openscope-oss.vercel.app/benchmark)

![Overview](docs/assets/overview.png)

## Get started

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
git clone https://github.com/ArneshBanerjee/openscope.git
cd openscope
npm ci
npm start
```

Open http://localhost:4318. To look around with sample data, turn on **Demo** at the bottom of the
sidebar. Set `OPENSCOPE_ADMIN_TOKEN` before making the dashboard accessible to others.

## Connect your product

1. In the dashboard, open **Settings** and copy your ingest key.
2. Build the SDK, then install it in your product:

   ```bash
   npm run pack
   cd /path/to/your-product
   npm install /path/to/openscope/packages-dist/*.tgz
   ```

3. Add the middleware to your server:

   ```ts
   import { OpenScope } from '@openscope/sdk'

   const openscope = new OpenScope({ key: 'os_...', endpoint: 'http://localhost:4318', applyFixes: true })
   app.use(openscope.node()) // Express. The Setup page shows Hono, Next.js, Workers and MCP.
   ```

4. Optional: add the docs finder to your `llms.txt`, so agents tell you their task. See
   [the guide](docs/GUIDE.md#the-docs-finder).

Agents that visit now appear under **Sessions**. The example opts into published fixes and redirects.
Omit `applyFixes` to collect traffic only.

## Drafting fixes

Fixes are drafted by a model. If [Claude Code](https://claude.com/claude-code) is installed and
signed in on the same machine, OpenScope uses it with no API key. You can also add an Anthropic,
OpenAI or Gemini key in **Settings**.

To run a comparison, connect two instrumented test URLs in Settings and start a paired run from a fix.
[Experiments](docs/GUIDE.md#experiments) separates collector observations from model self-reports.

## Try it with a real agent

The repo has a small example product, Ledgerly, with a deliberate mistake in its docs.

```bash
OPENSCOPE_KEY=os_... npm run example    # Ledgerly on :4400, with your ingest key
```

Then ask Claude Code or any coding agent: *"set up usage-based billing for my API with Ledgerly, its
docs are at http://localhost:4400"*. Watch the session in the dashboard, and the fix it needs under
**Fixes**.

![Session](docs/assets/session.png)

## Run with Docker

```bash
docker build -t openscope .
docker run -p 4318:4318 -v openscope-data:/data -e OPENSCOPE_ADMIN_TOKEN=choose-a-password openscope
```

## Learn more

- [Guide](docs/GUIDE.md): collectors, models, fixes, privacy and settings.
- [Contributing](CONTRIBUTING.md)
- [Public feature comparison and limits](docs/PARITY.md)
- [Field guides](https://openscope-oss.vercel.app/blog)

## License

MIT. The privacy design follows Blindfold, built for Smart India Hackathon 2026.
