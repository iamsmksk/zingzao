"""Request ids, JSON logs, timing, health checks and rate limiting together."""

from __future__ import annotations

import logging
import time
import typing as t

from werkzeug.exceptions import TooManyRequests

from flask import Flask
from flask import request
from flask import Response
from flask.health import Health
from flask.jsonlog import JSONFormatter
from flask.ratelimit import RateLimiter
from flask.request_id import RequestID
from flask.request_id import RequestIDFilter
from flask.timing import RequestTiming


def create_app(stream: t.TextIO | None = None) -> Flask:
    """Create the example app, writing its log lines to ``stream``.

    The default stream is ``sys.stderr``. Apps made by this function share one
    logger, so the logs of all of them go to the stream of the latest call.
    """
    app = Flask(__name__)
    # Low, so that /work shows the warning. Set before RequestTiming reads it.
    app.config["SLOW_REQUEST_MS"] = 100
    _set_up_logging(app, stream)

    RequestID(app)
    RequestTiming(app)
    health = Health(app)
    limiter = RateLimiter(app)

    @health.check("example")
    def example_check() -> bool:
        # A real check would ping a database or another service.
        return True

    @app.route("/")
    @limiter.limit("5/minute")
    def index() -> dict[str, str]:
        return {"message": "Hello"}

    @app.route("/work")
    def work() -> dict[str, str]:
        app.logger.info("Doing some slow work")
        time.sleep(0.2)
        return {"message": "Done"}

    # RateLimiter logs nothing itself.
    @app.errorhandler(429)
    def too_many_requests(error: TooManyRequests) -> Response:
        app.logger.warning("Rate limit exceeded: %r", request.path)
        return t.cast(Response, error.get_response())

    return app


def _set_up_logging(app: Flask, stream: t.TextIO | None) -> None:
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JSONFormatter())
    handler.addFilter(RequestIDFilter())
    # Replace Flask's default handler and any from an earlier call, so that
    # each record is written once.
    app.logger.handlers = [handler]
    app.logger.setLevel(logging.INFO)
    app.logger.propagate = False
