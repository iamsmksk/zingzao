# Trail

Condensed index of everything logged in this project. Generated: do not edit by hand.
Status: chain verified, 49 entries
Head hash: `e5c163eb1db2ca47` (commit this file to Git to pin the history)

Agents read `.zing/ACTIVE.md` first (capped at about 700 tokens). Look things up: `node .zing/trail.js list --kind bug --q word`, `node .zing/trail.js show BUG-0001`, `node .zing/trail.js verify`

## Bugs (1)
- **BUG-0001** · 2026-12-16 09:57 · builder · Toggle only ever sets done to true (→ GATE-0001, file:todo.js)

## Research (1)
- **RES-0001** · 2026-12-16 09:57 · demo · Build list items with textContent, not innerHTML

## Brainstorm ideas (1)
- **IDEA-0001** · 2026-12-16 09:57 · demo · A plain HTML page with all rules in one small module

## Implementation (3)
- **IMP-0003** · 2026-12-16 09:57 · builder · index.html: the page that calls todo.js (→ id:SPC-0004, file:index.html, RES-0001)
- **IMP-0002** · 2026-12-16 09:57 · builder · Fix toggle: flip done instead of setting it (→ BUG-0001, id:SPC-0002, file:todo.js)
- **IMP-0001** · 2026-12-16 09:57 · builder · todo.js: add, toggle and remove, with tests (→ id:SPC-0001, id:SPC-0002, id:SPC-0003, file:todo.js, file:tests/todo.test.js, skill:mattpocock-skills:tdd)

## Memory and chats referred (1)
- **MEM-0001** · 2026-12-16 09:57 · demo · Earlier lesson: keep logic out of the page (→ mem:demo-example)

## Decisions (2)
- **DEC-0002** · 2026-12-16 09:57 · you · Answer to QST-0001 (→ QST-0001)
- **DEC-0001** · 2026-12-16 09:57 · demo · Logic in todo.js, the page only draws (→ IDEA-0001, RES-0001, MEM-0001)

## Gate results (2)
- **GATE-0002** · 2026-12-16 09:57 · builder · Tests: passed
- **GATE-0001** · 2026-12-16 09:57 · builder · Tests: FAILED (exit 1)

## Independent reviews (2)
- **REV-0002** · 2026-12-16 09:57 · reviewer · SPC-0004 the page works in a browser: fail (→ IMP-0003, file:index.html)
- **REV-0001** · 2026-12-16 09:57 · reviewer · SPC-0001 to SPC-0003 are covered by tests: pass (→ GATE-0002, id:SPC-0001, id:SPC-0002, id:SPC-0003, file:tests/todo.test.js)

## Project knowledge updates (2)
- **KNOW-0002** · 2026-12-16 09:57 · demo · Explainer: what happens when a todo is ticked (→ file:.onboard/toggle-todo.md)
- **KNOW-0001** · 2026-12-16 09:57 · demo · Project knowledge map written (→ file:docs/project-knowledge/index.md, file:docs/project-knowledge/capabilities/todo-list.md, file:docs/project-knowledge/intent-ledger.md)

## Spec parts (4)
- **SPC-0004** · 2026-12-16 09:57 · demo · Show the list in a web page
- **SPC-0003** · 2026-12-16 09:57 · demo · Remove a todo
- **SPC-0002** · 2026-12-16 09:57 · demo · Mark a todo done or not done
- **SPC-0001** · 2026-12-16 09:57 · demo · Add a todo

## Follow-ups (2)
- **FUP-0002** · 2026-12-16 09:57 · reviewer · Open index.html in a browser and click through it
- **FUP-0001** · 2026-12-16 09:57 · builder · Save the todos to localStorage

## Claims (who is working on what) (6)
- **CLM-0006** · 2026-12-16 09:57 · reviewer · reviewer takes IMP-0003 (review) (→ IMP-0003)
- **CLM-0005** · 2026-12-16 09:57 · reviewer · reviewer takes IMP-0002 (review) (→ IMP-0002)
- **CLM-0004** · 2026-12-16 09:57 · builder · builder takes SPC-0004 (build) (→ SPC-0004)
- **CLM-0003** · 2026-12-16 09:57 · builder · builder takes SPC-0003 (build) (→ SPC-0003)
- **CLM-0002** · 2026-12-16 09:57 · builder · builder takes SPC-0002 (build) (→ SPC-0002)
- **CLM-0001** · 2026-12-16 09:57 · builder · builder takes SPC-0001 (build) (→ SPC-0001)

## Questions for you (2)
- **QST-0002** · 2026-12-16 09:57 · reviewer · Is a manual click-through enough for the page, or do you want a browser test?
- **QST-0001** · 2026-12-16 09:57 · builder · Where should the todos be saved?

## Code lookups (1)
- **LKP-0001** · 2026-12-16 09:57 · demo · How the tests run in this folder (→ file:.zing/harness.json, file:tests/todo.test.js)

## Session checkpoints (1)
- **SES-0001** · 2026-12-16 09:57 · demo · Checkpoint (end): 48 new entries

## Status changes (8)
- **STA-0008** · 2026-12-16 09:57 · reviewer · CLM-0006 is now released
- **STA-0007** · 2026-12-16 09:57 · reviewer · CLM-0005 is now released
- **STA-0006** · 2026-12-16 09:57 · builder · CLM-0004 is now released
- **STA-0005** · 2026-12-16 09:57 · builder · CLM-0003 is now released
- **STA-0004** · 2026-12-16 09:57 · builder · CLM-0002 is now released
- **STA-0003** · 2026-12-16 09:57 · builder · CLM-0001 is now released
- **STA-0002** · 2026-12-16 09:57 · demo · BUG-0001 is now fixed
- **STA-0001** · 2026-12-16 09:57 · you · QST-0001 is now answered

## Loop steps (9)
- **LOOP-0009** · 2026-12-16 09:57 · demo · Loop moved to learn
- **LOOP-0008** · 2026-12-16 09:57 · demo · Loop moved to log
- **LOOP-0007** · 2026-12-16 09:57 · demo · Loop moved to verify
- **LOOP-0006** · 2026-12-16 09:57 · demo · Loop moved to build
- **LOOP-0005** · 2026-12-16 09:57 · demo · Loop moved to verify
- **LOOP-0004** · 2026-12-16 09:57 · demo · Loop moved to build
- **LOOP-0003** · 2026-12-16 09:57 · demo · Loop moved to verify
- **LOOP-0002** · 2026-12-16 09:57 · demo · Loop moved to build
- … 1 older in `.zing/trail/loop.md`

## Notes (1)
- **NOTE-0001** · 2026-12-16 09:57 · zingzao · Harness set up for this folder

