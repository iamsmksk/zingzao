# Days until a higher price

**Pattern:** Stack (monotonic) · **Difficulty:** Medium

## Task

`prices[i]` is a stock price on day i. For each day, return how many days you'd wait for a **strictly higher** price, or 0 if it never comes. Aim for O(n).

## Examples

```
days_until_higher([5, 3, 4, 6, 2]) -> [3, 1, 1, 0, 0]
```

## How to run

Write your code in `solution.py`. Tests call `days_until_higher(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/05_stack/02_days_until_higher` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Days until a higher price"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

For a day, does the answer depend on days before it or after it? Could you resolve several earlier days at once?

</details>

<details><summary>Hint 2 · Concept</summary>

Keep a stack of day indexes still waiting for a higher price; their prices are decreasing from bottom to top.

</details>

<details><summary>Hint 3 · Plan</summary>

For each day i: while the stack top's price < prices[i], pop it and set its answer to i - top. Then push i.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
ans = [0] * len(prices)
stack = []
for i, p in enumerate(prices):
    while stack and prices[stack[-1]] < p:
        j = stack.pop()
        ans[j] = ___
    stack.append(i)
return ans
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n) time, O(n) space

</details>
