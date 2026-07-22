import type { GraphIndex } from './graph'

// "Focus mode": declare a chain of nodes and see how they connect — every way,
// even indirect. The hard part is what "connected" MEANS in a hub-and-spoke
// codebase: two pipeline stages (reasoning_validator, reports) are never in a
// caller→callee chain — an orchestrator (NovaPilot) calls both and threads the
// data between them through its own locals. So directed reachability finds
// nothing, and undirected reachability finds garbage (both stages call a shared
// logging helper, so everything connects through utilities).
//
// The rule that matches intent: follow calls, and include a COMMON CALLER (the
// hub) plus its two branches — but never a common callee. Shared utilities are
// common descendants, so they drop out automatically; orchestrators are common
// ancestors, so the flow routes through them. Reachability runs at CONTAINER
// granularity (class/module) because a hub calls one stage from __init__ and
// another from run(): only rolled up to the class do they share a caller.

export interface FlowFocus {
  /** The declared chain, in order (exact node ids). */
  anchors: string[]
  /** Container-level (class/module) node ids on the corridor between anchors. */
  members: Set<string>
  /** Every flow target plus all their ancestors — the fast display-filter set. */
  expanded: Set<string>
  /** Display-node ids captured as visible at search time; persist across drill. */
  pins: string[]
}

const FLOW_RELATIONS = new Set(['calls', 'instantiates'])
const CONTAINER_MAX_LEVEL = 2 // class or module; level 3 = method rolls up

function containerOf(index: GraphIndex, id: string): string {
  let n = index.node(id)
  while (n && n.level > CONTAINER_MAX_LEVEL) n = n.parent ? index.node(n.parent) : undefined
  return n?.id ?? id
}

function bfs(starts: Iterable<string>, adj: Map<string, Set<string>>): Set<string> {
  const seen = new Set<string>(starts)
  const queue = [...seen]
  for (let i = 0; i < queue.length; i++) {
    for (const nxt of adj.get(queue[i]) ?? []) {
      if (!seen.has(nxt)) {
        seen.add(nxt)
        queue.push(nxt)
      }
    }
  }
  return seen
}

const intersect = (a: Set<string>, b: Set<string>): string[] => [...a].filter((x) => b.has(x))

/** Every class/module container reachable inside an anchor's subtree. */
function anchorContainers(index: GraphIndex, anchorId: string): Set<string> {
  const out = new Set<string>()
  const stack = [anchorId]
  while (stack.length) {
    const id = stack.pop()!
    const n = index.node(id)
    if (!n) continue
    if (n.type === 'function' || n.type === 'class' || n.type === 'module') out.add(containerOf(index, id))
    for (const c of n.children) stack.push(c)
  }
  if (out.size === 0) out.add(containerOf(index, anchorId))
  return out
}

/** Compute the corridor between an ordered chain of anchor nodes. */
export function computeFlow(index: GraphIndex, anchors: string[]): FlowFocus {
  const fwd = new Map<string, Set<string>>()
  const bwd = new Map<string, Set<string>>()
  for (const e of index.graph.edges) {
    if (e.id.includes('__L') || !FLOW_RELATIONS.has(e.relation)) continue
    const s = containerOf(index, e.source)
    const t = containerOf(index, e.target)
    if (s === t) continue
    ;(fwd.get(s) ?? fwd.set(s, new Set()).get(s)!).add(t)
    ;(bwd.get(t) ?? bwd.set(t, new Set()).get(t)!).add(s)
  }

  const members = new Set<string>()
  const pairs: [string, string][] =
    anchors.length < 2 ? [] : anchors.slice(0, -1).map((a, i) => [a, anchors[i + 1]])

  for (const [a, b] of pairs) {
    const cA = anchorContainers(index, a)
    const cB = anchorContainers(index, b)
    for (const x of cA) members.add(x)
    for (const x of cB) members.add(x)
    const fA = bfs(cA, fwd)
    const bA = bfs(cA, bwd)
    const fB = bfs(cB, fwd)
    const bB = bfs(cB, bwd)
    // direct corridors, either direction along the declared pair
    for (const x of intersect(fA, bB)) members.add(x)
    for (const x of intersect(fB, bA)) members.add(x)
    // common-caller hubs and their two branches down to each anchor
    for (const hub of intersect(bA, bB)) {
      members.add(hub)
      const fHub = bfs([hub], fwd)
      for (const x of intersect(fHub, bA)) members.add(x)
      for (const x of intersect(fHub, bB)) members.add(x)
    }
  }
  // a single anchor (or unlinked chain) still focuses the anchor itself
  if (members.size === 0) for (const a of anchors) for (const x of anchorContainers(index, a)) members.add(x)

  const expanded = new Set<string>([...members, ...anchors])
  for (const t of [...expanded]) for (const anc of index.ancestry(t)) expanded.add(anc)

  return { anchors, members, expanded, pins: [] }
}

/** Is a node kept when the flow is active? True if it, an ancestor, or a
 * descendant is a flow target — so containers of corridor nodes survive at
 * shallow levels and corridor methods survive when drilled into. */
export function inFlow(index: GraphIndex, focus: FlowFocus, nodeId: string): boolean {
  if (focus.expanded.has(nodeId)) return true // node itself, or an ancestor of a target
  const anchors = new Set(focus.anchors)
  for (const anc of index.ancestry(nodeId)) if (focus.members.has(anc) || anchors.has(anc)) return true
  return false
}

/** Pinned extras to show at the current parent: persistent focus pins (and any
 * Ctrl-click adds) that are neither already a child of the parent, the parent
 * itself, nor an ancestor of it (those live in the breadcrumb). Descendants of
 * the parent ARE shown — a deep anchor pinned into a shallow view is the point,
 * and the connector machinery wires it to its visible ancestor. */
export function flowExtras(index: GraphIndex, parentId: string | null, ids: string[]): string[] {
  const baseIds = new Set(index.childrenOf(parentId).map((n) => n.id))
  const parentAnc = new Set(parentId ? index.ancestry(parentId) : [])
  const out: string[] = []
  const seen = new Set<string>()
  for (const id of ids) {
    if (seen.has(id) || baseIds.has(id) || id === parentId || parentAnc.has(id)) continue
    if (!index.node(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}
