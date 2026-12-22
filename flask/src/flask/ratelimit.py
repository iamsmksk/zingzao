"""Rate limiting per client, with a fixed window.

A limited view answers 429 with ``Retry-After`` once a client has used up its
budget. Its responses carry ``X-RateLimit-Limit`` and ``X-RateLimit-Remaining``.

Counts are kept in memory, so each worker process has its own: with four
workers a client can get up to four times the limit.
"""

from __future__ import annotations

import functools
import math
import re
import threading
import time
import typing as t
from collections import OrderedDict

from flask import abort
from flask import after_this_request
from flask import current_app
from flask import request

if t.TYPE_CHECKING:  # pragma: no cover
    from flask import Flask
    from flask import Response

_EXTENSION_KEY = "ratelimit"
_EXEMPT_ATTRIBUTE = "_ratelimit_exempt"
_SPEC_RE = re.compile(r"([0-9]+)/(second|minute|hour)")
_UNITS = {"second": 1, "minute": 60, "hour": 3600}

_F = t.TypeVar("_F", bound=t.Callable[..., t.Any])
# The limit a count belongs to (one per use of ``limit``), and the client.
_Key = tuple[object, t.Hashable]


def _client_address() -> str | None:
    return request.remote_addr


def _parse_spec(spec: str) -> tuple[int, int]:
    """Return the number of requests and the window in seconds."""
    match = _SPEC_RE.fullmatch(spec)

    if match is None or int(match[1]) < 1:
        raise ValueError(
            "A rate limit must look like '10/minute', with a count of 1 or more"
            f" and a unit of second, minute or hour, not {spec!r}."
        )

    return int(match[1]), _UNITS[match[2]]


class _Window:
    """One client's current window for one limit."""

    __slots__ = ("start", "count")

    def __init__(self, start: float) -> None:
        self.start = start
        self.count = 0


class _Store:
    """The counts of one app. The lock guards every use of the windows."""

    def __init__(
        self, owner: RateLimiter, max_keys: int, clock: t.Callable[[], float]
    ) -> None:
        self.owner = owner
        self._max_keys = max_keys
        self._clock = clock
        self._lock = threading.Lock()
        # Ordered by window start, oldest first.
        self._windows: OrderedDict[_Key, _Window] = OrderedDict()

    def keys(self) -> list[_Key]:
        """Return a copy of the remembered keys, oldest window first."""
        with self._lock:
            return list(self._windows)

    def hit(self, key: _Key, limit: int, period: int) -> tuple[int, int | None]:
        """Count a request.

        Return how many are left, and the seconds to wait if this one is over
        the limit or ``None`` if it is allowed.
        """
        with self._lock:
            # Read under the lock, so windows are added in the order they start.
            now = self._clock()
            window = self._windows.get(key)

            # A clock that went backwards also starts a new window, otherwise a
            # client could be blocked for longer than the period.
            if window is None or not 0 <= now - window.start < period:
                window = self._windows[key] = _Window(now)
                self._windows.move_to_end(key)

                if len(self._windows) > self._max_keys:
                    self._windows.popitem(last=False)

            if window.count >= limit:
                return 0, max(1, math.ceil(period - (now - window.start)))

            window.count += 1
            return limit - window.count, None


class RateLimiter:
    """Limit how often each client can call a view.

    .. code-block:: python

        limiter = RateLimiter(app)

        @app.route("/search")
        @limiter.limit("10/minute")
        def search(): ...

    A window starts at a client's first request and lasts one second, minute or
    hour. Each app has its own counts, and an app can have one limiter.

    :param key_func: returns the hashable value that identifies the client,
        called during the request. The default is ``request.remote_addr``.
        Behind a proxy that is the proxy's address, shared by all clients,
        unless :class:`~werkzeug.middleware.proxy_fix.ProxyFix` is set up.
    :param max_keys: how many windows to remember per app, over all limits. When
        there are more, the oldest is forgotten and that client starts over with
        a full budget. Set it well above the number of clients expected in the
        longest window.
    :param clock: returns the current time in seconds.
    """

    def __init__(
        self,
        app: Flask | None = None,
        *,
        key_func: t.Callable[[], t.Hashable] = _client_address,
        max_keys: int = 10_000,
        clock: t.Callable[[], float] = time.monotonic,
    ) -> None:
        if isinstance(max_keys, bool) or not isinstance(max_keys, int) or max_keys < 1:
            raise ValueError(
                f"max_keys must be a whole number, 1 or more, not {max_keys!r}."
            )

        self._key_func = key_func
        self._max_keys = max_keys
        self._clock = clock

        if app is not None:
            self.init_app(app)

    def init_app(self, app: Flask) -> None:
        store = app.extensions.get(_EXTENSION_KEY)

        if store is not None:
            if store.owner is self:
                return

            raise RuntimeError("Another RateLimiter is already set up on this app.")

        app.extensions[_EXTENSION_KEY] = _Store(self, self._max_keys, self._clock)

    def limit(self, spec: str) -> t.Callable[[_F], _F]:
        """Limit the decorated view to ``spec`` requests per client, for example
        ``"10/minute"``. The units are ``second``, ``minute`` and ``hour``.

        Put it below ``@app.route``, which must be the outermost decorator:
        above it, the route would call the view without the limit. Each use of
        this method counts separately, and all routes of one decorated view
        share its counts.

        :raises ValueError: if the spec is not valid.
        """
        limit, period = _parse_spec(spec)

        def decorator(func: _F) -> _F:
            token = object()

            @functools.wraps(func)
            def wrapper(*args: t.Any, **kwargs: t.Any) -> t.Any:
                # ``wraps`` copies the mark from an exempt view, and ``exempt``
                # sets it here if it was applied after this decorator.
                if not getattr(wrapper, _EXEMPT_ATTRIBUTE, False):
                    self._check(token, limit, period)

                # Flask sees this function, not a possibly async view.
                return current_app.ensure_sync(func)(*args, **kwargs)

            return t.cast(_F, wrapper)

        return decorator

    def exempt(self, func: _F) -> _F:
        """Mark a view as never limited. It works above or below :meth:`limit`.
        With more than one limit on the view, put it below all of them.
        """
        setattr(func, _EXEMPT_ATTRIBUTE, True)
        return func

    def _check(self, token: object, limit: int, period: int) -> None:
        """Count the current request, and abort with 429 if it is over."""
        store: _Store | None = current_app.extensions.get(_EXTENSION_KEY)

        if store is None or store.owner is not self:
            raise RuntimeError(
                "This RateLimiter is not set up on the current app. Call init_app."
            )

        remaining, retry_after = store.hit((token, self._key_func()), limit, period)

        # Set on the final response, so custom 429 pages and errors raised by
        # the view get the headers too.
        @after_this_request
        def set_headers(response: Response) -> Response:
            response.headers["X-RateLimit-Limit"] = str(limit)
            response.headers["X-RateLimit-Remaining"] = str(remaining)

            if retry_after is not None:
                response.headers["Retry-After"] = str(retry_after)

            return response

        if retry_after is not None:
            abort(429)
