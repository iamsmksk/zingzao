# Merge room bookings

**Pattern:** Intervals · **Difficulty:** Medium

## Task

`bookings` is a list of `[start, end]` times for one room (unsorted). Merge all bookings that overlap or touch (one ends exactly when the next starts) and return the merged list sorted by start.

## Examples

```
merge_bookings([[9, 11], [1, 3], [2, 5], [11, 12]]) -> [[1, 5], [9, 12]]
```

## How to run

Write your code in `solution.py`. Tests call `merge_bookings(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/10_greedy_intervals/01_merge_bookings` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Merge room bookings"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Would the problem be easier if the bookings were in time order?

</details>

<details><summary>Hint 2 · Concept</summary>

After sorting by start, each booking either extends the last merged one or starts a new one.

</details>

<details><summary>Hint 3 · Plan</summary>

Sort; for each [s, e]: if the merged list is empty or s > last end, append it; otherwise set last end = max(last end, e).

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
merged = []
for s, e in sorted(bookings):
    if not merged or s > merged[-1][1]:
        merged.append([s, e])
    else:
        merged[-1][1] = ___
return merged
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n log n) time, O(n) space

</details>
