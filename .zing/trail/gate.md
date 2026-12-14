# Gate results

Newest first. Full details; the index is in TRAIL.md.

### GATE-0002 · 2026-12-13T16:15:41+05:30 · demo
**Tests: passed**

Command: node --test

✔ add puts a new todo at the end with the next id (1.5458ms)
✔ add ignores empty text (0.1651ms)
✔ toggle flips done and flips it back (0.2584ms)
✔ remove drops only that todo (0.1846ms)
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 104.3361

hash: `cba547b9d853`

### GATE-0001 · 2026-12-13T16:15:40+05:30 · demo
**Tests: FAILED (exit 1)**

Command: node --test

      at Test.run (node:internal/test_runner/test:1382:25)
      at Test.processPendingSubtests (node:internal/test_runner/test:960:18)
      at Test.postRun (node:internal/test_runner/test:1522:19)
      at Test.run (node:internal/test_runner/test:1447:12)
      at async Test.processPendingSubtests (node:internal/test_runner/test:960:7) {
    generatedMessage: true,
    code: 'ERR_ASSERTION',
    actual: true,
    expected: false,
    operator: 'strictEqual',
    diff: 'simple'
  }

hash: `14e57c89739c`
