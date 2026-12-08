---
name: hint
description: Give the learner the next hint on the hint ladder for their current exercise or problem. Use whenever the learner says they are stuck, confused, lost, "don't know where to start", asks for a hint or help with an exercise/problem, or asks for the answer.
---

# Hint (one rung at a time)

1. Work out which item they're on: the folder they name, the open file, or
   "Current item" in `progress/progress-log.md`. Read that item's `README.md`
   and their `solution.py`. If they have run tests, run
   `python3 tools/run_tests.py <folder>` to see what fails.
2. Check `progress/notes/<item-id>.md` for which rung they already reached.
   Default to rung 1 if none.
3. Give **only the next rung** of the ladder in AGENTS.md
   (Nudge → Concept → Plan → Skeleton → Solution). Say "Hint N of 5".
   - Base it on *their* code: point at the line or idea that's off.
   - End with a question they can answer or try.
4. Rung 5 (full solution) only if they explicitly ask for the solution. Ask
   once: "Want one more hint first, or the full solution?"
5. Update `progress/notes/<item-id>.md` with the rung reached and what they
   were stuck on. If rung 4 or 5 was used, add the item to
   `progress/review-queue.md` (next review = tomorrow, interval 1).
