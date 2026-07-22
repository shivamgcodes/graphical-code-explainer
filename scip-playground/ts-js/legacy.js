// Untyped JavaScript mirror of the same traps — no annotations anywhere.
import { Shape } from "./shapes";

export class Square extends Shape {
  // EDGE: inherits (Square -> Shape), declared in plain JS
  constructor(side) {
    super();
    this.side = side;
  }

  area() {
    return this.side * this.side;
  }
}

export function runCallbackJs(factory, value) {
  // HARD CASE 2, UNTYPED: factory is a bare parameter, like Python's version.
  return factory(value).area();
}

const HANDLERS = {
  square: Square,
};

export function dispatchJs(kind, value) {
  // HARD CASE 3, UNTYPED: homogeneous object dispatch — can tsc infer it?
  const cls = HANDLERS[kind];
  return new cls(value).area();
}
