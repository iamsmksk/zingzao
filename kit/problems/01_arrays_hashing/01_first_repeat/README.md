# First repeat

**Pattern:** Arrays & hashing · **Difficulty:** Easy

## Task

Ticket numbers arrive one by one in the list `tickets`. Return the first ticket number that shows up **a second time** (the one whose second appearance comes earliest). Return `None` if no ticket repeats.

## Examples

```
first_repeat([5, 3, 8, 3, 5]) -> 3
first_repeat([1, 2, 3])       -> None
```

## How to run

Write your code in `solution.py`. Tests call `first_repeat(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/01_arrays_hashing/01_first_repeat` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on First repeat"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

As you read the list left to right, what do you need to remember?

</details>

<details><summary>Hint 2 · Concept</summary>

A set gives O(1) 'have I seen this before?' checks.

</details>

<details><summary>Hint 3 · Plan</summary>

Walk the list; if the value is already in the set return it; otherwise add it. Return None at the end.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
seen = set()
for t in tickets:
    if ___:
        return t
    seen.add(t)
return None
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n) time, O(n) space

</details>
