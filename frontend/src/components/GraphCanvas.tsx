import { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  MarkerType,
  useNodesState,
  useEdgesState,
  useReactFlow,
  type Node,
  type Edge,
  type NodeMouseHandler,
  type OnNodeDrag,
} from '@xyflow/react'
import { useState } from 'react'
import { useGraph } from '@/lib/store'
import type { GraphNode } from '@/types/graph'
import { dedupeToDeepest, isLeafEdge, representativeOf, strongestRelation } from '@/lib/viewConnections'
import { inFlow, flowExtras } from '@/lib/flowFocus'
import { layoutElements, CALLSITES_GAP, type LayoutResult, type LayoutNode } from '@/lib/layout'
import { NODE_SIZE, EXTEND_SIZE, CAMERA_MS, FIT_PADDING, FIT_MAX_ZOOM, CONTAINER, METHOD_CARD } from '@/lib/constants'
import { computeConnectors } from '@/lib/connectors'
import { deriveContainerView } from '@/lib/containerView'
import { camDur } from '@/lib/motion'
import { GraphCard, type CardData } from './nodes/GraphCard'
import { ClassContainerNode, type ContainerData } from './nodes/ClassContainerNode'
import { MethodCardNode, type MethodCardData } from './nodes/MethodCardNode'
import { ExtendNode, type ExtendData } from './nodes/ExtendNode'
import {
  CallSitesNode,
  callSitesHeight,
  CALLSITES_WIDTH,
  type CallSiteEntry,
  type CallSitesData,
} from './nodes/CallSitesNode'
import { LabeledEdge, type EdgeData } from './edges/LabeledEdge'
import { HoverCard } from './HoverCard'
import { ZoomControls } from './ZoomControls'
import { SettingsMenu } from './SettingsMenu'
import { GraphMinimap } from './GraphMinimap'

const nodeTypes = {
  card: GraphCard,
  extend: ExtendNode,
  callsites: CallSitesNode,
  container: ClassContainerNode,
  method: MethodCardNode,
}
const edgeTypes = { labeled: LabeledEdge }

export function GraphCanvas() {
  const index = useGraph((s) => s.index)
  const path = useGraph((s) => s.path)
  const focusId = useGraph((s) => s.focusId)
  const addedIds = useGraph((s) => s.addedIds)
  const focus = useGraph((s) => s.focus)
  const datasetKey = useGraph((s) => s.datasetKey)
  const parentId = path.length ? path[path.length - 1] : null

  // In focus mode, pinned extras = the persistent flow pins plus any Ctrl-adds.
  const pinnedIds = useMemo(
    () => (focus ? [...new Set([...focus.pins, ...addedIds])] : addedIds),
    [focus, addedIds],
  )

  const { fitView, setCenter } = useReactFlow()

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>([])
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [layout, setLayout] = useState<{ sig: string; res: LayoutResult }>({
    sig: '',
    res: { positions: {}, routes: {}, handles: {}, edgeHandles: {} },
  })
  const tooltip = useGraph((s) => s.tooltip)
  // Tracks the last framed "view" — parent + pinned set — so the camera
  // refits on drill but not on unrelated re-renders.
  const prevView = useRef<string | undefined>(undefined)
  const containerRef = useRef<HTMLDivElement>(null)

  // Default level nodes (the sibling group at this level).
  const baseChildIds = useMemo(
    () => new Set(index.childrenOf(parentId).map((n) => n.id)),
    [index, parentId],
  )

  // Visible nodes = the level's siblings + pinned extras. In focus mode the
  // siblings are filtered to the flow corridor, and the extras are the frozen
  // flow pins (context from other levels) rather than only Ctrl-adds.
  const viewNodes = useMemo(() => {
    let base = index.childrenOf(parentId)
    if (focus) base = base.filter((n) => inFlow(index, focus, n.id))
    const extraIds = flowExtras(index, parentId, pinnedIds)
    if (extraIds.length === 0) return base
    const seen = new Set(base.map((n) => n.id))
    const extra = extraIds
      .filter((id) => !seen.has(id))
      .map((id) => index.node(id))
      .filter((n): n is GraphNode => Boolean(n))
    return [...base, ...extra]
  }, [index, parentId, pinnedIds, focus])

  const visibleIds = useMemo(() => new Set(viewNodes.map((n) => n.id)), [viewNodes])

  // One edge path for every view: projectEdges is `edgesAmong` for uniform
  // levels and projects to nearest-visible endpoints once a pin or focus mixes
  // depths — so pinned nodes and focus mode share the exact same behavior.
  const viewEdges = useMemo(() => index.projectEdges(visibleIds), [index, visibleIds])

  // Container flow view: null on classless views — every branch below then
  // runs the classic path unchanged.
  const cv = useMemo(() => deriveContainerView(index, viewNodes, pinnedIds), [index, viewNodes, pinnedIds])

  // Connectors: link pinned nodes to their nearest visible ancestor via the
  // containment hierarchy (direct edge, or an "extend" node hiding the gap).
  // Pinned methods absorbed into a container are excluded — the cross edge
  // into the container already tells their story.
  const connectors = useMemo(
    () =>
      computeConnectors(
        index,
        visibleIds,
        pinnedIds.filter((id) => visibleIds.has(id) && !cv?.absorbedPinned.has(id)),
      ),
    [index, visibleIds, pinnedIds, cv],
  )

  // External call sites: for each visible node, callers that live OUTSIDE the
  // current level get aggregated into ONE scrollable "call sites" box docked
  // below that node — never one ghost card per caller. Counting rules match
  // the sidebar panel (viewConnections.ts): leaf edges only, one row per real
  // caller (grouped to class/module, ancestor rows folded into deeper ones),
  // and the drill parent's own re-exports are containment, not calls.
  const callSites = useMemo(() => {
    const parentAnc = new Set<string>()
    if (parentId) {
      parentAnc.add(parentId)
      for (const a of index.ancestry(parentId)) parentAnc.add(a)
    }
    /** The visible card an id sits on/under, or null if outside the view. */
    const cardOf = (id: string): string | null => {
      let cur: string | undefined = id
      while (cur) {
        if (visibleIds.has(cur)) return cur
        cur = index.node(cur)?.parent ?? undefined
      }
      return null
    }

    // relations maps relation → whether any PROVEN (extracted) edge carries it,
    // so a row can be tagged "calls · inferred" when deduction is all we have.
    type Acc = { node: GraphNode; weight: number; relations: Map<string, boolean> }
    const perCard = new Map<string, Map<string, Acc>>()
    for (const e of index.graph.edges) {
      if (!isLeafEdge(e)) continue
      const targetCard = cardOf(e.target)
      if (!targetCard) continue
      if (cardOf(e.source) !== null) continue // in-view flow → drawn as arrows
      if (parentAnc.has(e.source)) continue // parent re-exporting its children
      const rep = representativeOf(index, e.source)
      if (!rep || parentAnc.has(rep.id)) continue
      let m = perCard.get(targetCard)
      if (!m) {
        m = new Map()
        perCard.set(targetCard, m)
      }
      let a = m.get(rep.id)
      if (!a) {
        a = { node: rep, weight: 0, relations: new Map() }
        m.set(rep.id, a)
      }
      a.weight += e.weight ?? 1
      a.relations.set(
        e.relation,
        (a.relations.get(e.relation) ?? false) || e.confidence !== 'INFERRED',
      )
    }

    const boxes: { id: string; forId: string; entries: CallSiteEntry[] }[] = []
    for (const n of viewNodes) {
      if (cv?.absorbedPinned.has(n.id)) continue
      const m = perCard.get(n.id)
      if (!m) continue
      const ranked = [...m.values()].sort((a, b) => b.weight - a.weight)
      const rows = dedupeToDeepest(index, ranked, (w, a) => {
        w.weight += a.weight
        for (const [rel, extracted] of a.relations)
          w.relations.set(rel, (w.relations.get(rel) ?? false) || extracted)
      }).sort((a, b) => b.weight - a.weight)
      const entries: CallSiteEntry[] = rows.map((r) => {
        const parent = r.node.parent ? index.node(r.node.parent) : null
        const relation = strongestRelation(r.relations.keys())
        return {
          id: r.node.id,
          name: r.node.type === 'function' ? `${r.node.name}()` : r.node.name,
          qualifier: parent?.name,
          relation,
          inferred: !r.relations.get(relation),
          accent: index.accentFor(r.node),
        }
      })
      if (entries.length > 0) boxes.push({ id: `cs_${n.id}`, forId: n.id, entries })
    }
    return boxes
  }, [viewNodes, visibleIds, index, cv, parentId])

  const boxFor = useMemo(() => new Map(callSites.map((b) => [b.forId, b])), [callSites])

  // Layout input. Reading order lives in the MODEL ORDER: cards sorted by
  // external call-site count (most-called first — that's where reading
  // starts), ties keep declaration order; ELK's model-order strategies turn
  // that into top-left-first placement. A card with callers becomes one
  // compound unit tall enough for its docked box, so no layout outcome can
  // separate them. Extend placeholders trail so pinned-node plumbing never
  // claims the top-left reading position.
  const layoutNodes = useMemo<LayoutNode[]>(() => {
    const score = (id: string) => boxFor.get(id)?.entries.length ?? 0
    const cards = [...viewNodes]
      .filter((n) => !cv?.absorbedPinned.has(n.id))
      .sort((a, b) => score(b.id) - score(a.id))
      .map((n) => {
        const box = boxFor.get(n.id)
        const spec = cv?.containerById.get(n.id)
        return {
          id: n.id,
          width: spec ? spec.width : NODE_SIZE[n.level].width,
          height: spec ? spec.height : NODE_SIZE[n.level].height,
          boxHeight: box ? callSitesHeight(box.entries.length) : undefined,
        }
      })
    return [
      ...cards,
      ...connectors.extendNodes.map((e) => ({ id: e.id, width: EXTEND_SIZE.width, height: EXTEND_SIZE.height })),
    ]
  }, [viewNodes, boxFor, connectors, cv])

  const layoutEdges = useMemo(() => {
    const graphEdges = cv
      ? cv.edgeSpecs.map((s) => ({
          id: s.edge.id,
          source: s.elkSource,
          target: s.elkTarget,
          label: s.edge.label,
          sourceY: s.sourceY,
          targetY: s.targetY,
        }))
      : viewEdges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label }))
    return [
      ...graphEdges,
      ...connectors.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label })),
    ]
  }, [viewEdges, connectors, cv])

  // Identity of the CURRENT view's layout input. Downstream effects must only
  // consume a layout whose signature matches — a subset check is not enough:
  // when the view shrinks (unpinning), the stale layout still covers every
  // remaining node and would be committed AND framed, and the camera would
  // then never reframe the real re-layout.
  const layoutSig = useMemo(
    () =>
      layoutNodes.map((n) => n.id).join('|') +
      (cv ? '||' + cv.containers.map((c) => `${c.id}@${c.height}:${c.rows.map((r) => r.id).join(',')}`).join('|') : ''),
    [layoutNodes, cv],
  )

  // Recompute the layout whenever the elements change.
  useEffect(() => {
    let cancelled = false
    setLayout({ sig: '', res: { positions: {}, routes: {}, handles: {}, edgeHandles: {} } }) // "laying out" — consumers wait
    layoutElements(layoutNodes, layoutEdges)
      .then((res) => {
        if (!cancelled) setLayout({ sig: layoutSig, res })
      })
      .catch((err) => {
        // ELK should never throw for these small graphs, but never wedge the UI.
        console.error('Graph layout failed:', err)
        if (!cancelled) {
          const fallback: LayoutResult = { positions: {}, routes: {}, handles: {}, edgeHandles: {} }
          layoutNodes.forEach((n, i) => {
            fallback.positions[n.id] = { x: (i % 4) * 360, y: Math.floor(i / 4) * 200 }
          })
          setLayout({ sig: layoutSig, res: fallback })
        }
      })
    return () => {
      cancelled = true
    }
  }, [layoutNodes, layoutEdges, layoutSig])

  // Build React Flow nodes/edges once positions are ready. Manual drag overrides
  // are read imperatively so dragging never triggers a rebuild.
  useEffect(() => {
    // Only commit the layout computed for EXACTLY this view (see layoutSig).
    if (layout.sig !== layoutSig) return
    const manual = useGraph.getState().manualPositions

    const cardNodes: Node[] = viewNodes
      .filter((n) => !cv?.containerById.has(n.id) && !cv?.absorbedPinned.has(n.id))
      .map((n) => ({
        id: n.id,
        type: 'card',
        position: manual[n.id] ?? layout.res.positions[n.id] ?? { x: 0, y: 0 },
        width: NODE_SIZE[n.level].width,
        height: NODE_SIZE[n.level].height,
        data: {
          node: n,
          accent: index.accentFor(n),
          drillable: index.hasChildren(n),
          pinned: !baseChildIds.has(n.id),
          handles: layout.res.handles[n.id],
        } satisfies CardData,
        className: 'animate-[node-in_320ms_ease]',
      }))
    // Class containers + their method children (flow view). Parents must
    // precede children in the RF nodes array.
    const containerNodes: Node[] = (cv?.containers ?? []).map((c) => ({
      id: c.id,
      type: 'container',
      position: manual[c.id] ?? layout.res.positions[c.id] ?? { x: 0, y: 0 },
      width: c.width,
      height: c.height,
      data: {
        node: c.node,
        accent: index.accentFor(c.node),
        width: c.width,
        height: c.height,
        shownCount: c.rows.length,
        totalCount: c.totalMethods,
        handles: layout.res.handles[c.id],
      } satisfies ContainerData,
      className: 'animate-[node-in_320ms_ease]',
    }))
    const methodNodes: Node[] = (cv?.containers ?? []).flatMap((c) =>
      c.rows.map((r) => ({
        id: r.id,
        type: 'method',
        parentId: c.id,
        position: { x: CONTAINER.padX, y: r.y },
        width: METHOD_CARD.width,
        height: METHOD_CARD.height,
        draggable: false,
        data: {
          node: r.node,
          accent: index.accentFor(r.node),
          handles: c.methodHandles[r.id],
        } satisfies MethodCardData,
      })),
    )
    const extendNodes: Node[] = connectors.extendNodes.map((e) => ({
      id: e.id,
      type: 'extend',
      position: layout.res.positions[e.id] ?? { x: 0, y: 0 },
      width: EXTEND_SIZE.width,
      height: EXTEND_SIZE.height,
      draggable: false,
      data: {
        hiddenIds: e.hiddenIds,
        count: e.hiddenIds.length,
        nodeId: e.id,
        handles: layout.res.handles[e.id],
      } satisfies ExtendData,
    }))
    // Docked below their card via parentId: position is RELATIVE to the card,
    // so dragging the card carries the box for free. Parents (cards) precede
    // children in the array, as React Flow requires.
    const callSiteNodes: Node[] = callSites.map((b) => {
      const owner = index.node(b.forId)
      const spec = cv?.containerById.get(b.forId)
      const size = spec
        ? { width: spec.width, height: spec.height }
        : owner
          ? NODE_SIZE[owner.level]
          : NODE_SIZE[2]
      return {
        id: b.id,
        type: 'callsites',
        parentId: b.forId,
        position: { x: (size.width - CALLSITES_WIDTH) / 2, y: size.height + CALLSITES_GAP },
        width: CALLSITES_WIDTH,
        height: callSitesHeight(b.entries.length),
        draggable: false,
        selectable: false,
        data: { forId: b.forId, entries: b.entries } satisfies CallSitesData,
      }
    })
    setRfNodes([...cardNodes, ...containerNodes, ...methodNodes, ...extendNodes, ...callSiteNodes])

    const handleIds = (id: string) => {
      const eh = layout.res.edgeHandles[id]
      return eh ? { sourceHandle: `out-${eh.source}`, targetHandle: `in-${eh.target}` } : {}
    }
    const redArrow = { type: MarkerType.ArrowClosed, width: 16, height: 16, color: '#e0564e' } as const
    const callEdges: Edge[] = cv
      ? cv.edgeSpecs.map((s) => {
          const e = s.edge
          const eh = layout.res.edgeHandles[e.id]
          // Route extension (flow view): ELK planned to the container border;
          // extend the route to the method card's edge — collinear with the
          // port segment, so the renderer's route check still passes.
          let route = layout.res.routes[e.id]
          if (route && (s.extendSource || s.extendTarget)) {
            const pts = [...route.points]
            if (s.extendSource && s.sourceY != null) {
              const cpos = layout.res.positions[s.elkSource]
              const cw = cv.containerById.get(s.elkSource)?.width ?? 0
              if (cpos) pts.unshift({ x: cpos.x + cw - CONTAINER.padX, y: cpos.y + s.sourceY })
            }
            if (s.extendTarget && s.targetY != null) {
              const cpos = layout.res.positions[s.elkTarget]
              if (cpos) pts.push({ x: cpos.x + CONTAINER.padX, y: cpos.y + s.targetY })
            }
            route = { ...route, points: pts }
          }
          return {
            id: e.id,
            source: s.rfSource,
            target: s.rfTarget,
            sourceHandle: s.rfSourceHandle ?? (eh ? `out-${eh.source}` : undefined),
            targetHandle: s.rfTargetHandle ?? (eh ? `in-${eh.target}` : undefined),
            type: 'labeled',
            data: {
              label: e.label,
              confidence: e.confidence,
              source: s.rfSource,
              target: s.rfTarget,
              anchorSource: s.anchorSource,
              anchorTarget: s.anchorTarget,
              route,
            } satisfies EdgeData,
            markerEnd: redArrow,
          }
        })
      : viewEdges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          ...handleIds(e.id),
          type: 'labeled',
          data: {
            label: e.label,
            confidence: e.confidence,
            source: e.source,
            target: e.target,
            route: layout.res.routes[e.id],
          } satisfies EdgeData,
          // Red arrowhead: the terminus of the yellow→red direction gradient.
          markerEnd: redArrow,
        }))
    // Internal (same-class) edges: live smoothstep between method cards via
    // vertical handles — no ELK route, drag-proof by construction.
    const internalEdges: Edge[] = (cv?.internalEdges ?? []).map((ie) => ({
      id: ie.edge.id,
      source: ie.edge.source,
      target: ie.edge.target,
      sourceHandle: ie.targetRow > ie.sourceRow ? 'v-out-bot' : 'v-out-top',
      targetHandle: ie.targetRow > ie.sourceRow ? 'v-in-top' : 'v-in-bot',
      type: 'labeled',
      data: {
        label: ie.edge.label,
        confidence: ie.edge.confidence,
        source: ie.edge.source,
        target: ie.edge.target,
        anchorSource: ie.containerId,
        anchorTarget: ie.containerId,
        // Bends must fit inside the 12px inter-row gap (CONTAINER.gap), or the
        // horizontal runs land under the opaque method cards.
        offset: 5,
      } satisfies EdgeData,
      markerEnd: redArrow,
    }))
    const connectorEdges: Edge[] = connectors.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      ...handleIds(e.id),
      type: 'labeled',
      data: {
        label: e.label,
        confidence: 'EXTRACTED',
        source: e.source,
        target: e.target,
        containment: true,
        route: layout.res.routes[e.id],
      } satisfies EdgeData,
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: '#7a7afc' },
    }))
    setRfEdges([...callEdges, ...internalEdges, ...connectorEdges])
  }, [viewNodes, viewEdges, connectors, callSites, layout, index, baseChildIds, cv, setRfNodes, setRfEdges])

  // Camera: keyed off the *committed* React Flow nodes (not raw layout), so
  // fitView/setCenter always run after the new level is in the RF store.
  // A double-rAF lets React Flow sync the `nodes` prop before we measure.
  useEffect(() => {
    if (rfNodes.length === 0) return
    // Only act when the committed RF nodes are EXACTLY the current view's
    // (cards + extends + boxes) and the layout matches — a superset check
    // would frame a stale layout and never reframe the real one.
    if (layout.sig !== layoutSig) return
    const expected = new Set<string>([
      ...viewNodes.filter((n) => !cv?.absorbedPinned.has(n.id)).map((n) => n.id),
      ...(cv?.containers ?? []).flatMap((c) => c.rows.map((r) => r.id)),
      ...connectors.extendNodes.map((e) => e.id),
      ...callSites.map((b) => b.id),
    ])
    if (rfNodes.length !== expected.size || !rfNodes.every((n) => expected.has(n.id))) return

    const viewKey = `${datasetKey}::${parentId}::${pinnedIds.join(',')}::${focus ? focus.anchors.join('>') : ''}`
    const viewChanged = prevView.current !== viewKey

    if (focusId) {
      const fn = rfNodes.find((n) => n.id === focusId)
      const node = index.node(focusId)
      if (fn && node) {
        prevView.current = viewKey
        // Containers are dynamically sized — prefer the RF node's own box.
        const size = {
          width: fn.width ?? NODE_SIZE[node.level].width,
          height: fn.height ?? NODE_SIZE[node.level].height,
        }
        // Delayed past the side panel's 260ms open transition: jumping to a
        // leaf opens the panel, which RESIZES the canvas — centering computed
        // against the pre-resize width lands off-center.
        const t0 = setTimeout(
          () =>
            setCenter(fn.position.x + size.width / 2, fn.position.y + size.height / 2, {
              zoom: 1.15,
              duration: camDur(CAMERA_MS),
            }),
          300,
        )
        const t = setTimeout(() => useGraph.getState().clearFocus(), 1700)
        return () => {
          clearTimeout(t0)
          clearTimeout(t)
        }
      }
    }

    if (viewChanged) {
      prevView.current = viewKey
      const bounds = layout.res.bounds
      // A manually dragged card invalidates ELK's bounds — frame the actual
      // node rects instead (labels may clip, but the user moved things).
      const manual = useGraph.getState().manualPositions
      const hasManual = viewNodes.some((n) => manual[n.id])
      const raf = requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const el = containerRef.current
          if (!hasManual && bounds && el && bounds.width > 0 && bounds.height > 0) {
            // Frame ELK's full drawing (routes + label pills included) — the
            // node-only fitView clips labels that stick past the outer cards.
            // Inset for the floating overlays so no card hides behind them:
            // zoom controls (right edge), minimap (bottom-left) when open.
            const insetR = 64
            const insetB = useGraph.getState().minimapOpen ? 206 : 0
            const usableW = Math.max(100, el.clientWidth - insetR)
            const usableH = Math.max(100, el.clientHeight - insetB)
            const zoom = Math.max(
              0.2,
              Math.min(FIT_MAX_ZOOM, (usableW * 0.94) / bounds.width, (usableH * 0.94) / bounds.height),
            )
            // Place the drawing's center at the USABLE area's center: setCenter
            // targets the container center, so shift by half the insets.
            setCenter(bounds.width / 2 + insetR / 2 / zoom, bounds.height / 2 + insetB / 2 / zoom, {
              zoom,
              duration: camDur(CAMERA_MS),
            })
          } else {
            fitView({ duration: camDur(CAMERA_MS), padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM })
          }
        }),
      )
      return () => cancelAnimationFrame(raf)
    }
  }, [rfNodes, viewNodes, connectors, callSites, parentId, focusId, pinnedIds, focus, datasetKey, index, layout, layoutSig, cv, fitView, setCenter])

  // ── interactions ──
  const onNodeClick = useCallback<NodeMouseHandler>((_, node) => {
    // extend: double-click expands; callsites: rows handle clicks
    if (node.type !== 'card' && node.type !== 'container' && node.type !== 'method') return
    const s = useGraph.getState()
    s.setTooltip(null) // the hovered card is about to disappear under us
    s.setHovered(null)
    s.drillInto(node.id)
  }, [])

  const onNodeDoubleClick = useCallback<NodeMouseHandler>((_, node) => {
    if (node.type === 'extend') {
      useGraph.getState().revealNodes((node.data as ExtendData).hiddenIds)
    }
  }, [])

  const onNodeMouseEnter = useCallback<NodeMouseHandler>((e, node) => {
    if (node.type !== 'card' && node.type !== 'container' && node.type !== 'method') return
    useGraph.getState().setHovered(node.id)
    useGraph.getState().setTooltip({ id: node.id, x: e.clientX, y: e.clientY })
  }, [])

  const onNodeMouseMove = useCallback<NodeMouseHandler>((e, node) => {
    if (node.type !== 'card' && node.type !== 'container' && node.type !== 'method') return
    useGraph.getState().setTooltip({ id: node.id, x: e.clientX, y: e.clientY })
  }, [])

  const onNodeMouseLeave = useCallback(() => {
    useGraph.getState().setHovered(null)
    useGraph.getState().setTooltip(null)
  }, [])

  const onNodeDragStop = useCallback<OnNodeDrag>((_, node) => {
    useGraph.getState().setManualPosition(node.id, node.position)
  }, [])

  const onEdgeMouseEnter = useCallback((_: unknown, edge: Edge) => {
    useGraph.getState().setHoveredEdge(edge.id)
  }, [])
  const onEdgeMouseLeave = useCallback(() => {
    useGraph.getState().setHoveredEdge(null)
  }, [])

  const onPaneClick = useCallback(() => {
    const s = useGraph.getState()
    s.selectLeaf(null)
    s.setHovered(null)
    s.clearFocus()
    s.setTooltip(null)
  }, [])

  return (
    <div ref={containerRef} className="relative h-full w-full">
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={onNodeDoubleClick}
        onNodeMouseEnter={onNodeMouseEnter}
        onNodeMouseMove={onNodeMouseMove}
        onNodeMouseLeave={onNodeMouseLeave}
        onNodeDragStop={onNodeDragStop}
        onEdgeMouseEnter={onEdgeMouseEnter}
        onEdgeMouseLeave={onEdgeMouseLeave}
        onPaneClick={onPaneClick}
        minZoom={0.2}
        maxZoom={2.4}
        proOptions={{ hideAttribution: true }}
        nodesConnectable={false}
        nodesFocusable={false}
        elementsSelectable
        zoomOnScroll
        zoomOnPinch
        panOnScroll={false}
        preventScrolling
        fitView
        fitViewOptions={{ padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM }}
        defaultEdgeOptions={{ type: 'labeled' }}
      >
        <Background variant={BackgroundVariant.Dots} gap={26} size={1} color="#1c1c2a" />
      </ReactFlow>

      <ZoomControls />
      <SettingsMenu />
      <GraphMinimap />
      {tooltip && <HoverCard nodeId={tooltip.id} x={tooltip.x} y={tooltip.y} />}
    </div>
  )
}
