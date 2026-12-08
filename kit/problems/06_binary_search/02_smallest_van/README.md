# Smallest delivery van

**Pattern:** Binary search on the answer · **Difficulty:** Medium

## Task

Parcels must leave the warehouse **in order**; `weights[i]` is parcel i's weight. A van makes one trip per day and carries consecutive parcels up to its capacity. Return the smallest capacity that ships everything within `days` days.

## Examples

```
smallest_van([4, 2, 5, 1, 3], 3) -> 6   (days: [4,2], [5,1], [3])
smallest_van([1, 1, 1], 1)       -> 3
```

## How to run

Write your code in `solution.py`. Tests call `smallest_van(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/06_binary_search/02_smallest_van` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Smallest delivery van"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

If a capacity C works, does C + 1 also work? What does that tell you?

</details>

<details><summary>Hint 2 · Concept</summary>

The answer lies between max(weights) and sum(weights), and 'works' is monotonic: binary search over capacity.

</details>

<details><summary>Hint 3 · Plan</summary>

Write a helper days_needed(C) that packs greedily. Binary search for the smallest C with days_needed(C) <= days.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
def days_needed(cap):
    d, load = 1, 0
    for w in weights:
        if load + w > cap:
            d, load = d + 1, 0
        load += w
    return d

lo, hi = max(weights), sum(weights)
while lo < hi:
    ___
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n log(sum)) time, O(1) space

</details>
