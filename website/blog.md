# OpenScope field guides

## What fits in the first ten links?

On 12 December 2026, we fetched 12 database documentation homepages. We matched labels of eligible HTTPS links in source order without running page scripts.

| Links read | Sites with setup links | Migration | Billing |
|---|---:|---:|---:|
| First 10 | 4 | 0 | 0 |
| First 30 | 8 | 1 | 4 |
| All | 10 | 4 | 6 |

Descriptive links such as “Migrate from Postgres” help readers identify the next step. Hidden navigation or generic labels can cause misses. The [benchmark](https://openscope-oss.vercel.app/benchmark) measures link discovery only.

## Capture search results

The built-in docs finder records results automatically. For a custom agent search, send the actual paths you returned and use the same session hint on subsequent requests.

```js
openscope.search('metered billing', {
  sessionHint: 'demo-session-1',
  resultPaths: ['/docs/billing/usage', '/docs/billing/invoices']
})
await openscope.flush()
```

Use an empty array for no results. Omit resultPaths if unknown. In Discovery, follow a query to the session to check for a subsequent successful read or a 404.

## Measure product choice

Use a task that names no vendor. Hold the project and budget constant. Record one choice event for each observed decision, including a product name for your own product or a competitor. Use diy for a custom build. Mark the source unknown unless you have evidence for memory or search. [SDK guide](https://github.com/ArneshBanerjee/openscope/blob/main/docs/GUIDE.md#agent-choices)

## Test a change

Configure a model and two instrumented test deployments under Settings. Use test data. Start a comparison from Fixes, then review both variants in Experiments. Compare collector-confirmed success counts separately from model reports. Repeat before release and check conversion afterwards.
