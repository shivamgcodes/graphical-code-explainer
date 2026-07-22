"""Read a SCIP index (protobuf) into plain Python dicts.

Dependency-free wire-format parser. Field numbers from scip.proto (as bundled
with scip-python/scip-typescript). Extracted from scip-playground/decode_scip.py.
"""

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
        if wire == 0:
            val, pos = read_varint(buf, pos)
        elif wire == 1:
            val, pos = buf[pos : pos + 8], pos + 8
        elif wire == 2:
            ln, pos = read_varint(buf, pos)
            val, pos = buf[pos : pos + ln], pos + ln
        elif wire == 5:
            val, pos = buf[pos : pos + 4], pos + 4
        else:
            raise ValueError(f"unsupported wire type {wire} at byte {pos}")
        fields.setdefault(field, []).append(val)
    return fields


def packed_ints(raw_list: list) -> list[int]:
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


def _s(raw: bytes) -> str:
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


def _parse_occurrence(buf: bytes) -> dict:
    f = parse_message(buf)
    rng = packed_ints(f.get(1, []))
    if len(rng) == 3:  # [line, startChar, endChar] single-line shorthand
        rng = [rng[0], rng[1], rng[0], rng[2]]
    occ = {
        "range": rng,  # 0-based [startLine, startCol, endLine, endCol]
        "symbol": _s(f[2][0]) if 2 in f else "",
        "roles": role_names(f.get(3, [0])[0]),
    }
    if 7 in f:
        er = packed_ints(f[7])
        if len(er) == 3:
            er = [er[0], er[1], er[0], er[2]]
        occ["enclosing_range"] = er
    return occ


def _parse_relationship(buf: bytes) -> dict:
    f = parse_message(buf)
    rel = {"symbol": _s(f[1][0])}
    for num, name in [(2, "is_reference"), (3, "is_implementation"),
                      (4, "is_type_definition"), (5, "is_definition")]:
        if num in f and f[num][0]:
            rel[name] = True
    return rel


def _parse_symbol_info(buf: bytes) -> dict:
    f = parse_message(buf)
    info = {"symbol": _s(f[1][0])}
    if 3 in f:
        info["documentation"] = [_s(d) for d in f[3]]
    if 4 in f:
        info["relationships"] = [_parse_relationship(r) for r in f[4]]
    if 6 in f:
        info["display_name"] = _s(f[6][0])
    if 8 in f:
        info["enclosing_symbol"] = _s(f[8][0])
    return info


def _parse_document(buf: bytes) -> dict:
    f = parse_message(buf)
    return {
        "relative_path": _s(f[1][0]),
        "occurrences": sorted(
            (_parse_occurrence(o) for o in f.get(2, [])),
            key=lambda o: o["range"],
        ),
        "symbols": [_parse_symbol_info(x) for x in f.get(3, [])],
    }


def parse_index(path: Path) -> dict:
    buf = path.read_bytes()
    f = parse_message(buf)
    meta = parse_message(f[1][0]) if 1 in f else {}
    tool = parse_message(meta[2][0]) if 2 in meta else {}
    return {
        "metadata": {
            "tool": _s(tool[1][0]) if 1 in tool else "?",
            "tool_version": _s(tool[2][0]) if 2 in tool else "?",
            "project_root": _s(meta[3][0]) if 3 in meta else "?",
        },
        "documents": [_parse_document(d) for d in f.get(2, [])],
        "external_symbols": [_parse_symbol_info(x) for x in f.get(3, [])],
    }
