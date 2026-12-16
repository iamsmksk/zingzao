# Bugs

Newest first. Full details; the index is in TRAIL.md.

### BUG-0001 · 2026-12-16T09:57:06+05:30 · builder
**Toggle only ever sets done to true**

Found by the tests gate: ticking an item twice should untick it, but done stayed true.

Refs: GATE-0001, file:todo.js

hash: `d4556f4f44a4`
