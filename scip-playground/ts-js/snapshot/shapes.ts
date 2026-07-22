export class Shape {
#< definition scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/
#            ^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#
  name = "shape";
# ^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#name.

  area(): number {
# ^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#area().
    throw new Error("abstract");
#             ^^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.es5.d.ts`/Error#
#             ^^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.es5.d.ts`/Error.
  }

  describe(): string {
# ^^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#describe().
    // direct same-class method call: describe -> area
    return `${this.name} with area ${this.area().toFixed(2)}`;
#                  ^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#name.
#                                         ^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#area().
#                                                ^^^^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.es5.d.ts`/Number#toFixed().
  }
}

export class Circle extends Shape {
#            ^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Circle#
#                           ^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Shape#
  /** EDGE: inherits (Circle -> Shape). */
  name = "circle";
# ^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Circle#name.

  constructor(public radius: number) {
# ^^^^^^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Circle#`<constructor>`().
#                    ^^^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Circle#`<constructor>`().(radius)
    super();
  }

  area(): number {
# ^^^^ definition scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Circle#area().
    return Math.PI * this.radius ** 2;
#          ^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.es5.d.ts`/Math#
#          ^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.es5.d.ts`/Math.
#          ^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.es2015.core.d.ts`/Math#
#          ^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.es2015.symbol.wellknown.d.ts`/Math#
#          ^^^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.esnext.float16.d.ts`/Math#
#               ^^ reference scip-typescript npm typescript 5.9.3 lib/`lib.es5.d.ts`/Math#PI.
#                         ^^^^^^ reference scip-typescript npm tsjs-toy 0.1.0 `shapes.ts`/Circle#`<constructor>`().(radius)
  }
}
