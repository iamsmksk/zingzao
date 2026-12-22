"""Contract for flask.timing.RequestTiming."""
import logging
import time

import pytest
from flask.timing import RequestTiming

import flask
from flask.request_id import RequestID


def make(**config):
    app = flask.Flask(__name__)
    app.config.update(config)
    RequestID(app)
    RequestTiming(app)
    app.add_url_rule("/", "fast", lambda: "ok")

    @app.route("/slow")
    def slow():
        time.sleep(0.03)
        return "slow"

    return app


def test_server_timing_header_is_added():
    r = make().test_client().get("/")
    value = r.headers["Server-Timing"]
    assert value.startswith("app;dur=")
    assert float(value.split("=")[1]) >= 0


def test_duration_is_in_milliseconds_and_reasonable():
    r = make().test_client().get("/slow")
    ms = float(r.headers["Server-Timing"].split("=")[1])
    assert 25 <= ms < 2000


def test_slow_requests_log_a_warning_with_the_request_id(caplog):
    app = make(SLOW_REQUEST_MS=10)
    with caplog.at_level(logging.WARNING, logger=app.logger.name):
        r = app.test_client().get("/slow", headers={"X-Request-ID": "slow-1"})
    msgs = [x.getMessage() for x in caplog.records if x.levelno == logging.WARNING]
    assert any("slow-1" in m and "/slow" in m for m in msgs)
    assert r.status_code == 200


def test_fast_requests_do_not_warn(caplog):
    app = make(SLOW_REQUEST_MS=5000)
    with caplog.at_level(logging.WARNING, logger=app.logger.name):
        app.test_client().get("/")
    assert not caplog.records


def test_zero_turns_the_warning_off(caplog):
    app = make(SLOW_REQUEST_MS=0)
    with caplog.at_level(logging.WARNING, logger=app.logger.name):
        app.test_client().get("/slow")
    assert not caplog.records
    assert "Server-Timing" in app.test_client().get("/").headers


@pytest.mark.parametrize("bad", [-1, "fast", None, True, float("nan")])
def test_bad_threshold_is_refused_when_the_extension_starts(bad):
    app = flask.Flask(__name__)
    app.config["SLOW_REQUEST_MS"] = bad
    with pytest.raises(ValueError, match="SLOW_REQUEST_MS"):
        RequestTiming(app)


def test_error_responses_have_the_header_too():
    r = make().test_client().get("/missing")
    assert r.status_code == 404 and "Server-Timing" in r.headers


def test_existing_server_timing_values_are_kept():
    app = make()

    @app.route("/db")
    def db():
        resp = flask.make_response("ok")
        resp.headers["Server-Timing"] = "db;dur=5"
        return resp

    value = app.test_client().get("/db").headers["Server-Timing"]
    assert "db;dur=5" in value and "app;dur=" in value
