# Minutes to hours

**Topic:** // and %, f-strings

## Task

Write `format_minutes(total)` that turns a number of minutes into a string like `2h 05m`.
Minutes always have two digits.

## Examples

```
format_minutes(125) -> "2h 05m"
format_minutes(59)  -> "0h 59m"
format_minutes(60)  -> "1h 00m"
```

## How to run

Write your code in `solution.py`. Tests call `format_minutes(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/01_basics/03_format_minutes` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Minutes to hours"* (or type `hint`).

## Real world

Every app that shows durations (videos, timers, invoices) has a function like this.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

How many whole hours are in 125 minutes? How many minutes are left over?

</details>

<details><summary>Hint 2 · Concept</summary>

Integer division `//` gives whole hours; remainder `%` gives the leftover minutes.

</details>

<details><summary>Hint 3 · Plan</summary>

Compute hours and minutes, then build the string. Pad minutes to two digits.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
h = total // 60
m = ___
return f"{h}h {m:02d}m"
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
