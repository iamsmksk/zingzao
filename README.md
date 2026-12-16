# ZingZao: AI coding tutor

> **ZingZao is not a new editor. It is a wrapper around [VSCodium](https://vscodium.com)** (the free community build of VS Code): setup downloads VSCodium and adds a tutor, lessons and the ZingZao look to it. You bring your own AI.

Your own coding tutor in its own editor, powered by the **AI you connect**: Claude, ChatGPT (Codex), Google Gemini, or another service with an API key. Paste a question or pick an exercise, and the tutor coaches you with hints, shows you how to solve it line by line when you ask, makes you write it yourself, and remembers what you found hard.

**Language:** Python. **For:** basics, LeetCode and HackerRank style practice, and interview preparation.

Your normal VS Code is never touched.

![ZingZao](docs/screenshot.png)

---

## What this is

ZingZao turns a portable copy of VSCodium into a coding tutor. This is what each part is:

| Part | What it is | Where it comes from |
|---|---|---|
| Editor | VSCodium, portable | **Not in this repository.** `setup.cmd` downloads it from its official releases and checks the download |
| Tutor | A VSCodium extension: panels, lessons, walkthroughs, coding book | This repository (`extension/`) |
| Lessons | Exercises, problems and the test runner | This repository (`kit/`) |
| Look and name | Scripts that restyle that copy | This repository (`scripts/`, `style/`) |
| AI | Claude, Codex or an API service | Your own account |

**What setup changes:** only the copy inside this folder: its start page file (to load the style), its product name, icons and logos. Your own VS Code or VSCodium is not touched. Outside this folder it creates the `zingzao-lessons` folder and two shortcuts, installs the Python package Pillow if missing, and, only if you say yes, a monthly update task.

**What leaves your computer:** when you use the tutor, your question, code and related notes are sent to the AI you chose.

ZingZao is an independent project, not affiliated with or endorsed by VSCodium, Microsoft, Anthropic or OpenAI.

---

## Setup (once)

### What you need

| | |
|---|---|
| Windows 10 or 11, 64-bit | macOS and Linux are not supported |
| [Python](https://www.python.org/downloads/) 3.10 or newer | Tick **Add python.exe to PATH** while installing |
| Internet and about 3 GB of disk | The editor is downloaded during setup |
| An AI of your own | Your account and plan; none is included |
| Microsoft Edge or Chrome | Only for the coding book PDF. Windows already has Edge |

### Steps

1. **Get the code:** `git clone https://github.com/iamsmksk/zingzao.git`, or **Code > Download ZIP** and unzip it. Put it somewhere permanent, such as `Documents\zingzao`, not inside another project.
2. **Double-click `setup.cmd`** and wait until it says *ZingZao is ready*. It downloads the editor, applies the look, installs the extensions and creates Desktop and Start menu shortcuts.
3. **Open ZingZao** from the Desktop. The first time, choose **Yes, I trust the authors**. Without trust the tutor panels stay off.
4. **Connect your AI:** press `Ctrl+Shift+P`, type **ZingZao: Choose your AI**.

| Choice | What to do first | Tried |
|---|---|---|
| Claude | Install [Claude Code](https://docs.claude.com/en/docs/claude-code/setup), run `claude` once in a terminal and sign in | Yes |
| ChatGPT (Codex) | Install the [Codex CLI](https://github.com/openai/codex), run `codex` once and sign in | Yes |
| Cline (coding agent, extension installed by setup; pick Gemini or another model inside it) | Open Cline once and choose a provider | Installed, not signed in |
| Gemini CLI (coding agent only) | `npm install -g @google/gemini-cli`, run `gemini` once and sign in | Installed, sign-in not tried |
| OpenAI, Gemini or Grok API | Have an API key; it is kept in the editor's secret storage | Not with real keys |
| Other | Any OpenAI-compatible address, such as a local model | No |

Using an AI may cost money under your own plan.

### Quick check that it works

- The left panel lists the questions. Pick **Clamp** and press **Ctrl+Enter**: you should see *0/3 passed*, because you have not written it yet.
- Open **Learn > Tutor** and ask *"What is a stack?"*: you should get an answer with a diagram.

---

## The screen

| Where | What is there |
|---|---|
| Left | The question, four hints, your notes, **+ New question**, **Projects** |
| Middle | Your code |
| Right | **Learn** (Guide, Tutor), **Check** (Tests, Visualizer, Board), **Train** (Practice, Drill), **?** help |

Rest the pointer on any button to see what it does.

## How you learn here

**Watch → retype → write from memory → review tomorrow.**

1. **Watch me solve it:** the tutor restates the problem, works an example by hand, draws it, names the pattern and plans. Then it types one line each time you press **Next line**, and explains it.
2. **Type it again:** retype that solution over four rounds, with more lines hidden each time.
3. **Now I try:** write your own, run the tests.
4. **Review:** hard questions come back after 1, 3, 7, 14 and 30 days.

Prefer to be guided without seeing the answer? Use **Start lesson**: one small step at a time, with less help as you improve.

## Daily use

| You want to... | Do this |
|---|---|
| Know what to do today | Read the **Today** card under **Learn** |
| Practise a question from LeetCode, HackerRank or class | **+ New question**, paste it, **Set up exercise** |
| Get unstuck | **Hints** (one at a time), or **Explain it simply** |
| Understand an error | Read the note beside the broken line |
| See what your code does | **Visualize** (the eye) |
| Check your code | **Run** (Ctrl+Enter) or **Submit** (adds hidden tests) |
| Get comments on your code | **Review** (speech bubble) |
| Ask about any idea | **Learn > Tutor**: stacks, recursion, REST APIs, neural networks |
| Warm up | **Train > Drill**: five patterns from memory |
| Think like an interviewer | **Train > Practice**: predict the output, test cases first, explain it back, bug hunt, twist and solo rounds |
| Build something with several files | **Projects**: the tutor plans, you write |
| Revise | Open **My Coding Book** |

### Questions you paste

You get a description, starter code, four hints and tests that were checked against a solution. **Linked lists and trees use real nodes**, as on LeetCode: you work with `head.next`, `root.left` and so on. The AI can still misread a question, so compare it with your original.

### My Coding Book

Every walkthrough you finish and every diagram your tutor draws about a question is collected into one PDF: the methods, line-by-line notes, pictures and questions to ask yourself. Press **Show another way** to add a second method for the same question.

---

## The look

Black backgrounds, grey and white text, gold accents, and the **zingzao** wordmark beside the gold lightning badge. The look is calm and plain for studying. Animations stay off if Windows is set to reduce motion.

## Where your work is

Setup creates `zingzao-lessons` beside the folder you downloaded. It holds **all your work**, and running setup again never overwrites it. Back it up to keep your progress.

```
zingzao-lessons\
  exercises\            29 beginner exercises by stage
  problems\             28 problems by pattern, with hidden tests
    my_questions\       the questions you paste
  projects\             your multi-file projects
  progress\             progress log, review queue, notes, coding book
  curriculum.md         the path from basics to advanced
  AGENTS.md, CLAUDE.md  teaching rules for AI agents
  tools\                the test runner
```

The folders `my_questions`, `projects` and `progress\book` appear when you first use them.

## Using an AI chat instead of the buttons

An AI agent opened in `zingzao-lessons` (Claude Code, Codex, Gemini, or any that reads `AGENTS.md`) follows the same teaching rules. Type `start`, `lesson`, `exercise`, `hint`, `check`, `review`, `progress`, `mock` or `buddy`.

## Other languages

The tutor in chat can teach other languages if you change `Teaching language` in `AGENTS.md`. The tests, exercises and visualizer are **Python only**.

---

## Troubleshooting

| Problem | Try |
|---|---|
| Setup says Python is not installed | Reinstall Python with **Add python.exe to PATH** ticked, then run `setup.cmd` again |
| Setup stops at "Look, name and icon" | Close every ZingZao window and run it again |
| Panels are empty, or a trust message | Trust the folder, then close and reopen ZingZao |
| The tutor does not answer | Check the AI works in a terminal, then choose it again |
| Coding book does not update | Close the PDF; it cannot be replaced while open |
| Nothing responds | Close ZingZao and open it again |

## Updates

If you say yes during setup, a Windows task checks about once a month for a new VSCodium, and swaps it in only if the ZingZao look and panels still work. Go back with `python scripts\update.py --rollback`; stop with `scripts\schedule_updates.ps1 -Remove`.

## Remove it

Delete the downloaded folder and the two **ZingZao** shortcuts. Delete `zingzao-lessons` too only if you no longer want your work. If you turned on monthly updates, run `scripts\schedule_updates.ps1 -Remove` first.

---

### Harness: loop, graph and a verifiable trail (Agent hub)

In your own folders the Agent hub has **Harness** and **How it works** tabs. They give your coding agents a plan, build, verify, log, learn loop with a round cap, checks that run as commands, and a hash-chained trail of bugs, research (with sources), decisions, specs, follow-ups, reviews and memory references. It is kept small on purpose: agents read a capped `.zing/ACTIVE.md` first and look things up instead of searching again.

- **Several agents:** agents claim items, review each other's work from a fresh context, ask you questions, can each be started from the hub in their own git worktree with their role instructions ready, and can be merged only after a review from a different agent plus passing gates. An optional guard refuses Claude Code edits that skip the rules. An Agent swarm tab deploys planner, brainstormer, builder, bug-fixer and reviewer agents on LangGraph, shows them working live and waits for your approval. Plans carry typed contracts (with generated Pydantic models), and a local REST API and browser board expose the trail. A push gate runs your checks before every `git push`.
- **Try it:** press **Create the demo project** in *How it works*. It builds a small todo page with a finished trail, a knowledge map and a real failing-then-passing test run.
- **Design and reasoning:** [docs/agent-hub-spec.md](docs/agent-hub-spec.md) (token economy, what was taken from Hermes and what was left out, the harness and graph notes, the verification results). It builds on a separate commit-memory spec that is not part of this repository.
- **How to use it:** the Harness sections of the [User guide](docs/USER-GUIDE.md).

More detail: [User guide](docs/USER-GUIDE.md), or press **?** inside the app.

## Parts made by others

[VSCodium](https://github.com/VSCodium/vscodium) (MIT, downloaded during setup), [Mermaid](https://github.com/mermaid-js/mermaid) (MIT), the [Sora](https://github.com/sora-xor/sora-font) font (SIL Open Font License). The Python extension is installed from [Open VSX](https://open-vsx.org).

## Licence

The ZingZao code in `extension/`, `scripts/`, `style/` and `tests/` is under the [MIT licence](LICENSE): free to use, change and share, with no warranty. The parts made by others keep their own licences.
