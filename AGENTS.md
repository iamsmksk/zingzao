<!-- zingzao-harness:start -->
## Harness trail (ZingZao)
Verifiable log in `.zing/`. Read `.zing/ACTIVE.md` first. Look up before you search or re-debug: `node .zing/trail.js list --q <word>` or `--ref file:<path>`. Read a knowledge map index if one exists (docs/project-knowledge, docs/codebase, .onboard, .context).
- Log outcomes, not transcripts (title 140 chars, text 400 words): `node .zing/trail.js add <kind> "title" --text "..." --ref <ID|mem:|file:|commit:|chat:|skill:> --by <you>`. Kinds: bug research idea impl memory decision spec followup lookup review knowledge note question.
- Work = `impl --ref <SPC id>`. `followup` needs `--from <id>` (+ `--due YYYY-MM-DD`). Close with `status <id> done --note "evidence"`. Research needs `--source <url>`.
- Prove by command: `gate <id>`, then an independent `review --verdict pass|fail`. `stage plan|build|verify|log|learn` has a round cap; at the cap log a `decision` and ask. Same failure twice: make it a test or rule.
- Plan: `plan` lists items with contracts (accept, gate, files); `plan next` gives the next. An item passes with an impl, a passing gate and a review by a different agent.
- Several agents: `claim <ID> --by <you> [--role review]` before starting (refused if held, or if you built it and want to review); `release <ID> --by <you>` when done. Refused edit = no claim, or you are a reviewer. A choice only the person can make: `add question "..."`, carry on elsewhere.
- `--tokens N` only if you know the real count. Never edit trail.jsonl; `verify` detects it.
<!-- zingzao-harness:end -->
