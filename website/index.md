# OpenScope

OpenScope is an MIT-licensed, self-hosted dashboard for seeing how AI agents use a product. Collect events in your HTTP server, MCP server or log pipeline. Follow a session from a docs search to a payment, inspect blockers and test changes.

## Start locally

Use Node.js 22.18 or newer.

```sh
git clone https://github.com/ArneshBanerjee/openscope.git
cd openscope
npm ci
npm start
```

Open http://localhost:4318 and turn on Demo for sample data. Set OPENSCOPE_ADMIN_TOKEN before sharing the server. Data lives in SQLite in the data directory by default.

## Connect a product

Run `npm run pack` in the checkout, then `npm install /path/to/openscope/packages-dist/*.tgz` in your server project. Find the site's ingest key in Settings. Keep it on the server.

```js
import { OpenScope } from '@openscope/sdk'

const openscope = new OpenScope({
  key: process.env.OPENSCOPE_KEY,
  endpoint: 'http://localhost:4318'
})
app.use(openscope.node())
```

- Open Sessions to follow requests and failures. Verified identities require a signature. Declared identities are self-reported. Inferred traffic stays unnamed.
- Open Discovery to inspect sources, search results and redirects. Agent choices uses explicit evaluation events.
- Open Revenue to inspect attributed payments in one currency at a time.
- Open Fixes to review proposed changes. Experiments compares a baseline and a preview you deploy separately. Drafts and agent tests can use your own Claude Code installation or a configured model provider.
- Read the [full guide](https://github.com/ArneshBanerjee/openscope/blob/main/docs/GUIDE.md) for SDK options, publishing, privacy and deployment.

## Explore

- [Fetch as Agent](https://openscope-oss.vercel.app/fetch-as-agent) simulates five reading formats.
- [Database benchmark](https://openscope-oss.vercel.app/benchmark) measures documentation link discovery and accepts a local trial file.
- [Field guides](https://openscope-oss.vercel.app/blog.md) cover instrumentation and experiments.
- [Project repository](https://github.com/ArneshBanerjee/openscope)
