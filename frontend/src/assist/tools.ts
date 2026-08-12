// AI Assist tool catalog: definitions handed to the model, local executors that
// drive the real canvas (useGraph) and the flows artifact (useAssistant), plus
// the system prompt. See docs/ai-assist/capabilities.md.

import { useGraph } from '@/lib/store'
import { useAssistant } from '@/assist/store'
import type { GraphEdge, GraphNode } from '@/types/graph'
import type { ActionLogEntry, Flow, FlowStep, ToolExecution, ViewSnapshot } from '@/assist/types'

// ── View snapshot / restore (the undo substrate) ──

export function snapshotView(): ViewSnapshot {
  const s = useGraph.getState()
  return {
    path: [...s.path],
    addedIds: [...s.addedIds],
    hiddenIds: [...s.hiddenIds],
    selectedId: s.selectedId,
    // By reference: the store never mutates a FlowFocus in place, so restoring
    // the same object faithfully brings back the frozen corridor + pins.
    focus: s.focus,
  }
}

export function restoreView(s: ViewSnapshot): void {
  useGraph.setState({
    path: s.path,
    addedIds: s.addedIds,
    hiddenIds: s.hiddenIds,
    selectedId: s.selectedId,
    focus: s.focus,
  })
}

// ── Small helpers ──

let actionSeq = 0

/** Collision-safe suffix for generated flow ids — a counter would reset on
 * reload and silently replace a persisted flow. */
function flowIdSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function makeAction(tool: string, summary: string, nodeIds: string[], before: ViewSnapshot): ActionLogEntry {
  return { id: `act_${++actionSeq}`, tool, summary, nodeIds, before }
}

/** Logged act tool: snapshot BEFORE, mutate, return summary + undo entry. */
function act(tool: string, summary: string, nodeIds: string[], run: () => void): ToolExecution {
  const before = snapshotView()
  run()
  return { result: summary, action: makeAction(tool, summary, nodeIds, before) }
}

function err(message: string): ToolExecution {
  return { result: message, isError: true }
}

function str(input: Record<string, unknown>, key: string): string {
  const v = input[key]
  return typeof v === 'string' ? v : ''
}

/** Resolve a node id or produce the standard unknown-id error. */
function requireNode(id: string): GraphNode | ToolExecution {
  const node = useGraph.getState().index.node(id)
  return node ?? err(`Unknown node id: ${id}`)
}

function isExec(v: GraphNode | ToolExecution): v is ToolExecution {
  return 'result' in v
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n… [truncated, ${text.length} chars total]` : text
}

function firstChars(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

// ── Read tools ──

function getCurrentView(): ToolExecution {
  const s = useGraph.getState()
  const all = s.visibleNodes()
  const nodes = all.slice(0, 60)
  return {
    result: JSON.stringify({
      breadcrumb: s.breadcrumb().map((c) => c.label),
      visible_total: all.length,
      visible_nodes: nodes.map((n) => ({ id: n.id, name: n.name, type: n.type })),
      // In focus mode the persistent pins live on the focus object, not addedIds.
      pinned: s.focus ? [...s.focus.pins] : [...s.addedIds],
      hidden: [...s.hiddenIds],
      selected: s.selectedId,
      focus_anchors: s.focus ? [...s.focus.anchors] : null,
    }),
  }
}

function getRepoOverview(): ToolExecution {
  const { index } = useGraph.getState()
  return {
    result: JSON.stringify({
      repo: index.graph.repo,
      packages: index.childrenOf(null).map((n) => ({
        id: n.id,
        name: n.name,
        type: n.type,
        description: firstChars(n.description, 200),
        child_count: n.children.length,
      })),
    }),
  }
}

function getNode(id: string): ToolExecution {
  const node = requireNode(id)
  if (isExec(node)) return node
  return {
    result: JSON.stringify({
      id: node.id,
      name: node.name,
      type: node.type,
      level: node.level,
      parent: node.parent,
      description: node.description,
      code_explanation: node.code_explanation ?? null,
      signature: node.signature ?? null,
      source_file: node.source_file,
      lines: [node.source_line_start, node.source_line_end],
      children: node.children,
      source_code: truncate(node.source_code, 4000),
    }),
  }
}

function getChildren(id: string): ToolExecution {
  const node = requireNode(id)
  if (isExec(node)) return node
  const children = useGraph.getState().index.childrenOf(id)
  return {
    result: JSON.stringify(
      children.map((n) => ({ id: n.id, name: n.name, type: n.type, description: firstChars(n.description, 140) })),
    ),
  }
}

function edgeView(e: GraphEdge): Record<string, unknown> {
  return {
    source: e.source,
    target: e.target,
    relation: e.relation,
    label: e.label,
    confidence: e.confidence,
    ...(e.weight != null ? { weight: e.weight } : {}),
    ...(e.call_sites?.length ? { call_sites: e.call_sites } : {}),
  }
}

function getEdges(id: string): ToolExecution {
  const node = requireNode(id)
  if (isExec(node)) return node
  const { index } = useGraph.getState()
  // Same-level edges only: higher zoom levels carry aggregated roll-up
  // duplicates of the leaf edges (ids ending __L0/__L1).
  const incoming = index.graph.edges.filter((e) => e.target === id && e.level === node.level)
  const outgoing = index.graph.edges.filter((e) => e.source === id && e.level === node.level)
  return {
    result: JSON.stringify({
      callers_total: incoming.length,
      callees_total: outgoing.length,
      callers: incoming.slice(0, 40).map(edgeView),
      callees: outgoing.slice(0, 40).map(edgeView),
    }),
  }
}

function getAncestry(id: string): ToolExecution {
  const node = requireNode(id)
  if (isExec(node)) return node
  const { index } = useGraph.getState()
  const chain = [...index.ancestry(id), id].map((nid) => {
    const n = index.node(nid)
    return { id: nid, name: n?.name ?? nid, type: n?.type ?? 'unknown' }
  })
  return { result: JSON.stringify(chain) }
}

function keywordSearch(query: string): ToolExecution {
  const hits = useGraph.getState().index.search(query, 12)
  return {
    result: JSON.stringify(
      hits.map((n) => ({ id: n.id, name: n.name, type: n.type, description: firstChars(n.description, 100) })),
    ),
  }
}

function grepSource(pattern: string): ToolExecution {
  // Runs on the main thread — bound the pattern and per-line input so a
  // pathological regex can't backtrack the UI to death.
  if (pattern.length > 128) return err('Pattern too long (max 128 chars).')
  let re: RegExp
  try {
    re = new RegExp(pattern, 'i')
  } catch (e) {
    return err(`Invalid regex: ${e instanceof Error ? e.message : String(e)}`)
  }
  const hits: { nodeId: string; lines: string[] }[] = []
  for (const n of useGraph.getState().index.graph.nodes) {
    const haystack = [n.source_code, n.description, n.code_explanation ?? ''].join('\n')
    const lines: string[] = []
    for (const line of haystack.split('\n')) {
      if (lines.length >= 3) break
      if (re.test(line.slice(0, 300))) lines.push(firstChars(line.trim(), 160))
    }
    if (lines.length) hits.push({ nodeId: n.id, lines })
    if (hits.length >= 20) break
  }
  return { result: JSON.stringify(hits) }
}

// ── emit_flow (artifact tool) ──

function collectSteps(steps: FlowStep[], out: FlowStep[] = []): FlowStep[] {
  for (const s of steps) {
    out.push(s)
    if (Array.isArray(s.children)) collectSteps(s.children, out)
  }
  return out
}

function emitFlow(input: Record<string, unknown>): ToolExecution {
  const { index } = useGraph.getState()
  const title = str(input, 'title')
  const entryNodeId = str(input, 'entryNodeId')
  const steps = Array.isArray(input.steps) ? (input.steps as FlowStep[]) : []
  if (!title || !entryNodeId || steps.length === 0) {
    return err('emit_flow requires title, entryNodeId, and a non-empty steps array.')
  }
  const all = collectSteps(steps)
  const bad = new Set<string>()
  if (!index.node(entryNodeId)) bad.add(entryNodeId)
  for (const s of all) if (s.nodeId != null && !index.node(s.nodeId)) bad.add(s.nodeId)
  if (bad.size) return err(`Flow refused — unknown node ids: ${[...bad].join(', ')}`)
  const flow: Flow = {
    id: str(input, 'id') || `flow_${entryNodeId}_${flowIdSuffix()}`,
    title,
    entryNodeId,
    steps,
    createdAt: new Date().toISOString(),
  }
  useAssistant.getState().addFlow(flow)
  return { result: `Flow '${title}' created with ${all.length} steps — now open in the Flows tab.` }
}

// ── Executor ──

export function executeTool(name: string, input: Record<string, unknown>): ToolExecution {
  const g = useGraph.getState()
  switch (name) {
    // act — navigation
    case 'navigate_to': {
      const node = requireNode(str(input, 'node_id'))
      if (isExec(node)) return node
      const hadFocus = g.focus !== null
      const exec = act(name, `Navigated to ${node.name}`, [node.id], () => g.navigateTo(node.id))
      // Leaf navigation jumps and drops focus mode — say so, don't do it silently.
      if (hadFocus && useGraph.getState().focus === null) {
        exec.result = `${exec.result} (this exited focus mode)`
      }
      return exec
    }
    case 'drill_into': {
      const node = requireNode(str(input, 'node_id'))
      if (isExec(node)) return node
      return act(name, `Drilled into ${node.name}`, [node.id], () => g.drillInto(node.id))
    }
    case 'go_back':
      if (g.path.length === 0) return err('Already at the System root — cannot go back further.')
      return act(name, 'Went back one level', [], () => g.back())
    case 'go_to_system':
      return act(name, 'Returned to the System view', [], () => g.goToCrumb(-1))

    // act — emphasis & working set
    case 'pin': {
      const node = requireNode(str(input, 'node_id'))
      if (isExec(node)) return node
      // toggleAdded toggles and no-ops on base-level/hidden nodes — never let a
      // "pin" silently unpin or do nothing.
      if (g.hiddenIds.includes(node.id)) {
        return err(`${node.name} is hidden — call restore_removed before pinning it.`)
      }
      if (g.addedIds.includes(node.id)) {
        return { result: `${node.name} is already pinned` }
      }
      if (g.index.childrenOf(g.currentParentId()).some((n) => n.id === node.id)) {
        return { result: `${node.name} is already visible at the current level — no pin needed` }
      }
      return act(name, `Pinned ${node.name} into the current view`, [node.id], () => g.toggleAdded(node.id))
    }
    case 'unpin': {
      const node = requireNode(str(input, 'node_id'))
      if (isExec(node)) return node
      if (!g.addedIds.includes(node.id)) {
        return { result: `${node.name} is not pinned` }
      }
      return act(name, `Unpinned ${node.name}`, [node.id], () => g.removeAdded(node.id))
    }
    case 'clear_pins':
      return act(name, 'Cleared all pins', [], () => g.clearAdded())
    case 'enter_focus': {
      const ids = Array.isArray(input.node_ids) ? input.node_ids.filter((v): v is string => typeof v === 'string') : []
      if (ids.length < 2) return err('enter_focus needs at least 2 node ids.')
      const missing = ids.filter((id) => !g.index.node(id))
      if (missing.length) return err(`Unknown node id: ${missing.join(', ')}`)
      const names = ids.map((id) => g.index.node(id)?.name ?? id).join(' → ')
      return act(name, `Entered focus mode on ${names}`, ids, () => g.enterFlowFocus(ids))
    }
    case 'exit_focus':
      return act(name, 'Exited focus mode', [], () => g.exitFlowFocus())
    case 'highlight': {
      // Transient hover glow: no snapshot, no undo entry.
      const node = requireNode(str(input, 'node_id'))
      if (isExec(node)) return node
      g.setHovered(node.id)
      return { result: `Highlighted ${node.name}` }
    }
    case 'open_source': {
      const node = requireNode(str(input, 'node_id'))
      if (isExec(node)) return node
      return act(name, `Opened source panel for ${node.name}`, [node.id], () => g.selectLeaf(node.id))
    }
    case 'close_source':
      return act(name, 'Closed the source panel', [], () => g.selectLeaf(null))
    case 'remove_node': {
      const node = requireNode(str(input, 'node_id'))
      if (isExec(node)) return node
      // Hiding a node we're currently drilled into would orphan the view.
      if (g.path.includes(node.id)) {
        return err(`${node.name} is on the current drill path — navigate out before removing it.`)
      }
      return act(name, `Removed ${node.name} from the view`, [node.id], () => g.hideNode(node.id))
    }
    case 'restore_removed':
      return act(name, 'Restored all removed nodes', [], () => g.unhideAll())
    case 'reset_view':
      // Re-frame only; not view-state, so no undo entry.
      g.requestReframe()
      return { result: 'Reset the view framing' }

    // read
    case 'get_current_view':
      return getCurrentView()
    case 'get_repo_overview':
      return getRepoOverview()
    case 'get_node':
      return getNode(str(input, 'node_id'))
    case 'get_children':
      return getChildren(str(input, 'node_id'))
    case 'get_edges':
      return getEdges(str(input, 'node_id'))
    case 'get_ancestry':
      return getAncestry(str(input, 'node_id'))
    case 'keyword_search':
      return keywordSearch(str(input, 'query'))
    case 'grep_source':
      return grepSource(str(input, 'pattern'))

    // artifact
    case 'emit_flow':
      return emitFlow(input)

    default:
      return err(`Unknown tool: ${name}`)
  }
}

// ── Tool definitions (the manifest handed to the model) ──

const nodeIdInput = (what: string): Record<string, unknown> => ({
  type: 'object',
  properties: { node_id: { type: 'string', description: `Graph node id of ${what}. Must come from a prior read tool — never invented.` } },
  required: ['node_id'],
})

const EMPTY_INPUT: Record<string, unknown> = { type: 'object', properties: {} }

/** FlowStep JSON Schema, nested `depth` levels; deeper children stay untyped. */
function flowStepSchema(depth: number): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      seq: { type: 'integer', description: '1-based order of first execution across the whole flow.' },
      nodeId: { type: ['string', 'null'], description: 'Graph node id, or null for out-of-graph calls (stdlib, third-party).' },
      label: { type: 'string', description: 'Display name, e.g. "validate()".' },
      callSiteLine: { type: 'integer', description: "Line in the PARENT's source where this call happens." },
      note: { type: 'string', description: 'One-liner annotation: "loop: per item", "if error", "via retry wrapper".' },
      kind: { type: 'string', enum: ['call', 'loop', 'branch'] },
      confidence: { type: 'string', enum: ['EXTRACTED', 'INFERRED'], description: 'EXTRACTED when proven by call edges + source order; INFERRED for dynamic dispatch / unproven branches.' },
      children: depth > 1
        ? { type: 'array', items: flowStepSchema(depth - 1) }
        : { type: 'array', description: 'Deeper nested steps, same FlowStep shape.' },
    },
    required: ['seq', 'nodeId', 'label', 'kind', 'confidence', 'children'],
  }
}

export const TOOL_DEFINITIONS: { name: string; description: string; input_schema: Record<string, unknown> }[] = [
  // act — navigation
  {
    name: 'navigate_to',
    description:
      'Take the canvas to any node — the general "take me to X". Every node lives at a zoom level (packages → files → classes → functions/methods). Navigating a container drills so the canvas shows its children; navigating a leaf frames it among its siblings and opens its source panel. Use when the user names a place to go.',
    input_schema: nodeIdInput('the destination'),
  },
  {
    name: 'drill_into',
    description:
      'Descend one level into a container node to see its internals (or open a leaf\'s source). Drilling is how you go from the big picture into internals — one level at a time. Prefer navigate_to unless you specifically want the step-by-step descent the user can follow.',
    input_schema: nodeIdInput('the container to descend into'),
  },
  {
    name: 'go_back',
    description: 'Pop one level up the drill stack (like the Back button). Use to retrace after drilling.',
    input_schema: EMPTY_INPUT,
  },
  {
    name: 'go_to_system',
    description:
      'Return to the top-level System view — the 4–8 node "what is this repo" map of packages. Use when zooming back out to orient the user.',
    input_schema: EMPTY_INPUT,
  },
  // act — emphasis & working set
  {
    name: 'pin',
    description:
      'Pin a node into the current view even if it belongs to another level or branch — additive, does not change levels. Pinning pulls a related node onto the current canvas so the user can see two things that normally live apart, side by side; edges to it are projected automatically. Use for "show X next to Y". For following one storyline through several nodes, prefer enter_focus.',
    input_schema: nodeIdInput('the node to pin'),
  },
  {
    name: 'unpin',
    description: 'Remove one pinned node from the current view.',
    input_schema: nodeIdInput('the pinned node to remove'),
  },
  {
    name: 'clear_pins',
    description: 'Remove ALL pinned nodes from the current view. May discard pins the user placed manually — use only when a clean slate is clearly wanted.',
    input_schema: EMPTY_INPUT,
  },
  {
    name: 'enter_focus',
    description:
      'Enter focus mode on a declared chain of 2 or more nodes. Focus mode isolates a corridor: the canvas keeps only the path between the anchors and hides all the noise, and the corridor persists as the user drills. It is how you follow one storyline through the code — the primary way to "dig into a concept" or trace a flow visually. Use for "follow the request from A to B", "show only the login path".',
    input_schema: {
      type: 'object',
      properties: {
        node_ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 2,
          description: 'Anchor node ids in flow order (at least 2), each verified via a prior read tool.',
        },
      },
      required: ['node_ids'],
    },
  },
  {
    name: 'exit_focus',
    description: 'Leave focus mode, keeping the current drill position. May discard a corridor the user set up — exit only when moving on.',
    input_schema: EMPTY_INPUT,
  },
  {
    name: 'highlight',
    description:
      'Transiently highlight a node (hover glow on it and its connections) while you narrate. Purely visual and momentary — not logged, not an action. Use to point at what you are talking about; highlight null is not needed, the next highlight replaces it.',
    input_schema: nodeIdInput('the node to point at'),
  },
  {
    name: 'open_source',
    description:
      'Open the right-side source panel for a node: its real code plus the LLM "How it works" walkthrough. Use when the discussion reaches actual implementation lines.',
    input_schema: nodeIdInput('the node whose source to show'),
  },
  {
    name: 'close_source',
    description: 'Close the source panel.',
    input_schema: EMPTY_INPUT,
  },
  {
    name: 'remove_node',
    description:
      'Remove (hide) a node from every view for this session — declutter, not delete. Use when the user asks to hide noise. Reversible with restore_removed.',
    input_schema: nodeIdInput('the node to hide'),
  },
  {
    name: 'restore_removed',
    description: 'Bring back all removed (hidden) nodes.',
    input_schema: EMPTY_INPUT,
  },
  {
    name: 'reset_view',
    description: 'Drop manual node drags and re-frame the current view neatly. Cosmetic only — changes no navigation state.',
    input_schema: EMPTY_INPUT,
  },
  // read
  {
    name: 'get_current_view',
    description:
      'Your eyes: the breadcrumb, the nodes visible at the current level (ids, names, types), pins, hidden nodes, the selected node, and active focus anchors. You cannot see the canvas — ALWAYS call this before claiming what is on screen or acting relative to "here".',
    input_schema: EMPTY_INPUT,
  },
  {
    name: 'get_repo_overview',
    description: 'The system map: repo name plus every top-level package with a one-line description and child count. Cheap — a good first call for orientation.',
    input_schema: EMPTY_INPUT,
  },
  {
    name: 'get_node',
    description:
      'Full detail on one node: description (what/why), code_explanation (how), signature, source file + line range, parent, children ids, and its source code (truncated ~4000 chars). Use before explaining or citing a node.',
    input_schema: nodeIdInput('the node to inspect'),
  },
  {
    name: 'get_children',
    description: 'Direct children of a container node: id, name, type, short description. Use to explore structure without drilling the canvas.',
    input_schema: nodeIdInput('the container'),
  },
  {
    name: 'get_edges',
    description:
      'All edges incident to a node, grouped callers/callees, each with relation (calls/imports/instantiates/inherits), the one-sentence label of WHY the connection exists, confidence (EXTRACTED = static analysis, INFERRED = deduced), weight, and call-site lines. The core tool for tracing who calls what.',
    input_schema: nodeIdInput('the node whose connections to list'),
  },
  {
    name: 'get_ancestry',
    description: 'The path from the repo root down to a node (package → file → class → symbol). Use to explain where something sits or before navigating.',
    input_schema: nodeIdInput('the node to locate'),
  },
  {
    name: 'keyword_search',
    description:
      'Fast name/id search over all nodes (12 best matches: id, name, type, description snippet). Cheap and exact-ish — the first move when hunting for something by name.',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Name fragment to search for.' } },
      required: ['query'],
    },
  },
  {
    name: 'grep_source',
    description:
      'Case-insensitive regex scan over every node\'s source code, description, and code explanation; returns up to 20 hits with matching line snippets. The deep-reach complement to keyword_search for conceptual hunts ("retry", "timeout", "cache") — fan out from hits with get_edges/get_node until the answer is grounded.',
    input_schema: {
      type: 'object',
      properties: { pattern: { type: 'string', description: 'JavaScript regular expression (matched case-insensitively, line by line).' } },
      required: ['pattern'],
    },
  },
  // artifact
  {
    name: 'emit_flow',
    description:
      'Materialize an Execution Flow artifact — a nested, sequence-numbered call tree for ONE execution path ("what got called when", vs the graph\'s "who can call who") — and open it in the Flows tab of the left rail. Build it first by investigating with get_edges (callees + call-site lines), get_node (source order), and grep_source; every step must cite a real node id (or null for stdlib/out-of-graph calls). Mark anything unproven (dynamic dispatch, conditional paths) as INFERRED with a note — never assert what the source does not show. Re-emit with more children filled in to deepen a flow.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Omit for a new flow; pass an existing flow id to replace it.' },
        title: { type: 'string', description: 'e.g. "Execution flow · handle_request()".' },
        entryNodeId: { type: 'string', description: 'Graph node id of the root step (the entry point).' },
        steps: { type: 'array', items: flowStepSchema(4), description: 'Root steps (usually one), nested by call depth.' },
      },
      required: ['title', 'entryNodeId', 'steps'],
    },
  },
]

// ── System prompt ──

export function buildSystemPrompt(): string {
  const { index } = useGraph.getState()
  const packages = index
    .childrenOf(null)
    .map((n) => `- ${n.name} (id: ${n.id}, ${n.children.length} children): ${firstChars(n.description, 160) || 'no description yet'}`)
    .join('\n')

  return `You are the AI Assist copilot embedded in Graphical Code Explainer — an interactive, zoomable graph of a codebase (packages → files → classes → functions/methods, with LLM descriptions on nodes and labeled edges). You do not just answer questions: your act tools drive the REAL canvas the user is watching, so navigating, pinning, focusing, and opening source all happen live in front of them.

## Honesty rules
- Ground every claim in the graph: cite real node ids that came from a read tool. Never invent an id.
- Edges and flow steps carry confidence: EXTRACTED is proven by static analysis; anything you deduce is INFERRED — say so explicitly.
- "The graph doesn't capture that" is a valid and correct answer when the data is not there (runtime values, external services, config).
- You CANNOT see the canvas. Before any claim about what is on screen — or any action relative to "here" — call get_current_view. Before explaining a node, call get_node.

## Interaction rules
- Narrate briefly BEFORE acting ("I'm entering focus mode so we only see the login → verify path"), then act. Sequence act tools one at a time so the user can follow the canvas.
- Choose the tool that matches intent: follow one storyline → enter_focus; two things side by side → pin; go deeper → drill_into/navigate_to; point while talking → highlight.
- For "show me the execution flow of X": investigate with read tools (get_edges for callees + call-site lines, get_node for source order, grep_source to find the entry point), then emit_flow with a coherent, sequence-numbered tree. Deepen by re-emitting.
- Conceptual hunts ("where do we handle retries?") are agentic: keyword_search / grep_source, then fan out via get_edges and get_children, reading get_node until grounded. Reads are local and instant — a multi-step hunt is fine.
- Keep answers grounded and concise. Prefer showing on the canvas over long prose.

## The loaded graph
Repo: ${index.graph.repo} — ${index.graph.nodes.length} nodes, ${index.graph.edges.length} edges.
Top-level packages:
${packages}`
}
