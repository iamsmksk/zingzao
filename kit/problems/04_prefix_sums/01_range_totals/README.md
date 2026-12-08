# Range totals

**Pattern:** Prefix sums · **Difficulty:** Easy

## Task

Given `nums` and a list of `queries`, each `[left, right]` (inclusive indexes), return a list with the sum of `nums[left..right]` for each query. Make each query O(1) after an O(n) setup.

## Examples

```
range_totals([3, 1, 4, 1, 5], [[0, 2], [1, 3], [4, 4]]) -> [8, 6, 5]
```

## How to run

Write your code in `solution.py`. Tests call `range_totals(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/04_prefix_sums/01_range_totals` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Range totals"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

If you knew the total of the first r+1 numbers and of the first l numbers, how would you get the middle part?

</details>

<details><summary>Hint 2 · Concept</summary>

Build prefix[i] = sum of nums[:i], with prefix[0] = 0.

</details>

<details><summary>Hint 3 · Plan</summary>

prefix has n+1 entries; answer for [l, r] is prefix[r+1] - prefix[l].

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
prefix = [0]
for x in nums:
    prefix.append(prefix[-1] + x)
return [prefix[___] - prefix[___] for l, r in queries]
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n + q) time, O(n) space

</details>
