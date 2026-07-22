import type { GraphIndex } from './graph'
import type { GraphEdge, GraphNode } from '@/types/graph'

/** True for real extracted edges; false for per-level roll-up projections,
 * which re-state the same underlying flow once per ancestor level. */
export function isLeafEdge(e: GraphEdge): boolean {
  return !e.id.includes('__L')
}

/** Display identity for an endpoint outside the view: functions report as
 * their containing class/module, everything else as itself. */
export function representativeOf(index: GraphIndex, id: string): GraphNode | null {
  const n = index.node(id)
  if (!n) return null
  if (n.type === 'function' && n.parent) return index.node(n.parent) ?? n
  return n
}

const RELATION_RANK = ['instantiates', 'calls', 'inherits', 'imports'] as const
/** The most meaningful relation to surface when one caller relates several ways. */
export function strongestRelation(relations: Iterable<string>): string {
  const set = new Set(relations)
  for (const r of RELATION_RANK) if (set.has(r)) return r
  return set.values().next().value ?? 'calls'
}

/**
 * Collapse rows whose nodes are ancestors of other rows' nodes: a module and a
 * class inside it are ONE caller, listed once at the most specific level
 * (`novapilot` + `NovaPilot` → the `NovaPilot` row). The ancestor row's tallies
 * are merged into the heaviest surviving descendant via `merge(winner, absorbed)`.
 */
export function dedupeToDeepest<T extends { node: GraphNode }>(
  index: GraphIndex,
  rows: T[],
  merge: (winner: T, absorbed: T) => void,
): T[] {
  if (rows.length < 2) return rows
  const ancestryOf = new Map(rows.map((r) => [r.node.id, new Set(index.ancestry(r.node.id))]))
  const hasDescendantRow = (r: T) =>
    rows.some((o) => o !== r && ancestryOf.get(o.node.id)!.has(r.node.id))
  const leaves = rows.filter((r) => !hasDescendantRow(r))
  for (const r of rows) {
    if (leaves.includes(r)) continue
    const under = leaves.filter((l) => ancestryOf.get(l.node.id)!.has(r.node.id))
    if (under.length === 0) continue // unreachable, but never drop data silently
    merge(under[0], r)
  }
  return leaves
}

// The left-bar "Call Sites" panel: every node OUTSIDE the current view that
// exchanges edges with it, ranked by how much flow crosses the boundary.
//
// Counting rules (each underlying flow counts exactly ONCE):
// - Only LEAF edges are consumed. Roll-ups re-aggregate the same flow at every
//   ancestor level, so mixing levels double-counts a node and its ancestors.
// - A side is "inside" when its endpoint is a BASE child of the drill parent
//   or sits anywhere under one. Pinned nodes are deliberately NOT inside:
//   their rows must survive pinning (as the unpin affordance), and flows into
//   a pinned subtree stay listed even when the canvas cannot draw them.
// - An edge incident to the drill parent itself counts too — the parent IS
//   the view (e.g. external subclasses of a drilled-into class).
// - External endpoints are grouped to a representative: functions report as
//   their class/module, everything else as itself. That keeps one row per
//   meaningful unit instead of one per method.

export interface ViewConnection {
  node: GraphNode
  /** Summed weight of leaf edges external → view (it calls into the view). */
  inWeight: number
  /** Summed weight of leaf edges view → external (the view calls it). */
  outWeight: number
  total: number
}

export function computeViewConnections(
  index: GraphIndex,
  baseIds: Set<string>,
  parentId: string | null,
): ViewConnection[] {
  const excluded = new Set<string>()
  if (parentId) {
    excluded.add(parentId)
    for (const a of index.ancestry(parentId)) excluded.add(a)
  }

  /** The base child this id sits on/under, or null if outside the view. */
  const ownerOf = (id: string): string | null => {
    let cur: string | undefined = id
    while (cur) {
      if (baseIds.has(cur)) return cur
      cur = index.node(cur)?.parent ?? undefined
    }
    return null
  }

  const acc = new Map<string, ViewConnection>()
  const add = (rep: GraphNode, dir: 'in' | 'out', weight: number) => {
    if (excluded.has(rep.id)) return
    let c = acc.get(rep.id)
    if (!c) {
      c = { node: rep, inWeight: 0, outWeight: 0, total: 0 }
      acc.set(rep.id, c)
    }
    if (dir === 'in') c.inWeight += weight
    else c.outWeight += weight
    c.total += weight
  }

  for (const e of index.graph.edges) {
    if (!isLeafEdge(e)) continue // roll-up: same flow, higher level
    const sIn = ownerOf(e.source) !== null || e.source === parentId
    const tIn = ownerOf(e.target) !== null || e.target === parentId
    if (sIn === tIn) continue
    const externalId = sIn ? e.target : e.source
    if (excluded.has(externalId)) continue
    const rep = representativeOf(index, externalId)
    if (!rep) continue
    add(rep, sIn ? 'out' : 'in', e.weight ?? 1)
  }

  // One row per real caller: fold a module/package row into the class or
  // function row beneath it (`novapilot` + `NovaPilot` → `NovaPilot`).
  const ranked = [...acc.values()].sort(
    (a, b) => b.total - a.total || a.node.name.localeCompare(b.node.name),
  )
  return dedupeToDeepest(index, ranked, (w, a) => {
    w.inWeight += a.inWeight
    w.outWeight += a.outWeight
    w.total += a.total
  }).sort((a, b) => b.total - a.total || a.node.name.localeCompare(b.node.name))
}
