# Project: expense tracker

**Topic:** putting it together (stage 10 checkpoint)

## Task

Write a class `ExpenseTracker`:
- `add(amount, category)` records an expense (returns nothing)
- `total()` returns the sum of all amounts
- `by_category()` returns a dict category -> total for that category
- `biggest()` returns `[category, amount]` of the single largest expense (first one if tied), or `None` if there are none

**Stretch (not tested):** read expenses from a CSV file and print a monthly report.

## Examples

```
e = ExpenseTracker()
e.add(12, "food"); e.add(30, "travel"); e.add(8, "food")
e.total()        -> 50
e.by_category()  -> {"food": 20, "travel": 30}
e.biggest()      -> ["travel", 30]
```

## How to run

Write your code in `solution.py`. Tests call your class methods in order.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/10_projects/02_expense_tracker` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Project: expense tracker"* (or type `hint`).

## Real world

Personal finance apps and company dashboards start from exactly these aggregates.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What should you store for each expense so all four methods can be answered?

</details>

<details><summary>Hint 2 · Concept</summary>

A list of (amount, category) pairs is enough for everything.

</details>

<details><summary>Hint 3 · Plan</summary>

total sums amounts; by_category builds a dict; biggest walks the list keeping the largest seen (strictly greater to keep the first on ties).

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
self.items = []
...
def biggest(self):
    if not self.items:
        return None
    best = self.items[0]
    for item in self.items:
        if ___:
            best = item
    return [best[1], best[0]]
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
