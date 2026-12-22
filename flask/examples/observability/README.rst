Observability Example
=====================

A small app that uses these pieces together:

-   ``flask.request_id`` gives each request an id, returned in the
    ``X-Request-ID`` header.
-   ``flask.jsonlog`` writes the app's log as one JSON object per line.
-   ``flask.timing`` adds a ``Server-Timing`` header and warns about slow
    requests.
-   ``flask.health`` adds health and readiness endpoints.
-   ``flask.ratelimit`` limits how often each client can call a view.


Run
---

From the root of the repository, with Flask installed from this checkout
(``pip install -e .``):

.. code-block:: text

    $ flask --app examples/observability/app.py run


Routes
------

``/``
    Limited to 5 requests per minute for each client. Over the limit it answers
    429 with ``Retry-After`` and logs a warning.

``/work``
    Logs a line and takes about 200 ms. That is over this app's
    ``SLOW_REQUEST_MS`` of 100, so a slow request warning is logged too.

``/healthz``
    Answers 200 while the app can serve requests.

``/readyz``
    Runs the readiness check named ``example``. It answers 200 if every check
    passes and 503 if one does not.

``/healthz`` and ``/readyz`` are not rate limited, and the app's log has no
lines for them. They do not get a ``Server-Timing`` header.


Things to know
--------------

-   Rate limits are counted in memory, so each worker process counts on its
    own. With four workers a client can get up to four times the limit.
-   Clients are told apart by ``request.remote_addr``. Behind a proxy, set up
    ``werkzeug.middleware.proxy_fix.ProxyFix``, or all clients share one limit.
-   The development server started by ``flask run`` writes its own access log
    through the ``werkzeug`` logger. It is not JSON, and it still lists requests
    to the health endpoints.


Test
----

.. code-block:: text

    $ pytest tests/test_observability.py
