Request IDs
===========

When a busy application writes many log lines, it is hard to tell which
lines belong to the same request.  The :mod:`flask.request_id` module
gives every request an id, sends it back in a response header, and makes
it available to your code and to the logging system.

Setting Up
----------

Pass the application straight to :class:`~flask.request_id.RequestID`::

    from flask import Flask
    from flask.request_id import RequestID

    app = Flask(__name__)
    RequestID(app)

Or create the extension first and attach it later, which is handy with
:doc:`application factories <appfactories>`::

    request_id = RequestID()

    def create_app():
        app = Flask(__name__)
        request_id.init_app(app)
        return app

Both styles behave the same way.  Every response then carries a header
with the id of the request.

The id is set before any other ``before_request`` function, even ones
registered earlier, so they can read it with ``get_request_id()``.
Calling ``init_app`` more than once on the same app is safe; the hooks
are only added once.

Configuration
-------------

``REQUEST_ID_HEADER``
    The name of the header that carries the id.  It defaults to
    ``X-Request-ID``.  The name is read when a request is handled, so it
    works whether you set it before or after the extension is set up.

Renaming the header replaces the default one, so only one header is sent::

    app.config["REQUEST_ID_HEADER"] = "X-Trace"

With this setting responses carry ``X-Trace`` and no ``X-Request-ID``.

Incoming Ids
------------

If the incoming request already has an id in this header (for example
from a proxy), it is reused so the same id follows the request through
several services.  It is only reused if it is 1 to 64 characters long and
made up of letters, digits, ``.``, ``_`` and ``-``.  An id made only of
dots, such as ``..``, is refused too.

Anything else, such as an empty value, a value that is too long, or one
that contains spaces, semicolons or newlines, is silently replaced with a
fresh 32 character hex id (a ``uuid4``).  The request is not rejected
with a 400 error and the bad value is not logged.  This keeps clients
from injecting fake lines into your logs.

Error Pages
-----------

The header is added to error responses too.  A 404 response carries it,
and so does a 500 response that your application handled.  Note that an
unhandled exception only becomes a response when ``PROPAGATE_EXCEPTIONS``
is ``False``.  When it is ``True`` (the default in testing and debug
mode) the exception propagates and no response is created.

Reading the Id
--------------

Use :func:`~flask.request_id.get_request_id` to read the id of the
current request::

    from flask.request_id import get_request_id

    @app.route("/")
    def index():
        app.logger.info("handling request %s", get_request_id())
        return "Hello"

Inside a request it returns the id.  Outside a request it returns
``None``.

Logging
-------

To put the id into every log line, add a
:class:`~flask.request_id.RequestIDFilter` to the log handler and use
``%(request_id)s`` in the format string::

    import logging
    from flask.request_id import RequestIDFilter

    handler = logging.StreamHandler()
    handler.addFilter(RequestIDFilter())
    handler.setFormatter(logging.Formatter(
        "%(asctime)s [%(request_id)s] %(levelname)s %(name)s: %(message)s"
    ))
    app.logger.addHandler(handler)

Add the filter to the handler with ``handler.addFilter(...)``, not to the
logger.  A filter on a logger is skipped for records that come from its
child loggers, while a filter on a handler sees every record that the
handler receives.

Log records made outside of a request get ``-`` as their id, so the
format string never fails.  A record that already has a ``request_id``
keeps it.
