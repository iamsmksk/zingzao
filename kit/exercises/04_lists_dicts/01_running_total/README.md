# Running total

**Topic:** lists, append

## Task

Write `running_total(nums)` that returns a new list where each position holds the sum of all numbers up to and including that position.

## Examples

```
running_total([1, 2, 3, 4]) -> [1, 3, 6, 10]
running_total([])           -> []
```

## How to run

Write your code in `solution.py`. Tests call `running_total(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/04_lists_dicts/01_running_total` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Running total"* (or type `hint`).

## Real world

Bank statements show a running balance column computed this way.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

If you know the total so far, how do you get the next total?

</details>

<details><summary>Hint 2 · Concept</summary>

Keep one variable for the running sum and a result list.

</details>

<details><summary>Hint 3 · Plan</summary>

total = 0; for each number: add it to total, append total to the result.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
total = 0
result = []
for x in nums:
    total += ___
    result.append(___)
return result
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
