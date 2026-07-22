"""Map a SCIP index to the frontend's CodeGraph JSON (see frontend/src/types/graph.ts).

Levels: 0 = packages (and root-level files), 1 = files, 2 = classes and
top-level functions, 3 = methods. Nested functions are folded into their
parent's source, never emitted as nodes.

Edges: `inherits` from symbol-card relationships (is_implementation);
`imports` / `instantiates` / `calls` from occurrences, attributed to the
innermost enclosing definition. Leaf edges carry call-site lines and a weight;
roll-ups aggregate them at every higher zoom level.

Usage:
    python3 -m backend.mapper scip-playground/index.scip \
        --src-root scip-playground --repo toyrepo -o graph.json
"""

from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path

from .scip_reader import parse_index

LOCAL = "local"


# ------------------------------------------------------------ symbol parsing


def split_symbol(symbol: str) -> tuple[str, str] | None:
    """Return (package_name, descriptor) for a global symbol, None for locals."""
    if symbol.startswith(f"{LOCAL} "):
        return None
    # "<scheme> <manager> <package> <version> <descriptor>"
    parts = symbol.split(" ", 4)
    if len(parts) != 5:
        return None
    return parts[2], parts[4]


def parse_descriptor(desc: str) -> list[tuple[str, str]] | None:
    """Descriptor -> [(name, kind)] chain, e.g.
    "`a.b`/C#m()." -> [("a.b","module"), ("C","class"), ("m","function")].
    Returns None for descriptors we don't turn into nodes (params, locals).
    """
    if desc.endswith(")") and "(" in desc.rsplit("/", 1)[-1] and not desc.endswith("()."):
        return None  # parameter descriptor like f().(x)
    m = re.match(r"^(?:`([^`]*)`|([^/`]*))/(.*)$", desc)
    if not m:
        return None
    module = m.group(1) if m.group(1) is not None else m.group(2)
    rest = m.group(3)
    chain: list[tuple[str, str]] = [(module, "module")]
    if rest in ("", "__init__:"):
        return chain
    pos = 0
    while pos < len(rest):
        nxt_hash = rest.find("#", pos)
        nxt_call = rest.find("().", pos)
        nxt_dot = rest.find(".", pos)
        # find the earliest terminator
        candidates = []
        if nxt_hash != -1:
            candidates.append((nxt_hash, "class", nxt_hash + 1))
        if nxt_call != -1 and (nxt_dot == -1 or nxt_call <= nxt_dot):
            candidates.append((nxt_call, "function", nxt_call + 3))
        elif nxt_dot != -1:
            candidates.append((nxt_dot, "term", nxt_dot + 1))
        if not candidates:
            return None
        end, kind, cont = min(candidates)
        name = rest[pos:end]
        if kind == "term":
            return None  # attributes/variables are not nodes
        chain.append((name, kind))
        pos = cont
    return chain


# ------------------------------------------------------------ the mapper


class Mapper:
    def __init__(self, index: dict, src_root: Path, repo: str):
        self.index = index
        self.src_root = src_root
        self.repo = repo
        self.project_pkg: str | None = None
        self.nodes: dict[str, dict] = {}
        self.node_symbols: dict[str, str] = {}  # scip symbol -> node id
        self.module_by_dotpath: dict[str, str] = {}  # full module path -> node id
        self.root_prefix = ""
        self.file_lines: dict[str, list[str]] = {}
        self.edges: dict[tuple, dict] = {}

    # -------------------------------------------------- pass 1: nodes

    def build_nodes(self) -> None:
        docs = self.index["documents"]
        # detect project package from any global symbol defined in a document
        for doc in docs:
            for sym in doc["symbols"]:
                sp = split_symbol(sym["symbol"])
                if sp:
                    self.project_pkg = sp[0]
                    break
            if self.project_pkg:
                break

        # find the root package (module whose path is shortest __init__.py)
        module_docs = {}  # dotted module path -> doc
        for doc in docs:
            chain = None
            for sym in doc["symbols"]:
                sp = split_symbol(sym["symbol"])
                if not sp:
                    continue
                c = parse_descriptor(sp[1])
                if c and len(c) == 1:
                    chain = c
                    break
            if chain:
                module_docs[chain[0][0]] = doc
        # Root package = shortest module path that is a dotted prefix of all
        # others — handles both "toyrepo" and nested roots like
        # "agents.novapilot" (when indexing a subpackage via --target-only).
        for r in sorted(module_docs, key=lambda p: (p.count("."), p)):
            if all(p == r or p.startswith(r + ".") for p in module_docs):
                self.root_prefix = r + "."
                break

        for dotted, doc in sorted(module_docs.items()):
            self._build_doc_nodes(dotted, doc)

        # children + levels
        for node in self.nodes.values():
            parent = node["parent"]
            if parent and parent in self.nodes:
                self.nodes[parent].setdefault("children", []).append(node["id"])
        for node in self.nodes.values():
            node.setdefault("children", [])
            node["children"].sort(key=lambda cid: self.nodes[cid]["source_line_start"])

    def _strip_root(self, dotted: str) -> str:
        if self.root_prefix and dotted.startswith(self.root_prefix):
            return dotted[len(self.root_prefix):]
        return dotted

    def _read_lines(self, rel_path: str) -> list[str]:
        if rel_path not in self.file_lines:
            p = self.src_root / rel_path
            self.file_lines[rel_path] = p.read_text().splitlines() if p.exists() else []
        return self.file_lines[rel_path]

    def _slice(self, rel_path: str, start_line: int, end_line: int) -> str:
        lines = self._read_lines(rel_path)
        return "\n".join(lines[start_line : end_line + 1])

    def _build_doc_nodes(self, dotted: str, doc: dict) -> None:
        rel_path = doc["relative_path"]
        is_pkg = rel_path.endswith("__init__.py")
        if self.root_prefix and dotted == self.root_prefix[:-1]:
            self.module_by_dotpath[dotted] = ""
            return
        mod_id = self._strip_root(dotted)
        if mod_id == "":  # the root package itself — not a node
            self.module_by_dotpath[dotted] = ""
            return
        cards = {s["symbol"]: s for s in doc["symbols"]}
        defs = [o for o in doc["occurrences"] if "Definition" in o["roles"]]

        parent_id = mod_id.rsplit(".", 1)[0] if "." in mod_id else None
        pkg_color = mod_id.split(".", 1)[0]
        lines = self._read_lines(rel_path)
        self.nodes[mod_id] = {
            "id": mod_id,
            "name": mod_id.rsplit(".", 1)[-1],
            "type": "package" if is_pkg else "module",
            "level": mod_id.count("."),
            "parent": parent_id,
            "package_color": pkg_color,
            "description": "",
            "source_file": rel_path,
            "source_line_start": 1,
            "source_line_end": max(len(lines), 1),
            "source_code": "\n".join(lines),
        }
        self.module_by_dotpath[dotted] = mod_id
        module_symbol = None
        for sym in cards:
            sp = split_symbol(sym)
            if sp:
                c = parse_descriptor(sp[1])
                if c and len(c) == 1:
                    module_symbol = sym
        if module_symbol:
            self.node_symbols[module_symbol] = mod_id

        for occ in defs:
            sp = split_symbol(occ["symbol"])
            if not sp:
                continue
            chain = parse_descriptor(sp[1])
            if not chain or len(chain) < 2:
                continue
            kinds = [k for _, k in chain[1:]]
            if "term" in kinds:
                continue
            if len(chain) > 3 or (len(chain) == 3 and kinds != ["class", "function"]):
                continue  # nested defs fold into their parent
            names = [n for n, _ in chain[1:]]
            node_id = ".".join(([mod_id] if mod_id else []) + names)
            parent = ".".join(([mod_id] if mod_id else []) + names[:-1]) or mod_id
            kind = kinds[-1]
            card = cards.get(occ["symbol"], {})
            er = occ.get("enclosing_range", occ["range"])
            sig = ""
            doc0 = (card.get("documentation") or [""])[0]
            if doc0.startswith("```"):
                sig = doc0.strip("`\n").split("\n", 1)[-1].strip()
            node = {
                "id": node_id,
                "name": names[-1],
                "type": "class" if kind == "class" else "function",
                "level": min(self.nodes[parent]["level"] + 1, 3) if parent in self.nodes else 2,
                "parent": parent,
                "package_color": pkg_color,
                "description": "",
                "source_file": rel_path,
                "source_line_start": er[0] + 1,
                "source_line_end": er[2] + 1,
                "source_code": self._slice(rel_path, er[0], er[2]),
            }
            if sig and kind == "function":
                node["signature"] = " ".join(sig.split())
            self.nodes[node_id] = node
            self.node_symbols[occ["symbol"]] = node_id

    # -------------------------------------------------- symbol -> node id

    def resolve_target(self, symbol: str) -> str | None:
        if symbol in self.node_symbols:
            return self.node_symbols[symbol]
        sp = split_symbol(symbol)
        if not sp:
            return None
        pkg, desc = sp
        chain = parse_descriptor(desc)
        if not chain:
            return None
        module = chain[0][0]
        # normalize scip-python's unqualified relative-import module symbols
        # ("formatter/__init__:") by unique suffix match against known modules
        mod_id = self.module_by_dotpath.get(module)
        if mod_id is None:
            cands = [v for k, v in self.module_by_dotpath.items()
                     if k == module or k.endswith("." + module)]
            if len(cands) != 1:
                return None  # external or ambiguous
            mod_id = cands[0]
        names = [n for n, k in chain[1:] if k != "term"]
        if len(names) != len(chain) - 1:
            return None
        node_id = ".".join(([mod_id] if mod_id else []) + names)
        return node_id if node_id in self.nodes or node_id == mod_id else None

    # -------------------------------------------------- pass 2: edges

    def build_edges(self) -> None:
        for doc in self.index["documents"]:
            self._doc_edges(doc)
        self._inherits_edges()
        self._rollup_edges()

    def _containers(self, doc: dict) -> list[tuple[list[int], str]]:
        """Innermost-first list of (enclosing_range, node_id) for this doc."""
        out = []
        for occ in doc["occurrences"]:
            if "Definition" not in occ["roles"] or "enclosing_range" not in occ:
                continue
            nid = self.node_symbols.get(occ["symbol"])
            if nid:
                out.append((occ["enclosing_range"], nid))
        # innermost = smallest span first
        out.sort(key=lambda t: (t[0][2] - t[0][0], t[0][3]))
        return out

    def _doc_edges(self, doc: dict) -> None:
        rel_path = doc["relative_path"]
        containers = self._containers(doc)
        mod_dotted = None
        for sym, nid in self.node_symbols.items():
            pass
        # module node for fallback attribution
        mod_id = None
        for occ in doc["occurrences"]:
            if "Definition" in occ["roles"]:
                nid = self.node_symbols.get(occ["symbol"])
                if nid and occ["range"][:2] == [0, 0]:
                    mod_id = nid
                    break
        if mod_id is None:
            return
        lines = self._read_lines(rel_path)

        # Clues for the inference pass below: every class this file references
        # (imports, annotations, constructions), and every call position the
        # type checker already resolved (so we never second-guess a proof).
        class_refs: set[str] = set()
        resolved_calls: set[tuple[int, str]] = set()

        for occ in doc["occurrences"]:
            if "Definition" in occ["roles"]:
                continue
            target = self.resolve_target(occ["symbol"])
            if target is None or target not in self.nodes:
                continue
            r = occ["range"]
            source = mod_id
            for er, nid in containers:
                if (er[0], er[1]) <= (r[0], r[1]) and (r[2], r[3]) <= (er[2], er[3]):
                    source = nid
                    break
            if source == target:
                continue
            t_type = self.nodes[target]["type"]
            s_node = self.nodes[source]
            line_text = lines[r[0]] if r[0] < len(lines) else ""
            after = line_text[r[3]:].lstrip() if r[2] == r[0] else ""
            is_import_stmt = re.match(r"^\s*(from|import)\b", line_text) is not None

            if t_type == "class":
                class_refs.add(target)
            elif t_type == "function":
                resolved_calls.add((r[0], self.nodes[target]["name"]))

            if s_node["type"] in ("module", "package") or is_import_stmt:
                # top-level / import-line references become file->file imports
                t_module = self._module_of(target)
                if t_module and t_module != source:
                    self._add_edge(source, t_module, "imports", r[0] + 1)
                continue
            if t_type == "class":
                if after.startswith("("):
                    self._add_edge(source, target, "instantiates", r[0] + 1)
                continue  # annotation/other class refs: candidacy only (see below)
            if t_type == "function":
                self._add_edge(source, target, "calls", r[0] + 1)
            elif t_type in ("module", "package"):
                t_module = self._module_of(target)
                if t_module and t_module != source:
                    self._add_edge(source, t_module, "imports", r[0] + 1)

        self._inferred_edges(mod_id, containers, lines, class_refs, resolved_calls)

    # Method-call sites the type checker went silent on (values typed Any, or
    # unions it refused to pick from) leave no occurrence at all — the call is
    # real but unprovable. This pass reconstructs it as detective work: if this
    # FILE references class C anywhere (import/annotation/construction) and a
    # function in it calls `.m(` where m is a method C defines, and no SCIP
    # occurrence resolved that site, emit calls edges marked INFERRED. Renderers
    # draw them dashed; lists tag them — deduction, never presented as proof.
    _CALLSITE_RE = re.compile(r"\.([A-Za-z_]\w*)\s*\(")
    # A site matching more methods than this is too ambiguous to guess at.
    _MAX_CANDIDATES = 4

    def _inferred_edges(
        self,
        mod_id: str,
        containers: list[tuple[list[int], str]],
        lines: list[str],
        class_refs: set[str],
        resolved_calls: set[tuple[int, str]],
    ) -> None:
        cand: dict[str, dict[str, str]] = {}  # class id -> {method name: method id}
        for cid in class_refs:
            c = self.nodes.get(cid)
            if not c:
                continue
            meths = {
                self.nodes[ch]["name"]: ch
                for ch in c["children"]
                if ch in self.nodes and self.nodes[ch]["type"] == "function"
            }
            if meths:
                cand[cid] = meths
        if not cand:
            return

        for i, line_text in enumerate(lines):
            if line_text.lstrip().startswith("#"):
                continue
            for m in self._CALLSITE_RE.finditer(line_text):
                name = m.group(1)
                if name.startswith("__") or (i, name) in resolved_calls:
                    continue
                hits = [meths[name] for meths in cand.values() if name in meths]
                if not hits or len(hits) > self._MAX_CANDIDATES:
                    continue
                source = mod_id
                for er, nid in containers:
                    if er[0] <= i <= er[2]:
                        source = nid
                        break
                for mid in hits:
                    if source == mid or (source, mid, "calls") in self.edges:
                        continue  # never dilute or duplicate a proven edge
                    self._add_edge(source, mid, "calls", i + 1, confidence="INFERRED")

    def _module_of(self, node_id: str) -> str | None:
        n = self.nodes.get(node_id)
        while n and n["type"] not in ("module", "package"):
            n = self.nodes.get(n["parent"])
        return n["id"] if n else None

    def _inherits_edges(self) -> None:
        for doc in self.index["documents"]:
            for sym in doc["symbols"]:
                src = self.node_symbols.get(sym["symbol"])
                if not src or self.nodes[src]["type"] != "class":
                    continue
                for rel in sym.get("relationships", []):
                    if not rel.get("is_implementation"):
                        continue
                    tgt = self.resolve_target(rel["symbol"])
                    if tgt and tgt in self.nodes and self.nodes[tgt]["type"] == "class":
                        self._add_edge(src, tgt, "inherits", None)

    def _add_edge(
        self,
        source: str,
        target: str,
        relation: str,
        line: int | None,
        confidence: str = "EXTRACTED",
    ) -> None:
        key = (source, target, relation)
        e = self.edges.get(key)
        if e is None:
            level = max(self.nodes[source]["level"], self.nodes[target]["level"])
            e = self.edges[key] = {
                "id": f"edge_{source}__{target}__{relation}",
                "source": source,
                "target": target,
                "relation": relation,
                "level": level,
                "label": "",
                "confidence": confidence,
                "weight": 0,
            }
        elif confidence == "EXTRACTED":
            e["confidence"] = "EXTRACTED"  # any proven site upgrades the edge
        e["weight"] += 1
        if line is not None:
            e.setdefault("call_sites", []).append(line)

    def _ancestor_at(self, node_id: str, level: int) -> str | None:
        n = self.nodes.get(node_id)
        while n and n["level"] > level:
            n = self.nodes.get(n["parent"])
        return n["id"] if n and n["level"] == level else None

    def _rollup_edges(self) -> None:
        leaf_edges = list(self.edges.values())
        for e in leaf_edges:
            for level in range(e["level"] - 1, -1, -1):
                src = self._ancestor_at(e["source"], level)
                tgt = self._ancestor_at(e["target"], level)
                if not src or not tgt or src == tgt:
                    continue
                key = (src, tgt, e["relation"], level)
                agg = self.edges.get(key)
                if agg is None:
                    agg = self.edges[key] = {
                        "id": f"edge_{src}__{tgt}__{e['relation']}__L{level}",
                        "source": src,
                        "target": tgt,
                        "relation": e["relation"],
                        "level": level,
                        "label": "",
                        "confidence": e["confidence"],
                        "weight": 0,
                    }
                elif e["confidence"] == "EXTRACTED":
                    agg["confidence"] = "EXTRACTED"  # solid once any leaf is proven
                agg["weight"] += e["weight"]

    # -------------------------------------------------- output

    def to_graph(self) -> dict:
        for e in self.edges.values():
            if "call_sites" in e:
                e["call_sites"].sort()
        return {
            "repo": self.repo,
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "nodes": sorted(self.nodes.values(), key=lambda n: (n["level"], n["id"])),
            "edges": sorted(self.edges.values(), key=lambda e: (e["level"], e["id"])),
        }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("index", type=Path)
    ap.add_argument("--src-root", type=Path, required=True)
    ap.add_argument("--repo", default="repo")
    ap.add_argument("-o", "--output", type=Path, default=Path("graph.json"))
    args = ap.parse_args()

    index = parse_index(args.index)
    m = Mapper(index, args.src_root, args.repo)
    m.build_nodes()
    m.build_edges()
    graph = m.to_graph()
    # Document paths are relative to the indexer's project root (with
    # --target-only, that SUBDIR — not the repo root). A wrong --src-root
    # fails silently: empty source_code and no instantiates edges.
    missing = [p for p in m.file_lines if not (args.src_root / p).exists()]
    if missing:
        raise SystemExit(
            f"ERROR: {len(missing)} indexed files not found under --src-root "
            f"{args.src_root} (e.g. {missing[0]!r}). Pass the directory the "
            f"indexer used as its project root (the --target-only path, if used)."
        )
    args.output.write_text(json.dumps(graph, indent=2))
    by_level = {}
    for n in graph["nodes"]:
        by_level[n["level"]] = by_level.get(n["level"], 0) + 1
    print(f"{args.output}: {len(graph['nodes'])} nodes {dict(sorted(by_level.items()))}, "
          f"{len(graph['edges'])} edges")


if __name__ == "__main__":
    main()
