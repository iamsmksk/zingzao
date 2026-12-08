# Checkpoint: a Stack class

**Topic:** classes wrapping a list (stage 8 checkpoint)

## Task

Write a class `Stack` with methods `push(x)` (returns nothing), `pop()` (removes and returns the top item, or `None` if empty), `peek()` (returns the top item without removing it, or `None`), `is_empty()` and `size()`.

## Examples

```
s = Stack()
s.push(1); s.push(2)
s.peek()     -> 2
s.pop()      -> 2
s.size()     -> 1
s.is_empty() -> False
```

## How to run

Write your code in `solution.py`. Tests call your class methods in order.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/08_classes/02_checkpoint_stack` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Checkpoint: a Stack class"* (or type `hint`).

## Real world

The browser Back button and Undo in editors are stacks.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Which end of a Python list is cheap to add to and remove from?

</details>

<details><summary>Hint 2 · Concept</summary>

Keep a list in `self.items`; the end of the list is the top.

</details>

<details><summary>Hint 3 · Plan</summary>

push -> append; pop -> list.pop() if not empty else None; peek -> items[-1] if not empty; size -> len.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
def pop(self):
    if not self.items:
        return None
    return self.items.___()
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
