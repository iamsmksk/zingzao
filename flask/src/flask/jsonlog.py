"""Log formatter that writes one JSON object per log line.

Keys written by default: ``time`` (UTC, ISO 8601 with a trailing ``Z``),
``level``, ``logger``, ``message``, ``request_id`` (``"-"`` when there is no
request) and ``exc`` (only when the record has exception info). Extra fields
passed with ``logging`` ``extra=`` are copied; values JSON cannot store are
written as their ``repr``.
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import typing as t

# Attributes every LogRecord has. They are noise in the output, so they are
# not copied from the record as extra fields.
_STANDARD_ATTRS: frozenset[str] = frozenset(
    vars(logging.LogRecord("", 0, "", 0, "", (), None))
) | frozenset({"message", "asctime"})

# Characters that JSON does not escape but some line readers treat as line
# breaks. Escaping them keeps every record on one physical line.
_LINE_BREAKS = {"\x85": "\\u0085", "\u2028": "\\u2028", "\u2029": "\\u2029"}


class JSONFormatter(logging.Formatter):
    """Format each record as a single-line JSON object.

    :param keys: Optional mapping that renames the built-in output keys, for
        example ``{"message": "msg"}``. Keys not in the mapping keep their name.
    """

    def __init__(self, keys: t.Mapping[str, str] | None = None) -> None:
        super().__init__()
        self._key_map: dict[str, str] = dict(keys or {})

    def _key(self, name: str) -> str:
        return self._key_map.get(name, name)

    def format(self, record: logging.LogRecord) -> str:
        created = dt.datetime.fromtimestamp(record.created, tz=dt.UTC)
        data: dict[str, t.Any] = {
            self._key("time"): created.isoformat(timespec="milliseconds").replace(
                "+00:00", "Z"
            ),
            self._key("level"): record.levelname,
            self._key("logger"): record.name,
            self._key("message"): record.getMessage(),
            self._key("request_id"): getattr(record, "request_id", None) or "-",
        }

        if record.exc_info and record.exc_info[0] is not None:
            data[self._key("exc")] = self.formatException(record.exc_info)

        for name, value in record.__dict__.items():
            if name in _STANDARD_ATTRS or name == "request_id":
                continue

            # Built-in keys win over an extra field with the same name.
            data.setdefault(name, value)

        try:
            text = json.dumps(data, ensure_ascii=False, default=repr)
        except (TypeError, ValueError):
            # For example a circular reference or a non-string dict key.
            fallback = {str(k): repr(v) for k, v in data.items()}
            text = json.dumps(fallback, ensure_ascii=False)

        for char, escaped in _LINE_BREAKS.items():
            text = text.replace(char, escaped)

        return text
