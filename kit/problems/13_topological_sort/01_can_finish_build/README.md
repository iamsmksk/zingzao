# Can the build finish?

**Pattern:** Topological sort · **Difficulty:** Medium

## Task

A project has `n` modules (0..n-1). Each pair `[a, b]` in `deps` means module `a` needs `b` built first. Return `True` if every module can be built, `False` if there's a dependency cycle.

## Examples

```
can_finish_build(3, [[1, 0], [2, 1]]) -> True
can_finish_build(2, [[0, 1], [1, 0]]) -> False
```

## How to run

Write your code in `solution.py`. Tests call `can_finish_build(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/13_topological_sort/01_can_finish_build` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Can the build finish?"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Which modules can you build right now, before anything else?

</details>

<details><summary>Hint 2 · Concept</summary>

Modules with no remaining dependencies (in-degree 0) can be built. Building one may free others.

</details>

<details><summary>Hint 3 · Plan</summary>

Kahn's algorithm: count in-degrees; queue the zeros; pop, count it as built, decrement dependents; if built == n there's no cycle.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
from collections import deque
needed_by = [[] for _ in range(n)]
indeg = [0] * n
for a, b in deps:
    needed_by[b].append(a)
    indeg[a] += 1
q = deque(i for i in range(n) if indeg[i] == 0)
built = 0
while q:
    ___
return built == n
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n + e) time and space

</details>
