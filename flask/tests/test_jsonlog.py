"""Contract for flask.jsonlog.JSONFormatter (written first by the person)."""
import json
import logging

from flask.jsonlog import JSONFormatter

import flask
from flask.request_id import RequestID
from flask.request_id import RequestIDFilter


def record(msg="hello", level=logging.INFO, **extra):
    r = logging.LogRecord("app.x", level, __file__, 10, msg, (), None)
    r.__dict__.update(extra)
    return r


def test_one_json_object_with_the_basic_keys():
    out = JSONFormatter().format(record("hi %s".replace("%s", "there")))
    data = json.loads(out)
    assert data["message"] == "hi there" and data["level"] == "INFO" and data["logger"] == "app.x"
    assert data["time"].endswith("Z") and "T" in data["time"]


def test_stays_on_one_line_even_when_the_message_has_newlines():
    out = JSONFormatter().format(record("line one\nline two\r\nline three"))
    assert "\n" not in out and "\r" not in out
    assert json.loads(out)["message"] == "line one\nline two\r\nline three"


def test_exception_text_is_included():
    try:
        raise ValueError("bad thing")
    except ValueError:
        import sys
        r = logging.LogRecord("x", logging.ERROR, __file__, 1, "failed", (), sys.exc_info())
    out = JSONFormatter().format(r)
    assert "\n" not in out
    assert "ValueError: bad thing" in json.loads(out)["exc"]


def test_message_args_are_applied():
    r = logging.LogRecord("x", logging.INFO, __file__, 1, "%s has %d items", ("cart", 3), None)
    assert json.loads(JSONFormatter().format(r))["message"] == "cart has 3 items"


def test_extra_fields_are_kept_and_unserializable_ones_become_text():
    class Odd:
        def __repr__(self):
            return "<Odd>"

    data = json.loads(JSONFormatter().format(record(user_id=7, thing=Odd())))
    assert data["user_id"] == 7 and data["thing"] == "<Odd>"


def test_standard_record_noise_is_not_copied():
    data = json.loads(JSONFormatter().format(record()))
    for noisy in ("args", "msg", "levelno", "pathname", "relativeCreated", "thread", "process", "exc_info"):
        assert noisy not in data


def test_unicode_is_kept_readable():
    out = JSONFormatter().format(record("café ✓"))
    assert "café ✓" in out


def test_request_id_comes_from_the_filter_or_dash():
    assert json.loads(JSONFormatter().format(record()))["request_id"] == "-"
    assert json.loads(JSONFormatter().format(record(request_id="abc")))["request_id"] == "abc"


def test_inside_a_request_the_id_is_in_the_line():
    app = flask.Flask(__name__)
    RequestID(app)
    lines = []

    class Grab(logging.Handler):
        def emit(self, rec):
            lines.append(self.format(rec))

    h = Grab()
    h.setFormatter(JSONFormatter())
    h.addFilter(RequestIDFilter())
    app.logger.addHandler(h)
    app.add_url_rule("/", "i", lambda: (app.logger.warning("in view"), "ok")[1])
    app.test_client().get("/", headers={"X-Request-ID": "json-1"})
    assert json.loads(lines[-1])["request_id"] == "json-1"


def test_user_can_rename_the_keys():
    f = JSONFormatter(keys={"message": "msg", "level": "lvl"})
    data = json.loads(f.format(record()))
    assert data["msg"] == "hello" and data["lvl"] == "INFO" and "message" not in data
