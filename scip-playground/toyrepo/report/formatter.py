from toyrepo.shapes.base import Shape


def format_area(shape: Shape) -> str:
    """HARD CASE: dynamic dispatch.

    `shape.area()` statically resolves to Shape.area, but at runtime it is
    Circle.area or Square.area. Watch what the index says here.
    """
    return f"area={shape.area():.2f}"


def format_many(shapes: list[Shape]) -> list[str]:
    # direct same-module call: format_many -> format_area
    return [format_area(s) for s in shapes]
