# Agent Hub: Harness, Graph and Loop Engineering with Trail + Memory

**Date:** 2026-12-10 · **Status:** v0 built and tested (stdlib Python, no dependencies)
**Update 2026-12-14:** sections 0 to 9 are the original design, written for a Python prototype with a local server. What shipped in ZingZao is a JavaScript version inside the VS Code extension; section 10 says what it does, what changed from this design, and what was added later (multi-agent work, push gate, demo project).
**Builds on:** `commit-memory-mcp-spec.md` (v5) and `commit-memory-implementation-plan.md`. This doc adds the activity trail and the visual control layer. It does not replace the memory server.

---

## 0. Purpose and token economy (the central design rule)

Every other section is judged against this one. A feature, entry type, hook or agent is kept only if it earns its tokens.

### 0.1 What we are creating

A **small, cheap, verifiable memory of work** that lets any agent (or you) pick up a task without redoing it, plus a **window and a set of controls** for you over that work. It is not a second agent runtime, a transcript archive, or an always-on assistant.

### 0.2 What matters most (ranked; this ranking decides every trade-off)

| Rank | Value | Test | Consequence |
|---|---|---|---|
| 1 | **Do not lose or repeat work** | Did a later agent avoid re-researching, re-debugging or re-deciding something because of the trail? | Lookups, decisions and bugs are logged so they can be found; this is what we pay tokens for |
| 2 | **Correctness provable later** | Can an agent check what happened without trusting the author? | Hash chain, gates that run commands, evidence in entries; costs almost no tokens |
| 3 | **You can see and steer it** | Can you tell in under a minute what is done, stuck, overdue? | Hub UI and `ACTIVE.md`; the UI costs **zero model tokens** because it is for you, not the model |
| 4 | **It improves over time** | Do skills and memories get better with use? | Last; reflection and skill drafting are optional and off by default |

Explicitly lower than all four: autonomy breadth (always-on, many channels), extra polish, and logging everything "just in case".

**Please confirm or reorder this table.** It is my proposal from your goals; if your top priority is different (for example live visibility over resume-ability), the budgets below change.

### 0.3 Where tokens go (who pays, and when)

| Bucket | When it is paid | Example here | Control |
|---|---|---|---|
| Always-loaded | Every session start | `ACTIVE.md`, skill descriptions, tool descriptions | Hard cap (0.4) |
| On demand | When an agent asks | `query`, `show`, skill body, `memory_get` | Pointers first, line cap, `--limit` |
| Write time | Each log entry | Title and body text the agent generates | Title and body caps |
| Background | Without being asked | Reflection nudges, consolidation, scheduled runs | Off by default; budgeted if on |
| Delegated contexts | Each subagent or forked context | Researcher, planner, verifier | Fresh context only where it pays (0.5) |
| Research | Web search and page reads | `research` entries | Log once, look up before repeating |

### 0.4 Budgets (measured now vs target)

Token counts here are estimates (about 4 characters per token), measured on the current hub files on 2026-12-10, and meant for comparison, not billing.

| Item | Measured | Target / cap | How it is enforced |
|---|---|---|---|
| `ACTIVE.md` read at every session start | ~506 before capping, **~344 after** (14 entries) | ≤ 700 hard, aim ≤ 400 | Section limits in `write_active`; `verify` warns over 700; size printed in the file |
| `query` result | ~46 per line before, **~23 after** | ≤ 25 per line, 20 lines default | Compact lines; refs only with `--refs`; `--limit` |
| One log entry (md file) | median ~117, max ~229 | body ≤ 150 words by habit | **Hard cap 400 words and 140-character title**; longer detail goes in a file referenced by `file:` (or `--allow-long`) |
| `agent-trail` skill body | ~660 (loaded only when used) | ≤ 700 | Keep the skill short; description stays one line |
| `graph.json` | ~1,700 | Never loaded whole by agents | Agents use `query` and `ACTIVE.md`; the hub reads it |
| `ledger.jsonl` | ~140 per entry | Never read whole | `cost` prints a warning line; use `query` |
| This spec | ~7,500 | Reference only, never auto-loaded | Not named in any hook |
| Per loop spend | Not measured yet | Per-loop `token_budget` in `graph.json` (placeholders: 120,000 / 60,000 / 10,000) | Hub bar turns amber at 80% and red at 100%; stop rule includes the budget |

Comparison point from your commit-memory spec: about 25 tokens per search hit, 200 per search, a brief of at most 300 tokens, handoff under 250. The trail targets the same order of magnitude so both layers together stay small.

The loop budgets are **placeholders** with no data behind them. Replace them after a week of logged spend.

### 0.5 Economy rules (design rules, in priority order)

1. **Deterministic before model.** If a command can decide it (tests, lint, hash check, gate), do not ask a model. Gates and `verify` cost no tokens.
2. **Pointers before bodies.** Return IDs and one-line titles; fetch a body only when needed (same principle as commit-memory).
3. **Log outcomes, not transcripts.** An entry says what was found, decided or changed, with refs. Never paste logs or whole files; reference them.
4. **Look up before you search.** Query the trail (`lookup`, `research`, `bug`) before re-reading the code or the web. This is where the saving comes from.
5. **Fresh contexts only where they pay.** A separate researcher or verifier costs a new context each time. Use one when isolation matters (verification, noisy research), not for small steps.
6. **Cheap model for routine loops, strong model for hard steps.** Put the model choice per node in `graph.json`.
7. **Every loop has an iteration cap and a token budget.** At either limit, stop and escalate; do not start another pass.
8. **Background work is opt-in.** Reflection nudges, consolidation and scheduled runs are off until they show value (0.7).
9. **Humans get zero-token views.** The hub, `ACTIVE.md` generation and `verify` run without a model.

### 0.6 Feature admission test and current verdicts

A feature must answer: which value in 0.2 does it serve, what does it cost in tokens, and what is the cheaper alternative?

| Feature | Serves | Token cost | Verdict |
|---|---|---|---|
| Hash chain and `verify` | Rank 2 | 0 (script) | Keep |
| Gates that run commands | Rank 2 | 0 (script) | Keep, preferred over model review |
| Hub UI (graph, loops, work, trail) | Rank 3 | 0 (for the human) | Keep |
| `ACTIVE.md` | Rank 1, 3 | ~350 per session | Keep, capped |
| `lookup` / `research` / `bug` entries | Rank 1 | Write cost per entry, saves repeats | Keep; value to be measured (0.7) |
| `spec` / `followup` | Rank 1, 3 | Small | Keep |
| Token logging (`--meta tokens=N`) | Rank 3 | Tiny | Keep; numbers are self-reported unless your harness supplies them |
| commit-memory MCP | Rank 1 | ≤ 300 brief plus on-demand | Keep (already budgeted in its spec) |
| Verifier subagent every iteration | Rank 2 | A new context each time | Optional: only at the iteration cap or for risky changes |
| Reflection nudge every N turns | Rank 4 | Extra model calls | Off by default; trial it |
| Hermes as a second always-on agent | Rank 4 | A second model plus background work | Do not adopt; borrow only the zero-token ideas in 1c.3 |
| Skill usage report, `brief --node`, cron checks, FTS5 index | Rank 1, 3 | 0 (scripts) | Planned, class 0 (section 1c.3) |
| Reflection counter, skill-draft follow-ups | Rank 4 | Capped, event-bounded | Planned, class 1, after the above (section 1c.3) |

### 0.7 Measuring practical value (decision rule)

We do not yet know that the trail saves anything. Treat it as a hypothesis and test it, the same way the commit-memory spec does.

- **Baseline arms** on 10-20 real tasks: (A) no trail, (B) `ACTIVE.md` only, (C) full trail with lookups.
- **Measure per task:** tokens used, tool calls, repeated work found (same search or same bug re-investigated), time to resume after a break, and wrong-record incidents.
- **Decision:** if (C) does not beat (A) on tokens or repeated work, cut entry types until it does, starting from rank 4. If entries are written but never queried, the kind is not earning its tokens.
- **Weekly check:** `agenthub.py cost` (logged spend, `ACTIVE.md` size) and the Work tab (follow-ups overdue, specs not implemented).

### 0.8 Known limits of this section

- Token numbers are estimates from character counts, not tokenizer output.
- Logged spend only covers entries where someone passed `--meta tokens=N`; agents may not know exact counts unless the harness reports them. Unlogged work is not counted, and `cost` says so.
- No real usage data exists yet; budgets for loops are placeholders.
- Nothing here has been run against a live Claude Code or Hermes session.

---

## 1. Resource list (from the earlier paste, kept here as the reading list)

**Codebase reading and project-context skills**
1. maintaining-codebase-knowledge-skill (sparkg): https://github.com/sparkg/maintaining-codebase-knowledge-skill
2. acquire-codebase-knowledge (github/awesome-copilot): `scan.py` detects stack, CI/CD, containers; writes seven md files to `docs/codebase/`.
3. explain-codebase (jokot/skills): breadth-first call-graph read (depth 3); writes `.onboard/<slug>.md` plus a running `INDEX.md`.
4. github-codebase-briefing (google-labs-code/stitch-sdk): deep read of a repo before judging issues and PRs.
5. improve-codebase-architecture (mattpocock/skills): git hot spots, `GLOSSARY.md`, ADR prompts.
6. codebase-to-course (zarazhangrui): repo to interactive HTML course.
7. Codebase Context Specification (Agentic-Insights/codebase-context-spec): `.context/index.md` convention.

**Perplexity-style research agents for Claude Code**
8. foundry-research (foundry-works): deep-research plugin; Perplexity, Exa, Linkup, Tavily.
9. claude-code-perplexity-mcp (wynandw87): Sonar models as an MCP server.
10. perplexity-agent-skill (xpepper): Perplexity CLI as an Agent Skill.
11. perplexity-super-skills (get-zeked): research, dev, marketing, finance, ops skills.
12. AI-Research-SKILLs (Orchestra-Research): 98 skills for autonomous research and paper writing.
13. GitHub topic `deep-research-agent`: persistent research wikis and MCP servers.

**Harness and graph engineering**
14. Claude Code Ultimate Guide, Agent Harness: https://github.com/FlorianBruniaux/claude-code-ultimate-guide/blob/main/guide/core/agent-harness.md
15. AI Builder Club Graph Engineering guide.
16. Ashish Kumar, "Agent Harness Engineering: Loops, Graphs, Caps".

**Visualizing in VS Code (new in this paste)**
17. Official Claude Code VS Code extension: side-by-side diffs, plan reviews, parallel session tabs (per the paste).
18. "Claude Code Graph" (named in the paste as a live, git-style timeline of prompt nodes, subagent branches and tool calls): **I could not find an extension published under this name.** The paste's links are redirect URLs only, so the target is unknown. Check the link in your browser before installing.
19. Closest verified matches found by search:
    - **Agent Flow** (https://github.com/patoles/agent-flow; Marketplace id `simon-p.agent-flow`): live node graph of tool calls, branches and subagent hand-offs, plus a timeline, a file-attention heatmap and a transcript panel. It also reads any JSONL event log, and by default watches `~/.claude/projects/`.
    - **Agent Lens** (https://github.com/23min/agent-lens): graph of your agents, skills and hand-off links, plus a session replay timeline with tokens and tool calls.

**Agent runtime to compare against**
20. **Hermes Agent** (Nous Research, MIT): https://github.com/NousResearch/hermes-agent · docs https://hermes-agent.nousresearch.com/docs (details in section 1c).

21. **ACP Client for VS Code** (formulahendry, MIT): https://github.com/formulahendry/vscode-acp. Connects VS Code to any Agent Client Protocol agent (Claude, Codex, Copilot, Gemini, Hermes and others).
22. Hermes-specific VS Code extensions (community): https://github.com/joaompfp/hermes-vscode · "Tommys Hermes ACP" (GPL-3.0) · Hermes for VS Code on Open VSX (layerdynamics).

Not verified: descriptions of items 1-16 come from the paste, and those repos were not opened. Items 18-19 come from a web search on 2026-12-10 (repository pages and write-ups, not installed or run).

---

## 1b. Harness and graph engineering notes (from the paste, condensed)

**Core idea.** Harness engineering builds the guardrails, state, verification loops and execution environment around a model. Graph engineering structures multi-step work as explicit nodes, edges and shared state instead of one linear loop. With Claude Code you can do both with native primitives (subagents, hooks, rules, compaction, worktrees) and no external Python graph framework.

**Harness vs graph**
- *Runtime and repo harness:* Claude Code owns the inner loop, tools, compaction and permissions. Your repo adds the outer harness: `CLAUDE.md`, `.claude/rules/`, skills, test gates, progress files.
- *Loops vs graphs:* a loop repeats until a stop rule fires. A graph fixes step order, branching, parallel fan-out/fan-in, checkpointing and human-in-the-loop pauses.
- *Deterministic vs inferential controls:* hooks, linters and unit tests are mandatory gates; critical checks are not left to model judgement.

**Wiring a graph in Claude Code**
| Graph part | Claude Code primitive |
|---|---|
| Nodes (isolated workers) | Subagents in `.claude/agents/` (planner, implementer, verifier/skeptic), or agent definitions passed through the Claude Agent SDK |
| Dynamic edges (routing, delegation) | Orchestrator routes to subagents, forks context, fans out parallel branches |
| Deterministic edges | Lifecycle hooks (PreCompact, PostCompact, stop hooks) that run commands, run tests, or block completion until checks pass |
| Shared state | Files on disk, subagent return payloads, session/memory mechanisms across compactions and runs |

**Setup checklist**
1. Define repo rules and contracts (`CLAUDE.md`, `.claude/rules/`, `SKILL.md`), restricting tools where needed.
2. Create role-specific node subagents under `.claude/agents/` so research, editing and verification stay isolated.
3. Add deterministic gates: hooks that run tests and lints at fixed points so the agent cannot declare victory early.
4. Isolate parallel branches with git worktrees and permission/network restrictions.
5. Persist handoff state to disk between steps and sessions.

**Questions the source asked, with the hub's current answers**
- *Target workflow:* feature coding with research and review loops (see `graph.json`).
- *Setup type:* local CLI plus local web hub; subagents as nodes. Worktrees and headless/SDK runs are not wired yet.
- *Strict gates:* tests/lint (placeholder command), trail integrity, human approval.

Note: the paste lists "stop hooks" as a gate point. The commit-memory spec says never to use `Stop` for logging because it fires on every response. Use `Stop` only for a gate that is cheap and must run each time.

---

## 1c. Hermes Agent (added 2026-12-10)

**What it is.** An open-source, MIT-licensed autonomous agent from Nous Research. It runs continuously on your own machine, server or cloud sandbox, runs multi-step tasks with tools (terminal, browser), keeps memory across sessions and writes reusable skills as it works. The paste gives February 2026 as the release date; I did not verify that.

**Verified against the official docs and a third-party guide (search 2026-12-10)**
| Feature | What the sources say |
|---|---|
| Learning loop | Creates skills from experience, improves them during use, and nudges itself to persist knowledge (official docs). Every 10 turns it reviews the conversation and asks whether to save memory or create a skill (Better Stack guide). |
| Memory | `MEMORY.md`, `USER.md` and session search (official docs); sessions flushed to a SQLite FTS5 database (Better Stack guide); optional external providers such as Mem0 or vector stores. |
| Skills | Markdown "procedural memory" the agent creates and reloads when similar tasks come up; 40+ built in; community hubs. A **Curator** does background upkeep of agent-created skills: usage tracking, staleness, archival. |
| Tools | 60+ built-in tools, subagents, code execution, cron-style scheduled automations. |
| MCP | Connects to MCP servers and can filter their tools. |
| Where it runs | Local, Docker, SSH, Singularity, Modal, Daytona; a cheap VPS or serverless. |
| Reach | CLI, desktop app, 21+ messaging platforms (Telegram, Discord, Slack, WhatsApp and others). |
| Models | Nous Portal, OpenRouter, OpenAI, Anthropic, local endpoints (Ollama, LM Studio). |
| Context | Compression runs when a conversation passes about 50% of the context window (Better Stack guide). |

Install and setup are in the docs (`hermes setup`); I did not install or run it here.

**How it relates to the hub**
| Hermes idea | Hub / commit-memory counterpart | Note |
|---|---|---|
| Self-created skills | `skill:` refs plus `impl` entries in the trail | Treat every agent-written skill as unreviewed: log it, verify it, keep it out of shared skills until a human approves. |
| Curator (staleness, archival) | commit-memory lazy staleness and `cm idle` decay | Same problem. commit-memory anchors a memory to a commit, which is the extra step (my reading of the two designs, not a tested comparison). |
| `MEMORY.md` / `USER.md` | commit-memory records | Reference Hermes files with `file:` refs, not copies. |
| Session search | `agenthub.py query` | The trail is the verifiable layer; session search is recall. |
| Cron automations | Scheduled tasks | Log each scheduled run as a `run` entry so unattended work leaves a trail. |
| Subagents | Graph nodes | `graph.json` has an optional `hermes` node (type `agent`, external) so a Hermes bot can appear in the graph and its state can be set. |

**Cautions**
- An always-on agent with a terminal, a browser and messaging access has a large blast radius. Use the Docker or sandbox backend and keep gates (section 2) in front of irreversible steps.
- Self-improving behaviour means the agent edits its own skills and memory, so a hash-chained trail of what changed is the audit you will want. That is the main reason to run Hermes through the hub's logging.
- Not tested: whether Hermes can call `agenthub.py` through its terminal tool (it should, since it is a plain CLI), or whether it can use the commit-memory MCP server.

**What to borrow:** see section 1c.3. It covers only ideas that cost no extra model tokens and no extra compute.

### 1c.1 Hermes inside VS Code over ACP (added 2026-12-10)

**What ACP is here.** The Agent Client Protocol lets an editor talk to an agent over stdio. `hermes acp` starts a stdio JSON-RPC server; the editor extension launches it and renders chat, tool activity, file diffs, terminal commands and approval prompts. It is agent chat with approvals, not inline autocomplete.

**Setup (official docs, plus items marked "paste" that I could not confirm)**
1. Install Hermes on the machine that launches VS Code (Linux, macOS, WSL2; on Windows, use the WSL VS Code extension). Make sure `hermes` is on PATH and launch VS Code from the same shell or venv. Configure the model and credentials with `hermes model` or `hermes setup`.
2. *(paste)* Check readiness with `hermes acp --version` and `hermes acp --check`. If dependencies are missing, install the ACP extra (`pip install -e ".[acp]"` from a source checkout; the docs also show `uvx --from 'hermes-agent[acp]' hermes-acp`).
3. Install the **ACP Client** extension. Open its panel in the Activity Bar, pick **Hermes Agent**, connect.
4. To define it by hand, in VS Code settings:
```json
{ "acp.agents": { "Hermes Agent": { "command": "hermes", "args": ["acp"] } } }
```
5. Alternatives: `joaompfp/hermes-vscode`, "Tommys Hermes ACP" (spawns `hermes acp --profile <profile>`, GPL-3.0), or Hermes for VS Code on Open VSX. One older community guide uses a different settings key (`acpClient.agents` with a registry folder), so check the extension's own README for the key your version expects.

**Things that matter**
- **Local, not remote:** `hermes acp` runs as a local subprocess over stdio in the editor's launch environment. A Hermes on a VPS or a Telegram bot is not linked to local VS Code automatically.
- **State comes from the active Hermes profile:** skills, memory and credentials are whatever that machine's Hermes uses. Use `--profile` to keep a coding profile separate from an always-on assistant profile.
- **Approvals are the human gate.** In VS Code you approve commands and diffs. Hermes's docs warn that headless ACP bridges answer permission requests themselves, so commands (including `rm -rf` in a test) run with no prompt. Treat any headless bridge as privileged automation: dedicated OS account, owner-only triggers.
- **One panel, several agents.** ACP Client also lists Claude Code, so Hermes and Claude Code can sit side by side in one editor. Pair either with an inline-completion tool if you want ghost-text autocomplete.
- **Hub integration:** log the outcome of an ACP session as a trail entry (`chat:<session id>`, `commit:<sha>`), and log skills or memory Hermes wrote as `skill:` / `file:` refs. Approvals made in the editor are not recorded by the hub unless you log them.

### 1c.2 Does Hermes need a GPU, and can it use my Claude Code?

| Question | Answer | Confidence |
|---|---|---|
| GPU with a cloud model (Anthropic, OpenAI, OpenRouter, Nous Portal)? | No. Hermes is a lightweight orchestrator; inference happens at the provider. About 4-8 GB RAM is plenty. | From the paste; consistent with the docs listing hosted providers, not tested |
| GPU with local models (Ollama, llama.cpp)? | Yes for any useful size. Hermes needs a 64,000-token minimum context, so VRAM for weights plus KV cache: roughly 12-16 GB+ for small-to-mid models, 24 GB+ for 27B-35B. | From the paste; **unverified numbers** |
| Delegate coding to Claude Code? | A built-in Claude Code skill has Hermes plan and then spawn `claude -p` in your terminal, so the delegated runs use your own Claude Code login and plan. Hermes still needs its own "brain" model. | From the paste. The Hermes docs list a `claude-subscription-directsdk` plugin that runs Claude Code children, which fits, but I did not read how it works |
| Use Claude as Hermes's own model with a Claude Pro/Max login? | **Billing caveat, confirmed.** Hermes's provider docs describe the Anthropic OAuth route as Claude Max plus *extra usage credits*. Multiple user reports on the Hermes GitHub show requests from Claude Code OAuth credentials rejected with "Third-party apps now draw from extra usage, not plan limits" or "out of extra usage", i.e. they do **not** draw from the normal plan quota. | Docs + several GitHub issues (#12905, #40014, #48176) |
| Use an Anthropic API key? | Works and bills pay-per-token, separate from any Pro/Max subscription. | Provider docs |

**Practical setup that follows from this**
1. Run Hermes's own loop on a cheap or free API model (or a small local model if you have the GPU).
2. Let it hand heavy coding work to the Claude Code CLI so that work uses your subscription.
3. Do not count on Hermes using your Claude Code login as its own model unless you have extra-usage credits.
4. A community project (`hermes-claude-auth`) claims to make Hermes use a Claude subscription. I did not evaluate it or whether it complies with Anthropic's terms; don't rely on it without checking.

Billing rules change; re-check Anthropic's and Hermes's current docs before committing to a setup. Neither this hardware answer nor the delegation flow was tested here.

### 1c.3 What we borrow from Hermes without extra tokens or compute (added 2026-12-11)

**Premise.** Running Hermes as it ships would add model spend on top of Claude Code. From the sources in 1c, 1c.1 and 1c.2: Hermes needs its own "brain" model; it runs background work (a memory/skill review every 10 turns, context compression, scheduled automations); and a Claude login used as its model draws extra-usage credits, not plan quota. The delegate-to-`claude -p` route (from the paste, not confirmed) would put a second planning layer in front of every Claude Code run. Whether this lands on your Claude Code tokens depends on the setup: Claude as the brain, or delegation to Claude Code, are the costly cases; a free brain model with nothing delegated is not. Billing rules were checked on 2026-12-10 and not re-checked since.

**So we take the ideas, not the runtime.** Every borrowed idea is rebuilt as a plain script or a file convention in the hub.

#### Cost classes (the admission test from section 0.6, applied to Hermes ideas)

| Class | Meaning | Rule |
|---|---|---|
| **0: script only** | Runs as stdlib Python or SQLite on your machine; no model call, no network | Borrow now |
| **1: event-bounded** | A one-line reminder or one short entry at a defined event, with a hard cap per session | Borrow, counted in the budgets of 0.4 |
| **2: model-driven or always-on** | Needs a model loop, a service, a GPU or a background process | Do not borrow |

**Acceptance rule for every borrowed feature:** a class 0 feature must work with **no API key and no network**. A class 1 feature must state its cap in tokens per event and per session. Anything else fails the test.

#### Borrow now (class 0)

| Hermes idea | Our version | Why it costs nothing | Check that it works |
|---|---|---|---|
| **Curator** (usage tracking, staleness, archival of skills) | `agenthub.py skills`: counts `skill:` refs in the trail per skill, last-used date, days idle; flags skills never referenced or idle longer than a threshold (placeholder: 30 days). Already tracked as `SPC-20261210-0002` / `FUP-20261210-0001`. | Reads the local ledger; no model | Test trail with one used and one never-used skill: report ranks them and flags the unused one |
| **Session search** (SQLite FTS5) | `agenthub.py reindex` builds a derived, deletable `trail/index.db` with FTS5 over titles and bodies; `query --text` uses it above a size threshold | Local SQLite; the saving is in tokens, because ranked, capped results replace re-reading | Check FTS5 is available first (as in the commit-memory plan); target the same 20 ms at 10,000 entries as commit-memory; not measured yet |
| **Progressive disclosure of skills** | Keep skill descriptions to one line, bodies loaded only on trigger, long detail in separate reference files | Already our design; it only needs discipline | Description ≤ ~40 tokens; body ≤ 700 (section 0.4) |
| **Profiles** (separate coding and assistant setups) | Per-node scoping: `graph.json` gets `reads` for each node, and `agenthub.py brief --node <id>` prints only that node's open items, follow-ups and gate state | A filter over the ledger; it *reduces* what each agent loads | Output ≤ ~200 tokens per node |
| **Scheduled automations** | Plain cron or CI (not a model session) running `verify`, `cost`, `skills`, overdue follow-up check, `ACTIVE.md` rebuild; logs an entry only on failure or overdue | Scripts only. A scheduled *model* run starts a fresh session and spends tokens, so it is class 2 | Job runs with the network off and exits non-zero on a broken chain |
| **Context compression** | Use Claude Code's own compaction; our PreCompact hook only logs a checkpoint entry | We add no summarising of our own | Hook adds one entry, no model call |

#### Borrow with a hard cap (class 1)

| Hermes idea | Our version | Cap | Check |
|---|---|---|---|
| **Reflection every 10 turns by a model** | A counter, not a model: at PreCompact or SessionEnd the hook prints **one line** ("N entries since the last review; propose up to 3 `memory_save` candidates, or say none"). Candidates are saved as unverified with a source, through the existing commit-memory gate | One reminder per session (~40 tokens), at most 3 candidates (≤ 120 words each), skipped if fewer than 5 new entries (placeholder) | Hook output ≤ 50 tokens; never fires twice in a session |
| **Skills written from experience** | A script (class 0) detects a repeat: for example three or more `lookup`, `bug` or `impl` entries sharing a `file:` ref within 30 days (placeholder), plus a closed loop with passing gates. It only creates a `followup`: "Consider a skill for <topic>". A draft is written **only after you approve that follow-up** | One draft ≤ ~700 tokens, human-approved, never automatic | No draft exists without an approved follow-up; the skill is saved through your skill review, not written into the skills folder directly |

#### Do not borrow (class 2)

- **Hermes's own brain model and always-on loop:** continuous model spend.
- **Delegating through `claude -p` from Hermes:** Hermes plans, then Claude Code plans again for the same work.
- **Claude as Hermes's model:** extra-usage credits or per-token billing on top of your plan.
- **Messaging gateway (21+ platforms):** an always-on service, plus the exposure noted in 1c.1.
- **Skills and memory the agent rewrites on its own:** breaks the "verifiable later" rule (section 0.2, rank 2).
- **Local models:** need a GPU, which is exactly the compute you want to avoid.
- **Hermes over ACP in VS Code:** not needed. Claude Code already has its own VS Code extension, and ACP Client can show both agents side by side if you ever want that.

#### Build order

| # | Item | Class | Notes |
|---|---|---|---|
| 1 | `skills` usage and staleness report | 0 | Smallest; already in the follow-up list |
| 2 | `brief --node` plus `reads` in `graph.json` | 0 | Lowers session-start cost further |
| 3 | Cron job for deterministic checks | 0 | Cheapest way to get "alive when you are away" |
| 4 | FTS5 `reindex` | 0 | Only worth it once the trail passes a few thousand entries |
| 5 | Reflection counter line | 1 | After 1-3, and only if the weekly check in 0.7 shows missing memories |
| 6 | Repeat detector for skill follow-ups | 0 → 1 | Last; needs real usage data to set thresholds |

**If you still want to see Hermes itself:** run it in a separate profile on a throwaway repo with a free or cheap brain model, no delegation to Claude Code, no scheduled automations, no messaging, a sandbox backend and a provider spend cap. It still spends tokens (on a different model), so it belongs in the test of 0.7, not in the main setup.

**Limits:** thresholds marked "placeholder" have no data behind them; nothing in this section is built yet except the ledger and `skill:` references it relies on; the Hermes details come from the sources listed in 1c and were not re-checked today.

---

## 1d. Two views, two jobs: VS Code visualizers vs this hub

| | Agent Flow / Agent Lens (VS Code) | This hub (`agenthub.py`) |
|---|---|---|
| Question answered | What is the agent doing *right now*? (tool calls, branches, timing) | What happened, why, and can it be verified *later*? |
| Data source | Claude Code session files and hook events | Append-only, hash-chained trail you or agents write |
| Strength | Live runtime graph, replay, heatmap | Durable record: bugs, research, ideas, implementation, memory refs, loop and gate results; control (set state, run gates) |
| Weakness | Not a verifiable audit trail; no bug/idea/research log | Does not capture every tool call; entries are deliberate |

**How to use them together**
- Run Agent Flow in VS Code for live debugging of a run.
- Log the meaningful outcomes to the trail, with `chat:<session id>` refs so a trail entry points back to the session you watched.
- Do not try to merge the formats: the ledger is JSONL but its schema is not Agent Flow's event schema, so compatibility is untested and should not be assumed. A small exporter from ledger to Agent Flow's JSONL format is a possible later step, after reading its schema.

---

## 2. Concepts mapped to this hub

| Idea | Meaning | Where it lives in the hub |
|---|---|---|
| Harness | Rules, tools, hooks, gates and state around the model | `harness/graph.json` → `harness`, `gates`; Harness tab |
| Graph | Fixed nodes and edges: delegate, branch, fan-out, checkpoint | `graph.json` → `nodes`, `edges`; Graph tab |
| Loop | Repeat until a stop rule or an iteration cap | `graph.json` → `loops`; Loops tab |
| Deterministic edge | Hook or gate the model cannot talk its way past | edge `kind: deterministic`; gate commands |
| Dynamic edge | Orchestrator chooses delegation | edge `kind: dynamic` |
| Shared state | Artifacts on disk between steps and sessions | `trail/`, commit-memory store, `handoff.md` |

Rule carried over from the guides: **mandatory checks are commands, not model judgement.** A gate passes only when `agenthub.py gate <id>` exits 0 (or a human approves). The agent can read the result, not set it by assertion.

---

## 3. Architecture

```
agent-hub/
  agenthub.py            CLI + local server (stdlib only)
  harness/graph.json     nodes, edges, loops, gates, hooks, ref prefixes (edit this to change the graph)
  hub/template.html      the visual UI (rendered by build/serve)
  hub/index.html         static snapshot (generated)
  trail/
    ledger.jsonl         append-only, hash-chained index (source of truth for order + integrity)
    <kind>/<ID>.md       one md per entry: front matter + body (human and agent readable)
    ACTIVE.md            auto-generated condensed view (agents read this first)
```

**Separation of roles**
- **Trail** = what happened and when (bugs, research, brainstorm, implementation, loop iterations, gate results, memory/chat references). Append-only.
- **commit-memory** = curated, commit-anchored facts that should shape future work. The trail points to them with `mem:<id>`; it never copies them.
- **Hub UI** = a view and control surface over both.

---

## 4. Trail design (condensed, verifiable)

**Entry kinds and ID prefixes**

| Your item | Kind | Prefix | Meaning |
|---|---|---|---|
| Errors | `bug` | BUG | Defect found, fixed or ruled out |
| Implementation | `impl` | IMP | Code or config change; carries `commit:` and `file:` refs |
| Spec breakdown | `spec` | SPC | One part of a spec or plan; implementation links back with `id:SPC-...` |
| Follow-up | `followup` | FUP | Something still to do; must carry `from=<trail id>`, optional `due=YYYY-MM-DD` |
| Code knowledge base lookup | `lookup` | LKP | What was looked up in the code or docs, and where (`file:`, `commit:`) |
| Brainstorming | `idea` | IDA | Option or idea, with `id:` links to related entries |
| Research | `research` | RSC | Source read or finding, with `url:` refs |
| Memory and chats referred | `memory` | MEM | Memory or earlier chat consulted (`mem:`, `chat:`) |
| Decisions | `decision` | DEC | A choice and why |
| Runtime | `loop` LUP · `gate` GAT · `run` RUN (node state) · `session` SES · `status` STA (status change) | | Loop iterations, gate results, node state, checkpoints, status changes |

**ID:** `<PFX>-<YYYYMMDD>-<NNNN>`, for example `BUG-20261210-0001`. Timestamps carry the UTC offset (+05:30).

**Refs** (typed, greppable): `mem:<id>` · `commit:<sha>` · `chat:<session id>` · `skill:<name>` · `file:<path>` · `url:<link>` · `id:<trail id>` · `node:<node id>`.

**Integrity**
- Each ledger line holds `seq`, `prev` (hash of the previous entry), `body_sha` (hash of the md body) and its own `hash = sha256(prev + canonical entry)`.
- `agenthub.py verify` re-computes the whole chain and checks each md file. It reports: edited ledger line, edited md body, removed or reordered entry, missing md, orphan md, duplicate ID, bad `updates` reference.
- Appends take an exclusive file lock, so several agents can log at once.
- Write order: md file first (atomic replace), ledger line last. A crash leaves an orphan md (reported as a warning), never a ledger line without a file.
- **Append-only updates:** status changes are new `status` entries with `updates: <id>`. History is never rewritten.

**Limit (be honest about it):** a hash chain proves the log was not changed *after* the fact by anyone who does not also rewrite the whole chain. To anchor it, put the head hash in a git commit message or in a `commit-memory` record (`memory_save` with source `agenthub:<head>`) at milestones, for example at SessionEnd.

**Condensing and caps:** titles are capped at 140 characters and bodies at 400 words (longer detail goes in a file referenced with `file:`); `query` prints compact lines (add `--refs` for references) and defaults to the newest 20; `agenthub.py cost` reports logged token spend and the session-start cost. See section 0.

`trail/ACTIVE.md` is rebuilt on every write. It holds the chain status, open items, node/gate/loop state and the last 15 entries, around 40 lines. Agents read that at session start and use `query` for detail, so nothing needs to be loaded in full.

**Lookup by activity**
```
python3 agenthub.py query --kind bug --status open
python3 agenthub.py query --ref mem:01JC8X          # everything that touched that memory
python3 agenthub.py query --ref file:src/lock.py --since 2026-12-01
python3 agenthub.py query --node implementer --text "race"
python3 agenthub.py show BUG-20261210-0001
```

### 4.1 Spec breakdown, follow-ups and code lookups (added 2026-12-10)

**Spec breakdown (`spec`).** Log each part of a spec or plan as its own entry, then link the work to it:
```
python3 agenthub.py add --kind spec --status open --title "Spec part: <name>" --body "<what done looks like>"
python3 agenthub.py add --kind impl --title "<change>" --ref id:SPC-20261210-0001 --ref commit:<sha>
```
The hub counts a spec part as implemented only when an `impl` entry references it with `id:`. A follow-up, a note or a status change that mentions it does not count (this was a bug caught in testing and fixed). `ACTIVE.md` lists spec parts with no implementation, and the **Work** tab shows coverage as `n/total implemented`.

**Follow-up (`followup`).** A follow-up must say where it came from, so nothing is orphaned:
```
python3 agenthub.py add --kind followup --status open --title "<todo>" --meta from=<trail id> --meta due=2026-12-17
python3 agenthub.py status FUP-20261210-0001 done --note "<evidence>"
```
`from` must be an existing trail ID and `due` must be `YYYY-MM-DD`; otherwise the entry is rejected. `ACTIVE.md` lists open follow-ups soonest due first, and the Work tab marks overdue ones in red.

**Code knowledge base lookup (`lookup`).** Log what an agent looked up in the codebase, so later agents can reuse it instead of repeating the search:
```
python3 agenthub.py add --kind lookup --title "How token refresh works" --body "<what was learned>" --ref file:src/auth/refresh.py --ref commit:9f3c2ab
python3 agenthub.py query --kind lookup --ref file:src/auth/refresh.py
```
Tools from the resource list (`explain-codebase`, `acquire-codebase-knowledge`, `github-codebase-briefing`) write their own files such as `.onboard/<slug>.md` or `docs/codebase/`. Log a `lookup` entry that points to those files with `file:` refs; the trail is the index and the verifiable record, the files hold the detail. A lookup is a record of reading, not a verified fact: if it should shape future work, save it as a commit-memory record and reference it with `mem:`.

**Full lifecycle example (one thread, all kinds)**
```
SPC-…01  spec part            ← IMP-…03 implements it (id:SPC-…01, commit:…)
BUG-…02  error found in impl  (refs commit:, file:)
LKP-…01  lookup to understand the area (file:)
IDA-…05  brainstorm for the fix (id:BUG-…02)
FUP-…01  follow-up from=BUG-…02 due=…
```
Everything is reachable with `query --ref id:<ID>`.

---

## 5. The hub UI

Tabs: **Work** (spec coverage, open follow-ups by due date, code lookups; added 2026-12-10) · **Graph** (nodes coloured by state, click a node to see skills, MCP tools, recent trail, and set state) · **Loops** (iteration bar against cap, stop rule, escalation rule, log iteration) · **Harness** (gates with last result and Run button, hooks, rules, state on disk) · **Trail** (filter by kind, text, ref; click a ref chip to pivot; expand an entry for its hashes) · **Memory** (entries that reference memories or chats, plus a reference index).

Two modes:
- `python3 agenthub.py serve` → **live**: controls write real ledger entries and can run gate commands. Binds to 127.0.0.1 only; POSTs need a per-run token; gate commands come only from `graph.json` (the UI cannot send arbitrary commands).
- `python3 agenthub.py build` → `hub/index.html` **static snapshot**: viewing and filtering work anywhere; controls show the CLI command to run.

---

## 6. Connecting to existing skills and memory

- **Nodes carry skills.** `graph.json` lists the skill each node uses (`anthropic-skills:agent-task-flow`, `anthropic-skills:deep-research`, `commit-memory-use`). Edit the lists to match what you actually run.
- **Memory node** lists the five commit-memory tools. The Memory tab pivots from a `mem:` ref to every trail entry that used it.
- **Handoff:** `memory_handoff(write)` stays the single current-state file; ACTIVE.md complements it with the activity view. Log a `session` entry at the same time and put the handoff path in refs.
- **Companion skill `agent-trail`** (see section 8) tells agents when to log, which refs to attach, and to verify before claiming done.

**Hooks to add to `.claude/settings.json`** (same shape as your commit-memory hooks; confirm event names against your Claude Code version):
```json
{
  "hooks": {
    "SessionStart": [{ "hooks": [{ "type": "command",
      "command": "cat trail/ACTIVE.md 2>/dev/null || true" }] }],
    "PreCompact":   [{ "hooks": [{ "type": "command",
      "command": "python3 agenthub.py add --kind session --title 'pre-compact checkpoint' --actor hook" }] }],
    "SessionEnd":   [{ "hooks": [{ "type": "command",
      "command": "python3 agenthub.py verify >/dev/null; python3 agenthub.py add --kind session --title 'session end' --actor hook" }] }]
  }
}
```
Do not use a `Stop` hook for this: it fires on every response (same rule as the commit-memory spec).

---

## 7. Verification results (run 2026-12-10)

| Check | Result |
|---|---|
| CLI: add, status, query, show, active, verify | Works; IDs and ACTIVE.md as designed |
| 12 parallel appends | 24-entry chain valid, no gaps or duplicate IDs |
| Edit md body after logging | Caught: `md body changed after logging` |
| Edit a ledger line | Caught: `entry hash mismatch` |
| Delete a middle entry | Caught: `seq` and `prev hash mismatch` |
| Live server: POST without token | 403 |
| Live server: bad kind / manual gate run | 400 with clear error |
| UI (Playwright, Chromium): node select, state set, loop iteration, gate run, new entry | Each wrote a real ledger entry; no JS errors |
| Spec/followup/lookup kinds: bad `from`, missing `from`, bad `due` rejected | Verified (3 rejection cases) |
| Spec coverage rule | Found and fixed a bug: follow-ups were counted as implementations; now only `impl` entries count |
| Work tab (Playwright) | Renders spec coverage, follow-ups, lookups; new kinds in the add form; no JS errors |
| Token controls: body over 400 words rejected, non-numeric `tokens` rejected, `cost` command, loop budget bar | Verified in a temp copy (made-up numbers there only); `ACTIVE.md` 506 → ~344 tokens, `query` ~46 → ~23 tokens per line (estimates) |
| Static snapshot: control click | Shows the equivalent CLI command; no JS errors |
| VS Code visualizers (Agent Flow, Agent Lens) | Researched only; not installed or run here |
| Hermes Agent, ACP in VS Code, Claude billing | Researched only (official docs, extension READMEs, GitHub issues); nothing installed or run here |

**Not tested:** real Claude Code hooks firing (needs your repo and Claude Code session), the project's actual test/lint commands (the `tests` gate currently runs `verify` as a placeholder), dark mode appearance, very large trails (hundreds of thousands of entries would need an index file).

---

## 8. Companion skill: `agent-trail` (condensed)

- **Trigger:** starting a task, breaking down a spec, hitting a bug, looking something up in the code, creating a follow-up, finishing research, brainstorming, implementing, consulting a memory or earlier chat, closing a loop iteration, running a gate.
- **Steps:** read `trail/ACTIVE.md` · `query` before re-researching · log one entry per meaningful event with typed refs · log loop iterations with `loop=`, `iter=`, `result=` · log node state changes · never edit trail files by hand · run `verify` before claiming done · record a `commit:` ref for every code change.
- **Red flags:** "I'll log it later", logging without refs, editing an old entry instead of adding a status entry, claiming a gate passed without running it.

---

## 9. Next steps

1. Copy `agent-hub/` into your agent-hub repo and set `workdir` and the real test/lint commands in `graph.json` gates.
2. Edit `nodes` and `skills` to your real agents; add the hooks from section 6.
3. Run `serve` for a week of real work; check what agents actually log (`query --kind bug`, `stats` of refs in the Memory tab).
4. Decide whether the trail should anchor its head hash into commit-memory automatically at SessionEnd.
5. Confirm the value ranking in section 0.2, then run the baseline test in 0.7 before adding anything from rank 4.
6. Try Agent Flow in VS Code next to the hub (section 1d) and confirm which events you want mirrored into the trail.
7. Optional later: a `/api/stream` for live updates, and a graph editor in the UI (today the graph is edited in `graph.json`).

---

## 10. As built in ZingZao, and later additions (2026-12-14)

### 10.1 What shipped, and how it differs from sections 0 to 9

| Design (sections 0-9) | As built |
|---|---|
| Python stdlib server (`serve`) with a browser UI | Plain Node script `extension/trail.js` (copied to `<project>/.zing/trail.js` for agents) and a VS Code webview in the Agent hub. No server, no ports, no token: the hub talks to the extension directly, so the UI costs zero model tokens. |
| `trail/` ledger with `seq` | `.zing/trail/trail.jsonl`, one JSON line per entry, each carrying the previous entry's sha256 (`prev`) and its own `hash`. Per-kind IDs such as `BUG-0001`. Generated `ACTIVE.md`, `TRAIL.md` and one `.md` per kind. |
| Graph in `graph.json` | `.zing/harness.json`: nodes (skills, model, reads), edges (dynamic or deterministic), gates (commands), loop (goal, stop condition, round cap, token budget). |
| Hooks in section 6 | Three Claude Code hooks installed on request: SessionStart prints the brief, PreCompact and SessionEnd log a checkpoint. No Stop hook (it fires on every reply). |
| Memory tab | Memory is referenced, not copied: `mem:` and `chat:` refs in trail entries. |

Tabs: **Harness** (loop, graph, gates, checks, work, agents, add-entry form, entries) and **How it works** (a connection map, a file catalog with Open buttons, the story of the folder by loop step, and the demo project).

### 10.2 Added after the original design

- **Token-economy rules** from section 0 (deterministic before model, pointers before bodies, outcomes not transcripts, look up before search, caps and budgets): `ACTIVE.md` capped near 700 tokens, a rules block of about 390 tokens, a per-round token budget, a body limit of 400 words.
- **Spec, follow-up, lookup, knowledge and review kinds**, spec coverage that counts only `impl` entries, overdue follow-ups, and a harness check against the nine components and three properties from the Claude Code agent-harness guide.
- **Skills installed** for codebase knowledge (maintaining-codebase-knowledge, acquire-codebase-knowledge, explain-codebase, codebase-to-course), research (zing-research, perplexity-web-research, foundry-research) and the loop protocol (zing-harness).
- **Push gate** (from the no-mistakes description): a git pre-push hook that runs every gate in `harness.json`, logs each result and blocks the push on failure. Deterministic, no model. Skip once with `ZING_SKIP_PUSHGATE=1 git push`.
- **Demo project** (`extension/demo.js`, button *Create the demo project*): a todo page built through the loop with a genuine failing-then-passing gate, reviews, follow-ups, a knowledge map and a verified trail. Also published as the `harness-demo` branch for setting up on another device.
- **Multi-agent work** (added at the owner's request; ideas from the Firstmate, Treehouse, no-mistakes and Kun Chen descriptions):
  - `claim` and `release` entries (kind `claim`, IDs `CLM-0001`): one holder per item and role; a second claimant is refused and told who holds it.
  - Creator-verifier independence is enforced: a `review` claim is refused for any agent that logged an `impl` referencing the item or held its build claim.
  - `question` entries: an agent that needs a human decision logs one and moves on; the hub shows *needs you*, `ACTIVE.md` shows "Needs the person", and answering logs a `decision` and closes the question.
  - Agent workspaces: one git worktree per agent under `.zing/worktrees/<name>` on branch `zing/<name>`. A `.zing/link.json` makes the trail commands inside a workspace write to the folder's single trail; `gate` and `prepush` run in the workspace; entries record the workspace's git revision. Removal keeps the branch and refuses with uncommitted changes. Merging is left to git.
  - **Start an agent** (hub): role, agent and name; creates the workspace, opens it in a new window, opens that agent and places a fixed role prompt in its chat box through a one-shot `.zing/startup.json`. The reviewer's workspace starts from the builder's branch.
  - **Merge** (from no-mistakes): refused without a build claim and a passing review from a different agent after the last `impl`; merged in a disposable worktree; every gate run on the merged result; the branch moves only by fast-forward to that checked commit.
  - **Enforcement** (opt-in): a Claude Code `PreToolUse` hook calling `trail.js guard` refuses edits without a build claim, edits by review-only agents, and edits outside the agent's workspace. Fails open on its own errors. Claude Code only.
  - Instruction-size budget: the harness check warns when `CLAUDE.md`, `AGENTS.md` or `GEMINI.md` exceeds about 2000 tokens (Kun Chen's size-budgeted `AGENTS.md`).

### 10.2b Added 2026-12-15: contracts, plan, habits, board, traces

Researched first (sources in the chat that led to this; mostly secondary write-ups, not all verified against vendor docs): LangGraph supervisor and swarm patterns, Anthropic's long-running agent harness (feature list with a passes flag, progress file, one feature per session), the Claude Agent SDK (TypeScript: sub-agents, hooks, sessions), Claude Code agent teams (experimental, cost grows with team size), Everything Claude Code's instincts, agent-memory consolidation (importance, merge, decay, eviction), OpenTelemetry GenAI conventions with Langfuse, Pydantic AI durable execution.

| Idea | Built as | Where |
|---|---|---|
| Typed contracts, Pydantic | One set of JSON-Schema style contracts in `trail.js` (`Contract`, `Entry`, request shapes) checked by a small validator; `contracts` exports JSON Schemas and a generated Pydantic 2 `models.py` with `read_trail()`. A test validates a real trail with those models. | `trail.js`, `.zing/contracts/` |
| Long-horizon planning | `plan`, `plan add`, `plan next`: spec entries carrying a contract; an item passes only with implementation, passing gate after the last change and a review from a different agent. The guard keeps a claim inside the contract's files. | `trail.js` |
| Instincts | `PostToolUse` hook counts edits per file and failing programs (never arguments); habits above a threshold are shown with a confidence and promoted to the rule files only on a button press. | `trail.js`, hub |
| Memory optimisation | `compact`: one deterministic digest entry (counts, key decisions, bugs, reviews); nothing deleted; latest digest shown in `ACTIVE.md`. Importance and merging only; decay and eviction are not built. | `trail.js` |
| REST API and UI | `serve`: localhost server, token on every `/api` call, host-name check, typed input, a browser board. Started by a hub button. | `trail.js`, hub |
| Tracking | Optional OTLP/HTTP JSON span per entry (`gen_ai.agent.name`, trail ID and hash). Endpoint from `harness.json` or `ZING_OTLP_ENDPOINT`; headers from `ZING_OTLP_HEADERS`. Fire-and-forget. | `trail.js` |

**Deliberately not built yet:** running agents from code (Agent SDK orchestrator, needs an API key and has a cost the owner must accept), a LangGraph or Pydantic AI sidecar for non-coding pipelines, durable execution engines, decay and eviction in memory, Langfuse-specific mapping beyond plain OTLP. **Unverified:** that a real Langfuse accepts these spans as sent (tested only against a local stand-in server), the exact fields Claude Code puts in `PostToolUse` payloads (failure detection assumes `is_error`, `success` or an exit code field), and whether the board's polling is enough for live use.

### 10.2c Added 2026-12-16: agent swarm on LangGraph

This closes the "running agents from code" and "LangGraph" items listed as not built in 10.2b. No API key was needed: Claude Code's headless mode (`claude -p`) runs on the existing login.

| Part | Built as |
|---|---|
| Orchestration | `extension/swarm/swarm.py`: a LangGraph `StateGraph`. Fan-out with `Send` to three brainstormers, conditional edges for the test and review loops (at most two fixes), `interrupt()` for human approval. Planner and reviewer output is validated with Pydantic. |
| Agents | One headless Claude Code call each, or a scripted practice runner. Read-only agents get Read/Glob/Grep; builder and bug fixer also get Edit/Write; none gets a shell. |
| Isolation | Agents edit a temporary copy. Only the deployer writes to the project, after approval, and it refuses if a target file changed in the meantime. |
| Tracking | Events appended to `.zing/swarm/<run>/events.jsonl`; on deploy an impl entry, a gate run and a review entry go into the trail. |
| UI | *Agent swarm* tab in the hub: live graph, per-agent log, approval card with diff, stop, past runs. |

**Verified:** five tests run the real graph (approve, reject, file edited meanwhile, stop, input checks); the hub's own message handlers were driven through deploy and approve; one end-to-end run with real Claude Code agents on the demo project finished in 34 s. **Not verified or not built:** the Codex and Gemini CLIs as runners, resuming a run after the window closes (the checkpointer is in memory), parallel builders, publishing to a server, macOS and Linux.

### 10.2d Added in 0.37.0, from Kun Chen's repos

Read: [firstmate](https://github.com/kunchenguid/firstmate), [no-mistakes](https://github.com/kunchenguid/no-mistakes), [treehouse](https://github.com/kunchenguid/treehouse), [lavish-axi](https://github.com/kunchenguid/lavish-axi). Ideas only; no code was copied.

| Idea | From | Built as |
|---|---|---|
| Feedback on the output goes back to the agent | lavish-axi, no-mistakes | *Ask for changes* on the approval card: a third resume value of the LangGraph `interrupt()`, routed to the bug fixer, then tests, review and approval again. |
| Judgement calls go to the human | no-mistakes (auto-fix vs ask-user findings) | `Review.decisions`, shown as *Decisions for you*. |
| Evidence of testing with the result | firstmate, no-mistakes | Test command and output on the approval card; a folder with no test command is labelled *Not tested* and the reviewer is told. |

Fit but not built: stall detection with a recovery step (firstmate), resuming a run from disk (firstmate), line-by-line comments on the diff (lavish-axi). treehouse's worktree leases overlap with the existing claims and workspaces.

### 10.2e Added in 0.38.0: safety, and two ideas from Kiro

| Need | Built as |
|---|---|
| Agent-written tests must not damage the person's files | `extension/swarm/sandbox.py`: the test command runs with a Low integrity token, in a kill-on-close job object, with only the throwaway copy labelled writable and key-like environment variables removed. Fails closed: if the sandbox cannot start, tests are not run. Windows only. |
| Agents must not reach outside the copy | Claude Code is started with `--tools` but without `--allowedTools`. 0.36 and 0.37 passed `--allowedTools`, which pre-approves file tools for any path; an agent could read files elsewhere on disk. |
| Some data is off limits | `.zing/protect.txt` plus built-in patterns; matching files are not copied and cannot be deployed to. |
| Mistakes must be reversible | Backup and manifest written before the first file is copied in; *Undo this run* is all-or-nothing and refuses over newer edits. |
| Results must survive | The agents' files are frozen into `.zing/swarm/<run>/result/` before approval. The diff and the deploy both come from there. |
| Steering files (Kiro) | `.zing/steering/*.md` and `.kiro/steering/*.md` are prepended to every agent's prompt. |
| Review swarm (Kiro) | Each `.zing/agents/*.md` (up to six) is a specialist reviewer run in parallel with the main one; all must pass. |

**Verified:** tests run code that tries to delete and overwrite a file outside the copy, check protected files are invisible, undo, refused undo, kept results, rules in every prompt and the review swarm. Manually: a real Claude agent told to read, create and overwrite files outside its folder was refused. **Not covered:** the sandbox does not restrict reading or network access; a run killed mid-way does not save results; macOS and Linux.

### 10.2f Added in 0.39.0: My agents

`extension/myagents.js` stores one agent per file in `.zing/agents/<name>.md` (header: `role`, `skills`, `join`; a file with no header is a joining reviewer, as in 0.38). At run start the host resolves skill names against the installed skills and writes `agents.json` into the run folder; the graph adds joining brainstormers to the fan-out, prepends builder and bug-fixer agents to those steps and adds reviewers to the parallel review. A solo run is a shorter graph: read-only roles answer and end; write roles go agent, tests, freeze, approval, deploy. Skill folders are copied into the work copy's `.claude/skills/`, which is excluded from the result.

**Verified:** graph tests for joining, not joining, solo reviewer, solo builder with undo, and a missing skill; one run with a real agent followed a rule that was only written in a skill's second file. **Not built:** choosing a model per agent, more than the four places to work, skills for Codex or Gemini agents.

### 10.2g Added in 0.40.0: workflows compiled to LangGraph

A workflow is an ordered list of up to 12 steps (`think`, `prototype`, `build`, `test`, `check`, `ask`) in `.zing/workflows/<name>.json`, validated by `extension/workflows.js`. At run time `workflow_graph()` in `swarm.py` compiles it into a `StateGraph`: one node per step, conditional edges for failed tests, objections and change requests (back to the nearest earlier prototype or build step), and the existing freeze, approval and deploy nodes at the end if there is a build step.

Workflow runs use LangGraph's `SqliteSaver` (`.zing/swarm/<run>/graph.db`) with their work copies under `~/.zingzao/swarm-work/<run>/`. At every `interrupt()` the process exits; answering starts a new process that resumes the graph. *Draw it for me* asks Claude Code, with no tools, for a workflow matching a Pydantic schema, and shows it in the editor before anything is saved or run.

**Verified:** graph tests for prototype, pause, resume in a new process, integrate, failing test loop, approval and undo; change requests; stopping; a check that objects; steps given to custom agents. One end-to-end run with real agents, from a typed sentence to deployed, took 77 s. **Not built:** parallel branches inside a workflow, choosing the jump-back target by hand, scheduled runs. Abandoned paused runs keep their work folder until they are answered.

### 10.2h Added in 0.41.0: parallel steps in workflows

A step with `"together": true` joins the group of the step above it (max 3). `workflows.js` allows only groups that cannot conflict: check steps plus at most one test, think steps, or prototype steps (a race, which must be followed by an `ask` step). Each group compiles to LangGraph fan-out: its nodes run in the same superstep, write to a merged `results` channel, and a join node decides once where to go next. Each racing prototype has its own copy (`prototype-<step>/`); the `ask` interrupt carries the options and its answer carries `pick`.

**Verified:** graph tests including that parallel agents overlap in time, one objection sending a group back, tests alongside checks, and picking or revising one contestant. One real run from a typed sentence: two prototypes and later two reviewers in parallel, deployed in 104 s. **Not built:** parallel build steps (needs merging), nested groups.

### 10.2i Added in 0.42.0: try-outs, retry, sorted errors, handoffs, agents asking for help

- **Try-out step** (`tryout`), adapted from the MIT-licensed "spike" skill in Hermes Agent (itself adapted from get-shit-done): an agent writes `tryout/run.js` or `tryout/run.py` in its own copy, the runner executes it in the Low-integrity sandbox (120 s), and a second read-only call gives a typed `Verdict` from the code and its real output. The copy is deleted; the verdict is kept in `tryout-<step>.md` and the step notes. `wont-work` interrupts before the next step.
- **Retry:** every run, not only workflows, now checkpoints to `graph.db` and keeps its work copy under `~/.zingzao/swarm-work/`. `--retry` invokes the graph with no input, which continues after the last completed node. Offered for failed runs and for stopped runs that had not started deploying; never after the deployer has started. Work copies of failed runs are removed after 7 days.
- **Error kinds:** `slow` (one automatic retry), `busy` (three, after 20/60/120 s), `limit`, `login`, `other` (no automatic retry). Classified from the error text, so an unfamiliar message falls through to `other`, which is still retryable by hand.
- **Handoff contract:** working agents end with `{did, assumed, unsure, blocked}`. `files` is computed from the folder before and after the agent ran, not taken from the agent. An answer without the JSON becomes a handoff with only `did`.
- **Asking for help:** `blocked` first goes to a read-only helper agent; if it cannot answer, the graph interrupts with `kind: "question"`. At most two questions to the person per step. Prototypes in a race cannot ask.

**Verified:** 19 tests against the real graph with scripted agents and injected failures, a click-through of the hub page, and one real run: a try-out that ran its own edge cases, then a build with a deliberately missing email address, which asked for it and deployed after the answer (75 s).

### 10.2j Added in 0.43.0: memory between runs, chat-or-swarm suggestion, team builds

- **Memory:** at the start of a run, `earlier_runs()` folds the event logs of up to 8 earlier runs with the same runner into at most 4500 characters (task, how it ended, change requests, answers to agents' questions, try-out verdicts, review objections, failing test output). Runs that failed for infrastructure reasons are skipped. It is written once to the run's `memory.md`, so resume and retry see the same text, and is prepended to agent prompts as background that the task overrides. No model call.
- **Suggestion:** `extension/whereto.js` is one pure function, rule-based, embedded in the hub page from its own source. It only suggests; nothing is routed automatically.
- **Team build** (`team`): a read-only call returns a typed `Split` of 1 to 4 parts; each part is built in its own copy, in parallel. Results are merged only when all have finished. A part whose changed files intersect an earlier part's is not merged; it is run again sequentially on the merged tree. Progress is kept in `team-<step>.json`, so a retry reruns only unfinished parts. After a failed test or a change request the step behaves like a single build step and is not re-split. Overlap is detected per file; two parts that are wrong *together* without sharing a file are left to the test and check steps.

**Verified:** 11 tests (scripted agents on the real graph), a click-through of the hub page, and one real run: six files split between two concurrent builders in 25 s, and a later, separate run followed a comment convention the person had stated only in the earlier, rejected run.

### 10.2k Tickets: atomic claims, expiring claims, handing an item to the swarm (0.44.0)

- **Atomic claim.** `claim` used to check whether the item was held and then take the trail lock to write, so agents asking at the same moment all passed the check. The check now runs inside the same lock as the write (`add(root, input, first)`). Covered by a test with six simultaneous processes.
- **Expiry.** A claim counts as held only while its agent has shown activity within `claimExpiresMinutes` (default 60, `0` disables). Activity is any trail entry by that agent, or a file edit allowed by the guard hook. Expiry is computed on read; nothing is rewritten. Claims by `swarm` do not expire, since a run may wait days for approval.
- **Give to agents.** `swarm.give` claims a bug, follow-up or plan item as `swarm`, starts a run whose goal is built from the entry (and its contract), and records the id in the run's `ticket.json`. `swarm.settle` is idempotent and maps the run's outcome back: deployed closes the item (plan items get an `impl` entry instead, so gate and review still apply), undone reopens a bug or follow-up, rejected releases, a retryable failure keeps the claim.
- **Script copies.** Projects hold their own copy of `trail.js`. `refreshCopy` replaces an older copy when the folder is opened (trusted folders) or the hub loads, and never replaces one with a higher `SCRIPT_VERSION`.

### 10.2l Try again from one agent (0.45.0)

- **Starting points.** Before the planner, builder, bug fixer and reviewer first run, `keep_point` saves that node's input state and a copy of the work folder to `.zing/swarm/<run>/points/<node>/`. The point for the brainstormers is the fresh copy of the project.
- **A retry is a new run.** `swarm.whatif` creates a run with `whatif.json` (source run, agent, note, model, skill), the source's `base.json`, memory and earlier points. The graph's entry edge goes to the chosen node, and its input is the saved state. The source run is not modified.
- **Who is told what.** Only the chosen agent gets the instruction, model and skill. Agents after it are told what was asked, as context, so a reviewer does not fail work for following it.
- **Keeping.** Approval, the changed-since check, backup and undo are unchanged. Once one run of a family is deployed, `settle` rejects its waiting siblings. A ticket stays claimed while any version of it is active.

### 10.2m Board, beads, and switches for a busy machine (0.46.0)

- **Beads.** `extension/beads.js` runs the `bd` program with an argument list and no shell, and gives it a neutral git identity so no personal email is stamped on tasks. Setup uses `bd init --stealth`. `.beads` and `.dolt` are excluded from the agents' copy of a project.
- **Tickets.** `swarm.give` and `settle` accept a beads id wherever they accept a trail id: claim on give (refused while blocked), close on deploy plus an `impl` trail entry with `bead:<id>`, unclaim on reject, reopen on undo.
- **Board.** `extension/kanban.js` derives the five columns from the trail, beads and swarm runs on each load. It stores nothing.
- **Switches.** `extension/swarm/calm.py`, settings in `~/.zingzao/settings.json`, both off by default: wait for memory and CPU headroom before an agent starts, and serialise sandboxed test runs across processes. Idea from cniska/agent-task.

### 10.2n Locked tests, page pictures, and idea to tasks (0.47.0)

- **Locked tests.** `extension/swarm/locked.py`, run in the `freeze` step that every run passes through before approval. If the result modifies or deletes an existing test file, test-runner config or `package.json` scripts, the gate command is run again in the sandbox on a copy of the result with those put back. The outcome (`checks.yours`) is part of the approval event. It informs the person and does not fail the run, because some requested changes need a test to change.
- **Page pictures.** `extension/swarm/look.py` + `look.js`, same step. A read-only call returns up to 10 `type`/`click` steps as data; headless Edge serves a copy of the work from 127.0.0.1, with a dead proxy for every other host and port, and saves two screenshots into the run folder. Any failure is reported on the card and never stops the run. `ZING_SWARM_LOOK=0` turns it off.
- **Idea to tasks.** `swarm.py --grill`: tool-less Claude calls that get the idea and the project's file names (protected files left out) and return questions, then tasks with `after` edges. `beads.plan` creates them in order. Idea from mattpocock/skills (`grill-me`, `to-tickets`).

### 10.2o Red-team findings and fixes (0.47.2)

- **Escape through project settings.** Agents ran with `--setting-sources project` in a folder that agent-written tests can write to. A planted `.claude/settings.json` hook ran as the user when the next agent started. Fixed with `--setting-sources ""`.
- **Reading and sending from tests.** The Low-integrity sandbox blocks writes only; an agent-written test could read user files and send them out. Plain `node` gate commands now run in an AppContainer with no capabilities. Other commands keep the Low-integrity sandbox and are labelled as such.
- **Regression suite.** `tests/test_redteam.py` holds the attacks. Add one whenever a new way for agent output to run or be read is introduced.

### 10.2p Working from the Board (0.48.0)

- Card contents (progress, review, failure reason, cost, suggested team) are derived in `extension/kanban.js` from swarm runs on each load.
- The short team is a `quick` marker file in the run folder; the graph then starts at the builder. The suggestion between short and full team is a fixed rule, not a model call, and its reason is shown before the run starts.
- `extension/queue.js` keeps the queue in `.zing/swarm/queue.json`. A run that ends any way other than deployed pauses it.
- `extension/notify.js` polls run states for the open folder, shows the notifications and ticks the queue, so both work with the hub closed.
- A task whose run failed or was stopped keeps its claim for Resume; giving it again releases the claim first.

### 10.2r Board cards: details, priority, notes, holding (0.50.0)

`extension/cardmeta.js` keeps, per card id, a priority (low, medium, high, critical), a due date (YYYY-MM-DD, checked as a real date), up to 30 notes of 600 characters, the time the card was first seen, a hold flag and a reset time, in `.zing/swarm/board.json` (git-ignored). `kanban.columns` takes `meta` and `now` and puts each card in a column by what is true of it: a held card, or one whose newest runs are three failures in a row since the reset time (stopped runs skipped, a turned-down or deployed run ends the streak), goes to Blocked and cannot be given. Cards sort by priority within a column. `swarm.give` adds the card's notes to the goal (`opts.cardNotes`, kept ahead of the typed note, which stays last). The queue skips a held or parked task. Hand-finishing a task by drag is allowed only from To do or a held or parked card, never for plan items.

`doneWhen` (up to 8 lines of 200 characters) and `onlyFiles` (up to 10 plain relative paths or globs, none absolute, none containing `..`) are also kept per card (0.51.0). `swarm.give` adds `cardmeta.specText` to the goal ahead of the notes (`opts.cardSpec`). `kanban.review(run, only)` warns when the approval's changed files fall outside `only`, using `trail.globRe`. A plan item's own contract (acceptance, files) is shown instead, read-only.

Line-by-line review (0.52.0): `diffview.parse` turns a run's `changes.diff` into files, hunks and numbered lines (the hunk header's line counts decide where a hunk ends, so a changed line that looks like a file header stays a line). `swarm.read` adds `diffFiles` to a run that is waiting. The page lets you comment on lines and sends `s-review` with file, side, line and text; the host rebuilds the code shown from the diff and never from the page, refuses a file that is not in the changes, and sends one `revise` note beginning "Line-by-line review comments" (at most 14 comments, 3900 characters, refused rather than cut off). `lessons.note` ignores such notes.
Parallel runs (0.53.0): `swarm.start`/`give` take `opts.maxParallel` (1 or 2, default 1; the hub reads it from the `parallel` key in `~/.zingzao/settings.json`, set by the Board). A run counts while it is starting, running or waiting for an answer, so two waiting runs fill both places. Each run already has its own copy and its own file fingerprints (`base.json`), so nothing else is shared. `read()` adds `stale` to a run that waits for its final approval: the files it will change whose fingerprint in the person's folder no longer matches the one taken when the copy was made (the deployer's own check, made early). The review card shows these in red and `kanban.review` adds a warning; approving such a run is still refused by the deployer and copies nothing. The queue is unchanged and stays one at a time.
Save as a git branch (0.54.0): `gitbranch.save(root, run)` makes a git worktree in the system temp folder from HEAD, on a new branch `zing/<ticket>-<words of the goal>` (the Board's fixed opening sentence is dropped; a taken name gets `-2`, `-3`), copies the run's result files in (deletes the deleted ones), commits once, then removes the worktree. The folder, the index and the current branch are never touched; on any failure the branch and the worktree are removed. Works when the project folder is inside a larger repository (paths get the folder's prefix). File names that point outside the folder are refused. `push` and `pullRequest` (`git push -u origin`, `gh pr create`) are only called by the hub after the person confirms; the branch name must start with `zing/`.
Snippets (0.55.0): `snippets.js` keeps `[{name, text}]` in `~/.zingzao/snippets.json` (name 30, text 600, 30 items, same name in any case replaces, a damaged file reads as empty, writes go through a temp file and a rename). The Board message carries `snippets`; host handlers `sn-add` and `sn-remove`; the page's `snipPick(textarea)` appends a snippet's text and fires `input`, so the stored draft follows. Snippets are not added to any agent prompt by themselves.
Model per job (0.56.0): `rolemodel.py` decides the `--model` for each Claude call: a what-if for that agent first, then the job's model from `roleModels` in `~/.zingzao/settings.json` (planning: planner and brainstorm*; building: builder and bugfixer; testing: tester; reviewing: reviewer*), then `ZING_SWARM_MODEL`, then none. Only `haiku`, `sonnet` and `opus` are ever passed on. `swarm.js` `roleModelsEnv()` reads and cleans the settings and `launch()` sets `ZING_SWARM_ROLE_MODELS`, so starts, resumes and retries all get it. Helper, looker, solo and workflow-step agents keep the old behaviour.
Earlier tasks' story (0.57.0): `handoff.text(afterIds, runs, cards)` builds a short block (at most 1500 letters, 380 per task) from the latest approved run of each task this one comes after: the builder's or bug fixer's handoff (did, files, assumed, unsure). `beads.list` now also returns `after` (every task it depends on, closed ones too). `give` puts the block into the goal after the card's own words and before the person's note (`withNote` option `earlier`).
Stall watchdog (0.58.0): `watchdog.py` replaces the flat 600-second timer in `ClaudeRunner.ask`. Every line the agent prints counts as a sign of life. Quiet for 80% of `ZING_SWARM_IDLE` (default 600 s) logs a warning once; quiet for all of it, or `ZING_SWARM_CAP` (default 2700 s) in all, kills the whole process tree (`taskkill /T` on Windows, a process group elsewhere) and the error text starts with timed out, so it keeps the `slow` kind and its one automatic retry. Values outside sane ranges fall back to the defaults.
Pinned model, skill, fuller contract (0.59.0): `cardmeta` gains `model` (haiku, sonnet, opus or empty), `skill` (a name, at most 80 letters), `mustNot` (6 lines of 200) and `stopWhen` (4 lines of 200); `specText` adds Do not change or break and Stop and put your question in blocked lines. `give` resolves the pinned skill with `hub.listSkills` before claiming anything and passes `cardModel` and `cardSkill`; `start` writes `card-model.txt` and `card-skill.json` in the run folder, `Ctx` reads the model (so resumes and retries keep it) and `rolemodel.pick` puts it after a what-if and before the job and global models; the skill is copied into the work folder like a what-if skill and the goal names it. The `Handoff` model gains `verified` and `risks`; `handoff.text` and the Handoff panel show them.
Snooze (0.60.0): `cardmeta.snooze(root, id, 'YYYY-MM-DD')` (a real date after today) stores `snooze`; `kanban.holdReason(runs, meta, now)` returns `snoozed` while the day is still ahead, so the Board puts the card in Blocked and `queue.deps().ready` and `h-give` skip it. Nothing needs to run on the day: once `today >= snooze` the reason is empty, the card is back in To do and carries `woke`. `release` clears it. Host message `c-snooze` (To do cards only).
Merge (0.61.0): `swarm.rebase(root, id, runner, env, opts)` needs a waiting final approval with `stale` files and a normal or short-team run; it rejects that run through `decide`, waits for it to stop, `settle`s so the task is free, then starts the same ticket again (or a fresh goal if it had none) with `opts.rebase`, the text from `rebaseText` (the files that moved plus the old diff, at most 2200 letters). `withNote` appends it and now keeps at least 600 letters of the goal itself. The new run copies the folder as it is now, so its fingerprints are current and nothing clashes. Host message `s-merge` confirms first (it spends Claude again). The review object carries `stale`, so the Board card shows Merge it for me in place of Approve.
Goal loop (0.62.0): `cardmeta.rounds` (0 or 1 to 6) is written to the run as `fix-rounds.txt`; `rounds.py` reads it (`limit`), decides `next_step(fixes, cap, stalled)` and words the stop (`why_stopped`). `stalled` is set when the bug fixer's pass changed no file, and reset whenever the fix counter resets. The done-when lines already reach the reviewer through the card spec in the goal. Both limits apply: the round cap and no-progress.
Spending limits (0.63.0): `budget.py` reads `ZING_SWARM_BUDGET` (0.01 to 1000 dollars), gives each call `--max-budget-usd` for what is left, and adds up `cost` events (`total_cost_usd` from the result event) in the run log so a retry or resume still counts them. `Ctx.ask` refuses a new call once the cap is used (error kind `budget`, not auto-retried, but Retry works); a result with subtype `error_max_budget_usd` is turned into the same message. JS: `swarm.limits(home)` reads `budget.run`/`budget.day` from `~/.zingzao/settings.json`, `budgetEnv` passes the run cap, `spentToday` sums runs started today, and `start` refuses when the day is used up. Practice agents can pretend to cost money with `ZING_SWARM_PRACTICE_COST` for tests.
Locked rules (0.64.0): `lessons.lock(root, id, rel)` stores `test` on an approved rule (the file must exist inside the project and look like a test: a tests/spec folder, `*.test.*`, `*.spec.*`, `test_*.py`, `*_test.py|go`), `unlock`, and `testFiles(root)` lists candidates. `learned.md` says the test guards the rule. `guards.py` loads approved rules with a test and, at freeze, reports changed or deleted guard tests in `checks.json` as `guards`; `kanban.review` turns them into a warning and Approve anyway, and the swarm panel shows a red alert.
Repeat (0.65.0): `cardmeta` holds `repeatEvery` (0 or 1 to 365), `repeatNext`, `repeatAuto`, `repeatAgent` and `repeatPending`; setting 0 clears them all. `recur.tick(root, deps, now)` (run with the queue tick, on the Board refresh and the 4 second timer) reopens a closed card that is due, moves `repeatNext` on, notes it, and for `repeatAuto` cards gives it (solo agent if chosen) when no run is active; a failed start is noted once. Open cards are left alone so nothing piles up.
Debate (0.66.0): `cardmeta.debate` writes a `debate` marker in the run (full team only: not quick, solo or workflow). `debate.py` builds the anonymous prompt (`prompt`), the `digest` (disagreements kept, files checked, and a warning when nobody named a file) and the planner `NOTE`. The graph becomes brainstorm, then debate (three `brainstorm-debate-A/B/C` calls in parallel, typed as `Rebuttal`, planning-job model), then planner. The design follows common multi-agent-debate setups: anonymous peer replies, a separate synthesizer, and a guard against false consensus.
Traces (0.67.0): `toolcalls.py` turns Claude Code's stream events into `{kind: call|result, tool, input|text, error}` (arguments cut to 300 letters, results to 600) and `ClaudeRunner.ask` appends them to the run's `trace.jsonl`. `agent_step` saves a diff after each builder or bug-fixer round (`trace/NN-agent.diff`, 200 KB at most) with a `snapshot` event. `swarm.timeline(root, id)` merges events and trace in time order; `swarm.snapshotDiff` reads one diff by its plain file name only. Host messages `s-timeline` and `s-snapshot`. All of it stays inside the git-ignored run folder.
Notes to Board (0.68.0): `toBoard(row, title, text)` adds `x-task` and `x-note` messages. The host asks for the task name (input box) or the task (quick pick of To do and Blocked cards), creates the card the same way Add task does (beads, else a trail bug), or calls `cardmeta.addNote(..., 'note')`. Text is cut to 1500 letters for a task and 600 for a note, and prefixed so the agents treat it as background.
Safe writes (0.68.1): `safewrite.writeFile(file, text)` writes `file.<pid>.<time>.tmp` then renames it over the file; on a failed write the temp file is removed and the old file stays; on EPERM, EBUSY or EACCES from the rename (Windows) it saves directly. Used by cardmeta, queue, book, learner, improve, workflows, the swarm's ticket settle files and the Board settings. SQLite with compare-and-swap claims was considered and not needed: there is one writing process.
Repeat brake (0.69.0): `recur.tick` asks `deps.failStreak(root, id)`, the count of the card's most recent runs in a row with status failed, gave-up or rejected (a stopped or finished run ends the count). At 3 or more it sets `repeatAuto` false and adds one note. Idea taken from the consecutive-failure circuit breaker in Hermes Kanban.
Cards (0.70.0): `dupes.findOpen(columns, title)` (Board add and Make a task); `bulk.apply(root, {find}, ids, action, value)` with actions priority, snooze, hold, release (host message `c-bulk`, at most 100 ids, each card checked by the single-card rules); `cardmeta.attach/detach` keep project-relative paths in `attached` (max 8; no .., drive letters, .git, .env, keys or certificates) and `specText` tells the agents to read them first (host messages `c-attach` with the file picker, `c-detach`). Ideas taken from Hermes Kanban: idempotency key, bulk verbs, attachments.
Plan limits (0.71.0, display removed in 0.75.0): the Claude stream's `rate_limit_event` is still saved by limits.py to the usage file, and `usage.js` still reads it, but only for the quiet guards: `queue.deps.limitHigh` pauses the queue and `recur.deps.limitHigh` holds automatic starts at 90% or more. There is no meter in the hub or the Coach, no Check now button and no warning in the run dialogs.
Checks (0.72.0): cardmeta `checkCmd` (needs repeatEvery; one line, max 200) and `checks` (last 20 results); `checks.js` `approve/isApproved` (sha256 fingerprints in ~/.zingzao/approved-checks.json) and `run(root, cmd, {timeoutSec})` (shell command in the project folder, secret-named env vars removed, 300 s default, tail 1500 letters); `recur.runCheck` closes the card on a pass and reopens it with a note on a failure (sets repeatPending only when repeatAuto is on) and emits check-failed for the editor message; `recur.tick` returns the promises of the checks it started. Not run in the test sandbox, because the sandbox changes Windows permissions on the folder it runs in.
Per-file restore (0.73.0): `swarm.changedFiles(root,id)` reads the run's backup/manifest.json and reports each file as agents, back or edited (sha256 against the manifest's before and after); `swarm.undoFile(root,id,file,{force})` restores one file from backup/files, deletes a file that was new, refuses an edited file unless force (error code edited), refuses paths not in the manifest or outside the folder, and logs a file-restored event. Host message s-undo-file uses a Quick Pick and a confirm.
Per-agent control and usage (0.74.0): `agentctl.py` (`wanted`/`set_wanted` read and write <run>/control.json as {agent: {do: pause|stop}}, `suspend_tree`/`resume_tree` use NtSuspendProcess over the process tree on Windows and SIGSTOP/SIGCONT on the process group elsewhere); ClaudeRunner.ask emits call-start, agent-paused, agent-resumed, call-end and polls the file every second in its watcher thread; a stop raises StoppedByPerson (not NotRetryable, so the work copy is kept and the run is retryable); the cost event now carries tin (input plus cache tokens), tout and secs; swarm.js read() adds usage and perAgent rows; `swarm.agentControl(root,id,agent,action)` writes the file (pause, resume, stop); control.json is deleted when a process starts so an old request never hits a retry.
Parallel builders (0.76.0): `team_build` in swarm.py is shared by the workflow Team build step and the normal builder node. The split (agent planner:split, a Split of up to 6 Parts) carries `after` (part numbers); `clean_parts` folds extra parts into the last allowed one and drops bad numbers, `plan_waves` groups parts into rounds of at most cap whose earlier parts are done (a circle falls back to one at a time). Each round: parts run in a thread pool, each in a copy of ctx.work, are merged with same-file clash detection (the later part is redone on top), and only then does the next round copy the merged work. The ledger (parallel.json, or team-N.json for workflows) records parts, rounds, done, merged, redo, finished, so a retry reruns only what did not finish; an old-format ledger is discarded. The run's builder count is builders.txt (2 to 6, written from card.builders; workflows and single agents ignore it). Parts are agents named builder:part:K; messages are logged under builder. swarm.buildCost(root) averages one builder call's cost from recent runs for the preview. Fixed in swarm.js: launch's exit handler only forgets its own process, so a late exit of the old run cannot hide the retried one.
Draft runs and MCP (0.77.0): the swarm can stop after the brainstormers, the planner or a spec writer (stop-after.txt in the run folder; a read-only answer, no build). MCP: extension/mcpservers.js adds and removes servers in the project's .mcp.json, keeps approvals as fingerprints in ~/.zingzao/approved-mcp.json, and builds a per-run config in the run's work folder (never the project). Claude is started with --mcp-config for that file plus --allowedTools limited to mcp__<server> names, still with --strict-mcp-config and --setting-sources empty.
Choosing agents per task (0.78.0): the card field agents (ordered ids) becomes agents.txt in the run folder; Ctx.agents; build_graph picks the ticked stages (PIPE order), adds a seed node that gives skipped stages plain defaults (plan from the goal, no tests run, no reviewer), a specnode and a draft_end node that answers when neither the builder nor the bug fixer is ticked. Skills: card skills (up to 4) become a list in card-skill.json. Replaces stop-after.txt from 0.77.0.
Project map (0.79.0): extension/swarm/projectmap.py builds the map with plain pattern matching (12,000 letters at most, shallow files first, at most 40 files from any one top-level folder, secrets and vendor folders skipped). Ctx.map holds it for real Claude runs and ClaudeRunner.ask puts it before every prompt. Turn it off with ZING_SWARM_MAP=0 or a file called no-map in the run folder.


### 10.2q Teaching the agents (0.49.0)

- `extension/lessons.js` keeps the person's notes in `.zing/lessons.json`. Notes are grouped by the words they share (no model call). A group is suggested at 3, or at once for a `remember:` note. Rules are written only on approval, to `.zing/steering/learned.md` (the house-rules folder the swarm already reads), newest 20 only. Agent output never becomes a note: only words the person typed.
- `extension/improve.js` runs an agent's job against real tasks, old then changed, as solo trial runs (`trial` marker; the job text comes from the run's `jobs` option, not from disk). Trials are turned down at the end, so no change reaches the project. Winners: tests decide when only one version passes, otherwise a blind judge (A/B order random, no mention of which is changed). Verdict rules in `verdict()`: fewer passes never keeps; strictly better keeps; a tie keeps only if shorter. A longer job is refused when nothing failed. Changing the job needs the person's click; the previous job is saved in `.zing/agents-history/<agent>/`.
- Judge and proposal prompts run through `swarm.py --ask`: no tools, no settings, no project files. Both mark task and output text as data, not instructions.
- While an improvement runs the folder is marked busy (`.zing/improve/busy.json`); the Board queue, Give and New run wait.
- Ideas taken from darwin-skill (judge outputs, strict ratchet, tie goes to the shorter, one change at a time, rollback) and claude-reflect (queue the corrections, review before applying). No code was copied.

### 10.3 Ideas considered and left out

| Idea | Why left out |
|---|---|
| Firstmate's manager agent, tmux crewmates and zero-token event watcher | ZingZao does not launch agents; the person opens each one. A watcher would add a background process. Claims, questions and the push gate cover coordination without it. |
| Lavish visual-feedback browser | The hub already sends a node's brief to the agent; a second browser surface was not justified. |
| Treehouse's pre-warmed worktree pool | A pool only saves time at high agent counts; one worktree per named agent is enough here. |
| Automatic merging of agent branches | A wrong merge is costly and hard to undo; left to the person. |
| Model routing and a task-graph engine (Kun Chen's notes) | `harness.json` already has a `model` field per node for the agent to read, but nothing routes or schedules automatically. Unverified value at this scale. |
| Hermes runtime, search index, automatic skill drafting, model-driven reflection | See section 1c.3. |
| Auto-sending the role prompt, or auto-starting agents in the background | The prompt is placed in the chat box and the person presses Enter; unattended agents were not wanted. |
| Enforcement for Codex, Gemini and Cline | No hook point was verified for them; they rely on the rules text, the push gate and the merge checks. |

### 10.4 Verification of the shipped version

| Check | Result |
|---|---|
| Automated tests | 132 JavaScript tests (trail, hub, demo, push gate, multi-agent, merge, guard, activation, contracts, plan, instincts, compact, telemetry, REST) and the Python suite pass. |
| Demo gate | First run fails on a real bug, second passes after the fix; the chain verifies; every trail ID cited in the demo's documents exists. |
| Push gate with real git | A failing gate blocked a push to a local remote; the bypass and a passing gate allowed it. |
| Claims | Conflicting claim refused; release frees it; a builder cannot claim a review of own work; a different agent can. |
| Merge with real git | Refused with no review, with a self-review, with an unclaimed agent, with uncommitted changes and on conflict; merged when review and gates pass; main untouched and temp workspace removed when a gate fails. |
| Guard hook | Called as a real subprocess with a Claude Code style JSON payload: exit 2 with a reason when unclaimed, exit 0 when claimed, exit 2 outside the workspace, exit 0 on garbage input. |
| Workspaces with real git | Created a worktree; a claim and a gate run from inside it reached the main trail and ran in the workspace; removal refused with uncommitted changes. |
| Agent buttons | In a folder that is not trusted, Claude Code, Codex and Cline are switched off by the editor, so their icons vanish. ZingZao now shows one status-bar button per agent and a trust notice; verified with a simulated editor only. |
| Contracts and Pydantic | Generated `models.py` imported in Python (pydantic 2.13) loads a real trail, and rejects a bad contract and a bad claim. |
| REST server | Real HTTP calls: 401 without or with a wrong token, 403 for another host name, typed input rejected with details, 409 on a claim conflict, state/entries/contracts endpoints, body limit. |
| Telemetry | A local HTTP server received the span with the expected attributes and headers; a dead endpoint did not break logging. |
| Hub UI | Rendered headlessly in Edge and checked in screenshots; page script syntax-checked. |
| Fresh clone of the demo branch | `verify` reports a valid chain. |

**Not tested:** the tabs inside the real ZingZao window (the buttons *Start an agent*, *Merge*, *Enforce the rules*, *Answer*, *Release* and *Add a push gate* use VS Code dialogs that were not exercised), Claude Code hooks (including the guard's exit-code-2 refusal) firing in a live session, the startup note opening an agent in a new window, real agents obeying the claim rules, two real agents running at once, merging workspace branches, and anything on a second computer. Perplexity and foundry-research need API keys the owner must supply.
