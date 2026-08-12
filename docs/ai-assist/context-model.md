# Context model — concepts, subtasks, isolation (requirement b)

This is the load-bearing doc. Requirement (b): explaining a concept is broken into
**subtasks**, and while you dig into one concept that context stays **isolated** from
the next concept. Get the isolation boundary exactly right and the rest falls out; get
it vague and the assistant feels either amnesiac or leaky.

## The three-level hierarchy

```
Session  (one loaded repo/graph)
│  shared substrate: graph, user profile, coverage index, undo log
│
├─ Concept  "How does auth work?"           ← ISOLATED unit
│   │  owns: message history, view-snapshot, subtask plan, working set, summary
│   ├─ Subtask  "Map the entry points"       ← SHARES the concept's context
│   ├─ Subtask  "Trace the credential check"
│   └─ Subtask  "Explain JWT signing"
│
└─ Concept  "How does the graph render?"     ← ISOLATED from the auth concept
    └─ …
```

## The isolation boundary — precise

The customer's word was that isolation is between *concepts* ("the next concept"), not
between subtasks. So:

| Scope | Isolated or shared? | Why |
|---|---|---|
| **Between concepts** | **Isolated** | "How auth works" and "How rendering works" are different investigations. Concept B's LLM context does **not** include Concept A's messages, subtask results, or working set. |
| **Between subtasks of one concept** | **Shared** | Subtasks build *one* understanding. "Explain JWT signing" must see what "Trace the credential check" already established. |
| **The substrate, across everything** | **Shared** | The graph is immutable and global. The user's profile (expertise, preferences) and the coverage index ("we've already covered auth") persist so the assistant isn't repetitive across concepts. The undo log is global so "undo" works regardless of active concept. |

The failure this prevents: **without** concept isolation, a long auth investigation
poisons every later answer with stale auth context and blows the token budget. **Without**
subtask sharing, the assistant re-derives the same nodes every step and feels like it has
amnesia mid-explanation.

## Data model

```
Concept {
  id
  title                      // "How does auth work?"
  status: active | paused | done
  messages: Message[]        // ISOLATED chat history for this concept
  plan: Subtask[]            // the visible checklist
  viewSnapshot: ViewSnapshot // canvas state this concept 'lives in' (see below)
  workingSet: string[]       // node ids this concept has touched / cited
  summary: string            // rolling synthesis, updated as subtasks complete
  createdAt
}

Subtask {
  id
  goal                       // "Trace the credential check"
  status: pending | active | done
  result: string            // 1-3 sentence takeaway, rolled into Concept.summary
  touchedNodes: string[]    // what it navigated/pinned/cited — enables 'replay'
}

ViewSnapshot {              // everything needed to restore the canvas exactly
  path, addedIds, focus, selectedId,
  manualPositions, overviewOpen, minimapOpen, settings, datasetKey
}

Session {
  concepts: Concept[]
  activeConceptId
  userProfile: { expertise, verbosity, ... }   // shared
  coverageIndex: { conceptTitles[], coveredNodeIds[] }  // shared
  undoLog: ActionLogEntry[]                     // shared, global
  flows: Flow[]                                 // shared — execution-flow artifacts
  activeFlowId: string | null                   // (see execution-flow.md)
}
```

## What the LLM actually sees each turn (context assembly)

Every turn, the orchestrator builds a bounded context window from **shared substrate +
the active concept only**:

```
[system]
  role + honesty rules
  capabilities manifest (tools + feature knowledge)     ← prompt-cached, static
  user profile summary                                  ← shared
  graph overview: repo, package list, level counts      ← prompt-cached per dataset
  coverage index summary ("already explored: auth, ...")← shared, short

[concept context — active concept ONLY]
  concept goal + current subtask plan (with statuses)
  prior subtasks' result summaries (not their raw messages)
  serialized current view-state (from get_current_view)
  recent messages in THIS concept (windowed; older ones compacted to a summary)

[user] the new message
[tools] the full act/read/orchestration catalog
```

Because concept B's window never includes concept A's messages, isolation is *structural*,
not a matter of the model "choosing to forget". Subtasks share because they all read from
the same `Concept.messages` + `Concept.summary`.

## Lifecycle — how a concept runs

1. **Open.** User asks a question, or clicks "New concept". A `Concept` is created and
   made active. Its `viewSnapshot` is seeded from the current canvas.
2. **Plan.** The model calls `plan_concept(title, subtasks[])`. The visible tree renders
   the checklist. (For a trivial question it may emit a single subtask.)
3. **Work each subtask.** `start_subtask` → the model uses act/read tools (drive the
   canvas, cite nodes) → `complete_subtask(id, summary)`. The summary appends to
   `Concept.summary`; touched nodes append to `workingSet` and the shared coverage index.
4. **Synthesize.** When all subtasks are done, the model gives the concept-level wrap-up,
   grounded in the corridor now visible on the canvas.
5. **Pause / switch / resume.** Switching to another concept snapshots this one and
   restores the other (see below). A paused concept keeps its full state; resuming drops
   the user back into its exact view.

## The collision: single store vs. many threads

There is **one** `useGraph` store and **one** canvas, but each concept must feel like its
own workspace. Resolution — **concepts are IDE workspace tabs over a shared canvas**:

- The **active concept is live-bound** to `useGraph`: its `viewSnapshot` *is* the current
  store state. Manual user navigation and AI act tools both mutate the active concept's
  view.
- **Switching concepts** = snapshot the outgoing concept's view from `useGraph`, then load
  the incoming concept's `viewSnapshot` into `useGraph`. The canvas animates to the
  restored state (reuse the existing `fitView`/`setCenter` camera transitions). This is the
  same save/restore an editor does when you switch file tabs.
- **An AI run is bound to its concept.** If concept A's agent is mid-run and the user
  switches to B, A's run **pauses by default** (v1) — we do not let a background concept
  silently move the canvas the user is now using for B. Resuming A continues where it left
  off. (Alternative: background runs apply to A's *snapshot* silently and notify on
  completion — deferred; see open questions.)

This is why the AI, in the model's mental model, always acts "on the current concept's
view" — which happens to be the real canvas whenever that concept is active.

## Within-concept contention — the user acts while the AI is driving

"Drive directly" guarantees this happens: the AI is mid-run in the active concept and the
user *also* grabs the canvas — drags a node, clicks to drill, or types a new message. This is
the single most important interaction to get right in the maximal build, because the canvas
is literally moving under the user's hands. The rule set:

- **The user always wins immediately; the AI never fights the cursor.** A manual action is
  applied to the live store the instant it happens — the AI's loop does not block it.
- **A manual *navigation* (drill, back, breadcrumb, click-to-select) interrupts the run**
  the same way the Stop button does: the current tool call finishes, the loop halts, and the
  assistant posts a soft note ("You took the wheel — paused. Want me to continue from here?").
  Rationale: if the user navigated away, the AI's remaining plan is likely stale; better to
  re-orient than to yank the view back.
- **A manual *drag* (reposition) does NOT interrupt.** Dragging only writes `manualPositions`;
  it doesn't change what's being explained. The AI continues; the node keeps its new spot.
- **A new *user message* during a run is queued, not injected mid-loop.** It's held until the
  current tool loop yields, then processed as the next turn — unless it's a control phrase
  ("stop", "wait"), which aborts immediately (same path as the Stop button).
- **After an interrupt, the AI re-reads reality before continuing.** On resume it calls
  `get_current_view` first, so it plans from where the user left the canvas, not from its
  pre-interrupt assumption. Never snap the view back to where the AI was.

This keeps the promise of drive-directly (the AI does the work) without the anti-pattern of a
copilot that wrestles you for control. It also composes with the earlier rule: switching to a
*different* concept pauses the run; acting within the *same* concept interrupts-or-continues
per the table above.

## When does a new concept start?

- **User-driven (always available):** a "New concept" button, or the user explicitly says
  "different question".
- **AI-detected pivot (proposed, flag for review):** if a new user message is unrelated to
  the active concept (cheap similarity check against `Concept.summary`), the assistant
  offers "This looks like a new topic — start a fresh concept?" rather than silently
  spawning, so the user stays in control of the tree they can see and steer. Defaulting to
  *offer, don't auto-spawn* keeps the visible-tree contract honest.

## Persistence

> **Decided (2026-07-29): persisted.** Serialize `Session` (concepts, snapshots, coverage)
> to `localStorage`, keyed by `datasetKey`, so returning to a repo restores your
> investigations. Snapshots are plain JSON already, so this is cheap. Local JSON files
> (e.g. exported/imported through the dev server) are an acceptable alternative or
> supplement — the owner has **no production concerns**; the product's primary goal is to
> be a great assist for the builder themself, so bias every such trade-off toward
> usefulness-for-one over multi-user hygiene.
