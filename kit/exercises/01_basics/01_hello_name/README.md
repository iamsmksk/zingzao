# Hello, name

**Topic:** print, input, variables

## Task

Write a program that reads a person's name from input and prints a greeting:
`Hello, <name>!`

This is a *standard input/output* exercise: use `input()` and `print()`.

## Examples

Input:
```
Ada
```
Output:
```
Hello, Ada!
```

## How to run

Write your code in `solution.py`. Reads from standard input and prints to standard output.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/01_basics/01_hello_name` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Hello, name"* (or type `hint`).

## Real world

Every command-line tool reads input and prints output exactly like this.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Which built-in function reads a line that the user types?

</details>

<details><summary>Hint 2 · Concept</summary>

`input()` gives you a string. You can store it in a variable.

</details>

<details><summary>Hint 3 · Plan</summary>

Read the name into a variable, then print the greeting made from three parts: 'Hello, ', the name, and '!'.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
name = input()
print(___)  # an f-string like f"...{name}..." works well
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
