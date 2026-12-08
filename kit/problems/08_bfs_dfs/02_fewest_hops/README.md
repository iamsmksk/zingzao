# Fewest network hops

**Pattern:** BFS (shortest path) · **Difficulty:** Medium

## Task

There are `n` routers numbered 0..n-1 and two-way cables `links` (pairs `[a, b]`). Return the fewest cables a message must cross to go from `start` to `end`, or -1 if it can't get there.

## Examples

```
fewest_hops(5, [[0, 1], [1, 2], [0, 3], [3, 2], [2, 4]], 0, 4) -> 3
fewest_hops(3, [[0, 1]], 0, 2)                                 -> -1
```

## How to run

Write your code in `solution.py`. Tests call `fewest_hops(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/08_bfs_dfs/02_fewest_hops` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Fewest network hops"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Why does BFS (not DFS) find the fewest hops in a graph where every edge costs the same?

</details>

<details><summary>Hint 2 · Concept</summary>

Build an adjacency list, then BFS from start with a queue, remembering each router's distance.

</details>

<details><summary>Hint 3 · Plan</summary>

dist = {start: 0}; queue = deque([start]); pop left; for each neighbour not in dist: dist = dist[node] + 1, append. Return dist.get(end, -1).

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
from collections import deque
graph = {i: [] for i in range(n)}
for a, b in links:
    graph[a].append(b); graph[b].append(a)
dist = {start: 0}
q = deque([start])
while q:
    node = q.popleft()
    for nb in graph[node]:
        if nb not in dist:
            ___
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n + e) time, O(n + e) space

</details>
