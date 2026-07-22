from toyrepo.shapes.circle import Circle
#< definition scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/__init__:
#    ^^^^^^^^^^^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/__init__:
#                                 ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#
from toyrepo.shapes.square import Square
#    ^^^^^^^^^^^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/__init__:
#                                 ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#

from .formatter import format_many
#    ^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 formatter/__init__:
#                      ^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.formatter`/format_many().


def build_report(radius: float, side: float) -> str:
#   ^^^^^^^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/build_report().
#                ^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/build_report().(radius)
#                        ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
#                               ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/build_report().(side)
#                                     ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
#                                               ^^^ readaccess scip-python python python-stdlib 3.11 builtins/str#
    """EDGE: instantiates (build_report -> Circle, build_report -> Square).
    EDGE: calls, cross-package (build_report -> format_many)."""
    shapes = [Circle(radius), Square(side)]
#   ^^^^^^ definition local 0
#             ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#
#                    ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/build_report().(radius)
#                             ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#
#                                    ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/build_report().(side)
    lines = format_many(shapes)
#   ^^^^^ definition local 1
#           ^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.formatter`/format_many().
#                       ^^^^^^ readaccess local 0
    return "\n".join(lines)
#               ^^^^ readaccess scip-python python python-stdlib 3.11 builtins/str#join().
#                    ^^^^^ readaccess local 1
