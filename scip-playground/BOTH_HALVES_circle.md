# One file, both halves: `circle.py` through the index's eyes

A SCIP index stores TWO kinds of records about your code. This document shows
both, for one small real file, using real data from `index.json`. Self-contained —
no prior reading needed.

---

## 0. Vocabulary

| term | meaning |
|---|---|
| **symbol** | one *thing* in the code: a class, method, attribute, parameter, module. Identified by a globally-unique string ID. |
| **symbol ID** | that string, e.g. `` `toyrepo.shapes.circle`/Circle#area(). `` — readable, and the containment chain (module → class → method) is spelled inside it. Suffix tells the kind: `#` class, `().` function/method, `.` variable/attribute, `(x)` parameter, `/__init__:` module itself. |
| **occurrence** | "symbol S appears at line L, columns C1–C2, in role R." One record per appearance. This is **Half 1** — the *positional* half. |
| **role** | what kind of appearance: `definition` (this spot IS the symbol's definition) or `readaccess` (this spot *uses* the symbol). |
| **symbol card** (SymbolInformation) | "everything the index knows *about* symbol S, position-free": its signature, its docstring, its relationships. One card per symbol defined in the file. This is **Half 2** — the *relational* half. |
| **relationship** | an entry on a symbol card linking it to another symbol, e.g. `is_implementation: true` = "this symbol implements/overrides/inherits that one." |
| **the join** | the two halves share nothing except the symbol ID string. To connect them, you match IDs. |

The mental model: **Half 1 is a map of WHERE things happen. Half 2 is an
encyclopedia of WHAT things are. The symbol ID is the shared key between them.**

---

## 1. The source (10 lines, what a human sees)

```python
import math

from .base import Shape

class Circle(Shape):
    name = "circle"

    def __init__(self, radius: float) -> None:
        self.radius = radius

    def area(self) -> float:
        return math.pi * math.pow(self.radius, 2)
```

---

## 2. Half 1 — occurrences (WHERE): the positional record

Every place a symbol appears, with exact character ranges. Shown here as
annotations under each line (this is what `snapshot/` renders); in `index.json`
each annotation is one object in `documents[].occurrences`:

```python
import math
#      ^^^^ readaccess   math/__init__:                     ← uses the math module
from .base import Shape
#                 ^^^^^ readaccess   `toyrepo.shapes.base`/Shape#   ← uses a class from ANOTHER file
class Circle(Shape):
#     ^^^^^^ definition  `toyrepo.shapes.circle`/Circle#    ← IS the definition of Circle
#            ^^^^^ readaccess  `toyrepo.shapes.base`/Shape#  ← note: just a "use", nothing says inherit!
    def area(self) -> float:
#       ^^^^ definition  `toyrepo.shapes.circle`/Circle#area().
        return math.pi * math.pow(self.radius, 2)
#                   ^^ readaccess  python-stdlib math/pi.pi.
#                             ^^^ readaccess  python-stdlib math/pow().
#                                      ^^^^^^ readaccess  `toyrepo.shapes.circle`/Circle#radius.
#                                              ↑ resolved to the attribute defined in __init__ — cross-scope!
```

The raw JSON shape of ONE of those lines (the `Circle` definition):

```json
{ "range": [4, 6, 4, 12],        ← 0-based [startLine, startCol, endLine, endCol]
  "symbol": "scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#",
  "roles": ["Definition"] }
```

What Half 1 can answer: *"what is at this position?"*, *"where is X defined?"*,
*"list every place X is used."*
What Half 1 canNOT answer: *"what does Circle extend?"* — look at the
`class Circle(Shape):` line above: `Shape` is recorded as a plain `readaccess`,
indistinguishable from `print(Shape)`. The MEANING of that use lives in Half 2.

---

## 3. Half 2 — symbol cards (WHAT): the relational record

One card per symbol defined in this file — 9 cards for circle.py. Below are the
three interesting ones, **verbatim from index.json** (prefix
`scip-python python toyrepo 0.1.0` trimmed for width):

### Card: the class

```json
{ "symbol": "`toyrepo.shapes.circle`/Circle#",
  "documentation": [
    "```python\nclass Circle(Shape):\n```",          ← inferred signature
    "EDGE: inherits (Circle -> Shape). ..."          ← the docstring, verbatim
  ],
  "relationships": [
    { "symbol": "`toyrepo.shapes.base`/Shape#",
      "is_implementation": true }                    ← THE INHERITANCE FACT
  ] }
```

### Card: the overriding method — relationships exist at METHOD level too

```json
{ "symbol": "`toyrepo.shapes.circle`/Circle#area().",
  "documentation": [ "```python\ndef area(\n  self\n) -> float:\n```" ],
  "relationships": [
    { "symbol": "`toyrepo.shapes.base`/Shape#area().",
      "is_implementation": true }                    ← "this OVERRIDES Shape.area"
  ] }
```

### Card: an attribute — even `self.radius` has a card, with an INFERRED type

```json
{ "symbol": "`toyrepo.shapes.circle`/Circle#radius.",
  "documentation": [ "```python\n(variable) radius: float\n```" ] }
```

(The remaining cards: the module, `name.` typed as `builtins.str` — inferred
from `"circle"`, no annotation in source! — `__init__().`, and parameter cards
with no documentation.)

What Half 2 can answer: *"what is Circle?"*, *"what does it extend?"*, *"what's
its signature/docstring?"*, *"who overrides Shape.area?"* (scan all cards'
relationships backwards).
What Half 2 canNOT answer: *"where?"* — no card contains a single line number.

---

## 4. The join — one fact, both halves, worked example

The source fact: **"Circle inherits Shape" (line 5).** The index stores it twice,
differently, and neither copy alone is complete:

```
HALF 1 (occurrence)                          HALF 2 (relationship)
"`...base`/Shape# is readaccessed            "`...circle`/Circle# is_implementation
 at line 4, cols 13–18"                       of `...base`/Shape#"
        │                                            │
        │  has the WHERE, not the meaning            │  has the MEANING, not the where
        └────────────┬───────────────────────────────┘
                     │ join on the shared symbol ID string
                     ▼
   our graph edge:  { source: "Circle", target: "Shape", relation: "inherits",
                      source_anchor: "circle.py line 5" }   ← clickable AND labeled
```

Recipe for our backend, in plain words:
1. **Nodes** ← Half 2 cards (one node per class/function/module card; id, kind
   from the suffix, hierarchy parsed out of the ID, signature + docstring from
   `documentation`).
2. **`inherits` edges** ← Half 2 relationships, directly.
3. **`calls` / `imports` / `instantiates` edges** ← Half 1: each `readaccess`
   occurrence inside a function's body is an edge from that function to the
   symbol it touches (classify by target suffix: `#` in call position =
   instantiates, `().` = calls, module = imports).
4. **Click-through anchors** ← Half 1 ranges, joined back by symbol ID.

That is the entire SCIP→graph mapping. Everything else is formatting.
