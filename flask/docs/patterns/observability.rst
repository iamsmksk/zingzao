Observability
=============

Four small, independent pieces make a Flask app easier to run in
production. Each one is a separate module that uses only the standard
library and Flask. They work together through the request id from
:doc:`requestid`.

- ``flask.jsonlog.JSONFormatter`` writes one JSON object per log line.
- ``flask.timing.RequestTiming`` adds a ``Server-Timing`` header and logs
  a warning for slow requests.
- ``flask.health.Health`` adds ``/healthz`` and ``/readyz`` endpoints with
  readiness checks.
- ``flask.ratelimit.RateLimiter`` limits how often each client can call a
  view.

Set up the request id first, so that every log line and response can
carry it::

    from flask import Flask
    from flask.request_id import RequestID, RequestIDFilter

    app = Flask(__name__)
    RequestID(app)

JSON Logs
---------

``JSONFormatter`` writes each log record as one JSON object on one line.
Set it on a handler::

    import logging
    from flask.jsonlog import JSONFormatter
    from flask.request_id import RequestIDFilter

    handler = logging.StreamHandler()
    handler.addFilter(RequestIDFilter())
    handler.setFormatter(JSONFormatter())
    app.logger.addHandler(handler)

Add ``RequestIDFilter`` to the handler, not to the logger. The formatter
reads the ``request_id`` that the filter sets on each record. Without the
filter, ``request_id`` is always ``"-"``.

Each line has these keys:

``time``
    The UTC time in ISO 8601 format with millisecond precision and a
    trailing ``Z``, for example ``2026-12-22T10:15:30.123Z``.
``level``
    The level name, such as ``INFO``.
``logger``
    The name of the logger.
``message``
    The formatted message.
``request_id``
    The id of the request, or ``"-"`` when the record was not made during
    a request.
``exc``
    The traceback text. It is only present when the record has exception
    information.

Values passed with ``extra=`` are copied to the object as extra keys.
A value that JSON cannot store is written as its ``repr``. A built-in key
wins over an extra field with the same name. Line breaks inside values,
including the Unicode characters U+0085, U+2028 and U+2029, are escaped,
so each record stays on one physical line.

To rename the built-in keys, pass a mapping to ``JSONFormatter``::

    JSONFormatter(keys={"message": "msg", "time": "ts"})

Keys that are not in the mapping keep their names.

.. _observability-request-timing:

Request Timing
--------------

``RequestTiming`` times each request. It adds a ``Server-Timing`` header
to every response::

    from flask.timing import RequestTiming

    RequestTiming(app)

The header looks like ``Server-Timing: app;dur=12.345``, where the
duration is in milliseconds. If a response already has a
``Server-Timing`` header, the ``app`` entry is added to it.

Requests that take longer than ``SLOW_REQUEST_MS`` also log a warning on
``app.logger``. The warning names the path, the duration and the request
id::

    Slow request: '/report' took 1523.4 ms (request id 3f9c...)

The path is shown with ``repr``, so a path with line breaks cannot add
fake lines to the log.

Request timing settings
~~~~~~~~~~~~~~~~~~~~~~~

``SLOW_REQUEST_MS``
    The threshold in milliseconds. The default is ``1000``. Set it to
    ``0`` to turn off the warning. The value is checked once, when
    ``RequestTiming`` is set up on the app. It must be a number of
    milliseconds that is ``0`` or more. A boolean, a negative number, NaN
    or infinity raises ``ValueError`` at that point.

.. _observability-health:

Health Endpoints
----------------

``Health`` adds two endpoints::

    from flask.health import Health

    health = Health(app)

    @health.check("database")
    def database_ok():
        return db.session.execute(text("SELECT 1")) is not None

``/healthz``
    Always answers ``200`` with ``{"status": "ok"}`` while the app can
    serve requests. It does not run any checks.

``/readyz``
    Runs every registered check and answers ``200`` with
    ``{"status": "ready", ...}`` if they all pass. Otherwise it answers
    ``503`` with ``{"status": "not ready", ...}``. The ``checks`` object
    gives each check a result. A passing check shows ``{"ok": true}``. A
    failing check shows ``{"ok": false, "error": "..."}``.

Both endpoints set ``Cache-Control: no-store``. Pass ``url_prefix`` to
``Health`` to move them, for example ``Health(app, url_prefix="/ops")``.

A check passes if it returns a true value. It fails if it returns a false
value or raises an exception. The ``error`` text is the exception's type
and message, such as ``ValueError: bad config``, or the text
``check returned a false result``.

Checks run at the same time, each in its own thread. Each one has an
application context but no request context. A check that is still
running when the time limit ends is reported as ``timed out``. A check
that is already running is not started again, so repeated probes do not
pile up threads.

A check name can be used only once for an app. ``@health.check`` raises
``ValueError`` if the name is already taken.

Health settings
~~~~~~~~~~~~~~~

``READY_CHECK_TIMEOUT``
    The time limit for all checks together, in seconds. The default is
    ``2``. The value is checked once, when ``Health`` is set up on the
    app. It must be a number of seconds that is more than ``0`` and no
    more than the limit of ``threading.TIMEOUT_MAX``. Anything else
    raises ``ValueError``.

Security note: the text of an exception is included in the ``/readyz``
response. Keep secrets, such as connection strings and passwords, out of
exception messages. Or restrict who can reach ``/readyz``.

Rate Limiting
-------------

``RateLimiter`` limits each client to a number of requests in a fixed
window::

    from flask.ratelimit import RateLimiter

    limiter = RateLimiter(app)

    @app.route("/search")
    @limiter.limit("10/minute")
    def search():
        return "results"

Put ``@limiter.limit`` below ``@app.route``, which must be the outermost
decorator. Otherwise the route calls the view without the limit.

The spec is a count and a unit, written as ``"<count>/<unit>"``. The unit
is ``second``, ``minute`` or ``hour``, and the count must be 1 or more. A
bad spec raises ``ValueError`` when the decorator is applied.

A window starts at a client's first request and lasts for one second,
one minute or one hour. Once the client has used its budget, the view
answers ``429``. The response has these headers:

``Retry-After``
    The number of whole seconds to wait, at least ``1``.
``X-RateLimit-Limit``
    The count in the spec.
``X-RateLimit-Remaining``
    The requests left in the current window.

The ``X-RateLimit-*`` headers are also sent on allowed responses.

To exempt a view, mark it with ``@limiter.exempt``. Put it below all
``@limiter.limit`` decorators on that view.

Clients are identified by ``request.remote_addr`` unless you pass
``key_func``. Behind a proxy, that is the proxy's address, shared by
every client. Use ``werkzeug.middleware.proxy_fix.ProxyFix`` so
that ``remote_addr`` is the real client, or give ``key_func`` a function
that reads the client address from a trusted header.

Limits are applied per view. A health endpoint is not limited unless you
decorate it with ``@limiter.limit``.

Rate limiter settings
~~~~~~~~~~~~~~~~~~~~~

``RateLimiter`` does not read any config keys. Its settings are the
arguments to ``RateLimiter``:

``key_func``
    A function that returns the value identifying the client. The default
    is ``request.remote_addr``.
``max_keys``
    The number of client windows to remember for each app, across all
    limits. The default is ``10000``. It must be a whole number of 1 or
    more. When there are more windows than this, the oldest is dropped.
    That client then starts again with a full budget. Choose a value
    well above the number of clients you expect in the longest window.
``clock``
    A function that returns the current time in seconds. The default is
    ``time.monotonic``.

Counts are kept in memory, and each worker process has its own counts.
With four workers, a client can make up to four times the limit. The
counts are protected by a lock, so the limiter is safe to use across
threads.

Using All Four Together
-----------------------

The pieces can be set up in one app::

    import logging
    from flask import Flask
    from flask.health import Health
    from flask.jsonlog import JSONFormatter
    from flask.ratelimit import RateLimiter
    from flask.request_id import RequestID, RequestIDFilter
    from flask.timing import RequestTiming

    app = Flask(__name__)
    app.config["SLOW_REQUEST_MS"] = 500
    app.config["READY_CHECK_TIMEOUT"] = 1

    RequestID(app)
    RequestTiming(app)
    health = Health(app)
    limiter = RateLimiter(app)

    handler = logging.StreamHandler()
    handler.addFilter(RequestIDFilter())
    handler.setFormatter(JSONFormatter())
    app.logger.addHandler(handler)

    @app.route("/search")
    @limiter.limit("30/minute")
    def search():
        return "results"

Configuration Keys
------------------

The four pieces, and the request id they use, read these config keys:

``SLOW_REQUEST_MS``
    Read by ``RequestTiming``. See :ref:`observability-request-timing`.
``READY_CHECK_TIMEOUT``
    Read by ``Health``. See :ref:`observability-health`.
``REQUEST_ID_HEADER``
    Read by ``flask.request_id``. It names the header that carries the
    request id, and it defaults to ``X-Request-ID``. See
    :doc:`requestid`.

``JSONFormatter`` and ``RateLimiter`` read no config keys.
