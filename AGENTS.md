<!-- zingzao-harness:start -->
## Harness trail (ZingZao)
Verifiable log in `.zing/`. Read `.zing/ACTIVE.md` first. Look up before you search or re-debug: `node .zing/trail.js list --q <word>` or `--ref file:<path>`. Read a knowledge map index if one exists (docs/project-knowledge, docs/codebase, .onboard, .context).
- Log outcomes, not transcripts (title 140 chars, text 400 words): `node .zing/trail.js add <kind> "title" --text "..." --ref <ID|mem:|file:|commit:|chat:|skill:> --by <you>`. Kinds: bug research idea impl memory decision spec followup lookup review knowledge note question.
- Spec part = `spec`, its work = `impl` with `--ref <SPC id>`. `followup` needs `--from <id>` (+ `--due YYYY-MM-DD`). Close with `status <id> done --note "evidence"`. Research needs `--source <url>`.
- Prove by command: `gate <id>`, then an independent `review --verdict pass|fail`. Loop `stage plan|build|verify|log|learn` has a round cap; at the cap log a `decision` and ask. Same failure twice: make it a test or rule.
- Several agents: `claim <ID> --by <you> [--role review]` before starting an item (refused if held, or if you built it and want to review it); `release <ID> --by <you>` when done. Stuck on a choice only the person can make: `add question "..."`, then carry on elsewhere.
- `--tokens N` only if you know the real count. Never edit trail.jsonl; `verify` detects it.
<!-- zingzao-harness:end -->
