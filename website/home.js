const stages = [...document.querySelectorAll('#stages button')]
const svg = document.querySelector('#stream')
const explanations = [
  '1,248 agent sessions reached the product.',
  '986 sessions opened a guide or API reference.',
  '742 sessions reached the install step.',
  '518 sessions completed sign-in.',
  '286 sessions paid, generating $14,014 in revenue.',
]
const pause = document.querySelector('#pause')
let reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
let active = 0

// Each band follows a cohort of sample sessions. Some strands stop at each milestone.
function draw() {
  const mobile = svg.clientWidth < 700
  const width = 1400
  const xs = stages.map(b => {
    const box = b.getBoundingClientRect()
    return (box.left + box.width / 2) * width / svg.clientWidth
  })
  const nodes = [-85, ...xs, width + 85]
  const profiles = [
    { color: '#008d79', y: [20, 57, 131, 80, 136, 99, 56] },
    { color: '#457aee', y: [188, 111, 75, 130, 84, 115, 142] },
    { color: '#8963da', y: [55, 154, 101, 157, 101, 132, 100] },
    { color: '#d69a32', y: [235, 192, 174, 106, 151, 149, 181] },
  ]
  let seed = 512
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const paths = []
  const dots = []
  const endCounts = [40, 32, 24, 17, 10]
  for (const profile of profiles) {
    for (let i = 0; i < 40; i++) {
      const stop = endCounts.findIndex(n => i >= n)
      const end = stop < 0 ? 6 : stop
      const offset = (i % 5 + random()) / 5 - .5
      const y = profile.y.map((value, j) => value + offset * [130,47,38,31,21,15,112][j] + (random()-.5)*8)
      let d = 'M' + nodes[0] + ' ' + y[0]
      for (let j=1; j<=end; j++) {
        const left = nodes[j-1], right = nodes[j]
        const inset = (right - left) * (.38 + random()*.26)
        d += ' C' + (left + inset) + ' ' + y[j-1] + ' ' + (right - inset) + ' ' + y[j] + ' ' + right + ' ' + y[j]
      }
      paths.push(`<path stroke="${profile.color}" stroke-opacity="${end===6?.4:.22}" stroke-width="${mobile?.8:1.1}" d="${d}" vector-effect="non-scaling-stroke"/>`)
      if (i % 5 === 0) {
        const seconds = 1.8 * end + 2 * random()
        dots.push(`<ellipse rx="${mobile?9:3.8}" ry="${mobile?4:3.8}" fill="${profile.color}" stroke="white" stroke-width="1.1" vector-effect="non-scaling-stroke"><animateMotion dur="${seconds}s" begin="-${random()*seconds}s" repeatCount="indefinite" path="${d}"/></ellipse>`)
      }
    }
  }
  const guides = xs.map(x => `<path d="M${x} 0V232" stroke="#739c95" stroke-opacity=".46" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>`)
  svg.innerHTML = guides.join('') + '<g fill="none">' + paths.join('') + '</g>' + dots.join('')
  if (reduced) svg.pauseAnimations()
  select(active)
}
function select(index) {
  active = index
  stages.forEach((button,i) => {
    button.setAttribute('aria-pressed', String(i === index))
    svg.children[i].setAttribute('stroke-opacity',i === index ? '1' : '.46')
  })
  document.querySelector('#explain').textContent = explanations[index]
}
stages.forEach((button,i) => {
  button.onclick = () => select(i)
  button.onpointerenter = () => select(i)
  button.onfocus = () => select(i)
})
pause.hidden = reduced
pause.onclick = () => {
  reduced = !reduced
  if (reduced) svg.pauseAnimations()
  else svg.unpauseAnimations()
  const label = reduced ? 'Resume animation' : 'Pause animation'
  pause.setAttribute('aria-label',label)
  pause.title = label
  pause.querySelector('path').setAttribute('d', reduced ? 'M3 1 13 7 3 13Z' : 'M3 2h3v10H3zm5 0h3v10H8z')
}
new ResizeObserver(draw).observe(svg)

const captions = {
  overview: 'Compare conversion, stated tasks and the fixes that could recover the most revenue.',
  discovery: 'See what agents searched for, which links they opened and where a redirect helped.',
  session: 'Trace one request at a time to see which call failed and what the agent tried next.',
  experiments: 'Compare the same task on two deployments. Keep observed results separate from self-reports.',
}
const tabs = document.querySelectorAll('.tour-nav button')
tabs.forEach(b => b.onclick = () => {
  const slug = b.dataset.page
  const img = document.querySelector('#screen')
  document.querySelector('.window source').srcset = '/assets/' + slug + '-mobile.png'
  img.src = '/assets/' + slug + '.png'
  img.alt = b.textContent + ' in the OpenScope demo workspace'
  document.querySelector('#caption').textContent = captions[slug]
  tabs.forEach(other => other.setAttribute('aria-pressed', String(other === b)))
})
document.querySelector('#copy-start').onclick = async e => {
  const button = e.currentTarget
  const code = document.querySelector('#commands')
  try {
    await navigator.clipboard.writeText(code.textContent)
    button.textContent = 'Copied ✓'
  } catch {
    window.getSelection().selectAllChildren(code)
    button.textContent = 'Selected for copying'
  }
  setTimeout(() => { button.textContent = 'Copy commands' }, 2000)
}
