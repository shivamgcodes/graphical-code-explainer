# Backend Specification

## What the backend produces

The backend's job is to take a Python repo and produce a single enriched JSON file that the frontend can load and display at any zoom level, without further processing.

Everything the frontend needs — structure, descriptions, edge labels, source code — is in this file.

## The graph data model

### Node

Every node in the graph, at any level, has the same shape:

```json
{
  "id": "auth.handlers.authenticate_user",
  "name": "authenticate_user",
  "type": "function",
  "level": 2,
  "parent": "auth.handlers",
  "package_color": "auth",
  "description": "Validates credentials against the database. Returns a signed JWT on success, raises AuthenticationError on failure.",
  "code_explanation": "Fetches the user record by username, then delegates hash comparison to verify_password. On a match it builds the JWT claims dict (user id, expiry from settings.TOKEN_TTL) and signs it with the app secret. Failures never reveal which of username/password was wrong — both paths raise the same AuthenticationError.",
  "source_file": "auth/handlers.py",
  "source_line_start": 42,
  "source_line_end": 61,
  "source_code": "def authenticate_user(username: str, password: str) -> str:\n    ...",
  "signature": "authenticate_user(username: str, password: str) -> str",
  "children": ["auth.handlers.authenticate_user.fetch_user", "..."]
}
```

Fields:
- `id` — globally unique, dot-separated path from package to symbol
- `name` — just the symbol name, for display
- `type` — one of `package`, `module`, `class`, `function`
- `level` — 0 = system, 1 = module, 2 = function
- `parent` — id of the containing node one level up
- `package_color` — top-level package name (used for consistent color assignment)
- `description` — LLM-generated, 1–3 sentences: what it does and why it exists
- `code_explanation` — LLM-generated walkthrough of *how* the implementation works, one or more paragraphs (blank-line separated). Functions/methods primarily; optional for structural nodes. Shown in the source side panel as "How it works"
- `source_file`, `source_line_start`, `source_line_end` — where in the repo
- `source_code` — full source text of the symbol
- `signature` — for functions and methods only
- `children` — list of child node ids (empty for leaf nodes)

### Edge

```json
{
  "id": "edge_auth.handlers.authenticate_user__auth.db.fetch_user",
  "source": "auth.handlers.authenticate_user",
  "target": "auth.db.fetch_user",
  "relation": "calls",
  "level": 2,
  "label": "passes the username to retrieve the full user record before credential verification",
  "confidence": "EXTRACTED"
}
```

Fields:
- `source`, `target` — node ids
- `relation` — one of `calls`, `imports`, `instantiates`, `inherits`
- `level` — which zoom level this edge belongs to
- `label` — LLM-generated, one sentence on why this connection exists and what is significant about what passes
- `confidence` — `EXTRACTED` (from static analysis, certain) or `INFERRED` (LLM-deduced, may be imprecise)

### Top-level graph file

```json
{
  "repo": "my-project",
  "generated_at": "2026-05-22T10:00:00Z",
  "nodes": [ ... ],
  "edges": [ ... ]
}
```

The frontend indexes nodes by id and by level. No other structure needed.

## What the backend does, step by step

### Step 1 — Parse the repo (no LLM)
Walk the repo using Python's `ast` module. Collect every package, module, class, and function. Record name, file path, line numbers, and source text for each. Collect all call relationships and import relationships between them.

This step is purely mechanical. Fast, deterministic, no API calls.

### Step 2 — Build the structural hierarchy (no LLM)
Organize nodes into the three-level hierarchy using the repo's folder structure:
- Level 0 nodes = top-level packages (folders directly under `src/` or the repo root)
- Level 1 nodes = modules (`.py` files) and classes within each package
- Level 2 nodes = functions and methods

Assign parent/child relationships. Assign package color based on top-level package.

### Step 3 — Generate LLM descriptions for nodes (LLM)
For each node, send the source code to the LLM and ask for a 1–3 sentence description of what it does and why it exists. For function/method nodes, the same call also produces `code_explanation` — a walkthrough of how the implementation works (one prompt, two outputs; no second API call). Cache by content hash — if the source hasn't changed, skip the LLM call.

Do this bottom-up: functions first, then modules (the LLM can be given its functions' descriptions as context), then packages (given module descriptions as context).

### Step 4 — Generate LLM labels for edges (LLM)
For each edge, send the source and target function source code to the LLM and ask: "In one sentence, why does A call B, and what is significant about what it passes?" Cache by content hash of both source and target.

This is the most expensive step in terms of LLM calls. Batch where possible.

### Step 5 — Assemble and write the JSON
Combine everything into the final graph JSON. Write to `graphify-out/graph.json` (or a configurable output path).

## Caching

All LLM outputs are cached in `graphify-out/cache/` keyed by SHA256 of the input source. A rebuild only re-calls the LLM for nodes/edges whose source code has changed. A full rebuild from a warm cache should be near-instant.

## What the backend does NOT do

- It does not run the code
- It does not track runtime behavior
- It does not produce HTML or serve a web app (that is the frontend's job)
- It does not do real dataflow analysis
- It does not need a database
