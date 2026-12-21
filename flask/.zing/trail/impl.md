# Implementation

Newest first. Full details; the index is in TRAIL.md.

### IMP-0002 · 2026-12-21T07:01:55+05:30 · swarm-builder
**Swarm: Fix this bug from the project's trail (BUG-0001): Request ids break in edge cases  tests/test_request_id_ext.py lists the cases that**

All the fixes are in src/flask/request_id.py. (1) Register `_before_request` at the front of `app.before_request_funcs[None]`, so user hooks registered earlier still see the id. (2) Make `init_app` idempotent by skipping registration when the hooks are already present. (3) Make `RequestIDFilter` keep a `request_id` already on the record. (4) Reject ids made up only of dots, such as '..'. The async, thread, streaming and header-case tests probably pass already, so run them to confirm. Then update the docs and changelog.

Refs: run:run-mxwlm02t-a6pi, file:CHANGES.rst, file:docs/patterns/requestid.rst, file:src/flask/request_id.py

hash: `edef07b8ceef`

### IMP-0001 · 2026-12-21T06:59:56+05:30 · swarm-builder
**Swarm: Build this plan item from the project's trail (SPC-0001): Request IDs on every response  Every response should carry a request id so**

The test file already defines the behavior and currently fails at import because flask.request_id doesn't exist. Follow TDD: run tests/test_request_id.py to confirm it fails, write the module, then run it again. The header name is read per request, and REQUEST_ID_HEADER is set with setdefault in init_app. Incoming ids are checked with re.fullmatch(r'[A-Za-z0-9._-]{1,64}'). A bad id is silently replaced by uuid4().hex. after_request generates an id if g has none. After that, write the docs and the changelog line, and run the full suite. Only the four allowed files change.

Refs: run:run-mxwlj301-kglx, file:CHANGES.rst, file:docs/patterns/index.rst, file:docs/patterns/requestid.rst, file:src/flask/request_id.py

hash: `c832fd575743`
