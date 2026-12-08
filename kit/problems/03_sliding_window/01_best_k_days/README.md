# Best k-day sales

**Pattern:** Sliding window · **Difficulty:** Easy

## Task

`sales[i]` is the sales on day i. Return the largest total for any `k` consecutive days. If there are fewer than `k` days, return 0. Aim for O(n).

## Examples

```
best_k_days([2, 1, 5, 1, 3, 2], 3) -> 9   (5+1+3)
best_k_days([4, 4], 3)             -> 0
```

## How to run

Write your code in `solution.py`. Tests call `best_k_days(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/03_sliding_window/01_best_k_days` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Best k-day sales"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

When the window slides one day right, what changes in its total?

</details>

<details><summary>Hint 2 · Concept</summary>

One day enters, one day leaves. Add the new one and subtract the old one.

</details>

<details><summary>Hint 3 · Plan</summary>

Sum the first k; then for i from k to n-1: window += sales[i] - sales[i-k]; track the best.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
if len(sales) < k:
    return 0
window = sum(sales[:k])
best = window
for i in range(k, len(sales)):
    window += ___ - ___
    best = max(best, window)
return best
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n) time, O(1) space

</details>
