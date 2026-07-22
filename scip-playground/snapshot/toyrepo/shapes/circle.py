import math
#< definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/__init__:
#      ^^^^ readaccess scip-python python toyrepo 0.1.0 math/__init__:

from .base import Shape
#    ^^^^^ readaccess scip-python python toyrepo 0.1.0 base/__init__:
#                 ^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#


class Circle(Shape):
#     ^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#
#            ^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#
    """EDGE: inherits (Circle -> Shape). EDGE: imports (circle -> math, circle -> base)."""

    name = "circle"
#   ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#name.

    def __init__(self, radius: float) -> None:
#       ^^^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#__init__().
#                ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#__init__().(self)
#                      ^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#__init__().(radius)
#                              ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
        self.radius = radius
#       ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#__init__().(self)
#            ^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#radius.
#                     ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#__init__().(radius)

    def area(self) -> float:
#       ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#area().
#            ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#area().(self)
#                     ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
        # cross-module call into the stdlib: math.pow
        return math.pi * math.pow(self.radius, 2)
#              ^^^^ readaccess scip-python python toyrepo 0.1.0 math/__init__:
#                   ^^ readaccess scip-python python python-stdlib 3.11 math/pi.pi.
#                        ^^^^ readaccess scip-python python toyrepo 0.1.0 math/__init__:
#                             ^^^ readaccess scip-python python python-stdlib 3.11 math/pow().
#                                 ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#area().(self)
#                                      ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#radius.
