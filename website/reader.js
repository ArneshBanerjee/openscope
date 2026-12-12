const entities = { amp: '&', apos: "'", quot: '"', lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', copy: '©' }
const decode = (s) => s.replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (all, name) => {
  if (name[0] !== '#') return entities[name] ?? all
  const point = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
  return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''
})
const empty = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'])
const skip = new Set(['script','style','template','svg','canvas','iframe','noscript','object','audio','video'])
const line = /^(?:h[1-6]|p|main|article|section|div|li|ol|ul|header|nav|footer|br|hr|blockquote|tr|aside|pre|details|summary|dl|dt|dd)$/
const clean = (s) => s.replace(/\n[ \t]+\n/g, '\n\n').replace(/\n{3,}/g, '\n\n').trim()

export const hasCredentials = (url) => Boolean(url.username || url.password ||
  [...url.searchParams.keys()].some((key) => /token|password|secret|auth|session|key|signat|^sig$|credential|^code$/i.test(key)))

function destination(href) {
  if (!href || /^(?:javascript|data|blob|mailto|tel):/i.test(href.trim())) return ''
  try {
    const link = new URL(href, 'https://reader.invalid')
    if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) return ''
    return (link.hostname === 'reader.invalid' ? '' : link.origin) + link.pathname + link.hash
  } catch { return '' }
}

// The same inert tokenizer handles fetched pages and local pastes. It never builds a browser
// document, so embedded scripts, images and iframes cannot run or initiate their own requests.
export function extractPage(source, mime = '') {
  if (mime !== 'text/html' && !/<(?:!doctype|html|body|h[1-6]|div|a|p|main|article|nav|script|style|head|section|title|meta|ul|pre|iframe)\b/i.test(source)) {
    const markdown = source.trim()
    return {
      format: 'Text', markdown, main: markdown,
      title: /^#\s+(.+)$/m.exec(source)?.[1]?.slice(0, 200) ?? '', description: '',
      headings: (source.match(/^#{1,6} /gm) ?? []).length, links: (source.match(/\]\(/g) ?? []).length,
    }
  }
  let title = '', description = '', links = 0, headings = 0
  const full = [], main = [], article = []
  const stack = [{ tag: '', hidden: false, chrome: false, article: false, pre: false }]
  const write = (s, state) => {
    if (!s || state.hidden) return
    full.push(s)
    if (!state.chrome) main.push(s)
    if (state.article && !state.chrome) article.push(s)
  }
  const tokens = source.matchAll(/<!--|-->|<[^<>]{1,4096}>|[^<-]+|-|</g)
  let comment = false
  for (const [token] of tokens) {
    if (token === '<!--') comment = true
    if (comment) {
      if (token === '-->') comment = false
      continue
    }
    const parent = stack.at(-1)
    const tagMatch = /^<(\/?)([a-z][a-z\d-]*)\b/i.exec(token)
    if (!tagMatch) {
      if (/^<[!?]/.test(token)) continue
      if (parent.tag === 'title') title += decode(token)
      else if (!parent.hidden) write(parent.pre ? decode(token) : decode(token).replace(/\s+/g, ' '), parent)
      continue
    }
    const tag = tagMatch[2].toLowerCase()
    if (['script', 'style'].includes(parent.tag) && (!tagMatch[1] || tag !== parent.tag)) continue
    if (tagMatch[1]) {
      const i = stack.findLastIndex((s) => s.tag === tag)
      if (i < 1) continue
      const state = stack[i]
      if (state.href) write('](' + state.href + ')', state)
      if (tag === 'pre') write('\n```', state)
      if (tag === 'code' && !state.pre) write('`', state)
      if (line.test(tag)) write('\n', state)
      stack.length = i
      continue
    }
    if (stack.length > 100) break
    const attrs = Object.create(null)
    for (const [, k, double, single, bare] of token.matchAll(/\s([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      attrs[k.toLowerCase()] = decode(double ?? single ?? bare ?? '')
    }
    if (tag === 'meta' && attrs.name?.toLowerCase() === 'description') description = (attrs.content ?? '').slice(0, 500)
    const state = {
      tag,
      hidden: parent.hidden || skip.has(tag) || tag === 'head' || tag === 'title' || 'hidden' in attrs ||
        attrs['aria-hidden'] === 'true' || /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attrs.style ?? ''),
      chrome: parent.chrome || /^(nav|aside|footer)$/.test(tag) || (tag === 'header' && !parent.article) || attrs.role === 'navigation',
      article: parent.article || tag === 'article' || tag === 'main' || attrs.role === 'main',
      pre: parent.pre || tag === 'pre',
      href: tag === 'a' ? destination(attrs.href) : '',
    }
    if (!empty.has(tag)) stack.push(state)
    if (state.hidden) continue
    if (line.test(tag)) write('\n', state)
    if (/^h[1-6]$/.test(tag)) {
      headings++
      write('#'.repeat(Number(tag[1])) + ' ', state)
    }
    if (state.href) {
      links++
      write('[', state)
    }
    if (tag === 'pre') write('```\n', state)
    if (tag === 'code' && !state.pre) write('`', state)
    if (tag === 'li') write('- ', state)
    if (tag === 'img' && attrs.alt) write(attrs.alt, state)
    if (tag === 'td' || tag === 'th') write(' | ', state)
  }
  return {
    format: 'HTML', title: title.trim().slice(0, 200), description, headings, links,
    markdown: clean(full.join('')), main: clean(article.join('')) || clean(main.join('')),
  }
}

const profiles = [
  ['Claude Code', 'Markdown', 100000, 'Includes navigation and links. This preview shows the material a summarizer could receive.'],
  ['Codex', 'Numbered lines', 36000, 'Line numbers let an agent refer to specific passages and request another range.'],
  ['Cursor', 'Main content', 12000, 'Focuses on the article and skips navigation. This simulates a short first preview.'],
  ['Claude', 'Metadata + Markdown', 600000, 'Puts the page title and description ahead of the document when available.'],
  ['ChatGPT', 'Numbered lines', 36000, 'Uses the same numbered reading window as the Codex preview.'],
]

export function previews(page) {
  const lines = page.markdown ? page.markdown.split('\n').map((s, i) => 'L' + i + ': ' + s).join('\n') : ''
  const metadata = [page.title, page.description, page.markdown].filter(Boolean).join('\n\n')
  const contents = [page.markdown, lines, page.main, metadata, lines]
  return profiles.map(([name, format, limit, note], i) => {
    const content = contents[i]
    return { name, format, note, limit, text: content.slice(0, limit), omitted: Math.max(0, content.length - limit) }
  })
}

export function recommendations(page, views) {
  const tips = []
  if (page.markdown.length < 180) tips.push('Include key instructions in the initial response. This page has very little readable text without JavaScript.')
  if (!page.headings) tips.push('Add a descriptive heading so readers can identify the task quickly.')
  if (!page.links) tips.push('Add direct links to a quickstart, the next step or related examples.')
  if (page.format === 'HTML' && !page.description) tips.push('Add a short meta description explaining who this page helps and what they can do.')
  if (page.markdown.length > 500 && page.main.length < page.markdown.length * 0.6) tips.push('Navigation takes up much of the page. Keep critical instructions inside the main article.')
  if (views.some((v) => v.omitted)) tips.push('Some previews end early. Put prerequisites and a working example near the top, then link to longer explanations.')
  return tips.length ? tips : ['Headings, links and readable content are present. Check that the first example works using only the text shown here.']
}

const example = `<title>Usage-based billing</title>
<meta name="description" content="Track API requests and bill customers for their usage.">
<nav><a href="/docs">Ledgerly Docs</a> · <a href="/guides">Guides</a> · <a href="/api">API reference</a></nav>
<main>
<h1>Usage-based billing</h1>
<p>Charge customers for each API request. To get started, create a test project and <a href="/docs/api-keys">get your API key</a>.</p>
<h2>1. Create a meter</h2>
<p>Name the event you want to count. Use the same name when you report usage.</p>
<pre>POST /v1/meters
{ "event_name": "api_call" }</pre>
<h2>2. Report usage</h2>
<p>Send an event each time a customer calls your API.</p>
<pre>POST /v1/billing/meter_events
{ "event_name": "api_call", "value": 1 }</pre>
<p>Next, <a href="/docs/pricing">set a price per request</a>.</p>
</main>
<footer>Ledgerly · <a href="/support">Contact support</a></footer>`

function setup() {
  const id = (name) => document.getElementById(name)
  const number = (n) => n.toLocaleString('en-US')
  const item = (tag, text) => {
    const node = document.createElement(tag)
    node.textContent = text
    return node
  }
  let selected = 0
  let result
  let copyTimer
  const select = (i) => {
    selected = i
    const view = result[i]
    for (const [index, button] of [...id('profiles').children].entries()) button.setAttribute('aria-pressed', index === i)
    id('reader-mode').textContent = view.name + ' · ' + view.format
    id('reader-count').textContent = number(view.text.length) + ' of ' + number(view.limit) + ' characters'
    id('reader-trim').textContent = view.omitted ? number(view.omitted) + ' cut off' : 'Fits preview'
    id('reader-trim').classList.toggle('cut', !!view.omitted)
    id('reader-text').textContent = view.text || 'No readable text in this view.'
    id('reader-text').scrollTop = 0
    id('reader-note').textContent = view.note
    id('copy').disabled = !view.text
    id('copy').textContent = 'Copy text'
  }
  function show(page, source, focus = true) {
    result = previews(page)
    id('reader-error').hidden = true
    id('reader-title').textContent = page.title || page.host || 'Untitled page'
    id('reader-origin').textContent = source + ' · ' + page.format
    const stats = [[page.markdown.length, 'characters'], [page.headings, 'headings'], [page.links, 'links']]
    id('reader-stats').replaceChildren(...stats.map(([value, label]) => {
      const stat = item('li', label)
      stat.prepend(item('strong', number(value)))
      return stat
    }))
    id('profiles').replaceChildren(...result.map((view, i) => {
      const button = item('button', view.name)
      button.type = 'button'
      button.append(item('small', view.format))
      button.addEventListener('click', () => select(i))
      return button
    }))
    id('reader-tips').replaceChildren(...recommendations(page, result).map((tip) => item('li', tip)))
    id('results').hidden = false
    select(selected)
    if (focus) {
      id('paste').open = false
      id('reader-title').focus({ preventScroll: true })
      id('results').scrollIntoView({ block: 'nearest' })
    }
  }
  id('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(result[selected].text)
      id('copy').textContent = 'Copied'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(id('reader-text'))
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
      id('copy').textContent = 'Use Ctrl/Cmd + C'
    }
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => { id('copy').textContent = 'Copy text' }, 2500)
  })
  let request
  id('paste-form').addEventListener('submit', (e) => {
    e.preventDefault()
    request?.abort()
    const source = id('source').value.trim()
    if (source) show(extractPage(source), 'Local preview')
    else id('source').focus()
  })
  id('url-form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const button = e.currentTarget.querySelector('button')
    button.disabled = true
    button.textContent = 'Reading…'
    id('reader-error').hidden = true
    request = new AbortController()
    try {
      const raw = id('page-url').value.trim()
      const url = new URL(/^[a-z]+:/i.test(raw) ? raw : 'https://' + raw)
      if (url.protocol !== 'https:' || hasCredentials(url) || url.port) {
        throw new TypeError()
      }
      url.hash = ''
      const response = await fetch('/api/read', {
        method: 'POST', credentials: 'omit', cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: url.href }),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
      })
      const data = await response.json()
      if (response.ok && typeof data.markdown === 'string') show(data, data.host)
      else throw new Error(data.error || 'The page could not be read.')
    } catch (error) {
      if (request.signal.aborted) return
      id('results').hidden = true
      id('reader-error').textContent = error instanceof TypeError ? 'Check the public HTTPS address and remove any credentials.' :
        error.name === 'Error' ? error.message : 'The reader is unavailable. Paste HTML or Markdown instead.'
      id('reader-error').hidden = false
      id('paste').open = true
    } finally {
      button.disabled = false
      button.textContent = 'Read page →'
    }
  })
  show(extractPage(example), 'Example · Ledgerly', false)
}

if (typeof document !== 'undefined' && document.getElementById('reader')) setup()
