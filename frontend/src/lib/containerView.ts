import type { GraphEdge, GraphNode } from '@/types/graph'
import type { GraphIndex } from './graph'
import { CONTAINER, CONTAINER_W, METHOD_CARD, containerHeight, containerRowY } from './constants'

/**
 * Pure derivation of the class-container "flow view" model.
 *
 * A visible class renders as a CONTAINER (translucent box) with its
 * flow-relevant methods stacked inside, instead of an opaque drillable card —
 * but only when at least one of its methods earns a place:
 *
 *   seed rule  — a method is seeded when ANY edge crosses its class boundary
 *                to/from something in scope (a view node, or a method of a
 *                different visible class), or when the method itself is pinned.
 *   closure    — forward BFS from the seeds over same-class `calls` edges
 *                ("draw what the arrows reach").
 *
 * Classes with zero visible methods stay plain cards. When NO class has a
 * visible method, `deriveContainerView` returns null and the canvas runs the
 * classic path byte-for-byte (datasets without class nodes always hit this).
 */

export interface ContainerRow {
  id: string
  node: GraphNode
  /** Top of the method card, relative to the container's top-left. */
  y: number
}

export interface ContainerSpec {
  /** Equals the class node id — every id-keyed feature keeps working. */
  id: string
  node: GraphNode
  width: number
  height: number
  rows: ContainerRow[]
  totalMethods: number
  /** Per-method handle fans (y-offsets within the METHOD card). */
  methodHandles: Record<string, { in: number[]; out: number[] }>
}

/** One drawable non-internal edge, with ELK + React Flow anchoring resolved. */
export interface ViewEdgeSpec {
  edge: GraphEdge
  /** ELK endpoints (method-anchored sides remapped to their container). */
  elkSource: string
  elkTarget: string
  /** Port-y overrides, relative to the ELK node's top. */
  sourceY?: number
  targetY?: number
  /** React Flow endpoints (real node ids — method card ids where anchored). */
  rfSource: string
  rfTarget: string
  rfSourceHandle?: string
  rfTargetHandle?: string
  /** Container ids for hover logic when a side is method-anchored. */
  anchorSource?: string
  anchorTarget?: string
  /** Route needs extending from the container border to the method card. */
  extendSource?: boolean
  extendTarget?: boolean
}

export interface InternalEdgeSpec {
  edge: GraphEdge
  containerId: string
  sourceRow: number
  targetRow: number
}

export interface ContainerView {
  containers: ContainerSpec[]
  containerById: Map<string, ContainerSpec>
  /** method id -> owning container id (visible methods only). */
  methodOwner: Map<string, string>
  /** Pinned method ids absorbed into a container (not standalone cards). */
  absorbedPinned: Set<string>
  edgeSpecs: ViewEdgeSpec[]
  internalEdges: InternalEdgeSpec[]
}

/** Fan k offsets around a card's vertical center (mirror of layout.ts). */
function fan(k: number, cardHeight: number): number[] {
  if (k <= 1) return [cardHeight / 2]
  const gap = Math.min(20, (cardHeight - 24) / (k - 1))
  return Array.from({ length: k }, (_, i) => cardHeight / 2 + (i - (k - 1) / 2) * gap)
}

/** Fan k offsets inside the container's header band (class-anchored edges). */
function bandFan(k: number): number[] {
  const top = 12
  const bottom = CONTAINER.headerH - 8
  if (k <= 1) return [(top + bottom) / 2]
  const step = (bottom - top) / (k - 1)
  return Array.from({ length: k }, (_, i) => top + i * step)
}

const edgeSortKey = (e: GraphEdge) => [e.call_sites?.[0] ?? Number.MAX_SAFE_INTEGER, e.id] as const

export function deriveContainerView(
  index: GraphIndex,
  viewNodes: GraphNode[],
  pinnedIds: string[],
): ContainerView | null {
  const classes = viewNodes.filter((n) => n.type === 'class' && n.children.length > 0)
  if (classes.length === 0) return null

  const vset = new Set(viewNodes.map((n) => n.id))
  // ALL methods of visible classes (owner map drives seeding & classification).
  const owner = new Map<string, string>()
  for (const c of classes) {
    for (const mid of c.children) {
      const m = index.node(mid)
      if (m && m.type === 'function') owner.set(mid, c.id)
    }
  }

  const inScope = (x: string) => vset.has(x) || owner.has(x)
  const crosses = (m: string, x: string) => x !== owner.get(m) && owner.get(x) !== owner.get(m)

  // Seeds: pinned methods + boundary-crossing edges (any relation, either way).
  const seeds = new Set<string>(pinnedIds.filter((p) => owner.has(p)))
  for (const e of index.graph.edges) {
    for (const [m, x] of [
      [e.source, e.target],
      [e.target, e.source],
    ] as const) {
      if (owner.has(m) && inScope(x) && crosses(m, x)) seeds.add(m)
    }
  }

  // Forward closure over same-class calls.
  const callAdj = new Map<string, string[]>()
  for (const e of index.graph.edges) {
    if (e.relation !== 'calls') continue
    if (!callAdj.has(e.source)) callAdj.set(e.source, [])
    callAdj.get(e.source)!.push(e.target)
  }
  const visible = new Set(seeds)
  const queue = [...seeds]
  while (queue.length) {
    const m = queue.pop()!
    for (const t of callAdj.get(m) ?? []) {
      if (owner.get(t) === owner.get(m) && !visible.has(t)) {
        visible.add(t)
        queue.push(t)
      }
    }
  }

  // Containers = classes with >=1 visible method; others stay plain cards.
  const containers: ContainerSpec[] = []
  for (const c of classes) {
    const rows = c.children
      .map((mid) => index.node(mid))
      .filter((m): m is GraphNode => Boolean(m) && visible.has(m!.id))
      .sort((a, b) => a.source_line_start - b.source_line_start)
      .map((m, i) => ({ id: m.id, node: m, y: containerRowY(i) }))
    if (rows.length === 0) continue
    containers.push({
      id: c.id,
      node: c,
      width: CONTAINER_W,
      height: containerHeight(rows.length),
      rows,
      totalMethods: c.children.length,
      methodHandles: {}, // filled after edge classification
    })
  }
  if (containers.length === 0) return null

  const containerById = new Map(containers.map((c) => [c.id, c]))
  const methodOwner = new Map<string, string>()
  for (const c of containers) for (const r of c.rows) methodOwner.set(r.id, c.id)
  const rowIndex = new Map<string, number>()
  for (const c of containers) c.rows.forEach((r, i) => rowIndex.set(r.id, i))

  const absorbedPinned = new Set(pinnedIds.filter((p) => methodOwner.has(p)))

  // ---- edge classification (visible set is final) ----
  const drawable = (x: string) => vset.has(x) || methodOwner.has(x)
  const candidates = index.graph.edges
    .filter((e) => drawable(e.source) && drawable(e.target) && e.source !== e.target)
    .sort((a, b) => {
      const [ka, ia] = edgeSortKey(a)
      const [kb, ib] = edgeSortKey(b)
      return ka - kb || (ia < ib ? -1 : 1)
    })

  const internalEdges: InternalEdgeSpec[] = []
  const cross: ViewEdgeSpec[] = []
  for (const e of candidates) {
    const so = methodOwner.get(e.source)
    const to = methodOwner.get(e.target)
    if (so && to && so === to) {
      internalEdges.push({
        edge: e,
        containerId: so,
        sourceRow: rowIndex.get(e.source)!,
        targetRow: rowIndex.get(e.target)!,
      })
      continue
    }
    // Degenerate: class C <-> visible method of the same C.
    if ((containerById.has(e.source) && to === e.source) || (containerById.has(e.target) && so === e.target)) {
      continue
    }
    cross.push({
      edge: e,
      elkSource: so ?? e.source,
      elkTarget: to ?? e.target,
      rfSource: e.source,
      rfTarget: e.target,
      anchorSource: so,
      anchorTarget: to,
      extendSource: Boolean(so),
      extendTarget: Boolean(to),
    })
  }

  // Roll-up dedupe: a class-anchored calls/instantiates edge is redundant when
  // a rendered edge of the same relation and opposite endpoint already anchors
  // to a visible method of that class. `inherits` is never suppressed.
  // Keys use the ELK (container-remapped) far endpoint so they match the
  // suppression probes' raw class-id endpoints even when BOTH sides of the
  // sibling edge are method-anchored.
  const methodAnchored = new Set(
    cross.flatMap((s) => {
      const out: string[] = []
      if (s.anchorSource) out.push(`${s.anchorSource}|${s.edge.relation}|>${s.elkTarget}`)
      if (s.anchorTarget) out.push(`${s.anchorTarget}|${s.edge.relation}|<${s.elkSource}`)
      return out
    }),
  )
  const suppressed = (s: ViewEdgeSpec): boolean => {
    if (s.anchorSource || s.anchorTarget) return false
    if (s.edge.relation !== 'calls' && s.edge.relation !== 'instantiates') return false
    if (containerById.has(s.edge.target) && methodAnchored.has(`${s.edge.target}|${s.edge.relation}|<${s.edge.source}`)) return true
    if (containerById.has(s.edge.source) && methodAnchored.has(`${s.edge.source}|${s.edge.relation}|>${s.edge.target}`)) return true
    return false
  }
  const edgeSpecs = cross.filter((s) => !suppressed(s))

  // ---- port-y assignment ----
  // Method fans: count in/out cross edges per visible method.
  const mOut = new Map<string, ViewEdgeSpec[]>()
  const mIn = new Map<string, ViewEdgeSpec[]>()
  // Class-anchored (band) fans per container.
  const bOut = new Map<string, ViewEdgeSpec[]>()
  const bIn = new Map<string, ViewEdgeSpec[]>()
  for (const s of edgeSpecs) {
    if (s.anchorSource) (mOut.get(s.rfSource) ?? mOut.set(s.rfSource, []).get(s.rfSource)!).push(s)
    else if (containerById.has(s.elkSource)) (bOut.get(s.elkSource) ?? bOut.set(s.elkSource, []).get(s.elkSource)!).push(s)
    if (s.anchorTarget) (mIn.get(s.rfTarget) ?? mIn.set(s.rfTarget, []).get(s.rfTarget)!).push(s)
    else if (containerById.has(s.elkTarget)) (bIn.get(s.elkTarget) ?? bIn.set(s.elkTarget, []).get(s.elkTarget)!).push(s)
  }
  for (const [mid, specs] of mOut) {
    const ys = fan(specs.length, METHOD_CARD.height)
    const c = containerById.get(methodOwner.get(mid)!)!
    const rowY = c.rows[rowIndex.get(mid)!].y
    specs.forEach((s, i) => {
      s.sourceY = rowY + ys[i]
      s.rfSourceHandle = `out-${i}`
    })
    const mh = (c.methodHandles[mid] ??= { in: [], out: [] })
    mh.out = ys
  }
  for (const [mid, specs] of mIn) {
    const ys = fan(specs.length, METHOD_CARD.height)
    const c = containerById.get(methodOwner.get(mid)!)!
    const rowY = c.rows[rowIndex.get(mid)!].y
    specs.forEach((s, i) => {
      s.targetY = rowY + ys[i]
      s.rfTargetHandle = `in-${i}`
    })
    const mh = (c.methodHandles[mid] ??= { in: [], out: [] })
    mh.in = ys
  }
  for (const specs of bOut.values()) {
    const ys = bandFan(specs.length)
    specs.forEach((s, i) => (s.sourceY = ys[i]))
  }
  for (const specs of bIn.values()) {
    const ys = bandFan(specs.length)
    specs.forEach((s, i) => (s.targetY = ys[i]))
  }
  // Ensure every visible method has a handles entry (possibly empty fans).
  for (const c of containers) for (const r of c.rows) c.methodHandles[r.id] ??= { in: [], out: [] }

  return { containers, containerById, methodOwner, absorbedPinned, edgeSpecs, internalEdges }
}
