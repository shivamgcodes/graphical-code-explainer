import { writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
const PORT = 9600 + Math.floor(Math.random() * 30)
const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', `--remote-debugging-port=${PORT}`, '--no-first-run', '--window-size=1600,900', 'about:blank'], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function getWs() { for (let i = 0; i < 30; i++) { try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = list.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl } catch {} await sleep(300) } throw new Error('no chrome') }
const ws = new WebSocket(await getWs()); await new Promise(r => (ws.onopen = r))
let mid = 0; const pending = new Map(); const problems = []
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
  if (m.method === 'Runtime.exceptionThrown') problems.push(JSON.stringify(m.params).slice(0,200)) }
const cdp = (method, params = {}) => { const id = ++mid; ws.send(JSON.stringify({ id, method, params })); return new Promise(r => pending.set(id, r)) }
const evaljs = async expr => (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result?.value
const shot = async name => { const s = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(name, Buffer.from(s.result.data,'base64')); console.log('shot:', name) }
const cards = () => evaljs(`[...document.querySelectorAll('.react-flow__node')].map(n=>n.getAttribute('data-id')).sort()`)
await cdp('Runtime.enable'); await cdp('Page.enable')
await cdp('Page.navigate', { url: 'http://localhost:5199/' }); await sleep(3500)
await evaljs(`window.__graph.getState().setDataset('novapilot')`); await sleep(1500)

console.log('SYSTEM before focus:', JSON.stringify(await cards()))
// Rule test: enter flow reasoning_validator (class) -> reports (module)
await evaljs(`window.__graph.getState().enterFlowFocus(['analyzers.reasoning_validator.ReasoningValidator','core.pipeline.reports'])`); await sleep(2500)
console.log('SYSTEM after focus (should be ~analyzers,core):', JSON.stringify(await cards()))
console.log('focus state:', JSON.stringify(await evaljs(`(()=>{const f=window.__graph.getState().focus; return {anchors:f.anchors, members:[...f.members], pins:f.pins}})()`)))
await shot('focus-1-system.png')

// Rule 1: drill into core, level-0 flow node (analyzers) should stay pinned
await evaljs(`window.__graph.getState().drillInto('core')`); await sleep(2500)
console.log('DRILL core (expect novapilot,pipeline + analyzers pinned):', JSON.stringify(await cards()))
console.log('focus still active?', await evaljs(`!!window.__graph.getState().focus`))
await shot('focus-2-core.png')

// drill deeper into pipeline; analyzers pin persists, core is breadcrumb
await evaljs(`window.__graph.getState().drillInto('core.pipeline')`); await sleep(2500)
console.log('DRILL core.pipeline (expect reports + analyzers pinned):', JSON.stringify(await cards()))
await shot('focus-3-pipeline.png')

// drill OUT back to system; pins persisted
await evaljs(`window.__graph.getState().goToCrumb(-1)`); await sleep(2000)
console.log('BACK to system (focus persists):', JSON.stringify(await cards()))

// exit focus
await evaljs(`window.__graph.getState().exitFlowFocus()`); await sleep(1500)
console.log('AFTER exit (full graph back):', (await cards()).length, 'cards')
console.log('exceptions:', problems.length ? problems : 'none')
chrome.kill(); process.exit(0)
