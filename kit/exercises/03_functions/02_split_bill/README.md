# Split the bill

**Topic:** float maths, round()

## Task

Write `split_bill(bill, tip_percent, people)` that returns how much each person pays, including the tip, rounded to 2 decimal places.
If `people` is 0 or less, return `0.0`.

## Examples

```
split_bill(100, 10, 4) -> 27.5
split_bill(59.99, 15, 3) -> 23.0
split_bill(30, 0, 0)  -> 0.0
```

## How to run

Write your code in `solution.py`. Tests call `split_bill(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/03_functions/02_split_bill` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Split the bill"* (or type `hint`).

## Real world

Money code always handles the divide-by-zero case; real apps also use Decimal for exact cents.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Work it out by hand for the first example. What did you compute first?

</details>

<details><summary>Hint 2 · Concept</summary>

Total = bill plus the tip; the tip is bill * tip_percent / 100. Then divide.

</details>

<details><summary>Hint 3 · Plan</summary>

Guard people <= 0 first; compute total; divide by people; round(x, 2).

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
if people <= 0:
    return 0.0
total = bill * (1 + ___ / 100)
return round(___, 2)
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
