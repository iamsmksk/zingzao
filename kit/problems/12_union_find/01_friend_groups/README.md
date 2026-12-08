# Friend groups

**Pattern:** Union-find · **Difficulty:** Medium

## Task

There are `n` people (0..n-1). Each pair in `friendships` means those two are friends; friends of friends are in the same group. Return the number of separate groups.

## Examples

```
friend_groups(5, [[0, 1], [1, 2], [3, 4]]) -> 2
friend_groups(3, [])                       -> 3
```

## How to run

Write your code in `solution.py`. Tests call `friend_groups(...)` and check the return value.

- Terminal (from the kit folder): `python3 tools/run_tests.py problems/12_union_find/01_friend_groups` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Friend groups"* (or type `hint`).

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

Every time two people from different groups become friends, what happens to the number of groups?

</details>

<details><summary>Hint 2 · Concept</summary>

Union-find: each person points to a parent; the root names the group. Joining two roots reduces the count by one.

</details>

<details><summary>Hint 3 · Plan</summary>

parent = list(range(n)); find(x) follows parents to the root (with path compression); for each pair, if roots differ, link them and count -= 1.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
parent = list(range(n))
def find(x):
    while parent[x] != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x
groups = n
for a, b in friendships:
    ra, rb = find(a), find(b)
    if ___:
        parent[ra] = rb
        groups -= 1
return groups
```

</details>

## When you pass

Explain your approach and its Big-O time and space to the tutor before looking at this:

<details><summary>Target complexity</summary>

about O((n + e) * alpha(n)) time, O(n) space

</details>
