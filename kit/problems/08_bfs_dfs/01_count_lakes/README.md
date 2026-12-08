# Count the lakes

**Pattern:** DFS / BFS on a grid · **Difficulty:** Medium

## Task

A map is a list of equal-length strings: `'W'` is water, `'.'` is land. A lake is a group of water cells connected **up, down, left or right**. Return the number of lakes.

## Examples

```
count_lakes(["WW..",
             "W..W",
             "..WW"]) -> 2
```

## How to run

Write your code in `solution.py`. Tests call `count_lakes(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/08_bfs_dfs/01_count_lakes` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Count the lakes"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

When you find a water cell you haven't counted, what do you need to do with the rest of its lake?

</details>

<details><summary>Hint 2 · Concept</summary>

Flood fill: visit every water cell connected to it (DFS with a stack or BFS with a queue), marking them seen.

</details>

<details><summary>Hint 3 · Plan</summary>

Loop over cells; on unseen water: count += 1 and flood-fill from it, marking cells in a seen set. Check bounds for each neighbour.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
seen = set()
def fill(r, c):
    stack = [(r, c)]
    while stack:
        r, c = stack.pop()
        if (r, c) in seen or not (0 <= r < R and 0 <= c < C) or grid[r][c] != "W":
            continue
        seen.add((r, c))
        stack += [___]
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(R*C) time, O(R*C) space

</details>
