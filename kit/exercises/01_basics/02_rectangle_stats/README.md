# Rectangle stats

**Topic:** arithmetic, return values

## Task

Write `rectangle_stats(width, height)` that returns a list `[area, perimeter]`.

## Examples

```
rectangle_stats(3, 4)  ->  [12, 14]
rectangle_stats(5, 5)  ->  [25, 20]
```

## How to run

Write your code in `solution.py`. Tests call `rectangle_stats(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/01_basics/02_rectangle_stats` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Rectangle stats"* (or type `hint`).

## Real world

Layout engines (web pages, games) compute sizes like this thousands of times a second.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What is the formula for the area of a rectangle? And the perimeter (distance all the way round)?

</details>

<details><summary>Hint 2 · Concept</summary>

Area is width times height. Perimeter adds up all four sides.

</details>

<details><summary>Hint 3 · Plan</summary>

Compute the two numbers into two variables, then return them inside a list.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
area = ___
perimeter = 2 * (___ + ___)
return [area, perimeter]
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
