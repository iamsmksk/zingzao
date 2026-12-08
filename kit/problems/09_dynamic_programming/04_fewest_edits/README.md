# Fewest edits between words

**Pattern:** Dynamic programming (2D) · **Difficulty:** Hard

## Task

Return the fewest single-character edits (insert a character, delete a character, or replace a character) to turn word `a` into word `b`. Use the DP table visual: rows are prefixes of `a`, columns prefixes of `b`.

## Examples

```
fewest_edits("cat", "cut")    -> 1
fewest_edits("plan", "planet") -> 2
fewest_edits("", "abc")      -> 3
```

## How to run

Write your code in `solution.py`. Tests call `fewest_edits(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/09_dynamic_programming/04_fewest_edits` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Fewest edits between words"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

If the last letters of a and b are the same, what can you say about the answer?

</details>

<details><summary>Hint 2 · Concept</summary>

Let d[i][j] = edits to turn a[:i] into b[:j]. The first row and column are easy.

</details>

<details><summary>Hint 3 · Plan</summary>

If a[i-1] == b[j-1], d[i][j] = d[i-1][j-1]; else 1 + min(delete d[i-1][j], insert d[i][j-1], replace d[i-1][j-1]).

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
d = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
for i in range(len(a) + 1):
    d[i][0] = i
for j in range(len(b) + 1):
    d[0][j] = j
for i in range(1, len(a) + 1):
    for j in range(1, len(b) + 1):
        ___
return d[-1][-1]
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(len(a) * len(b)) time and space

</details>
