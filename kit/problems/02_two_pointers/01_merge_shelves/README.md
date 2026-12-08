# Merge two sorted shelves

**Pattern:** Two pointers · **Difficulty:** Easy

## Task

Two shelves of books are each sorted by ID: lists `a` and `b`. Return one sorted list with all IDs from both. Don't use `sorted()`; walk both lists with two pointers.

## Examples

```
merge_shelves([1, 4, 9], [2, 3, 10]) -> [1, 2, 3, 4, 9, 10]
merge_shelves([], [5])               -> [5]
```

## How to run

Write your code in `solution.py`. Tests call `merge_shelves(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/02_two_pointers/01_merge_shelves` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Merge two sorted shelves"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Which two books could possibly be the smallest one left?

</details>

<details><summary>Hint 2 · Concept</summary>

Keep index i into a and j into b. Take the smaller front item each time.

</details>

<details><summary>Hint 3 · Plan</summary>

While both have items: append the smaller front and move that pointer. Then append what's left of either list.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
i = j = 0
out = []
while i < len(a) and j < len(b):
    if a[i] <= b[j]:
        out.append(a[i]); i += 1
    else:
        ___
out += a[i:] + ___
return out
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n + m) time, O(n + m) space

</details>
