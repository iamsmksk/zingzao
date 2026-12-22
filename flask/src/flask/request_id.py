from __future__ import annotations

import logging
import re
import typing as t
import uuid

from flask import current_app
from flask import g
from flask import has_request_context
from flask import request

if t.TYPE_CHECKING:  # pragma: no cover
    from flask import Flask
    from flask import Response

_VALID_ID = re.compile(r"[A-Za-z0-9._-]{1,64}")


def _header_name() -> str:
    return t.cast(str, current_app.config.get("REQUEST_ID_HEADER", "X-Request-ID"))


def get_request_id() -> str | None:
    """Return the id of the current request, or ``None`` outside a request."""
    if has_request_context():
        # A copied request context gets a fresh ``g`` but shares the request,
        # so the environ is the reliable place to look.
        return t.cast(
            "str | None",
            request.environ.get("flask.request_id") or g.get("request_id"),
        )

    return None


class RequestIDFilter(logging.Filter):
    """Add ``record.request_id`` to every log record, ``"-"`` if there is none."""

    def filter(self, record: logging.LogRecord) -> bool:
        if getattr(record, "request_id", None) is None:
            record.request_id = get_request_id() or "-"  # type: ignore[attr-defined,unused-ignore]

        return True


class RequestID:
    """Give every request an id and send it back in a response header."""

    def __init__(self, app: Flask | None = None) -> None:
        if app is not None:
            self.init_app(app)

    def init_app(self, app: Flask) -> None:
        app.config.setdefault("REQUEST_ID_HEADER", "X-Request-ID")
        before = app.before_request_funcs.setdefault(None, [])

        if self._before_request not in before:
            before.insert(0, self._before_request)

        after = app.after_request_funcs.setdefault(None, [])

        if self._after_request not in after:
            after.append(self._after_request)

    @staticmethod
    def _before_request() -> None:
        value = request.headers.get(_header_name())

        if (
            value is None
            or _VALID_ID.fullmatch(value) is None
            or not value.strip(".")
        ):
            value = uuid.uuid4().hex

        g.request_id = value
        request.environ["flask.request_id"] = value

    @staticmethod
    def _after_request(response: Response) -> Response:
        request_id = get_request_id()

        if not request_id:
            request_id = uuid.uuid4().hex
            g.request_id = request_id
            request.environ["flask.request_id"] = request_id

        response.headers[_header_name()] = request_id
        return response
