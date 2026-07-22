import math

from .base import Shape


class Circle(Shape):
    """EDGE: inherits (Circle -> Shape). EDGE: imports (circle -> math, circle -> base)."""

    name = "circle"

    def __init__(self, radius: float) -> None:
        self.radius = radius

    def area(self) -> float:
        # cross-module call into the stdlib: math.pow
        return math.pi * math.pow(self.radius, 2)
