"""Request timing: a ``Server-Timing`` header and a slow request warning.

Every response gets ``app;dur=<milliseconds>`` in ``Server-Timing``. A request
that takes longer than ``SLOW_REQUEST_MS`` (default 1000, 0 turns it off) also
logs a warning on ``app.logger``.
"""
from __future__ import annotations

import math
import time
import typing as t

from flask import current_app
from flask import request
from flask.request_id import get_request_id

if t.TYPE_CHECKING:  # pragma: no cover
    from flask import Flask
    from flask import Response

_START_KEY = "flask.timing_start"
_EXTENSION_KEY = "request_timing"


class RequestTiming:
    """Time every request and warn about the slow ones.

    ``SLOW_REQUEST_MS`` is read and checked once, by :meth:`init_app`.
    """

    def __init__(self, app: Flask | None = None) -> None:
        if app is not None:
            self.init_app(app)

    def init_app(self, app: Flask) -> None:
        threshold = app.config.setdefault("SLOW_REQUEST_MS", 1000)

        # The range check is false for NaN and infinity.
        if (
            isinstance(threshold, bool)
            or not isinstance(threshold, (int, float))
            or not 0 <= threshold < math.inf
        ):
            raise ValueError(
                "SLOW_REQUEST_MS must be a number of milliseconds, 0 or more,"
                f" not {threshold!r}."
            )

        app.extensions[_EXTENSION_KEY] = threshold
        before = app.before_request_funcs.setdefault(None, [])

        # First, so the time spent in other hooks is counted.
        if self._before_request not in before:
            before.insert(0, self._before_request)

        after = app.after_request_funcs.setdefault(None, [])

        # after_request functions run in reverse order, so the first one in the
        # list runs last.
        if self._after_request not in after:
            after.insert(0, self._after_request)

    @staticmethod
    def _before_request() -> None:
        request.environ[_START_KEY] = time.perf_counter()

    @staticmethod
    def _after_request(response: Response) -> Response:
        start = request.environ.get(_START_KEY)

        # An error raised before the before_request hooks leaves no start time.
        if start is None:
            return response

        duration = (time.perf_counter() - start) * 1000
        values = response.headers.getlist("Server-Timing")
        values.append(f"app;dur={duration:.3f}")
        response.headers["Server-Timing"] = ", ".join(values)
        threshold = current_app.extensions[_EXTENSION_KEY]

        if threshold and duration > threshold:
            # %r keeps a path with line breaks from forging extra log lines.
            current_app.logger.warning(
                "Slow request: %r took %.1f ms (request id %s)",
                request.path,
                duration,
                get_request_id() or "-",
            )

        return response
