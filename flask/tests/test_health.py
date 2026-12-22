"""Contract for flask.health.Health."""
import threading
import time

from flask.health import Health

import flask


def make(**config):
    app = flask.Flask(__name__)
    app.config.update(config)
    health = Health(app)
    return app, health


def test_healthz_is_always_ok():
    app, _ = make()
    r = app.test_client().get("/healthz")
    assert r.status_code == 200 and r.get_json() == {"status": "ok"}


def test_readyz_with_no_checks_is_ready():
    app, _ = make()
    r = app.test_client().get("/readyz")
    assert r.status_code == 200 and r.get_json()["status"] == "ready"


def test_a_passing_check_is_listed():
    app, health = make()
    health.check("db")(lambda: True)
    data = app.test_client().get("/readyz").get_json()
    assert data["checks"]["db"]["ok"] is True


def test_a_false_check_makes_it_503():
    app, health = make()
    health.check("db")(lambda: True)
    health.check("cache")(lambda: False)
    r = app.test_client().get("/readyz")
    assert r.status_code == 503
    data = r.get_json()
    assert data["status"] == "not ready"
    assert data["checks"]["db"]["ok"] is True and data["checks"]["cache"]["ok"] is False


def test_an_exception_is_a_failure_with_its_text():
    app, health = make()

    @health.check("db")
    def db():
        raise RuntimeError("connection refused")

    r = app.test_client().get("/readyz")
    assert r.status_code == 503
    assert "connection refused" in r.get_json()["checks"]["db"]["error"]


def test_checks_run_at_the_same_time():
    app, health = make()
    for name in ("a", "b", "c"):
        health.check(name)(lambda: time.sleep(0.3) or True)
    start = time.perf_counter()
    r = app.test_client().get("/readyz")
    assert r.status_code == 200
    assert time.perf_counter() - start < 0.8


def test_a_hanging_check_times_out_and_fails():
    app, health = make(READY_CHECK_TIMEOUT=0.2)
    release = threading.Event()
    health.check("stuck")(lambda: release.wait(5))
    start = time.perf_counter()
    r = app.test_client().get("/readyz")
    took = time.perf_counter() - start
    release.set()
    assert r.status_code == 503 and took < 1.5
    assert "timed out" in r.get_json()["checks"]["stuck"]["error"]


def test_checks_see_the_app_context():
    app, health = make()
    seen = []
    health.check("ctx")(lambda: seen.append(flask.current_app.name) or True)
    app.test_client().get("/readyz")
    assert seen == [app.name]


def test_prefix_can_be_set():
    app = flask.Flask(__name__)
    Health(app, url_prefix="/internal")
    c = app.test_client()
    assert c.get("/internal/healthz").status_code == 200 and c.get("/healthz").status_code == 404


def test_duplicate_check_names_are_refused():
    import pytest

    _, health = make()
    health.check("db")(lambda: True)
    with pytest.raises(ValueError, match="db"):
        health.check("db")(lambda: True)


def test_responses_are_not_cacheable():
    app, _ = make()
    for path in ("/healthz", "/readyz"):
        assert "no-store" in app.test_client().get(path).headers["Cache-Control"]
