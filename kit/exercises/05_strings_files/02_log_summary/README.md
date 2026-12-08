# Log file summary

**Topic:** reading files

## Task

Write `log_summary(path)` that reads a text file where each non-empty line looks like `LEVEL message`, e.g. `ERROR disk full`. Return a dict mapping each LEVEL to how many lines have it. Skip blank lines.

A sample file `sample.log` is in this folder; open it to see the format.

## Examples

```
log_summary("sample.log") -> {"INFO": 3, "WARN": 1, "ERROR": 2}
```

## How to run

Write your code in `solution.py`. Tests call `log_summary(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/05_strings_files/02_log_summary` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Log file summary"* (or type `hint`).

## Real world

Ops engineers summarize logs exactly like this when something breaks at 3 a.m.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

How do you open a file and loop over its lines in Python?

</details>

<details><summary>Hint 2 · Concept</summary>

`with open(path) as f:` then `for line in f:`. `line.split()` breaks a line into words.

</details>

<details><summary>Hint 3 · Plan</summary>

For each line: strip it; skip if empty; the level is the first word; count it in a dict.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
counts = {}
with open(path) as f:
    for line in f:
        line = line.strip()
        if not line:
            continue
        level = ___
        counts[level] = ___
return counts
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
