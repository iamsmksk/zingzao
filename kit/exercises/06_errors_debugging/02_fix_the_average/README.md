# Debug: fix the average

**Topic:** reading tracebacks, debugging (stage 6 checkpoint)

## Task

`solution.py` already contains an `average(nums)` function, but it has **two bugs**. Run the tests, read the error messages, and fix it.
It should return the average as a float, and `0.0` for an empty list.

Try the visualizer on the practice page to watch the loop.

## Examples

```
average([2, 4, 6]) -> 4.0
average([5])       -> 5.0
average([])        -> 0.0
```

## How to run

Write your code in `solution.py`. Tests call `average(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/06_errors_debugging/02_fix_the_average` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Debug: fix the average"* (or type `hint`).

## Real world

Most of a developer's day is reading errors and fixing code someone else wrote.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Run the tests. Which test fails first, and what is the error message?

</details>

<details><summary>Hint 2 · Concept</summary>

One bug is about which items the loop visits. The other is about an empty list.

</details>

<details><summary>Hint 3 · Plan</summary>

Check the range in the loop (does it include every index?) and guard the empty list before dividing.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
if not nums:
    return 0.0
for i in range(___):
    ...
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
