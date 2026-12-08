# Grade letter

**Topic:** if / elif / else

## Task

Write `grade_letter(score)` that returns:
- `"A"` for 90-100, `"B"` for 80-89, `"C"` for 70-79, `"D"` for 60-69, `"F"` below 60
- `"invalid"` if the score is below 0 or above 100.

## Examples

```
grade_letter(95)  -> "A"
grade_letter(80)  -> "B"
grade_letter(12)  -> "F"
grade_letter(101) -> "invalid"
```

## How to run

Write your code in `solution.py`. Tests call `grade_letter(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/02_decisions_loops/01_grade_letter` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Grade letter"* (or type `hint`).

## Real world

Business rules (discount tiers, tax bands) are if/elif chains like this.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Which case should you check first so the others don't get confused?

</details>

<details><summary>Hint 2 · Concept</summary>

Check the invalid range first, then go from the highest grade down with `elif`.

</details>

<details><summary>Hint 3 · Plan</summary>

if invalid -> return 'invalid'; elif score >= 90 -> 'A'; elif score >= 80 -> 'B'; ...; else 'F'.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
if score < 0 or score > 100:
    return "invalid"
elif score >= 90:
    return ___
...
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
