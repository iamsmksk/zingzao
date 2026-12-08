# Exact change combos

**Pattern:** Backtracking · **Difficulty:** Medium

## Task

You have a pocket of distinct coin values `coins` (each coin can be used **at most once**). Return all combinations of coins that add up to exactly `target`. Each combination is a list in ascending order; the order of combinations doesn't matter.

## Examples

```
coin_combos([1, 2, 3, 4], 5) -> [[1, 4], [2, 3]]
coin_combos([5], 3)          -> []
```

## How to run

Write your code in `solution.py`. Tests call `coin_combos(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/07_recursion_backtracking/02_coin_combos` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Exact change combos"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

For each coin you have a choice: take it or skip it. How deep is that decision tree?

</details>

<details><summary>Hint 2 · Concept</summary>

Backtracking: build a current list, recurse, then undo (pop) the last choice. Sort first so you can stop early.

</details>

<details><summary>Hint 3 · Plan</summary>

Sort coins. Recurse with (start index, remaining). If remaining == 0, record a copy. For i from start: if coin > remaining break; choose it, recurse with i+1, unchoose.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
coins = sorted(coins)
result, path = [], []
def go(start, remaining):
    if remaining == 0:
        result.append(path[:])
        return
    for i in range(start, len(coins)):
        if coins[i] > remaining:
            break
        path.append(coins[i])
        go(___, ___)
        path.pop()
go(0, target)
return result
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(2^n) time worst case, O(n) recursion depth

</details>
