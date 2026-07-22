export class Shape {
  name = "shape";

  area(): number {
    throw new Error("abstract");
  }

  describe(): string {
    // direct same-class method call: describe -> area
    return `${this.name} with area ${this.area().toFixed(2)}`;
  }
}

export class Circle extends Shape {
  /** EDGE: inherits (Circle -> Shape). */
  name = "circle";

  constructor(public radius: number) {
    super();
  }

  area(): number {
    return Math.PI * this.radius ** 2;
  }
}
