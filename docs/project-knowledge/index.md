<!-- codebase-knowledge:managed -->
# Project knowledge

Last verified: demo project, no Git revision

Start here. Read the smallest set of documents the task needs. (This map was written by the demo script to show the format. In your own projects the `maintaining-codebase-knowledge` skill writes it from evidence in the code.)

## System at a glance

- A tiny todo page: add, tick off and remove items.
- The rules live in `todo.js` (plain functions, no page code). `index.html` only draws the list.
- `tests/todo.test.js` checks the rules with Node's built-in test runner (`node --test tests`, the harness gate named `tests`).
- Work and decisions for this project are in the trail: `.zing/TRAIL.md` (index) and `.zing/ACTIVE.md` (what agents read first).

## Capability routes

| Capability | Read this document |
|---|---|
| Todo list (add, toggle, remove, show) | `capabilities/todo-list.md` |

## Intent routes

Requested work and its readiness: `intent-ledger.md`.

## Supporting knowledge

- `../../.onboard/toggle-todo.md`: a file-cited walk through how ticking an item works.
- Decisions: `DEC-0001` in the trail (`node .zing/trail.js show DEC-0001`).
