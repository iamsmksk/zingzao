# Can we fill the order?

**Pattern:** Arrays & hashing · **Difficulty:** Easy

## Task

A shop has items in `stock` (a list of item names, one entry per unit). A customer's `order` is also a list of item names. Return `True` if every item in the order can be taken from stock (each stock unit used once), else `False`.

## Examples

```
can_fill_order(["pen", "pen"], ["pen", "ink", "pen"]) -> True
can_fill_order(["pen", "pen"], ["pen", "ink"])        -> False
```

## How to run

Write your code in `solution.py`. Tests call `can_fill_order(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/01_arrays_hashing/02_can_fill_order` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Can we fill the order?"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What matters about stock: the order of the list, or how many of each item there are?

</details>

<details><summary>Hint 2 · Concept</summary>

Count items in stock with a dict (or Counter), then 'spend' them for each ordered item.

</details>

<details><summary>Hint 3 · Plan</summary>

Build counts of stock; for each ordered item, if its count is 0 return False, else decrease it. Return True.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
from collections import Counter
left = Counter(stock)
for item in order:
    if left[item] == 0:
        return ___
    left[item] -= 1
return True
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n + m) time, O(m) space

</details>
