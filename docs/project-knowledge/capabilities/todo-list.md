<!-- codebase-knowledge:managed -->
# Capability: todo list

Last verified: demo project, no Git revision

## What it does today

- `add(list, text)` returns a new list with the item at the end and the next free id; empty text changes nothing.
- `toggle(list, id)` flips `done` for that id and leaves the rest alone.
- `remove(list, id)` drops that id.
- The page keeps one `list` variable and redraws it after every change.

## Evidence (every claim above traces to these)

| Claim | Where |
|---|---|
| add, empty text ignored | `todo.js:2-6`, test "add ignores empty text" |
| toggle flips and flips back | `todo.js:8-10`, test "toggle flips done and flips it back" |
| remove | `todo.js:12-14`, test "remove drops only that todo" |
| page draws with `textContent` | `index.html`, function `draw` (the trail entry `RES-0001` has the source) |

## Known gaps

- Nothing saves the list: a reload empties it (`FUP-0001`).
- No test opens `index.html` in a browser; the page was checked by reading only (`REV-0002`, `FUP-0002`).

## Decisions and history

- `DEC-0001`: logic in `todo.js`, page only draws.
- `BUG-0001`: toggle only ever set done to true; found by gate `GATE-0001`, fixed in `IMP-0002`, proven by `GATE-0002`.
