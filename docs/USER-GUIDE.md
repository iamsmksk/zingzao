# ZingZao: user guide

A coding tutor in its own editor. You write the code; it explains, guides, checks and remembers what you find hard.

**ZingZao is not a new editor. It is a wrapper around [VSCodium](https://vscodium.com)** (the free community build of VS Code): setup downloads VSCodium and adds a tutor, lessons and the ZingZao look to it. You bring your own AI. See [What this is](../README.md#what-this-is).

## Open it

- Press the Windows key, type **ZingZao**, press Enter. Or double-click the **ZingZao** icon on your desktop.
- To keep it on the taskbar: while it is open, right-click its taskbar icon and choose **Pin to taskbar**.
- First time only: if asked, choose **Yes, I trust the authors**. Without trust the tutor panels stay off.

## Your first 15 minutes

1. Right side, **Learn**: read the **Today** card and do the warm-up drills.
2. Left side: choose **Clamp** (a small first function).
3. **Learn > Guide**: write your plan in plain words, **Check my plan**, then **Start lesson**.
4. Type each step in the middle editor, then **Check my step**. Stuck? **Show me**.
5. When all tests pass, read the recap, then try **Train > Practice > Explain it back**.

## The screen

| Where | What is there |
|---|---|
| Left | The question, four hints, your notes, **+ New question** |
| Middle | Your code |
| Right | **Learn** (Guide, Tutor), **Check** (Tests, Visualizer, Board), **Train** (Practice, Drill), **?** help |

Rest the pointer on a button or tab to see what it does. Turn this off under **?**.

## Buttons above your code

| Button | Does |
|---|---|
| Run (Ctrl+Enter) | Tries your code on the examples |
| Submit (double tick) | Also tries hidden cases |
| Visualize (eye) | Steps through your program line by line |
| Hint (bulb) | Opens the next hint |
| Autocomplete (sparkle / crossed circle) | Suggestions on / off. Never writes solutions |
| Suggest switch (status bar, bottom right) | Click to turn the wand on or off; your choice is remembered |
| Suggest next lines (wand) | Grey text for the next one to three lines. Tab accepts it, Esc drops it. Only when you press it; not in solo rounds, interview mode, lessons or walkthroughs |
| Review (speech bubble) | Up to three short comments beside your lines |
| Right-click a line > Explain this line | Plain explanation of that line |

Errors appear beside the broken line in plain words. They disappear when you type.

## Learning tools

- **Explain it simply:** under the question and under each hint you have opened. Everyday words and a comparison, no new clues. Uses your AI; off in solo rounds.
- **Watch me solve it** (Learn > Guide): the tutor first restates the problem, works an example by hand, names the pattern and gives a plan; then types one line each time you press **Next line**, explaining why it is there. **Now I try** puts your file back, and the question is due tomorrow to write from memory. Its code is checked against the tests before it types, and does not count as your solve.
- **My Coding Book:** a PDF at `zingzao-lessons\progress\book\My Coding Book.pdf`. Each finished walkthrough (method, picture, plan, code, line notes, recall questions) and each diagram your tutor draws about a question is added to it. Press **Show another way** at the end of a walkthrough to add a second method. Open it with **Open my coding book** (Learn > Guide). Close the PDF while studying new questions, or it cannot be updated.
- **Type it again** (Learn > Guide): retype a solution from your coding book in the editor, over four rounds: all lines shown, some hidden, most hidden, none. Red notes mark lines that differ (spacing and comments are ignored). **Peek** shows hidden lines briefly. Autocomplete is off while you practise, and **Stop** or **Finish** puts your file back.
- **Linked lists and trees** you paste keep real nodes, as on LeetCode: you get `head` or `root` and work with `.next`, `.left` and `.right`. Write your code above the line "Provided by ZingZao"; the code below it turns the test data into nodes. Bug hunt is not available on these.
- **Guide:** help fades per topic. Level 1 shows a similar solved example, 2 gives lines with blanks, 3 only a plain description, 4 just the question. Finish cleanly to move up; needing **Show me** moves you down.
- **Drill:** five code patterns a day, typed from memory. Missed ones return sooner. Works offline.
- **Predict, then run:** guess the output first.
- **Test cases first:** work out a tricky case before coding.
- **Explain it back:** describe your approach and its Big-O.
- **Bug hunt:** find an input that breaks nearly-correct code (function questions only).
- **Twist round:** the same question with one rule changed.
- **Solo round:** no hints, tutor or autocomplete until Submit passes.
- **Review queue:** hint 4, or four failed runs, brings a question back after 1, 3, 7, 14, then 30 days.

## Projects

Press **Projects** on the left. Give a name, and optionally say what it should do: your tutor then plans folders, files and steps. Files contain notes only; you write the code.

- Click a file to open it. **Add file** accepts folders, such as `utils/helpers.py`.
- **Run project** runs `main.py` in the terminal below; type any input there.
- **Folder map** shows the project as a text tree, with the first comment of each Python file beside it. **What next? (hint)** asks the tutor for one small next step.
## Your own folders and codebases

Under **Projects** (left panel) there is a row of buttons: **Lessons**, **Open folder**, **Open file**, **New file**, **Files on/off** (shows the file tree; press again to get the Coach back) and **Icon bar** (shows or hides the bar of side icons). Each panel header also has a small switch icon: Files in the Coach, the lightning icon in the Explorer.

**Open folder** opens any folder on your computer where it is (nothing is copied). In your own folder ZingZao steps aside: no Problem panel, no Coach, no lesson buttons. You get a plain editor with the **Explorer** on the left and **Claude Code** and **Codex** on the right: two tabs at the top of the right side, one click apart. Either can read and change your files and use its own skills and MCP servers (Claude Code reads `~/.claude`, Codex reads `~/.codex`). Setup installs both extensions; sign in to each once. **ZingZao: Switch coding agent** in the command palette opens the one you pick. To go back, press the lightning icon in the Explorer header or in the icon bar, **ZingZao lessons** in the bottom-left status bar, or run **ZingZao: Go to my lessons** from the command palette (Ctrl+Shift+P).

- **Back to questions** returns to the exercises. Projects are saved in `zingzao-lessons\projects`.

## Ask about anything

**Learn > Tutor** answers questions about your exercise, your project, or any programming idea, with diagrams and flowcharts (drawn with Mermaid, included in the app). The starter buttons cover stacks, queues, a flowchart of your code and planning. For your own task it hints first.

To learn a new topic such as REST APIs, press **What is a REST API?** or ask "teach me ...". To try a server example, paste or better type it into a project's `main.py` and press **Run project**; press Ctrl+C in the terminal to stop it.

**AI and machine learning:** ask about CNNs, MobileNet, transformers and so on. You get an architecture diagram with data shapes. Follow up with "go deeper into attention" or "draw only one MobileNet block". Check important numbers against the original paper or official docs: the AI can be wrong. ML code needs libraries such as numpy and torch.

**Diagrams:** click one, or **View large**, to open it in the middle of the screen; tick **Zoom in** for detail. If something overlaps, ask "redraw with more space".

## Your own questions

**+ New question**, paste a LeetCode or any programming question, **Set up exercise**. You get a description, starter code, hints and tests. The tests are checked against a hidden solution, but the AI can still misread a question, so compare it with your original. Linked lists and trees use real nodes, as on LeetCode.

## Choose your AI

Press **?**, then **Choose your AI** (or Ctrl+Shift+P, "ZingZao: Choose your AI").

| Choice | What you need | Tested here |
|---|---|---|
| Claude | Claude Code installed and signed in | Yes |
| ChatGPT (Codex) | The ChatGPT/Codex extension in VS Code, or the `codex` command, signed in | Yes |
| OpenAI API | An API key from platform.openai.com | No (no key) |
| Google Gemini | An API key from aistudio.google.com (the tutor cannot use the Gemini CLI sign-in, because that CLI has no safe text-only mode) | No (no key) |
| xAI Grok | An API key from console.x.ai | No (no key) |
| Other | Any OpenAI-compatible address, such as a local model | No |

API keys are stored in Windows' secure credential store, not in your files. API use may be billed by the provider.
The tutor can only send and receive text: it cannot open files or run commands on your PC.

You can also install any AI chat extension inside ZingZao. Agents that read `AGENTS.md` or `CLAUDE.md` follow the same teaching rules from the `zingzao-lessons` folder.

**What works without any AI:** questions, tests, visualizer, hints, drills, error explanations, recap, reviews due.

## Agent hub and project search

The robot icon (Explorer header, editor toolbar, Problem panel) opens the **Agent hub**, one tab for your coding agents:

- **Memory**: your latest claude-mem notes and chats, read from its local service. "Open full claude-mem viewer" opens its own page in your browser.
- **Skills**: your own, the project's and plugin skills (for example superpowers). **Use** puts `/skill-name` in the chat box.
- **Chats**: this folder's Claude Code, Codex and Gemini chats; **Open** brings one back (for Gemini it starts `gemini --resume` in a terminal, then pick the chat with `/resume`).
- **MCP**: the servers each agent has, and where they are configured. Only names are shown, never keys.
- **Beads**: ready items from `bd` when the folder has a `.beads` folder.

At the top right of the hub, the **Claude Code / Codex / Gemini / Cline** buttons choose which agent receives things (the lit one is active). The Skills tab then shows that agent's own skills: Claude Code's from `~/.claude`, Codex's from `~/.codex` and `~/.agents` and its enabled plugins. A skill made for one agent does not run in the other. To use Superpowers in Codex, install it from Codex's own Plugins sidebar; the hub then lists it. Claude Code takes the text straight into its chat box. Codex and Gemini cannot, so the text goes to your clipboard and the agent opens (Gemini in a terminal tab running `gemini`); paste it. Gemini's list covers `~/.gemini/skills`, `~/.agents/skills`, the folder's `.gemini` and `.agents` skills, its custom commands (`.toml` files) and installed extensions. **Cline** is an editor extension that can run on Gemini (or any model): pick the provider and key inside Cline. The hub sends it text through your clipboard and has no skills or chats list for it, because Cline keeps its own. Install the Gemini CLI with `npm install -g @google/gemini-cli`, then run `gemini` once and sign in.

**Find skills** is a tab in the hub for getting new skills. For Claude Code it lists every plugin in the marketplaces you already have (installed ones first); for Codex it lists OpenAI's curated skills. Filter by name, press **Install**, confirm, and it runs the agent's own install command. Start a new chat afterwards to use the skill. **Add a marketplace** takes a GitHub `owner/repo` to list more plugins. Plugins can add commands and hooks that run on your computer, so every install asks first and you should add only sources you trust. Codex's list needs the internet and Python. Gemini has no list to browse: **Install a Gemini extension** takes a GitHub `owner/repo` and runs `gemini extensions install` after you confirm.

**Install my usual skills** (a button in Find skills, for Claude Code) sets up the starter list on any computer: Superpowers, Matt Pocock's skills, claude-mem, gstack, agent-skills and Spec Kit. The list is the file `extension/starter-skills.json` (names and GitHub sources only; edit it to add or remove skills). It asks first, skips what is installed, and carries on if one step fails. gstack still needs its own setup afterwards (`/gstack:gstack-setup` in a Claude Code chat; needs Git and Bun), and Spec Kit needs `uv`. Setup offers the same list at the end, or run `node scripts/install_skills.js`.

**Harness tab** (Agent hub, own folders only) shows and controls how your agents work in a folder. Press **Set up the harness in this folder** once. It adds a `.zing` folder and a short rules block in `CLAUDE.md`, `AGENTS.md` and `GEMINI.md` (your own text stays). Then you get:
- **The loop and graph.** Plan, Build, Verify, Log, Learn as boxes with arrows; click a box to move the loop to that step (it is logged). Boxes, arrows and checks come from `.zing/harness.json`, so you can reshape the graph. Verify turns green or red from the latest gate result.
- **Gates.** Checks such as your test command appear as buttons. Only commands written in `harness.json` can run, and it asks first. Each run is logged as pass or fail.
- **The trail.** One log of bugs, research, brainstorm ideas, implementation, memory and chat references, decisions, gate results and loop steps. Each entry has an ID (`BUG-0003`), a time, who wrote it and links to earlier entries (`--ref BUG-0003`, `mem#123`, `chat:claude:<id>`). Entries are chained by hashes, so **Verify trail** tells you if an old entry was edited, removed or reordered. Add entries yourself in the tab, or agents add them with `node .zing/trail.js add bug "title" --text "details" --ref ID --by claude` and look up history with `node .zing/trail.js list --kind bug --q word`.
- **Readable copies.** `.zing/TRAIL.md` is the condensed index (latest entries per kind, plus the head hash); `.zing/trail/bug.md`, `research.md`, `idea.md`, `impl.md`, `memory.md` hold the full text. These are generated; the source is `.zing/trail/trail.jsonl`.

Honest limit: the chain catches edits and deletions in the middle of the history. Someone who rewrites the whole file could rebuild a valid chain, so commit `.zing/TRAIL.md` (it shows the head hash) to Git when you want a fixed record.

**Ideas taken from the Agent Hub spec** (`agent-hub-spec.md`), each kept only if it earns its tokens:
- **Token economy first.** Session start costs the model two things: the rules block (about 280 tokens) and `.zing/ACTIVE.md` (hard-capped near 700 tokens, usually far less; its size is printed in it). The hub itself costs the model nothing. Entries are capped at a 140-character title and 400 words; longer detail goes in a file referenced with `--ref file:<path>` (or `--allow-long`). Agents are told to look up before they search.
- **More entry kinds:** `spec` (one per part of a plan), `followup` (must name the entry it came from with `--from`, optional `--due`), `lookup` (what was learned reading code, with `--ref file:` and `--ref commit:`), `session` checkpoints, `status` changes and `run` (scheduled checks). Typed refs: `mem:` `commit:` `chat:` `skill:` `file:` `url:` `id:` `node:`.
- **Work section:** spec coverage `n/total implemented` (a spec part counts only when an `impl` entry refs it, not when a note mentions it), open follow-ups by due date with overdue ones in red, open bugs, recent code lookups, each with a Mark done button. Done is a new `status` entry; old entries are never rewritten.
- **Look up by activity:** `node .zing/trail.js list --ref file:src/auth.py --since 2026-12-01 --status open`, `show ID`, `work`, `brief --node build` (only that step's open items).
- **Graph nodes carry details:** click a box to see its skills, model and what it reads. Dashed arrows are routed by the agent, solid ones are fixed checks. Defaults live in `harness.json` (`skills`, `model`, `reads`, and edge kinds `dynamic` or `deterministic`).
- **Token budget per loop:** set `loop.tokenBudget` in `harness.json`. The tab shows a bar (amber at 80%, red at 100%) and `ACTIVE.md` says BUDGET REACHED so agents stop. Spend is only what agents report with `--tokens N`; unreported work is not counted. There is no default budget, because there is no data yet to base one on.
- **Cost command:** `node .zing/trail.js cost` shows logged tokens and the session-start cost.
- **Skill usage report:** which skills the trail shows being used (`--ref skill:<name>`), which are idle over 30 days, and how many installed skills were never referenced.
- **The check (no model, no network):** the **Run the check** button or `node .zing/trail.js check` verifies the chain, lists overdue follow-ups, flags a reached budget and an oversized `ACTIVE.md`, and logs a `run` entry only when follow-ups are overdue (not twice for the same set). It exits non-zero only when the chain is broken, so it can run from cron or a CI job.
- **Hooks (Claude Code):** **Add the Claude Code hook** now installs SessionStart (prints the brief), PreCompact and SessionEnd (each logs one short checkpoint, and only if something new was logged). No Stop hook: it fires on every reply. These event names come from the spec and the harness guide; I have not seen them fire in a real chat.


**Push gate** (button next to the hook button, in folders that are git repositories). Adds a git pre-push hook that runs every gate in `harness.json` (for example your tests), logs each result as a gate entry, and blocks the push if one fails. No model is involved. Skip it once with `ZING_SKIP_PUSHGATE=1 git push`. The idea comes from the no-mistakes tool (a local gate before anything leaves your machine); ZingZao only takes the deterministic part, the checks, not the AI review or the automatic pull request. From the Firstmate, Lavish and Treehouse descriptions ZingZao took the part that fits a hub with no extra processes: claims and one worktree per agent (see *Several agents at once*). It did not take Firstmate's background watcher and manager agent, or Lavish's visual feedback browser.

**Several agents at once.** The Harness tab has an *Agents* section for work shared between agents, for example Claude Code building and Codex reviewing.
- **Claims.** An agent runs `claim <ID> --by <name>` before it starts a spec part or follow-up, and `release` when it finishes. A second agent asking for the same item is refused and told who has it. `ACTIVE.md` and the hub list who holds what. The hub's *Release* button frees a stuck claim.
- **Fresh-eyes review.** `claim <ID> --role review` is refused for the agent that built the work (it checks who logged the implementation and who held the build claim). The idea, from the multi-agent workflow notes you pasted, is that checking runs in a fresh context rather than being reviewed by the author.
- **Questions for you.** An agent that cannot settle a choice logs `add question "..."` and carries on elsewhere. It shows in the hub as *needs you* with an **Answer** button, and in `ACTIVE.md` as "Needs the person", so agents do not guess. Your answer is logged as a decision and the question closes.
- **Start an agent.** In a git repository with a first commit, **Start an agent** asks for a role (builder or reviewer), a coding agent (Claude Code, Codex, Gemini or Cline) and a name. It creates a git worktree under `.zing/worktrees/<name>` on branch `zing/<name>` (a reviewer starts from the builder's branch), opens it in a new window, opens that agent and puts its role instructions in the chat box (for Claude Code in the prompt box; for the others on the clipboard, ready to paste; the instructions are fixed text, never anything you typed). Press Enter yourself: nothing is sent for you. Its `node .zing/trail.js` commands write to this folder's one trail (a small `.zing/link.json` points back), and `gate` runs inside the workspace. **Remove** deletes the workspace folder but keeps the branch, and is refused while there are uncommitted changes.
- **Merge.** The **Merge** button on a workspace merges its branch the careful way (the idea comes from the no-mistakes tool). It refuses unless the agent claimed an item and a *different* agent logged a passing review after the agent's last implementation entry. It then merges in a throwaway workspace, runs every gate on the merged result, and only if all pass moves your branch forward (a merge commit). Conflicts, a failing gate, uncommitted changes, or the main branch moving mid-check all leave everything untouched. Needs a clean main folder (changes under `.zing/` are ignored).
- **Enforce the rules** (Claude Code only). A button that adds a `PreToolUse` hook and turns on `enforce.claims` in `harness.json`. Claude Code can then edit a file only if it holds a build claim; a reviewer (review claim only) cannot edit code; an agent in a workspace cannot edit outside it; edits inside `.zing` and `.claude` are always allowed. It is a plain script, so it costs no tokens. It fails open: if the script itself breaks, edits are allowed. Codex, Gemini and Cline have no such hook here, so for them the rules text, the push gate and the merge checks are what apply, and a skipped claim shows in the trail. Turn it off by setting `enforce.claims` to `false`.
- **What it still does not do.** ZingZao does not decide who does what or watch agents in the background: you choose the roles. The hook behaviour (exit code 2 refuses the edit) follows the Claude Code hooks documentation, but I have not seen it fire in a live session. Several agents cost more tokens than one, because each reads the rules and `ACTIVE.md`.
- **Instruction size.** The harness check also warns when `CLAUDE.md`, `AGENTS.md` or `GEMINI.md` grows past about 2000 tokens, since agents read them at every session start (an idea from Kun Chen's notes).

**Agent swarm** (added in 0.36.0). The hub's *Agent swarm* tab deploys a team of agents on one goal, coordinated by [LangGraph](https://github.com/langchain-ai/langgraph):

1. Three **brainstormers** think in parallel (simplest way, the user, the risks).
2. The **planner** turns their ideas into a few tasks.
3. The **builder** writes the code, in a temporary copy of your folder.
4. The **tester** runs your folder's test command (the `tests` gate in `.zing/harness.json`). If it fails, the **bug fixer** gets the failure and the tests run again, at most twice.
5. The **reviewer**, who did not write the change, reads the diff. It can send the work back to the bug fixer.
6. **You** see the diff, the test output (or a warning that nothing was tested) and any *decisions for you* the reviewer raised. Press *Approve and deploy* or *Reject*, or type what to change and press *Ask for changes*: the agents revise, the tests and the review run again, and you are asked again.
7. The **deployer** copies the approved files into your folder, runs the tests again and logs the work in the trail. If you edited one of those files meanwhile, it copies nothing.

"Deploy" here means into your project folder; it does not publish anything to a server. Press *Set up LangGraph* once (needs Python; it installs into `~/.zingzao/swarm-venv`). *Real agents* run Claude Code on your signed-in account and use your plan; they can read and edit the copy and have no terminal. *Practice agents* are scripted and free. Closing the window or pressing *Stop the agents* ends a run. Run history is in `.zing/swarm/` (ignored by git).

**Keeping your files safe while the swarm runs** (added in 0.38.0).

- **Agents work in a copy** and can only read and edit inside it. They have no terminal.
- **Tests run in a sandbox.** Code the agents wrote is run at Windows' Low integrity level, so Windows refuses to let it change or delete your files. It can still read files and use the internet. Environment variables that look like keys or passwords are removed first. On macOS and Linux the sandbox is not built yet, so tests are not run and the approval screen says so.
- **Protected files** are never copied to the agents. `.env`, key files and databases always are protected; add your own, one per line, with the *Protected files* button (`.zing/protect.txt`, for example `customers/`). Tests that need a protected file will not find it.
- **Deletions are called out** in red before you approve.
- **Undo this run** puts back every file a deploy changed, from a backup made just before. If you have edited one of those files since, it refuses and touches nothing.
- **Results are kept.** *See what the agents made* opens their files, also for runs you rejected.

**Teaching the swarm your way of working** (from Kiro). *House rules* opens `.zing/steering/rules.md`; every agent reads it first, and `.kiro/steering/*.md` files are read too.

**My agents** (added in 0.39.0). Under *My agents* in the Agent swarm tab, press *New agent*: give it a name, describe its job, choose where it works, and tick any of your skills.

- *Brainstormer*: adds its ideas next to the three built-in ones.
- *Builder* and *Bug fixer*: the swarm's builder or bug fixer works as this agent.
- *Reviewer*: one more reviewer, in parallel. One objection sends the work back.

*Join the swarm* makes it take part in every run. *Run* calls it on its own: a brainstormer or reviewer just answers and changes nothing; a builder or bug fixer makes the change, the tests run, and you still approve it and can undo it (no planner or reviewer in between). Each agent is a file in `.zing/agents/`, so you can edit it or share it with the project. Skills are handed to the agent as instructions plus their files; steps in a skill that need a terminal are skipped.

**Workflows: your own agent graph** (added in 0.40.0). Under *Workflows* in the Agent swarm tab, press *New workflow*. Describe what you want in a sentence and press *Draw it for me*, or start from a template, or add steps yourself. There are six kinds of step:

| Step | What it does |
|---|---|
| Think | An agent looks around and reports. Changes nothing. |
| Prototype | An agent makes something you can try, in a playground copy. It does not go into your project. |
| Build | An agent changes (a copy of) your project. If there was a prototype, it reads that first. |
| Test | Runs your tests in the sandbox. A failure goes back to the last prototype or build step, up to twice. |
| Check | An agent judges the work. An objection goes back the same way, up to twice. |
| You | Stops for you: *Continue*, *Ask for changes* or *Stop here*. |

*Running steps at the same time* (added in 0.41.0). In the editor, tick *Run at the same time as the step above*. Up to 3 steps can run together:

- **Parallel checks**: several Check steps, and the Test step if you like, look at the same work at once. If any of them says no, the work goes back once with all their objections.
- **A race**: several Prototype steps each build their own version in their own copy. Put a You step straight after them: you try each one, press *Use A* or *Use B*, or ask for changes to just one. Only the one you pick is integrated. A race uses more of your plan, since each version is a full agent run.
- **Think** steps can run together too.

Build steps always run alone, so two agents never edit the same code at once.

Any think, prototype, build or check step can be given to one of your agents, with its skills. A workflow with a build step always ends with the usual approval before anything reaches your files, and can be undone. While a workflow waits for you it is saved to disk and nothing is running, so you can close ZingZao and continue another day. Workflows are files in `.zing/workflows/`.

**Try an idea before building it, and what happens when things go wrong** (added in 0.42.0).

- **Try-out** is a seventh kind of workflow step. An agent writes a small throwaway experiment for the riskiest part of your idea, ZingZao really runs it in the sandbox, and a verdict comes back: *it works*, *it works with limits*, or *it won't work*. The code is deleted and the verdict is passed to the later steps. A *won't work* stops the run before anything is built: you can say what to try instead, carry on anyway, or stop. The *try before building* template starts with one. Use it when you are not sure something is possible; skip it when you know it is.
- **Retry from where it stopped.** If a run fails or you stop it halfway, the run shows this button. Steps that already finished are not done again. (Not offered once files have started being copied into your project.) A failed run's working copy is kept for a week.
- **Errors are sorted.** A timeout or a dropped connection is retried once by itself. If Claude is busy, the agent waits and tries again a few times. If your plan's limit is used up, or Claude Code is signed out, the run stops and tells you which, and you press Retry when that is fixed.
- **Handoffs.** Every agent that does work ends with the same note: what it did, the files it touched, what it assumed, and what it is not sure about. The next agent reads it, and so can you, under *Handoff* on that agent's row.
- **Agents can ask.** An agent that is missing something asks another agent first. If that agent cannot tell from your project either (it is your taste, or a fact only you know), the question comes to you: answer it, press *Let the agent decide*, or stop.

**Choosing, big jobs and memory** (added in 0.43.0).

- **Chat or swarm?** As you type a task in the Agent swarm tab, a line under the box suggests where it should go and why: chat for a question or a small change, the swarm for a real feature, *try before building* when you are not sure it is possible, *race two ideas* when you want to compare, *big job* for the same change in many files. It is a suggestion from simple rules (no AI call, nothing used from your plan), and you can ignore it.
- **Team build** is a workflow step for big jobs. It splits the work into up to four parts and runs a builder for each at the same time, every one in its own copy. Their work is then put together for the usual tests and your approval. If two builders changed the same file, the second does its part again on top of the first. If one builder fails, Retry reruns only that one. Start from the *big job* template. It uses more of your plan than a single builder.
- **Memory between runs.** Agents are told, in a few lines, what happened in earlier runs in this project: what you asked to have changed, what you rejected or undid, your answers to their questions, what a try-out found, and tests that failed. You can read exactly what they were told under *What the agents were told about earlier runs*. It comes from the run history in `.zing/swarm/`, stays on your computer, and practice runs and real runs do not share it.

**What the agents' tests are allowed to do** (changed in 0.47.2). Agents write tests, and those tests run before you approve anything, so they run locked up. If your test command is run by node (for example `node --test`), the tests cannot read your files, cannot change them and have no internet. Other test commands (pytest, npm scripts) run in a basic sandbox that stops them changing your files but not reading them or going online; the Approve card tells you when that was the case. Agents also never load Claude Code settings or hooks from the folder they work in.

**More on every Board card** (added in 0.50.0).
- **Details.** Click a card's title, or its Details link, to open a panel on the right. It shows the full task, what happened so far, and your notes. Escape closes it.
- **Priority and due date.** Give a task a priority (Low, Medium, High or Critical) and an optional due date, when you add it or later in the Details panel. Critical and High tasks go to the top of their column, and a task past its date says overdue.
- **Notes.** Write a note on a card. The next time the agents work on that task, they read your notes.
- **Drag and drop.** Drag a card to Done (it asks first, and only for a task that is ready or on hold), to Blocked to put it on hold (it asks first), or back to To do to let it go. Drop a ready task on Being worked on to choose who does it. The agents move cards in and out of Waiting for you by themselves.
- **Stops after three failures.** If the agents fail at the same task three times in a row, the card moves to Blocked and is not handed out again, not even by the queue. Press Let it try again when you have changed something. Stopping a run yourself, or turning it down, does not count as a failure.
- **Done when, and only these files** (added in 0.51.0). In the Details panel, write what must be true when the task is finished, one line each, and which files the agents may change (for example `todo.js, tests/*.js`). The agents are told both. If they change other files, the review warns you. Your tests still decide whether it works. A plan item already has these, and they show read-only.
- **Review line by line** (added in 0.52.0). When the agents are finished and want your answer, open Review line by line under their changes. Click any line to write a comment on it, as many as you like. Press Send comments back, and all of them go to the agents together, each with its file, line number and the code on that line. This is the same as Ask for changes, only more exact.
- **Two tasks at once** (added in 0.53.0, off until you turn it on). In the Board, under If your laptop struggles when agents run, choose Two tasks at once. Then you can give a second task to the agents while the first is still going, and each works in its own copy of your folder. It is faster, but it uses more memory and twice the Claude usage, so try it on a quiet machine. Nothing changes about approving: you still approve each task yourself. If two tasks change the same file, the first one you approve wins, and the second shows a red note, Your folder changed since these agents started, with the file names. That one cannot be approved, so turn it down and give the task again. The queue still runs one task at a time.
- **Save as a git branch** (added in 0.54.0). When the agents are finished and your folder is a git project, press Save as a git branch under their changes. ZingZao puts the agents' work on a new branch named zing/ plus the task and a few words, and makes one commit there. Your folder and the branch you are on are not touched, so you can look at it with your usual git tools and merge it when you like. You can still press Approve as usual. After saving, ZingZao offers to push the branch and open a pull request with the GitHub tool (gh). That part sends the branch to GitHub, so it asks you once more first, and never happens without a yes. If there is no git, no first commit yet, or git does not know your name, you get a plain message saying what to do.
- **Saved snippets** (added in 0.55.0). Under Saved snippets on the Board, save short pieces of text you use again, like Keep it simple, I am a beginner. Give each a name (up to 30 letters) and the text (up to 600 letters); you can keep 30. Then, in a note box, in the box where you give a task to the agents, or in Ask for changes, pick Insert a snippet and the text is added after what you already wrote. Snippets are kept in one small file in your home folder, the same for every project. The agents never read them by themselves, only what you put into a note or a task.
- **A model for each job** (added in 0.56.0). On the Board, under Which Claude model each job uses, pick Haiku, Sonnet or Opus separately for Planning (the planner and the brainstormers), Building (the builder and the bug fixer), Testing, and Reviewing. Every job starts at Same as now, which changes nothing. A sensible choice is Opus for planning and reviewing, where thinking hard pays off, and Sonnet or Haiku for building and testing, which saves Claude usage. It applies to the next run and only to real agents. If you re-run one agent with its own model (the what-if option), that choice wins for that agent.
- **The next task hears what the last one did** (added in 0.57.0). When you give a Board task that comes after other tasks (it was added with Comes after), and the agents already finished and you approved those, the agents are told what each did, which files it touched, and what it assumed or was unsure about. It is background, not orders, and it is kept short. Tasks you did by hand, or work you turned down, are left out.
- **Agents are stopped only when stuck** (added in 0.58.0). Before, any agent call was cut off after a flat 10 minutes, even one busy doing real work. Now a call is stopped only when it has gone quiet (no new output) for 10 minutes. At 8 quiet minutes a warning appears in its log. A call that keeps working is left alone, up to a backstop of 45 minutes in all. When one is stopped it is treated like a dropped connection, so it is tried once more by itself, and Retry is always there.
- **A model and a skill for one task, and a fuller contract** (added in 0.59.0). In a task's Details you can now set: Must not change or break (things the agents must leave alone); Stop and ask me if (cases where they stop and put the question to you instead of guessing); Claude model for this task (Haiku, Sonnet or Opus, which beats the model settings for each job); and Skill to use for this task (any skill installed on this computer; if it is gone when you give the task, nothing starts and you are told). The agents are also asked to say, in their handoff, how they checked the work and what is still risky, and you see those under their Handoff. The next task hears them too.
- **Snooze until a day** (added in 0.60.0). In a task's Details, pick a day under Snooze until and press Snooze. The task moves to Blocked and is not given to the agents, or the queue, until that day; then it is back in To do by itself, with a small back-from-snooze tag. Bring it back now puts it back at once. A day in the past is refused.
- **Merge it for me** (added in 0.61.0). If you run two tasks at once and they change the same file, the one you approve second shows a red note, Your folder changed since these agents started. Press Merge it for me on its card (or in the swarm tab). The waiting version is turned down, and the agents do the task again from your folder as it is now, keeping the other change and using the earlier version as a guide. You get a new approval card as usual. This uses Claude once more.
- **How many rounds to keep trying** (added in 0.62.0). In a task's details, pick 1 to 6 rounds (the usual is 2). When the tests or the review say no, the agents fix it and check again, up to that many times. They also stop early if a round changed nothing, and say so in the log, so a stuck task does not keep spending.
- **Spending limits** (added in 0.63.0, real agents only). On the Board, under Spending limits, set the most one task may use and the most all tasks may use in a day, in dollars. Each call is given only what is left of the task's limit, and when it is used up the agents stop with a plain message; raise the limit and press Retry and nothing is lost. After the day's limit no new task starts until tomorrow. The amounts are Claude Code's own estimates, not an invoice. A run shows about how much it has used. Leave a box empty for no limit.
- **Lock a rule behind a test** (added in 0.64.0). In What you have taught the agents, each approved rule has a Lock it behind a test list of the test files in your project. A locked rule tells the agents which test guards it. If a run changes or deletes that test, the approval shows a red note and the button says Approve anyway, because a rule is only as strong as its test. Unlock removes it. The agents are not asked to write the test for you: write one first (or give the task to the agents), then lock the rule behind it.
- **Repeat this task** (added in 0.65.0, off for every task until you set it). In a task's details, Repeat this task can bring a finished task back to To do every day, 2 days, week, 2 weeks or 30 days. Optionally pick one of your own single agents to do it, and switch on Start it by itself when it comes back. With that second switch off (the usual) it just returns to To do and waits for you. With it on, the agents are given it without you, only while ZingZao is open, one run at a time, with real Claude usage (the spending limits still stop it). What they make still waits for your approval.
- **Let the brainstormers debate** (added in 0.66.0, off unless you switch it on for a task). In a task's details, tick Let the brainstormers debate. On a full-team run, after the three brainstormers give their ideas they answer each other: each sees the other ideas without names, says what it accepts and what it rejects, names the files it really opened, and gives a revised idea. The planner then makes the plan and says in one sentence where they disagreed and which side it took. If they all agree without naming a file they checked, the planner is told not to treat that as proof. It adds three Claude calls.
- **Run timeline** (added in 0.67.0). In the swarm tab, every run has a Run timeline: each step in order, the tests, the cost, and the change as it stood after each builder or bug-fixer round (press See the change). Tick Show every tool call to also see what each tool was asked and what it returned, shortened. It is there to answer why a run converged or drifted, for example which round broke something. Nothing extra is sent to Claude; it only keeps what already happens.
- **Saved notes to the Board** (added in 0.68.0). On a Memory note, or a Harness entry that is not already a bug or follow-up (lookups, decisions, research and so on), two buttons sit next to Use in chat. Make a task puts it on the Board as a new task, after you name it; the saved words go into its details marked as background that may be out of date. Add to a task as a note lets you pick a task in To do or Blocked; the agents read a task's notes when they work on it, again marked as possibly out of date. Bugs and follow-ups already had Give to agents.
- **Safer saving** (0.68.1). The small files that hold your card settings, queue, settings, rules and similar are now saved by writing a temporary copy and renaming it into place, so a crash or power cut in the middle of a save cannot leave a half-written file.
- **A brake on repeating tasks** (0.69.0). If a repeating task set to start by itself has its last 3 runs in a row fail, give up or get turned down, ZingZao stops starting it by itself, leaves a note saying why, and keeps it coming back to To do. Switch the option on again when you have looked at why. This stops a task that always fails from spending your money every day.
- **No duplicate cards, picking several cards, and files on a card** (added in 0.70.0). Adding a task whose title matches one that is still open (capitals, spaces and end punctuation are ignored) shows you the existing card instead of making a second. A finished card does not count. On the Board, Pick several cards lets you tick cards and then set their priority, snooze them, put them on hold, or let them go; cards that are not allowed (for example snoozing one that is already being worked on) are skipped and named, and the rest still change. In a card's Details, Attach a file lets you pick up to 8 files from the project; the agents are told to open them first (an image is a picture to look at). Files outside the project, and files that look like passwords or keys, are refused.
- **Plan limits (changed in 0.75.0).** The meter that showed your Claude and Codex limits in the hub and in the Coach was removed. Two quiet protections remain: when Claude has reported that a limit is nearly used up (90% or more), the task queue waits before starting the next task and repeating tasks wait before starting by themselves, and the Board says why. Claude's own numbers are still saved in ~/.zingzao/usage.json after real runs.
- **Checks with no AI** (added in 0.72.0). A repeating task can have a check: a one-line command, such as your tests. Each time the task comes due, ZingZao runs the command here on your computer instead of calling agents. If it passes, the task stays done and nothing is spent. If it fails, the task comes back to To do with the output in a note, you are told, and the agents are started only if you switched on Start it by itself. The last results are listed in the task's Details, and Run it now tries it straight away. You are asked to approve the exact command when you save it. The approval is kept on this computer, outside the project, so a project folder cannot bring its own check. The command runs with your normal rights, with passwords and keys in the environment left out, and is stopped after 5 minutes.
- **Put one file back** (added in 0.73.0). On a run you approved, "Put one file back" lists the files the agents changed and says which are still the agents' version, which are already back, and which you have edited since. Pick one and only that file goes back to how it was before the run; the others stay. A file the agents made is deleted. If you have edited the file since, you are warned that your own changes would be lost and must confirm. The agents' version always stays saved, and "Undo this run" still puts everything back at once.
- **Pause, carry on or stop one agent, and what each one used** (added in 0.74.0). While a run with real Claude agents is working, the run view has a table "What each agent used" with, for each agent, whether it is working now, paused or finished, its tokens in and out, its cost, its time and how many calls it made. A working agent has Pause, Carry on and Stop it buttons. Pause freezes that one agent and everything it started, so it uses nothing while it waits, and Carry on lets it go on from where it was. Stop it ends that agent and the run stops there; what already finished is kept, and Retry from where it stopped runs that agent again. Time spent paused does not count towards the quiet limit. The practice agents are not stopped this way and report no tokens. The version number is no longer shown in the hub header.
- **Parallel builders** (added in 0.76.0). In a task's Details, "Builders" can be set to up to 3 (suggested), 2, 4, 5 or 6 builders at the same time. The planner's job is then split into that many pieces, each piece is built in its own copy of the project, and the pieces are put together before the usual tests and review. A piece that needs another piece's result is told to wait: it starts only when that one is finished and merged, and it can see its work. If two pieces that run together change the same file, the later one is done again on top of the first. If one builder fails, Retry reruns only that builder. A circle of pieces that wait for each other is built one at a time. The Details page shows a price preview: one extra Claude call to split plus one per piece, and, once you have earlier runs, a dollar estimate from what a builder call cost in your own runs. It works with the full and the short team. A single agent or a workflow ignores it (a workflow has its own Team build step, which now also understands pieces that wait for others). Each builder shows in "What each agent used" and can be paused or stopped on its own. Also fixed: a run that failed and was retried at once could look stopped while it was running.
- **Draft only (brainstorm, plan or spec)**: in the "Who should do this?" picker choose Only brainstorm ideas, Only draft a plan or Only draft a spec. Only part of the team works (3 to 5 Claude calls), nothing is built or changed, and the answer shows in the Agent swarm tab. There you can Save as a file (docs/drafts, attached to the task so the next full run reads it first) or Carry on in chat, which saves it and tells your assistant to read it. The task stays in To do. 
- **Choose which agents work on a task**: in a task's Details, tick the agents you want (brainstormers, debate, planner, spec writer, builder, tester, bug fixer, reviewer) or use a quick choice (Everyone, Brainstorm only, Brainstorm and plan, Draft a spec, Test and fix, Plan build test). They run in the usual order and the ones you leave out are skipped. A line shows how many Claude calls that is. If none of the ticked agents can change files, the run only gives an answer (save it or carry on in chat); otherwise anything that changes files still works in a copy and waits for your approval. Rules: the debate needs the brainstormers, the bug fixer needs the tester, the reviewer needs the builder or the bug fixer. One agent, the short team and workflows ignore the ticks.
- **Project map for the agents**: before a real Claude agent starts its job it is shown a short map of your project: each file and the names of the functions and classes in it (about 3,000 tokens at most, made on your computer with no AI, secrets and bundled or vendor folders left out). So no agent has to explore the whole project first; it still reads the real files it needs. Practice runs do not get one.
- **Several skills and MCP servers per task**: Details has tick-lists for both (up to 4 each). The MCP tab also has a Use in chat button on every server.
- **MCP servers from the hub**: the MCP tab can add a server from a short checked list, from a GitHub link (ZingZao reads its README or package file for the start command), from a source you add (a GitHub repo that lists servers, like a skills marketplace), or from a command or https address you type. Each add shows the exact command and asks first, because a server runs on your computer with your own rights. Nothing uses a server until you tick it in a task's Details (up to 4). Then only that task's agents get it, they may use no other tool because of it, and its settings are kept outside your project.
- **Who and how long.** Each card says who has it and how long it has been on the board. Use Who has it and Priority above the columns to show only some cards.

**A tidier Board** (added in 0.49.1). Each column title is bold with a coloured dot, and the number of tasks in it sits in a small circle. Cards show what kind of task it is and its id as small tags. A task that other tasks are waiting for shows an "unlocks 2" tag, so you can see which one to do first. An empty column says "Nothing here".

**Teaching the agents** (added in 0.49.0).

- **Your corrections become rules, if you want them to.** Every time you press *Ask for changes*, ZingZao keeps your words. When you have said the same thing three times, or started a note with `remember:`, it suggests a rule on the Board, under *What you have taught the agents*. You can reword it, then press **Approve** or **No thanks**. Nothing reaches the agents until you approve it.
- **Where an approved rule goes.** Into `.zing/steering/learned.md`, which every swarm agent already reads as your house rules. Only the newest 20 are given to the agents, so the list can't swell. **Also add to CLAUDE.md** puts the same line in your CLAUDE.md, in its own marked block, so Claude Code follows it too. **Remove** takes it out again.
- **Is a rule working?** If you still have to say something after approving it, the rule shows how many times.
- **Teach a rule yourself.** Type it in the box and press **Teach this rule**. It is approved at once.
- **Improve an agent.** Under *My agents*, press **Improve** on a builder or bug fixer. You pick up to 3 tasks (it suggests ones you really gave the agents). ZingZao runs the agent on them with its job as it is now, makes one small change to the job, and runs the same tasks again. A judge compares the results without being told which is which; if only one version passed your tests, that decides it. **A tie is not a win**: the changed version is offered only if it is clearly better, or just as good and shorter. Every try runs on a copy of your project and is turned down at the end, so nothing is added to your project.
- **You decide, and you can go back.** Nothing about the agent changes until you press **Keep the changed version**. The job it had before is saved, and **Go back to this one** restores any earlier version.
- It runs the agent twice per task, so with real agents it uses your Claude plan. Practice agents are free.

**Working from the Board** (added in 0.48.0).

- **Choose who does it.** Press **Give to agents** on a task and pick: *Let ZingZao pick* (it says which team and why), the *full team*, the *short team* (builder, your tests, reviewer), one of your own agents, or one of your workflows.
- **Say something while giving it.** The box under the choices is for things like `keep it simple, don't touch the colours`.
- **Watch it move.** While the agents work, the card shows a line from 0 to 100%, who is working right now, and for how long. The percentage is steps finished.
- **Approve from the card.** When they are done, the card shows the picture of the page, what they did, and **Approve** / **Ask for changes**. **See everything** opens the full view with the code.
- **Get told.** ZingZao shows a message when a task is ready to look at, when the agents have a question, and when something didn't work out. You don't need to have the hub open.
- **Do several in order.** Tick *add to a queue* on the tasks you want and press **Do these in order**. They go one at a time, and the next starts only after you approve the last. If you turn one down or one fails, the queue stops until you press **Carry on**.
- **See why it failed.** A task that didn't work out comes back to To do with the reason on it and a **Try again differently** button.
- **See what it cost.** A finished task says how many agents worked on it and for how long.

**A full-size terminal** (added in 0.47.1). Click the `>_` icon in the icon strip on the left. PowerShell opens as a tab, in your project folder. Clicking the icon again takes you back to the same terminal.

**Before you approve: your tests, and a picture** (added in 0.47.0).

- **Your tests are the judge.** Agents are allowed to edit test files, because they need to add tests. But if they changed or deleted a test you already had, ZingZao runs your tests *as they were* against their work. If one fails, the Approve card turns red, names the test, and the button says **Approve anyway**. That can be fine (you asked for the behaviour to change) or not (they made a failing test go away). You decide.
- **You see the page.** If the work changes a web page, ZingZao opens their version in Edge, tries it (types something, clicks a button) and shows you two pictures on the Approve card: when the page opens, and after trying it. The page is opened with no internet access. This needs Microsoft Edge and Node, and adds a short agent call and about 15 seconds.

**Have an idea, but not the tasks?** (added in 0.47.0).

1. Open the Agent hub, click **Board**, and write the idea in your own words: `I want to give a todo a due date`. Press **Ask me questions**.
2. Claude asks three to five questions. Click an answer or write your own, then **Make the tasks**.
3. You get a few small tasks, each one something you can see working. Change the wording or remove some, then **Put these on the board**. Tasks that need another one first arrive under Blocked.

This uses Claude Code (two short calls), and keeps the tasks in beads.

**The Board, and tasks with beads** (added in 0.46.0).

Open the Agent hub and click **Board**. It shows everything the project has to do in five columns: To do, Blocked, Being worked on, Waiting for you and Done. Bugs, follow-ups and plan items from the Harness are on it straight away.

To also have tasks that wait for each other, install [beads](https://github.com/gastownhall/beads) (`npm install -g @beads/bd`) and press **Set up beads in this folder**. It is set up in beads' local-only mode, so your tasks stay on this computer and are not pushed to GitHub. In a folder without git, beads runs `git init`.

1. Type a task and press **Add task**. To make it wait for another one, pick **Only after: …** first. It appears under Blocked.
2. Press **Give to agents** on a task in To do. The agents claim it, work on it, and it moves to **Waiting for you**.
3. Press **Look and decide** and approve. The task is closed, moves to Done, and anything that was waiting for it moves to To do. If you reject, it goes back to To do. If you undo later, it opens again.

Chat agents are told about beads too (through `.zing/ACTIVE.md`), and a finished task is logged in the Harness trail.

**If your laptop struggles**: at the bottom of the Board are two switches, both off to begin with. *Wait for a quiet moment* holds an agent back while memory or the processor is nearly full (5 minutes at most). *Run tests one at a time* makes agents in different folders take turns at running tests.

**Trying one agent again, differently** (added in 0.45.0).

When the agents have finished, click any agent in the graph in the Agent swarm tab.

1. **What it was told, word for word** shows the exact message that agent was sent.
2. Write what should be different, for example `keep it simple, I am a beginner`, and press **Try again**. That agent and everyone after it run again. The agents before it keep their work.
3. Both versions appear under **Compare the versions**, with the lines changed, the tests, the reviewer and the code.
4. Press **Keep this** on the one you like. It is added to your project and the others are turned down.

Under **Advanced** you can also give that one agent a different model or an extra skill. **Run it again unchanged** repeats the step with nothing changed, which shows you how much differs by luck alone.

If a version is already in your project, press **Undo this run** first. This works on normal swarm runs started with 0.45.0 or newer, not yet on workflows or single agents.

**Giving a ticket to the agents** (added in 0.44.0).

Open the Harness tab. Every open bug, follow-up and plan item has a **Give to agents** button.

1. Press it and pick real agents (Claude Code) or practice agents (free, scripted).
2. The agents claim the item, so no other agent takes it, and you are taken to the Agent swarm tab to watch.
3. They work in a copy of your folder and then ask you to approve.
4. If you approve, the bug is marked fixed or the follow-up done. A plan item gets an implementation entry, and still needs its gate and review to pass. If you reject, the item goes back in the list. If you undo an approved bug or follow-up, it reopens.

The list is brought up to date while the Agent hub is open, or the next time you open it.

**When two agents want the same item**: only one gets it, even if they ask at the same instant. An agent that logs nothing (and, with rule enforcement on, edits nothing) for an hour loses its claim, so a crashed agent or a closed window does not block the item. Change the hour with `"claimExpiresMinutes"` in `.zing/harness.json`; `0` means claims never expire.

**Plan, contracts, habits, the board and traces** (added 2026-12-15).
- **Plan items with contracts.** `node .zing/trail.js plan add "title" --accept "what proves it" [--accept ...] [--gate tests] [--files "src/**"] [--in ...] [--out ...] [--no-review]` makes a spec entry that carries a *contract*: what it must deliver, which gate proves it, and which files it may touch. `plan` lists the items; `plan next` gives the next unclaimed one. An item **passes** only with an implementation, a passing run of its gate after the last change, and a passing review from a different agent. A later change reopens it. This is the "feature list where passes has to be earned" from Anthropic's long-running agent write-up. With *Enforce the rules* on, an agent holding such an item cannot edit files outside the contract's `files`.
- **Contracts are typed.** The shapes of trail entries, contracts and every REST request are defined once in `trail.js`. **Export contracts** (or `node .zing/trail.js contracts`) writes JSON Schemas and a generated `models.py` of Pydantic 2 models to `.zing/contracts/`. Python code can then call `read_trail()` to load and validate the whole trail, or validate a contract before sending it. Python and Pydantic are optional: nothing in ZingZao needs them.
- **Habits (instincts).** *Learn habits* adds a Claude Code `PostToolUse` hook that counts how often a file is edited and how often a command fails. It keeps file paths inside the folder and the program name only, never arguments, in `.zing/instincts.json`, and uses no model. A strong habit (a file edited six times, a command failing three times, edits refused three times for a missing claim) shows in the Harness tab with a confidence. **Add to rules** writes one line into your rule files after you confirm; **Dismiss** hides it. Nothing is promoted automatically.
- **Compact the trail.** `compact` (or the button) writes one digest entry for older work: counts by kind and the decisions, bugs, reviews and research in it. Nothing is deleted or rewritten; agents see the latest digest in `ACTIVE.md`.
- **The board and REST API.** *Open the board in a browser* (or `node .zing/trail.js serve`) starts a server on `127.0.0.1` only. The token is in the address after `#t=` and is needed for every `/api` call (`Authorization: Bearer`); requests for any other host name are refused. The page shows the plan, questions (with an answer box), claims, open work, habits and the latest entries. The API: `GET /api/state`, `/api/entries`, `/api/entries/<id>`, `/api/contracts`, `/api/contracts/pydantic`; `POST /api/entries`, `/api/plan`, `/api/claim`, `/api/release`, `/api/answer`, `/api/status`. Input is checked against the contracts, and gate results, status and loop entries cannot be written through `/api/entries`.
- **Traces.** Set `"telemetry": {"otlp": "http://localhost:3000/api/public/otel", "service": "zingzao"}` in `.zing/harness.json` (put keys in the `ZING_OTLP_HEADERS` environment variable, not the file). Every new entry then sends one OpenTelemetry span (`gen_ai.agent.name`, `zing.trail.id`, the trail hash) to that endpoint, for example a self-hosted Langfuse. It is fire-and-forget: a dead endpoint never stops logging, and the trail stays the authoritative record. The GenAI attribute names are still experimental upstream.

**How it works tab and the demo project.** The tab draws how the pieces connect (you, the agent, the rules block, hooks, skills, `trail.js`, the record `trail.jsonl`, `ACTIVE.md`, `TRAIL.md`, `harness.json`, knowledge docs and memory). Boxes with a tick exist in the open folder; click one to see what it is, who writes it, who reads it and what it costs the model. Below that is a list of every file with an Open button, and *the story of this folder*: the trail grouped under the loop step it happened in.

**Create the demo project** (button in that tab) builds `Documents/zingzao-harness-demo`: a small todo page with tests, a project knowledge map, an explainer, and a finished trail that shows the whole loop. The first test run really fails on a bug in `toggle`, the entries log the bug, the fix and the passing run, there are two reviews (one fails because no test opens the page), two open follow-ups, two agents (`builder` and `reviewer`) that claim items and review each other, one question answered and one still waiting for you, and the hooks and rules are installed. The folder has its own `README.md` with the picture and a reading order. Be aware the history is staged by a script (entries are marked `by: demo`, `builder`, `reviewer` or `you`), while the hash chain and the test runs are real. It needs Node.js on the PATH, which agents need anyway to run `.zing/trail.js`; the Harness check now has a row for that.

**Taken from the spec but left out on purpose:** running Hermes (a second model and background work), the Hermes brain, messaging gateway and ACP, a full-text search index (only worth it past a few thousand entries), the model-driven reflection nudge and automatic skill drafting (the spec says to add them last, and only if the weekly check shows missing memories), and installing the Agent Flow or Agent Lens VS Code extensions (the spec found them by search but never ran them; try one yourself if you want a live view of tool calls next to the trail).

**What the Harness tab maps from the sources it is built on** (Claude Code Ultimate Guide on agent harnesses, the codebase-knowledge skills, Perplexity and foundry-research):
- **Loop engineering:** a goal, a stop rule and a **round cap** in `.zing/harness.json` (`loop`). Starting another round past the cap is refused until you log a decision and raise the cap. Gate failures send you back to Build.
- **Graph engineering:** the nodes and arrows are data in `harness.json`; the tab draws them and colours them from real gate results.
- **Harness check:** the nine parts of an agent harness (loop, context, tools, sub-agents, skills, persistence, prompt rules, hooks, permissions) and its three properties (checks really run, independent review, cited research), each shown as present, partial or missing for this folder, with no made-up score.
- **Creator and verifier:** log an independent check as a `review` entry with a pass or fail verdict and evidence. **Review independently** asks your agent to do it; a fresh chat or a different agent is stronger than the one that built the change.
- **Meta loop:** if the same bug or failing gate shows up twice, the tab lists it under *Seen more than once*; **Fix for good** asks your agent to propose a test, lint rule or rule line.
- **Project knowledge:** **Map this codebase** uses the `maintaining-codebase-knowledge` skill (`docs/project-knowledge/`), with `acquire-codebase-knowledge` (`docs/codebase/`) and `explain-codebase` (`.onboard/`) as alternatives. The harness finds any of those indexes and tells agents to read it first.
- **Cited research:** the `zing-research` skill does Perplexity-style research: a source link for every claim, confidence, and a log entry (`--source URL`). `verify` lists research entries with no source. It uses Perplexity if connected, `foundry-research` for long multi-source work, or your agent's own web search. Those need their own keys (Perplexity API key, or a Tavily key); ZingZao cannot supply them.
- **Statefulness:** **Add the Claude Code hook** makes every new Claude Code chat start by printing `node .zing/trail.js brief`. Entries also record the Git revision, so a result can be tied to the code it was about.
- **Install on a new computer:** **Install my usual skills** now also brings foundry-research, the three codebase-knowledge skills, codebase-to-course, perplexity-web-research, reverse-engineer-anything (from morluto/rea) and ZingZao's own `zing-harness` and `zing-research` skills (copied for Claude Code and for Gemini's `~/.agents/skills`).

**Connect project search** (button in the hub, or the palette command of the same name) gives Claude Code, Codex and Gemini a search tool for the open folder. It adds one entry to the folder's `.mcp.json`, one to `~/.codex/config.toml` and one to the folder's `.gemini/settings.json`, and copies a small server to `~/.zingzao`. It reads only that folder, skips `.env` and secrets files, and sends nothing anywhere. It ranks by word match, not AI embeddings, so there is no model to download. Start a new chat afterwards; Claude Code asks once to approve the server.

## Look

ZingZao has one look: the calm, plain **Focus** look.

## Where your work is

Your lessons folder is `zingzao-lessons`, beside the app folder (installs made before the rename call it `zing`).

| What | Where |
|---|---|
| Your solutions | `zingzao-lessons\exercises` and `zingzao-lessons\problems` |
| Your own questions | `zingzao-lessons\problems\my_questions` |
| Notes, review queue, learner memory | `zingzao-lessons\progress` |

Back up the `zingzao-lessons` folder to keep your progress.

## If something goes wrong

| Problem | Try |
|---|---|
| Panels missing, or a trust message | **Manage folder trust** and trust the `zingzao-lessons` folder |
| Nothing responds | Close ZingZao and open it again |
| Tutor error | Check you are signed in, or choose another AI |
| "Python" error | Install Python 3.10+ and tick "Add to PATH" |
| Styling or logo lost after an update | Close the app, then run `python scripts/restyle.py` and `python scripts/brand.py` in the app folder |

## Updates

A Windows scheduled task, **ZingZao monthly update**, checks about once a month for a new VSCodium (the editor underneath). It downloads from the official GitHub releases, verifies the checksum, builds the new version to one side with the ZingZao look and panels, and swaps it in only if every step works. ZingZao must be closed for the swap; otherwise it tries again next week. Your settings and work are kept, and the previous version stays in `app.previous`.

- What happened: `the app folder\logs\update.log` (a note also appears when you next open ZingZao).
- Check now: `python scripts/update.py --now`
- Go back: close ZingZao, then `python scripts/update.py --rollback`
- Stop checking: `.\scripts\schedule_updates.ps1 -Remove`

If an update is refused because the editor changed, nothing breaks: ask your coding assistant to adapt the look, quoting the log line.

## For maintenance

```
scripts/get_vscodium.ps1     download the base editor
scripts/restyle.py           ZingZao look        (--remove to undo)
scripts/brand.py             logo and name    (--remove to undo)
scripts/install_extension.py install the tutor panels after changing extension/
scripts/make_shortcuts.ps1   desktop and Start menu icons
python -m unittest discover tests      and      node --test tests/*.test.js
```

Setting up on another PC: see [README.md](../README.md).
