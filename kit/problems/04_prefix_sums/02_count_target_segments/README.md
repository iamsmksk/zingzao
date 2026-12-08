# Count segments with a target total

**Pattern:** Prefix sums · **Difficulty:** Medium

## Task

Return how many **contiguous** segments of `nums` add up to exactly `target`. Numbers can be negative, so a sliding window won't work. Aim for O(n).

## Examples

```
count_target_segments([1, 2, 1, 2], 3)  -> 3   ([1,2], [2,1], [1,2])
count_target_segments([1, -1, 0], 0)    -> 3
```

## How to run

Write your code in `solution.py`. Tests call `count_target_segments(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/04_prefix_sums/02_count_target_segments` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Count segments with a target total"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

A segment's sum is prefix[j] - prefix[i]. If that should equal target, what prefix are you looking for?

</details>

<details><summary>Hint 2 · Concept</summary>

While walking, count how often each prefix sum has appeared so far (a dict).

</details>

<details><summary>Hint 3 · Plan</summary>

seen = {0: 1}; running = 0; for x: running += x; add seen[running - target] to the answer; then seen[running] += 1.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
seen = {0: 1}
running = count = 0
for x in nums:
    running += x
    count += seen.get(___, 0)
    seen[running] = seen.get(running, 0) + 1
return count
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n) time, O(n) space

</details>
