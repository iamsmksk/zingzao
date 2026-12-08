# Most talks you can attend

**Pattern:** Greedy · **Difficulty:** Medium

## Task

Each talk is `[start, end]`. You can attend a talk only if it starts at or after the previous one you attended ended. Return the maximum number of talks you can attend.

## Examples

```
most_talks([[1, 4], [2, 3], [3, 5], [6, 7]]) -> 3   ([2,3], [3,5], [6,7])
```

## How to run

Write your code in `solution.py`. Tests call `most_talks(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/10_greedy_intervals/02_most_talks` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Most talks you can attend"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Try a few greedy rules: earliest start? shortest talk? earliest end? Which one never hurts you?

</details>

<details><summary>Hint 2 · Concept</summary>

Picking the talk that ends earliest leaves the most room for the rest.

</details>

<details><summary>Hint 3 · Plan</summary>

Sort by end time; keep the end of the last attended talk; attend a talk if its start >= that end.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
count, last_end = 0, float("-inf")
for s, e in sorted(talks, key=lambda t: ___):
    if s >= last_end:
        count += 1
        last_end = e
return count
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n log n) time, O(1) extra space

</details>
