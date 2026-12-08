# Checkpoint: most common letter

**Topic:** importing from the standard library (stage 7 checkpoint)

## Task

Write `most_common_letter(text)` that returns the most common **letter** (lowercase) in the text, ignoring case and non-letters. Ties go to the letter earliest in the alphabet. Return `None` if there are no letters.
Try using `collections.Counter`.

## Examples

```
most_common_letter("Hello World") -> "l"
most_common_letter("ab ba")       -> "a"
most_common_letter("123!")        -> None
```

## How to run

Write your code in `solution.py`. Tests call `most_common_letter(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/07_modules_testing/02_checkpoint_most_common_letter` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Checkpoint: most common letter"* (or type `hint`).

## Real world

Knowing the standard library saves you writing (and debugging) code that already exists.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What tool from `collections` counts things for you?

</details>

<details><summary>Hint 2 · Concept</summary>

`Counter(iterable)` returns counts. You still need a tie-break rule.

</details>

<details><summary>Hint 3 · Plan</summary>

Count lowercase letters only; if empty return None; choose the letter with max count, breaking ties by the smaller letter.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
from collections import Counter
c = Counter(ch.lower() for ch in text if ch.isalpha())
if not c:
    return None
return min(c, key=lambda ch: (___, ch))
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
