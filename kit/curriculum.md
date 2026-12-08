# Curriculum (Python)

Each stage: short lessons (`/lesson`), exercises in `exercises/<stage>/`, and a
**checkpoint** (the exercise marked "Checkpoint"). Pass the checkpoint alone
(hints 1-2 at most) to move on. The tutor records it in
`progress/progress-log.md`.

## Part 1: Foundations

| Stage | Topics | Folder | Checkpoint |
|---|---|---|---|
| 1 Basics | print, variables, input, numbers, maths, f-strings | `exercises/01_basics` | 03 format_minutes |
| 2 Decisions and loops | if/elif/else, comparisons, while, for, range, nested loops | `exercises/02_decisions_loops` | 04 number triangle |
| 3 Functions | def, parameters, return, defaults, keyword args, scope | `exercises/03_functions` | 03 greeting |
| 4 Lists and dictionaries | lists, indexing, slicing, append, dicts, get/setdefault, loops over items | `exercises/04_lists_dicts` | 04 top scorer |
| 5 Strings and files | string methods, split/join, open/with, reading lines | `exercises/05_strings_files` | 03 sentence palindrome |
| 6 Errors and debugging | tracebacks, try/except, raise, debugging with the visualizer and VS Code debugger | `exercises/06_errors_debugging` | 02 fix the average |
| 7 Modules and testing | import, standard library, writing unittest tests | `exercises/07_modules_testing` | 02 most common letter |
| 8 Classes | class, __init__, self, methods, simple design | `exercises/08_classes` | 02 Stack |
| 9 Git | init, add, commit, log, branch, restore, (push) | `exercises/09_git` | 01 first repo (manual) |
| 10 Small projects | to-do list, expense tracker; stretch: menus, JSON/CSV files | `exercises/10_projects` | 02 expense tracker |
| 11 Beginner algorithms | linear/binary search, bubble sort, Big-O intuition | `exercises/11_beginner_algorithms` | 04 second largest |

## Part 2: Intermediate Python (taught in lessons, practised in the bank)

- Comprehensions, generators, lambdas, `sorted(key=...)`
- Error handling patterns, modules and packages
- Standard library: `collections` (Counter, defaultdict, deque), `heapq`, `itertools`, `bisect`, `functools.lru_cache`
- Testing and debugging habits: write edge cases first, read tracebacks bottom-up, print/visualize state

## Part 3: Data structures and algorithm patterns (`problems/`)

Pattern ladder (one pattern at a time, Easy → Medium → Hard, see `problems/index.md`):

1. Arrays & hashing
2. Two pointers
3. Sliding window
4. Prefix sums
5. Stack (and monotonic stack)
6. Binary search (and binary search on the answer)
7. Recursion and backtracking
8. BFS / DFS (grids and graphs)
9. Dynamic programming (1D, unbounded, 2D)
10. Greedy and intervals
11. Heap
12. Union-find
13. Topological sort
14. Strings / standard input-output (HackerRank style)

Still to add to the bank (good next steps): linked lists, trees, tries,
segment trees, graph shortest paths with weights.

## Core skills, every problem

- Restate the problem and list edge cases before coding.
- Brute force first, then improve; say the Big-O of both.
- Explain the approach out loud, interview style.
- After an honest attempt, read a reference/editorial, then **rewrite from memory**.
- Add a template to `progress/templates/` after a pattern's first solve.

## Habits from competitive programming training

- **Pattern ladders**: drill one pattern until it feels automatic.
- **Weekly timed contest**: `/mock` on 2-3 problems, 60-90 minutes.
- **Upsolving**: everything you missed goes into `progress/review-queue.md`.
- **Template library**: `progress/templates/`.
- **Rewrite from memory** during `/review`.

## Real engineering alongside

Every few stages, build something small and real (a CLI tool, a script that
cleans your downloads folder, a small web API) so algorithm practice and
practical skills grow together.
