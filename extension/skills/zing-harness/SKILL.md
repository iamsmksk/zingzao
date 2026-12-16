---
name: zing-harness
description: Work inside a ZingZao harness folder (one with .zing/trail.js): look up the trail before searching, follow the plan-build-verify-log-learn loop, log outcomes with refs, stop at the cap.
---
<!-- zingzao-managed -->

# ZingZao harness loop

Commands run from the project root. If `.zing/trail.js` is missing, tell the person to press Set up the harness (Agent hub, Harness tab) and stop.

## Economy rules (they decide every choice here)
1. Command before model: gates, `verify`, `check` cost no tokens. Use them instead of judging by eye.
2. Look up before you search: `node .zing/trail.js list --q <word>` or `--ref file:<path>` before re-reading code, the web or re-debugging. Cite what you find with `--ref`.
3. Pointers before bodies: read titles, then `show <ID>` only for the ones you need.
4. Log outcomes, not transcripts: one entry per finding, decision or change. Title 140 characters, text 400 words; longer detail goes in a file referenced with `--ref file:<path>`.
5. Every loop has a round cap (and maybe a token budget). At a cap, stop and ask. Do not start another pass.

## Steps
1. **Orient**: read `.zing/ACTIVE.md` (or `node .zing/trail.js brief`; for one step `brief --node build`). Read a knowledge map index if one exists.
2. **plan**: `stage plan`. Split a spec into `spec` entries, one per part. Log choices as `decision`, options as `idea`.
3. **build**: `stage build`. Small steps, test first. Each change is an `impl` with `--ref <SPC id>`, `--ref file:<path>`, `--ref commit:<sha>`. A bug found is a `bug`; code you had to study is a `lookup` with `--ref file:`. A `followup` needs `--from <id>` and optionally `--due YYYY-MM-DD`.
4. **verify**: `stage verify`, run `gate <id>` for each gate in `.zing/harness.json`, read the output. Then an independent check: `add review "<requirement>: <result>" --verdict pass|fail --ref <ids> --text "evidence"`. Prefer a fresh context or another agent; say if you could not.
5. **log**: close what is finished: `status <ID> done --note "evidence"`. Log the memory or chats you relied on as `memory` (`--ref mem:<id>`), skills you used with `--ref skill:<name>`, research with `--source <url>` and `--confidence`.
6. **learn**: `stage learn`. If `repeats` lists something, propose one durable fix (test, lint rule, or a line in CLAUDE.md or AGENTS.md) and ask before adding it. Do not write or change skills on your own; propose them as a `followup`.

## Long plans and contracts
- `node .zing/trail.js plan` shows the plan; `plan next` gives the next unclaimed item with its contract (accept, gate, files). Take one item per session: claim it, build only inside its `files`, run its gate, log the `impl`, release. Do not mark it done yourself: it passes when the gate has passed since your last change and a different agent has logged a passing review.
- End each session in a clean state: nothing left claimed, `ACTIVE.md` accurate, work committed.
- Python tools can read the trail with the generated models in `.zing/contracts/models.py` (`read_trail()`).

## Several agents at once
- **Claim before you start.** `node .zing/trail.js claim <SPC or FUP id> --by <your name>`. It is refused if another agent holds the item: pick another. `release <id> --by <your name>` when you finish or give up. `claims` lists who holds what; ACTIVE.md shows it too.
- **Review from fresh eyes.** `claim <IMP or SPC id> --by <name> --role review` is refused for the agent that built the work. Do the review in a fresh context and log it with `add review ... --verdict pass|fail`.
- **Own workspace.** If you were opened in `.zing/worktrees/<name>`, you are on branch `zing/<name>`; edit only there. The same `node .zing/trail.js` commands write to the shared trail, and `gate` runs in your workspace. Commit on your branch. Never switch to another agent's branch or edit its folder. Do not merge: the person presses Merge, which needs your claim, a passing review from a different agent and passing gates.
- **Refused edit.** If an edit is refused by the ZingZao guard, you have no build claim (claim an item) or you hold only a review claim (reviewers do not edit). Do not try to get around it.
- **Ask, do not guess.** A choice only the person can make: `add question "..." --text "what it blocks"`, then continue with something else. When ACTIVE.md says "Needs the person", do not guess those. The person answers in the hub (or `answer <QST id> "text"`), which logs a decision.

## Stop rules
- Stop when `loop.stopWhen` in `.zing/harness.json` is true and say which entries prove it.
- `stage plan` refuses past the round cap. Log a `decision` explaining what still fails and ask the person; never raise the cap yourself.
- If `ACTIVE.md` says BUDGET REACHED, stop and ask.
- Pass `--tokens N` only when you really know the count. Never edit `.zing/trail/trail.jsonl`; finish with `node .zing/trail.js verify`.
