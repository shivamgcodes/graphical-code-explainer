# Frontend — Graphical Code Explainer

The interactive graph UI. A dark-canvas, zoomable view of a Python repo's
structure: drill from packages → modules → functions, each level a complete,
self-contained graph.

## Stack

| Concern | Choice | Why |
|---|---|---|
| Language | **TypeScript** | The graph schema (`types/graph.ts`) is exactly the kind of typed data model where TS pays off immediately. |
| Framework | **React 18** + **Vite 5** | Fast dev server, the ecosystem React Flow needs. |
| Graph canvas | **@xyflow/react** (React Flow v12) | Purpose-built for node-based UIs with pan/zoom/drag + custom nodes/edges. |
| Auto-layout | **elkjs** (`layered`, L-R) | React Flow does **not** auto-layout; ELK gives the hierarchical left-to-right placement the spec wants. Run per-level. |
| State | **Zustand** | Tiny, fast navigation store (drill stack, selection, search). |
| Source view | **Shiki** (VS Code Dark+) | Exact theme the UI spec names, fine-grained import (Python only) to keep the bundle lean. |
| Styling | **Tailwind CSS 3** | Design tokens live in `tailwind.config.js` + `index.css` vars. |
| Icons | **lucide-react** | Clean, consistent line icons. |

> The Python backend (FastAPI) is a separate, later concern. It will serve the
> **same JSON shape** as `types/graph.ts` at `GET /api/graph`. Vite already
> proxies `/api` → `http://localhost:8000` (see `vite.config.ts`).

## Run it

```bash
pnpm install
pnpm dev          # http://localhost:5173
```

```bash
pnpm build        # typecheck (tsc -b) + production bundle
pnpm typecheck    # types only
```

## How navigation works (the core model)

This is a **view-swap**, not nested sub-flows. At any moment the canvas shows
exactly one level: the children of the currently drilled-into node (or all
top-level packages at the root). Drilling pushes a node id onto `path` in the
store; the breadcrumb and Back button pop it. The camera animates (`fitView` /
`setCenter`) after each swap so every level lands fully framed.

```
store.path = []                       → System level (all packages)
store.path = ['model']                → model's modules
store.path = ['model','model.attention'] → attention.py's functions
```

- **Click a node with children** → drill in.
- **Click a leaf function** → open the right side panel (source + calls).
- **Click empty canvas** → deselect / close panel.
- **Search (⌘K)** → jump to the node's level and highlight it.
- **Drag a node** → its position is remembered for the session.

## Layout of the code

```
src/
  types/graph.ts        # the CodeGraph schema (matches BACKEND.md exactly)
  data/sampleGraph.ts   # hand-authored `nanoformer` demo graph
  lib/
    store.ts            # Zustand: drill stack, selection, search, drag overrides
    graph.ts            # GraphIndex: childrenOf / edgesAmong / ancestry / search
    layout.ts           # elkjs wrapper (hierarchical + force)
    palette.ts          # 8 package accent colors + assignment
    constants.ts        # node sizes, radii, camera timing
    highlighter.ts      # Shiki (Python + Dark+)
  components/
    GraphCanvas.tsx     # React Flow host: layout, drill, camera, hover wiring
    nodes/GraphCard.tsx # the 3 level card variants (package/module/function)
    edges/LabeledEdge.tsx
    TopBar.tsx Search.tsx Breadcrumb(in TopBar) BottomBar.tsx
    SidePanel.tsx HoverCard.tsx
```

## Swapping the sample data for the real backend

`data/sampleGraph.ts` is the only place mock data is referenced (via
`lib/store.ts`). When the backend exists, fetch `GET /api/graph` (same
`CodeGraph` type) and construct the `GraphIndex` from the response instead.
