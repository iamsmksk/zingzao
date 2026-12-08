# Longest login streak

**Pattern:** Arrays & hashing · **Difficulty:** Medium

## Task

`days` is an unsorted list of day numbers on which a user logged in (may contain duplicates). Return the length of the longest run of **consecutive** days. Aim for O(n) time, i.e. without sorting.

## Examples

```
longest_streak([10, 4, 11, 5, 12, 6, 7]) -> 4   (4, 5, 6, 7)
longest_streak([3, 3, 3])                -> 1
longest_streak([])                       -> 0
```

## How to run

Write your code in `solution.py`. Tests call `longest_streak(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/01_arrays_hashing/03_longest_streak` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Longest login streak"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Sorting would work in O(n log n). What would let you check 'is day d+1 present?' instantly?

</details>

<details><summary>Hint 2 · Concept</summary>

Put all days in a set. Only start counting from a day that has no day-1 before it.

</details>

<details><summary>Hint 3 · Plan</summary>

For each d in the set where d-1 is not in the set: count up d+1, d+2, ... while present; track the best.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
s = set(days)
best = 0
for d in s:
    if d - 1 not in s:
        length = 1
        while ___ in s:
            length += 1
        best = max(best, length)
return best
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n) time, O(n) space

</details>
