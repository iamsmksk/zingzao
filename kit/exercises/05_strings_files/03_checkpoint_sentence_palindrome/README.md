# Checkpoint: sentence palindrome

**Topic:** string cleaning (stage 5 checkpoint)

## Task

Write `is_sentence_palindrome(text)` that returns True if the text reads the same backwards when you ignore case and everything that is not a letter or digit.

## Examples

```
is_sentence_palindrome("Was it a car or a cat I saw?") -> True
is_sentence_palindrome("Python")                      -> False
is_sentence_palindrome("")                            -> True
```

## How to run

Write your code in `solution.py`. Tests call `is_sentence_palindrome(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/05_strings_files/03_checkpoint_sentence_palindrome` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Checkpoint: sentence palindrome"* (or type `hint`).

## Real world

Data cleaning (normalizing case and punctuation) is step one of almost every text feature.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What two steps would you do by hand: clean, then compare?

</details>

<details><summary>Hint 2 · Concept</summary>

`ch.isalnum()` tells you if a character is a letter or digit. `s[::-1]` reverses a string.

</details>

<details><summary>Hint 3 · Plan</summary>

Build a cleaned lowercase string of only letters/digits, then compare it with its reverse.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
clean = "".join(ch.lower() for ch in text if ___)
return clean == ___
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
