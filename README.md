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

## Re-running this

1. Clone Flask (or use `flask/` here), make a venv next to it, `pip install -e flask pytest asgiref`.
2. Put your venv python path in `flask/.zing/harness.json` (the tests gate).
3. `set ZINGZAO_REPO=<this repo>` and `set BIGDEMO_DIR=<folder with flask/, venv/, work/>`, then
   `node scripts/bigdemo.js <name> <agents,comma|-> <haiku|sonnet|-> <0|1> "<goal>" ['{"cardBuilders":3}']`.
   Set `APPROVE=1` to approve the run when it waits. `scripts/mcp-motto.js` is the tiny MCP server used in test E.
Real Claude runs spend your Claude usage. `flask/` carries the changes the agents made (`Config.get_bool`) and a saved draft in `flask/docs/drafts/`.
