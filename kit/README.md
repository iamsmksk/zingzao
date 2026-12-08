# ZingZao: AI coding tutor

> **ZingZao is not a new editor. It is a wrapper around [VSCodium](https://vscodium.com)** (the free community build of VS Code): setup downloads VSCodium and adds a tutor, lessons and the ZingZao look to it. You bring your own AI.

Your own coding tutor in its own editor, powered by the **AI you connect**: Claude, ChatGPT (Codex), or another service with an API key. Paste a question or pick an exercise, and the tutor coaches you with hints, shows you how to solve it line by line when you ask, makes you write it yourself, and remembers what you found hard.

**This folder holds your lessons and all your work. Keep it.**

**Language:** Python. **For:** basics, LeetCode and HackerRank style practice, and interview preparation.

Built on a portable VSCodium, so your normal VS Code is never touched.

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

Black backgrounds, grey and white text, gold accents, and the **zingzao** wordmark beside the gold lightning badge. **Focus** (default) is calm for studying; the **ZingZao** glow look adds motion and sparkles. Switch under **?**. Animations stay off if Windows is set to reduce motion.

## Where your work is

This folder (`zingzao-lessons`, or `zing` on installs made before the rename) holds **all your work**, and running setup again never overwrites it. Back it up to keep your progress.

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

An AI agent opened in `zingzao-lessons` (Claude Code, Codex, or any that reads `AGENTS.md`) follows the same teaching rules. Type `start`, `lesson`, `exercise`, `hint`, `check`, `review`, `progress`, `mock` or `buddy`.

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

Setup, updates and removal: see `README.md` in the app folder you downloaded. More detail: press **?** inside the app.

## Parts made by others

[VSCodium](https://github.com/VSCodium/vscodium) (MIT, downloaded during setup), [Mermaid](https://github.com/mermaid-js/mermaid) (MIT), the [Sora](https://github.com/sora-xor/sora-font) font (SIL Open Font License). The Python extension is installed from [Open VSX](https://open-vsx.org).
