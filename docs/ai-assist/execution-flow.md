# Execution Flow — "what got called when"

> Status: design, decided with the owner on 2026-07-29. This is the feature the platform
> was always missing: the graph shows *how nodes are wired* ("who CAN call who"); an
> execution flow shows *what actually happens in one execution* ("what got called when").

## Decisions (locked)

| Axis | Decision |
|---|---|
| **Source of truth** | **LLM-derived walk.** The AI walks call edges + reads source from an entry point and produces an ordered flow. No runtime tracing; works on any indexed repo. Branches/loops it cannot prove are annotated and flagged `INFERRED`. A real-trace importer can be added later behind the same `Flow` format. |
| **Creation** | **Via chat only.** "Show me the execution flow of a chat request" → the assistant investigates agentically (keyword/grep/edges/source) and *materializes* a flow in the sidebar. Flows are an AI-produced **artifact**, not a deterministic UI feature. |
| **Shape** | **Nested call tree.** Sequence-numbered, indented by call depth, collapsible, with inline loop (`×3`) and branch (`if error → …`) annotations. Reads like an annotated stack trace. |
| **Canvas link** | **Passive list.** The flow never moves the canvas on its own — only in direct response to a click. Hover → highlight the node if visible; **single-click → pin** it into the current view **and center/pulse it** (unpin is camera-passive); **double-click → navigate** to its own graph view. No playback/step-through in v1. |

## Why LLM-derived is honest enough

The walk is grounded in the same substrate as everything else: real `calls` edges (with
call-site lines and weights) plus the actual `source_code` of each function. Order within
a function body comes from reading the source (call sites are line-ordered); what can't be
statically proven (dynamic dispatch, conditional paths) is *marked*, not asserted — same
`EXTRACTED`/`INFERRED` honesty rule as edges. Every step cites a real node id the user can
jump to. Calls that leave the graph (stdlib, third-party) may appear as plain-text rows
with no node id and no interactions.

## Data model

Flows are **session-level artifacts**: created inside a concept's run, but owned by the
`Session` so they outlive concept switches and persist with everything else
(`localStorage` per dataset).

```
Flow {
  id
  title              // "Execution flow · handle_request()"
  entryNodeId        // the root step's node
  createdByConceptId // provenance; deleting the concept keeps the flow
  steps: FlowStep[]  // roots (usually one)
  createdAt
}

FlowStep {
  seq                // 1-based order of first execution
  nodeId | null      // null → out-of-graph call (stdlib etc.), rendered inert
  label              // display name, e.g. "validate()"
  callSiteLine?      // line in the PARENT's source where this call happens
  note?              // one-liner: "loop: per item", "if error", "via retry wrapper"
  kind: call | loop | branch
  confidence: EXTRACTED | INFERRED
  children: FlowStep[]
}

Session += { flows: Flow[], activeFlowId: string | null }
```

## The tool

One new orchestration tool (executes locally, mutates `useAssistant`):

| Tool | What it does |
|---|---|
| `emit_flow(flow)` | Create or replace a `Flow` artifact and open it in the Flows tab. Validated: every non-null `nodeId` must exist in the graph, else the tool errors back to the model (same refuse-on-unknown-id ethos as `apply_updates.py`). |

The assistant builds the flow with existing read tools (`get_node` for source,
`get_edges` for callees, `grep_source`), then emits it once coherent. Incremental deepening
("expand step 6") is a re-`emit_flow` with more children filled in.

## UI — a third tab in the left rail

The left rail becomes `Structure | Concepts | Flows` (still the existing 274px slot).
The Flows tab = a picker (this session's flows, newest first) + the active flow's tree:

```
EXECUTION FLOW · handle_request()          ⌄ (switch flow)
─────────────────────────────────
1  ▾ handle_request()        api
2  │  ▾ authenticate()       auth
3  │  │   fetch_user()       db
4  │  │   verify_password()  auth
5  │  ▾ process()            core
6  │  │   validate() ×3      core   (loop: per item)
7  │  │   transform()        core
8  │    respond()            api
   └─ if error → error_handler()   (branch, INFERRED)
```

- Rows carry the owning package's accent color (same `palette.ts` accents as everywhere).
- `INFERRED` steps get the same dashed/uncertain treatment as `INFERRED` edges.
- **Hover** a row → `setHovered(nodeId)` (glow if the node is on the current canvas).
- **Click** → pin into the current view, **then center + pulse the pinned node** (via
  `focusId`, the same feedback as a ⌘K jump) so the click always visibly lands somewhere
  (revised 2026-07-30 — silent off-screen pinning was disorienting). If the node is
  already on screen, click just centers + pulses it; if it's pinned, click unpins
  (camera-passive). The row states its next action up front: a 📌 while pinned, an
  "in view" tag on hover when already visible, and a tooltip naming the click effect.
  This is the core workflow: graph view open, flow open beside it, pull the steps
  you care about onto the canvas like call sites.
- **Double-click** → `navigateTo(nodeId)` — the node's own graph view.
- Out-of-graph rows are dimmed and inert.
- The flow panel and the chat compose: cite chips in chat can reference flow steps, and
  the flow stays open while the conversation moves on.

## Recorded flows (added 2026-07-30 — BUILT)

Runtime tracing graduated from out-of-scope: a run of the target repo can be
**recorded** and its ground-truth call tree shown as a flow with confidence
**RECORDED** (above EXTRACTED — every step is a fact of that run). Deliberately
additive: recorded flows appear in the Flows tab next to LLM flows.

Pipeline (recorder = [appmap-python](https://github.com/getappmap/appmap-python), MIT):

```bash
pip install appmap                       # once, in the target repo's env
# appmap.yml in the target repo root:  name: <repo>\npackages: [{path: <pkg>}]
appmap-python --record process -- python -m <entrypoint>   # or wrap pytest
python3 -m backend.appmap_to_trace <recording.appmap.json> \
    --graph <graph.json> --repo <datasetKey> --name <run-label>
# → traces/<datasetKey>/<run-label>.trace.json  (git-committable, one per run)
```

The assist server serves them (`GET /api/traces/<repo>`); the frontend
auto-fetches on dataset load and **merges all runs into one calling-context
tree** (`frontend/src/assist/traces.ts`), Jaeger-style: steps keyed by call
path, so runs share a trunk and a step taken by only some runs *is* a
discovered branch, chipped `only <run>`. Loops collapse to `×N` (max across
runs); recursion folds into a ⟲-marked leaf (subtree dropped).

Known limits: AppMap events carry the callee's definition line, not the
caller's call site — `callSiteLine` stays empty (two call sites of the same
callee under one parent merge; a future homegrown `sys.monitoring` tracer can
fill it via the same trace-file format). Frames in the `__main__` module are
not instrumented by appmap-python, so top-level `main()` may be absent and its
callees appear as roots. A trace is one story, not the program — name runs by
what was executed.

## Explicitly out of scope (v1)

- Playback / step-through of recorded flows (the merge view is reference material).
- Playback / step-through driving the camera. The list is reference material; the
  *chat* remains the thing that drives the canvas.
- Editing flows by hand. Ask the assistant to revise instead ("also expand the error
  path") — it re-emits.

## Build note

Requires the Slice-1 spine (chat + tool loop) to exist, since creation is chat-only.
Recommended as the **first thing after Slice 1** — before the multi-concept tree — because
it's the owner's primary want and only needs: the `Flow` model + `emit_flow` + the Flows
tab. It does not depend on concept isolation at all (flows are session-level).
