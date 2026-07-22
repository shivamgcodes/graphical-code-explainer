---
name: enrich-graph
description: Enrich an unenriched graph.json (empty description/code_explanation/label fields) by fanning out explanation subagents — one per class, 2-3 per file — that REPORT structured updates back to the master session, which is the single writer. Use when the user asks to enrich a graph, run the explainer, fill in descriptions/labels, or "explain the graph". Works on any CodeGraph JSON produced by backend/mapper.py.
---

# Enrich a CodeGraph with LLM explanations

You are the **master agent** and the **only writer** of the graph file.
Subagents read context and return typed updates; they NEVER edit any file.
All mechanical work is done by two scripts in this skill's directory —
do not re-implement their logic inline.

## Inputs

- `GRAPH` — path to the graph.json to enrich (ask if not given; the default
  artifact lives wherever `backend/mapper.py` wrote it).
- Optional: output path (default: in-place), cache path (default:
  `graphify-out/enrich-cache.json` next to the repo root).

## Procedure

### 1. Split into work units

```bash
python3 <skill-dir>/build_units.py GRAPH -o <scratchpad>/units.json --cache graphify-out/enrich-cache.json
```

This emits `units.json` with:
- `phase1` — independent units: one per **class** (class node + its methods),
  and chunks of ≤3 **top-level functions** per file. Each unit is fully
  self-contained: every node's full source, signature, and its callers'/
  callees' signatures + trimmed sources (derived from the graph's edges — the
  "calls"/"called by" context). Agents need NO repo access.
- `phase2` — **module** and **package** units. These want their children's
  descriptions, which only exist after phase 1 is applied.
- `cached_prefill` — nodes already explained in a previous run (content-hash
  cache hit). Include this as one extra batch in the updates file; no agent
  needed.

Read the printed stats. If 0 units, the graph is already enriched — stop.

### 2. Phase 1 — fan out explanation agents (Workflow tool)

Launch ONE Workflow that runs one agent per phase-1 unit in parallel.
Template (adapt paths; keep the schema and rules verbatim):

```js
export const meta = {
  name: 'enrich-phase1',
  description: 'Explain classes and top-level functions',
  phases: [{ title: 'Explain' }],
}
const UNITS = '<scratchpad>/units.json'
const SCHEMA = {
  type: 'object',
  properties: {
    node_updates: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, description: { type: 'string' },
      code_explanation: { type: 'string' } }, required: ['id', 'description'] } },
    edge_updates: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, label: { type: 'string' } },
      required: ['id', 'label'] } },
  },
  required: ['node_updates', 'edge_updates'],
}
const RULES = `You are explaining code for an engineer new to this codebase.
Read ${UNITS} and find YOUR unit (phase1[INDEX]). For EVERY entry in your
unit's "nodes" return a node_update; for EVERY entry in "edges" return an
edge_update. Use the provided callers/callees context to say WHY things exist,
not just what they do. Rules:
- description: 1-3 sentences — what it does and why it exists. No hedging,
  no "this function appears to". Plain confident prose.
- code_explanation: ONLY when wants_code_explanation is true — a short
  walkthrough of HOW the implementation works, 1-3 paragraphs separated by
  blank lines (it renders as "How it works" next to the source).
- edge label: ONE sentence: why does source connect to target, and what is
  significant about what passes between them. Use call_sites/weight and both
  endpoints' source. Never restate the relation ("A calls B") — explain it.
- Copy ids EXACTLY from the unit. Do not invent ids. Do not skip entries.`

phase('Explain')
const n = args.count
const results = await parallel(Array.from({ length: n }, (_, i) => () =>
  agent(RULES.replace('INDEX', String(i)), { label: `explain:${i}`, schema: SCHEMA })))
return results.filter(Boolean)
```

Pass `args: { count: <number of phase1 units> }`. Ultracode note: this IS the
"tonne of subagents" — unit count scales with the repo; the concurrency cap
queues them safely.

### 3. Apply phase 1 (single writer — you)

Write the workflow's returned array, plus the `cached_prefill` batch
(`{"node_updates": <prefill>, "edge_updates": []}`), to
`<scratchpad>/updates1.json`, then:

```bash
python3 <skill-dir>/apply_updates.py GRAPH <scratchpad>/updates1.json --cache graphify-out/enrich-cache.json
```

The script REFUSES to write on any unknown id or empty prose — if it errors,
inspect which agent produced the bad batch, re-run just that unit, and retry.
Never hand-edit around a validation error.

### 4. Phase 2 — modules & packages (bottom-up)

Re-run `build_units.py` (phase 1 prose is now IN the graph, so module/package
units pick up children's fresh descriptions in their context, and completed
work drops out). Launch a second Workflow over the new `phase2` units —
same schema and rules, agents read `phase2[INDEX]`; add to RULES: "Your unit
includes child_ids — their descriptions are in your context; synthesize the
PARENT's description from what its children collectively do. Roll-up edges
(ids ending __L0/__L1) summarize many underlying references — label the
aggregate relationship." Modules are sorted before packages in the file, but
all phase-2 units can run in one parallel batch: package units read child
MODULE descriptions, which phase 1... does NOT produce. So run phase 2 in two
waves when packages exist: modules first, apply, re-run build_units, then
packages. Apply each wave with apply_updates.py.

### 5. Verify

- `apply_updates.py` must report **0 still-unenriched** nodes and edges.
- Spot-read 3 nodes and 3 edge labels from the graph (one class, one method,
  one package; one calls edge, one inherits, one roll-up). Check: confident
  tone, no id echoes, labels explain WHY not just THAT.
- If the graph feeds the frontend, reload it and eyeball one drilled view
  (per the ui-verify skill if substantial).

## Invariants (do not violate)

1. **Single writer**: only `apply_updates.py`, run by you, ever writes the
   graph or the cache. Subagents return data.
2. **Bottom-up**: functions/classes → modules → packages. Parents summarize
   children's prose, never raw guesses.
3. **Idempotent**: re-running the whole skill on a half-enriched graph is
   safe — `build_units.py` only emits what's still empty, and the cache
   pre-fills unchanged nodes across mapper re-runs.
4. **No repo access needed**: units carry all context. If an agent claims it
   needs to read source files, its unit context was built wrong — fix
   `build_units.py`, don't grant repo access.
