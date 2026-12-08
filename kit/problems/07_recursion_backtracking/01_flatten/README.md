# Flatten nested lists

**Pattern:** Recursion · **Difficulty:** Easy

## Task

`nested` is a list whose items are numbers or more lists (any depth). Return a flat list of all the numbers in order. Write it recursively and watch the call stack in the visualizer.

## Examples

```
flatten([1, [2, [3, 4]], 5]) -> [1, 2, 3, 4, 5]
flatten([[], [[]]])          -> []
```

## How to run

Write your code in `solution.py`. Tests call `flatten(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/07_recursion_backtracking/01_flatten` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Flatten nested lists"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

If an item is itself a list, what smaller problem do you need to solve for it?

</details>

<details><summary>Hint 2 · Concept</summary>

Base case: a number goes straight into the output. Recursive case: flatten the inner list and add its result.

</details>

<details><summary>Hint 3 · Plan</summary>

Loop over items; if isinstance(item, list), extend the result with flatten(item); otherwise append item.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
out = []
for item in nested:
    if isinstance(item, list):
        out.extend(___)
    else:
        out.append(item)
return out
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(total items) time, O(depth) call stack

</details>
