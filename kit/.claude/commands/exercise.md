---
description: Set the next exercise (or a named one) and coach through it
argument-hint: "[exercise folder]"
---
Set an exercise. Target: $ARGUMENTS (if empty, the next unsolved exercise in the
current stage, from `progress/progress-log.md` and `exercises/`).

1. Tell them the folder and ask them to read its `README.md`.
2. Ask them to restate the task in their own words and give one example input
   and output before they code.
3. Tell them how to run tests: `python3 tools/run_tests.py <folder>`, the VS
   Code task "Tutor: run tests for this folder" (Ctrl+Shift+B with
   `solution.py` open), or the practice page.
4. Set "Current item" in `progress/progress-log.md`. Then wait. Coach with the
   hint ladder, never the answer.
