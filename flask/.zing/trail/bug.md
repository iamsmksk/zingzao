# Bugs

Newest first. Full details; the index is in TRAIL.md.

### BUG-0006 · 2026-12-22T20:28:18+05:30 · you
**Add flask.slug.slugify**

Make tests/test_slug.py pass with a new module src/flask/slug.py. Follow the pinned skill.

hash: `305789a90088`

### BUG-0005 · 2026-12-22T16:37:58+05:30 · harness
**Gate types fails after jsonlog**

Run: <path> -m mypy src/flask/request_id.py src/flask/jsonlog.py
Output:
src\flask\request_id.py:42: error: Unused "type: ignore" comment 
[unused-ignore]
                record.request_id = get_request_id() or "-"  # type: ignor...
                ^~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~...
Found 1 error in 1 file (checked 2 source files)

hash: `9efaca93feab`

### BUG-0004 · 2026-12-22T16:37:11+05:30 · harness
**Gate lint fails after jsonlog**

Run: <path> -m ruff check --no-fix src/flask examples/observability
Output:
UP017 [*] Use `datetime.UTC` alias
  --> src\flask\jsonlog.py:42:64
   |
41 |     def format(self, record: logging.LogRecord) -> str:
42 |         created = dt.datetime.fromtimestamp(record.created, tz=dt.timezone.utc)
   |                                                                ^^^^^^^^^^^^^^^
43 |         data: dict[str, t.Any] = {
44 |             self._key("time"): created.isoformat(timespec="milliseconds").replace(
   |
help: Convert to `datetime.UTC` alias
   |
41 |     def format(self, record: logging.LogRecord) -> str:
   -         created = dt.datetime.fromtimestamp(record.created, tz=dt.timezone.utc)
42 +         created = dt.datetime.fromtimestamp(record.created, tz=dt.UTC)
43 |         data: dict[str, t.Any] = {
   |

Found 1 error.
[*] 1 fixable with `--fix`.

hash: `a6abaae5c5dc`

### BUG-0003 · 2026-12-22T16:33:52+05:30 · harness
**Gate types fails after types**

Run: <path> -m mypy src/flask/request_id.py
Output:
src\flask\request_id.py:42: error: Unused "type: ignore" comment 
[unused-ignore]
                record.request_id = get_request_id() or "-"  # type: ignor...
                ^~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~...
Found 1 error in 1 file (checked 1 source file)

hash: `e5dd44bdb262`

### BUG-0002 · 2026-12-22T16:22:51+05:30 · harness
**Gate lint fails after types**

Run: <path> -m ruff check src tests examples
Output:
  assert r.headers.getlist("X-Request-ID") == [r.headers["X-Request-ID"]]
36 |     assert len(app.before_request_funcs[None]) == 1 and len(app.after_request_funcs[None]) == 1
   |                                                                                         ^^^^^^^

E501 Line too long (103 > 88)
  --> tests\test_request_id_ext.py:75:89
   |
73 |     app = flask.Flask(__name__)
74 |     RequestID(app)
75 |     app.add_url_rule("/s", "s", lambda: flask.Response((x for x in ["a", "b"]), mimetype="text/plain"))
   |                                                                                         ^^^^^^^^^^^^^^^
76 |     r = app.test_client().get("/s", headers={"X-Request-ID": "s-1"})
77 |     assert r.headers["X-Request-ID"] == "s-1" and r.get_data() == b"ab"
   |


Fixed 6 errors:
- tests\test_health.py:
    1 × I001 (unsorted-imports)
- tests\test_jsonlog.py:
    1 × I001 (unsorted-imports)
- tests\test_ratelimit.py:
    1 × I001 (unsorted-imports)
- tests\test_request_id.py:
    1 × I001 (unsorted-imports)
- tests\test_request_id_ext.py:
    1 × I001 (unsorted-imports)
- tests\test_timing.py:
    1 × I001 (unsorted-imports)

Found 25 errors (6 fixed, 19 remaining).

hash: `e0f15a75801c`

### BUG-0001 · 2026-12-21T07:00:37+05:30 · you
**Request ids break in edge cases**

tests/test_request_id_ext.py lists the cases that fail today. Fix the code, never the tests.

hash: `0f938beb7f9f`
