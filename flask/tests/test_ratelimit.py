"""Contract for flask.ratelimit.RateLimiter (fixed window, per client, thread safe)."""
import threading

import pytest
from flask.ratelimit import RateLimiter

import flask


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def make(spec="3/minute", **kw):
    app = flask.Flask(__name__)
    clock = Clock()
    limiter = RateLimiter(app, clock=clock, **kw)
    app.add_url_rule("/", "i", limiter.limit(spec)(lambda: "ok"))
    return app, clock


def hit(app, ip="1.1.1.1"):
    return app.test_client().get("/", environ_overrides={"REMOTE_ADDR": ip})


def test_allows_up_to_the_limit_then_429():
    app, _ = make("3/minute")
    codes = [hit(app).status_code for _ in range(5)]
    assert codes == [200, 200, 200, 429, 429]


def test_headers_on_allowed_and_blocked_responses():
    app, _ = make("2/minute")
    r1, r2, r3 = hit(app), hit(app), hit(app)
    assert r1.headers["X-RateLimit-Limit"] == "2" and r1.headers["X-RateLimit-Remaining"] == "1"
    assert r2.headers["X-RateLimit-Remaining"] == "0"
    assert r3.status_code == 429 and r3.headers["X-RateLimit-Remaining"] == "0"
    assert 1 <= int(r3.headers["Retry-After"]) <= 60


def test_window_resets_with_the_clock():
    app, clock = make("1/minute")
    assert hit(app).status_code == 200 and hit(app).status_code == 429
    clock.now += 61
    assert hit(app).status_code == 200


def test_retry_after_counts_down():
    app, clock = make("1/minute")
    hit(app)
    clock.now += 45
    assert int(hit(app).headers["Retry-After"]) == 15


def test_each_client_has_its_own_budget():
    app, _ = make("1/minute")
    assert hit(app, "1.1.1.1").status_code == 200
    assert hit(app, "2.2.2.2").status_code == 200
    assert hit(app, "1.1.1.1").status_code == 429


def test_units_second_minute_hour():
    for spec, window in (("1/second", 1), ("1/minute", 60), ("1/hour", 3600)):
        app, clock = make(spec)
        hit(app)
        clock.now += window - 0.5
        assert hit(app).status_code == 429
        clock.now += 1
        assert hit(app).status_code == 200


@pytest.mark.parametrize("bad", ["", "3", "0/minute", "-1/minute", "x/minute", "3/week", "3 per minute", "3/minute/extra"])
def test_bad_specs_are_refused_when_decorating(bad):
    limiter = RateLimiter(flask.Flask(__name__))
    with pytest.raises(ValueError, match="rate"):
        limiter.limit(bad)


def test_custom_key_function():
    app = flask.Flask(__name__)
    limiter = RateLimiter(app, clock=Clock(), key_func=lambda: flask.request.headers.get("X-Api-Key", "anon"))
    app.add_url_rule("/", "i", limiter.limit("1/minute")(lambda: "ok"))
    c = app.test_client()
    assert c.get("/", headers={"X-Api-Key": "a"}).status_code == 200
    assert c.get("/", headers={"X-Api-Key": "b"}).status_code == 200
    assert c.get("/", headers={"X-Api-Key": "a"}).status_code == 429


def test_exactly_the_limit_gets_through_under_many_threads():
    app = flask.Flask(__name__)
    limiter = RateLimiter(app, clock=Clock())
    app.add_url_rule("/", "i", limiter.limit("25/minute")(lambda: "ok"))
    codes = []
    lock = threading.Lock()

    def worker():
        c = app.test_client()
        for _ in range(5):
            code = c.get("/", environ_overrides={"REMOTE_ADDR": "9.9.9.9"}).status_code
            with lock:
                codes.append(code)

    threads = [threading.Thread(target=worker) for _ in range(20)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert len(codes) == 100 and codes.count(200) == 25 and codes.count(429) == 75


def test_memory_is_bounded_by_max_keys():
    app, _ = make("1/minute", max_keys=50)
    for n in range(500):
        hit(app, f"10.0.{n // 250}.{n % 250}")
    assert len(app.extensions["ratelimit"].keys()) <= 50


def test_oldest_keys_are_the_ones_forgotten():
    app, _ = make("1/minute", max_keys=2)
    hit(app, "a"), hit(app, "b"), hit(app, "c")
    assert hit(app, "a").status_code == 200  # forgotten, so allowed again
    assert hit(app, "c").status_code == 429  # still remembered


def test_blocked_response_still_has_the_request_id():
    from flask.request_id import RequestID

    app, _ = make("1/minute")
    RequestID(app)
    hit(app)
    r = hit(app)
    assert r.status_code == 429 and len(r.headers["X-Request-ID"]) == 32


def test_exempt_routes_are_not_counted():
    app = flask.Flask(__name__)
    limiter = RateLimiter(app, clock=Clock())

    @app.route("/free")
    @limiter.exempt
    def free():
        return "ok"

    assert all(app.test_client().get("/free").status_code == 200 for _ in range(20))
