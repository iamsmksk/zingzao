# Project: to-do list

**Topic:** putting it together: classes, lists, dicts

## Task

Write a class `TodoList`:
- `add(title)` adds a task and returns its id (ids start at 1 and go up by 1)
- `complete(task_id)` marks it done; returns `True`, or `False` if no such task
- `remove(task_id)` deletes it; returns `True` or `False`
- `pending()` returns the titles of tasks not done, in the order they were added
- `done_count()` returns how many tasks are done (removed tasks don't count)

**Stretch (not tested):** add a small menu with `input()` so you can use it from the terminal, and save tasks to a JSON file.

## Examples

```
t = TodoList()
t.add("buy milk")  -> 1
t.add("call mum")  -> 2
t.complete(1)      -> True
t.pending()        -> ["call mum"]
```

## How to run

Write your code in `solution.py`. Tests call your class methods in order.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/10_projects/01_todo_list` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Project: to-do list"* (or type `hint`).

## Real world

Every CRUD app (create, read, update, delete) is this shape with a database behind it.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What does each task need to remember? How will you find a task by its id quickly?

</details>

<details><summary>Hint 2 · Concept</summary>

A dict from id -> task info works well; keep a counter for the next id.

</details>

<details><summary>Hint 3 · Plan</summary>

Store {id: {'title': ..., 'done': False}}; add increments the counter; pending loops over values in order.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
self.tasks = {}
self.next_id = 1
...
def pending(self):
    return [t["title"] for t in self.tasks.values() if ___]
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
