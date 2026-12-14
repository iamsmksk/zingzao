<!-- codebase-knowledge:managed -->
# Development intent ledger

Last verified: demo project, no Git revision

| Requested work | Source record | Capability | Readiness | Missing | Next action |
|---|---|---|---|---|---|
| Add a todo | trail `SPC-0001` | `capabilities/todo-list.md` | implemented (`IMP-0001`) | none | none |
| Mark a todo done or not done | trail `SPC-0002` | `capabilities/todo-list.md` | implemented (`IMP-0002` fixed it) | none | none |
| Remove a todo | trail `SPC-0003` | `capabilities/todo-list.md` | implemented (`IMP-0001`) | none | none |
| Show the list in a web page | trail `SPC-0004` | `capabilities/todo-list.md` | implemented (`IMP-0003`), not browser-tested | a browser check (`FUP-0002`) | open `index.html` and click through |
| Keep todos after a reload | trail `FUP-0001` | unrouted | needs-decision | where to store them | decide on localStorage, then spec it |
