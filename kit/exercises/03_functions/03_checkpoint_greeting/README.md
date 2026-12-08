# Checkpoint: greeting with defaults

**Topic:** default and keyword arguments (stage 3 checkpoint)

## Task

Write `greeting(name, time_of_day="morning", excited=False)` that returns `"Good <time_of_day>, <name>."`.
If `excited` is True, end with `!` instead of `.`.

## Examples

```
greeting("Ada")                        -> "Good morning, Ada."
greeting("Ada", "evening")             -> "Good evening, Ada."
greeting("Ada", excited=True)          -> "Good morning, Ada!"
```

## How to run

Write your code in `solution.py`. Tests call `greeting(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/03_functions/03_checkpoint_greeting` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Checkpoint: greeting with defaults"* (or type `hint`).

## Real world

Library functions use defaults so simple calls stay simple, e.g. print(sep=' ', end='\n').

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What does a default value in a function definition do when the caller leaves that argument out?

</details>

<details><summary>Hint 2 · Concept</summary>

Choose the ending character first ('!' or '.') based on excited.

</details>

<details><summary>Hint 3 · Plan</summary>

end = '!' if excited else '.', then return an f-string using time_of_day, name and end.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
end = ___ if excited else ___
return f"Good {time_of_day}, {name}{end}"
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
