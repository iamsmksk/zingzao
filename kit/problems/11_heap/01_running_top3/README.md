# Running top-3 total

**Pattern:** Heap · **Difficulty:** Medium

## Task

Scores arrive one at a time in `scores`. After each new score, report the sum of the **three highest** scores seen so far (or of all of them if fewer than three). Return the list of reports. Aim for O(n log 3).

## Examples

```
running_top3([5, 1, 8, 3, 9]) -> [5, 6, 14, 16, 22]
```

## How to run

Write your code in `solution.py`. Tests call `running_top3(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/11_heap/01_running_top3` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Running top-3 total"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

You only ever need three numbers. When a new score arrives, which of the three might get kicked out?

</details>

<details><summary>Hint 2 · Concept</summary>

A min-heap of size 3 keeps the smallest of the top three at heap[0], ready to be replaced.

</details>

<details><summary>Hint 3 · Plan</summary>

Push each score with heapq.heappush; if the heap grows beyond 3, heappop the smallest. Append sum(heap).

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
import heapq
heap, out = [], []
for s in scores:
    heapq.heappush(heap, s)
    if len(heap) > 3:
        ___
    out.append(sum(heap))
return out
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n) time (heap size 3), O(1) space

</details>
