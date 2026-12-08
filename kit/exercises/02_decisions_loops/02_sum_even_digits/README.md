# Sum of even digits

**Topic:** while loops, % and //

## Task

Write `sum_even_digits(n)` that returns the sum of the even digits of a non-negative integer `n`.

## Examples

```
sum_even_digits(2468) -> 20
sum_even_digits(1357) -> 0
sum_even_digits(102)  -> 2
```

## How to run

Write your code in `solution.py`. Tests call `sum_even_digits(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/02_decisions_loops/02_sum_even_digits` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Sum of even digits"* (or type `hint`).

## Real world

Checksums on card numbers and barcodes walk through digits exactly like this.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

How can you get the last digit of a number using arithmetic?

</details>

<details><summary>Hint 2 · Concept</summary>

`n % 10` is the last digit and `n // 10` removes it. Repeat in a loop.

</details>

<details><summary>Hint 3 · Plan</summary>

Start a total at 0. While n > 0: take the last digit, add it if it's even, then drop it.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
total = 0
while n > 0:
    d = n % 10
    if ___:
        total += d
    n = ___
return total
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
