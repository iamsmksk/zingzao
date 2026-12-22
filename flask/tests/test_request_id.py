"""The contract for flask.request_id (written first, by the person, before any agent starts)."""
import logging

import pytest

import flask
from flask.request_id import get_request_id
from flask.request_id import RequestID
from flask.request_id import RequestIDFilter


@pytest.fixture
def app():
    app = flask.Flask(__name__)
    RequestID(app)

    @app.route("/")
    def index():
        return {"id": flask.g.request_id, "helper": get_request_id()}

    @app.route("/boom")
    def boom():
        raise RuntimeError("boom")

    return app


def test_makes_an_id_when_none_is_sent(app):
    r = app.test_client().get("/")
    rid = r.headers["X-Request-ID"]
    assert len(rid) == 32 and rid == r.get_json()["id"] == r.get_json()["helper"]


def test_two_requests_get_two_ids(app):
    c = app.test_client()
    assert c.get("/").headers["X-Request-ID"] != c.get("/").headers["X-Request-ID"]


def test_reuses_a_good_incoming_id(app):
    r = app.test_client().get("/", headers={"X-Request-ID": "abc-123_x.y"})
    assert r.headers["X-Request-ID"] == "abc-123_x.y"
    assert r.get_json()["id"] == "abc-123_x.y"


@pytest.mark.parametrize("bad", ["a" * 65, "has space", "semi;colon", "new\tline", ""])
def test_replaces_a_bad_incoming_id(app, bad):
    r = app.test_client().get("/", headers={"X-Request-ID": bad})
    assert r.headers["X-Request-ID"] != bad and len(r.headers["X-Request-ID"]) == 32


def test_header_name_can_be_changed():
    app = flask.Flask(__name__)
    app.config["REQUEST_ID_HEADER"] = "X-Trace"
    RequestID(app)
    app.add_url_rule("/", "i", lambda: "ok")
    r = app.test_client().get("/", headers={"X-Trace": "t-1"})
    assert r.headers["X-Trace"] == "t-1" and "X-Request-ID" not in r.headers


def test_init_app_works_later():
    ext = RequestID()
    app = flask.Flask(__name__)
    ext.init_app(app)
    app.add_url_rule("/", "i", lambda: "ok")
    assert "X-Request-ID" in app.test_client().get("/").headers


def test_error_pages_carry_the_id_too(app):
    r = app.test_client().get("/nope")
    assert r.status_code == 404 and len(r.headers["X-Request-ID"]) == 32
    app.config["PROPAGATE_EXCEPTIONS"] = False
    r = app.test_client().get("/boom")
    assert r.status_code == 500 and len(r.headers["X-Request-ID"]) == 32


def test_helper_is_none_outside_a_request():
    assert get_request_id() is None


def test_log_filter_adds_the_id(app):
    seen = []

    class Grab(logging.Handler):
        def emit(self, record):
            seen.append(record.request_id)

    h = Grab()
    h.addFilter(RequestIDFilter())
    app.logger.addHandler(h)

    @app.route("/log")
    def log():
        app.logger.warning("hello")
        return "ok"

    rid = app.test_client().get("/log", headers={"X-Request-ID": "log-1"}).headers["X-Request-ID"]
    app.logger.warning("outside")
    assert seen == [rid, "-"] and rid == "log-1"
