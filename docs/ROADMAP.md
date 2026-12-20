# ZingZao roadmap and status

This maps the Hermes-inspired wish list to what the code does today. **Read this before starting any work, so finished things are not rebuilt.**
Status words: **Done** (built and tested), **Partly** (some of it exists), **Planned** (agreed, in the build order below), **Skipped** (on purpose, with the reason).

ZingZao is IDE-only: the Board and the agents are driven from the hub inside the editor, and things only run while the editor is open.
Agents work on a copy of the project and nothing changes in the real project until the person approves.

## Build order (agreed)

| # | What | Status |
|---|------|--------|
| 1 | Plan limits meter in the hub and the Coach, warning before a run, team size line | Built in 0.71.0; the meter, Check now and the warnings were removed in 0.75.0 at the person's request. The team size line and the quiet queue/repeat pause near a limit stay |
| 2 | This roadmap file | **Done** |
| 3 | Checks with no AI, with job history and a failure notice | **Done** (0.72.0) |
| 4 | Per-file restore | **Done** (0.73.0) |
| 5 | Per-agent pause, resume, kill; tokens and cost per agent | **Done** (0.74.0) |
| 6 | Skill curator: success rates, stale and archived skills, improvements the person approves | Not now (the person chose to build only #7 for now) |
| 7 | Parallel builders (planner splits, each piece in its own copy, merge, test; default 3; cost preview) | **Done** (0.76.0) |
| 9 | Draft only: brainstorm, plan or spec with part of the team, then save or carry on in chat | **Done** (0.77.0) |
| 10 | MCP from the hub: find (short list, GitHub link, added sources), add, remove, and use per task | **Done** (0.77.0) |
| 11 | Choose which agents work on a task; several skills per task; Use in chat on MCP rows | **Done** (0.78.0) |
| 12 | Project map for agents (compact file tree and function names, built with no AI, so agents skip exploring) | **Tried and removed** (0.79.2): measured on Flask, it made runs cost more, not less |
| 8 | Worker adapter for Codex and Gemini, provider fallback, multiple boards, URL attachments | Not now (the person chose to build only #7 for now; later as needed) |

## Phase 1: foundation

| Item | Status | Where / note |
|------|--------|--------------|
| File attachments on a task | Done (0.70.0) | `cardmeta.attach`, card Details |
| URL attachments | Not now | |
| Bulk task operations | Done (0.70.0) | `bulk.js`: priority, snooze, hold, release. No bulk delete, the Board has no single delete either |
| Idempotent task creation, duplicate detection | Done (0.70.0) | `dupes.js` |
| Completion contracts | Done | "done when", "must not change", "stop and ask me if", files allowed |
| Structured task metadata | Done | `cardmeta.js` |
| Multiple project boards | Partly | one Board per project folder; several boards in one folder is not built |
| Persistent task state | Done | beads or trail, `cards.json`, queue; saved by write-then-rename (`safewrite.js`) |
| Task execution attempt history | Done | every run kept, timeline, compare versions |
| Separate task and run lifecycle | Done | a task (card) has many runs |
| Per-agent cost, tokens, duration, errors | Done (0.74.0) | "What each agent used" table in the run view: tokens in and out, cost, time, calls. Tokens are what Claude Code reports; the practice agents report none |
| Per-file restore, file history, checkpoints | Done for approved runs (0.73.0) | "Put one file back" on a run, from the run's own backup; the change after every round is kept too. A general file history outside runs is not built |
| Skill usage tracking | Done | Harness shows used and idle |
| Skill success rate, staleness, versions, suggestions, approval | Not now | skipped for the moment |
| Deterministic recurring checks, script-only jobs, job history, failure notices | Done (0.72.0) | `checks.js`, `recur.runCheck`; a command the person approved runs when the task comes due; a pass keeps it done, a failure brings it back and the agents start only if asked |

## Phase 2: orchestration

| Item | Status | Where / note |
|------|--------|--------------|
| Durable queue that survives restarts | Done | `queue.js`; the next task starts only after the person approves the last, on purpose |
| Automatic dispatch of eligible tasks | Partly | the queue and "start it by itself" repeats; needs the editor open |
| Priorities | Done | |
| Dependencies and dependency-aware scheduling | Partly | beads "only after"; Blocked moves back to To do by itself; the queue skips tasks that are waiting |
| Multiple concurrent projects | Partly | each folder has its own runs; up to 2 runs at once per setting |
| Automatic task decomposition | Partly | "Have an idea": questions, then tasks with dependencies, the person approves; no graph view; circular check not verified |
| Genuinely parallel builders, isolated copies | Done (0.76.0) | `team_build`: pieces with dependencies run in rounds, at most 3 together by default (2 to 6), each in its own copy, merged, then tested; a price preview in Details |
| Per-agent cancel and pause | Done (0.74.0) | Pause, Carry on and Stop it per working agent (Claude runs only) |
| Nested delegation | Skipped | multiplies spend; the roadmap itself says not to prioritise it |
| Independent reviewer, builder cannot approve own work | Done | the person approves; a separate reviewer and tester run first |
| Review and rework cycles, limited | Done | rounds 1 to 6 per task, stops early if a round changed nothing |
| Review approval before merging | Done | "Merge it for me" still asks |
| Bounded retries, failure types | Done | usage limit, budget, and others |
| Circuit breakers | Done | failing cards park; repeating tasks stop starting by themselves after 3 failures in a row |
| Heartbeats, stalled agents, abandoned tasks, reclaiming | Done | watchdog, claim expiry |
| Recover and resume interrupted runs | Done | LangGraph checkpoints; Retry and resume |

## Phase 3: agent management

| Item | Status | Note |
|------|--------|------|
| Individual pause, resume, kill | Done (0.74.0) | pause freezes the agent's program and everything it started; stop keeps the run's finished steps so Retry carries on |
| Global and per-project concurrency | Partly | 1 or 2 runs at once; 2 to 6 builders at once inside one run (0.76.0) |
| Configurable timeout, automatic resume | Partly | stall watchdog and retry; the timeout is not a setting |
| Agent profiles (researcher, planner, builder, reviewer, tester) | Partly | roles, custom agents with instructions, a model per role; per-role tool permissions Skipped (agents are never given an allowed-tools list, by design) |
| Live execution tree, files being changed, tokens, cost | Partly | the table shows live state, tokens and cost per agent; a tree of parent and child tasks comes with #7 |

## Phase 4: knowledge

| Item | Status | Note |
|------|--------|------|
| Project and user memory, session search | Partly | the Memory tab searches claude-mem; no memory of our own |
| Automatic memory changes | Skipped | the roadmap says not to do unrestricted automatic changes; rules and lessons are approved by the person |
| Skill library, discovery, recommendations | Partly | Skills and Find skills tabs; recommendations not built |
| Project context discovery | Partly | the Harness and the Coach read the project |

## Phase 5 and 6: extensions and scheduling

| Item | Status | Note |
|------|--------|------|
| Worker adapters for Codex, Gemini, custom CLIs | Not now | Claude Code only today |
| MCP | Partly | the harness connects Claude Code, Codex and Gemini to the project search |
| Provider fallback, model routing | Partly | a model per role and per task; fallback when a limit is hit is not built |
| Prompt caching, session continuation | Done by Claude Code itself | |
| GitHub, external databases, custom tools | Skipped for now | |
| Webhooks, an API for outside clients, event triggers, always-on dispatch | Skipped | need something running while the editor is closed; ZingZao is IDE-only |
| One-time and recurring tasks, pause and resume | Done | repeat every N days, off by default |
| Cron expressions | Skipped | day-based repeats are enough so far |
| Automation budgets | Done | per-run and daily spending limits; the queue and repeats pause quietly when Claude reports 90% of a plan limit |

## Phase 7 and 8: safety and differentiators

| Item | Status | Note |
|------|--------|------|
| Checkpoints before risky steps | Partly | agents work on a copy, so the real project is not touched until approval; snapshot after every round |
| Command and file protections | Done | protected files, tests run in a sandbox on Windows |
| Timeouts, CPU, memory limits | Partly | time limits and the sandbox; no CPU or memory caps |
| Human approval for sensitive operations | Done | approval before anything changes, confirmations on risky buttons |
| Verified merging, no unverified work accepted | Done | tests gate, guard checks, review |
| Intelligent recovery (do not repeat finished steps) | Done | resumed runs reuse saved steps |
| Agent quality scores | Not now | the per-agent numbers from 0.74.0 are the base for it |
| Evidence-based completion | Partly | tests, guards and file-scope warnings are checked by programs; "done when" lines are judged in review, not by a program |
| Unified execution timeline | Partly | per-run timeline; parent and child task view comes with #7 |

## Not prioritised (on purpose)

Messaging platforms, voice, an always-on personal assistant, unrestricted automatic memory changes, unlimited nested agents, large default swarms, a separate orchestration runtime.

## Architecture rule

The Board is the control surface. It must not become the engine. Planner, orchestration (queue, runs, retries, recovery, budgets), execution agents, verification and safety, and the knowledge and activity trail stay separate modules.
