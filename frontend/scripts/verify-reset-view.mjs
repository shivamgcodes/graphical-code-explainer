// One-off check for the reset-view button: remove nodes (camera stays), drag a
// card, then reset → drags cleared + camera re-frames.
//   node scripts/verify-reset-view.mjs [outDir]   (dev server on :5199)
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

const OUT = process.argv[2] ?? 'ui-verify-out/reset-view'
const APP = 'http://localhost:5199/'
const PORT = 9235 + Math.floor(Math.random() * 20)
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
    } catch {}
    await sleep(300)
  }
  throw new Error('chrome did not come up')
}

const ws = new WebSocket(await getWs())
await new Promise((r) => (ws.onopen = r))
let mid = 0
const pending = new Map()
const problems = []
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m)
    pending.delete(m.id)
  }
  if (m.method === 'Runtime.exceptionThrown')
    problems.push('exception: ' + JSON.stringify(m.params).slice(0, 300))
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type))
    problems.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300))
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
const viewport = () =>
  evaljs(`document.querySelector('.react-flow__viewport').style.transform`)

await cdp('Page.enable')
await cdp('Runtime.enable')
await cdp('Page.navigate', { url: APP })
await sleep(3800)

await evaljs(`window.__graph.getState().setDataset('novapilot')`)
// Wait until the layout, node commit, and camera animation have all settled:
// the viewport transform must hold still across a full second.
let vpPrev = ''
for (let i = 0; i < 30; i++) {
  await sleep(1000)
  const v = await viewport()
  if (v && v === vpPrev) break
  vpPrev = v
}
await shot('01-initial.png')
const vp0 = await viewport()

// Remove two nodes via real right-clicks — camera must NOT move.
for (let i = 0; i < 2; i++) {
  await evaljs(`(() => {
    const el = document.querySelector('.react-flow__node')
    const r = el.getBoundingClientRect()
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.x + 5, clientY: r.y + 5 }))
  })()`)
  await sleep(2000)
}
const vp1 = await viewport()
if (vp0 !== vp1) problems.push(`camera moved on removal: ${vp0} → ${vp1}`)
console.log('camera stayed after removals:', vp0 === vp1)
await shot('02-after-removals.png')

// Simulate a manual drag override + a pinned node, then hit reset.
await evaljs(`(() => {
  const st = window.__graph.getState()
  const id = document.querySelector('.react-flow__node').dataset.id
  st.setManualPosition(id, { x: -800, y: -800 })
  // Pin some deeper node into the view (Ctrl-click equivalent).
  const pin = st.index.graph.nodes.find((n) => n.level === 2)
  if (pin) st.toggleAdded(pin.id)
})()`)
await sleep(2000)
const before = await evaljs(`(() => {
  const st = window.__graph.getState()
  return { hidden: [...st.hiddenIds], added: [...st.addedIds] }
})()`)
await evaljs(`document.querySelector('button[aria-label^="Reset view"]').click()`)
await sleep(1800)
// Reset must be camera/positions ONLY: pins stay pinned, removed stay removed.
const after = await evaljs(`(() => {
  const st = window.__graph.getState()
  return { hidden: [...st.hiddenIds], added: [...st.addedIds] }
})()`)
if (JSON.stringify(before) !== JSON.stringify(after))
  problems.push(`reset changed pins/removals: ${JSON.stringify(before)} → ${JSON.stringify(after)}`)
if (before.hidden.length !== 2 || before.added.length !== 1)
  problems.push(`unexpected pre-reset state: ${JSON.stringify(before)}`)
console.log('pins/removals preserved across reset:', JSON.stringify(after))
const vp2 = await viewport()
if (vp1 === vp2) problems.push('camera did not move on reset')
const manualLeft = await evaljs(`Object.keys(window.__graph.getState().manualPositions).length`)
if (manualLeft !== 0) problems.push('manual positions not cleared: ' + manualLeft)
console.log('reset reframed:', vp1 !== vp2, '· manual cleared:', manualLeft === 0)
await shot('03-after-reset.png')

if (problems.length) {
  console.log('PROBLEMS:')
  for (const p of problems) console.log(' -', p)
}
chrome.kill()
process.exit(problems.length ? 1 : 0)
