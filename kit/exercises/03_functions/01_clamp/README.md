# Clamp

**Topic:** parameters and return

## Task

Write `clamp(value, low, high)` that returns `value` limited to the range `[low, high]`.

## Examples

```
clamp(5, 0, 10)  -> 5
clamp(-3, 0, 10) -> 0
clamp(42, 0, 10) -> 10
```

## How to run

Write your code in `solution.py`. Tests call `clamp(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/03_functions/01_clamp` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Clamp"* (or type `hint`).

## Real world

Games clamp health and positions; UIs clamp scroll offsets and volume sliders.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What should happen when value is below low? Above high?

</details>

<details><summary>Hint 2 · Concept</summary>

There are three cases; each can be one `if` with a `return`.

</details>

<details><summary>Hint 3 · Plan</summary>

If value < low return low; if value > high return high; otherwise return value.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
if value < low:
    return ___
if ___:
    return high
return value
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
