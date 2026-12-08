# Pairs within budget

**Pattern:** Two pointers · **Difficulty:** Medium

## Task

You may buy exactly two **different** gifts from `prices` (positions i < j). Return how many pairs cost **at most** `budget` in total. Aim for O(n log n).

## Examples

```
pairs_within_budget([3, 1, 5, 2], 5) -> 3   (1+3, 1+2, 3+2)
pairs_within_budget([10, 20], 5)     -> 0
```

## How to run

Write your code in `solution.py`. Tests call `pairs_within_budget(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/02_two_pointers/02_pairs_within_budget` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Pairs within budget"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Checking every pair is O(n^2). Would sorting the prices help you count many pairs at once?

</details>

<details><summary>Hint 2 · Concept</summary>

After sorting, put one pointer at each end. If the two ends fit the budget, what about everything between them?

</details>

<details><summary>Hint 3 · Plan</summary>

Sort; lo=0, hi=n-1; if p[lo]+p[hi] <= budget, all pairs (lo, lo+1..hi) fit: add hi-lo and move lo up; else move hi down.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
p = sorted(prices)
lo, hi, count = 0, len(p) - 1, 0
while lo < hi:
    if p[lo] + p[hi] <= budget:
        count += ___
        lo += 1
    else:
        ___
return count
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n log n) time, O(n) space

</details>
