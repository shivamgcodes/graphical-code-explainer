"""Decode a SCIP index (protobuf) into JSON and a human-readable snapshot.

Pure-Python protobuf wire-format parser — no dependencies. Field numbers
taken from the scip.proto schema bundled with scip-python.

Usage:
    python3 decode_scip.py index.scip            # writes index.json
    python3 decode_scip.py index.scip --snapshot # also writes snapshot/ dir
"""

import json
import sys
from pathlib import Path

# ---------------------------------------------------------------- wire format


def read_varint(buf: bytes, pos: int) -> tuple[int, int]:
    result = shift = 0
    while True:
        b = buf[pos]
        result |= (b & 0x7F) << shift
        pos += 1
        if not b & 0x80:
            return result, pos
        shift += 7


def parse_message(buf: bytes) -> dict[int, list]:
    """Parse one protobuf message into {field_number: [raw values]}."""
    fields: dict[int, list] = {}
    pos = 0
    while pos < len(buf):
        key, pos = read_varint(buf, pos)
        field, wire = key >> 3, key & 0x07
        if wire == 0:  # varint
            val, pos = read_varint(buf, pos)
        elif wire == 1:  # 64-bit
            val, pos = buf[pos : pos + 8], pos + 8
        elif wire == 2:  # length-delimited (string / message / packed)
            ln, pos = read_varint(buf, pos)
            val, pos = buf[pos : pos + ln], pos + ln
        elif wire == 5:  # 32-bit
            val, pos = buf[pos : pos + 4], pos + 4
        else:
            raise ValueError(f"unsupported wire type {wire} at byte {pos}")
        fields.setdefault(field, []).append(val)
    return fields


def packed_ints(raw_list: list) -> list[int]:
    """Decode packed repeated varints (or collect unpacked ones)."""
    out = []
    for raw in raw_list:
        if isinstance(raw, int):
            out.append(raw)
        else:
            pos = 0
            while pos < len(raw):
                v, pos = read_varint(raw, pos)
                out.append(v)
    return out


def s(raw: bytes) -> str:
    return raw.decode("utf-8")


# ---------------------------------------------------------------- scip schema

SYMBOL_ROLES = {
    1: "Definition",
    2: "Import",
    4: "WriteAccess",
    8: "ReadAccess",
    16: "Generated",
    32: "Test",
    64: "ForwardDefinition",
}


def role_names(mask: int) -> list[str]:
    return [name for bit, name in SYMBOL_ROLES.items() if mask & bit] or ["Reference"]


def parse_occurrence(buf: bytes) -> dict:
    f = parse_message(buf)
    rng = packed_ints(f.get(1, []))
    if len(rng) == 3:  # [line, startChar, endChar] — single-line shorthand
        rng = [rng[0], rng[1], rng[0], rng[2]]
    roles = f.get(3, [0])[0]
    occ = {
        "range": rng,  # 0-based [startLine, startCol, endLine, endCol]
        "symbol": s(f[2][0]) if 2 in f else "",
        "roles": role_names(roles),
    }
    if 7 in f:
        occ["enclosing_range"] = packed_ints(f[7])
    return occ


def parse_relationship(buf: bytes) -> dict:
    f = parse_message(buf)
    rel = {"symbol": s(f[1][0])}
    for num, name in [(2, "is_reference"), (3, "is_implementation"),
                      (4, "is_type_definition"), (5, "is_definition")]:
        if num in f and f[num][0]:
            rel[name] = True
    return rel


def parse_symbol_info(buf: bytes) -> dict:
    f = parse_message(buf)
    info = {"symbol": s(f[1][0])}
    if 3 in f:
        info["documentation"] = [s(d) for d in f[3]]
    if 4 in f:
        info["relationships"] = [parse_relationship(r) for r in f[4]]
    if 6 in f:
        info["display_name"] = s(f[6][0])
    if 8 in f:
        info["enclosing_symbol"] = s(f[8][0])
    return info


def parse_document(buf: bytes) -> dict:
    f = parse_message(buf)
    return {
        "relative_path": s(f[1][0]),
        "occurrences": sorted(
            (parse_occurrence(o) for o in f.get(2, [])),
            key=lambda o: o["range"],
        ),
        "symbols": [parse_symbol_info(x) for x in f.get(3, [])],
    }


def parse_index(buf: bytes) -> dict:
    f = parse_message(buf)
    meta = parse_message(f[1][0]) if 1 in f else {}
    tool = parse_message(meta[2][0]) if 2 in meta else {}
    return {
        "metadata": {
            "tool": s(tool[1][0]) if 1 in tool else "?",
            "tool_version": s(tool[2][0]) if 2 in tool else "?",
            "project_root": s(meta[3][0]) if 3 in meta else "?",
        },
        "documents": [parse_document(d) for d in f.get(2, [])],
        "external_symbols": [parse_symbol_info(x) for x in f.get(3, [])],
    }


# ---------------------------------------------------------------- snapshot


def write_snapshot(index: dict, src_root: Path, out_dir: Path) -> None:
    """Annotate each source file scip-snapshot style: a comment line under
    each source line marking every occurrence with carets, role, symbol."""
    for doc in index["documents"]:
        src_path = src_root / doc["relative_path"]
        if not src_path.exists():
            continue
        lines = src_path.read_text().splitlines()
        by_line: dict[int, list] = {}
        for occ in doc["occurrences"]:
            by_line.setdefault(occ["range"][0], []).append(occ)
        out = []
        for i, line in enumerate(lines):
            out.append(line)
            for occ in by_line.get(i, []):
                start, end = occ["range"][1], occ["range"][3]
                width = max(end - start, 1)
                if start == 0:
                    # the leading '#' occupies column 0; '<' marks a range
                    # that actually starts at that column
                    marker = "<" + "^" * (width - 1)
                else:
                    marker = " " * (start - 1) + "^" * width
                role = ",".join(occ["roles"]).lower()
                out.append(f"#{marker} {role} {occ['symbol']}")
        dest = out_dir / doc["relative_path"]
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text("\n".join(out) + "\n")


# ---------------------------------------------------------------- main

if __name__ == "__main__":
    scip_file = Path(sys.argv[1] if len(sys.argv) > 1 else "index.scip")
    index = parse_index(scip_file.read_bytes())

    out = scip_file.with_suffix(".json")
    out.write_text(json.dumps(index, indent=2))
    n_occ = sum(len(d["occurrences"]) for d in index["documents"])
    n_sym = sum(len(d["symbols"]) for d in index["documents"])
    print(f"{scip_file} -> {out}")
    print(f"  tool: {index['metadata']['tool']} {index['metadata']['tool_version']}")
    n_local = sum(
        1 for d in index["documents"] for o in d["occurrences"]
        if o["symbol"].startswith("local ") and "Definition" in o["roles"]
    )
    print(f"  documents: {len(index['documents'])}, occurrences: {n_occ}, "
          f"symbols defined here: {n_sym} (of which {n_local} function-local), "
          f"external symbols: {len(index['external_symbols'])}")

    if "--snapshot" in sys.argv:
        snap = scip_file.parent / "snapshot"
        write_snapshot(index, scip_file.parent, snap)
        print(f"  snapshot written to {snap}/")
