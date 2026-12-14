"""Respect the fixture's real rate limit; never replay a write request."""
import re


def request_budget_delay(status, headers, reserve=20):
    """Return seconds to wait before a new operation, or zero when safe.

    The fixture's general/admin policies both have a sixty-second window.
    Reject unexpected headers/status instead of treating errors as success.
    """
    if status not in (200, 429):
        raise ValueError("unexpected-probe-status")
    def integer(name):
        raw = headers.get(name, "")
        if not isinstance(raw, str) or not re.fullmatch(r"[0-9]{1,6}", raw):
            raise ValueError("invalid-budget-header")
        return int(raw)
    limit = integer("ratelimit-limit")
    remaining = integer("ratelimit-remaining")
    reset = integer("ratelimit-reset")
    if limit not in (120, 300) or not 1 <= reserve < limit or remaining > limit or reset > 60:
        raise ValueError("unexpected-budget-policy")
    if status == 429:
        retry_after = integer("retry-after")
        if not 0 <= retry_after <= 60:
            raise ValueError("unexpected-retry-after")
        return max(1, retry_after, reset) + 1
    return reset + 1 if remaining < reserve else 0
