# Implementation

Newest first. Full details; the index is in TRAIL.md.

### IMP-0003 · 2026-12-13T16:15:41+05:30 · demo
**index.html: the page that calls todo.js**

Draws the list with textContent; click toggles, x removes.

Refs: id:SPC-0004, file:index.html, RES-0001

hash: `e3a6b6323df2`

### IMP-0002 · 2026-12-13T16:15:40+05:30 · demo
**Fix toggle: flip done instead of setting it**

done: !todo.done

Refs: BUG-0001, id:SPC-0002, file:todo.js

hash: `8f7da97d2076`

### IMP-0001 · 2026-12-13T16:15:40+05:30 · demo
**todo.js: add, toggle and remove, with tests**

Written test first. First version of toggle.

Refs: id:SPC-0001, id:SPC-0002, id:SPC-0003, file:todo.js, file:tests/todo.test.js, skill:mattpocock-skills:tdd

hash: `4372c5e6aa12`
