"""Tiny in-memory login throttle: too many wrong passwords for one account locks that
account for a while. Kept in memory, so it resets if the server restarts and is per
server instance, which is fine for a single small deployment."""
import threading
import time
from collections import defaultdict, deque

from . import config

_lock = threading.Lock()
_failures: dict[str, deque] = defaultdict(deque)
_locked_until: dict[str, float] = {}


def seconds_locked(key: str) -> int:
    """0 if the account may try to log in, otherwise how many seconds remain."""
    with _lock:
        until = _locked_until.get(key, 0.0)
        left = until - time.monotonic()
        if left > 0:
            return int(left) + 1
        _locked_until.pop(key, None)
        return 0


def record_failure(key: str) -> None:
    now = time.monotonic()
    with _lock:
        q = _failures[key]
        q.append(now)
        while q and now - q[0] > config.LOGIN_WINDOW_SECONDS:
            q.popleft()
        if len(q) >= config.LOGIN_MAX_FAILURES:
            _locked_until[key] = now + config.LOGIN_LOCKOUT_SECONDS
            q.clear()


def record_success(key: str) -> None:
    with _lock:
        _failures.pop(key, None)
        _locked_until.pop(key, None)


def reset() -> None:          # used by the tests
    with _lock:
        _failures.clear()
        _locked_until.clear()
