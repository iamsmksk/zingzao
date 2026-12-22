"""Stricter contract for flask.request_id (written by the person before the agents start)."""
import logging
import threading

import pytest

import flask
from flask.request_id import get_request_id
from flask.request_id import RequestID
from flask.request_id import RequestIDFilter


def test_id_is_there_even_in_a_before_request_registered_first():
    app = flask.Flask(__name__)
    seen = []

    @app.before_request
    def mine():
        seen.append(get_request_id())

    RequestID(app)
    app.add_url_rule("/", "i", lambda: "ok")
    rid = app.test_client().get("/").headers["X-Request-ID"]
    assert seen == [rid]


def test_calling_init_app_twice_does_not_double_anything():
    app = flask.Flask(__name__)
    ext = RequestID()
    ext.init_app(app)
    ext.init_app(app)
    calls = []
    app.add_url_rule("/", "i", lambda: calls.append(1) or "ok")
    r = app.test_client().get("/")
    assert r.headers.getlist("X-Request-ID") == [r.headers["X-Request-ID"]]
    assert len(app.before_request_funcs[None]) == 1 and len(app.after_request_funcs[None]) == 1


def test_works_in_an_async_view():
    pytest.importorskip("asgiref")
    app = flask.Flask(__name__)
    RequestID(app)

    @app.route("/a")
    async def a():
        return {"id": get_request_id()}

    r = app.test_client().get("/a", headers={"X-Request-ID": "async-1"})
    assert r.get_json() == {"id": "async-1"} and r.headers["X-Request-ID"] == "async-1"


def test_copied_request_context_keeps_the_id_in_a_thread():
    app = flask.Flask(__name__)
    RequestID(app)
    out = {}

    @app.route("/t")
    def t():
        @flask.copy_current_request_context
        def work():
            out["id"] = get_request_id()

        th = threading.Thread(target=work)
        th.start()
        th.join()
        return "ok"

    app.test_client().get("/t", headers={"X-Request-ID": "thr-1"})
    assert out["id"] == "thr-1"


def test_streamed_response_still_has_the_header():
    app = flask.Flask(__name__)
    RequestID(app)
    app.add_url_rule("/s", "s", lambda: flask.Response((x for x in ["a", "b"]), mimetype="text/plain"))
    r = app.test_client().get("/s", headers={"X-Request-ID": "s-1"})
    assert r.headers["X-Request-ID"] == "s-1" and r.get_data() == b"ab"


def test_header_lookup_ignores_case_of_the_incoming_name():
    app = flask.Flask(__name__)
    RequestID(app)
    app.add_url_rule("/", "i", lambda: "ok")
    r = app.test_client().get("/", headers={"x-request-id": "lower-1"})
    assert r.headers["X-Request-ID"] == "lower-1"


def test_filter_never_overwrites_an_id_already_on_the_record():
    rec = logging.LogRecord("x", logging.INFO, __file__, 1, "m", (), None)
    rec.request_id = "preset"
    RequestIDFilter().filter(rec)
    assert rec.request_id == "preset"


def test_a_request_id_that_is_all_dots_is_refused():
    app = flask.Flask(__name__)
    RequestID(app)
    app.add_url_rule("/", "i", lambda: "ok")
    r = app.test_client().get("/", headers={"X-Request-ID": ".."})
    assert r.headers["X-Request-ID"] != ".."
