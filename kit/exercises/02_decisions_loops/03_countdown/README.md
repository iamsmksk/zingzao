# Countdown

**Topic:** for loops, range

## Task

Read an integer `n` from input. Print the numbers from `n` down to `1`, one per line, then print `Liftoff!`.
If `n` is 0 or less, print only `Liftoff!`.

## Examples

Input:
```
3
```
Output:
```
3
2
1
Liftoff!
```

## How to run

Write your code in `solution.py`. Reads from standard input and prints to standard output.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/02_decisions_loops/03_countdown` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Countdown"* (or type `hint`).

## Real world

Retry loops and progress counters in real programs use the same range tricks.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

How do you turn the text from `input()` into a number?

</details>

<details><summary>Hint 2 · Concept</summary>

`range` can count backwards if you give it a negative step.

</details>

<details><summary>Hint 3 · Plan</summary>

Convert input with int(). Loop from n down to 1 (range(n, 0, -1)), print each, then print Liftoff!.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
n = int(input())
for i in range(___, ___, -1):
    print(i)
print("Liftoff!")
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
