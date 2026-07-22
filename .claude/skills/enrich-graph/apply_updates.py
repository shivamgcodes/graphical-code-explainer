"""Single-writer merge: apply agent-reported updates to graph.json.

Agents never touch the graph file — they return updates; the master collects
them into an updates JSON and THIS script (the only writer) merges + validates.

    python3 apply_updates.py graph.json updates.json [-o OUT] [--cache CACHE]

updates.json: a list of agent results, each
    { "node_updates": [ {"id", "description", "code_explanation"?} ],
      "edge_updates": [ {"id", "label"} ] }
plus optionally the build_units.py "cached_prefill" list as one more entry
    { "node_updates": [...], "edge_updates": [] }.

Validation: unknown ids are ERRORS (an agent hallucinated an id); empty prose
is rejected; duplicate updates for one id keep the FIRST and warn. With
--cache, freshly written node prose is stored keyed by sha256(source_code),
making the next run incremental.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("graph", type=Path)
    ap.add_argument("updates", type=Path)
    ap.add_argument("-o", "--output", type=Path, default=None)
    ap.add_argument("--cache", type=Path, default=None)
    args = ap.parse_args()

    g = json.loads(args.graph.read_text())
    nodes = {n["id"]: n for n in g["nodes"]}
    edges = {e["id"]: e for e in g["edges"]}
    batches = json.loads(args.updates.read_text())

    errors: list[str] = []
    warnings: list[str] = []
    seen_nodes: set[str] = set()
    seen_edges: set[str] = set()
    applied_n = applied_e = 0

    for batch in batches:
        for u in batch.get("node_updates", []):
            nid = u.get("id")
            if nid not in nodes:
                errors.append(f"unknown node id: {nid!r}")
                continue
            if nid in seen_nodes:
                warnings.append(f"duplicate node update ignored: {nid}")
                continue
            desc = (u.get("description") or "").strip()
            if not desc:
                errors.append(f"empty description for node: {nid}")
                continue
            seen_nodes.add(nid)
            nodes[nid]["description"] = desc
            ce = (u.get("code_explanation") or "").strip()
            if ce:
                nodes[nid]["code_explanation"] = ce
            applied_n += 1
        for u in batch.get("edge_updates", []):
            eid = u.get("id")
            if eid not in edges:
                errors.append(f"unknown edge id: {eid!r}")
                continue
            if eid in seen_edges:
                warnings.append(f"duplicate edge update ignored: {eid}")
                continue
            label = (u.get("label") or "").strip()
            if not label:
                errors.append(f"empty label for edge: {eid}")
                continue
            seen_edges.add(eid)
            edges[eid]["label"] = label
            applied_e += 1

    for w in warnings:
        print(f"WARN: {w}")
    if errors:
        for e in errors:
            print(f"ERROR: {e}", file=sys.stderr)
        print(f"{len(errors)} errors — nothing written.", file=sys.stderr)
        sys.exit(1)

    out = args.output or args.graph
    out.write_text(json.dumps(g, indent=2))

    if args.cache:
        cache = json.loads(args.cache.read_text()) if args.cache.exists() else {}
        for n in g["nodes"]:
            if n["description"]:
                h = hashlib.sha256(n["source_code"].encode()).hexdigest()
                entry = {"description": n["description"]}
                if n.get("code_explanation"):
                    entry["code_explanation"] = n["code_explanation"]
                cache[h] = entry
        args.cache.parent.mkdir(parents=True, exist_ok=True)
        args.cache.write_text(json.dumps(cache, indent=1))

    missing_n = [n["id"] for n in g["nodes"] if not n["description"]]
    missing_e = [e["id"] for e in g["edges"] if not e["label"]]
    print(f"{out}: applied {applied_n} node updates, {applied_e} edge labels")
    print(f"  still unenriched: {len(missing_n)} nodes, {len(missing_e)} edges")
    if missing_n[:5]:
        print(f"  e.g. nodes: {missing_n[:5]}")
    if missing_e[:5]:
        print(f"  e.g. edges: {missing_e[:5]}")


if __name__ == "__main__":
    main()
