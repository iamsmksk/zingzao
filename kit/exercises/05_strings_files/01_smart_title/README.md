# Smart title case

**Topic:** split, join, string methods

## Task

Write `smart_title(text)` that capitalizes every word, except the small words `a, an, the, of, and, in, on` which stay lowercase, unless the small word is the **first** word. Words are separated by single spaces.

## Examples

```
smart_title("the lord of the rings") -> "The Lord of the Rings"
smart_title("a TALE in time")       -> "A Tale in Time"
```

## How to run

Write your code in `solution.py`. Tests call `smart_title(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/05_strings_files/01_smart_title` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Smart title case"* (or type `hint`).

## Real world

Publishing sites and CMSs format headlines with rules like these.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

How do you turn a sentence into a list of words, and back?

</details>

<details><summary>Hint 2 · Concept</summary>

`split()` and `' '.join(...)`. `word.capitalize()` makes 'tALE' -> 'Tale'.

</details>

<details><summary>Hint 3 · Plan</summary>

Split; for each word with its index: lowercase it; capitalize it unless it's a small word and not the first; join.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
small = {"a", "an", ...}
words = text.split()
for i, w in enumerate(words):
    w = w.lower()
    words[i] = w if (___ and i > 0) else w.capitalize()
return " ".join(words)
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
