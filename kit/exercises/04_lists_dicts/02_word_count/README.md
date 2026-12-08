# Word count

**Topic:** dictionaries

## Task

Write `word_count(words)` that takes a list of words and returns a dictionary mapping each word (lowercased) to how many times it appears.

## Examples

```
word_count(["Cat", "dog", "cat"]) -> {"cat": 2, "dog": 1}
word_count([])                    -> {}
```

## How to run

Write your code in `solution.py`. Tests call `word_count(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/04_lists_dicts/02_word_count` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Word count"* (or type `hint`).

## Real world

Search engines and analytics count things with hash maps (dicts) all the time.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What should happen the first time you see a word, and the second time?

</details>

<details><summary>Hint 2 · Concept</summary>

A dict can store word -> count. `d.get(key, 0)` gives 0 when the key is missing.

</details>

<details><summary>Hint 3 · Plan</summary>

Loop over words, lowercase each, and add 1 to its count in the dict.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
counts = {}
for w in words:
    w = w.lower()
    counts[w] = counts.get(___, 0) + 1
return counts
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
