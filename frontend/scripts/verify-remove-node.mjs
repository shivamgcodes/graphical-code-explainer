// One-off check for right-click node removal + the restore chip.
//   pnpm dev --port 5199 --strictPort   (must be running)
//   node scripts/verify-remove-node.mjs [outDir]
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

const OUT = process.argv[2] ?? 'ui-verify-out/remove-node'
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
const cardCount = () => evaljs(`document.querySelectorAll('.react-flow__node').length`)

await cdp('Page.enable')
await cdp('Runtime.enable')
await cdp('Page.navigate', { url: APP })
await sleep(3800)

await evaljs(`window.__graph.getState().setDataset('novapilot')`)
await sleep(2500)

console.log('cards before:', await cardCount())
await shot('01-before.png')

// Real right-click on the first card node (DOM contextmenu, not a store call).
const removedId = await evaljs(`(() => {
  const el = document.querySelector('.react-flow__node')
  const id = el?.dataset.id ?? null
  if (el) {
    const r = el.getBoundingClientRect()
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }))
  }
  return id
})()`)
await sleep(2500) // re-layout without the node
console.log('right-clicked:', removedId, '→ cards:', await cardCount())
console.log('store hiddenIds:', JSON.stringify(await evaljs(`window.__graph.getState().hiddenIds`)))
const stillThere = await evaljs(`Boolean(document.querySelector('.react-flow__node[data-id=${JSON.stringify(removedId)}]'))`)
if (stillThere) problems.push('removed node still rendered: ' + removedId)
await shot('02-after-remove.png')

// Removal persists across drill: drill into another package and back.
await evaljs(`window.__graph.getState().drillInto('autofix')`)
await sleep(2200)
await evaljs(`window.__graph.getState().back()`)
await sleep(2200)
const backThere = await evaljs(`Boolean(document.querySelector('.react-flow__node[data-id=${JSON.stringify(removedId)}]'))`)
if (backThere) problems.push('removed node reappeared after drill/back: ' + removedId)
await shot('03-after-drill-back.png')

// Restore chip brings it back.
const chipClicked = await evaljs(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Restore'))
  if (b) b.click()
  return Boolean(b)
})()`)
if (!chipClicked) problems.push('restore chip not found')
await sleep(2500)
const restored = await evaljs(`Boolean(document.querySelector('.react-flow__node[data-id=${JSON.stringify(removedId)}]'))`)
if (!restored) problems.push('node did not come back after Restore')
console.log('restored:', restored, '→ cards:', await cardCount())
await shot('04-after-restore.png')

if (problems.length) {
  console.log('PROBLEMS:')
  for (const p of problems) console.log(' -', p)
}
chrome.kill()
process.exit(problems.length ? 1 : 0)
