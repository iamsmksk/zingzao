# Run-length lines (stdin/stdout)

**Pattern:** Strings · **Difficulty:** Easy

## Task

**Standard input/output problem** (HackerRank style). The first line has an integer `t`. Each of the next `t` lines has a lowercase word. For each word, print its run-length code: each run of the same letter becomes the letter followed by the run length, but a run of length 1 is just the letter.

## Examples

Input:
```
2
aaabcc
xyz
```
Output:
```
a3bc2
xyz
```

## How to run

Write your code in `solution.py`. Reads from standard input and prints to standard output.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/14_strings_stdio/01_run_length_lines` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Run-length lines (stdin/stdout)"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

How do you read `t` and then loop `t` times over the input lines?

</details>

<details><summary>Hint 2 · Concept</summary>

Walk the word keeping the current letter and how many times in a row you've seen it.

</details>

<details><summary>Hint 3 · Plan</summary>

For each word: when the letter changes (or at the end), write the letter and the count if > 1. Print the result.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
t = int(input())
for _ in range(t):
    w = input().strip()
    out, i = [], 0
    while i < len(w):
        j = i
        while j < len(w) and w[j] == w[i]:
            j += 1
        ___
        i = j
    print("".join(out))
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(total length) time

</details>
