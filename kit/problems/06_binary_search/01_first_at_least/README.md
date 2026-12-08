# First at least x

**Pattern:** Binary search · **Difficulty:** Easy

## Task

`nums` is sorted ascending and may have duplicates. Return the **first index** whose value is `>= x`. If no value is, return `len(nums)`. Use binary search (O(log n)).

## Examples

```
first_at_least([1, 3, 3, 5], 3) -> 1
first_at_least([1, 3, 3, 5], 4) -> 3
first_at_least([1, 3, 3, 5], 9) -> 4
```

## How to run

Write your code in `solution.py`. Tests call `first_at_least(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/06_binary_search/01_first_at_least` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on First at least x"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Imagine marking each value True if it's >= x. What does that list of True/False look like?

</details>

<details><summary>Hint 2 · Concept</summary>

It's all False then all True. Binary search for the first True; use a half-open range [lo, hi).

</details>

<details><summary>Hint 3 · Plan</summary>

lo=0, hi=len; while lo < hi: mid; if nums[mid] >= x: hi = mid else lo = mid + 1. Return lo.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
lo, hi = 0, len(nums)
while lo < hi:
    mid = (lo + hi) // 2
    if nums[mid] >= x:
        hi = ___
    else:
        lo = ___
return lo
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(log n) time, O(1) space

</details>
