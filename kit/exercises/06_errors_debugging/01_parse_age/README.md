# Parse an age

**Topic:** exceptions: raise and try/except

## Task

Write `parse_age(text)` that converts text like `" 42 "` to the integer `42`.
Raise `ValueError` if the text is not a whole number, or if the age is below 0 or above 150.

## Examples

```
parse_age("42")   -> 42
parse_age(" 7 ")  -> 7
parse_age("abc")  -> raises ValueError
parse_age("-1")   -> raises ValueError
```

## How to run

Write your code in `solution.py`. Tests call `parse_age(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/06_errors_debugging/01_parse_age` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Parse an age"* (or type `hint`).

## Real world

Validating user input and raising clear errors is how web forms and APIs protect themselves.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What does `int("abc")` do? Try it in the terminal.

</details>

<details><summary>Hint 2 · Concept</summary>

`int()` already raises ValueError for bad text. You only need to add the range check.

</details>

<details><summary>Hint 3 · Plan</summary>

Strip and convert with int(); then if the number is out of range, `raise ValueError(...)`; otherwise return it.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
age = int(text.strip())
if ___:
    raise ValueError("age out of range")
return age
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
