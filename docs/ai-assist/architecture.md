# Architecture — how AI Assist runs

Keeps the project's ethos: **the frontend is the brain, the backend stays thin.** Tools
execute in the browser against the single `useGraph` store (the source of truth); the
backend does only what a browser can't — hold the API key. (Search is fully agentic and
local; there is no embeddings/retrieval service — decided 2026-07-29.)

## System diagram

```
┌────────────────────────────── Browser (React) ──────────────────────────────┐
│                                                                              │
│  useAssistant store            useGraph store            GraphCanvas / UI    │
│  ┌───────────────────┐         ┌──────────────┐          ┌────────────────┐  │
│  │ concepts[]        │◄───────►│ path, focus, │◄────────►│ canvas, panels │  │
│  │ activeConceptId   │ snap /  │ addedIds,    │  renders │ AI cursor      │  │
│  │ run state         │ restore │ selectedId…  │          │ action pills   │  │
│  │ undoLog           │         └──────────────┘          └────────────────┘  │
│  └─────────┬─────────┘                                                        │
│            │ Agent orchestrator (the loop)                                    │
│            │  • builds context window (context-model.md)                      │
│            │  • executes ACT/READ tools locally against the stores           │
│            │  • streams to/from the backend proxy                            │
│            └──────────────┬──────────────────────────────────────────────────┘
│                           │ POST /api/chat (SSE)
└───────────────────────────┼──────────────────────────────────────────────────┘
                            ▼
                 ┌──────────────────────────────────────────┐
                 │  Backend (FastAPI, new)                   │
                 │  • /api/chat  — Anthropic streaming proxy │  holds API key
                 └──────────────────────────────────────────┘
                            │
                    Anthropic Messages API
```

## The agentic loop lives in the browser

The frontend is the orchestrator because act tools *are* store mutations. The backend
never touches UI state.

1. User sends a message in the active concept.
2. Orchestrator assembles the context window (system + shared substrate + active concept —
   see [context-model.md](./context-model.md#what-the-llm-actually-sees-each-turn-context-assembly)).
3. `POST /api/chat` streams the model's response (text + `tool_use` events) back via SSE.
4. For each `tool_use`:
   - **Read tool** (local) → run over `GraphIndex`, return result.
   - **Act tool** → call the `useGraph` action; the canvas animates (if concept active);
     log a reversible entry; render an action pill.
   - **Orchestration tool** → mutate `useAssistant` (plan/subtasks/coverage).
5. Tool results are sent back to `/api/chat`; the loop continues until the model yields a
   final message with no tool calls.
6. Streamed text renders live in the chat; the user can **Stop** at any point (aborts the
   SSE + the loop; already-run actions remain, undoable).

**Why frontend-orchestrated, not backend-orchestrated:** act tools mutate the store, which
only exists in the browser. If the backend ran the loop it would have to round-trip every
navigate/pin to the client anyway. Keeping the loop client-side means the store stays the
single source of truth and the backend stays a stateless proxy.

## Backend — one responsibility

The current repo has **no server** (the frontend loads static graphs from
`frontend/src/data/`). AI Assist introduces a minimal FastAPI service. It extends
`backend/` (today just `scip_reader.py` + `mapper.py`).

### `POST /api/chat` — LLM streaming proxy
- Holds the Anthropic API key (server-side; **cannot** ship in the browser).
- Stateless: receives the fully-assembled messages + tool schema each turn, streams the
  response back as SSE. No conversation state on the server — the browser owns it.
- Passes through `tool_use` / `tool_result` blocks; does not execute tools.
- **Prompt caching** on the static prefix (capabilities manifest + graph overview) to keep
  per-turn cost low across a multi-tool loop.
- **Model tiering** (proposed): a stronger model for `plan_concept` (decomposition quality
  matters) and final synthesis; a faster model for the routine tool-loop turns. Configurable;
  flagged for review.

## Search is agentic — no embeddings

> Decision (2026-07-29): embeddings retrieval was cut as overkill. Graphs here are
> tens–hundreds of nodes whose `description`/`code_explanation`/`source_code` are already
> rich searchable text held in memory by `GraphIndex`.

Conceptual queries are answered the way an engineer greps and follows leads — a
multi-step **read-tool loop, entirely local and instant**:

```
query time:  "where do we handle rate limits?"
             → keyword_search("rate limit") + grep_source(/rate.?limit|429|backoff/)
             → get_edges / get_children on the hits to follow the trail
             → get_node to read the winning candidates' source + explanation
             → AI: navigate_to(best hit), narrate, cite the node
```

Every hop costs tokens but zero network latency, and every hit is a real node id with an
`EXTRACTED`/`INFERRED` confidence flag — same honesty guarantee, no index to build, no
provider to choose, no backend endpoint to run. If graphs someday outgrow this (thousands
of nodes), an embeddings index can be added behind the same search-tool interface without
touching the loop.

## Frontend state additions

A new **`useAssistant`** zustand store, sitting beside `useGraph`:

- `concepts`, `activeConceptId`, `userProfile`, `coverageIndex`, `undoLog` (see
  [context-model.md](./context-model.md#data-model)).
- Run state: `streaming`, `currentToolCall`, `agentStatus` (idle | thinking | acting |
  awaiting-confirm | error).
- **Bridge to `useGraph`:** on concept switch, read a `ViewSnapshot` out of `useGraph` and
  write the incoming one back in. This is the only coupling between the two stores, and it's
  a plain read/write of existing fields.

`useGraph` needs **almost no schema change** — every act tool maps to an action it already
exposes, with **one genuine addition**: a pure `centerOn(id)` setter that pans/zooms the
camera *without* touching navigation state. The existing `jumpToNode`/`pulse` is **not** a
substitute — it resets `addedIds`, sets `focus: null`, and changes `path`, so it would blow
away an active focus corridor. The AI needs to draw the eye to a node *while staying inside
focus mode* mid-narration, which requires camera-only movement. (Benign non-nav highlight —
`highlight` = `setHovered` — is already fine and needs nothing.)

## The collision (single store vs. many threads)

Resolved via the workspace-tab model detailed in
[context-model.md § The collision](./context-model.md#the-collision-single-store-vs-many-threads).
Summary: active concept is live-bound to `useGraph`; switching snapshots/restores; a
background concept's agent run pauses rather than moving the live canvas.

## Cost, performance, safety

- **Prompt caching** on the manifest + graph overview; **windowing + compaction** of each
  concept's message history (older turns → a running summary) keeps context bounded.
- **Streaming + cancellation:** SSE with a hard Stop that aborts the request and the loop.
- **Rate/error handling:** backend surfaces 429/5xx as structured events; the chat shows a
  retry affordance; partial actions stay undoable.
- **Reversibility:** every act tool logs a before/after `ViewSnapshot` diff → "undo last"
  and "reset view" always work.
- **Guardrails on lossy tools** (`clear_pins`, `exit_focus`, `set_dataset`): lightweight
  inline confirm — the one refinement on top of "drive directly".
- **Grounding/honesty:** system rules require a read tool before on-screen claims; `INFERRED`
  edges are flagged; "the graph doesn't capture that" is a valid, expected answer.

## Explicitly *not* modeled on enrich-graph

The `enrich-graph` skill (Workflow + subagents, single-writer batch) is an **offline** graph
writer. AI Assist is the opposite execution model: **live, streaming, latency-sensitive,
browser-driven, read-mostly** (it never writes the graph). Do not reuse that machinery.

## Open questions — decisions to confirm

1. **Right-dock layout:** chat + source share the right dock via a vertical split, or a
   tabbed container? (See [ui-ux.md](./ui-ux.md#layout).)
2. ~~**Persistence**~~ — **decided 2026-07-29: `localStorage` per dataset** (local JSON
   files also fine); no production concerns — the product is a builder's personal assist.
   ([context-model.md](./context-model.md#persistence))
3. **Concept auto-spawn:** offer-on-pivot (recommended) vs. user-only vs. silent auto-spawn.
4. **Background runs:** pause-on-switch (v1) vs. continue-in-background-on-snapshot.
5. **Model tiering:** one model for everything vs. strong-for-planning/fast-for-loop.
6. **Guarded confirms:** accept the three guarded tools, or honor "drive directly" with zero
   confirms and rely on undo alone?
