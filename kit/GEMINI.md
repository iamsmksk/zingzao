# Gemini CLI entry point

The tutor rules live in `AGENTS.md`, shared by every AI agent (Claude Code,
Codex, Gemini and others). Gemini CLI loads them through the import below.

@AGENTS.md

Gemini CLI has no slash commands from this folder: type the words in AGENTS.md
(`start`, `lesson`, `exercise`, `hint`, `check`, `review`, `progress`, `mock`,
`buddy`) as plain messages. Run `tools/progress.py` yourself to read the
learner's progress.
