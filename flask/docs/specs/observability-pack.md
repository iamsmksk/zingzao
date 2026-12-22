# Observability pack for Flask (spec, written by the person)

Goal: five small, independent pieces that make a Flask app easy to run in production, working together through the request id.

## Order and dependencies
1. Types fix for `request_id.py` (Flask's own mypy settings are strict). Everything after it builds on that module.
2. `flask.jsonlog.JSONFormatter` - one JSON object per log line.
3. `flask.timing.RequestTiming` - `Server-Timing` header, slow request warning.
4. `flask.health.Health` - `/healthz` and `/readyz` with concurrent, time-limited checks.
5. `flask.ratelimit.RateLimiter` - per client fixed window, thread safe, bounded memory.
6. `examples/observability/app.py` - all pieces together (`create_app(stream=...)`).
7. Docs and changelog.

## Rules for every piece
- Tests in `tests/test_<name>.py` are written first and are the contract. Never edit them to make code pass.
- Only standard library and Flask. No new dependency.
- New code must pass `ruff check` and `mypy` with the repository's settings (the `lint` and `types` gates).
- Every error response (404, 429, 500, 503) carries `X-Request-ID`.
- Anything shared between requests must be safe for threads.
- Health endpoints are never rate limited and never produce log lines.

## Decisions already made
- Time is UTC, ISO 8601 with a trailing `Z`.
- Rate limit window is fixed (not sliding); `Retry-After` is whole seconds, at least 1.
- A hung readiness check is abandoned after `READY_CHECK_TIMEOUT` (default 2 s) and reported as `timed out`.
- `SLOW_REQUEST_MS` default 1000; 0 turns the warning off; bad values are refused when the extension starts.
