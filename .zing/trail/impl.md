# Implementation

Newest first. Full details; the index is in TRAIL.md.

### IMP-0003 · 2026-12-16T07:48:15+05:30 · builder
**index.html: the page that calls todo.js**

Draws the list with textContent; click toggles, x removes.

Refs: id:SPC-0004, file:index.html, RES-0001

hash: `4ded51d670cf`

### IMP-0002 · 2026-12-16T07:48:14+05:30 · builder
**Fix toggle: flip done instead of setting it**

done: !todo.done

Refs: BUG-0001, id:SPC-0002, file:todo.js

hash: `a2b2c3d6fef6`

### IMP-0001 · 2026-12-16T07:48:14+05:30 · builder
**todo.js: add, toggle and remove, with tests**

Written test first. First version of toggle.

Refs: id:SPC-0001, id:SPC-0002, id:SPC-0003, file:todo.js, file:tests/todo.test.js, skill:mattpocock-skills:tdd

hash: `37f617ca3767`
