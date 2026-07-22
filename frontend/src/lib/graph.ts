import type { CodeGraph, GraphNode, GraphEdge } from '@/types/graph'
import { buildPackageColorMap } from './palette'

/** A queryable index over a CodeGraph — built once, read everywhere. */
export class GraphIndex {
  readonly graph: CodeGraph
  private byId = new Map<string, GraphNode>()
  private colorMap: Record<string, string>

  constructor(graph: CodeGraph) {
    this.graph = graph
    for (const n of graph.nodes) this.byId.set(n.id, n)
    // Top-level package keys in declaration order → stable colors.
    const packageKeys = graph.nodes
      .filter((n) => n.level === 0)
      .map((n) => n.package_color)
    this.colorMap = buildPackageColorMap(Array.from(new Set(packageKeys)))
  }

  node(id: string): GraphNode | undefined {
    return this.byId.get(id)
  }

  accentFor(node: GraphNode): string {
    return this.colorMap[node.package_color] ?? '#7c8cff'
  }

  /** Nodes visible at the view whose container is `parentId` (null = system). */
  childrenOf(parentId: string | null): GraphNode[] {
    return this.graph.nodes.filter((n) => n.parent === parentId)
  }

  /** Edges among a given set of node ids (both endpoints present). */
  edgesAmong(nodeIds: Set<string>): GraphEdge[] {
    return this.graph.edges.filter(
      (e) => nodeIds.has(e.source) && nodeIds.has(e.target),
    )
  }

  /** The edges to draw for ANY view. Uniform-level views (all siblings) fall
   * back to `edgesAmong` unchanged. But once nodes from several depths share a
   * view — a Ctrl-click pin, or focus mode — uniform-level roll-ups can't
   * connect, say, an L1 module to a pinned L0 package, so the real call would
   * silently vanish. So we project every leaf edge onto the nearest VISIBLE
   * ancestor of each endpoint and aggregate — "roll up to the nearest visible
   * node". When a projected pair matches a real edge (the uniform case) that
   * edge's id and enriched label are reused, so those views are identical to
   * before; only genuinely cross-level pairs get a synthesized `flow_…` edge
   * (label borrowed from a leaf). */
  projectEdges(nodeIds: Set<string>): GraphEdge[] {
    // Fast path: a same-level view needs no projection.
    if (!this.isMixedLevel(nodeIds)) return this.edgesAmong(nodeIds)

    const nearest = (id: string): string | null => {
      let cur: string | undefined = id
      while (cur) {
        if (nodeIds.has(cur)) return cur
        cur = this.byId.get(cur)?.parent ?? undefined
      }
      return null
    }
    // Existing edge per (source,target,relation), preferring a leaf over a roll-up.
    const existing = new Map<string, GraphEdge>()
    for (const e of this.graph.edges) {
      const key = `${e.source}__${e.target}__${e.relation}`
      const cur = existing.get(key)
      if (!cur || (cur.id.includes('__L') && !e.id.includes('__L'))) existing.set(key, e)
    }
    type Agg = { source: string; target: string; relation: string; weight: number; label: string; confidence: string }
    const agg = new Map<string, Agg>()
    for (const e of this.graph.edges) {
      if (e.id.includes('__L')) continue // project from leaf edges only
      const vs = nearest(e.source)
      const vt = nearest(e.target)
      if (!vs || !vt || vs === vt) continue
      const key = `${vs}__${vt}__${e.relation}`
      let a = agg.get(key)
      if (!a) {
        a = { source: vs, target: vt, relation: e.relation, weight: 0, label: '', confidence: 'INFERRED' }
        agg.set(key, a)
      }
      a.weight += e.weight ?? 1
      if (e.confidence === 'EXTRACTED') a.confidence = 'EXTRACTED'
      if (!a.label && e.label) a.label = e.label
    }
    const out: GraphEdge[] = []
    for (const [key, a] of agg) {
      const e0 = existing.get(key)
      const level = Math.max(this.byId.get(a.source)?.level ?? 0, this.byId.get(a.target)?.level ?? 0)
      out.push({
        id: e0 ? e0.id : `flow_${key}`,
        source: a.source,
        target: a.target,
        relation: a.relation as GraphEdge['relation'],
        level: level as GraphEdge['level'],
        label: e0?.label || a.label,
        confidence: (e0?.confidence ?? a.confidence) as GraphEdge['confidence'],
        weight: a.weight,
      })
    }
    return out
  }

  /** True when the visible set spans more than one depth (a pin or focus mixes
   * levels), so edges need projecting rather than exact same-level matching. */
  private isMixedLevel(nodeIds: Set<string>): boolean {
    let level = -1
    for (const id of nodeIds) {
      const l = this.byId.get(id)?.level
      if (l == null) continue
      if (level === -1) level = l
      else if (l !== level) return true
    }
    return false
  }

  /** Whether a node can be drilled into (has children). */
  hasChildren(node: GraphNode): boolean {
    return node.children.length > 0
  }

  /** Ancestor ids from root → node's parent (excludes the node itself). */
  ancestry(id: string): string[] {
    const chain: string[] = []
    let cur = this.byId.get(id)
    while (cur?.parent) {
      chain.unshift(cur.parent)
      cur = this.byId.get(cur.parent)
    }
    return chain
  }

  /** Direct callers / callees of a node (used by the side panel). Distinct
   * nodes — a pair connected by several relations (calls + imports roll-ups)
   * still lists once. */
  calls(id: string): GraphNode[] {
    const seen = new Set<string>()
    return this.graph.edges
      .filter((e) => e.source === id && !seen.has(e.target) && (seen.add(e.target), true))
      .map((e) => this.byId.get(e.target))
      .filter((n): n is GraphNode => Boolean(n))
  }

  /** All edges targeting a node (used for external call-site aggregation). */
  callerEdges(id: string): GraphEdge[] {
    return this.graph.edges.filter((e) => e.target === id)
  }

  calledBy(id: string): GraphNode[] {
    const seen = new Set<string>()
    return this.graph.edges
      .filter((e) => e.target === id && !seen.has(e.source) && (seen.add(e.source), true))
      .map((e) => this.byId.get(e.source))
      .filter((n): n is GraphNode => Boolean(n))
  }

  /** Case-insensitive name/id search, ranked by match quality. */
  search(query: string, limit = 8): GraphNode[] {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const scored: { node: GraphNode; score: number }[] = []
    for (const n of this.graph.nodes) {
      const name = n.name.toLowerCase()
      const id = n.id.toLowerCase()
      let score = 0
      if (name === q) score = 100
      else if (name.startsWith(q)) score = 70
      else if (name.includes(q)) score = 45
      else if (id.includes(q)) score = 25
      if (score > 0) {
        // Prefer leaf-most, then shorter names.
        score += n.level * 2 - name.length * 0.1
        scored.push({ node: n, score })
      }
    }
    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((s) => s.node)
  }
}
