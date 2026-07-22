---
name: ui-verify
description: Verify frontend/UI changes in this repo end-to-end — launch the app headlessly, screenshot every affected view, READ the screenshots, and (for substantial changes) run the design-panel / adversarial-verification multi-agent loop before declaring done.
---

# UI verification workflow (graphical-code-explainer)

How UI work gets validated in this repo. Two layers: the **browser harness**
(always use it — typecheck alone proves nothing about a canvas app) and the
**multi-agent loop** (use when the change is substantial or the user opted into
ultracode/workflows).

## Layer 1 — browser harness (every UI change)

1. Start the app: `cd frontend && pnpm dev --port 5199 --strictPort` (background).
2. Run the scenario suite: `node frontend/scripts/ui-verify.mjs <outDir>`.
   It drives headless Chrome over CDP through drill levels, both datasets,
   drag, pin/unpin, and a 3-load determinism check; saves numbered screenshots;
   captures every console error/warning; exits non-zero on problems.
3. **Read every screenshot with the Read tool and judge it visually.** The
   things that regress here are visual: labels overlapping cards or each other,
   content cut off at the frame edge or hidden behind the minimap/zoom overlays,
   wires crossing through cards, stale tooltips. A passing exit code is
   necessary, never sufficient.
4. For a scenario the suite doesn't cover, extend the script or copy its
   helpers — key facts baked into it:
   - The zustand store is `window.__graph` in dev: `drillInto/goToCrumb/
     setDataset/toggleAdded/jumpToNode/setTooltip` drive every app state
     without flaky clicking.
   - Real interactions (click/drag/hover) must go through
     `Input.dispatchMouseEvent` at `getBoundingClientRect` coordinates.
   - CDP eval values are nested at `result.result.value`.
   - Wait ~3.8s after navigation (fonts + ELK layout + camera settle), ~1.6s
     after a drill.
   - Use a unique `--remote-debugging-port` per parallel run; always
     `chrome.kill()` when done.
5. Also run `npx tsc -b --force` and `pnpm build` before calling anything done.
6. A dev-only assertion in `LabeledEdge.tsx` warns whenever a label pill
   exceeds its ELK-reserved box — any `[LabeledEdge]` console warning is a
   layout regression, treat it as a failing test.

## Layer 2 — multi-agent loop (substantial changes / ultracode)

The full cycle that produced the current layout engine. Each phase is one
Workflow invocation (or, without the Workflow tool, parallel Agent-tool
subagents following the same structure):

1. **Design panel** (before writing code, when the approach is genuinely open):
   3 designer agents with the same self-contained brief but different
   priorities — provable-correctness, aesthetics, minimal-change — each
   REQUIRED to read the actual source files, returning structured proposals
   (placement / routing / no-overlap mechanism / fallbacks / risks). A judge
   agent re-reads the code, scores proposals against the hard requirements,
   picks a winner, grafts the best ideas from the losers, and emits a
   file-by-file implementation plan plus open questions.
   The brief must include: hard requirements as a numbered list (verbatim user
   feedback where possible), empirical evidence already established ("X was
   verified with screenshots, trust it"), and known failure modes.

2. **Implement in the main session** (not in agents — the main session holds
   the conversation context and the plan). Verify empirically with Layer 1 as
   you go; sanity-test risky library options in isolation first (e.g. a node
   script against `frontend/node_modules/elkjs` before wiring the UI).

3. **Adversarial verification workflow** — the part that finds real bugs:
   - 3–4 hunter agents in parallel, each with ONE angle and a findings schema
     (`title/file/detail/severity/evidence`):
     `correctness` (races, stale closures, coordinate-space math),
     `contract` (does the code match the design's numbered points + an
     explicit regression watchlist), `browser-qa` (Layer 1 harness, told to
     READ its screenshots and test the scenarios nobody tested — the second
     dataset, tiny nodes, drag), `dead-code` (corpses of deleted concepts,
     including stale text in `frontend/src/data/frontendGraph.ts`, which
     documents this very codebase).
   - Pipeline each finding straight into an independent verifier agent
     prompted to REFUTE it ("default to refuted=true unless you can concretely
     confirm"). Only confirmed findings come back. Historically ~2/3 of this
     repo's confirmed findings were real bugs the author missed; refutation
     killed the hallucinated ones.
   - Fix confirmed findings in the main session, then re-run Layer 1.

Workflow-script mechanics that matter: schemas force parseable agent output;
`pipeline()` lets each hunter's findings verify while other hunters still run;
prompts must be fully self-contained (fresh agents know nothing — give paths,
the contract, and the harness recipe); pass a unique debug port per QA agent.

## Definition of done

tsc + build pass · suite exits 0 · every screenshot visually judged · zero
console warnings · determinism check passes · confirmed findings fixed and
re-verified.
