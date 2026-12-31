class Problem(Exception):
    """An error that is safe to show. `fields` points at the inputs that need fixing."""

    def __init__(self, status: int, message: str, **fields: str):
        super().__init__(message)
        self.status, self.message, self.fields = status, message, fields
