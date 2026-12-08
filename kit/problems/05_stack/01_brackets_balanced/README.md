# Balanced brackets

**Pattern:** Stack · **Difficulty:** Easy

## Task

Return `True` if every bracket in `code` — `()`, `[]`, `{}` — is closed by the matching kind in the right order. Other characters are ignored.

## Examples

```
brackets_balanced("f(a[1]) { }") -> True
brackets_balanced("(]")           -> False
brackets_balanced("((")           -> False
```

## How to run

Write your code in `solution.py`. Tests call `brackets_balanced(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/05_stack/01_brackets_balanced` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Balanced brackets"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

When you see a closing bracket, which opening bracket must it match?

</details>

<details><summary>Hint 2 · Concept</summary>

The most recent unmatched opener: that's a stack (last in, first out).

</details>

<details><summary>Hint 3 · Plan</summary>

Push openers; on a closer, the stack must be non-empty and its top must be the matching opener (pop it). At the end the stack must be empty.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
pairs = {")": "(", "]": "[", "}": "{"}
stack = []
for ch in code:
    if ch in "([{":
        stack.append(ch)
    elif ch in pairs:
        if not stack or ___:
            return False
        stack.pop()
return ___
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

O(n) time, O(n) space

</details>
