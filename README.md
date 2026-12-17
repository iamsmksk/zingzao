# ZingZao harness demo: a todo page, built the harness way

This folder is a finished worked example. A small todo page (`index.html` + `todo.js`) was built through the loop **plan → build → verify → log → learn**, and every step left a record. Open the **Agent hub** (the hub button in the status bar), then the **Harness** and **How it works** tabs, to see all of it.

The history here is real in one sense and staged in another:
- **Real:** the trail is a genuine hash-chained log (`node .zing/trail.js verify` passes); the gate really ran `node --test` twice, once failing (a bug in `toggle`) and once passing after the fix.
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
   .zing/harness.json  graph, gates (node --test), loop goal and round cap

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

## Two agents on one project

The trail shows two agents, `builder` and `reviewer`, plus you:

- **Claims.** Before building, `builder` took `SPC-0001` to `SPC-0004` (`CLM-0001` to `CLM-0004`). Before reviewing, `reviewer` took `IMP-0002` and `IMP-0003` as a *review* claim. A claim is refused while someone else holds the item, and a review claim is refused for the agent that built the work, so the check always comes from fresh eyes. Finished claims show as released.
- **Questions for you.** `QST-0001` was a question the builder could not settle alone; the demo answered it (`DEC-0002`). `QST-0002` is still open on purpose: it shows in the hub as *needs you* and in `.zing/ACTIVE.md` as "Needs the person", so an agent knows not to guess.
- **Separate workspaces.** In a git repository the hub button *Start an agent workspace* gives each agent its own git worktree under `.zing/worktrees/<name>`, so two agents never edit the same files. Their `node .zing/trail.js` commands still write to the one shared trail. This demo folder is not a git repository, so that button is not offered here.

## The plan and its contracts

The four spec parts are *plan items* with contracts. Run `node .zing/trail.js plan`: three pass (implementation, a passing gate after the last change, and a review from the other agent) and the page item does not, because its review failed. Try `node .zing/trail.js contracts` to write JSON Schemas and Pydantic models to `.zing/contracts/`, or `node .zing/trail.js serve` for the local board.

## Try the agent swarm

1. Open the Agent hub (bottom bar) and click the **Agent swarm** tab.
2. Press **Run the demo (free)**, then **Deploy**. The first time, it asks you to press **Set up LangGraph**.
3. Watch the boxes light up: three brainstormers at once, then the planner, the builder, the tests. The first version has a bug on purpose, so the tests go red and the bug fixer takes over. Click any box to read what that agent did.
4. When the **You** box turns yellow, read the changes and press **Approve and deploy**, or **Reject**, or type something in the box and press **Ask for changes** to send the agents round again. Nothing in this folder changes before you approve.

The demo agents are scripted (the file edits and test runs are real, their words are not) so it costs nothing. For real ones, type a goal, keep **Real agents (Claude Code)** selected and press **Deploy the swarm**. For example: *Add a countOpen function that returns how many todos are not ticked, with a test.*

## Keep your files safe

In the **Agent swarm** tab there are three buttons next to *Safety and rules*: **Protected files** (what the agents may never see) and **House rules** (what every agent must follow). After you approve a run, **Undo this run** puts your files back.

## Make your own agent

In the **Agent swarm** tab, scroll to **My agents** and press **New agent**. Give it a name and a job, tick a skill or two, and save. Press **Run** to call it on its own, or **Join the swarm** to have it take part in every run.

## Make your own workflow

In the **Agent swarm** tab, scroll to **Workflows**, press **New workflow**, then **prototype then integrate** and **Save workflow**. Press **Run**, type an idea (for example *a button that clears all ticked todos*), choose **Practice agents** to try it free, and run it. It will stop twice for you: once to try the prototype, once to approve the finished work.

### Try an idea before building it

In **New workflow** choose **try before building** and save it. Its first step is a **Try-out**: an agent writes a tiny experiment, it is really run in a sandbox, and you get a verdict (*it works*, *it works with limits*, or *it won't work*) before anything is built. If the answer is no, it stops and asks you what to do. Try-outs are most interesting with real agents, for example with the task *save my todos so they are still there after I close the page*.

While agents work, open **Handoff** under any of them to see what it did, what it assumed and what it is not sure about. If an agent is missing something only you know, you get a question card. If a run fails, press **Retry from where it stopped**.

### Chat or swarm, team builds and memory

Start typing a task in the **Agent swarm** tab and a line appears under the box suggesting where it should go: try *make the Add button green*, then *add dark mode, with tests*, then *add a note to all 15 modules*. That last one offers **Use big job**, a workflow whose first step splits the work between several builders working at once; run it with **Practice agents** to watch. Ask it for a change or reject it, start another run, and open **What the agents were told about earlier runs**.

### Try giving a bug to the agents

1. Open the Agent hub, then the **Harness** tab.
2. Find an open follow-up or bug and press **Give to agents**. Pick **Practice agents** to try it for free.
3. Watch them work, then approve or reject. Back in the Harness tab, see what happened to the item.

### Try the same task two ways

1. Open the Agent hub, the **Agent swarm** tab, and press **Run the demo (free)**.
2. When it waits for you, click **Builder** in the graph. Write what should be different and press **Try again**.
3. Compare the two versions and press **Keep this** on one. (Practice agents are scripted, so both versions will look alike. Use real agents to see your sentence change the code.)

### Try tasks that wait for each other

1. Open the Agent hub, click **Board** and press **Set up beads in this folder** (needs beads: `npm install -g @beads/bd`).
2. Add a task `count the todos left`. Add another, `show the count on the page`, and pick **Only after: count the todos left**. It lands in Blocked.
3. Press **Give to agents** on the first one (real agents) and approve their work. Watch the second one move to To do.

### Try an idea, and watch your tests catch a change

1. **Board** tab: write `I want to be able to give a todo a due date` and press **Ask me questions**. Answer them, press **Make the tasks**, then **Put these on the board**.
2. **Agent swarm** tab: give the real agents `New todos should appear at the top of the list instead of the bottom. Update the tests to match.`
3. After a minute or two, look at the Approve card. It tells you one of your old tests no longer passes, and shows a picture of the list with the newest todo on top.

### Try teaching the agents

1. **Board** tab: give a task to the agents, and when it comes back press **Ask for changes** with a note like `keep it simple, don't touch the colours`. Do it a few times, or start a note with `remember:`.
2. Open **What you have taught the agents** on the Board. Approve the rule it suggests.
3. **Agent swarm** tab, under **My agents**: make a builder agent, then press **Improve** and pick a task. Wait for the verdict, and keep the change only if you like it. **Go back to this one** undoes it.

### Try working from the Board

1. **Board** tab: add a task, `make the Add button bigger`, and press **Give to agents**. Leave it on *Let ZingZao pick*, write `keep it simple` in the box, press **Start** and choose real agents.
2. Watch the line on the card fill up. When ZingZao tells you it is ready, look at the picture on the card and press **Approve**.
3. Add two more small tasks, tick **add to a queue** on both and press **Do these in order**.

### Try a race

In **New workflow** choose **race two ideas**, save it and run it with **Practice agents**. Two prototypes are made at the same time and you pick one. At the end the tests and two checks run at the same time.
