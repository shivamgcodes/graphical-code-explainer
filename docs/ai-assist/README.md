# AI Assist — design overview

> Status: **Slices 1 & 2 implemented** (2026-07-29): chat spine + execution flows
> are built — `backend/assist_server.py`, `frontend/src/assist/`,
> `frontend/src/components/assist/`. Run the proxy with
> `uvicorn backend.assist_server:app --port 8000` (needs `ANTHROPIC_API_KEY`).
> Slice 3 (concept tree) and Slice 4 (polish) remain design-only. Read this file
> first, then the companion docs.

## What we're building

An in-app AI copilot for the Graphical Code Explainer. It is a chat surface that
**does everything a user can do on the canvas** — drill, pin/unpin, enter focus
mode, open source, search — and uses those abilities to *teach the codebase*. You
ask "how does auth work?" and it doesn't just answer in prose: it drives the graph
in front of you (drills into `auth`, pins `db.fetch_user`, enters focus mode on the
login→verify corridor) while narrating what each piece does and why it connects.

Two hard requirements shape everything:

- **(a) Full parity with the UI.** The assistant can perform every user action and
  *knows what each feature is for*, so it can both use features and explain them.
  → This is the [capabilities manifest](./capabilities.md).
- **(b) Subtasks with isolated context.** Explaining a concept is decomposed into
  subtasks; digging into one concept stays **isolated** from the next concept, so
  the assistant never bleeds one investigation's context into another.
  → This is the [context model](./context-model.md).

## Decisions locked with the customer

These three product forks were decided up front and the whole design assumes them:

| Axis | Decision | Consequence |
|---|---|---|
| **Autonomy** | **AI drives the canvas directly**, narrated & reversible | Needs an "AI is driving" affordance, an action log, and one-click undo. No confirm-gating on normal moves. |
| **Thread UI** | **Visible tree you steer** | A first-class Concepts panel: concept threads + their subtask checklists, switchable, with progress. |
| **Knowledge scope** | **Graph data, searched agentically** (revised 2026-07-29: embeddings cut as overkill) | The AI greps and walks the graph via local read tools (`keyword_search`, `grep_source`, edges/children). New backend: just a chat proxy. |

## The four companion docs

1. **[capabilities.md](./capabilities.md)** — the tool/function catalog. Every action
   the AI can take, mapped 1:1 onto existing `useGraph` store actions and `GraphIndex`
   reads, plus the feature descriptions the AI is taught. Requirement (a).
2. **[context-model.md](./context-model.md)** — concepts, subtasks, and exactly what is
   isolated vs. shared. The load-bearing part. Requirement (b).
3. **[architecture.md](./architecture.md)** — how it runs: the agentic loop, the thin
   backend (chat proxy only), state additions, the single-store/many-threads
   resolution, data flow, cost/perf.
4. **[ui-ux.md](./ui-ux.md)** — layout, the Concepts panel, the chat dock, the on-canvas
   "AI cursor", action pills, undo, and every interaction state.
5. **[execution-flow.md](./execution-flow.md)** — the Execution Flow artifact (added
   2026-07-29): an AI-materialized nested call tree in the sidebar showing *what got
   called when* in one execution — the "who calls who" graph's missing counterpart, and
   the owner's primary want.

## The one idea that binds it together

There is a **single canvas and a single `useGraph` store** — one drill `path`, one
`focus`, one set of pins. But requirement (b) says each concept must be isolated. The
resolution (detailed in [architecture.md](./architecture.md#the-collision-single-store-vs-many-threads)
and [context-model.md](./context-model.md)) is to treat concepts like **IDE workspace
tabs**: each concept owns a *snapshot* of view-state and its *own* message history.
The active concept is live-bound to the canvas; switching concepts snapshots the
outgoing one and restores the incoming one. The AI, when it acts, is always acting
**on a specific concept's view** — which animates the real canvas only while that
concept is active.

## Suggested build order (phasing)

The locked decisions describe the *maximal* target. It doesn't have to land at once — each
slice is independently useful and de-risks the next:

- **Slice 1 — the spine.** Chat dock + backend chat proxy + the act/read tool loop over the
  existing store, **single concept**, with the full local search kit (`keyword_search` +
  `grep_source` + agentic follow-the-edges). Proves drive-directly + parity (requirement a)
  and the within-concept interruption model. This is the smallest thing that feels like the
  product.
- **Slice 2 — execution flows.** The `Flow` artifact + `emit_flow` tool + the Flows rail
  tab ([execution-flow.md](./execution-flow.md)). Chat-created, session-owned, passive
  pin/navigate list. First after the spine because it's the owner's primary want and
  doesn't depend on concept isolation.
- **Slice 3 — the tree.** Multi-concept isolation + the steerable Concepts rail + subtask
  decomposition (requirement b) + concept persistence. Proves the context model.
- **Slice 4 — polish.** Model tiering (strong model for planning/synthesis, fast model for
  routine tool-loop turns) + prompt-caching and loop-cost tuning.
  (Was "semantic reach" — the embeddings index was cut on 2026-07-29; search is agentic.)

Everything is additive and AI-off leaves the app exactly as it is today, so slices can ship
behind the `✨` toggle without risk to the existing experience.

## Guiding principles (inherited from this project)

- **Honesty over fluency.** The graph marks edges `EXTRACTED` (static, certain) vs.
  `INFERRED` (LLM-guessed). The assistant grounds claims in real nodes/edges it can
  cite and jump to, flags `INFERRED` relationships, and says "the graph doesn't
  capture that" instead of confabulating. (See [BACKEND.md](../../BACKEND.md).)
- **The frontend is the brain; the backend stays thin.** Tools execute in the browser
  against the store (single source of truth). The backend only does what the browser
  can't: hold the API key. (Consistent with `TECH_STACK.md`.)
- **Reuse primitives, don't reinvent them.** Focus mode already *is* the visual language
  of "dig into a corridor of code" — the AI wires exploration to `enterFlowFocus`, it
  doesn't invent new canvas behavior.

## Open questions for review

Flagged inline in each doc; collected in [architecture.md § Open questions](./architecture.md#open-questions--decisions-to-confirm).
The biggest ones: final right-dock layout (split vs. tabbed with the source panel) and
whether the AI may auto-spawn a new concept on topic-pivot or only the user does.
(Persistence is decided: `localStorage` per dataset — see
[context-model.md § Persistence](./context-model.md#persistence).)
