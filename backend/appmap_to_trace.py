"""Convert an AppMap recording (appmap-python JSON) into a per-run trace file.

The trace file is the recorded-execution-flow input for the frontend
(docs/ai-assist/execution-flow.md): a nested call tree whose steps are mapped
onto CodeGraph node ids. One file per run; the frontend merges runs into a
calling-context tree with per-run coverage.

Usage (from the repo root):
    python3 -m backend.appmap_to_trace <recording.appmap.json> \
        --graph <graph.json> --repo <datasetKey> --name <run-label> \
        [--command "<what was traced>"] [-o traces/<repo>/<name>.trace.json]

Notes on fidelity:
  - AppMap events carry the callee's DEFINITION line, not the caller's call
    site, so `callSiteLine` is absent here (the field stays optional in the
    format for a future tracer that records it).
  - Identical consecutive-or-not siblings under the same parent merge into one
    step with `count` (the xN loop collapse).
  - A call whose identity already appears in its ancestor chain is folded into
    a leaf step with `recursion: true` (its subtree is dropped; depth stats
    land in `count`).
"""
from __future__ import annotations

import argparse
import datetime
import json
import sys
from pathlib import Path
from typing import Any, Optional

MAX_DEPTH = 60  # hard cap; deeper subtrees fold into the parent's step count


def load_graph_ids(graph_path: Path) -> set[str]:
    graph = json.loads(graph_path.read_text())
    return {n["id"] for n in graph["nodes"]}


def map_node_id(defined_class: str, method_id: str, graph_ids: set[str]) -> Optional[str]:
    """Map AppMap's fully-qualified name onto a graph node id.

    Graph ids omit the top-level package (`toyrepo.shapes.circle.Circle.area`
    is `shapes.circle.Circle.area`), so try the full name, then progressively
    strip leading segments. Also try the bare class (a method recorded on a
    class the graph folds, e.g. nested defs) before giving up.
    """
    parts = f"{defined_class}.{method_id}".split(".")
    for start in range(0, min(3, len(parts) - 1)):
        cand = ".".join(parts[start:])
        if cand in graph_ids:
            return cand
    # __init__ etc. on a class the mapper didn't emit as a method: map to the class
    cls_parts = defined_class.split(".")
    for start in range(0, min(3, len(cls_parts))):
        cand = ".".join(cls_parts[start:])
        if cand in graph_ids:
            return cand
    return None


class Step:
    __slots__ = ("node_id", "label", "count", "recursion", "children", "order")

    def __init__(self, node_id: Optional[str], label: str, order: int):
        self.node_id = node_id
        self.label = label
        self.count = 0
        self.recursion = False
        self.children: dict[str, "Step"] = {}  # identity -> merged step
        self.order = order  # first-seen order among siblings

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {"nodeId": self.node_id, "label": self.label, "count": self.count}
        if self.recursion:
            out["recursion"] = True
        kids = sorted(self.children.values(), key=lambda s: s.order)
        out["children"] = [k.to_json() for k in kids]
        return out


def build_trace(events: list[dict[str, Any]], graph_ids: set[str]) -> list[dict[str, Any]]:
    """Fold the flat call/return event stream into merged per-thread trees."""
    roots: dict[str, Step] = {}
    root_order = 0
    # per-thread stack of (Step-or-None, identity). None = folded (recursion/depth).
    stacks: dict[int, list[tuple[Optional[Step], str]]] = {}

    for ev in events:
        tid = ev.get("thread_id", 0)
        stack = stacks.setdefault(tid, [])
        if ev["event"] == "call":
            if "defined_class" not in ev:  # sql/http events — out of scope
                stack.append((None, ""))
                continue
            if stack and stack[-1][0] is None:
                # inside a folded frame (recursion/depth-capped): drop the subtree
                stack.append((None, ""))
                continue
            defined, method = ev["defined_class"], ev["method_id"]
            node_id = map_node_id(defined, method, graph_ids)
            label = f"{defined.rsplit('.', 1)[-1]}.{method}()" if not ev.get("static") else f"{method}()"
            identity = node_id or f"{defined}.{method}"

            # find the nearest live ancestor to attach to
            parent = next((s for s, _ in reversed(stack) if s is not None), None)
            ancestors = [ident for s, ident in stack if s is not None]

            if identity in ancestors or len(stack) >= MAX_DEPTH:
                # recursion (or depth cap): fold into a leaf marker on the parent
                if parent is not None:
                    marker = parent.children.get(identity)
                    if marker is None:
                        marker = Step(node_id, label, len(parent.children))
                        parent.children[identity] = marker
                    marker.count += 1
                    marker.recursion = True
                stack.append((None, identity))
                continue

            if parent is None:
                step = roots.get(identity)
                if step is None:
                    step = Step(node_id, label, root_order)
                    root_order += 1
                    roots[identity] = step
            else:
                step = parent.children.get(identity)
                if step is None:
                    step = Step(node_id, label, len(parent.children))
                    parent.children[identity] = step
            step.count += 1
            stack.append((step, identity))
        elif ev["event"] == "return":
            if stack:
                stack.pop()

    return [r.to_json() for r in sorted(roots.values(), key=lambda s: s.order)]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("appmap", type=Path, help="AppMap recording (.appmap.json)")
    ap.add_argument("--graph", type=Path, required=True, help="CodeGraph json for node-id mapping")
    ap.add_argument("--repo", required=True, help="dataset key (traces/<repo>/)")
    ap.add_argument("--name", required=True, help="run label, e.g. 'tuning-on'")
    ap.add_argument("--command", default="", help="the command that was traced")
    ap.add_argument("-o", "--out", type=Path, default=None)
    args = ap.parse_args()

    recording = json.loads(args.appmap.read_text())
    graph_ids = load_graph_ids(args.graph)
    roots = build_trace(recording["events"], graph_ids)
    if not roots:
        sys.exit("no in-graph calls found in the recording — check appmap.yml packages / --graph")

    mapped = unmapped = 0

    def tally(steps: list[dict[str, Any]]) -> None:
        nonlocal mapped, unmapped
        for s in steps:
            if s["nodeId"]:
                mapped += 1
            else:
                unmapped += 1
            tally(s["children"])

    tally(roots)

    out = args.out or Path("traces") / args.repo / f"{args.name}.trace.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        json.dumps(
            {
                "version": 1,
                "repo": args.repo,
                "name": args.name,
                "command": args.command or recording.get("metadata", {}).get("name", ""),
                "recordedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                "roots": roots,
            },
            indent=1,
        )
    )
    print(f"wrote {out}  (steps: {mapped} mapped, {unmapped} out-of-graph)")


if __name__ == "__main__":
    main()
