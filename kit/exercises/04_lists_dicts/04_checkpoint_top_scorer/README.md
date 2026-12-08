# Checkpoint: top scorer

**Topic:** dicts + lists (stage 4 checkpoint)

## Task

Write `top_scorer(scores)` where `scores` maps a player's name to a list of their game scores. Return the name with the highest **average**. If two players tie, return the name that comes first alphabetically. If `scores` is empty, return `None`. Players with an empty list have average 0.

## Examples

```
top_scorer({"ana": [10, 20], "bo": [15, 16]}) -> "bo"
top_scorer({"zed": [5], "amy": [5]})        -> "amy"
top_scorer({})                                -> None
```

## How to run

Write your code in `solution.py`. Tests call `top_scorer(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/04_lists_dicts/04_checkpoint_top_scorer` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Checkpoint: top scorer"* (or type `hint`).

## Real world

Leaderboards need clear tie-breaking rules, or users see them flicker.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

How do you compute one player's average? What about an empty list?

</details>

<details><summary>Hint 2 · Concept</summary>

Track the best name and best average while you loop; think about how ties should update (or not).

</details>

<details><summary>Hint 3 · Plan</summary>

Loop over names in sorted order; compute average; replace the best only when the new average is strictly greater.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
best, best_avg = None, None
for name in sorted(scores):
    s = scores[name]
    avg = sum(s) / len(s) if s else 0
    if best is None or ___:
        best, best_avg = name, avg
return best
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
