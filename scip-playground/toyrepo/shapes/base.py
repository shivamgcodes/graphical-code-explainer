class Shape:
    """Abstract base for all shapes."""

    name = "shape"

    def area(self) -> float:
        raise NotImplementedError

    def describe(self) -> str:
        # direct same-class method call: describe -> area
        return f"{self.name} with area {self.area():.2f}"
