# Tech Stack

## Backend — Python

**Python AST** (stdlib)
Parse the repo. Extract functions, classes, imports, call relationships. No third-party dependency needed for this.

**Anthropic Python SDK**
LLM calls for node descriptions and edge labels. Claude Sonnet 4.6 for the bulk (cheap, fast). Claude Opus 4.7 for top-level package summaries where quality matters most.

**FastAPI**
Serve the graph JSON to the frontend over HTTP. Also exposes a `/rebuild` endpoint so the frontend can trigger a re-parse. Lightweight, async, needs ~20 lines to set up.

**diskcache or plain JSON files**
Cache LLM outputs keyed by content hash. No database needed.

---

## Frontend — JavaScript (React)

No Python UI framework (Streamlit, Dash, Gradio) can produce the interaction model described in UX.md — smooth zoom transitions, draggable nodes, animated camera movement. The right tool is JavaScript, and Claude writes it.

**React**
Component framework. The graph canvas, side panel, breadcrumb, and search are all React components.

**React Flow**
The core graph library. Designed exactly for node-based UIs with zoom, pan, drag, and nested sub-graphs. The "drill into a node and see its children" interaction is a first-class feature called sub-flows. This is the best library for this specific use case.

**Tailwind CSS**
Styling. Fast to write, easy for Claude to reason about, no context-switching between CSS files and components.

**Vite**
Build tool / dev server. Fast, minimal config.

---

## How they connect

```
Python backend (FastAPI)  →  serves graph.json at GET /api/graph
                           →  accepts POST /api/rebuild to re-run pipeline

React frontend             →  fetches graph.json on load
                           →  renders entirely in browser
                           →  no server round-trips during navigation
```

The frontend is a static React app. The backend is a local Python server. Both run locally.

---

## Why not a pure Python UI

Streamlit and Dash are good for data dashboards and quick tools. They are not good for:
- Animated camera transitions between zoom levels
- Fully custom node card designs
- Smooth drag-and-drop canvas interactions
- The overall "product" aesthetic described in UI.md

The JS tax is real but Claude pays it, not you.

---

## Versions (pinned recommendations)

| Package | Version |
|---|---|
| Python | 3.11+ |
| FastAPI | 0.111+ |
| anthropic | latest |
| Node.js | 20+ |
| React | 18 |
| React Flow | 11 |
| Tailwind CSS | 3 |
| Vite | 5 |
