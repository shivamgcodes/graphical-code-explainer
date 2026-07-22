from toyrepo.shapes.base import Shape
#< definition scip-python python toyrepo 0.1.0 `toyrepo.report.formatter`/__init__:
#    ^^^^^^^^^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/__init__:
#                               ^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#


def format_area(shape: Shape) -> str:
#   ^^^^^^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.report.formatter`/format_area().
#               ^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.report.formatter`/format_area().(shape)
#                      ^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#
#                                ^^^ readaccess scip-python python python-stdlib 3.11 builtins/str#
    """HARD CASE: dynamic dispatch.

    `shape.area()` statically resolves to Shape.area, but at runtime it is
    Circle.area or Square.area. Watch what the index says here.
    """
    return f"area={shape.area():.2f}"
#                  ^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.formatter`/format_area().(shape)
#                        ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#area().


def format_many(shapes: list[Shape]) -> list[str]:
#   ^^^^^^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.report.formatter`/format_many().
#               ^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.report.formatter`/format_many().(shapes)
#                       ^^^^ readaccess scip-python python python-stdlib 3.11 builtins/list#
#                            ^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#
#                                       ^^^^ readaccess scip-python python python-stdlib 3.11 builtins/list#
#                                            ^^^ readaccess scip-python python python-stdlib 3.11 builtins/str#
    # direct same-module call: format_many -> format_area
    return [format_area(s) for s in shapes]
#           ^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.formatter`/format_area().
#                       ^ readaccess local 0
#                              ^ definition local 0
#                                   ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.formatter`/format_many().(shapes)
