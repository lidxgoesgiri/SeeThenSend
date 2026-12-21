class Temporary(Exception):
    """No answer that counts: ask again later, with the same Idempotency-Key."""

    def __init__(self, why: str, retry_after: int | None = None):
        super().__init__(why)
        self.retry_after = retry_after


class Refused(Exception):
    """A definite no. Asking again in the same way changes nothing."""

    def __init__(self, status: int, code: str):
        super().__init__(f"{status} {code}".strip())
        self.status, self.code = status, code
