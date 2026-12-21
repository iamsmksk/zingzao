# Independent reviews

Newest first. Full details; the index is in TRAIL.md.

### REV-0002 · 2026-12-21T07:01:56+05:30 · swarm-reviewer
**Swarm review: Fix this bug from the project's trail (BUG-0001): Request ids break in edge cases  tests/test_request_id_ext.py lists the case**

The change meets the goal. Only the three allowed files changed, and no tests or dependencies were touched. In `init_app`, `_before_request` is inserted at index 0 and both hooks are skipped if already registered. That makes the id available to earlier-registered hooks and makes a second `init_app` call safe. `_before_request` is a staticmethod, so `self._before_request` returns the same function each time and the `in` check works. Dot-only ids such as `..` are replaced with a fresh uuid. `RequestIDFilter` keeps a `request_id` already on the record. Storing the id in `request.environ` as well as `g` lets a copied request context in a thread see it. `get_request_id()` reads the environ first and falls back to `g`. A reviewing agent ran the tests and reported that they pass, so the bug fixer's unconfirmed thread fix is now confirmed. I did not run the tests myself. The docs and CHANGES ent

hash: `5d4662a292d4`

### REV-0001 · 2026-12-21T06:59:56+05:30 · swarm-reviewer
**Swarm review: Build this plan item from the project's trail (SPC-0001): Request IDs on every response  Every response should carry a request**

I read the test file and the spec, and checked the diff against both. I did not run the tests myself. The handoff says another agent ran them and they passed. src/flask/request_id.py matches the spec. It uses `re.fullmatch` on `[A-Za-z0-9._-]{1,64}`, and a bad or missing id is silently replaced with `uuid4().hex`. `before_request` sets `g.request_id`. `after_request` generates an id if `g` has none, then assigns the header once, so 404s and handled 500s carry it. The header name is read at request time, so renaming it to X-Trace sends only that header. `get_request_id` returns None outside a request, and `RequestIDFilter` sets `record.request_id` to the id or '-'. It adds no dependency and logs nothing. The docs page, the toctree entry and the CHANGES.rst entry are present and consistent with the code. Only the four allowed files changed, and no existing test was touched. The :mod: and :

hash: `204a58d69736`
