# Gate results

Newest first. Full details; the index is in TRAIL.md.

### GATE-0006 · 2026-12-24T17:07:51+05:30 · claude
**lint: passed**

Command: venv/Scripts/python.exe -m ruff check --no-fix matchmaker tests

All checks passed!

hash: `6eae23c053f9`

### GATE-0005 · 2026-12-24T17:07:50+05:30 · claude
**tests: passed**

Command: venv/Scripts/python.exe -m pytest -q -p no:cacheprovider

........................................................................ [ 28%]
........................................................................ [ 56%]
........................................................................ [ 84%]
.........................................                                [100%]
============================== warnings summary ===============================
tests/test_api.py::test_mm01_a_match_read_from_the_api_has_two_full_teams
  venv\Lib\site-packages\fastapi\testclient.py:1: StarletteDeprecationWarning: Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead.
    from starlette.testclient import TestClient as TestClient  # noqa

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
257 passed, 1 warning in 200.84s (0:03:20)

hash: `835fca0ae754`

### GATE-0004 · 2026-12-24T16:56:38+05:30 · claude
**lint: passed**

Command: venv/Scripts/python.exe -m ruff check --no-fix matchmaker tests

All checks passed!

hash: `8e2955f42568`

### GATE-0003 · 2026-12-24T16:56:36+05:30 · claude
**tests: passed**

Command: venv/Scripts/python.exe -m pytest -q -p no:cacheprovider

........................................................................ [ 29%]
........................................................................ [ 58%]
........................................................................ [ 87%]
..............................                                           [100%]
============================== warnings summary ===============================
tests/test_api.py::test_mm01_a_match_read_from_the_api_has_two_full_teams
  venv\Lib\site-packages\fastapi\testclient.py:1: StarletteDeprecationWarning: Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead.
    from starlette.testclient import TestClient as TestClient  # noqa

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
246 passed, 1 warning in 168.45s (0:02:48)

hash: `83d266f5d870`

### GATE-0002 · 2026-12-24T16:50:39+05:30 · claude
**lint: passed**

Command: venv/Scripts/python.exe -m ruff check --no-fix matchmaker tests

All checks passed!

hash: `c9661856bee3`

### GATE-0001 · 2026-12-24T16:50:38+05:30 · claude
**tests: FAILED (exit 1)**

Command: venv/Scripts/python.exe -m pytest -q -p no:cacheprovider

........................................................................ [ 29%]
........................................................................ [ 58%]
........................................................................ [ 87%]
........................

hash: `77ce7405f774`
