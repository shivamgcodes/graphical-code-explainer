import { writeFileSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
const PORT = 9700 + Math.floor(Math.random() * 199)
const OUT = '/home/shivam/Desktop/noveum/graphical-code-explainer/frontend/refute-out'
mkdirSync(OUT, { recursive: true })
const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', `--remote-debugging-port=${PORT}`, '--no-first-run', '--window-size=1600,900', 'about:blank'], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function getWs() { for (let i = 0; i < 40; i++) { try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = list.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl } catch {} await sleep(300) } throw new Error('no chrome') }
const ws = new WebSocket(await getWs()); await new Promise(r => (ws.onopen = r))
let mid = 0; const pending = new Map(); const problems = []
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
  if (m.method === 'Runtime.exceptionThrown') problems.push(JSON.stringify(m.params).slice(0,300)) }
const cdp = (method, params = {}) => { const id = ++mid; ws.send(JSON.stringify({ id, method, params })); return new Promise(r => pending.set(id, r)) }
const evaljs = async expr => (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result?.value
const shot = async name => { const s = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${name}`, Buffer.from(s.result.data,'base64')); console.log('shot:', name) }
const cards = () => evaljs(`[...document.querySelectorAll('.react-flow__node')].map(n=>n.getAttribute('data-id')).sort()`)
const st = () => evaljs(`(()=>{const s=window.__graph.getState(); const f=s.focus; return {path:s.path, parent:s.currentParentId(), focus: f?{anchors:f.anchors, members:[...f.members], pins:f.pins}:null}})()`)
// banner text as the user would SEE it in TopBar
const banner = () => evaljs(`(()=>{const s=window.__graph.getState(); const f=s.focus; if(!f) return null; return f.anchors.map(id=>s.index.node(id)?.name ?? id)})()`)
await cdp('Runtime.enable'); await cdp('Page.enable')
await cdp('Page.navigate', { url: 'http://localhost:5199/' }); await sleep(3800)
await evaljs(`window.__graph.getState().setDataset('novapilot')`); await sleep(1500)

console.log('\n=== REPRO: focus triggered while drilled into core (cross-branch anchor RV) ===')
await evaljs(`window.__graph.getState().drillInto('core')`); await sleep(1500)
console.log('after drillInto core, cards:', JSON.stringify(await cards()))
await evaljs(`window.__graph.getState().enterFlowFocus(['analyzers.reasoning_validator.ReasoningValidator','core.pipeline.reports'])`); await sleep(2000)
console.log('REPRO cards at core:', JSON.stringify(await cards()))
console.log('REPRO state:', JSON.stringify(await st()))
console.log('REPRO banner (what user sees):', JSON.stringify(await banner()))
await shot('R1-focus-inside-core.png')

console.log('\n--- goToCrumb(-1) back to System ---')
await evaljs(`window.__graph.getState().goToCrumb(-1)`); await sleep(2000)
console.log('BACK-to-system cards:', JSON.stringify(await cards()))
console.log('BACK-to-system state:', JSON.stringify(await st()))
const rvVisibleSys = await evaljs(`[...document.querySelectorAll('.react-flow__node')].map(n=>n.getAttribute('data-id')).some(id=>id && id.startsWith('analyzers'))`)
console.log('any analyzers-subtree card visible at system?', rvVisibleSys)
await shot('R2-out-to-system.png')

console.log('\n--- CONFIRM2: manually drill into analyzers subtree, RV reappears? ---')
await evaljs(`window.__graph.getState().drillInto('analyzers')`); await sleep(1800)
console.log('drill analyzers cards:', JSON.stringify(await cards()))
await shot('R3-drill-analyzers.png')

console.log('\n=== CONTROL: both anchors UNDER core (NovaPilot, reports) ===')
await evaljs(`window.__graph.getState().exitFlowFocus()`); await sleep(500)
await evaljs(`window.__graph.getState().goToCrumb(-1)`); await sleep(800)
await evaljs(`window.__graph.getState().drillInto('core')`); await sleep(1500)
await evaljs(`window.__graph.getState().enterFlowFocus(['core.novapilot.NovaPilot','core.pipeline.reports'])`); await sleep(2000)
console.log('CONTROL cards at core:', JSON.stringify(await cards()))
console.log('CONTROL state:', JSON.stringify(await st()))
await shot('C1-control-inside-core.png')

console.log('\n=== BASELINE: same cross-branch flow but focus at SYSTEM (rule-5 style) ===')
await evaljs(`window.__graph.getState().exitFlowFocus()`); await sleep(500)
await evaljs(`window.__graph.getState().goToCrumb(-1)`); await sleep(800)
await evaljs(`window.__graph.getState().enterFlowFocus(['analyzers.reasoning_validator.ReasoningValidator','core.pipeline.reports'])`); await sleep(2000)
console.log('BASELINE cards at system:', JSON.stringify(await cards()))
console.log('BASELINE state:', JSON.stringify(await st()))
await shot('B1-baseline-system.png')

console.log('\nexceptions:', problems.length ? problems : 'none')
chrome.kill(); process.exit(0)
