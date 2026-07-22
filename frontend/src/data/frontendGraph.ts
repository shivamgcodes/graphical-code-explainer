import type { CodeGraph, GraphNode, GraphEdge, NodeType, GraphLevel } from '@/types/graph'

// A hand-authored CodeGraph of THIS frontend app — the tool pointed at its own
// source. The real backend (Python AST + LLM) will emit this exact shape; here
// it's authored by hand (descriptions written, import edges extracted from the
// actual `from '...'` statements) so the UI can be dogfooded on a real, dense
// codebase rather than only the toy transformer demo.

let _line = 1
function p(id: string, name: string, description: string, children: string[]): GraphNode {
  return mkNode(id, name, 'package', 0, null, id, description, `${name}/`, '', children)
}
function m(
  id: string,
  name: string,
  pkg: string,
  file: string,
  description: string,
  children: string[],
  source = '',
): GraphNode {
  return mkNode(id, name, name.endsWith('.tsx') || name.endsWith('.ts') ? 'module' : 'module', 1, pkg, pkg, description, file, source, children)
}
function f(
  id: string,
  name: string,
  pkg: string,
  parent: string,
  file: string,
  signature: string,
  description: string,
  source: string,
): GraphNode {
  const n = mkNode(id, name, 'function', 2, parent, pkg, description, file, source, [])
  n.signature = signature
  return n
}
function mkNode(
  id: string,
  name: string,
  type: NodeType,
  level: GraphLevel,
  parent: string | null,
  pkg: string,
  description: string,
  file: string,
  source: string,
  children: string[],
): GraphNode {
  const start = _line
  _line += Math.max(1, source.split('\n').length)
  return {
    id,
    name,
    type,
    level,
    parent,
    package_color: pkg,
    description,
    source_file: file,
    source_line_start: start,
    source_line_end: _line - 1,
    source_code: source,
    children,
  }
}

const nodes: GraphNode[] = [
  // ── Level 0: packages ────────────────────────────────────────────────────
  p('app', 'app', 'The application entry point. Mounts React, wraps everything in the React Flow provider, and lays out the five regions of the screen (top bar, overview, canvas, side panel, bottom bar).', ['app.main', 'app.App']),
  p('components', 'components', 'Every React component: the graph canvas and its custom nodes/edges, the overview tree, the source panel, the search box, and the chrome (top/bottom bars, zoom widget, minimap).', [
    'components.GraphCanvas',
    'components.GraphCard',
    'components.ExtendNode',
    'components.LabeledEdge',
    'components.HoverCard',
    'components.ZoomControls',
    'components.GraphMinimap',
    'components.OverviewSidebar',
    'components.TopBar',
    'components.Search',
    'components.SidePanel',
    'components.BottomBar',
  ]),
  p('lib', 'lib', 'The non-visual core: the Zustand navigation store, the queryable graph index, the ELK layout engine, the pinned-node connector logic, and color/constant/motion/syntax helpers.', [
    'lib.store',
    'lib.graph',
    'lib.layout',
    'lib.connectors',
    'lib.palette',
    'lib.constants',
    'lib.motion',
    'lib.highlighter',
  ]),
  p('data', 'data', 'The bundled CodeGraph datasets the UI renders against until the backend exists — a switchable registry over the nanoformer demo and this very frontend graph.', ['data.datasets', 'data.sampleGraph', 'data.frontendGraph']),
  p('types', 'types', 'The CodeGraph schema: the single typed contract shared with the backend. Everything else is built around these types.', ['types.graph']),

  // ── Level 1: app ─────────────────────────────────────────────────────────
  m('app.main', 'main.tsx', 'app', 'src/main.tsx', 'Bootstraps the app: creates the React root, imports global + React Flow styles, and renders <App/>.', [], `createRoot(document.getElementById('root')!).render(\n  <StrictMode><App /></StrictMode>,\n)`),
  m('app.App', 'App.tsx', 'app', 'src/App.tsx', 'The root component. Wraps the tree in <ReactFlowProvider> and arranges the overview sidebar, graph canvas, and source panel in a row between the top and bottom bars.', [], `export default function App() {\n  return (\n    <ReactFlowProvider>\n      <div className="flex h-screen w-screen flex-col bg-canvas">\n        <TopBar />\n        <div className="flex min-h-0 flex-1">\n          <OverviewSidebar />\n          <div className="relative min-w-0 flex-1"><GraphCanvas /></div>\n          <SidePanel />\n        </div>\n        <BottomBar />\n      </div>\n    </ReactFlowProvider>\n  )\n}`),

  // ── Level 1: components ──────────────────────────────────────────────────
  m('components.GraphCanvas', 'GraphCanvas.tsx', 'components', 'src/components/GraphCanvas.tsx', 'The heart of the app. Hosts React Flow, runs ELK layout per view, builds the card/extend nodes and call/containment edges, animates the camera to fit each level, and wires every pointer/keyboard interaction.', []),
  m('components.GraphCard', 'GraphCard.tsx', 'components', 'src/components/nodes/GraphCard.tsx', 'The custom node. Renders one of three card sizes by level (package/module/function) with the bevel depth, accent bar, hover/selected glow, pin badge, and keyboard drill.', ['components.GraphCard.SystemBody', 'components.GraphCard.ModuleBody', 'components.GraphCard.FunctionBody', 'components.GraphCard.ChildrenBadge']),
  m('components.ExtendNode', 'ExtendNode.tsx', 'components', 'src/components/nodes/ExtendNode.tsx', 'The collapsed "N hidden" placeholder shown between a pinned node and its anchor when they are more than one level apart. Double-clicking it reveals the in-between nodes.', [], `function ExtendNodeImpl({ data }: NodeProps) {\n  const { count } = data as ExtendData\n  return <div title="Double-click to reveal" ...>{count} hidden</div>\n}`),
  m('components.LabeledEdge', 'LabeledEdge.tsx', 'components', 'src/components/edges/LabeledEdge.tsx', 'The custom edge. Draws ELK’s planned orthogonal route — neon-yellow for real calls, blue-dashed for containment — with the full-text label pill centered in the exact box ELK reserved for it; falls back to a smoothstep with a collision-scanned label when a node was dragged.', []),
  m('components.HoverCard', 'HoverCard.tsx', 'components', 'src/components/HoverCard.tsx', 'A screen-space tooltip that follows the cursor on node hover and shows the full description (so it never scales with zoom).', []),
  m('components.ZoomControls', 'ZoomControls.tsx', 'components', 'src/components/ZoomControls.tsx', 'The floating zoom widget pinned bottom-right of the canvas: zoom in/out, fit-to-screen, and a "zoom out one level" button when drilled in.', []),
  m('components.GraphMinimap', 'GraphMinimap.tsx', 'components', 'src/components/GraphMinimap.tsx', 'The whole-graph minimap. Lays out the ENTIRE repo as a compact tree and frames the region you are currently viewing with a dashed "you are here" box.', []),
  m('components.OverviewSidebar', 'OverviewSidebar.tsx', 'components', 'src/components/OverviewSidebar.tsx', 'The left folder tree of the whole repo. Highlights the active region, auto-expands the current path, and routes single-click (expand), double-click (open), and Ctrl-click (pin).', ['components.OverviewSidebar.TreeRow']),
  m('components.TopBar', 'TopBar.tsx', 'components', 'src/components/TopBar.tsx', 'The header: dataset switcher / logo, the clickable breadcrumb of the drill path, and the search box.', []),
  m('components.Search', 'Search.tsx', 'components', 'src/components/Search.tsx', 'The ⌘K search box: ranked name/id search with a keyboard-navigable, ARIA-correct results list that jumps to the chosen node.', []),
  m('components.SidePanel', 'SidePanel.tsx', 'components', 'src/components/SidePanel.tsx', 'The right source panel (opens on a leaf). Shows the signature, purpose, syntax-highlighted source, and clickable calls / called-by lists. Responsive width, Escape-to-close.', ['components.SidePanel.PanelContent', 'components.SidePanel.Section', 'components.SidePanel.RefList']),
  m('components.BottomBar', 'BottomBar.tsx', 'components', 'src/components/BottomBar.tsx', 'The status strip: Back, the node count, and the minimap toggle.', []),

  // ── Level 1: lib ─────────────────────────────────────────────────────────
  m('lib.store', 'store.ts', 'lib', 'src/lib/store.ts', 'The Zustand state store. Holds the drill path, selection, pinned nodes, search query, view toggles, manual positions, and dataset, plus derived selectors. The key navigation actions are shown below.', ['lib.store.drillInto', 'lib.store.navigateTo', 'lib.store.toggleAdded', 'lib.store.jumpToNode', 'lib.store.visibleNodes']),
  m('lib.graph', 'graph.ts', 'lib', 'src/lib/graph.ts', 'GraphIndex — a queryable index built once over a CodeGraph. Answers childrenOf / edgesAmong / ancestry / calls / calledBy / search and assigns each node its package accent color.', ['lib.graph.childrenOf', 'lib.graph.edgesAmong', 'lib.graph.ancestry', 'lib.graph.calls', 'lib.graph.calledBy', 'lib.graph.search']),
  m('lib.layout', 'layout.ts', 'lib', 'src/lib/layout.ts', 'The single ELK layered engine: reading-ordered left-to-right layout with measured inline edge labels, orthogonal routes, compound call-sites units, and aspect-targeted folding — plus the minimap tree.', ['lib.layout.layoutElements', 'lib.layout.layoutOverview']),
  m('lib.connectors', 'connectors.ts', 'lib', 'src/lib/connectors.ts', 'Computes how a pinned node connects to the view: a direct containment edge if one level from a visible ancestor, or an "extend" placeholder hiding the gap.', ['lib.connectors.computeConnectors']),
  m('lib.palette', 'palette.ts', 'lib', 'src/lib/palette.ts', 'The 8-color package palette and helpers: stable color assignment per package and a hex→rgba alpha helper used for glows and tints.', ['lib.palette.buildPackageColorMap', 'lib.palette.withAlpha']),
  m('lib.constants', 'constants.ts', 'lib', 'src/lib/constants.ts', 'Shared geometry and timing: per-level node sizes, corner radii, glow blur, the extend-node size, and the camera animation duration.', [], `export const NODE_SIZE = { 0: {width:264,height:152}, 1: {...}, 2: {...} }\nexport const CAMERA_MS = 320`),
  m('lib.motion', 'motion.ts', 'lib', 'src/lib/motion.ts', 'Honors the OS reduce-motion setting for JS-driven camera animations (CSS handles the rest).', [], `export function camDur(ms: number) {\n  return reducedMotion() ? 0 : ms\n}`),
  m('lib.highlighter', 'highlighter.ts', 'lib', 'src/lib/highlighter.ts', 'A singleton Shiki highlighter (Python grammar + VS Code Dark+ theme, JS regex engine) used by the source panel.', [], `export async function highlightPython(code: string) {\n  const hl = await get()\n  return hl.codeToHtml(code, { lang: 'python', theme: 'dark-plus' })\n}`),

  // ── Level 1: data + types ────────────────────────────────────────────────
  m('data.datasets', 'datasets.ts', 'data', 'src/data/datasets.ts', 'The switchable registry of bundled datasets — maps each key (nanoformer / frontend) to its label and CodeGraph. The seam where a fetched GET /api/graph response will later slot in.', []),
  m('data.sampleGraph', 'sampleGraph.ts', 'data', 'src/data/sampleGraph.ts', 'The hand-authored nanoformer demo graph: a toy Transformer repo exercising every UI state.', []),
  m('data.frontendGraph', 'frontendGraph.ts', 'data', 'src/data/frontendGraph.ts', 'This file — the CodeGraph of the frontend itself, so the tool can be pointed at its own source.', []),
  m('types.graph', 'graph.ts', 'types', 'src/types/graph.ts', 'The CodeGraph / GraphNode / GraphEdge / level / relation / confidence types — the schema mirrored exactly by the backend.', []),

  // ── Level 2: lib.store actions ───────────────────────────────────────────
  f('lib.store.drillInto', 'drillInto', 'lib', 'lib.store', 'src/lib/store.ts', 'drillInto(id: string): void', 'Drills into a node: pushes it onto the path if it has children, otherwise opens its source panel. Clears any pinned nodes for a fresh view.', `drillInto: (id) => {\n  const node = get().index.node(id)\n  if (!node) return\n  if (get().index.hasChildren(node)) {\n    set((s) => ({ path: [...s.path, id], selectedId: null, focusId: null, addedIds: [] }))\n  } else {\n    set({ selectedId: id })\n  }\n}`),
  f('lib.store.navigateTo', 'navigateTo', 'lib', 'lib.store', 'src/lib/store.ts', 'navigateTo(id: string): void', 'Jumps the main view to any node from anywhere (e.g. the tree or minimap): drills into containers, jumps to leaves.', `navigateTo: (id) => {\n  const { index } = get()\n  const node = index.node(id)\n  if (!node) return\n  if (index.hasChildren(node)) {\n    set({ path: [...index.ancestry(id), id], selectedId: null, focusId: null, addedIds: [] })\n  } else {\n    get().jumpToNode(id)\n  }\n}`),
  f('lib.store.toggleAdded', 'toggleAdded', 'lib', 'lib.store', 'src/lib/store.ts', 'toggleAdded(id: string): void', 'Pins or unpins a node into the current view (Ctrl/⌘-click), ignoring nodes already shown at this level.', `toggleAdded: (id) =>\n  set((s) => {\n    const base = new Set(s.index.childrenOf(currentParent).map((n) => n.id))\n    if (base.has(id)) return s\n    return s.addedIds.includes(id)\n      ? { addedIds: s.addedIds.filter((x) => x !== id) }\n      : { addedIds: [...s.addedIds, id] }\n  })`),
  f('lib.store.jumpToNode', 'jumpToNode', 'lib', 'lib.store', 'src/lib/store.ts', 'jumpToNode(id: string): void', 'Search-jump: sets the path to a node’s ancestry so it shows among its siblings, focuses it, and opens its panel if it is a leaf.', `jumpToNode: (id) => {\n  const node = index.node(id)\n  const path = index.ancestry(id)\n  set({ path, focusId: id, selectedId: index.hasChildren(node) ? null : id, addedIds: [] })\n}`),
  f('lib.store.visibleNodes', 'visibleNodes', 'lib', 'lib.store', 'src/lib/store.ts', 'visibleNodes(): GraphNode[]', 'Derives the rendered node set: the current level’s children plus any pinned (added) extras.', `visibleNodes: () => {\n  const base = index.childrenOf(currentParent)\n  const extra = addedIds.filter(notInBase).map(index.node)\n  return [...base, ...extra]\n}`),

  // ── Level 2: lib.graph methods ───────────────────────────────────────────
  f('lib.graph.childrenOf', 'childrenOf', 'lib', 'lib.graph', 'src/lib/graph.ts', 'childrenOf(parentId: string | null): GraphNode[]', 'Returns the nodes one level down — those whose parent is the given id (null = top-level packages).', `childrenOf(parentId) {\n  return this.graph.nodes.filter((n) => n.parent === parentId)\n}`),
  f('lib.graph.edgesAmong', 'edgesAmong', 'lib', 'lib.graph', 'src/lib/graph.ts', 'edgesAmong(nodeIds: Set<string>): GraphEdge[]', 'Returns the edges whose source AND target are both in the given node-id set — i.e. the edges drawn at the current view.', `edgesAmong(nodeIds) {\n  return this.graph.edges.filter(\n    (e) => nodeIds.has(e.source) && nodeIds.has(e.target),\n  )\n}`),
  f('lib.graph.ancestry', 'ancestry', 'lib', 'lib.graph', 'src/lib/graph.ts', 'ancestry(id: string): string[]', 'Walks parent links from a node up to the root, returning the ancestor chain (root-first, excluding the node).', `ancestry(id) {\n  const chain = []\n  let cur = this.byId.get(id)\n  while (cur?.parent) { chain.unshift(cur.parent); cur = this.byId.get(cur.parent) }\n  return chain\n}`),
  f('lib.graph.calls', 'calls', 'lib', 'lib.graph', 'src/lib/graph.ts', 'calls(id: string): GraphNode[]', 'Direct callees of a node — the targets of every edge whose source is this node. Drives the side panel’s "Calls" list.', `calls(id) {\n  return this.graph.edges\n    .filter((e) => e.source === id)\n    .map((e) => this.byId.get(e.target))\n    .filter(Boolean)\n}`),
  f('lib.graph.calledBy', 'calledBy', 'lib', 'lib.graph', 'src/lib/graph.ts', 'calledBy(id: string): GraphNode[]', 'Direct callers of a node — the sources of every edge whose target is this node. Drives the side panel’s "Called by" list.', `calledBy(id) {\n  return this.graph.edges\n    .filter((e) => e.target === id)\n    .map((e) => this.byId.get(e.source))\n    .filter(Boolean)\n}`),
  f('lib.graph.search', 'search', 'lib', 'lib.graph', 'src/lib/graph.ts', 'search(query: string, limit = 8): GraphNode[]', 'Ranked, case-insensitive search over node names and ids — exact > prefix > substring — feeding the ⌘K box.', `search(query, limit = 8) {\n  // score: exact 100, prefix 70, includes 45, id 25; prefer leaves\n  return scored.sort((a, b) => b.score - a.score).slice(0, limit)\n}`),

  // ── Level 2: lib.layout functions ────────────────────────────────────────
  f('lib.layout.layoutElements', 'layoutElements', 'lib', 'lib.layout', 'src/lib/layout.ts', 'layoutElements(nodes, edges): Promise<LayoutResult>', 'The ELK layered call: positions sized units (cards + docked call-site boxes + "extend" placeholders), reserves measured inline label boxes, and returns positions, orthogonal routes, and the drawing bounds.', `export async function layoutElements(nodes, edges) {\n  await ensureFontsLoaded()\n  let res = await elk.layout(buildGraph(READING_OPTS))\n  if (tooWide(res)) res = await elk.layout(buildGraph({ ...READING_OPTS, ...WRAP_OPTS }))\n  // → { positions, routes, bounds }\n}`),
  f('lib.layout.layoutOverview', 'layoutOverview', 'lib', 'lib.layout', 'src/lib/layout.ts', 'layoutOverview(nodes: GraphNode[]): Promise<Positions>', 'Lays out the ENTIRE graph as a compact top-down tree (using structural parent→child links) for the whole-graph minimap.', `export async function layoutOverview(nodes) {\n  const edges = nodes.filter((n) => n.parent).map((n) => structuralLink(n))\n  return elk.layout({ ..., 'elk.direction': 'DOWN', children, edges })\n}`),

  // ── Level 2: lib.connectors ──────────────────────────────────────────────
  f('lib.connectors.computeConnectors', 'computeConnectors', 'lib', 'lib.connectors', 'src/lib/connectors.ts', 'computeConnectors(index, visibleIds, pinnedIds): Connectors', 'For each pinned node, finds its nearest visible ancestor and emits either a direct containment edge (one level) or an "extend" node hiding the in-between nodes (multi-level).', `export function computeConnectors(index, visibleIds, pinnedIds) {\n  for (const pid of pinnedIds) {\n    const chain = [...index.ancestry(pid), pid]\n    const anchorIdx = nearestVisible(chain, visibleIds)\n    const between = chain.slice(anchorIdx + 1, -1)\n    between.length === 0 ? pushDirectEdge() : pushExtendNode()\n  }\n}`),

  // ── Level 2: lib.palette ─────────────────────────────────────────────────
  f('lib.palette.buildPackageColorMap', 'buildPackageColorMap', 'lib', 'lib.palette', 'src/lib/palette.ts', 'buildPackageColorMap(packageKeys: string[]): Record<string, string>', 'Deterministically assigns each top-level package one of the 8 muted accent colors, in declaration order, so colors never reshuffle.', `export function buildPackageColorMap(packageKeys) {\n  const map = {}\n  packageKeys.forEach((key, i) => { map[key] = PALETTE[i % PALETTE.length].hex })\n  return map\n}`),
  f('lib.palette.withAlpha', 'withAlpha', 'lib', 'lib.palette', 'src/lib/palette.ts', 'withAlpha(hex: string, alpha: number): string', 'Converts a #rrggbb hex + alpha into an rgba() string — used everywhere for accent glows, tints, and the bevel.', `export function withAlpha(hex, alpha) {\n  const r = parseInt(hex.slice(1, 3), 16)\n  const g = parseInt(hex.slice(3, 5), 16)\n  const b = parseInt(hex.slice(5, 7), 16)\n  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')'\n}`),

  // ── Level 2: components.GraphCard sub-components ──────────────────────────
  f('components.GraphCard.SystemBody', 'SystemBody', 'components', 'components.GraphCard', 'src/components/nodes/GraphCard.tsx', 'SystemBody({ node, accent, drillable })', 'The large package-card body: big name, a children-count badge, and a 3-line description.', `function SystemBody({ node, accent, drillable }) {\n  return (<div>\n    <h3>{node.name}</h3>{drillable && <ChildrenBadge .../>}\n    <p className="line-clamp-3">{node.description}</p>\n  </div>)\n}`),
  f('components.GraphCard.ModuleBody', 'ModuleBody', 'components', 'components.GraphCard', 'src/components/nodes/GraphCard.tsx', 'ModuleBody({ node, accent, drillable })', 'The medium module/class-card body: monospace file name, divider, 2-line description.', `function ModuleBody({ node, accent, drillable }) { ... }`),
  f('components.GraphCard.FunctionBody', 'FunctionBody', 'components', 'components.GraphCard', 'src/components/nodes/GraphCard.tsx', 'FunctionBody({ node, accent })', 'The compact function-card body: a colored `def`, the name and signature in mono, and a 2-line purpose.', `function FunctionBody({ node, accent }) {\n  return (<div>\n    <span style={{color:accent}}>def</span> <span>{node.name}</span>\n    <span>{node.signature}</span>\n    <p>{node.description}</p>\n  </div>)\n}`),
  f('components.GraphCard.ChildrenBadge', 'ChildrenBadge', 'components', 'components.GraphCard', 'src/components/nodes/GraphCard.tsx', 'ChildrenBadge({ count, accent })', 'The small "N ›" pill on drillable cards signalling you can zoom deeper.', `function ChildrenBadge({ count, accent }) {\n  return <span style={{ color: accent }}>{count}<ChevronRight/></span>\n}`),

  // ── Level 2: components.SidePanel sub-components ──────────────────────────
  f('components.SidePanel.PanelContent', 'PanelContent', 'components', 'components.SidePanel', 'src/components/SidePanel.tsx', 'PanelContent({ node })', 'The panel body: header (icon, name, file:line, close), then the purpose, syntax-highlighted source, and calls / called-by sections. Focuses close on open; Escape closes.', `function PanelContent({ node }) {\n  useEffect(() => { highlightPython(node.source_code).then(setHtml) }, [node.id])\n  useEffect(() => { closeRef.current?.focus(); onEscape(() => selectLeaf(null)) }, [node.id])\n  return (<div role="dialog"> ...sections... </div>)\n}`),
  f('components.SidePanel.Section', 'Section', 'components', 'components.SidePanel', 'src/components/SidePanel.tsx', 'Section({ label, accent, children })', 'A labeled section wrapper (PURPOSE / SOURCE / CALLS / CALLED BY) with an accent-colored heading.', `function Section({ label, accent, children }) {\n  return (<section><h3 style={{ color: accent }}>{label}</h3>{children}</section>)\n}`),
  f('components.SidePanel.RefList', 'RefList', 'components', 'components.SidePanel', 'src/components/SidePanel.tsx', 'RefList({ nodes, direction })', 'A clickable list of related functions (calls or called-by) — each row jumps the view to that node.', `function RefList({ nodes, direction }) {\n  return nodes.map((n) => (\n    <button onClick={() => jumpToNode(n.id)}>{arrow}{n.name}</button>\n  ))\n}`),

  // ── Level 2: components.OverviewSidebar.TreeRow ──────────────────────────
  f('components.OverviewSidebar.TreeRow', 'TreeRow', 'components', 'components.OverviewSidebar', 'src/components/OverviewSidebar.tsx', 'TreeRow({ node, depth, expanded, currentParentId, path })', 'A recursive tree row: indent, chevron, type icon, name, and region highlight. Single-click expands, double-click opens the view, Ctrl/⌘-click pins.', `function TreeRow({ node, depth, ... }) {\n  const inRegion = isCurrentParent || isVisibleCard\n  return (<div>\n    <button onClick={chevronToggle}/>\n    <button onClick={singleClickExpand} onDoubleClick={navigateTo}>{node.name}</button>\n    {isExpanded && node.children.map(renderTreeRow)}\n  </div>)\n}`),
]

function e(
  source: string,
  target: string,
  relation: GraphEdge['relation'],
  level: GraphLevel,
  label: string,
  confidence: GraphEdge['confidence'] = 'EXTRACTED',
): GraphEdge {
  return { id: `edge_${source}__${target}`, source, target, relation, level, label, confidence }
}

const edges: GraphEdge[] = [
  // ── Level 0: package dependencies ────────────────────────────────────────
  e('app', 'components', 'imports', 0, 'renders the entire component tree — top bar, overview, canvas, side panel, bottom bar'),
  e('components', 'lib', 'imports', 0, 'every component reads navigation state from the store and uses the layout, color, and motion helpers'),
  e('components', 'types', 'imports', 0, 'components type their props and data against the CodeGraph schema'),
  e('components', 'data', 'imports', 0, 'the top bar’s dataset switcher reads the DATASETS registry to list and load graphs'),
  e('lib', 'data', 'imports', 0, 'the store seeds its graph index from the bundled sample datasets'),
  e('lib', 'types', 'imports', 0, 'the store, index, layout, and connectors all operate on the CodeGraph types'),
  e('data', 'types', 'imports', 0, 'the sample graphs conform exactly to the CodeGraph schema'),

  // ── Level 1: within `app` ────────────────────────────────────────────────
  e('app.main', 'app.App', 'imports', 1, 'mounts the App component into the page root'),

  // ── Level 1: within `data` ───────────────────────────────────────────────
  e('data.datasets', 'data.sampleGraph', 'imports', 1, 'registers the nanoformer demo graph under the "nanoformer" key'),
  e('data.datasets', 'data.frontendGraph', 'imports', 1, 'registers this frontend’s own graph under the "frontend" key'),

  // ── Level 1: within `components` (GraphCanvas is the hub) ─────────────────
  e('components.GraphCanvas', 'components.GraphCard', 'imports', 1, 'renders each graph node as a level-aware card via a custom node type'),
  e('components.GraphCanvas', 'components.ExtendNode', 'imports', 1, 'renders the collapsed "N hidden" placeholder between a pinned node and its anchor'),
  e('components.GraphCanvas', 'components.LabeledEdge', 'imports', 1, 'renders every connection with its riding full-text label'),
  e('components.GraphCanvas', 'components.HoverCard', 'imports', 1, 'shows the cursor-following tooltip on node hover'),
  e('components.GraphCanvas', 'components.ZoomControls', 'imports', 1, 'mounts the floating zoom widget over the canvas'),
  e('components.GraphCanvas', 'components.GraphMinimap', 'imports', 1, 'mounts the whole-graph minimap overlay'),
  e('components.TopBar', 'components.Search', 'imports', 1, 'embeds the ⌘K search box in the header'),

  // ── Level 1: within `lib` (store is the hub) ─────────────────────────────
  e('lib.store', 'lib.graph', 'imports', 1, 'builds a GraphIndex to answer childrenOf / ancestry / search over the loaded graph'),
  e('lib.graph', 'lib.palette', 'imports', 1, 'assigns every node a stable accent color from the package palette'),
  e('lib.layout', 'lib.constants', 'imports', 1, 'reads the per-level node sizes to size the ELK layout boxes'),
  e('lib.connectors', 'lib.graph', 'imports', 1, 'walks a pinned node’s ancestry to find its nearest visible anchor'),

  // ── Level 2: within `lib.store` ──────────────────────────────────────────
  e('lib.store.navigateTo', 'lib.store.jumpToNode', 'calls', 2, 'delegates to jumpToNode when the navigation target is a leaf function'),
  e('lib.store.drillInto', 'lib.store.visibleNodes', 'calls', 2, 'the new path it sets is what visibleNodes reads to rebuild the view', 'INFERRED'),

  // ── Level 2: within `lib.layout` ─────────────────────────────────────────
  e('lib.layout.layoutOverview', 'lib.layout.layoutElements', 'calls', 2, 'shares the same ELK instance to lay out the whole-graph tree', 'INFERRED'),

  // ── Level 2: within `lib.graph` ──────────────────────────────────────────
  e('lib.graph.search', 'lib.graph.ancestry', 'calls', 2, 'a search hit is jumped to via its ancestry path', 'INFERRED'),

  // ── Level 2: within `components.GraphCard` ───────────────────────────────
  e('components.GraphCard.SystemBody', 'components.GraphCard.ChildrenBadge', 'instantiates', 2, 'shows the children-count badge for drillable package cards'),
  e('components.GraphCard.ModuleBody', 'components.GraphCard.ChildrenBadge', 'instantiates', 2, 'shows the children-count badge for drillable module cards'),

  // ── Level 2: within `components.SidePanel` ───────────────────────────────
  e('components.SidePanel.PanelContent', 'components.SidePanel.Section', 'instantiates', 2, 'wraps purpose, source, and calls each in a labeled section'),
  e('components.SidePanel.PanelContent', 'components.SidePanel.RefList', 'instantiates', 2, 'lists the function’s calls and callers as jump links'),
]

export const frontendGraph: CodeGraph = {
  repo: 'graphical-code-explainer · frontend',
  generated_at: '2026-06-15T12:00:00Z',
  nodes,
  edges,
}
