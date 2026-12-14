# ZingZao harness demo: a todo page, built the harness way

This folder is a finished worked example. A small todo page (`index.html` + `todo.js`) was built through the loop **plan → build → verify → log → learn**, and every step left a record. Open the **Agent hub** (the hub button in the status bar), then the **Harness** and **How it works** tabs, to see all of it.

The history here is real in one sense and staged in another:
- **Real:** the trail is a genuine hash-chained log (`node .zing/trail.js verify` passes); the gate really ran `node --test tests` twice, once failing (a bug in `toggle`) and once passing after the fix.
- **Staged:** a script wrote the entries and the knowledge docs, not an AI agent. In your own projects agents write them. The note `MEM-0001` points to a made-up memory.

## How the files connect

```
 you ──► Agent (Claude Code / Codex / Gemini / Cline)
              │ reads at session start
              ▼
   CLAUDE.md / AGENTS.md / GEMINI.md      short rules block: "use the trail"
   .claude/settings.json                  hooks: print the brief, log checkpoints
   .zing/ACTIVE.md   ◄── rebuilt on every log, capped ~700 tokens
              │
              │ agent runs:  node .zing/trail.js add|list|gate|status|verify
              ▼
   .zing/trail.js ──writes──► .zing/trail/trail.jsonl   (the record: hash-chained)
        │                              │ renders
        │ runs gates from              ├─► .zing/TRAIL.md          (index for people and agents)
        ▼                              └─► .zing/trail/<kind>.md   (full text per kind)
   .zing/harness.json  graph, gates (node --test tests), loop goal and round cap

   docs/project-knowledge/  .onboard/        what the code does, with evidence
        ▲  referenced from trail entries by  --ref file:...
```

## Read it in this order

1. `.zing/ACTIVE.md`: what an agent sees first (loop step, open items, latest entries).
2. `.zing/TRAIL.md`: everything logged, newest first, by kind.
3. `.zing/trail/bug.md`, `decision.md`, `research.md`: full text. Follow the IDs (`BUG-0001` is found by `GATE-0001`, fixed by `IMP-0002`, proven by `GATE-0002`).
4. `docs/project-knowledge/index.md` and `.onboard/toggle-todo.md`: the code knowledge, each claim tied to a file and line.
5. `.zing/harness.json`: the graph, the gate command and the loop cap.

## Things to try

- In the hub: click a node in the graph, press **Run gate: Tests**, press **Verify trail**.
- Edit any line of `.zing/trail/trail.jsonl` by hand, then press **Verify trail**: it reports where the chain broke. (Undo your edit afterwards.)
- Open `index.html` in a browser and click through it. That is the open follow-up `FUP-0002`; when you have done it, mark it done in the Work section.
- Ask your agent: "use the zing-harness skill and add saving to localStorage" and watch new entries appear.
