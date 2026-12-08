# Leap year + your own tests

**Topic:** unittest, writing tests

## Task

1. Write `is_leap(year)`: a year is a leap year if it is divisible by 4, except years divisible by 100, unless they are also divisible by 400.
2. Then write **your own** tests in a new file `test_mine.py` in this folder using `unittest`, with at least 4 cases (include 1900 and 2000). Run them with `python3 -m unittest test_mine.py` from this folder.

The tutor runner checks `is_leap`; the tutor will review your test file.

## Examples

```
is_leap(2024) -> True
is_leap(1900) -> False
is_leap(2000) -> True
is_leap(2023) -> False
```

## How to run

Write your code in `solution.py`. Tests call `is_leap(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/07_modules_testing/01_leap_year_with_tests` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Leap year + your own tests"* (or type `hint`).

## Real world

Professional code ships with tests so changes don't silently break things.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Write the three rules as three separate questions about the year. Which one should you check first?

</details>

<details><summary>Hint 2 · Concept</summary>

Check divisible-by-400 first, then by-100, then by-4.

</details>

<details><summary>Hint 3 · Plan</summary>

if year % 400 == 0: True; elif year % 100 == 0: False; else: year % 4 == 0. For tests: class TestLeap(unittest.TestCase) with self.assertTrue / assertFalse.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
import unittest
from solution import is_leap

class TestLeap(unittest.TestCase):
    def test_2000(self):
        self.assert___(is_leap(2000))
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
