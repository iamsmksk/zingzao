# Fewest stamps

**Pattern:** Dynamic programming (unbounded) · **Difficulty:** Medium

## Task

Stamps come in values `stamps` (unlimited of each). Return the fewest stamps that add up to exactly `postage`, or -1 if impossible.

## Examples

```
fewest_stamps([1, 4, 5], 8) -> 2   (4 + 4)
fewest_stamps([3], 7)       -> -1
fewest_stamps([2], 0)       -> 0
```

## How to run

Write your code in `solution.py`. Tests call `fewest_stamps(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/09_dynamic_programming/03_fewest_stamps` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Fewest stamps"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Why does always taking the biggest stamp fail for the first example?

</details>

<details><summary>Hint 2 · Concept</summary>

best[v] = fewest stamps for value v. Build it from 0 up to postage.

</details>

<details><summary>Hint 3 · Plan</summary>

best[0] = 0, others infinity. For each v and each stamp s <= v: best[v] = min(best[v], best[v - s] + 1). Return -1 if still infinity.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
INF = float("inf")
best = [0] + [INF] * postage
for v in range(1, postage + 1):
    for s in stamps:
        if s <= v:
            best[v] = min(best[v], ___)
return ___
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(postage * len(stamps)) time, O(postage) space

</details>
