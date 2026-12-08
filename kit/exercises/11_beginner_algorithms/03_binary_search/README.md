# Binary search

**Topic:** halving the search space, O(log n)

## Task

Write `binary_search(sorted_items, target)` that returns an index where `target` is found in the **sorted** list, or `-1`. Use binary search (no `in`, no `.index()`). The list has no duplicates.

## Examples

```
binary_search([1, 3, 5, 7, 9], 7) -> 3
binary_search([1, 3, 5, 7, 9], 4) -> -1
```

## How to run

Write your code in `solution.py`. Tests call `binary_search(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/11_beginner_algorithms/03_binary_search` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Binary search"* (or type `hint`).

## Real world

Databases find rows in sorted indexes with this idea; git bisect uses it to find bad commits.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

When you look up a word in a paper dictionary, do you start at page 1?

</details>

<details><summary>Hint 2 · Concept</summary>

Keep two bounds, lo and hi. Look at the middle; throw away the half that can't contain the target.

</details>

<details><summary>Hint 3 · Plan</summary>

lo=0, hi=len-1; while lo <= hi: mid=(lo+hi)//2; equal -> return mid; smaller -> lo=mid+1; bigger -> hi=mid-1. Return -1.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
lo, hi = 0, len(sorted_items) - 1
while lo <= hi:
    mid = (lo + hi) // 2
    if sorted_items[mid] == target:
        return mid
    elif sorted_items[mid] < target:
        lo = ___
    else:
        hi = ___
return -1
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
