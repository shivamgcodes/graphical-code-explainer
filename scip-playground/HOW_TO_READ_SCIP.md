# How to read scip-python output

Everything in this folder was generated like this:

```bash
npm install @sourcegraph/scip-python          # the indexer (Pyright in batch mode)
npx scip-python index . --project-name toyrepo --project-version 0.1.0 --output index.scip
python3 decode_scip.py index.scip --snapshot  # index.scip → index.json + snapshot/
```

- `toyrepo/` — deliberately tiny codebase: every edge type we care about, plus three known-hard cases
- `index.scip` — the raw protobuf index (17 KB for 9 files)
- `index.json` — the same thing decoded to JSON (via `decode_scip.py`, a dependency-free protobuf parser)
- `snapshot/` — every source file annotated line-by-line with what the index says about it. **Start here.**

Stats for this run: 9 documents, 146 occurrences, 50 symbols defined in the
project (of which 4 are `local N` function-locals), 9 external symbols.

---

## 1. The shape of an index

```
Index
├── metadata            tool name/version, project root
├── documents[]         one per source file
│   ├── relative_path
│   ├── occurrences[]   every symbol USE OR DEFINITION, with source range + role
│   └── symbols[]       one info record per symbol DEFINED in this file
│                       (docstring, signature, relationships)
└── external_symbols[]  info records for things referenced but defined
                        elsewhere (stdlib, pip packages)
```

Two complementary views of the same data:

- **`occurrences`** answer *"what is at line X col Y?"* — this is go-to-definition fuel.
- **`symbols` / `external_symbols`** answer *"tell me about symbol S"* — docs, signature, inheritance.

There is **no explicit edge list**. Edges are something *you derive*: every
non-`Definition` occurrence (role `ReadAccess` in this data) inside function
F's body that points at symbol G *is* an edge F → G. That derivation is
exactly what our backend will do.

## 2. Anatomy of a symbol string

The heart of SCIP: every symbol has a globally-unique, human-readable ID.

```
scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/build_report().(radius)
└────┬─────┘ └─┬──┘ └──┬──┘ └─┬─┘ └──────────┬──────────┘└─────┬──────┘└───┬───┘
   scheme    lang   package  ver      module path          descriptor   descriptor
   (indexer)        name                                   (function)   (parameter)
```

The descriptor suffixes are a mini-grammar — memorize these five:

| suffix | meaning | example |
|---|---|---|
| `` `a.b.c`/ `` | module (backticks quote dotted names) | `` `toyrepo.shapes.base`/ `` |
| `X#` | class | `Circle#` |
| `x().` | function / method | `build_report().`, `Shape#area().` |
| `x.` | variable / attribute / constant | `HANDLERS.`, `math/pi.` |
| `(x)` | parameter | `build_report().(radius)` |

Descriptors nest left-to-right: `` `toyrepo.shapes.circle`/Circle#area(). `` reads
as "the method `area` of class `Circle` in module `toyrepo.shapes.circle`" —
**the containment hierarchy is encoded in the ID itself**. Our 3-level
node hierarchy can be parsed straight out of symbol strings.

Special cases:

- `` `toyrepo.report.builder`/__init__: `` — the module *itself* (the `:` suffix).
  Every file's first line carries a `definition` occurrence of this — that's
  "this file defines this module".
- `local 0`, `local 1` — function-local variables. Deliberately *not* global:
  nobody outside the function can reference them. For our graph these are
  noise to skip (but they matter for dataflow *within* a function).
- External symbols use the same grammar with a different package:
  `scip-python python python-stdlib 3.11 builtins/print().` — cross-repo
  linking works because your repo's *reference* and the stdlib's *definition*
  spell the symbol identically.

## 3. Occurrences

```json
{ "range": [9, 14, 9, 20],
  "symbol": "scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#",
  "roles": ["ReadAccess"] }
```

(That's `builder.py` source line 10 in 1-based editor terms — the `Circle` in
`shapes = [Circle(radius), ...]`.)

- **`range`** = `[startLine, startCol, endLine, endCol]`, **0-based** (add 1 for
  editor line numbers). In the raw protobuf a same-line range is compressed
  to 3 elements `[line, startCol, endCol]`; the decoder re-expands it.
- **`roles`** is a bitmask. In this run **only two values occur**
  (census over all 146 occurrences: `Definition`=50, `ReadAccess`=96):
  - `Definition` — this occurrence *is* the definition
  - `ReadAccess` — everything else: uses, calls, *and import bindings*
  - The spec also defines `Import`, `WriteAccess`, and plain no-bits
    reference, but scip-python 0.6.6 emits none of them — notably, import
    statements arrive as `ReadAccess`, **not** `Import`. Don't build logic
    that waits for role bits this indexer never sets.

## 4. SymbolInformation — free lunch for the LLM step

Look up `build_report().` in `index.json`:

```json
{ "symbol": "... `toyrepo.report.builder`/build_report().",
  "documentation": [
    "```python\ndef build_report(\n  radius: float,\n  side: float\n) -> str:\n```",
    "EDGE: instantiates ..." ] }
```

Two things worth noticing:

1. `documentation[0]` is the **inferred signature** (Pyright reconstructed it,
   return type included) and `documentation[1]` is the **docstring**. Both of
   BACKEND.md's `signature` and raw-material-for-`description` fields, free.
2. `relationships` encodes **inheritance — at class AND method level**:

```json
{ "symbol": "... `toyrepo.shapes.circle`/Circle#",
  "relationships": [ { "symbol": "... `toyrepo.shapes.base`/Shape#",
                       "is_implementation": true } ] }
```

Circle→Shape is our `inherits` edge, handed over explicitly. Even better,
`Circle#area().` carries a relationship to `Shape#area().` — the index knows
*this method overrides that method*. That's how a smart tool could expand
dynamic dispatch ("a call to `Shape.area` may land in any of its
implementations").

## 5. Reading the snapshot files

Each line of `snapshot/**/*.py` is followed by comment lines, one per
occurrence, carets under the source range:

```
    shapes = [Circle(radius), Square(side)]
#   ^^^^^^ definition local 0
#             ^^^^^^ readaccess ... `toyrepo.shapes.circle`/Circle#
```

One rendering caveat: when a range starts at column 0, the leading `#`
occupies that column, so the marker is drawn as `<^^^…` — the `<` says
"this range really starts under the `#`". You'll see `#<^^^^^^^` under
`HANDLERS` in `snapshot/toyrepo/main.py`, and a bare `#<` under each file's
first line (the module-definition occurrence, whose range is `[0,0,0,0]`).

This is the fastest way to build intuition — read `snapshot/toyrepo/report/builder.py`
top to bottom once and the whole format clicks.

## 6. Mapping to our four edge types

Confirmed against this run, with real examples (source line numbers, 1-based):

| our edge | how to derive it | seen in toy repo |
|---|---|---|
| `imports` | `ReadAccess` occurrences on import-statement lines pointing at module symbols (`` ...`/__init__: ``) — this indexer does *not* set the `Import` role bit | `builder.py:1` → `toyrepo.shapes.circle` |
| `inherits` | `relationships.is_implementation` on class symbols | `Circle#` → `Shape#` |
| `instantiates` | Reference to a class symbol (`X#`) in a call position | `builder.py:10` → `Circle#` |
| `calls` | Reference to a function symbol (`x().`) inside another function's range | `builder.py:11` → `format_many().` |

To attribute an edge to its *containing function* (edge source), map the
occurrence's line into the enclosing definition's body. scip-python does
**not** emit the spec's `enclosing_symbol` field (0 hits in this index), but
every function/class `Definition` occurrence carries an **`enclosing_range`**
— the span of the whole body (e.g. `build_report`'s definition at `[6,4,6,16]`
carries `enclosing_range: [6,0,11,27]`). Map reference lines into those
ranges. This attribution step is the main piece of real work our backend
adds on top of the index.

## 7. The hard cases — what actually happened

This is why the toy repo has booby traps. All three behaved instructively:

**Dynamic dispatch** (`formatter.py:10`, `shape.area()`):
resolved to `` `toyrepo.shapes.base`/Shape#area(). `` — the *static* type's
method, not `Circle.area`/`Square.area` which run at runtime. Not wrong,
just static. Combined with the `is_implementation` relationships (§4) you
can expand it to the possible runtime targets. → mark such edges `EXTRACTED`
(to the base) or fan out as `INFERRED`.

**Higher-order call** (`main.py:11`, `factory(value).area()`):
`.area()` got **no occurrence at all** — the index is *silent*, not wrong.
`factory` is an untyped parameter, so Pyright can't type `factory(value)`,
so the `.area()` reference is unresolvable. Lesson: **missing occurrences
are the failure mode**, and nothing flags them. (A `local N` symbol or an
occurrence-free call site is your detector.)

**Dict dispatch** (`main.py:22`, `cls(value).area()`):
resolved to `Circle#area().` — surprisingly precise! `HANDLERS` maps only to
`Circle`, so Pyright inferred `type[Circle]` for the lookup. Type inference
wins when the dict is homogeneous; add a second shape class to `HANDLERS`
and watch this degrade (good exercise).

## 8. Gotchas we hit (so you don't)

1. **Crash: `version undefined`** — scip-python reads the project version
   from git `HEAD`; in a repo with no commits it crashes with
   `Cannot read properties of undefined (reading 'indexOf')`. Fix: pass
   `--project-version` explicitly (we also added a `pyproject.toml`).
2. **Relative-import naming quirk** — `from .formatter import format_many`
   produced the module symbol `formatter/__init__:` *without* the
   `toyrepo.report.` prefix (`builder.py:9-10` in the snapshot), while
   absolute imports get fully-qualified names. Normalize before keying
   anything on module symbols.
3. **Stdlib references point at a virtual `python-stdlib 3.11` package** —
   type stubs, not source on disk. For our graph these are boundary nodes
   (we show *that* `circle.py` uses `math.pow`, we don't index the stdlib).
4. The `scip` CLI binary (for `scip print`/`scip snapshot`) lives at
   `github.com/scip-code/scip` (the repo moved from `sourcegraph/scip`);
   `decode_scip.py` replicates the parts we need without it.

## 9. Try it yourself

```bash
cd scip-playground
# edit toyrepo/… , then:
npx scip-python index . --project-name toyrepo --project-version 0.1.0 --output index.scip
python3 decode_scip.py index.scip --snapshot
git diff --no-index /dev/null snapshot/toyrepo/main.py   # or just read it
```

Good experiments: add a second entry to `HANDLERS` (watch §7's dict dispatch
degrade); annotate `factory` with a type (watch the missing occurrence
appear); rename `Square.area` (watch the `is_implementation` relationship
vanish).
