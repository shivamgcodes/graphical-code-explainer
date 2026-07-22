from toyrepo.report.builder import build_report
from toyrepo.shapes.circle import Circle


def run_with_callback(factory, value: float) -> float:
    """HARD CASE: higher-order function.

    `factory` is only known at runtime; static analysis cannot say which
    function this calls. Watch what the index says about `factory(value)`.
    """
    return factory(value).area()


HANDLERS = {
    "circle": Circle,
}


def dispatch(kind: str, value: float) -> float:
    """HARD CASE: dict dispatch. The lookup result type may or may not resolve."""
    cls = HANDLERS[kind]
    return cls(value).area()


def main() -> None:
    print(build_report(radius=2.0, side=3.0))
    print(run_with_callback(Circle, 1.5))
    print(dispatch("circle", 1.0))


if __name__ == "__main__":
    main()
