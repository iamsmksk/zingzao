# Real-world test: ZingZao on Flask

What we did: cloned Flask (about 9,500 lines of source, 41 test files, 491 passing tests) into a separate folder and gave
ZingZao's real Claude agents real jobs on it. Nothing here used the practice runner.

Setup: the tests gate is `python -m pytest -q` from a venv (`.zing/harness.json`), run by ZingZao's sandbox inside the
agents' disposable copy, with `PYTHONPATH=src` so the copy's code is what gets tested.

| # | What we ran | Result |
|---|---|---|
| A | Draft-only: planner alone, "plan Config.get_bool" (haiku) | Answered in 24 s, named the right files (`src/flask/config.py`, `tests/test_config.py`), nothing changed |
| B | Draft-only: planner alone, "show the blueprint in `flask routes`", 2 runs with the map and 2 without | One run failed on a task title 1 letter over its limit (fixed in 0.79.1: over-long text is now cut, not refused); others answered |
| C | Full team (planner, builder, tester, bug fixer, reviewer), sonnet: add `Config.get_bool` | Built, tested in the sandbox (516 pass), reviewed, approved, applied. $0.26 with the map, $0.18 without |
| D | Same team with 3 builders: `flask routes --blueprint` across code, tests, docs, changelog | Split into 2 parts that ran at the same time, merged, 523 tests pass, approved |
| E | Brainstormers with a small local MCP server attached to the task | All three called the server's tool and quoted its answer exactly |
| F | Draft-only spec with a skill attached, then Save as a file | Skill was followed (its marker word appeared); draft saved to `docs/drafts/…md` |
| G | Undo a whole run; stop a run in the middle | Undo put the files back exactly; stop ended the run as "stopped", retry offered, no agent processes left |

## What it found

- **Bug found and fixed (0.79.1):** an agent answer with one text field a few letters too long made the whole run fail.
  Now the text is cut to its limit. Test: `tests/test_parse_clip.py`.
- **The project map does not pay off.** Measured on Flask: with the map a build cost $0.26, without it $0.18; planner and
  reviewer calls cost about twice as much with it, and four small planner runs showed no saving. Claude finds the right files
  by itself quickly enough. The map was removed in 0.79.2.
- Cost of a normal build on a real 9,500-line project: about $0.18 to $0.26 (sonnet), under two minutes.

## Not tested here

Several builders on a bigger task, the debate step, workflows, recurring tasks, and clicking through the Agent hub in the
real editor with these runs (the hub was click-tested against stub data earlier).

## Round 2: a real project, test first (request ids for Flask)

Harness set up in the folder (trail, rules, tests gate, loop goal). Tests written first by the person; cards filled in like the Board form (priority, model, done-when, must-not, only-these-files, agents, skills, builders, rounds).

| Card | What ran | Result |
|---|---|---|
| SPC-0001 spec | brainstorm x3, debate, planner, spec writer (draft only) | Spec in 70 s, $0.47, saved and attached to the card |
| SPC-0001 build | default team, 3 parallel builders, tests-first contract | Built, tested, reviewed, approved in 90 s, $0.68; 528 tests pass; trail logged it |
| BUG-0001 harden | planner, builder, tester, bug fixer, reviewer; 5 of 8 stricter tests failing at the start | Builder failed tests, bug fixer fixed, reviewer passed; 536 tests pass, $0.18 |
| Workflow | custom think step then test step, haiku | Answered, $0.004 |

Found: the saved draft was cut at 20,000 letters, losing the end of the spec (fixed: 150,000). A brainstormer skipped the pinned skill on its own judgment, so pinned skills are advice, not a guarantee. The planner split the build into 3 parts although 4 builders were asked for.

## Round 3: a seven-card epic in dependency order (observability pack)

Order: Beads graph (7 tasks, with "after" links) -> harness gates (tests, lint, types) -> written spec attached to every card -> person's tests first for every module -> each card run in order with its own model and settings.

| Bead | Model | Settings | Cost | Notes |
|---|---|---|---|---|
| Types fix for `request_id.py` | haiku | 5 agents | $0.02 | |
| JSON log formatter | haiku | 5 agents | $0.01 | 2 repair bugs from the types gate ($0.43) |
| Request timing | sonnet | 5 agents | $0.23 | |
| Health endpoints | sonnet | debate, 3 builders, 4 rounds | $1.10 | concurrent time-limited checks |
| Rate limiter | opus | debate, 4 rounds | $1.42 | thread safe, bounded memory |
| Example app | sonnet | 3 builders | $0.49 | all four pieces together |
| Docs + changelog | haiku | planner, builder, reviewer | $0.03 | |

Total about $3.7 (including repairs). Result: 595 tests pass (up from 491), `ruff` clean, `mypy` clean on all five new modules, all seven beads closed, tests written by the person untouched in behavior.

What the test found in ZingZao and our setup:
- A gate that fixes files is dangerous: Flask's ruff config has `fix = true`, so the first lint gate re-sorted imports in the person's tests. Gates must run with `--no-fix`.
- A repair agent asked to touch `pyproject.toml` (outside the card's allowed files) and had to be rejected by the person at approval. The approval screen showed it clearly.
- The suite-wide tester fails every early card when later cards' red tests exist, so gates have to be scoped per card (done by the orchestrator).
- A run can ask for approval more than once (a question, then the final approval); a script or UI must handle both.
- Failing gates become bug cards automatically (the harness loop) and were fixed by the agents.

## Round 4: the parts not tried before

| Part | What we did | Result |
|---|---|---|
| Harness hooks | Installed session, edit-guard, observe and push-gate hooks in the Flask folder | Start/end hooks logged checkpoints in a real Claude chat; the guard refused an edit with no claim (the model explained why) and allowed it once an item was claimed; the push gate ran tests, lint and types before a push |
| Recurring task | Card repeats daily with a check command; day 1 passed and closed; the code was broken on purpose; day 3 the check failed, the card came back with the failure output and the agents started by themselves | The agents found the cause from the failure text alone, fixed it, the check passed again |
| Pinned skill | `zz-style` (a house-style rule) pinned to a build card | planner and builder followed both rules ($0.008). Read-only brainstormers sometimes skip a skill |
| Hub on the real folder | Loaded the real hub page against the Flask folder | 14 cards in the right columns, harness loop/gates/hooks, swarm run with per-agent costs and the pinned skill text, Details form with the card's real settings |

Found and fixed: the tests the agents run in their copy imported the original files when the project is installed in editable mode (so a correct fix looked broken and the agents gave up). A harness gate can now carry `env` settings such as `PYTHONPATH=src` (0.79.4). Also seen: two ZingZao windows (or my script and the editor) both tick recurring cards and can start duplicate runs; a plan item stays in To do after its build is deployed (an "impl" entry is logged and the person closes it).

## Re-running

Needs `ZINGZAO_REPO` (the zingzao repo folder) and `BIGDEMO_DIR` (folder holding `flask/`, `venv/`, `work/`). Round 1: `node scripts/bigdemo.js <name> <agents|-> <haiku|sonnet|-> 0 "<goal>"` (`APPROVE=1` approves). Round 2: `node scripts/cards.js spec`, `node scripts/cards.js build SPC-0001`, `node scripts/cards.js harden BUG-0001`, `node scripts/wf.js`. Put your venv python path in `flask/.zing/harness.json`. Real runs spend Claude usage. `flask/` is the folder as the agents left it, branch `request-id` work included (module `src/flask/request_id.py`, tests, docs).

Round 3: `node scripts/epic.js init` makes the Beads graph, `node scripts/epic.js run` runs the seven cards in order (needs `bd` installed; the `.beads` database is not in this branch).
