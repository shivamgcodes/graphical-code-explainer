import { create } from 'zustand'
import type { GraphNode } from '@/types/graph'
import { GraphIndex } from './graph'
import { computeFlow, inFlow, flowExtras, type FlowFocus } from './flowFocus'
import { DATASETS, type DatasetKey } from '@/data/datasets'

export interface BreadcrumbCrumb {
  /** null = the System root. */
  id: string | null
  label: string
}

interface GraphStore {
  index: GraphIndex
  /** Which bundled dataset is loaded. */
  datasetKey: DatasetKey

  /** Drill stack: node ids we've descended into. [] = system level. */
  path: string[]
  /** Leaf node whose source is shown in the side panel (null = closed). */
  selectedId: string | null
  /** Node currently hovered (drives edge/connection highlighting). */
  hoveredId: string | null
  /** Edge currently hovered (expands its label, highlights the path). */
  hoveredEdgeId: string | null
  /** Node to momentarily pulse + center, e.g. after a search jump. */
  focusId: string | null
  /** Cursor-following hover card: which node's info to show, at screen x/y. */
  tooltip: { id: string; x: number; y: number } | null
  searchQuery: string
  /** Whether the left overview/tree sidebar is shown. */
  overviewOpen: boolean
  /** Whether the graph minimap (current-level overview) is shown. */
  minimapOpen: boolean
  /** Extra nodes pinned into the current view via Ctrl/Cmd-click (additive). */
  addedIds: string[]
  /** Per-session manual drag overrides, keyed by node id. */
  manualPositions: Record<string, { x: number; y: number }>
  /** Active "focus mode": a declared node chain and the corridor between them.
   * When set, non-flow nodes vanish and the captured pins persist across drill. */
  focus: FlowFocus | null
  /** User toggles from the bottom-right settings menu (survive dataset swaps). */
  settings: { showCallerSites: boolean; showCalleeSites: boolean }

  // ── derived ──
  currentParentId: () => string | null
  breadcrumb: () => BreadcrumbCrumb[]
  /** Default level nodes plus any pinned (added) nodes. */
  visibleNodes: () => GraphNode[]

  // ── actions ──
  drillInto: (id: string) => void
  goToCrumb: (index: number) => void
  back: () => void
  selectLeaf: (id: string | null) => void
  setHovered: (id: string | null) => void
  setHoveredEdge: (id: string | null) => void
  setTooltip: (t: { id: string; x: number; y: number } | null) => void
  setSearch: (q: string) => void
  jumpToNode: (id: string) => void
  /** Navigate the main view to any node: drill into containers, jump to leaves. */
  navigateTo: (id: string) => void
  /** Toggle a node into/out of the current view without changing levels. */
  toggleAdded: (id: string) => void
  removeAdded: (id: string) => void
  /** Reveal hidden in-between nodes (from an "extend" node) into the view. */
  revealNodes: (ids: string[]) => void
  clearAdded: () => void
  clearFocus: () => void
  /** Enter focus mode on a declared chain (≥2 node ids). */
  enterFlowFocus: (anchorIds: string[]) => void
  /** Leave focus mode; the current drill position is kept. */
  exitFlowFocus: () => void
  setManualPosition: (id: string, pos: { x: number; y: number }) => void
  toggleOverview: () => void
  toggleMinimap: () => void
  setSetting: (key: keyof GraphStore['settings'], value: boolean) => void
  /** Swap the loaded graph and reset all navigation state. */
  setDataset: (key: DatasetKey) => void
}

const index = new GraphIndex(DATASETS.nanoformer.graph)

export const useGraph = create<GraphStore>((set, get) => ({
  index,
  datasetKey: 'nanoformer',
  path: [],
  selectedId: null,
  hoveredId: null,
  hoveredEdgeId: null,
  focusId: null,
  tooltip: null,
  searchQuery: '',
  overviewOpen: true,
  minimapOpen: true,
  addedIds: [],
  manualPositions: {},
  focus: null,
  settings: { showCallerSites: true, showCalleeSites: false },

  currentParentId: () => {
    const { path } = get()
    return path.length ? path[path.length - 1] : null
  },

  breadcrumb: () => {
    const { path, index } = get()
    const crumbs: BreadcrumbCrumb[] = [{ id: null, label: 'System' }]
    for (const id of path) {
      const node = index.node(id)
      crumbs.push({ id, label: node?.name ?? id })
    }
    return crumbs
  },

  visibleNodes: () => {
    const { index, addedIds, focus } = get()
    const parentId = get().currentParentId()
    let base = index.childrenOf(parentId)
    if (focus) base = base.filter((n) => inFlow(index, focus, n.id))
    const extraIds = flowExtras(index, parentId, focus ? [...focus.pins, ...addedIds] : addedIds)
    if (extraIds.length === 0) return base
    const seen = new Set(base.map((n) => n.id))
    const extra = extraIds
      .filter((id) => !seen.has(id))
      .map((id) => index.node(id))
      .filter((n): n is GraphNode => Boolean(n))
    return [...base, ...extra]
  },

  drillInto: (id) => {
    const node = get().index.node(id)
    if (!node) return
    if (get().index.hasChildren(node)) {
      set((s) => ({ path: [...s.path, id], selectedId: null, focusId: null, addedIds: [] }))
    } else {
      // Leaf → open source panel instead of drilling.
      set({ selectedId: id })
    }
  },

  goToCrumb: (i) => {
    // i === -1 → System root.
    set({ path: i < 0 ? [] : get().path.slice(0, i + 1), selectedId: null, focusId: null, addedIds: [] })
  },

  back: () => set((s) => ({ path: s.path.slice(0, -1), selectedId: null, focusId: null, addedIds: [] })),

  selectLeaf: (id) => set({ selectedId: id }),
  setHovered: (id) => set({ hoveredId: id }),
  setHoveredEdge: (id) => set({ hoveredEdgeId: id }),
  setTooltip: (t) => set({ tooltip: t }),
  setSearch: (q) => set({ searchQuery: q }),

  jumpToNode: (id) => {
    const { index } = get()
    const node = index.node(id)
    if (!node) return
    const path = index.ancestry(id) // show the node among its siblings
    set({
      path,
      focusId: id,
      selectedId: index.hasChildren(node) ? null : id,
      searchQuery: '',
      addedIds: [],
      focus: null, // a single-node jump leaves focus mode
    })
  },

  navigateTo: (id) => {
    const { index } = get()
    const node = index.node(id)
    if (!node) return
    if (index.hasChildren(node)) {
      // Drill so the main canvas shows this node's children.
      set({ path: [...index.ancestry(id), id], selectedId: null, focusId: null, addedIds: [] })
    } else {
      // Leaf: show it among siblings + open its source panel.
      get().jumpToNode(id)
    }
  },

  toggleAdded: (id) =>
    set((s) => {
      // Ignore nodes already shown by default at this level.
      const base = new Set(s.index.childrenOf(s.path.length ? s.path[s.path.length - 1] : null).map((n) => n.id))
      if (base.has(id)) return s
      return s.addedIds.includes(id)
        ? { addedIds: s.addedIds.filter((x) => x !== id) }
        : { addedIds: [...s.addedIds, id] }
    }),

  removeAdded: (id) => set((s) => ({ addedIds: s.addedIds.filter((x) => x !== id) })),
  revealNodes: (ids) =>
    set((s) => {
      const next = [...s.addedIds]
      for (const id of ids) if (!next.includes(id)) next.push(id)
      return { addedIds: next }
    }),
  clearAdded: () => set({ addedIds: [] }),

  clearFocus: () => set({ focusId: null }),

  enterFlowFocus: (anchorIds) => {
    const { index } = get()
    if (anchorIds.length < 2) return
    const focus = computeFlow(index, anchorIds)

    // Every anchor must be representable: the drill parent has to be an ancestor
    // of (or equal to) all of them. Focusing from the current level is fine when
    // the chain lives under it; when the chain spans sibling branches, pop up to
    // the anchors' common ancestor so no anchor is silently unshowable.
    let path = get().path
    const parentId = path.length ? path[path.length - 1] : null
    const allUnder = (p: string | null) =>
      p === null || anchorIds.every((a) => a === p || index.ancestry(a).includes(p))
    if (!allUnder(parentId)) {
      const chains = anchorIds.map((a) => [...index.ancestry(a), a]) // root → anchor
      const lca: string[] = []
      for (let i = 0; ; i++) {
        const seg = chains[0][i]
        if (seg !== undefined && chains.every((c) => c[i] === seg)) lca.push(seg)
        else break
      }
      path = lca.filter((id) => !anchorIds.includes(id)) // drill INTO ancestors only
    }
    const newParent = path.length ? path[path.length - 1] : null

    // Freeze what's on screen right after the search: this level's flow nodes,
    // plus any anchor deeper than this level (pinned in). Persists across drill.
    const base = index.childrenOf(newParent).filter((n) => inFlow(index, focus, n.id)).map((n) => n.id)
    const deepAnchors = anchorIds.filter(
      (a) => !base.includes(a) && (newParent === null || index.ancestry(a).includes(newParent)),
    )
    const pins = [...new Set([...base, ...deepAnchors])]
    set({ path, focus: { ...focus, pins }, selectedId: null, focusId: null, addedIds: [] })
  },

  exitFlowFocus: () => set({ focus: null }),

  setManualPosition: (id, pos) =>
    set((s) => ({ manualPositions: { ...s.manualPositions, [id]: pos } })),

  toggleOverview: () => set((s) => ({ overviewOpen: !s.overviewOpen })),
  toggleMinimap: () => set((s) => ({ minimapOpen: !s.minimapOpen })),
  setSetting: (key, value) => set((s) => ({ settings: { ...s.settings, [key]: value } })),

  setDataset: (key) =>
    set({
      index: new GraphIndex(DATASETS[key].graph),
      datasetKey: key,
      path: [],
      selectedId: null,
      hoveredId: null,
      hoveredEdgeId: null,
      focusId: null,
      tooltip: null,
      addedIds: [],
      manualPositions: {},
      searchQuery: '',
      focus: null,
    }),
}))

// Dev-only: expose the store for headless screenshot/verification harnesses.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as { __graph: typeof useGraph }).__graph = useGraph
}
