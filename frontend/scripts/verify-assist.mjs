// End-to-end UI check for AI Assist (no API key needed — backend absent on purpose).
//   pnpm dev --port 5199 --strictPort   (must be running)
//   node scripts/verify-assist.mjs [outDir]
// Covers: ✨ toggle + dock, Flows rail tab (empty + populated via a mock flow),
// flow-step pin/navigate interactions, chat error path when the proxy is down.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

const OUT = process.argv[2] ?? 'ui-verify-out/assist'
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
  if (m.method === 'Runtime.consoleAPICalled' && ['error'].includes(m.params.type))
    problems.push('error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300))
}
const cdp = (method, params = {}) => {
  const id = ++mid
  ws.send(JSON.stringify({ id, method, params }))
  return new Promise((r) => pending.set(id, r))
}
const evaljs = async (expr) =>
  (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.result?.value
const shot = async (name) => {
  const s = await cdp('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(OUT, name), Buffer.from(s.result.data, 'base64'))
  console.log('shot:', name)
}
const check = (cond, msg) => {
  console.log(cond ? 'ok:' : 'FAIL:', msg)
  if (!cond) problems.push(msg)
}

await cdp('Page.enable')
await cdp('Runtime.enable')
await cdp('Page.navigate', { url: APP })
await sleep(3800)
await evaljs(`window.__graph.getState().setDataset('novapilot')`)
await sleep(2500)
await evaljs(`try { localStorage.clear() } catch {}`)

// 1. ✨ toggle opens the dock.
check(await evaljs(`Boolean(window.__assist)`), 'window.__assist dev hook present')
await evaljs(`document.querySelector('button[aria-label="Toggle AI assistant"]').click()`)
await sleep(600)
check(await evaljs(`window.__assist.getState().open === true`), 'dock open after toggle')
check(
  (await evaljs(`document.body.innerText.includes('Ask me to explain')`)) === true,
  'onboarding copy visible in empty dock',
)
await shot('01-dock-open.png')

// 2. Flows tab: empty state, then a mock flow with real node ids.
await evaljs(`window.__assist.getState().setRailTab('flows')`)
await sleep(400)
check(await evaljs(`document.body.innerText.includes('No execution flows yet')`), 'flows empty state')
const flowIds = await evaljs(`(() => {
  const idx = window.__graph.getState().index
  // pick a real leaf function + its parent chain from the loaded graph
  const fn = idx.graph.nodes.filter((n) => n.type === 'function' && n.children.length === 0).slice(0, 3).map((n) => n.id)
  return fn
})()`)
check(Array.isArray(flowIds) && flowIds.length >= 3, `found sample node ids: ${JSON.stringify(flowIds)}`)
await evaljs(`window.__assist.getState().addFlow({
  id: 'flow_test_1',
  title: 'Execution flow · test()',
  entryNodeId: ${JSON.stringify(flowIds[0])},
  createdAt: new Date().toISOString(),
  steps: [{
    seq: 1, nodeId: ${JSON.stringify(flowIds[0])}, label: 'entry()', kind: 'call', confidence: 'EXTRACTED',
    children: [
      { seq: 2, nodeId: ${JSON.stringify(flowIds[1])}, label: 'step_two()', kind: 'call', confidence: 'EXTRACTED', note: '×3', children: [] },
      { seq: 3, nodeId: ${JSON.stringify(flowIds[2])}, label: 'step_three()', kind: 'branch', confidence: 'INFERRED', note: 'if error', children: [] },
      { seq: 4, nodeId: null, label: 'json.dumps()', kind: 'call', confidence: 'EXTRACTED', children: [] },
    ],
  }],
})`)
await sleep(600)
check(await evaljs(`window.__assist.getState().railTab === 'flows'`), 'addFlow switched rail to flows tab')
check(await evaljs(`document.body.innerText.includes('step_two()')`), 'flow tree renders steps')
await shot('02-flow-tree.png')

// 3. Click a step row → pins the node; the pin must land in useGraph.addedIds.
const stepClicked = await evaljs(`(() => {
  const rows = [...document.querySelectorAll('button')].filter((b) => b.textContent.includes('step_two()'))
  if (!rows.length) return false
  rows[0].click()
  return true
})()`)
check(stepClicked, 'clicked a flow step row')
await sleep(600)
check(
  await evaljs(`window.__graph.getState().addedIds.includes(${JSON.stringify(flowIds[1])})`),
  'click pinned the step node into the view',
)
// Pin-click must also center + pulse the node (focusId) so it visibly lands.
check(
  await evaljs(`window.__graph.getState().focusId === ${JSON.stringify(flowIds[1])}`),
  'pin-click set focusId (center + pulse feedback)',
)
check(
  await evaljs(`[...document.querySelectorAll('button')].some((b) => (b.title ?? '').startsWith('Pinned —'))`),
  'pinned row tooltip announces the unpin action',
)
await shot('03-step-pinned.png')

// 3b. Second click on the same row unpins (toggle), camera-passive.
await evaljs(`[...document.querySelectorAll('button')].filter((b) => b.textContent.includes('step_two()'))[0].click()`)
await sleep(600)
check(
  await evaljs(`!window.__graph.getState().addedIds.includes(${JSON.stringify(flowIds[1])})`),
  'second click unpinned the step node',
)

// 4. Chat send with the proxy down → error state, no crash.
// Only meaningful when the backend is actually absent — skip if it's live
// (a live proxy would make this a real, billed API call).
const proxyUp = await evaljs(
  `fetch('/api/health').then((r) => r.ok).catch(() => false)`,
)
if (proxyUp) {
  console.log('skip: proxy is running on :8000 — skipping proxy-down error-path check')
} else {
await evaljs(`(() => {
  const ta = document.querySelector('textarea')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  setter.call(ta, 'what is this repo?')
  ta.dispatchEvent(new Event('input', { bubbles: true }))
})()`)
await sleep(200)
await evaljs(`(() => {
  const ta = document.querySelector('textarea')
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
})()`)
await sleep(3000)
const st = await evaljs(`window.__assist.getState().status`)
check(st === 'error', `proxy-down send lands in error state (got '${st}')`)
check(
  await evaljs(`window.__assist.getState().apiMessages.length === 1`),
  'conversation kept the user turn, no dangling assistant turn',
)
await shot('04-proxy-error.png')
}

// 5. Persistence: flows survive a reload (localStorage per dataset).
await cdp('Page.navigate', { url: APP })
await sleep(3800)
await evaljs(`window.__graph.getState().setDataset('novapilot')`)
await sleep(2000)
check(
  await evaljs(`window.__assist.getState().flows.some((f) => f.id === 'flow_test_1')`),
  'flow survived reload via localStorage',
)

if (problems.length) {
  console.log('PROBLEMS:')
  for (const p of problems) console.log(' -', p)
}
chrome.kill()
process.exit(problems.length ? 1 : 0)
