import { writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'

const PORT = 9700 + Math.floor(Math.random() * 199)
const OUT = '/home/shivam/Desktop/noveum/graphical-code-explainer/.claude/flowverify'
const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', `--remote-debugging-port=${PORT}`, '--no-first-run', '--no-sandbox', '--window-size=1600,900', 'about:blank'], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function getWs() { for (let i = 0; i < 40; i++) { try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = list.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl } catch {} await sleep(300) } throw new Error('no chrome') }
const ws = new WebSocket(await getWs()); await new Promise(r => (ws.onopen = r))
let mid = 0; const pending = new Map(); const problems = []
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
  if (m.method === 'Runtime.exceptionThrown') problems.push(JSON.stringify(m.params).slice(0,300)) }
const cdp = (method, params = {}) => { const id = ++mid; ws.send(JSON.stringify({ id, method, params })); return new Promise(r => pending.set(id, r)) }
const evaljs = async expr => { const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true }); if (r.result?.exceptionDetails) return {__err: JSON.stringify(r.result.exceptionDetails).slice(0,300)}; return r.result.result?.value }
const shot = async name => { const s = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${name}`, Buffer.from(s.result.data,'base64')); console.log('shot:', name) }
const cards = () => evaljs(`[...document.querySelectorAll('.react-flow__node')].map(n=>n.getAttribute('data-id')).sort()`)
const run = (js) => evaljs(`(()=>{ window.__graph.getState().${js}; return true })()`)
const focusState = () => evaljs(`(()=>{const f=window.__graph.getState().focus; return f?{anchors:f.anchors, members:[...f.members], pins:f.pins}:null})()`)
const path = () => evaljs(`JSON.stringify(window.__graph.getState().path)`)
const addedIds = () => evaljs(`JSON.stringify(window.__graph.getState().addedIds)`)

await cdp('Runtime.enable'); await cdp('Page.enable')
await cdp('Page.navigate', { url: 'http://localhost:5199/' }); await sleep(4000)
await run(`setDataset('novapilot')`); await sleep(1800)

const line = (label) => `${label}`

// ============ SCENARIO A: focus at SYSTEM (level 0) ============
console.log('\n===== SCENARIO A: focus at system level =====')
console.log('A0 system before:', JSON.stringify(await cards()))
await run(`enterFlowFocus(['analyzers.reasoning_validator.ReasoningValidator','core.pipeline.reports'])`); await sleep(2600)
console.log('A1 system AFTER focus cards:', JSON.stringify(await cards()))
console.log('A1 focus state:', JSON.stringify(await focusState()))
await shot('A1-system.png')

// Rule 3/4: drill into core; level-0 flow node analyzers stays pinned
await run(`drillInto('core')`); await sleep(2600)
console.log('A2 drill core -> cards:', JSON.stringify(await cards()))
console.log('A2 path:', await path(), 'addedIds:', await addedIds())
console.log('A2 focus active?', !!(await focusState()))
await shot('A2-core.png')

// drill deeper into core.pipeline
await run(`drillInto('core.pipeline')`); await sleep(2600)
console.log('A3 drill core.pipeline -> cards:', JSON.stringify(await cards()))
console.log('A3 path:', await path())
await shot('A3-pipeline.png')

// drill OUT back to core
await run(`goToCrumb(0)`); await sleep(2200)
console.log('A4 back to core -> cards:', JSON.stringify(await cards()))

// drill OUT back to system
await run(`goToCrumb(-1)`); await sleep(2200)
console.log('A5 back to system -> cards:', JSON.stringify(await cards()))

// Rule 6: exit
await run(`exitFlowFocus()`); await sleep(1800)
const afterExit = await cards()
console.log('A6 after exit -> cards count:', afterExit.length, 'focus:', !!(await focusState()))
await shot('A6-exit.png')

console.log('exceptions so far:', problems.length ? problems : 'none')
globalThis.__cdp = { cdp, evaljs, shot, cards, run, focusState, path, addedIds, sleep, problems }
console.log('\n__READY_FOR_PHASE2__')
// keep chrome alive for follow-up via separate invocation is not possible; do all in one file.
chrome.kill(); process.exit(0)
