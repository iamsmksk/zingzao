# Checkpoint: second largest

**Topic:** one-pass tracking (stage 11 checkpoint)

## Task

Write `second_largest(nums)` that returns the second largest **distinct** value, or `None` if there isn't one. Try to do it in one pass without sorting, and tell the tutor its Big-O.

## Examples

```
second_largest([4, 9, 2, 9]) -> 4
second_largest([7, 7])       -> None
second_largest([])           -> None
```

## How to run

Write your code in `solution.py`. Tests call `second_largest(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/11_beginner_algorithms/04_checkpoint_second_largest` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Checkpoint: second largest"* (or type `hint`).

## Real world

Tracking 'best so far' in one pass is how streaming systems handle data too big to store.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

If you only remember the largest so far, what else do you need to remember?

</details>

<details><summary>Hint 2 · Concept</summary>

Track two variables: first and second. Think about what happens when you see a new biggest value.

</details>

<details><summary>Hint 3 · Plan</summary>

For each x: if x > first: second = first, first = x; elif first > x > second: second = x. Start both as None and handle that.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
first = second = None
for x in nums:
    if first is None or x > first:
        second, first = ___, x
    elif x != first and (second is None or ___):
        second = x
return second
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
