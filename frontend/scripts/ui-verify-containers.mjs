// Container flow-view verification (toyrepo dataset).
//
//   node scripts/ui-verify-containers.mjs [outDir]
//
// Same harness conventions as ui-verify.mjs (see its header for CDP gotchas).
// Requires the dev server:  pnpm dev --port 5199 --strictPort
//
// Covers the judge's QA checklist for class containers: plain-card fallback,
// seeded container with method anchoring, roll-up suppression, header-band
// inherits anchoring, container drill, method leaf click, container drag.

import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

const OUT = process.argv[2] ?? 'ui-verify-containers-out'
const APP = 'http://localhost:5199/'
const PORT = 9260 + Math.floor(Math.random() * 20)
mkdirSync(OUT, { recursive: true })

const chrome = spawn(
  '/usr/bin/google-chrome',
  ['--headless=new', `--remote-debugging-port=${PORT}`, '--no-first-run', '--window-size=1600,900', 'about:blank'],
  { stdio: 'ignore' },
)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function getWs() {
  for (let i = 0; i < 30; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page.webSocketDebuggerUrl
    } catch {
      /* booting */
    }
    await sleep(300)
  }
  throw new Error('chrome did not come up')
}

const ws = new WebSocket(await getWs())
await new Promise((r) => (ws.onopen = r))
let mid = 0
const pending = new Map()
const problems = []
const failures = []
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m)
    pending.delete(m.id)
  }
  if (m.method === 'Runtime.exceptionThrown')
    problems.push('exception: ' + JSON.stringify(m.params).slice(0, 300))
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type))
    problems.push(
      m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300),
    )
}
const cdp = (method, params = {}) => {
  const id = ++mid
  ws.send(JSON.stringify({ id, method, params }))
  return new Promise((r) => pending.set(id, r))
}
const evaljs = async (expr) =>
  (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result?.value
const shot = async (name) => {
  const s = await cdp('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(OUT, name), Buffer.from(s.result.data, 'base64'))
  console.log('shot:', name)
}
const expect = (cond, msg) => {
  if (!cond) failures.push(msg)
  console.log((cond ? 'PASS' : 'FAIL') + ': ' + msg)
}
const nodeIds = () =>
  evaljs(`[...document.querySelectorAll('.react-flow__node')].map(n => n.getAttribute('data-id')).sort()`)
const edgeIds = () =>
  evaljs(`[...document.querySelectorAll('.react-flow__edge')].map(n => n.getAttribute('data-id')).sort()`)
const nodeTypeOf = (id) =>
  evaljs(
    `(() => { const el = [...document.querySelectorAll('.react-flow__node')].find(n => n.getAttribute('data-id') === '${id}'); return el ? [...el.classList].find(c => c.startsWith('react-flow__node-'))?.replace('react-flow__node-','') : null })()`,
  )

await cdp('Page.enable')
await cdp('Runtime.enable')
await cdp('Page.navigate', { url: APP })
await sleep(3800)
await evaljs(`window.__graph.getState().setDataset('toyrepo')`)
await sleep(2000)
await shot('c01-toyrepo-root.png')

// ── 1. plain-card fallback: no seeds, no container ──────────────────────────
await evaljs(`window.__graph.getState().drillInto('shapes')`)
await sleep(1600)
await evaljs(`window.__graph.getState().drillInto('shapes.base')`)
await sleep(1600)
expect((await nodeTypeOf('shapes.base.Shape')) === 'card', 'no pins: Shape renders as plain card (cv null)')
await shot('c02-base-plain.png')

// ── 2. seeded container: pin format_area ────────────────────────────────────
await evaljs(`window.__graph.getState().toggleAdded('report.formatter.format_area')`)
await sleep(2200)
const ids4 = await nodeIds()
expect((await nodeTypeOf('shapes.base.Shape')) === 'container', 'pinned caller: Shape renders as container')
expect(ids4.includes('shapes.base.Shape.area'), 'area method card visible inside container')
expect(!ids4.includes('shapes.base.Shape.describe'), 'describe hidden (forward closure only)')
const eids4 = await edgeIds()
expect(
  eids4.some((e) => e && e.includes('format_area__shapes.base.Shape.area__calls')),
  'method-anchored calls edge rendered',
)
expect(
  !eids4.some((e) => e && e.includes('format_area__shapes.base.Shape__calls')),
  'class-anchored L2 rollup suppressed',
)
await shot('c03-base-container.png')

// ── 3. inherits anchors at header band; unseeded class stays plain ─────────
await evaljs(`window.__graph.getState().toggleAdded('shapes.circle.Circle')`)
await sleep(2200)
expect((await nodeTypeOf('shapes.circle.Circle')) === 'card', 'Circle (no in-scope method edges) stays a plain card')
const eids5 = await edgeIds()
expect(
  eids5.some((e) => e && e.includes('Circle__shapes.base.Shape__inherits')),
  'inherits edge to container rendered (band anchor)',
)
await shot('c04-inherits-band.png')

// ── 4. container drill (click behavior via store, then real click) ─────────
await evaljs(`window.__graph.getState().setTooltip(null); window.__graph.getState().goToCrumb(-1)`)
await sleep(1200)
await evaljs(`window.__graph.getState().drillInto('shapes.circle')`)
await sleep(1400)
await evaljs(`window.__graph.getState().toggleAdded('main.dispatch')`)
await sleep(2200)
expect((await nodeTypeOf('shapes.circle.Circle')) === 'container', 'Circle container when dispatch pinned')
const ids6 = await nodeIds()
expect(ids6.includes('shapes.circle.Circle.area'), 'Circle.area visible (dict-dispatch edge)')
expect(!ids6.includes('shapes.circle.Circle.__init__'), '__init__ hidden')
await shot('c05-circle-container.png')

// real click on the container header → drills into the class
const header = await evaljs(`(() => {
  const el = [...document.querySelectorAll('.react-flow__node')].find(n => n.getAttribute('data-id') === 'shapes.circle.Circle')
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + 14 }
})()`)
if (header) {
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: header.x, y: header.y, button: 'left', clickCount: 1 })
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: header.x, y: header.y, button: 'left', clickCount: 1 })
  await sleep(1800)
}
const path6 = await evaljs(`window.__graph.getState().path.join('/')`)
expect(path6.endsWith('shapes.circle/shapes.circle.Circle'), `container click drilled into class (path=${path6})`)
const ids7 = await nodeIds()
expect(
  ids7.includes('shapes.circle.Circle.area') && ids7.includes('shapes.circle.Circle.__init__'),
  'class view shows ALL methods',
)
await shot('c06-class-drill.png')

// ── 5. method click opens side panel ────────────────────────────────────────
await evaljs(`window.__graph.getState().back()`)
await sleep(1400)
await evaljs(`window.__graph.getState().toggleAdded('main.dispatch')`)
await sleep(2200)
const method = await evaljs(`(() => {
  const el = [...document.querySelectorAll('.react-flow__node')].find(n => n.getAttribute('data-id') === 'shapes.circle.Circle.area')
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
})()`)
if (method) {
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: method.x, y: method.y, button: 'left', clickCount: 1 })
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: method.x, y: method.y, button: 'left', clickCount: 1 })
  await sleep(1200)
}
const sel = await evaljs(`window.__graph.getState().selectedId`)
expect(sel === 'shapes.circle.Circle.area', `method click opens side panel (selectedId=${sel})`)
const path8 = await evaljs(`window.__graph.getState().path.join('/')`)
expect(path8.endsWith('shapes.circle'), `method click did NOT drill (path=${path8})`)
await shot('c07-method-panel.png')

// ── 5b. upward internal edge: pin describe → describe + area rows, edge drawn
await evaljs(`window.__graph.getState().setTooltip(null); window.__graph.getState().goToCrumb(-1)`)
await sleep(1200)
await evaljs(`window.__graph.getState().drillInto('shapes')`)
await sleep(1400)
await evaljs(`window.__graph.getState().drillInto('shapes.base')`)
await sleep(1400)
await evaljs(`window.__graph.getState().toggleAdded('shapes.base.Shape.describe')`)
await sleep(2200)
const idsI = await nodeIds()
expect(
  idsI.includes('shapes.base.Shape.area') && idsI.includes('shapes.base.Shape.describe'),
  'pinned describe: both method rows visible',
)
const internalPath = await evaljs(`(() => {
  const el = [...document.querySelectorAll('.react-flow__edge')].find(n => (n.getAttribute('data-id') || '').includes('describe__shapes.base.Shape.area__calls'))
  return el ? el.querySelector('path')?.getAttribute('d') : null
})()`)
expect(internalPath != null, 'internal describe→area edge rendered')
// bends must fit in the 12px inter-row gap: no horizontal run deeper than
// 6px from the handle rows (offset 5 in GraphCanvas)
await shot('c09-internal-edge.png')
await evaljs(`window.__graph.getState().toggleAdded('shapes.base.Shape.describe')`)
await sleep(1600)

// back to circle view for the drag scenario
await evaljs(`window.__graph.getState().goToCrumb(-1)`)
await sleep(1200)
await evaljs(`window.__graph.getState().drillInto('shapes.circle')`)
await sleep(1400)
await evaljs(`window.__graph.getState().toggleAdded('main.dispatch')`)
await sleep(2200)

// ── 6. container drag: methods move with the box ────────────────────────────
await evaljs(`window.__graph.getState().selectLeaf(null)`)
await sleep(600)
const cbox = await evaljs(`(() => {
  const el = [...document.querySelectorAll('.react-flow__node')].find(n => n.getAttribute('data-id') === 'shapes.circle.Circle')
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + 12 }
})()`)
if (cbox) {
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: cbox.x, y: cbox.y, button: 'left', clickCount: 1 })
  for (let i = 1; i <= 10; i++)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cbox.x + i * 12, y: cbox.y + i * 8, button: 'left' })
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cbox.x + 120, y: cbox.y + 80, button: 'left', clickCount: 1 })
  await sleep(900)
}
const together = await evaljs(`(() => {
  const c = [...document.querySelectorAll('.react-flow__node')].find(n => n.getAttribute('data-id') === 'shapes.circle.Circle')
  const m = [...document.querySelectorAll('.react-flow__node')].find(n => n.getAttribute('data-id') === 'shapes.circle.Circle.area')
  if (!c || !m) return null
  const cr = c.getBoundingClientRect(); const mr = m.getBoundingClientRect()
  return mr.x > cr.x && mr.x + mr.width < cr.x + cr.width + 1 && mr.y > cr.y
})()`)
expect(together === true, 'after drag, method card still inside container bounds')
await shot('c08-drag.png')

console.log('---')
for (const p of problems) console.log('console-problem:', p)
console.log(failures.length === 0 && problems.length === 0 ? 'ALL GREEN' : `${failures.length} failures, ${problems.length} console problems`)
chrome.kill()
process.exit(failures.length === 0 && problems.length === 0 ? 0 : 1)
