# UI / UX design

Grounds on the current layout (`frontend/src/App.tsx`): a flex column of `TopBar` /
`[OverviewSidebar 274px · GraphCanvas · SidePanel]` / `BottomBar`. The side panels are
**in-flow flex children** — they push the canvas, they don't overlay. AI Assist adds two
surfaces (a Concepts rail on the left, an Assistant dock on the right) plus on-canvas
affordances, and reuses the existing camera transitions and design system
(`frontend/DESIGN_SYSTEM.md`, "Hairline Tactile").

## Layout

```
┌──────────────────────────────── TopBar (+ ✨ AI toggle) ─────────────────────────────┐
├──────────────┬───────────────────────────────────────────────┬───────────────────────┤
│ LEFT RAIL    │                                               │  RIGHT DOCK           │
│ (274px,      │                CANVAS                         │  ┌─────────────────┐  │
│  existing    │                                               │  │ Assistant (chat)│  │
│  overviewOpen)│         ● AI cursor spotlight on the         │  │  · action pills │  │
│              │           node being explained                │  │  · streaming    │  │
│ [Structure]  │                                               │  │  · composer     │  │
│ [Concepts]◄──│  ┌──────────────────────────────────────┐     │  ├─────────────────┤  │
│  tab switch  │  │ "AI is driving…  ⏸ Stop"  banner      │     │  │ Source (split)  │  │
│              │  └──────────────────────────────────────┘     │  │  code + How it  │  │
│ concept tree │                                               │  │  works (SidePanel)│ │
│ + subtasks   │                                               │  └─────────────────┘  │
├──────────────┴───────────────────────────────────────────────┴───────────────────────┤
│                              BottomBar (undo · reset view)                             │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

- **Left rail** = the existing `OverviewSidebar`, gaining a **tab switch**: `Structure`
  (today's repo tree), **`Concepts`** (the concept/subtask tree), and **`Flows`** (the
  execution-flow trees — see [execution-flow.md](./execution-flow.md)). Reuses
  `overviewOpen` and the 274px slot — no new global region.
- **Right dock** = a new **Assistant** panel that shares the right slot with the existing
  **Source** `SidePanel` via a **vertical split** (chat on top, source below when a node is
  open). This keeps chat and the code it's talking about visible at once. *(Alternative: a
  tabbed [Assistant | Source] dock — flagged for review; the split is recommended because
  the whole point of drive-directly is watching code and narration together.)*
- **Top bar** gets a **✨ AI toggle** — AI Assist is off by default; toggling it opens the
  right dock and the Concepts tab.

## The Concepts rail (steerable tree)

The visible tree the customer asked for. Reflects the [context model](./context-model.md).

```
Concepts                              [ + New ]
────────────────────────────────────────────
▾ How does auth work?            ● active
    ✓ Map the entry points
    ✓ Trace the credential check
    ▸ Explain the JWT signing         (running…)
    covered 6 nodes · cite ▸
▸ How does the graph render?     ○ paused
▸ What talks to the database?    ✓ done
```

- **Concept row:** title, status dot (active / paused / done), covered-node count.
  Clicking it **switches the active thread** — snapshots the current canvas, restores this
  concept's `viewSnapshot`, swaps the chat history. (Workspace-tab behavior.)
- **Subtask row:** checkbox state (pending ▸ / running ⟳ / done ✓) + goal. Clicking a *done*
  subtask **replays its view** (restores the canvas state it produced) and scrolls the chat
  to where it happened — this is how you "jump back" into a prior slice of understanding.
- **`+ New`** opens a fresh isolated concept.
- Live updates as the model calls `plan_concept` / `start_subtask` / `complete_subtask`.

## The Assistant dock (chat)

- **Message stream:** user + assistant turns, markdown, streaming token-by-token.
- **Action pills** (see below) render inline in the assistant's turn, in the order executed.
- **Composer:** text input + a few intent chips — `Explain this` (uses the selected/hovered
  node), `Guide me through the repo`, `Where is…`. Chips are just prefilled prompts.
- **Cite chips:** when the assistant references a node it renders a chip (`⬡ authenticate_user`);
  clicking it `navigate_to`s there. Grounding is always one click from verification.
- **Status line:** `thinking… · acting: enter_focus · streaming`.

### Action pills

Every act tool call the model makes appears as a compact, reversible pill in the chat:

```
↳ ⬡ drilled into  auth                         ⤺ undo
↳ 📌 pinned       db.fetch_user                ⤺ undo
↳ 🔦 focus mode   login → verify_password      ⤺ undo
↳ 📖 opened source authenticate_user
```

Hovering a pill highlights the affected node on canvas; the `⤺` reverts just that action
(restores its logged prior `ViewSnapshot`). This is what makes "drive directly" safe: the
view moves under you, but every move is legible and one click from undo.

## On-canvas affordances (drive-directly needs these)

Because the AI moves the view, the user must always be able to follow *what* it's touching:

- **AI cursor / spotlight:** a glowing ring + small label chip (`AI: focusing auth flow`) on
  the node currently being acted on. Uses the existing accent-glow language from the design
  system; camera follows via the existing `fitView`/`setCenter` transitions.
- **"AI is driving" banner:** a slim top-of-canvas bar during an agent run, with a **Stop**
  button (aborts the loop; run actions stay, undoable).
- **Pacing:** act tools during narration are gently sequenced (a beat between drill → pin →
  focus) so the user's eye can track the story instead of everything snapping at once.

## Interaction states to design

| State | What the user sees |
|---|---|
| **AI off** | No dock, no rail tab, `✨` in the top bar. App is exactly as today. |
| **Idle (AI on)** | Empty chat with onboarding: "Ask me to explain any part of this repo — I can navigate, pin, and focus flows for you." |
| **Thinking** | Streaming status + shimmer; no canvas motion yet. |
| **Acting** | AI cursor + banner + action pills appear as tools fire. |
| **Awaiting confirm** | Inline confirm on a guarded tool: "Enter focus mode on this chain? [Yes] [No]". |
| **Done** | Concept synthesis message; subtask checklist all ✓; canvas rests on the final corridor. |
| **Stopped** | "Stopped." Partial actions remain, all undoable. |
| **User took the wheel** | User navigates mid-run → the run pauses, a soft note offers "continue from here?". A drag mid-run does *not* pause (node just moves). A message mid-run queues until the loop yields. See [context-model § within-concept contention](./context-model.md#within-concept-contention--the-user-acts-while-the-ai-is-driving). |
| **Error** | Structured error card (LLM/backend/rate-limit) + Retry; canvas untouched. |
| **Tool miss** | AI recovers silently (re-searches) — the user just sees it try another node, never a wrong claim. |
| **Empty graph** | Assistant explains it needs an indexed graph; links to how one is built. |

## Accessibility & polish

- Every AI action is also a normal user action, so keyboard/focus semantics already exist —
  reuse them.
- Respect reduced-motion: fall back from animated camera + spotlight to instant framing.
- The dock is resizable and collapsible; the app is fully usable with AI off, so this is
  purely additive.

## Reused vs. new

| Reused (already in the app) | New (to build) |
|---|---|
| Left rail slot + `overviewOpen`; camera transitions; accent-glow states; source `SidePanel`; all `useGraph` actions | Concepts rail tab + tree; Assistant dock + composer; action pills; AI cursor/spotlight + driving banner; `useAssistant` store; the three backend endpoints |
