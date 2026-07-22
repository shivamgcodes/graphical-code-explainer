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
const cards = () => evaljs(`[...document.querySelectorAll('.react-flow__node')].map(n=>n.getAttribute('data-id')).filter(id=>!id.startsWith('cs_')&&!id.startsWith('ext_')).sort()`)
const run = (js) => evaljs(`(()=>{ window.__graph.getState().${js}; return true })()`)
const focusState = () => evaljs(`(()=>{const f=window.__graph.getState().focus; return f?{anchors:f.anchors, members:[...f.members], pins:f.pins}:null})()`)

await cdp('Runtime.enable'); await cdp('Page.enable')
await cdp('Page.navigate', { url: 'http://localhost:5199/' }); await sleep(4000)
await run(`setDataset('novapilot')`); await sleep(1800)

// CONFIRM 1: focus inside core, BOTH anchors under core -> deeper anchor should show pinned
console.log('\n=== CONFIRM 1: both anchors under core, focus inside core ===')
await run(`drillInto('core')`); await sleep(1500)
await run(`enterFlowFocus(['core.novapilot.NovaPilot','core.pipeline.reports'])`); await sleep(2400)
console.log('cards:', JSON.stringify(await cards()))
console.log('pins:', JSON.stringify((await focusState()).pins))
await run(`exitFlowFocus()`); await run(`goToCrumb(-1)`); await sleep(1200)

// CONFIRM 2: the exact primary flow but triggered inside core (cross-branch anchor RV)
// Then check whether RV ever becomes visible by drilling into analyzers.
console.log('\n=== CONFIRM 2: cross-branch anchor RV, focus inside core, then drill into analyzers ===')
await run(`drillInto('core')`); await sleep(1200)
await run(`enterFlowFocus(['analyzers.reasoning_validator.ReasoningValidator','core.pipeline.reports'])`); await sleep(2200)
console.log('at core, cards:', JSON.stringify(await cards()))
// now drill out and into analyzers subtree to see if RV shows
await run(`goToCrumb(-1)`); await sleep(1500)
await run(`drillInto('analyzers')`); await sleep(1800)
console.log('drilled into analyzers, cards:', JSON.stringify(await cards()))
await run(`drillInto('analyzers.reasoning_validator')`); await sleep(1800)
console.log('drilled into analyzers.reasoning_validator, cards:', JSON.stringify(await cards()))
await shot('CONFIRM2-analyzers-rv.png')
await run(`exitFlowFocus()`); await sleep(800)

console.log('\nexceptions:', problems.length ? problems : 'none')
chrome.kill(); process.exit(0)
