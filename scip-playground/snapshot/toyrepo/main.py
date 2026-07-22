from toyrepo.report.builder import build_report
#< definition scip-python python toyrepo 0.1.0 `toyrepo.main`/__init__:
#    ^^^^^^^^^^^^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/__init__:
#                                  ^^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/build_report().
from toyrepo.shapes.circle import Circle
#    ^^^^^^^^^^^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/__init__:
#                                 ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#


def run_with_callback(factory, value: float) -> float:
#   ^^^^^^^^^^^^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.main`/run_with_callback().
#                     ^^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.main`/run_with_callback().(factory)
#                              ^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.main`/run_with_callback().(value)
#                                     ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
#                                               ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
    """HARD CASE: higher-order function.

    `factory` is only known at runtime; static analysis cannot say which
    function this calls. Watch what the index says about `factory(value)`.
    """
    return factory(value).area()
#          ^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.main`/run_with_callback().(factory)
#                  ^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.main`/run_with_callback().(value)


HANDLERS = {
#<^^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.main`/HANDLERS.
    "circle": Circle,
#             ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#
}


def dispatch(kind: str, value: float) -> float:
#   ^^^^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.main`/dispatch().
#            ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.main`/dispatch().(kind)
#                  ^^^ readaccess scip-python python python-stdlib 3.11 builtins/str#
#                       ^^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.main`/dispatch().(value)
#                              ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
#                                        ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/float#
    """HARD CASE: dict dispatch. The lookup result type may or may not resolve."""
    cls = HANDLERS[kind]
#   ^^^ definition local 0
#         ^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.main`/HANDLERS.
#                  ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.main`/dispatch().(kind)
    return cls(value).area()
#          ^^^ readaccess local 0
#              ^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.main`/dispatch().(value)
#                     ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#area().


def main() -> None:
#   ^^^^ definition scip-python python toyrepo 0.1.0 `toyrepo.main`/main().
    print(build_report(radius=2.0, side=3.0))
#   ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/print().
#         ^^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/build_report().
#                      ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/build_report().(radius)
#                                  ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.report.builder`/build_report().(side)
    print(run_with_callback(Circle, 1.5))
#   ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/print().
#         ^^^^^^^^^^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.main`/run_with_callback().
#                           ^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.shapes.circle`/Circle#
    print(dispatch("circle", 1.0))
#   ^^^^^ readaccess scip-python python python-stdlib 3.11 builtins/print().
#         ^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.main`/dispatch().


if __name__ == "__main__":
#  ^^^^^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.main`/
    main()
#   ^^^^ readaccess scip-python python toyrepo 0.1.0 `toyrepo.main`/main().
