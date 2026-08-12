// One-off check for the "Labels on hover only" setting.
//   pnpm dev --port 5199 --strictPort   (must be running)
//   node scripts/verify-edge-label-toggle.mjs [outDir]
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

const OUT = process.argv[2] ?? 'ui-verify-out/edge-label-toggle'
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
const pillCount = () =>
  evaljs(`document.querySelectorAll('.react-flow__edgelabel-renderer > div').length`)

await cdp('Page.enable')
await cdp('Runtime.enable')
await cdp('Page.navigate', { url: APP })
await sleep(3800)

await evaljs(`window.__graph.getState().setDataset('novapilot')`)
await sleep(2500)
await evaljs(`window.__graph.getState().drillInto('autofix')`)
await sleep(2200)

console.log('pills (labels on):', await pillCount())
await shot('01-labels-on.png')

await evaljs(`window.__graph.getState().setSetting('edgeLabelsOnHover', true)`)
await sleep(3000) // re-layout without label boxes + camera reframe
console.log('pills (hover-only, no hover):', await pillCount())
await shot('02-hover-only-idle.png')

// Hover a node that has edges: pick the first edge's source.
const hoverId = await evaljs(`(() => {
  const st = window.__graph.getState()
  return st.flowEdges?.[0]?.data?.source ?? null
})()`)
const target = hoverId ?? 'autofix.changes'
await evaljs(`window.__graph.getState().setHovered(${JSON.stringify(target)})`)
await sleep(600)
console.log('hovered:', target, '→ pills:', await pillCount())
await shot('03-hover-node.png')

await evaljs(`window.__graph.getState().setHovered(null)`)
await sleep(400)
console.log('unhovered → pills:', await pillCount())

// Settings menu open (visual check of the new toggle)
await evaljs(`document.querySelector('button[aria-label="View settings"]').dispatchEvent(new MouseEvent('mousedown', {bubbles:true})); document.querySelector('button[aria-label="View settings"]').click()`)
await sleep(400)
await shot('04-settings-menu.png')

if (problems.length) {
  console.log('PROBLEMS:')
  for (const p of problems) console.log(' -', p)
}
chrome.kill()
process.exit(problems.length ? 1 : 0)
