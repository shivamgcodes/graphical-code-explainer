from .base import Shape
#< definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/__init__:
#    ^^^^^ readaccess scip-python python toyrepo 0.1.0 base/__init__:
#                 ^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#


class Square(Shape):
#     ^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#
#            ^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#
    name = "square"
#   ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#name.

    def __init__(self, side: float) -> None:
#       ^^^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#__init__().
#                ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#__init__().(self)
#                      ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#__init__().(side)
#                            ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
        self.side = side
#       ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#__init__().(self)
#            ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#side.
#                   ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#__init__().(side)

    def area(self) -> float:
#       ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#area().
#            ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#area().(self)
#                     ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
        return self.side * self.side
#              ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#area().(self)
#                   ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#side.
#                          ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#area().(self)
#                               ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.square`/Square#side.
