import { Circle, Shape } from "./shapes";
import { Square, dispatchJs } from "./legacy";

export function formatArea(shape: Shape): string {
  /** HARD CASE 1: dynamic dispatch — shape.area() is Shape.area statically. */
  return `area=${shape.area().toFixed(2)}`;
}

export function runWithCallback(
  factory: (v: number) => Shape,
  value: number,
): number {
  /** HARD CASE 2, TYPED: factory is annotated, so factory(value) is a Shape.
   *  In Python this call produced NO occurrence. Does TS resolve .area()? */
  return factory(value).area();
}

const HANDLERS: Record<string, new (v: number) => Shape> = {
  circle: Circle,
};

export function dispatch(kind: string, value: number): number {
  /** HARD CASE 3, TYPED: dict dispatch through an annotated Record. */
  const cls = HANDLERS[kind];
  return new cls(value).area();
}

export function main(): void {
  console.log(formatArea(new Circle(2)));
  console.log(runWithCallback((v) => new Circle(v), 1.5));
  console.log(dispatch("circle", 1));
  console.log(new Square(3).area() + dispatchJs("square", 2));
}
