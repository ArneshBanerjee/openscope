const repository = 'https://github.com/ArneshBanerjee/openscope'
const brand = '<a class="os-brand" href="/"><img width="30" height="30" src="/favicon.svg" alt="">OpenScope</a>'
const markdown = (location.pathname === '/' ? '/index' : location.pathname.replace(/\.html$/, '')) + '.md'
const github = '<svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.49c-2.23.48-2.7-1.07-2.7-1.07-.36-.93-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.22.83 1.22.83.71 1.23 1.88.88 2.34.67.07-.52.28-.88.51-1.08-1.77-.2-3.64-.89-3.64-3.96 0-.88.31-1.59.82-2.15-.08-.21-.36-1.02.08-2.13 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.03 2.2-.82 2.2-.82.44 1.11.16 1.92.08 2.13.51.56.82 1.27.82 2.15 0 3.08-1.87 3.75-3.65 3.95.29.25.54.74.54 1.49v2.32c0 .21.15.45.55.38A8 8 0 0 0 8 0Z"/></svg>'

class SiteHeader extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `<header class="os-wrap">
      ${brand}
      <button class="os-menu" aria-controls="os-links" aria-expanded="false">Menu</button>
      <nav id="os-links" aria-label="Site">
        <a href="/#product">Product</a><a href="/fetch-as-agent">Fetch as Agent</a><a href="/benchmark">Benchmark</a><a href="/blog">Guides</a>
      </nav>
      <a class="os-gh" href="${repository}">${github} GitHub <span aria-hidden="true">↗</span></a>
      <a class="os-btn small" href="/#start">Get started</a>
    </header>`
    const toggle = this.querySelector('button')
    const close = () => toggle.setAttribute('aria-expanded', 'false')
    toggle.onclick = () => toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'))
    this.querySelector('nav').onclick = close
    this.querySelectorAll('nav a').forEach(a => {
      if (location.pathname !== '/' && a.pathname === location.pathname) a.setAttribute('aria-current','page')
    })
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close() })
  }
}

class SiteFooter extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `<footer class="os-wrap">
      <div>${brand}<p>Built by <a href="https://arneshbanerjee.dev">Arnesh Banerjee</a> · MIT license</p></div>
      <nav aria-label="More resources">
        <a href="/#faq">FAQ</a><a href="${repository}/blob/main/docs/GUIDE.md">Docs</a>
        <a href="/llms.txt">llms.txt</a><a href="${repository}/issues">Feedback ↗</a>
      </nav>
      <button class="os-view" aria-haspopup="dialog"><span aria-hidden="true">⌘</span> Agent view</button>
      <dialog class="os-markdown" aria-label="Agent view">
        <div><b>Agent view</b><a class="os-source">Raw Markdown ↗</a><button autofocus>Close ×</button></div>
        <pre tabindex="0"></pre>
      </dialog>
    </footer>`
    const dialog = this.querySelector('dialog')
    const text = this.querySelector('pre')
    this.querySelector('.os-source').href = markdown
    this.querySelector('.os-view').onclick = async () => {
      dialog.showModal()
      text.textContent = 'Loading…'
      try {
        const response = await fetch(markdown)
        if (!response.ok) throw Error()
        text.textContent = await response.text()
      } catch {
        text.textContent = 'Could not load Markdown. Try the raw link above.'
      }
    }
    dialog.querySelector('button').onclick = () => dialog.close()
  }
}
customElements.define('site-header', SiteHeader)
customElements.define('site-footer', SiteFooter)
