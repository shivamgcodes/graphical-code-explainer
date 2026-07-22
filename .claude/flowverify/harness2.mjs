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
// real graph cards only (exclude cs_/ext_ auxiliary nodes)
const cards = () => evaljs(`[...document.querySelectorAll('.react-flow__node')].map(n=>n.getAttribute('data-id')).filter(id=>!id.startsWith('cs_')&&!id.startsWith('ext_')).sort()`)
const allcards = () => evaljs(`[...document.querySelectorAll('.react-flow__node')].map(n=>n.getAttribute('data-id')).sort()`)
const run = (js) => evaljs(`(()=>{ window.__graph.getState().${js}; return true })()`)
const focusState = () => evaljs(`(()=>{const f=window.__graph.getState().focus; return f?{anchors:f.anchors, members:[...f.members], pins:f.pins}:null})()`)
const path = () => evaljs(`JSON.stringify(window.__graph.getState().path)`)

await cdp('Runtime.enable'); await cdp('Page.enable')
await cdp('Page.navigate', { url: 'http://localhost:5199/' }); await sleep(4000)
await run(`setDataset('novapilot')`); await sleep(1800)

// ============ SCENARIO B: focus while INSIDE core ============
console.log('\n===== SCENARIO B: drill into core FIRST, then focus =====')
await run(`drillInto('core')`); await sleep(1800)
console.log('B0 inside core (path):', await path(), 'cards:', JSON.stringify(await cards()))
await run(`enterFlowFocus(['analyzers.reasoning_validator.ReasoningValidator','core.pipeline.reports'])`); await sleep(2600)
console.log('B1 focus inside core -> cards:', JSON.stringify(await cards()))
console.log('B1 focus state:', JSON.stringify(await focusState()))
console.log('B1 does ReasoningValidator (analyzers-branch anchor) show?', (await allcards()).includes('analyzers.reasoning_validator.ReasoningValidator'))
await shot('B1-focus-inside-core.png')
// drill out to system: what persists?
await run(`goToCrumb(-1)`); await sleep(2200)
console.log('B2 drill out to system -> cards:', JSON.stringify(await cards()))
await shot('B2-out-to-system.png')

// reset
await run(`exitFlowFocus()`); await run(`goToCrumb(-1)`); await sleep(1500)

// ============ SCENARIO C: focus while INSIDE a class (core.novapilot.NovaPilot) ============
console.log('\n===== SCENARIO C: drill into core.novapilot.NovaPilot (a class), then focus =====')
await run(`drillInto('core')`); await sleep(800)
await run(`drillInto('core.novapilot')`); await sleep(800)
await run(`drillInto('core.novapilot.NovaPilot')`); await sleep(1800)
console.log('C0 inside NovaPilot class (path):', await path(), 'cards count:', (await cards()).length)
await run(`enterFlowFocus(['analyzers.reasoning_validator.ReasoningValidator','core.pipeline.reports'])`); await sleep(2600)
console.log('C1 focus inside class -> cards:', JSON.stringify(await cards()))
console.log('C1 focus state:', JSON.stringify(await focusState()))
await shot('C1-focus-inside-class.png')
await run(`goToCrumb(-1)`); await sleep(2200)
console.log('C2 drill out to system -> cards:', JSON.stringify(await cards()))

// reset
await run(`exitFlowFocus()`); await run(`goToCrumb(-1)`); await sleep(1500)

// ============ SCENARIO D: rule 5 - level-1 anchor shown pinned at level 0 ============
console.log('\n===== SCENARIO D: level-1 anchor at system level (rule 5) =====')
// analyzers.reasoning_validator is a level-1 module; core.pipeline is level-1 pkg
await run(`enterFlowFocus(['analyzers.reasoning_validator','core.pipeline.reports'])`); await sleep(2600)
console.log('D1 focus (l1 module anchor) at system -> cards:', JSON.stringify(await cards()))
console.log('D1 focus state:', JSON.stringify(await focusState()))
console.log('D1 does reasoning_validator (l1) show pinned?', (await allcards()).includes('analyzers.reasoning_validator'))
await shot('D1-level1-anchor.png')

await run(`exitFlowFocus()`); await sleep(1200)

// ============ SCENARIO E: single member-hub check + common-callee exclusion sanity ============
console.log('\n===== SCENARIO E: verify utils.dev_mode NOT dragged in (orchestrator-aware) =====')
await run(`enterFlowFocus(['analyzers.reasoning_validator.ReasoningValidator','core.pipeline.reports'])`); await sleep(2200)
const fs = await focusState()
console.log('E members:', JSON.stringify(fs.members))
console.log('E utils in members?', fs.members.some(m=>m.startsWith('utils')))
await run(`exitFlowFocus()`); await sleep(800)

console.log('\nexceptions:', problems.length ? problems : 'none')
chrome.kill(); process.exit(0)
