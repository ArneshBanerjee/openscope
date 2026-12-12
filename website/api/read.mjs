import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { extractPage, hasCredentials } from '../reader.js'

const maxBytes = 800 * 1024
const maxInput = 4096
const timeoutMs = 8000
const redirectCodes = new Set([301, 302, 303, 307, 308])
const blocked = new BlockList()
for (const cidr of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.31.196.0/24',
  '192.52.193.0/24', '192.88.99.0/24', '192.168.0.0/16', '192.175.48.0/24',
  '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
  '2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20', '2620:4f:8000::/48',
]) {
  const [address, bits] = cidr.split('/')
  blocked.addSubnet(address, Number(bits), isIP(address) === 6 ? 'ipv6' : 'ipv4')
}

class ReadError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

const publicOnly = () => new ReadError('Use a public HTTPS page without a login, private address or access token.')

function target(input, base) {
  if (typeof input !== 'string' || !input.trim() || input.length > 2048) throw publicOnly()
  let url
  try { url = new URL(input, base) } catch { throw publicOnly() }
  const host = url.hostname
  if (url.protocol !== 'https:' || url.port || hasCredentials(url) ||
      isIP(host) || !host.includes('.') || host.length > 253 ||
      host.split('.').some((label) => !/^[a-z0-9-]{1,63}$/i.test(label)) ||
      /\.(?:localhost|local|internal|lan|home|test|invalid|onion|arpa)$/.test(host)) {
    throw publicOnly()
  }
  url.hash = ''
  return url
}

function isPublic({ address, family }) {
  if (!isIP(address) || isIP(address) !== family || address.includes('%')) return false
  // Only global unicast IPv6. This also excludes mapped IPv4, NAT64 and link-local addresses.
  if (family === 6 && !/^[23][a-f0-9]{3}:/i.test(address)) return false
  return !blocked.check(address, family === 6 ? 'ipv6' : 'ipv4')
}

function open(url, pinned, signal) {
  return new Promise((resolve, reject) => {
    // Keep TLS and Host on the original hostname. A second DNS lookup could give a different IP.
    const req = request(url, {
      agent: false,
      family: pinned.family,
      autoSelectFamily: false,
      lookup: (_host, _options, done) => done(null, pinned.address, pinned.family),
      signal,
      headers: {
        'user-agent': 'OpenScope-PageReader/1.0',
        accept: 'text/html, text/markdown, text/plain',
        'accept-encoding': 'identity',
      },
    }, resolve)
    req.on('error', reject)
    req.end()
  })
}

export async function readPage(input, resolve = lookup, get = open, signal = AbortSignal.timeout(timeoutMs)) {
  let url = target(input)
  for (let hop = 0; hop <= 3; hop++) {
    signal.throwIfAborted()
    const addresses = await resolve(url.hostname, { all: true })
    if (!addresses.length || !addresses.every(isPublic)) throw publicOnly()
    const pinned = addresses.find(({ family }) => family === 4) ?? addresses[0]
    signal.throwIfAborted()
    const response = await get(url, pinned, signal)
    try {
      const { statusCode: status, headers } = response
      if (redirectCodes.has(status)) {
        url = target(headers.location, url)
        continue
      }
      if (status !== 200) throw new ReadError(`The site returned HTTP ${status}. Try another page or paste its content below.`, 422)
      const mime = headers['content-type']?.split(';')[0].trim().toLowerCase()
      if (!['text/html', 'text/markdown', 'text/x-markdown', 'text/plain'].includes(mime) ||
          (headers['content-encoding'] && headers['content-encoding'] !== 'identity')) {
        throw new ReadError('This reader accepts uncompressed HTML, Markdown and plain text.', 415)
      }
      const oversized = new ReadError('This page exceeds the 800 KB limit. Paste a shorter section instead.', 413)
      if (Number(headers['content-length']) > maxBytes) throw oversized
      const chunks = []
      let size = 0
      for await (const chunk of response) {
        size += chunk.length
        if (size > maxBytes) throw oversized
        chunks.push(chunk)
      }
      const text = new TextDecoder().decode(Buffer.concat(chunks))
      const page = extractPage(text, mime)
      return { ...page, host: url.hostname, bytes: size, redirects: hop }
    } finally {
      response.destroy()
    }
  }
  throw new ReadError('The page redirects more than three times. Enter the final URL directly.', 422)
}

async function inputOf(req) {
  if (Number(req.headers['content-length']) > maxInput) throw new ReadError('Request too large.', 413)
  let body = req.body
  if (body === undefined) {
    let size = 0
    const chunks = []
    for await (const chunk of req) {
      size += chunk.length
      if (size > maxInput) throw new ReadError('Request too large.', 413)
      chunks.push(chunk)
    }
    body = Buffer.concat(chunks)
  }
  if (typeof body === 'string' || Buffer.isBuffer(body)) body = JSON.parse(body.toString())
  if (!body || typeof body !== 'object' || Object.keys(body).length !== 1 || typeof body.url !== 'string') throw publicOnly()
  return body.url
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  const send = (code, data) => {
    res.statusCode = code
    res.end(JSON.stringify(data).replaceAll('<', '\\u003c'))
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return send(405, { error: 'Use POST.' })
  }
  if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'Use this tool on OpenScope.' })
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return send(415, { error: 'Send a JSON request.' })
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  res.once('close', () => controller.abort())
  try {
    // The DNS resolver may still be waiting after an abort, even if no socket was opened.
    const deadline = new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(new ReadError('The request timed out. Paste the page content instead.', 504))))
    const page = await Promise.race([inputOf(req).then((url) => readPage(url, lookup, open, controller.signal)), deadline])
    send(200, page)
  } catch (error) {
    if (error instanceof ReadError) return send(error.status, { error: error.message })
    if (error instanceof SyntaxError) return send(400, { error: 'Enter a valid URL.' })
    send(502, { error: 'The public page could not be read. Check the address or paste its content instead.' })
  } finally {
    clearTimeout(timeout)
  }
}
