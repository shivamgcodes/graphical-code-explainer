# Capabilities manifest — what the AI can do (requirement a)

The assistant must be able to do **everything a user can do** and **know what each
feature is for**. Both come from one artifact: a **capabilities manifest** that is
(1) the tool schema handed to the model and (2) the feature knowledge injected into
its system prompt so it can explain features, not just invoke them.

The key insight from reading the codebase: **the manifest is almost a 1:1 wrapper over
the existing `useGraph` store actions and `GraphIndex` reads** (`frontend/src/lib/store.ts`,
`frontend/src/lib/graph.ts`). We are not building new canvas behavior — we are exposing
what already exists to the model.

## Two kinds of tools

- **Act tools** — mutate view-state (call a `useGraph` action). Executed in the browser.
  They animate the canvas when the owning concept is active. Every act tool is logged
  and reversible.
- **Read tools** — return data, change nothing. All run locally over `GraphIndex`.
  Read tools are the AI's *eyes* — it must call
  `get_current_view` / `get_node` to know what's on screen; it cannot see the canvas.

Plus a third internal group — **orchestration tools** — that manage the concept/subtask
tree (see [context-model.md](./context-model.md)).

---

## Act tools — navigation

| Tool | Store action | What it does | Feature knowledge the AI is taught |
|---|---|---|---|
| `navigate_to(node_id)` | `navigateTo` | Drill into a container node, or jump to a leaf (shows it among siblings + opens its source). The general "take me to X". | "Every node lives at a zoom level: packages → files → classes → functions. Navigating a container descends a level; navigating a leaf frames it and opens its code." |
| `drill_into(node_id)` | `drillInto` | Descend into a container's children (or open a leaf's source). | "Drilling is how you go from the big picture into internals — one level at a time." |
| `go_back()` | `back` | Pop one level up the drill stack. | — |
| `go_to_breadcrumb(index)` | `goToCrumb` | Jump to any ancestor level via the breadcrumb. | "The breadcrumb (System › model › attention) is the spine of where you are." |
| `go_to_system()` | `goToCrumb(-1)` | Return to the top-level package view. | "System level is the 4–8 node 'what is this repo' view." |
| `pulse(node_id)` | `jumpToNode` | Momentarily center + pulse a node to draw the eye (also used after search). | — |

## Act tools — emphasis & working set

| Tool | Store action | What it does | Feature knowledge |
|---|---|---|---|
| `pin(node_id)` | `toggleAdded` | Pin a node into the current view even if it belongs to another level/branch — additive, doesn't change levels. | "Pinning pulls a related node onto the current canvas so you can see two things that normally live apart, side by side." |
| `unpin(node_id)` | `removeAdded` | Remove one pinned node. | — |
| `clear_pins()` | `clearAdded` | Remove all pinned nodes. **Guarded** (may erase user's manual pins). | — |
| `reveal(node_ids)` | `revealNodes` | Reveal hidden in-between nodes (the "extend" affordance) into the view. | "When an edge skips over intermediate nodes, revealing them shows the full chain." |
| `enter_focus(node_ids[])` | `enterFlowFocus` | Enter **focus mode** on a declared chain of ≥2 nodes: everything not on the corridor between them vanishes; the corridor persists across drilling. **This is the primary way the AI 'digs into a concept'.** | "Focus mode isolates a flow — you pick two or more anchors and the canvas keeps only the path between them, hiding the noise. It's how you follow one storyline through the code." |
| `exit_focus()` | `exitFlowFocus` | Leave focus mode, keeping the current drill position. **Guarded.** | — |
| `highlight(node_id)` | `setHovered` | Transient highlight (drives edge/connection glow) while narrating. | — |
| `highlight_edge(edge_id)` | `setHoveredEdge` | Expand an edge's label + highlight its path while explaining a connection. | "Every edge carries a one-sentence 'why' — highlighting one surfaces its label." |
| `open_source(node_id)` | `selectLeaf` | Open the right-side source panel with the node's code + "How it works". | "The source panel shows the real code and an LLM walkthrough of how it works." |
| `close_source()` | `selectLeaf(null)` | Close the source panel. | — |

## Act tools — view & settings

| Tool | Store action | What it does | Feature knowledge |
|---|---|---|---|
| `toggle_overview()` | `toggleOverview` | Show/hide the left rail (structure tree / concepts). | — |
| `toggle_minimap()` | `toggleMinimap` | Show/hide the minimap. | — |
| `set_setting(key, value)` | `setSetting` | Toggle `showCallerSites` / `showCalleeSites` (whether call-site lines are drawn). | "Caller/callee site markers show exactly which lines make each call." |
| `set_dataset(key)` | `setDataset` | Swap the loaded repo graph. **Guarded** (resets all navigation). | "Each dataset is a different indexed repo." |

## Read tools — grounding (the AI's eyes)

| Tool | Source | Returns |
|---|---|---|
| `get_current_view()` | store + index | Serialized view-state: breadcrumb, current level, visible node ids+names, selected node, active focus corridor, current pins. **The AI calls this to know what the user is looking at.** |
| `get_repo_overview()` | `index.childrenOf(null)` | Top-level packages with descriptions + child counts — the system map. |
| `get_node(node_id)` | `index.node` | Full node: type, level, description, `code_explanation`, `signature`, `source_code`, `source_file`, line range, parent, children. |
| `get_children(node_id)` | `index.childrenOf` | Direct children (id, name, type, one-line description). |
| `get_edges(node_id)` | `index.edgesAmong` / incident | Incident edges grouped as callers / callees / imports / inherits, each with `relation`, `label`, `confidence`, `weight`, `call_sites`. |
| `get_ancestry(node_id)` | `index.ancestry` | Path root→node, for orienting or explaining where something sits. |
| `keyword_search(query)` | `index.search` | Name/description substring matches — cheap, exact-ish. |
| `grep_source(pattern)` | new, local over `index.graph.nodes` | Regex/substring scan over every node's `source_code`, `description`, and `code_explanation`. Returns `[{node_id, matching_lines, confidence}]`. The deep-reach complement to `keyword_search`. |

There is **no embeddings/semantic-search backend** (decided 2026-07-29: overkill at this
graph size). Conceptual queries — "where do we handle flaky API calls?" — are answered
**agentically**: the AI fans out from `keyword_search`/`grep_source` hits, walks
`get_children`/`get_edges`, and reads `get_node` until it has grounded the answer, exactly
how an engineer greps and follows leads. Every read is local and instant, so a multi-step
hunt costs only tokens, not latency.

## Artifact tools

| Tool | What it does |
|---|---|
| `emit_flow(flow)` | Materialize (or replace) an **Execution Flow** artifact — a nested, sequence-numbered call tree for one execution path — and open it in the Flows rail tab. Validated against the graph: every cited node id must exist. See [execution-flow.md](./execution-flow.md). |

## Orchestration tools (manage the concept/subtask tree)

Detailed in [context-model.md](./context-model.md); listed here for completeness.

| Tool | What it does |
|---|---|
| `plan_concept(title, subtasks[])` | Create/replace the active concept's subtask plan (drives the visible tree). |
| `start_subtask(id)` / `complete_subtask(id, summary)` | Advance the checklist; the summary rolls up into the concept's understanding. |
| `spawn_concept(title)` | Open a **new isolated** concept thread when the topic pivots. |
| `note(fact)` | Write a durable fact into the concept's working memory / the shared coverage index. |

---

## How "knowing what each feature is" works

The **Feature knowledge** column above is not documentation for us — it is text that
lives in the system prompt. It lets the assistant:

1. **Choose the right tool for intent.** "Follow one storyline" → `enter_focus`, not five
   `pin`s. "Two things side by side" → `pin`. "Go deeper" → `drill_into`.
2. **Explain the product itself.** "What does focus mode do?" is answerable from the same
   manifest, with an offer to demonstrate live.
3. **Narrate its own actions honestly.** Each act tool's narration references the feature
   ("I'm entering focus mode so we only see the login→verify path").

## Execution & safety contract

- **Every act tool call → an entry in the concept's action log** with a before/after
  view-state diff, rendered in chat as a reversible **action pill** (see
  [ui-ux.md](./ui-ux.md#action-pills)).
- **Reversibility.** Because every act tool is a store mutation with a captured prior
  snapshot, "undo last" and "reset view" are always available.
- **Guarded tools** (`clear_pins`, `exit_focus`, `set_dataset`) are the only exceptions to
  drive-directly: they can discard user work, so they surface a lightweight inline confirm
  rather than firing silently. (Senior-engineer refinement on top of "drive directly";
  flagged for review.)
- **Failure handling.** A tool targeting a missing/invalid node id returns a structured
  error to the model (`{error: "node_not_found", id}`) so it recovers (re-search) instead
  of asserting a falsehood. Node ids the AI uses always come from a prior read tool, never
  invented.
- **The AI has no vision of the canvas.** It only knows what read tools tell it. Prompt
  rules force a `get_current_view` / `get_node` before claims about "what's on screen".
