# Claude Code entry point

The tutor rules live in `AGENTS.md`, shared by every AI agent (Claude Code,
Codex, Gemini and others). Claude Code loads them through the import below.

@AGENTS.md

## Claude Code extras (only in Claude Code)

- A SessionStart hook (`.claude/hooks/progress_context.py`) already shows you the
  learner's progress summary, so you can skip the "run tools/progress.py" step
  if that summary is in your context.
- The commands in AGENTS.md are real slash commands here (`.claude/commands/`),
  and `hint`, `check`, `review` are skills that trigger automatically
  (`.claude/skills/`). Helper subagents are in `.claude/agents/`.
