"""End to end: the four pieces working together in examples/observability/app.py (written first, by the person)."""
import importlib.util
import io
import json
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parent.parent / "examples" / "observability" / "app.py"


@pytest.fixture
def made():
    spec = importlib.util.spec_from_file_location("obs_example", APP)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    stream = io.StringIO()
    app = mod.create_app(stream=stream)
    return app, stream


def lines(stream):
    return [json.loads(x) for x in stream.getvalue().splitlines() if x.strip()]


def test_every_response_has_id_and_timing(made):
    app, _ = made
    r = app.test_client().get("/", headers={"X-Request-ID": "e2e-1"})
    assert r.status_code == 200 and r.headers["X-Request-ID"] == "e2e-1" and r.headers["Server-Timing"].startswith("app;dur=")


def test_log_lines_are_json_with_the_request_id(made):
    app, stream = made
    app.test_client().get("/work", headers={"X-Request-ID": "e2e-2"})
    got = [x for x in lines(stream) if x["request_id"] == "e2e-2"]
    assert got and all(x["time"].endswith("Z") for x in got)


def test_rate_limited_requests_are_logged_and_still_traceable(made):
    app, stream = made
    c = app.test_client()
    codes = [c.get("/", headers={"X-Request-ID": f"r{n}"}).status_code for n in range(7)]
    assert codes[:5] == [200] * 5 and codes[5:] == [429, 429]
    r = c.get("/", headers={"X-Request-ID": "blocked-1"})
    assert r.status_code == 429 and r.headers["X-Request-ID"] == "blocked-1"
    warn = [x for x in lines(stream) if x["request_id"] == "blocked-1" and x["level"] == "WARNING"]
    assert warn and "rate" in warn[0]["message"].lower()


def test_health_endpoints_are_never_rate_limited_or_noisy(made):
    app, stream = made
    c = app.test_client()
    assert all(c.get("/healthz").status_code == 200 for _ in range(30))
    assert not [x for x in lines(stream) if "healthz" in json.dumps(x)]


def test_readiness_reports_the_example_check(made):
    app, _ = made
    data = app.test_client().get("/readyz").get_json()
    assert data["status"] == "ready" and "example" in data["checks"]


def test_slow_route_is_flagged_in_the_log(made):
    app, stream = made
    app.test_client().get("/work", headers={"X-Request-ID": "slow-e2e"})
    slow = [x for x in lines(stream) if x["request_id"] == "slow-e2e" and "slow" in x["message"].lower()]
    assert slow
