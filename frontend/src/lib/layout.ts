import ELK from 'elkjs/lib/elk.bundled.js'
import type { GraphNode } from '@/types/graph'

const elk = new ELK()

export type Positions = Record<string, { x: number; y: number }>

/** ELK-computed orthogonal route + label box for one edge. */
export interface EdgeRoute {
  points: { x: number; y: number }[]
  label?: { x: number; y: number; width: number; height: number }
}

export interface LayoutResult {
  positions: Positions
  routes: Record<string, EdgeRoute>
  /** Full drawing extent from ELK — includes edge routes and label boxes,
   * which can stick out past the node bounding box. Frame THIS, not the nodes. */
  bounds?: { width: number; height: number }
  /** Per-node handle offsets (px from node top-left). In the default
   * horizontal flow these are y-offsets on the east (out) / west (in) sides;
   * in a DOWN flow they are x-offsets on the south (out) / north (in) sides.
   * Fanned so edges never share an exit/entry segment. */
  handles: Record<string, { in: number[]; out: number[] }>
  /** Which handle index each edge uses at its source (out) / target (in). */
  edgeHandles: Record<string, { source: number; target: number }>
  /** Edge-attachment axis: 'H' = east/west ports (left→right flow, the
   * default), 'V' = south/north ports (top→bottom flow, hub/class-diagram
   * views). The card renderer places its handles to match. */
  orientation: 'H' | 'V'
}

// ── Edge label measurement ──────────────────────────────────────────────────
// Must mirror LabeledEdge's pill styling (max-w-[220px], text-[10.5px],
// leading-snug, px-2.5 py-[3px] + 1px border). ELK reserves exactly this box,
// so under-measuring would let a pill spill onto a card — text is measured
// with a real canvas (plus a safety margin), not estimated per character.
const LABEL_MAX_W = 220
const LABEL_LINE_H = 15
const LABEL_PAD_X = 22
const LABEL_PAD_Y = 8
// Must match the app font stack (index.css). Inter is a webfont: if the canvas
// measures with a fallback before it loads, widths can differ — the safety
// margin and the conservative wrap width below absorb that, always erring
// toward reserving MORE space than the browser will use.
const LABEL_FONT = "400 10.5px 'Inter', system-ui, sans-serif"
const LABEL_SAFETY = 1.15
const LABEL_WRAP_CONSERVATISM = 0.93

let measureCtx: CanvasRenderingContext2D | null | undefined
const labelBoxCache = new Map<string, { width: number; height: number }>()

// The first layout must not measure with a fallback font while the webfont is
// still loading — that made the very first paint differ from every later one
// by a few pixels. Wait once for the font set, then forget pre-font measures.
let fontsReady: Promise<void> | undefined
function ensureFontsLoaded(): Promise<void> {
  if (!fontsReady) {
    fontsReady =
      typeof document !== 'undefined' && document.fonts?.ready
        ? document.fonts.ready.then(() => labelBoxCache.clear())
        : Promise.resolve()
  }
  return fontsReady
}

function heuristicLabelBox(text: string) {
  const textW = Math.ceil(text.length * 5.2)
  const lines = Math.max(1, Math.ceil(textW / (LABEL_MAX_W - LABEL_PAD_X)))
  return {
    width: Math.min(LABEL_MAX_W, textW + LABEL_PAD_X),
    height: lines * LABEL_LINE_H + LABEL_PAD_Y,
  }
}

function estimateLabelBox(text: string): { width: number; height: number } {
  const cached = labelBoxCache.get(text)
  if (cached) return cached
  if (measureCtx === undefined) {
    measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
  }
  let box: { width: number; height: number }
  if (!measureCtx) {
    box = heuristicLabelBox(text)
  } else {
    measureCtx.font = LABEL_FONT
    // Wrap at a slightly NARROWER width than the browser will, so the line
    // count (→ reserved height) can only over-estimate, never under.
    const maxInner = (LABEL_MAX_W - LABEL_PAD_X) * LABEL_WRAP_CONSERVATISM
    const spaceW = measureCtx.measureText(' ').width
    // Greedy word wrap, like the browser breaks the pill text.
    let lines = 1
    let lineW = 0
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const w = measureCtx.measureText(word).width
      const withSpace = lineW > 0 ? lineW + spaceW + w : w
      if (lineW > 0 && withSpace > maxInner) {
        lines += 1
        lineW = w
      } else {
        lineW = withSpace
      }
    }
    // Width rule of a block element with max-width: any text that wraps fills
    // the cap EXACTLY (220px); only single-line text shrink-wraps. So reserve
    // from the full unwrapped text width, not the longest wrapped line.
    const fullTextW = Math.ceil(measureCtx.measureText(text).width * LABEL_SAFETY)
    box = {
      width: Math.min(LABEL_MAX_W, fullTextW + LABEL_PAD_X),
      height: lines * LABEL_LINE_H + LABEL_PAD_Y,
    }
  }
  labelBoxCache.set(text, box)
  return box
}

// ── Engine options ──────────────────────────────────────────────────────────

/** Viewport aspect ratio the layout folds/packs toward. */
function viewportAspect(): number {
  if (typeof window === 'undefined') return 1.7
  const r = window.innerWidth / Math.max(1, window.innerHeight)
  return Math.min(2.1, Math.max(1.3, r))
}

// Only fold when the unwrapped layout is this much wider than the viewport
// shape — wrapping small graphs that already fit produces ugly detour wires.
const WRAP_TRIGGER = 1.45

const READING_OPTS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT', // left-to-right flow IS the reading direction
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.spacing.edgeLabel': '10',
  'elk.layered.spacing.nodeNodeBetweenLayers': '78',
  'elk.spacing.nodeNode': '46',
  'elk.spacing.edgeNode': '36',
  'elk.spacing.edgeEdge': '18',
  'elk.layered.spacing.edgeNodeBetweenLayers': '32',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '18',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  // Model order carries the reading order (nodes pre-sorted by importance):
  // it steers within-layer placement AND which way cycles break.
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.cycleBreaking.strategy': 'GREEDY_MODEL_ORDER',
  // Disconnected pieces pack deterministically toward the viewport shape
  // instead of stringing out in one long row.
  'elk.separateConnectedComponents': 'true',
  'elk.spacing.componentComponent': '90',
}

// Second-pass options: fold long chains into rows instead of one endless
// horizontal strip. Applied only when the plain layout overshoots the screen.
const WRAP_OPTS = {
  'elk.layered.wrapping.strategy': 'MULTI_EDGE',
  'elk.layered.wrapping.additionalEdgeSpacing': '64',
  'elk.layered.wrapping.multiEdge.improveCuts': 'true',
  'elk.layered.wrapping.multiEdge.improveWrappedEdges': 'true',
}

/** Uniform node box used for the whole-graph overview/minimap layout. */
export const OVERVIEW_NODE = { width: 26, height: 14 }

/**
 * Lay out the ENTIRE graph as a compact top-down tree (using structural
 * parent→child links), for the whole-graph minimap. Returns top-left positions.
 */
export async function layoutOverview(nodes: GraphNode[]): Promise<Positions> {
  if (nodes.length === 0) return {}
  const idset = new Set(nodes.map((n) => n.id))
  const edges = nodes
    .filter((n) => n.parent && idset.has(n.parent))
    .map((n) => ({ id: `s_${n.id}`, sources: [n.parent as string], targets: [n.id] }))

  const res = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'DOWN',
      'elk.layered.spacing.nodeNodeBetweenLayers': '24',
      'elk.spacing.nodeNode': '10',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
    },
    children: nodes.map((n) => ({ id: n.id, width: OVERVIEW_NODE.width, height: OVERVIEW_NODE.height })),
    edges,
  })
  const positions: Positions = {}
  for (const c of res.children ?? []) positions[c.id] = { x: c.x ?? 0, y: c.y ?? 0 }
  return positions
}

// Vertical gap between a card and its docked call-sites box below it.
export const CALLSITES_GAP = 16

export interface LayoutNode {
  id: string
  width: number
  height: number
  /**
   * Height of the call-sites box docked BELOW this card. The card + gap + box
   * form ONE layout unit, so no layout outcome can separate them. The unit's
   * top-left equals the card's top-left (no decomposition needed), and the
   * edge ports stay at the card's vertical center on the unit boundary —
   * valid because the box (236px) is never wider than any card.
   */
  boxHeight?: number
}
export interface LayoutEdge {
  id: string
  source: string
  target: string
  label?: string
  /** Fixed port-y override at the source/target node (px from node top).
   * Used by the container flow view to pin ports at method rows / the header
   * band. Absent on classic views — the fanned default applies. */
  sourceY?: number
  targetY?: number
  /** ELK straightness priority — a high value asks ELK to keep this edge
   * straight (aligned endpoints). Used by grid-layering chains so the grid
   * rows line up instead of cascading. */
  priority?: number
}

/**
 * The single layout engine: ELK layered, left→right reading flow. Edges
 * connect at fixed center ports (matching the React Flow handles), full-text
 * labels are measured and reserved as inline label boxes (provably no
 * label/card overlap), and ELK's orthogonal routes are returned so the
 * renderer draws exactly what ELK planned around. Long chains fold into rows
 * via a second wrapped pass when the plain result overshoots the viewport.
 */
/** Fan k handle positions around the card's vertical center. */
function fanOffsets(k: number, cardHeight: number): number[] {
  if (k <= 1) return [cardHeight / 2]
  const gap = Math.min(20, (cardHeight - 24) / (k - 1))
  return Array.from({ length: k }, (_, i) => cardHeight / 2 + (i - (k - 1) / 2) * gap)
}

export interface LayoutOptions {
  /** 'RIGHT' (default) lays out left→right with east/west ports; 'DOWN' lays
   * out top→bottom with south/north ports — used for hub / class-diagram
   * views where a fan-in of siblings reads better stacked horizontally. */
  direction?: 'RIGHT' | 'DOWN'
  /** Tighter spacing for label-less layouts (hover-only edge labels): the
   * default gaps assume inline label boxes ride the wires; without them the
   * same spacing reads as dead air and pushes the fitted zoom out. */
  compact?: boolean
}

/** Spacing overrides for compact (label-less) layouts. Wire-to-wire gaps stay
 * ≥12px so parallel runs remain distinguishable. */
const COMPACT_OPTS = {
  'elk.layered.spacing.nodeNodeBetweenLayers': '48',
  'elk.spacing.nodeNode': '36',
  'elk.spacing.edgeNode': '24',
  'elk.spacing.edgeEdge': '12',
  'elk.layered.spacing.edgeNodeBetweenLayers': '20',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '12',
}

export async function layoutElements(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  opts: LayoutOptions = {},
): Promise<LayoutResult> {
  const vertical = opts.direction === 'DOWN'
  const orientation: 'H' | 'V' = vertical ? 'V' : 'H'
  if (nodes.length === 0) return { positions: {}, routes: {}, handles: {}, edgeHandles: {}, orientation }
  await ensureFontsLoaded()
  const ids = new Set(nodes.map((n) => n.id))
  const valid = edges.filter((e) => ids.has(e.source) && ids.has(e.target))
  const aspect = viewportAspect()

  // One port per edge, fanned around the card's center: with a single shared
  // center port, every outgoing edge rides the same segment until it diverges
  // (visible as stacked solid/dashed wires). Ports stay within the CARD's
  // height, never on the docked call-sites box below it.
  const outIdx: Record<string, number> = {}
  const inIdx: Record<string, number> = {}
  const outCount = new Map<string, number>()
  const inCount = new Map<string, number>()
  for (const e of valid) {
    outIdx[e.id] = outCount.get(e.source) ?? 0
    outCount.set(e.source, outIdx[e.id] + 1)
    inIdx[e.id] = inCount.get(e.target) ?? 0
    inCount.set(e.target, inIdx[e.id] + 1)
  }
  // Fan around the card's width (DOWN: south/north ports) or height (RIGHT:
  // east/west ports) so parallel edges never share an exit/entry segment.
  const handles: Record<string, { in: number[]; out: number[] }> = {}
  for (const n of nodes) {
    const extent = vertical ? n.width : n.height
    handles[n.id] = {
      out: fanOffsets(outCount.get(n.id) ?? 0, extent),
      in: fanOffsets(inCount.get(n.id) ?? 0, extent),
    }
  }
  const edgeHandles: Record<string, { source: number; target: number }> = {}
  for (const e of valid) edgeHandles[e.id] = { source: outIdx[e.id], target: inIdx[e.id] }

  // Per-edge port overrides (container flow view): replace the fanned default
  // at this edge's slot so ELK ports and RF handles agree by construction.
  // Only the horizontal flow uses these (the container view is never DOWN).
  if (!vertical) {
    for (const e of valid) {
      if (e.sourceY != null) handles[e.source].out[outIdx[e.id]] = e.sourceY
      if (e.targetY != null) handles[e.target].in[inIdx[e.id]] = e.targetY
    }
  }

  const buildGraph = (layoutOptions: Record<string, string>) => ({
    id: 'root',
    layoutOptions: {
      ...layoutOptions,
      'elk.aspectRatio': aspect.toFixed(2),
      ...(vertical ? { 'elk.direction': 'DOWN' } : {}),
    },
    children: nodes.map((n) => {
      const nodeH = n.height + (n.boxHeight ? CALLSITES_GAP + n.boxHeight : 0)
      // DOWN: incoming edges enter the north edge (y=0), outgoing leave the
      // south edge (y=nodeH); the fanned offset is an x across the card width.
      // RIGHT: incoming on the west edge (x=0), outgoing on the east (x=width);
      // the fanned offset is a y down the card height.
      const ports = vertical
        ? [
            ...handles[n.id].in.map((x, i) => ({ id: `${n.id}__i${i}`, x, y: 0 })),
            ...handles[n.id].out.map((x, i) => ({ id: `${n.id}__o${i}`, x, y: nodeH })),
          ]
        : [
            ...handles[n.id].in.map((y, i) => ({ id: `${n.id}__i${i}`, x: 0, y })),
            ...handles[n.id].out.map((y, i) => ({ id: `${n.id}__o${i}`, x: n.width, y })),
          ]
      return {
        id: n.id,
        width: n.width,
        height: nodeH,
        layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
        ports,
      }
    }),
    edges: valid.map((e) => ({
      id: e.id,
      sources: [`${e.source}__o${outIdx[e.id]}`],
      targets: [`${e.target}__i${inIdx[e.id]}`],
      ...(e.priority ? { layoutOptions: { 'elk.layered.priority.straightness': String(e.priority) } } : {}),
      // Inline labels sit ON the wire, so ELK reserves real space for them in
      // the layer gaps — labels can no longer land on top of cards. The option
      // only takes effect on the label itself, not inherited from the root.
      labels: e.label
        ? [
            {
              id: `${e.id}__l`,
              text: e.label,
              ...estimateLabelBox(e.label),
              layoutOptions: { 'elk.edgeLabels.inline': 'true' },
            },
          ]
        : undefined,
    })),
  })

  const baseOpts = opts.compact ? { ...READING_OPTS, ...COMPACT_OPTS } : READING_OPTS
  let res = await elk.layout(buildGraph(baseOpts))

  // Pass 2: if the plain layout came out far wider than the screen shape
  // (a long call chain), re-run with wrapping so it folds into rows.
  if (res.width && res.height && res.width / Math.max(1, res.height) > aspect * WRAP_TRIGGER) {
    res = await elk.layout(buildGraph({ ...baseOpts, ...WRAP_OPTS }))
  }

  const positions: Positions = {}
  for (const child of res.children ?? []) {
    positions[child.id] = { x: child.x ?? 0, y: child.y ?? 0 }
  }

  const routes: Record<string, EdgeRoute> = {}
  for (const e of res.edges ?? []) {
    const sec = e.sections?.[0]
    if (!sec) continue
    const lab = e.labels?.[0]
    routes[e.id] = {
      points: [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint],
      label:
        lab && lab.x != null && lab.y != null
          ? { x: lab.x, y: lab.y, width: lab.width ?? 0, height: lab.height ?? 0 }
          : undefined,
    }
  }
  return {
    positions,
    routes,
    bounds: res.width && res.height ? { width: res.width, height: res.height } : undefined,
    handles,
    edgeHandles,
    orientation,
  }
}
