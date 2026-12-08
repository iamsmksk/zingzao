# Best shifts (no back-to-back days)

**Pattern:** Dynamic programming (1D) · **Difficulty:** Medium

## Task

`pay[i]` is what you'd earn by working on day i. You can't work two days in a row. Return the most money you can earn.

## Examples

```
best_shifts([3, 10, 4, 6]) -> 16   (days 1 and 3)
best_shifts([5])           -> 5
best_shifts([])            -> 0
```

## How to run

Write your code in `solution.py`. Tests call `best_shifts(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/09_dynamic_programming/02_best_shifts` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Best shifts (no back-to-back days)"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

For the last day, you either work it or you don't. What's the best total in each case?

</details>

<details><summary>Hint 2 · Concept</summary>

best(i) = max(best(i-1), best(i-2) + pay[i]).

</details>

<details><summary>Hint 3 · Plan</summary>

Keep two numbers: best up to the previous day and best up to the day before that; update them as you walk.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
prev2, prev1 = 0, 0
for p in pay:
    prev2, prev1 = prev1, max(___, ___)
return prev1
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n) time, O(1) space

</details>
