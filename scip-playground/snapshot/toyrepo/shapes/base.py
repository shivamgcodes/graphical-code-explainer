class Shape:
#< definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/__init__:
#     ^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#
    """Abstract base for all shapes."""

    name = "shape"
#   ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#name.

    def area(self) -> float:
#       ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#area().
#            ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#area().(self)
#                     ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
        raise NotImplementedError
#             ^^^^^^^^^^^^^^^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/NotImplementedError#

    def describe(self) -> str:
#       ^^^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#describe().
#                ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#describe().(self)
#                         ^^^ readaccess scip-python python python-stdlib 3.11 builtins/str#
        # direct same-class method call: describe -> area
        return f"{self.name} with area {self.area():.2f}"
#                 ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#describe().(self)
#                      ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#name.
#                                       ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#describe().(self)
#                                            ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.base`/Shape#area().
