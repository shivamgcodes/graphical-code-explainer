"""Split an unenriched graph.json into agent-sized work units with context.

Each unit is self-contained: an enrichment agent needs ONLY its unit entry
(sources, signatures, caller/callee context, edges to label) — never the repo.

    python3 build_units.py graph.json -o units.json [--cache CACHE]

Unit kinds:
  class      — one class node + all its methods (1 agent per class)
  functions  — up to 3 top-level functions of one file (2-3 agents per file)
  module     — phase 2: a file/module node (gets children's fresh descriptions)
  package    — phase 2: a package node

Phase 1 units are independent (run in parallel). Phase 2 units need phase-1
results (child descriptions), which the master injects before launching them.

A cache file (sha256(source_code) -> {description, code_explanation}) makes
re-runs incremental: cached nodes are pre-filled and excluded from units.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

MAX_CONTEXT_SOURCE_LINES = 80
FUNCS_PER_UNIT = 3


def node_hash(n: dict) -> str:
    return hashlib.sha256(n["source_code"].encode()).hexdigest()


def trim(src: str, limit: int = MAX_CONTEXT_SOURCE_LINES) -> str:
    lines = src.splitlines()
    if len(lines) <= limit:
        return src
    return "\n".join(lines[:limit]) + f"\n# ... ({len(lines) - limit} more lines)"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("graph", type=Path)
    ap.add_argument("-o", "--output", type=Path, default=Path("units.json"))
    ap.add_argument("--cache", type=Path, default=None)
    args = ap.parse_args()

    g = json.loads(args.graph.read_text())
    nodes = {n["id"]: n for n in g["nodes"]}
    cache = json.loads(args.cache.read_text()) if args.cache and args.cache.exists() else {}

    # Pre-fill from cache; those nodes need no agent.
    cached_ids = set()
    for n in g["nodes"]:
        hit = cache.get(node_hash(n))
        if hit and not n["description"]:
            cached_ids.add(n["id"])

    def needs(n: dict) -> bool:
        return not n["description"] and n["id"] not in cached_ids

    # Leaf-level (deepest) edges get labels from agents; roll-ups are labeled
    # by their source's module/package unit in phase 2 (aggregate meaning).
    out_edges: dict[str, list[dict]] = {}
    in_edges: dict[str, list[dict]] = {}
    for e in g["edges"]:
        out_edges.setdefault(e["source"], []).append(e)
        in_edges.setdefault(e["target"], []).append(e)

    def neighbor_ctx(nid: str) -> dict:
        """What an agent should know about a node it does NOT own."""
        n = nodes[nid]
        return {
            "id": n["id"],
            "type": n["type"],
            "signature": n.get("signature", ""),
            "description": n["description"],  # may be "" pre-phase-2
            "source_code": trim(n["source_code"]),
        }

    def node_job(n: dict) -> dict:
        callees = sorted({e["target"] for e in out_edges.get(n["id"], []) if e["target"] in nodes})
        callers = sorted({e["source"] for e in in_edges.get(n["id"], []) if e["source"] in nodes})
        return {
            "id": n["id"],
            "type": n["type"],
            "name": n["name"],
            "signature": n.get("signature", ""),
            "source_file": n["source_file"],
            "source_code": n["source_code"],
            "wants_code_explanation": n["type"] == "function",
            "callees": [neighbor_ctx(c) for c in callees],
            "callers": [neighbor_ctx(c) for c in callers],
        }

    def edge_job(e: dict) -> dict:
        return {
            "id": e["id"],
            "relation": e["relation"],
            "source": e["source"],
            "target": e["target"],
            "call_sites": e.get("call_sites", []),
            "weight": e.get("weight", 1),
            "source_ctx": neighbor_ctx(e["source"]) if e["source"] in nodes else None,
            "target_ctx": neighbor_ctx(e["target"]) if e["target"] in nodes else None,
        }

    def owned_edges(unit_node_ids: set[str]) -> list[dict]:
        return [
            edge_job(e)
            for nid in unit_node_ids
            for e in out_edges.get(nid, [])
            if not e["label"]
        ]

    phase1: list[dict] = []
    phase2: list[dict] = []

    for n in g["nodes"]:
        if n["type"] == "class":
            methods = [nodes[c] for c in n["children"] if c in nodes]
            unit_ids = {n["id"], *[m["id"] for m in methods]}
            jobs = [node_job(x) for x in [n, *methods] if needs(x)]
            edges = owned_edges(unit_ids)
            if jobs or edges:
                phase1.append({"kind": "class", "label": n["id"], "nodes": jobs, "edges": edges})
        elif n["type"] in ("module", "package"):
            kind = n["type"]
            unit = {"kind": kind, "label": n["id"], "nodes": [node_job(n)] if needs(n) else [],
                    "edges": owned_edges({n["id"]}),
                    "child_ids": n["children"]}
            if unit["nodes"] or unit["edges"]:
                phase2.append(unit)
            # top-level functions of this file → chunked phase-1 units
            funcs = [nodes[c] for c in n["children"]
                     if c in nodes and nodes[c]["type"] == "function"]
            todo = [f for f in funcs if needs(f) or owned_edges({f["id"]})]
            for i in range(0, len(todo), FUNCS_PER_UNIT):
                chunk = todo[i : i + FUNCS_PER_UNIT]
                jobs = [node_job(f) for f in chunk if needs(f)]
                edges = owned_edges({f["id"] for f in chunk})
                if jobs or edges:
                    phase1.append({"kind": "functions", "label": f"{n['id']}[{i // FUNCS_PER_UNIT}]",
                                   "nodes": jobs, "edges": edges})

    # packages after modules within phase 2 (their children are modules)
    phase2.sort(key=lambda u: 0 if u["kind"] == "module" else 1)

    prefill = [
        {"id": n["id"], **cache[node_hash(n)]}
        for n in g["nodes"] if n["id"] in cached_ids
    ]
    result = {"phase1": phase1, "phase2": phase2, "cached_prefill": prefill}
    args.output.write_text(json.dumps(result, indent=1))
    print(f"{args.output}: phase1={len(phase1)} units, phase2={len(phase2)} units, "
          f"cache prefill={len(prefill)} nodes")
    print(f"  nodes needing prose: {sum(len(u['nodes']) for u in phase1 + phase2)}, "
          f"edges needing labels: {sum(len(u['edges']) for u in phase1 + phase2)}")


if __name__ == "__main__":
    main()
