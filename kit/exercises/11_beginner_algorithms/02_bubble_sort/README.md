# Bubble sort

**Topic:** sorting by swapping, O(n^2)

## Task

Write `bubble_sort(nums)` that returns a **new** sorted list (ascending) using bubble sort. Don't use `sorted()` or `.sort()`, and don't change the input list.
Use the visualizer to watch the list change step by step.

## Examples

```
bubble_sort([5, 1, 4, 2]) -> [1, 2, 4, 5]
bubble_sort([])           -> []
```

## How to run

Write your code in `solution.py`. Tests call `bubble_sort(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/11_beginner_algorithms/02_bubble_sort` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Bubble sort"* (or type `hint`).

## Real world

Nobody ships bubble sort, but it's the clearest way to see what 'O(n^2)' feels like.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

If you compare neighbours and swap them when they're in the wrong order, where does the biggest number end up after one pass?

</details>

<details><summary>Hint 2 · Concept</summary>

Repeat passes; each pass pushes the largest remaining value to the end. Copy the list first.

</details>

<details><summary>Hint 3 · Plan</summary>

a = nums[:]; outer loop n times; inner loop over j from 0 to n-2-i; swap a[j], a[j+1] if a[j] > a[j+1].

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
a = list(nums)
n = len(a)
for i in range(n):
    for j in range(___):
        if a[j] > a[j + 1]:
            a[j], a[j + 1] = ___
return a
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
