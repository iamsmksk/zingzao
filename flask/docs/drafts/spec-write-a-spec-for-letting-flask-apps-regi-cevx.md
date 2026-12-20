For: Write a spec for letting Flask apps register a function that runs once at the first request only (like the old before_first_request). Name the files that change.

Plan:

Add an app-level decorator (e.g. app.before_first_request_once) that registers a function to run exactly once, before the first request is dispatched. Hooks are stored on the app in the sans-io App, and full_dispatch_request runs them when _got_first_request flips from False to True. The old before_first_request was removed in Flask 2.3, so this reuses the same idea under a new name and must not reintroduce the removed API. The hook should run once even under concurrent first requests, and its exceptions should go through the normal error handling path.

- Store the registered hooks list and add the decorator on the sans-io App. Add a list in __init__ next to _got_first_request, and call _check_setup_finished from (src/flask/sansio/app.py)
- Run the hooks once on the first request. In full_dispatch_request, after self._got_first_request = True and before preprocess_request, call each registered hook (src/flask/app.py)
- Add tests for once-only execution, ordering with before_request, late registration raising AssertionError, and an exception in the hook producing a 500 response (tests/test_basic.py, tests/test_user_error_handler.py)
- Document the new decorator and note it in the changelog. (CHANGES.rst, docs/patterns/index.rst)

---

Spec:

# Spec: Run-once first-request hook

## Goal

Let a Flask app register a function that runs exactly once, before the first request is dispatched. This restores the use case of the removed `before_first_request` decorator under a new name. The removed API must not come back under its old name or behavior.

## What it must do

- Add a decorator on the app, proposed name `app.before_first_request_once`, that stores the function in a list on the sans-io `App` (`src/flask/sansio/app.py`).
- Run every registered hook exactly once, on the first request, in registration order.
- Run the hooks inside the existing `try` block of `full_dispatch_request` (`src/flask/app.py`, around line 1047), so that a hook exception goes through the normal error handler and produces a 500 response like any other request error.
- Run the hooks before `preprocess_request`, so that they execute before `before_request` functions. This ordering must be tested.
- Raise `AssertionError` when the decorator is used after the first request, using the existing `_check_setup_finished` method (`src/flask/sansio/app.py`, line 411).
- Guard the run so that concurrent first requests cannot run the hooks twice. Use a lock, because nothing in the current code provides this.

## What it must not do

- Must not reuse the name `before_first_request` or revive the removed `before_app_first_request` blueprint decorator. Both were removed in Flask 2.3 (`CHANGES.rst`, line 202).
- Must not change behavior for apps that do not use the new decorator.
- Must not run hooks before the first request arrives, for example at app creation time.
- Must not run hooks again after a failure. If a hook raises, the spec must say whether later requests retry it. The default should be that it does not.
- Must not add new public dependencies.

## How we will know it is done

- `pytest tests/test_basic.py tests/test_user_error_handler.py` passes, including new tests for:
  - Once-only execution: two or more requests, with the hook called one time.
  - Ordering: the hook runs before a `before_request` function, checked by recording the call order.
  - Late registration: calling the decorator after a request raises `AssertionError`.
  - Hook exception: the response is a 500, and the registered error handler is used if one exists.
  - Concurrency: a test that sends parallel first requests and confirms the hook ran once.
- `CHANGES.rst` has a new entry in the unreleased section.
- `docs/patterns/index.rst` describes the decorator with a short example.
- A reviewer can read `full_dispatch_request` and confirm the hooks run inside the `try` block and after the lock.

## Files likely involved

- `src/flask/sansio/app.py`: hook list in `__init__` next to `_got_first_request` (line 409), and the decorator.
- `src/flask/app.py`: the hook call in `full_dispatch_request` (line 1045 onward).
- `tests/test_basic.py`: once-only, ordering, and late-registration tests.
- `tests/test_user_error_handler.py`: hook exception test.
- `CHANGES.rst`: changelog entry.
- `docs/patterns/index.rst`: documentation. I did not confirm this file exists, so check it first.

## Open questions

- **Is this wanted at all?** `before_first_request` was removed on purpose because it ran unpredictably in multi-process servers. A new decorator with the same idea may be rejected by maintainers. Confirm this with the project before building it.
- **Retry on failure:** if a hook raises, should the next request run it again, or should the failure be final?
- **Per-worker behavior:** with multiple worker processes, each process runs the hooks once. Is that acceptable, and should the docs say so?
- **Name:** is `before_first_request_once` the right name, or should it be something that does not echo the removed API?
- **Lock placement:** should the lock wrap only the hook run, or also block other requests until the hooks finish?
