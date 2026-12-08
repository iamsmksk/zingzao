# Build order (smallest first)

**Pattern:** Topological sort · **Difficulty:** Hard

## Task

Same setup as *Can the build finish?*. Return a valid build order as a list. When several modules are ready at the same time, always build the **smallest-numbered** one first (so the answer is unique). Return `[]` if there's a cycle.

## Examples

```
build_order(4, [[1, 0], [2, 0], [3, 1], [3, 2]]) -> [0, 1, 2, 3]
build_order(3, [[0, 2]])                         -> [1, 2, 0]
```

## How to run

Write your code in `solution.py`. Tests call `build_order(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/13_topological_sort/02_build_order` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Build order (smallest first)"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

In Kahn's algorithm, which data structure always gives you the smallest ready module?

</details>

<details><summary>Hint 2 · Concept</summary>

Replace the queue with a min-heap (heapq).

</details>

<details><summary>Hint 3 · Plan</summary>

Push all in-degree-0 modules into a heap; pop the smallest, append to order, decrement its dependents and push any that hit 0. If len(order) < n return [].

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
import heapq
ready = [i for i in range(n) if indeg[i] == 0]
heapq.heapify(ready)
order = []
while ready:
    m = heapq.heappop(ready)
    order.append(m)
    for d in needed_by[m]:
        ___
return order if len(order) == n else []
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O((n + e) log n) time, O(n + e) space

</details>
