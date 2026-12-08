# Checkpoint: number triangle

**Topic:** nested loops (stage 2 checkpoint)

## Task

Write `number_triangle(n)` that returns a list of `n` strings. Row `i` (starting at 1) contains the numbers 1..i separated by single spaces.

## Examples

```
number_triangle(3) -> ["1", "1 2", "1 2 3"]
number_triangle(0) -> []
```

## How to run

Write your code in `solution.py`. Tests call `number_triangle(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/02_decisions_loops/04_checkpoint_number_triangle` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Checkpoint: number triangle"* (or type `hint`).

## Real world

Generating tables and reports is nested loops over rows and columns.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What does row 2 look like? Row 4? What changes from one row to the next?

</details>

<details><summary>Hint 2 · Concept</summary>

One loop goes over the rows; for each row you need the numbers from 1 to the row number.

</details>

<details><summary>Hint 3 · Plan</summary>

For each i from 1 to n: build the list of numbers 1..i as strings, join them with spaces, append to the result.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
rows = []
for i in range(1, n + 1):
    row = " ".join(___)
    rows.append(row)
return rows
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
