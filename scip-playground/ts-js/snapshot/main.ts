import { Circle, Shape } from "./shapes";
#< definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/
#        ^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Circle#
#                ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#
#                             ^^^^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/
import { Square, dispatchJs } from "./legacy";
#        ^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/Square#
#                ^^^^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/dispatchJs().
#                                  ^^^^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/

export function formatArea(shape: Shape): string {
#               ^^^^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/formatArea().
#                          ^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/formatArea().(shape)
#                                 ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#
  /** HARD CASE 1: dynamic dispatch — shape.area() is Shape.area statically. */
  return `area=${shape.area().toFixed(2)}`;
#                ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `main.ts`/formatArea().(shape)
#                      ^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#area().
#                             ^^^^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.es5.d.ts`/Number#toFixed().
}

export function runWithCallback(
#               ^^^^^^^^^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/runWithCallback().
  factory: (v: number) => Shape,
# ^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/runWithCallback().(factory)
#           ^ definition local 1
#                         ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#
  value: number,
# ^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/runWithCallback().(value)
): number {
  /** HARD CASE 2, TYPED: factory is annotated, so factory(value) is a Shape.
   *  In Python this call produced NO occurrence. Does TS resolve .area()? */
  return factory(value).area();
#        ^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `main.ts`/runWithCallback().(factory)
#                ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `main.ts`/runWithCallback().(value)
#                       ^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#area().
}

const HANDLERS: Record<string, new (v: number) => Shape> = {
#     ^^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/HANDLERS.
#               ^^^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.es5.d.ts`/Record#
#                                   ^ definition local 3
#                                                 ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#
  circle: Circle,
# ^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/circle0:
#         ^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Circle#
};

export function dispatch(kind: string, value: number): number {
#               ^^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/dispatch().
#                        ^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/dispatch().(kind)
#                                      ^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/dispatch().(value)
  /** HARD CASE 3, TYPED: dict dispatch through an annotated Record. */
  const cls = HANDLERS[kind];
#       ^^^ definition local 6
#             ^^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `main.ts`/HANDLERS.
#                      ^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `main.ts`/dispatch().(kind)
  return new cls(value).area();
#            ^^^ reference local 6
#                ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `main.ts`/dispatch().(value)
#                       ^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#area().
}

export function main(): void {
#               ^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `main.ts`/main().
  console.log(formatArea(new Circle(2)));
# ^^^^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.dom.d.ts`/console.
# ^^^^^^^ reference scip-typescript npm @types/node 26.1.0 web-globals/`console.d.ts`/global/console.
#         ^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.dom.d.ts`/Console#log().
#             ^^^^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `main.ts`/formatArea().
#                            ^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Circle#`<constructor>`().
  console.log(runWithCallback((v) => new Circle(v), 1.5));
# ^^^^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.dom.d.ts`/console.
# ^^^^^^^ reference scip-typescript npm @types/node 26.1.0 web-globals/`console.d.ts`/global/console.
#         ^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.dom.d.ts`/Console#log().
#             ^^^^^^^^^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `main.ts`/runWithCallback().
#                              ^ definition local 11
#                                        ^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Circle#`<constructor>`().
#                                               ^ reference local 11
  console.log(dispatch("circle", 1));
# ^^^^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.dom.d.ts`/console.
# ^^^^^^^ reference scip-typescript npm @types/node 26.1.0 web-globals/`console.d.ts`/global/console.
#         ^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.dom.d.ts`/Console#log().
#             ^^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `main.ts`/dispatch().
  console.log(new Square(3).area() + dispatchJs("square", 2));
# ^^^^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.dom.d.ts`/console.
# ^^^^^^^ reference scip-typescript npm @types/node 26.1.0 web-globals/`console.d.ts`/global/console.
#         ^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.dom.d.ts`/Console#log().
#                 ^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/Square#`<constructor>`().
#                           ^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/Square#area().
#                                    ^^^^^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `legacy.js`/dispatchJs().
}
