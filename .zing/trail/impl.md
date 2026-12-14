# Implementation

Newest first. Full details; the index is in TRAIL.md.

### IMP-0003 · 2026-12-14T15:06:36+05:30 · builder
**index.html: the page that calls todo.js**

Draws the list with textContent; click toggles, x removes.

Refs: id:SPC-0004, file:index.html, RES-0001

hash: `cf26aee767dc`

### IMP-0002 · 2026-12-14T15:06:35+05:30 · builder
**Fix toggle: flip done instead of setting it**

done: !todo.done

Refs: BUG-0001, id:SPC-0002, file:todo.js

hash: `05d93f21d8c9`

### IMP-0001 · 2026-12-14T15:06:35+05:30 · builder
**todo.js: add, toggle and remove, with tests**

Written test first. First version of toggle.

Refs: id:SPC-0001, id:SPC-0002, id:SPC-0003, file:todo.js, file:tests/todo.test.js, skill:mattpocock-skills:tdd

hash: `bfc1f2f3ba5a`
