"""Health and readiness endpoints: ``/healthz`` and ``/readyz``.

``/healthz`` answers 200 as long as the app can serve requests. ``/readyz`` runs
the registered checks at the same time and answers 503 if any of them fails or
takes longer than ``READY_CHECK_TIMEOUT`` seconds (default 2).

Checks have an application context but no request context. ``/readyz`` includes
the text of a check's exception in its response, so keep secrets out of those
messages or restrict who can reach the endpoint.
"""

from __future__ import annotations

import contextlib
import inspect
import threading
import time
import typing as t
import weakref

from flask import current_app
from flask import has_app_context
from flask import jsonify
from flask import request

if t.TYPE_CHECKING:  # pragma: no cover
    from flask import Flask
    from flask import Response

_EXTENSION_KEY = "health"
# The private key flask.timing keeps a request's start time under.
_TIMING_START_KEY = "flask.timing_start"

_Check = t.Callable[[], object]
_F = t.TypeVar("_F", bound=_Check)


class _Run:
    """One execution of a check in its own thread and app context."""

    def __init__(self, app: Flask, func: _Check) -> None:
        self.done = threading.Event()
        # Stays in place if the thread ends without recording a result.
        self.error: str | None = "check stopped without a result"
        # A daemon, so a hung check does not keep the process from exiting.
        self.thread = threading.Thread(
            target=self._execute, args=(app, func), daemon=True
        )

    def _execute(self, app: Flask, func: _Check) -> None:
        try:
            with app.app_context():
                # Calling an ``async def`` check directly only makes a
                # coroutine, which is true without any of its body running.
                result = app.ensure_sync(func)()

                # ensure_sync only sees ``async def`` functions, not for
                # example a lambda that returns a coroutine.
                if inspect.isawaitable(result):
                    if inspect.iscoroutine(result):
                        result.close()

                    self.error = "check returned an awaitable that was not run"
                else:
                    self.error = None if result else "check returned a false result"
        except BaseException as e:
            # Nothing may escape: the thread's excepthook would print it.
            self.error = type(e).__name__

            # The exception's own __str__ may raise too.
            with contextlib.suppress(BaseException):
                self.error = f"{self.error}: {e}"
        finally:
            self.done.set()

    @property
    def running(self) -> bool:
        return not self.done.is_set() and self.thread.is_alive()

    def result(self, deadline: float) -> str | None:
        """Wait until the deadline. Return ``None`` on success, or the error."""
        if self.done.wait(max(0.0, deadline - time.monotonic())):
            return self.error

        return "timed out" if self.thread.is_alive() else self.error


class _State:
    """What one app holds: its settings, its own checks and their latest runs."""

    def __init__(self, owner: Health, timeout: float) -> None:
        self.owner = owner
        self.timeout = timeout
        self.checks: dict[str, _Check] = {}
        self.runs: dict[str, _Run] = {}


class Health:
    """Add ``/healthz`` and ``/readyz`` to an app, both under ``url_prefix``.

    Register readiness checks with :meth:`check`. A check passes if it returns
    a true value, and fails if it returns a false one or raises. Checks run in
    threads with an application context but no request context. The text of an
    exception is shown in the ``/readyz`` response.

    ``READY_CHECK_TIMEOUT`` is read and checked once, by :meth:`init_app`.
    """

    def __init__(self, app: Flask | None = None, url_prefix: str = "") -> None:
        self.url_prefix = url_prefix.rstrip("/")
        self._checks: dict[str, _Check] = {}
        self._apps: weakref.WeakSet[Flask] = weakref.WeakSet()
        self._lock = threading.Lock()

        if app is not None:
            self.init_app(app)

    def init_app(self, app: Flask) -> None:
        state = app.extensions.get(_EXTENSION_KEY)

        if state is not None:
            if state.owner is self:
                return

            raise RuntimeError("Another Health is already set up on this app.")

        timeout = app.config.setdefault("READY_CHECK_TIMEOUT", 2)

        # The range check is false for NaN and infinity.
        if (
            isinstance(timeout, bool)
            or not isinstance(timeout, (int, float))
            or not 0 < timeout <= threading.TIMEOUT_MAX
        ):
            raise ValueError(
                "READY_CHECK_TIMEOUT must be a number of seconds, more than 0,"
                f" not {timeout!r}."
            )

        app.add_url_rule(
            f"{self.url_prefix}/healthz", "health_healthz", self._healthz
        )
        app.add_url_rule(f"{self.url_prefix}/readyz", "health_readyz", self._readyz)
        app.extensions[_EXTENSION_KEY] = _State(self, timeout)

        with self._lock:
            self._apps.add(app)

    def check(self, name: str) -> t.Callable[[_F], _F]:
        """Register the decorated function as the readiness check ``name``.

        Inside the application context of an app this object is set up on, the
        check belongs to that app only. Outside of one, every app set up with
        this object runs it.

        The function takes no arguments. It has an application context but no
        request context, and the text of an exception it raises is shown in the
        ``/readyz`` response.

        :raises ValueError: if the name is already taken.
        """

        def decorator(func: _F) -> _F:
            with self._lock:
                app = current_app._get_current_object() if has_app_context() else None

                if app is not None and app in self._apps:
                    checks = app.extensions[_EXTENSION_KEY].checks
                    taken = name in checks or name in self._checks
                else:
                    checks = self._checks
                    taken = name in checks or any(
                        name in other.extensions[_EXTENSION_KEY].checks
                        for other in self._apps
                    )

                if taken:
                    raise ValueError(f"A check named {name!r} is already registered.")

                checks[name] = func

            return func

        return decorator

    def _run_checks(self) -> dict[str, str | None]:
        """Run the current app's checks and map each name to its error."""
        app = current_app._get_current_object()
        state: _State = app.extensions[_EXTENSION_KEY]
        deadline = time.monotonic() + state.timeout
        results: dict[str, str | None] = {}
        runs: dict[str, _Run] = {}

        # One run per check at a time, so probes of a hung check don't pile up
        # threads. A later probe waits for the run that is already going.
        with self._lock:
            for name, func in {**self._checks, **state.checks}.items():
                run = state.runs.get(name)

                if run is None or not run.running:
                    run = _Run(app, func)

                    try:
                        run.thread.start()
                    except RuntimeError as e:
                        results[name] = f"could not start the check: {e}"
                        continue

                    state.runs[name] = run

                runs[name] = run

        for name, run in runs.items():
            results[name] = run.result(deadline)

        return results

    @staticmethod
    def _skip_timing() -> None:
        # Health endpoints must not log, and a slow request would make
        # flask.timing warn. Without a start time it skips the request. This
        # relies on its private key, and the response gets no Server-Timing
        # header.
        request.environ.pop(_TIMING_START_KEY, None)

    def _healthz(self) -> Response:
        self._skip_timing()
        response = jsonify(status="ok")
        response.headers["Cache-Control"] = "no-store"
        return response

    def _readyz(self) -> Response:
        self._skip_timing()
        checks: dict[str, dict[str, t.Any]] = {}
        ready = True

        for name, error in self._run_checks().items():
            if error is None:
                checks[name] = {"ok": True}
            else:
                checks[name] = {"ok": False, "error": error}
                ready = False

        response = jsonify(status="ready" if ready else "not ready", checks=checks)
        response.status_code = 200 if ready else 503
        response.headers["Cache-Control"] = "no-store"
        return response
