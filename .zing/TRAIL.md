# Trail

Condensed index of everything logged in this project. Generated: do not edit by hand.
Status: chain verified, 94 entries
Head hash: `f6beb75346ee51c3` (commit this file to Git to pin the history)

Agents read `.zing/ACTIVE.md` first (capped at about 700 tokens). Look things up: `node .zing/trail.js list --kind bug --q word`, `node .zing/trail.js show BUG-0001`, `node .zing/trail.js verify`

## Bugs (5)
- **BUG-0005** · 2026-12-24 15:51 · claude · Bandit state grows without limit and is rewritten on every tick and result (→ file:matchmaker/bandit.py)
- **BUG-0004** · 2026-12-24 15:51 · claude · A player in a pending match can queue again and be matched twice (→ file:matchmaker/api.py)
- **BUG-0003** · 2026-12-24 15:51 · claude · Build tab never shows trail status changes (→ file:matchmaker/ui_api.py, file:tests/test_ui_project.py)
- **BUG-0002** · 2026-12-24 15:51 · claude · Matching mixes far-apart skill groups even when each group could fill a match (→ file:matchmaker/core.py)
- **BUG-0001** · 2026-12-22 22:55 · you · Tests use fakeredis, not a real Redis

## Implementation (41)
- **IMP-0041** · 2026-12-24 17:08 · claude · BUG-0005: MM-23, bandit state keeps only the last 200 closed ids (→ BUG-0005, file:matchmaker/bandit.py)
- **IMP-0040** · 2026-12-24 17:08 · claude · BUG-0004: MM-22, a player in an open match cannot queue again (→ BUG-0004, file:matchmaker/api.py)
- **IMP-0039** · 2026-12-24 17:08 · claude · BUG-0003: Build tab reads status lines the way the trail writes them (→ BUG-0003, file:matchmaker/ui_api.py)
- **IMP-0038** · 2026-12-24 16:56 · claude · MM-21: matches only within 600 MMR; fixes BUG-0002 (→ BUG-0002, file:matchmaker/core.py, file:spec.md)
- **IMP-0037** · 2026-12-22 23:39 · swarm · Agents finished task zingzao-matchmaker-zu7: Make the tests pass: the matchmaker UI and its JSON endpoints (→ bead:zingzao-matchmaker-zu7, run:run-mxz0h5pz-5eo2)
- **IMP-0036** · 2026-12-22 23:39 · swarm · Agents finished task zingzao-matchmaker-zu7: Make the tests pass: the matchmaker UI and its JSON endpoints (→ bead:zingzao-matchmaker-zu7, run:run-mxz0h5pz-5eo2)
- **IMP-0035** · 2026-12-22 23:39 · swarm-builder · Swarm: Do this task from the project's task list (zingzao-matchmaker-zu7): Make the tests pass: the matchmaker UI and its JSON endpoints  Bu (→ run:run-mxz0h5pz-5eo2, file:.hypothesis/constants/5efbec63369bd32d, file:.hypothesis/constants/b70eefa26fcaec67, file:matchmaker/README.md, file:matchmaker/api.py, file:matchmaker/ui/index.html, file:matchmaker/ui_api.py)
- **IMP-0034** · 2026-12-22 23:32 · swarm · Agents finished task zingzao-matchmaker-45v: Write the tests for: the matchmaker UI and its JSON endpoints (→ bead:zingzao-matchmaker-45v, run:run-mxz09cwz-qcx5)
- … 33 older in `.zing/trail/impl.md`

## Gate results (6)
- **GATE-0006** · 2026-12-24 17:07 · claude · lint: passed
- **GATE-0005** · 2026-12-24 17:07 · claude · tests: passed
- **GATE-0004** · 2026-12-24 16:56 · claude · lint: passed
- **GATE-0003** · 2026-12-24 16:56 · claude · tests: passed
- **GATE-0002** · 2026-12-24 16:50 · claude · lint: passed
- **GATE-0001** · 2026-12-24 16:50 · claude · tests: FAILED (exit 1)

## Independent reviews (13)
- **REV-0013** · 2026-12-22 23:39 · swarm-reviewer · Swarm review: Do this task from the project's task list (zingzao-matchmaker-zu7): Make the tests pass: the matchmaker UI and its JSON endpoi
- **REV-0012** · 2026-12-22 23:32 · swarm-reviewer · Swarm review: Do this task from the project's task list (zingzao-matchmaker-45v): Write the tests for: the matchmaker UI and its JSON endpoi
- **REV-0011** · 2026-12-22 23:23 · swarm-reviewer · Swarm review: Fix this bug from the project's trail (BUG-0001): Tests use fakeredis, not a real Redis  tests/api_support.py builds the API t
- **REV-0010** · 2026-12-22 22:48 · swarm-reviewer · Swarm review: Do this task from the project's task list (zingzao-matchmaker-4vc): Make the tests pass: Serve the matchmaker as a FastAPI ser
- **REV-0009** · 2026-12-22 22:44 · swarm-reviewer · Swarm review: Do this task from the project's task list (zingzao-matchmaker-cdc): Write the tests for: Serve the matchmaker as a FastAPI ser
- **REV-0008** · 2026-12-22 22:41 · swarm-reviewer · Swarm review: Do this task from the project's task list (zingzao-matchmaker-ai3): Make the tests pass: Let a Thompson Sampling bandit learn
- **REV-0007** · 2026-12-22 22:36 · swarm-reviewer · Swarm review: Do this task from the project's task list (zingzao-matchmaker-hmu): Write the tests for: Let a Thompson Sampling bandit learn
- **REV-0006** · 2026-12-22 22:32 · swarm-reviewer · Swarm review: Do this task from the project's task list (zingzao-matchmaker-ea8): Make the tests pass: Run a simulated queue over time with
- … 5 older in `.zing/trail/review.md`

## Spec parts (1)
- **SPC-0001** · 2026-12-22 21:58 · you · Write spec.md for the matchmaker

## Claims (who is working on what) (3)
- **CLM-0003** · 2026-12-22 23:19 · swarm · swarm takes BUG-0001 (build) (→ BUG-0001)
- **CLM-0002** · 2026-12-22 22:55 · swarm · swarm takes BUG-0001 (build) (→ BUG-0001)
- **CLM-0001** · 2026-12-22 21:58 · swarm · swarm takes SPC-0001 (build) (→ SPC-0001)

## Status changes (8)
- **STA-0008** · 2026-12-24 17:08 · unknown · BUG-0005 is now fixed
- **STA-0007** · 2026-12-24 17:08 · unknown · BUG-0004 is now fixed
- **STA-0006** · 2026-12-24 17:08 · unknown · BUG-0003 is now fixed
- **STA-0005** · 2026-12-24 16:56 · unknown · BUG-0002 is now fixed
- **STA-0004** · 2026-12-22 23:23 · swarm · BUG-0001 is now fixed
- **STA-0003** · 2026-12-22 23:19 · swarm · CLM-0003 is now released
- **STA-0002** · 2026-12-22 22:55 · swarm · CLM-0002 is now released
- **STA-0001** · 2026-12-22 22:00 · swarm · CLM-0001 is now released

## Loop steps (1)
- **LOOP-0001** · 2026-12-22 21:57 · you · Loop moved to plan

## Notes (16)
- **NOTE-0016** · 2026-12-24 17:04 · git-hook · Commit 7aa0576: BUG-0003 Build status from trail status lines; BUG-0004 MM-22 no queueing while in an open match; BUG-0005 MM-23 bounded ban (→ commit:7aa0576e2602, file:docs/ui-spec.md, file:matchmaker/api.py, file:matchmaker/bandit.py, file:matchmaker/ui_api.py, file:spec.md)
- **NOTE-0015** · 2026-12-24 16:53 · git-hook · Commit af12ed2: MM-21: players in one match are within 600 MMR; fixes mixed skill groups (BUG-0002); empty HDEL guard (→ commit:af12ed2869dc, file:matchmaker/api.py, file:matchmaker/core.py, file:matchmaker/ui/index.html, file:spec.md, file:tests/support.py)
- **NOTE-0014** · 2026-12-22 23:39 · swarm-tester · Swarm tests passed in the sandbox
- **NOTE-0013** · 2026-12-22 23:32 · swarm-tester · Swarm work was deployed without running tests
- **NOTE-0012** · 2026-12-22 23:23 · swarm-tester · Swarm tests passed in the sandbox
- **NOTE-0011** · 2026-12-22 22:48 · swarm-tester · Swarm tests passed in the sandbox
- **NOTE-0010** · 2026-12-22 22:44 · swarm-tester · Swarm work was deployed without running tests
- **NOTE-0009** · 2026-12-22 22:41 · swarm-tester · Swarm tests passed in the sandbox
- … 8 older in `.zing/trail/note.md`

