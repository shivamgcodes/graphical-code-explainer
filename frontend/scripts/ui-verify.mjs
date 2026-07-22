// Headless UI verification harness for the graph explorer.
//
//   node scripts/ui-verify.mjs [outDir]
//
// Boots headless Chrome over CDP against a dev server on :5199, drives the app
// through the standard scenario suite (drill levels, both datasets, pin/unpin,
// drag, determinism across reloads), saves a screenshot per scenario, captures
// every console error/warning, and exits non-zero if any fired.
//
// The app must be running first:  pnpm dev --port 5199 --strictPort
//
// Driving the app: the zustand store is exposed as window.__graph in dev.
// Useful calls (via Runtime.evaluate):
//   window.__graph.getState().drillInto('model')          // descend into a node
//   window.__graph.getState().goToCrumb(-1)               // back to the root level
//   window.__graph.getState().setDataset('frontend')      // 'nanoformer' | 'frontend'
//   window.__graph.getState().toggleAdded(id)             // pin/unpin a foreign node
//   window.__graph.getState().jumpToNode(id)              // search-jump + focus ring
//   window.__graph.getState().setTooltip(null)            // clear a stuck hover card
// Node ids are dot paths: 'model', 'model.embeddings', 'model.embeddings.token_embedding'.
//
// CDP notes: Runtime.evaluate values live at result.result.value (returnByValue).
// Real clicks/drags go through Input.dispatchMouseEvent at coordinates read from
// getBoundingClientRect — never el.click(), React Flow needs real pointer events.

import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

const OUT = process.argv[2] ?? 'ui-verify-out'
const APP = 'http://localhost:5199/'
const PORT = 9235 + Math.floor(Math.random() * 20) // avoid clashing with parallel runs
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
      /* chrome still booting */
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
const load = async () => {
  await cdp('Page.navigate', { url: APP })
  await sleep(3800) // app boot + fonts + ELK layout + camera settle
}
const drill = async (id) => {
  await evaljs(`window.__graph.getState().drillInto('${id}')`)
  await sleep(1600)
}
const root = async () => {
  await evaljs(`window.__graph.getState().setTooltip(null); window.__graph.getState().goToCrumb(-1)`)
  await sleep(1200)
}
const nodePositions = () =>
  evaljs(
    `[...document.querySelectorAll('.react-flow__node')].map(n => n.getAttribute('data-id') + '@' + n.style.transform).sort().join('|')`,
  )

await cdp('Page.enable')
await cdp('Runtime.enable')

// ── scenario suite ──────────────────────────────────────────────────────────
await load()
const posA = await nodePositions()
await shot('01-root.png')

await drill('model')
await shot('02-model.png') // docked call-sites box on transformer_block

await drill('model.embeddings')
await shot('03-embeddings.png') // 2 methods + call-sites box

// drag a card ~150px: its box must follow, the edge must fall back cleanly
const card = await evaljs(`(() => {
  const el = [...document.querySelectorAll('.react-flow__node')].find(n => n.getAttribute('data-id') === 'model.embeddings.token_embedding')
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + 20 }
})()`)
if (card) {
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: card.x, y: card.y, button: 'left', clickCount: 1 })
  for (let i = 1; i <= 10; i++)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: card.x + i * 14, y: card.y + i * 9, button: 'left' })
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: card.x + 140, y: card.y + 90, button: 'left', clickCount: 1 })
  await sleep(900)
}
await shot('04-drag.png')

// pin + unpin: extend placeholder appears; unpin must reframe the shrunk view
await root()
await drill('model')
await evaljs(`window.__graph.getState().toggleAdded('tokenizer.bpe.encode')`)
await sleep(1800)
await shot('05-pinned.png')
await evaljs(`window.__graph.getState().toggleAdded('tokenizer.bpe.encode')`)
await sleep(1800)
await shot('06-unpinned.png')

// second dataset
await evaljs(`window.__graph.getState().setDataset('frontend')`)
await sleep(2200)
await shot('07-frontend-root.png')
await drill('lib')
await drill('lib.store')
await shot('08-frontend-libstore.png')

// determinism: two fresh loads must be pixel-identical at the root
await evaljs(`window.__graph.getState().setDataset('nanoformer')`)
await sleep(2200)
await load()
const posB = await nodePositions()
await load()
const posC = await nodePositions()
const deterministic = posA === posB && posB === posC
console.log('deterministic:', deterministic)
if (!deterministic) problems.push('layout not deterministic across reloads')

console.log(problems.length ? `PROBLEMS (${problems.length}):` : 'no console problems')
for (const p of [...new Set(problems)].slice(0, 20)) console.log(' -', p)
ws.close()
chrome.kill()
process.exit(problems.length ? 1 : 0)
