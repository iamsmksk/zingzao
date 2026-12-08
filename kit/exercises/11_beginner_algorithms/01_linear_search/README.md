# Linear search

**Topic:** searching, Big-O O(n)

## Task

Write `linear_search(items, target)` that returns the index of the first occurrence of `target`, or `-1` if it isn't there. Don't use `.index()`.

## Examples

```
linear_search([4, 2, 7, 2], 2) -> 1
linear_search([4, 2, 7], 9)    -> -1
```

## How to run

Write your code in `solution.py`. Tests call `linear_search(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/11_beginner_algorithms/01_linear_search` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Linear search"* (or type `hint`).

## Real world

When data isn't sorted or indexed, this is what a database 'full scan' does.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

How would you find something in an unsorted pile by hand?

</details>

<details><summary>Hint 2 · Concept</summary>

Check every position in order; `enumerate` gives you index and value together.

</details>

<details><summary>Hint 3 · Plan</summary>

Loop with enumerate; return the index as soon as the value equals target; after the loop return -1.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
for i, x in enumerate(items):
    if ___:
        return i
return ___
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
