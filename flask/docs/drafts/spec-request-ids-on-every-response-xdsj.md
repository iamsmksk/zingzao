For: Build this plan item from the project's trail (SPC-0001): Request IDs on every response

Every response should carry a request id so a person reading the logs can find all lines of one request. Test file tests/test_request_id.py already exists and defines the behavior.

It is done when:
- tests/test_request_id.py passes
- A new module flask/request_id.py with RequestID, RequestIDFilter and get_request_id
- Documented in docs/patterns and CHANGES.rst
Only change these files: src/flask/request_id.py, docs/patterns/requestid.rst, docs/patterns/index.rst, CHANGES.rst

It is done when:
- A written spec exists that a builder can follow without asking questions
- The spec says what to do about a bad incoming id and about error pages
Only change these files: src/flask/request_id.py, docs/patterns/requestid.rst, docs/patterns/index.rst, CHANGES.rst
Do not change or break:
- Change any existing test
- Add a new dependency

Use the skill explain-codebase for this task. Its instructions are in .claude/skills/explain-codebase/SKILL.md in your working folder.

Ideas:

Brainstormer: simplest:
- **Module `src/flask/request_id.py`:** `RequestID(app=None)` has `init_app`, which does `app.config.setdefault("REQUEST_ID_HEADER", "X-Request-ID")` and registers one `before_request` and one `after_request`. `get_request_id()` returns `g.get("request_id")` when `has_request_context()` is true, and `None` otherwise. `RequestIDFilter` is a `logging.Filter` that sets `record.request_id = get_request_id() or "-"` and returns `True`. It uses only stdlib and Flask, so there is no new dependency.
- **Bad incoming id:** In `before_request`, read the configured header. Accept it only if it matches `^[A-Za-z0-9._-]{1,64}$`, so `abc-123_x.y` passes. A missing, empty, over-64-character, or space/`;`/tab-containing value is dropped silently, with no 400 and no log. In that case use `uuid.uuid4().hex`, which is 32 characters. Store the result in `g.request_id`.
- **Response and error pages:** `after_request` sets `response.headers[header] = g.request_id`, and it should guard with `g.get` in case `before_request` never ran. Flask runs `after_request` for 404s and for 500s handled with `PROPAGATE_EXCEPTIONS=False`, so no separate error handler is needed. That covers `test_error_pages_carry_the_id_too`. The header name is read at request time, so `REQUEST_ID_HEADER="X-Trace"` works and the default header is absent.
- **Docs:** Add `docs/patterns/requestid.rst` with a short usage example. It should cover `RequestID(app)` and `init_app`, `REQUEST_ID_HEADER`, the validation rule, and that error pages carry the id. It should also show a log format such as `%(request_id)s` with `RequestIDFilter` added to the handler, not the logger. Add `requestid` to the toctree in `docs/patterns/index.rst`. Add one "Unreleased" line to `CHANGES.rst`.
- **Process:** Run `pytest tests/test_request_id.py`, then the full suite once. Touch only the four listed files and no existing tests. I read the `explain-codebase` skill and skipped it. It writes `.onboard/` files, which conflicts with "do not edit anything", and the contract is already in the test file.

Brainstormer: user:
- **Bad incoming ids:** The tests accept `abc-123_x.y` and reject 65 characters, spaces, `;`, tabs and the empty string. The spec should state one rule: 1–64 characters from letters, digits, `.`, `_` and `-`. Anything else is silently replaced with a fresh 32-character hex id, with no 400 and no warning. A person reading the logs won't see the bad value echoed back, which also blocks log injection.
- **Error pages:** 404 and 500 responses must carry the header too (`test_error_pages_carry_the_id_too`). The spec should say the id is set in a `before_request` hook and the header in `after_request`. If an earlier hook short-circuits, `after_request` should create the id itself, so no response ever lacks one. The 500 case only shows up with `PROPAGATE_EXCEPTIONS=False`, so the docs should say so.
- **Reading the id:**
  - `flask.g.request_id`, `get_request_id()` and the response header must all hold the same value.
  - `get_request_id()` returns `None` outside a request. The log filter puts `"-"` on records made outside a request. Writing `None` or an empty string there would be a trap.
  - The filter must set `record.request_id` on every record. Otherwise a `%(request_id)s` format string raises an error.
- **Setup and config:**
  - `RequestID(app)` and `init_app(app)` both have to work.
  - `REQUEST_ID_HEADER` defaults to `X-Request-ID`. Changing it must replace the header, not add a second one. It is read when `init_app` runs, so setting it afterwards does nothing. The docs should say that.
  - The filter goes on a handler, not a logger, because child loggers skip logger-level filters. The docs example should show `handler.addFilter(...)` and a format string.
- **Boundaries:**
  - Only the four listed files may change, so no existing test is touched. Docs go in `docs/patterns/requestid.rst`, linked from `docs/patterns/index.rst`, plus a `CHANGES.rst` entry.
  - Use only the standard library (`uuid4().hex`, `re`, `logging`), so there are no new dependencies.
  - The explain-codebase skill writes files under `.onboard/`. You said not to edit anything and to reply in bullets, so I skipped that output step.

Brainstormer: risks:
- **Bad incoming ids:** Validate with `re.fullmatch(r"[A-Za-z0-9._-]{1,64}", v)`. Don't use `match` with `$`, because `$` accepts a trailing `\n`. An empty, 65-character, space, `;` or tab value gets replaced by `uuid4().hex`, which is 32 characters. `test_replaces_a_bad_incoming_id` and `test_reuses_a_good_incoming_id` catch this. The spec should say a bad id is silently replaced, not rejected with a 400, and not logged raw.
- **Error pages:** Set `g.request_id` in `before_request` and add the header in `after_request`. Also fall back to generating an id in `after_request` if `g` has none, for example when another hook fails first. A 404 and a handled 500 both go through `after_request`, but only when `PROPAGATE_EXCEPTIONS` is False, which is how the test sets it. `test_error_pages_carry_the_id_too` covers both.
- **Config and `init_app`:** Read `REQUEST_ID_HEADER` inside `init_app`, with the default `X-Request-ID`. Don't read it in `__init__` or at import time. `RequestID()` with no app must be a no-op until `init_app`. `test_header_name_can_be_changed` and `test_init_app_works_later` catch regressions. The first also checks that the default header is absent when it's renamed.
- **Helper and filter outside a request:** `get_request_id()` must return `None` when there's no request context, so use `has_request_context()` and `g.get`, not `g.request_id`. `RequestIDFilter.filter` must set `record.request_id` to `"-"` outside a request and return `True`, or log lines get dropped. `test_helper_is_none_outside_a_request` and `test_log_filter_adds_the_id` check this. The filter test expects exactly `[rid, "-"]`, so the module must not log anything itself.
- **Scope limits:** Only the four listed files may change, with no new dependency (stdlib `uuid`, `re` and `logging` only). The docs and CHANGES edits have no test, so check them by hand. Run the full suite too, to confirm no existing test breaks. I didn't write the skill's `.onboard/` explainer, because you said not to edit anything.

The brainstormers then answered each other (their ideas are anonymous). Where they disagreed matters most.

Idea A after the debate: The spec has one module, src/flask/request_id.py, using only uuid, re, logging and Flask. The rule is `re.fullmatch(r"[A-Za-z0-9._-]{1,64}")`. A missing or invalid incoming id is silently replaced with uuid4().hex, with no 400 and no log. `RequestID(app=None)` has `init_app`, which does `config.setdefault('REQUEST_ID_HEADER','X-Request-ID')` and registers a before_request hook and an after_request hook. before_request stores the id in g.request_id. after_request sets the header, which is read from config at request time, and creates the id if g has none. This covers 404s and handled 500s when PROPAGATE_EXCEPTIONS is False. `get_request_id()` returns g.get('request_id') inside a request context and None outside. `RequestIDFilter` always sets record.request_id, to the id or '-', and returns True. The spec also gives the exact content of docs/patterns/requestid.rst and the toctree entry. It
  Disagrees: Idea B says REQUEST_ID_HEADER is read when init_app runs, so setting it later does nothing. Idea A says it is read at request time. The test only sets the config before RequestID(app), so either design passes. The spec should pick one. I prefer request-time reads with config.setdefault in init_app. That is more forgiving, and the docs then need no warning about ordering.
  Disagrees: Idea A and B say the explain-codebase skill was skipped, or its output step was skipped, because it writes .onboard/. I read SKILL.md. It is a read-and-write explainer skill, and it forbids touching code. It doesn't suit a spec-writing task, and it would write outside the four allowed files. Skipping the write is correct. The reason should be that it conflicts with the file restriction, not that it was just ignored.
  Disagrees: Idea B's claim that 'changing the header must replace it, not add a second one' is a non-issue. No old header is ever set, because the header name is chosen once per request. The real check is the test's assertion that X-Request-ID is absent when X-Trace is configured.
  Disagrees: Idea C says the docs and CHANGES edits have no test, so check them by hand. That is too weak for a spec a builder follows without asking questions. The spec should give the exact toctree entry, the heading of the rst page, and the wording of the CHANGES line, so the builder has nothing left to decide.
  Checked files: tests/test_request_id.py, .claude/skills/explain-codebase/SKILL.md

Idea B after the debate: Write one spec for `src/flask/request_id.py`. `RequestID(app=None)` does nothing until `init_app`. `init_app` calls `setdefault('REQUEST_ID_HEADER', 'X-Request-ID')` and registers one `before_request` and one `after_request`. `before_request` takes the incoming header, keeps it only if `re.fullmatch(r'[A-Za-z0-9._-]{1,64}', v)` matches, and otherwise silently uses `uuid4().hex`. It stores the result in `g.request_id`. `after_request` reads the header name from config at request time. It generates an id if `g` has none, and it sets the header, replacing any existing one, so the header appears once. This covers 404s and handled 500s, but a handled 500 needs `PROPAGATE_EXCEPTIONS=False`, and the docs must say so. `get_request_id()` returns `g.get('request_id')` inside a request context and `None` outside one. `RequestIDFilter` sets `record.request_id = get_request_id() or '-'` on every reco
  Disagrees: Idea A: guarding `after_request` with `g.get` is not enough. If the guard only skips the header when `g` has no id, the response goes out without one, which breaks the 'every response' goal. It has to generate an id in that case.
  Disagrees: Idea B: saying that setting `REQUEST_ID_HEADER` after `init_app` does nothing is a limitation the design doesn't need. I haven't confirmed that the tests need the header name fixed at init time. Looking it up per request with a default fallback is simpler and handles both orders. If the spec does fix it at init time, the docs must say so. I would not make the docs promise either behaviour without checking the test.
  Disagrees: Ideas A and C disagree on when the header name is read: A reads it per request, C reads it only in `init_app`. The spec has to choose one. I would use `setdefault` in `init_app` and read `app.config` per request.
  Disagrees: Ideas A and B: 'Flask runs `after_request` for handled 500s' is only true with `PROPAGATE_EXCEPTIONS=False`, and not when the app is in debug or testing mode. A states this as a general fact. The spec must state the condition, and the docs must too, as B and C do.
  Checked files: named no files, so this is opinion, not something it checked

Idea C after the debate: The spec for `src/flask/request_id.py` has four parts. `RequestID(app=None)` does nothing until `init_app`. `init_app` reads `REQUEST_ID_HEADER` once, defaulting to `X-Request-ID`, and registers one `before_request` and one `after_request`. `before_request` accepts an incoming id only if `re.fullmatch(r"[A-Za-z0-9._-]{1,64}", v)` matches. Otherwise it uses `uuid4().hex`, silently, and stores the result in `g.request_id`. `after_request` sets the header by assignment, so there is no duplicate. It creates an id if `g` has none, so 404s and handled 500s (PROPAGATE_EXCEPTIONS=False) carry the id. `get_request_id()` uses `has_request_context()` and `g.get`, and returns None outside a request. `RequestIDFilter` sets `record.request_id` to the id or `"-"` and returns True. The module logs nothing itself. Docs go in `requestid.rst`, linked from `index.rst`, and show the filter on the handler. Th
  Disagrees: Idea A: `^[A-Za-z0-9._-]{1,64}$` with `$` lets a value like `abc\n` through. That is a log-injection hole, so `fullmatch` is needed.
  Disagrees: Idea A: reading the header name at request time conflicts with Ideas B and C, which read it in `init_app`. The spec has to pick one. I would read it once in `init_app` and say in the docs that changing it later does nothing. Request-time reading is only safe if the test does not depend on the other behaviour, and I haven't checked that.
  Disagrees: Idea A: using `setdefault` on config is fine, but the spec should also say that renaming the header replaces the default header and does not add a second one. A leaves this out.
  Disagrees: Idea A: skipping the skill because it conflicts with 'do not edit' is reasonable, but it should be reported as a skipped step. Idea A's claim that the contract is already in the test file is unverified, since none of us opened it.
  Checked files: named no files, so this is opinion, not something it checked

---

Plan:

The brainstormers disagreed on when REQUEST_ID_HEADER is read. I took request-time reads, with setdefault in init_app, because they work in either setup order and the docs then need no ordering warning. tests/test_request_id.py, which I read, passes either way. I did not run the explain-codebase skill, because it writes .onboard/ files outside the four allowed files. I did read its SKILL.md. After a bad or missing id, after_request still generates one, so every 404 and handled 500 carries the header. A handled 500 needs PROPAGATE_EXCEPTIONS=False.

- Write src/flask/request_id.py using only uuid, re, logging and Flask. RequestID(app=None) does nothing until init_app. init_app does config.setdefault('REQUEST_ (src/flask/request_id.py)
- Write docs/patterns/requestid.rst under the heading 'Request IDs'. Cover RequestID(app) and init_app. Cover REQUEST_ID_HEADER (default X-Request-ID, read per re (docs/patterns/requestid.rst, docs/patterns/index.rst, CHANGES.rst)
- Verify. Run pytest tests/test_request_id.py, then the full suite once to confirm no existing test breaks. Check by hand that the rst renders and the toctree ent

---

Spec:

# Spec: Request IDs on every response (SPC-0001)

## Goal
Every response from a Flask app that uses this feature carries a request id in a header. The same id is available in code and in log lines. A person reading the logs can then find every line that belongs to one request. The contract is `tests/test_request_id.py`, which already exists and must not change.

## What it must do
**Module `src/flask/request_id.py`** (standard library and Flask only) with three public names:

1. **`RequestID(app=None)`**
   - With no app it does nothing until `init_app(app)` is called. `RequestID(app)` and `RequestID()` followed by `init_app(app)` must behave the same.
   - `init_app` does `app.config.setdefault("REQUEST_ID_HEADER", "X-Request-ID")` and registers one `before_request` hook and one `after_request` hook.
   - The header name is read from config at request time, so it works whichever order the app is configured in. Setting it to `X-Trace` replaces the default header. The response must not carry both.

2. **The id for each request (`before_request`)**
   - Read the incoming header.
   - Accept it only if `re.fullmatch(r"[A-Za-z0-9._-]{1,64}", value)` succeeds. Use `fullmatch`, not `match` with `$`, because `$` lets a trailing newline through.
   - **Bad incoming id** means a missing, empty, longer than 64 characters, or containing a space, `;`, tab, or any other character outside that set. It is silently replaced with `uuid.uuid4().hex`, which is 32 characters.
     - Do not return a 400.
     - Do not log the bad value, since echoing it would allow log injection.
   - Store the result in `g.request_id`.

3. **The response (`after_request`)**
   - Set `response.headers[header] = g.request_id`. Assign it so there is only one header.
   - **Error pages:** 404 responses and handled 500 responses must carry the header too. Flask runs `after_request` for both, so no separate error handler is needed.
     - A 500 only becomes a response when `PROPAGATE_EXCEPTIONS` is `False`, which is how the test sets it. The docs must say so.
     - If `g` has no id (for example, an earlier hook failed or short-circuited), `after_request` creates one with `g.get`, so no response ever lacks the header.

4. **`get_request_id()`**
   - Returns the current id, or `None` when there is no request context. Use `has_request_context()` and `g.get`, not `g.request_id`.
   - `g.request_id`, `get_request_id()` and the response header hold the same value within a request.

5. **`RequestIDFilter`** (a `logging.Filter`)
   - Sets `record.request_id = get_request_id() or "-"` on every record and returns `True`. Records made outside a request get `"-"`.
   - The module itself must not log anything. The test expects exactly `[rid, "-"]`.

**Docs**
- `docs/patterns/requestid.rst`, titled "Request IDs". It covers:
  - Both setup styles.
  - `REQUEST_ID_HEADER` and its default.
  - The validation rule and what happens to a bad id.
  - That error pages carry the id, and that a handled 500 needs `PROPAGATE_EXCEPTIONS=False`.
  - A logging example that adds `RequestIDFilter` to the handler with `handler.addFilter(...)`, not to the logger, because child loggers skip logger-level filters. The example uses a `%(request_id)s` format string.
- Add `requestid` to the toctree in `docs/patterns/index.rst`.
- Add one entry to `CHANGES.rst` under the unreleased section.

## What it must not do
- Change or delete any existing test, including `tests/test_request_id.py`.
- Add a dependency. Use only `uuid`, `re` and `logging` plus Flask.
- Edit any file other than the four listed.
- Reject, 400 or log a bad incoming id.
- Leave `record.request_id` unset, or set it to `None` or an empty string. Either would break `%(request_id)s` format strings or hide the problem.
- Run the `explain-codebase` skill. It writes `.onboard/` files, which are outside the four allowed files. I read its `SKILL.md` and used the test file as the contract instead.

## How we will know it is done
1. `pytest tests/test_request_id.py` passes all tests, including the five bad-id cases.
2. The full test suite, run once, shows no new failures.
3. By hand, in a Python shell:
   - A request with `X-Request-ID: abc-123_x.y` returns the same value.
   - A request with a 65-character id returns a fresh 32-character id.
   - A request with `X-Request-ID: ok\n` (a trailing newline, via the WSGI environ) is treated as bad.
4. Docs, checked by eye:
   - `requestid.rst` has a title and valid rst.
   - The toctree entry in `index.rst` resolves.
   - The `CHANGES.rst` line sits in the unreleased section.
5. `git status` or a file listing shows only the four allowed files changed. This folder is not a git repository, so compare file timestamps instead.

## Files likely involved
- `src/flask/request_id.py` (new)
- `docs/patterns/requestid.rst`
