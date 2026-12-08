# Longest playlist with few genres

**Pattern:** Sliding window · **Difficulty:** Medium

## Task

`genres` lists the genre of each song in a playlist, in order. Find the longest run of **consecutive** songs that uses at most `k` different genres. Return its length.

## Examples

```
longest_playlist(["pop", "rock", "pop", "jazz", "jazz"], 2) -> 3
longest_playlist(["a", "b", "c"], 0)                      -> 0
```

## How to run

Write your code in `solution.py`. Tests call `longest_playlist(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/03_sliding_window/02_longest_playlist` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Longest playlist with few genres"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Imagine a window you can stretch on the right and shrink on the left. When is it 'too big'?

</details>

<details><summary>Hint 2 · Concept</summary>

Keep a dict of genre -> count inside the window. Too many keys means shrink from the left.

</details>

<details><summary>Hint 3 · Plan</summary>

For each right index: add genre; while len(counts) > k: remove the left genre (delete key at 0) and move left; record right-left+1.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
counts = {}
left = best = 0
for right, g in enumerate(genres):
    counts[g] = counts.get(g, 0) + 1
    while len(counts) > k:
        ___
    best = max(best, right - left + 1)
return best
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n) time, O(k) space

</details>
