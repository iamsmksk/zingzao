# Trail

Condensed index of everything logged in this project. Generated: do not edit by hand.
Status: chain verified, 14 entries
Head hash: `5d4662a292d4979a` (commit this file to Git to pin the history)

Agents read `.zing/ACTIVE.md` first (capped at about 700 tokens). Look things up: `node .zing/trail.js list --kind bug --q word`, `node .zing/trail.js show BUG-0001`, `node .zing/trail.js verify`

## Bugs (1)
- **BUG-0001** · 2026-12-21 07:00 · you · Request ids break in edge cases

## Implementation (2)
- **IMP-0002** · 2026-12-21 07:01 · swarm-builder · Swarm: Fix this bug from the project's trail (BUG-0001): Request ids break in edge cases  tests/test_request_id_ext.py lists the cases that (→ run:run-mxwlm02t-a6pi, file:CHANGES.rst, file:docs/patterns/requestid.rst, file:src/flask/request_id.py)
- **IMP-0001** · 2026-12-21 06:59 · swarm-builder · Swarm: Build this plan item from the project's trail (SPC-0001): Request IDs on every response  Every response should carry a request id so (→ run:run-mxwlj301-kglx, file:CHANGES.rst, file:docs/patterns/index.rst, file:docs/patterns/requestid.rst, file:src/flask/request_id.py)

## Independent reviews (2)
- **REV-0002** · 2026-12-21 07:01 · swarm-reviewer · Swarm review: Fix this bug from the project's trail (BUG-0001): Request ids break in edge cases  tests/test_request_id_ext.py lists the case
- **REV-0001** · 2026-12-21 06:59 · swarm-reviewer · Swarm review: Build this plan item from the project's trail (SPC-0001): Request IDs on every response  Every response should carry a request

## Spec parts (1)
- **SPC-0001** · 2026-12-21 06:56 · you · Request IDs on every response

## Claims (who is working on what) (3)
- **CLM-0003** · 2026-12-21 07:00 · swarm · swarm takes BUG-0001 (build) (→ BUG-0001)
- **CLM-0002** · 2026-12-21 06:58 · swarm · swarm takes SPC-0001 (build) (→ SPC-0001)
- **CLM-0001** · 2026-12-21 06:56 · swarm · swarm takes SPC-0001 (build) (→ SPC-0001)

## Status changes (1)
- **STA-0001** · 2026-12-21 06:57 · swarm · CLM-0001 is now released

## Loop steps (1)
- **LOOP-0001** · 2026-12-21 06:55 · you · Loop moved to plan

## Notes (3)
- **NOTE-0003** · 2026-12-21 07:01 · swarm-tester · Swarm tests passed in the sandbox
- **NOTE-0002** · 2026-12-21 06:59 · swarm-tester · Swarm tests passed in the sandbox
- **NOTE-0001** · 2026-12-21 06:55 · zingzao · Harness set up for this folder

