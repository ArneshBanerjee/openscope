import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { expect, test, vi } from 'vitest'

// Website modules ship as native JS outside the TypeScript workspaces.
const { default: handler, readPage } = await import(new URL('../../../website/api/read.mjs', import.meta.url).href)
const { extractPage, previews, recommendations } = await import(new URL('../../../website/reader.js', import.meta.url).href)
const publicIp = { address: '1.1.1.1', family: 4 }
const resolve = async () => [publicIp]
const page = (body: string, statusCode = 200, headers: Record<string, string> = { 'content-type': 'text/html' }) =>
  Object.assign(Readable.from([Buffer.from(body)]), { statusCode, headers })

test('preview extracts Markdown and main text without executing markup or returning raw pages', () => {
  const data = extractPage(`<head><title>Meter &amp; bill</title><meta name="description" content="Billing docs"></head>
    <nav>Menu</nav><main><h1>Meter</h1><p>Visit <a href="/docs?x=2">docs</a></p>
    <script>private()</script><div hidden>hidden</div><a href="javascript:run()">empty link</a></main>`)
  expect(data).toMatchObject({ title: 'Meter & bill', description: 'Billing docs', headings: 1, links: 1 })
  expect(data.markdown).toContain('Menu')
  expect(data.main).not.toContain('Menu')
  expect(data.main).toContain('[docs](/docs)')
  expect(data.markdown).not.toMatch(/javascript|private|hidden|<main>/)
  const views = previews(data)
  expect(views).toHaveLength(5)
  expect(views[1].text).toContain('L0: Menu')
  expect(views[2].text).toBe(data.main)
  expect(views[3].text).toContain('Billing docs')
  expect(views[4].text).toBe(views[1].text)
})

test('long text has profile-specific cutoffs and recommendations', () => {
  const data = extractPage('x'.repeat(100500))
  const views = previews(data)
  expect(views[0]).toMatchObject({ omitted: 500 })
  expect(views[2].text).toHaveLength(12000)
  expect(recommendations(data, views).join(' ')).toContain('end early')
})

test('the reader requires a public HTTPS hostname and rejects addresses outside the public ranges', async () => {
  const get = vi.fn()
  for (const target of ['http://docs.example.org', 'https://localhost', 'https://a:b@docs.example.org/', 'https://docs.example.org:8080/', 'https://docs.example.org/?token=test']) {
    await expect(readPage(target, resolve, get)).rejects.toThrow('public HTTPS')
  }
  for (const address of ['127.0.0.1', '10.2.2.2', '192.168.1.1', '169.254.0.1', '::1', '::ffff:10.0.0.1', 'fc00::2', 'fe80::1', '2001:db8::1']) {
    const mixed = async () => [publicIp, { address, family: address.includes(':') ? 6 : 4 }]
    await expect(readPage('https://docs.example.org', mixed, get)).rejects.toThrow('public HTTPS')
  }
  expect(get).not.toHaveBeenCalled()
})

test('rechecks DNS on redirects, passes the selected address and bounds the response', async () => {
  const dns = vi.fn().mockResolvedValueOnce([publicIp]).mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }])
  const get = vi.fn(async () => page('', 302, { location: '/docs' }))
  const url = 'https://docs.example.org'
  await expect(readPage(url, dns, get)).rejects.toThrow('public HTTPS')
  expect(get).toHaveBeenCalledExactlyOnceWith(new URL(url), publicIp, expect.any(AbortSignal))
  await expect(readPage(url, resolve, get)).rejects.toThrow('redirects more')
  await expect(readPage(url, resolve, async () => page('x'.repeat(819201)))).rejects.toThrow('800 KB')
  await expect(readPage(url, resolve, async () => page('', 200, { 'content-type': 'image/png' }))).rejects.toThrow('uncompressed')
  await expect(readPage(url, resolve, async () => page('<h1>Docs</h1>'))).resolves.toMatchObject({ markdown: '# Docs', headings: 1 })
})

test('native server accepts only JSON POST with one url field and does not cache failures', async () => {
  const server = createServer(handler)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  try {
    const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port
    expect((await fetch(base)).status).toBe(405)
    expect((await fetch(base, { method: 'POST' })).status).toBe(415)
    const res = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://docs.example.org', headers: {} }) })
    expect(res.status).toBe(400)
    expect(res.headers.get('cache-control')).toContain('no-store')
  } finally {
    server.close()
  }
})
