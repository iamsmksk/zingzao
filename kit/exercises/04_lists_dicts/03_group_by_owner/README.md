# Group files by owner

**Topic:** dict of lists

## Task

Write `group_by_owner(files)` where `files` is a dict mapping file name -> owner name. Return a dict mapping owner -> **sorted** list of their file names.

## Examples

```
group_by_owner({"a.txt": "Ana", "b.py": "Raj", "c.md": "Ana"})
  -> {"Ana": ["a.txt", "c.md"], "Raj": ["b.py"]}
```

## How to run

Write your code in `solution.py`. Tests call `group_by_owner(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/04_lists_dicts/03_group_by_owner` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Group files by owner"* (or type `hint`).

## Real world

Grouping records by a field is what SQL's GROUP BY does.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Which thing becomes the key in the answer, and which becomes the value?

</details>

<details><summary>Hint 2 · Concept</summary>

The owner is the new key; its value is a list that you add files to.

</details>

<details><summary>Hint 3 · Plan</summary>

Loop over files.items(); create an empty list for a new owner; append the file; sort each list at the end.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
out = {}
for file, owner in files.items():
    out.setdefault(___, []).append(___)
for owner in out:
    out[owner].sort()
return out
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
