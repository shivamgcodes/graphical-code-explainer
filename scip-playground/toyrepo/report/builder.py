from toyrepo.shapes.circle import Circle
from toyrepo.shapes.square import Square

from .formatter import format_many


def build_report(radius: float, side: float) -> str:
    """EDGE: instantiates (build_report -> Circle, build_report -> Square).
    EDGE: calls, cross-package (build_report -> format_many)."""
    shapes = [Circle(radius), Square(side)]
    lines = format_many(shapes)
    return "\n".join(lines)
