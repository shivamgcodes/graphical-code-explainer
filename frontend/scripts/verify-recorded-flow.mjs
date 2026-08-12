// End-to-end check for RECORDED execution flows (traces/ → /api/traces → FlowsTab).
//   pnpm dev --port 5199 --strictPort   (must be running)
//   uvicorn backend.assist_server:app --port 8000  (optional — real-fetch check skipped if down)
//   node scripts/verify-recorded-flow.mjs [outDir]
// Covers: auto-fetch + merge of real trace files for toyrepo, Jaeger-style
// run-coverage chips on branch steps, ×N counts, recursion marker, RECORDED badge.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

const OUT = process.argv[2] ?? 'ui-verify-out/recorded-flow'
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
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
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
await evaljs(`window.__graph.getState().setDataset('toyrepo')`)
await sleep(2500)

// 1. Real path: /api/traces/toyrepo auto-fetched + merged on dataset load.
const proxyUp = await evaljs(`fetch('/api/health').then((r) => r.ok).catch(() => false)`)
if (proxyUp) {
  check(
    await evaljs(`window.__assist.getState().recordedFlows.length === 1`),
    'recorded flow auto-loaded from /api/traces on dataset swap',
  )
  check(
    await evaljs(`(window.__assist.getState().recordedFlows[0]?.runs ?? []).length >= 2`),
    'both trace files merged into one flow',
  )
} else {
  console.log('skip: assist server not on :8000 — real-fetch check skipped')
}

// 2. Deterministic merge check via the dev hook: two runs sharing a trunk,
//    diverging on one branch each, plus a loop count and a recursion fold.
const mergedShape = await evaljs(`(() => {
  const runA = { version: 1, repo: 'toyrepo', name: 'run-A', command: 'a', recordedAt: '2026-07-30T10:00:00Z',
    roots: [{ nodeId: 'report.builder.build_report', label: 'build_report()', count: 1, children: [
      { nodeId: 'report.formatter.format_area', label: 'format_area()', count: 3, children: [] },
      { nodeId: 'shapes.circle.Circle.area', label: 'Circle.area()', count: 1, recursion: true, children: [] },
    ]}] }
  const runB = { version: 1, repo: 'toyrepo', name: 'run-B', command: 'b', recordedAt: '2026-07-30T11:00:00Z',
    roots: [{ nodeId: 'report.builder.build_report', label: 'build_report()', count: 1, children: [
      { nodeId: 'report.formatter.format_area', label: 'format_area()', count: 1, children: [] },
      { nodeId: 'shapes.square.Square.area', label: 'Square.area()', count: 1, children: [] },
    ]}] }
  const flow = window.__assistMergeRuns([runA, runB], 'toyrepo')
  window.__assist.getState().setRecordedFlows([flow])
  window.__assist.getState().setActiveFlow(flow.id)
  const root = flow.steps[0]
  return {
    runs: flow.runs, source: flow.source,
    rootRuns: root.runs ?? null,                       // trunk → undefined (all runs)
    kids: root.children.map((c) => ({ label: c.label, runs: c.runs ?? null, note: c.note ?? null, rec: c.recursion ?? false, conf: c.confidence })),
  }
})()`)
check(mergedShape.source === 'recorded' && mergedShape.runs.length === 2, 'merge produced a 2-run recorded flow')
check(mergedShape.rootRuns === null, 'shared trunk step carries no run restriction')
const byLabel = Object.fromEntries(mergedShape.kids.map((k) => [k.label, k]))
check(byLabel['format_area()']?.runs === null && byLabel['format_area()']?.note === '×3', 'common step merged with max ×N note')
check(String(byLabel['Circle.area()']?.runs) === 'run-A' && byLabel['Circle.area()']?.rec === true, 'run-A-only branch marked with runs + recursion')
check(String(byLabel['Square.area()']?.runs) === 'run-B', 'run-B-only branch marked')
check(mergedShape.kids.every((k) => k.conf === 'RECORDED'), 'all merged steps RECORDED confidence')

// 3. Rendering: open the dock's Flows tab and check badges/chips/markers.
await evaljs(`window.__assist.setState({ open: true })`)
await evaljs(`window.__assist.getState().setRailTab('flows')`)
await sleep(600)
check(await evaljs(`document.body.innerText.toLowerCase().includes('recorded')`), 'RECORDED badge rendered')
check(await evaljs(`document.body.innerText.includes('only run-A')`), 'run-coverage chip rendered on branch step')
check(await evaljs(`document.body.innerText.includes('×3')`), 'loop count note rendered')
check(
  await evaljs(`Boolean(document.querySelector('[aria-label="Recursive call (subtree folded)"]'))`),
  'recursion marker rendered',
)
check(await evaljs(`document.body.innerText.includes('2 runs merged')`), 'merged-runs explainer line rendered')
await shot('01-recorded-flow-merged.png')

if (problems.length) {
  console.log('PROBLEMS:')
  for (const p of problems) console.log(' -', p)
}
chrome.kill()
process.exit(problems.length ? 1 : 0)
