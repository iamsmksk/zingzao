# Trail

Condensed index of everything logged in this project. Generated: do not edit by hand.
Status: chain verified, 33 entries
Head hash: `d084c466a140822a` (commit this file to Git to pin the history)

Agents read `.zing/ACTIVE.md` first (capped at about 700 tokens). Look things up: `node .zing/trail.js list --kind bug --q word`, `node .zing/trail.js show BUG-0001`, `node .zing/trail.js verify`

## Bugs (1)
- **BUG-0001** · 2026-12-13 16:15 · demo · Toggle only ever sets done to true (→ GATE-0001, file:todo.js)

## Research (1)
- **RES-0001** · 2026-12-13 16:15 · demo · Build list items with textContent, not innerHTML

## Brainstorm ideas (1)
- **IDEA-0001** · 2026-12-13 16:15 · demo · A plain HTML page with all rules in one small module

## Implementation (3)
- **IMP-0003** · 2026-12-13 16:15 · demo · index.html: the page that calls todo.js (→ id:SPC-0004, file:index.html, RES-0001)
- **IMP-0002** · 2026-12-13 16:15 · demo · Fix toggle: flip done instead of setting it (→ BUG-0001, id:SPC-0002, file:todo.js)
- **IMP-0001** · 2026-12-13 16:15 · demo · todo.js: add, toggle and remove, with tests (→ id:SPC-0001, id:SPC-0002, id:SPC-0003, file:todo.js, file:tests/todo.test.js, skill:mattpocock-skills:tdd)

## Memory and chats referred (1)
- **MEM-0001** · 2026-12-13 16:15 · demo · Earlier lesson: keep logic out of the page (→ mem:demo-example)

## Decisions (1)
- **DEC-0001** · 2026-12-13 16:15 · demo · Logic in todo.js, the page only draws (→ IDEA-0001, RES-0001, MEM-0001)

## Gate results (2)
- **GATE-0002** · 2026-12-13 16:15 · demo · Tests: passed
- **GATE-0001** · 2026-12-13 16:15 · demo · Tests: FAILED (exit 1)

## Independent reviews (2)
- **REV-0002** · 2026-12-13 16:15 · demo · SPC-0004 the page works in a browser: fail (→ IMP-0003, file:index.html)
- **REV-0001** · 2026-12-13 16:15 · demo · SPC-0001 to SPC-0003 are covered by tests: pass (→ GATE-0002, file:tests/todo.test.js)

## Project knowledge updates (2)
- **KNOW-0002** · 2026-12-13 16:15 · demo · Explainer: what happens when a todo is ticked (→ file:.onboard/toggle-todo.md)
- **KNOW-0001** · 2026-12-13 16:15 · demo · Project knowledge map written (→ file:docs/project-knowledge/index.md, file:docs/project-knowledge/capabilities/todo-list.md, file:docs/project-knowledge/intent-ledger.md)

## Spec parts (4)
- **SPC-0004** · 2026-12-13 16:15 · demo · Show the list in a web page
- **SPC-0003** · 2026-12-13 16:15 · demo · Remove a todo
- **SPC-0002** · 2026-12-13 16:15 · demo · Mark a todo done or not done
- **SPC-0001** · 2026-12-13 16:15 · demo · Add a todo

## Follow-ups (2)
- **FUP-0002** · 2026-12-13 16:15 · demo · Open index.html in a browser and click through it
- **FUP-0001** · 2026-12-13 16:15 · demo · Save the todos to localStorage

## Code lookups (1)
- **LKP-0001** · 2026-12-13 16:15 · demo · How the tests run in this folder (→ file:.zing/harness.json, file:tests/todo.test.js)

## Session checkpoints (1)
- **SES-0001** · 2026-12-13 16:15 · demo · Checkpoint (end): 32 new entries

## Status changes (1)
- **STA-0001** · 2026-12-13 16:15 · demo · BUG-0001 is now fixed

## Loop steps (9)
- **LOOP-0009** · 2026-12-13 16:15 · demo · Loop moved to learn
- **LOOP-0008** · 2026-12-13 16:15 · demo · Loop moved to log
- **LOOP-0007** · 2026-12-13 16:15 · demo · Loop moved to verify
- **LOOP-0006** · 2026-12-13 16:15 · demo · Loop moved to build
- **LOOP-0005** · 2026-12-13 16:15 · demo · Loop moved to verify
- **LOOP-0004** · 2026-12-13 16:15 · demo · Loop moved to build
- **LOOP-0003** · 2026-12-13 16:15 · demo · Loop moved to verify
- **LOOP-0002** · 2026-12-13 16:15 · demo · Loop moved to build
- … 1 older in `.zing/trail/loop.md`

## Notes (1)
- **NOTE-0001** · 2026-12-13 16:15 · zingzao · Harness set up for this folder

