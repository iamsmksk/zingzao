# Step patterns

**Pattern:** Dynamic programming (1D) · **Difficulty:** Easy

## Task

You climb a staircase of `n` steps. Each move, you may climb any number of steps listed in `moves` (e.g. `[1, 3]`). Return how many different sequences of moves reach exactly step `n`.

## Examples

```
step_patterns(4, [1, 3]) -> 3   (1+1+1+1, 1+3, 3+1)
step_patterns(0, [2])    -> 1   (do nothing)
```

## How to run

Write your code in `solution.py`. Tests call `step_patterns(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/09_dynamic_programming/01_step_patterns` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Step patterns"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

How many ways to reach step n, if you know the ways to reach the steps you could have come from?

</details>

<details><summary>Hint 2 · Concept</summary>

ways[i] = sum of ways[i - m] for each move m with i - m >= 0, and ways[0] = 1.

</details>

<details><summary>Hint 3 · Plan</summary>

Make a list ways of size n+1, set ways[0] = 1, fill it from 1 to n using the rule above, return ways[n].

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
ways = [0] * (n + 1)
ways[0] = 1
for i in range(1, n + 1):
    for m in moves:
        if ___:
            ways[i] += ways[i - m]
return ways[n]
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n * len(moves)) time, O(n) space

</details>
