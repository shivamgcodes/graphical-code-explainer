// Untyped JavaScript mirror of the same traps — no annotations anywhere.
#< definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/
import { Shape } from "./shapes";
#        ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#
#                     ^^^^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/

export class Square extends Shape {
#            ^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/Square#
#                           ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#
  // EDGE: inherits (Square -> Shape), declared in plain JS
  constructor(side) {
# ^^^^^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/Square#`<constructor>`().
#             ^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/Square#`<constructor>`().(side)
    super();
    this.side = side;
#        ^^^^ reference local 1
#               ^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/Square#`<constructor>`().(side)
  }

  area() {
# ^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/Square#area().
    return this.side * this.side;
#               ^^^^ reference local 1
#                           ^^^^ reference local 1
  }
}

export function runCallbackJs(factory, value) {
#               ^^^^^^^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/runCallbackJs().
#                             ^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/runCallbackJs().(factory)
#                                      ^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/runCallbackJs().(value)
  // HARD CASE 2, UNTYPED: factory is a bare parameter, like Python's version.
  return factory(value).area();
#        ^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/runCallbackJs().(factory)
#                ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/runCallbackJs().(value)
}

const HANDLERS = {
#     ^^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/HANDLERS.
  square: Square,
# ^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/square0:
#         ^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/Square#
};

export function dispatchJs(kind, value) {
#               ^^^^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/dispatchJs().
#                          ^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/dispatchJs().(kind)
#                                ^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/dispatchJs().(value)
  // HARD CASE 3, UNTYPED: homogeneous object dispatch — can tsc infer it?
  const cls = HANDLERS[kind];
#       ^^^ definition local 4
#             ^^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/HANDLERS.
#                      ^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/dispatchJs().(kind)
  return new cls(value).area();
#            ^^^ reference local 4
#                ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/dispatchJs().(value)
}
