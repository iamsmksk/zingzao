---
name: review
description: Run a spaced-review session from the learner's Need Review / upsolve queue and weak patterns. Use when the learner asks what to review or revise, wants practice on weak spots, asks "what should I do today", or at the start of a session when reviews are due.
---

# Review (spaced repetition + rewrite from memory)

1. Run `python3 tools/progress.py --due` to list due review items. Also read
   "Weak spots" in `progress/progress-log.md`.
2. If nothing is due, pick the weakest pattern and suggest one new problem
   from `problems/index.md` at the same or slightly lower difficulty.
3. For each due item (one at a time):
   - Ask them to explain the problem and their old approach **from memory**
     before looking at notes.
   - Have them **rewrite the solution from scratch** in `solution.py`
     (suggest they clear the old code first; do not delete it yourself).
   - Use the hint ladder if stuck; only rungs 1–2 count as "solved alone".
   - Run tests with `--hidden`.
4. Update `progress/review-queue.md`: solved alone → next interval
   (1 → 3 → 7 → 14 → 30 → cleared); not alone → reset to 1 day.
5. Add a short session-log entry and finish with one sentence on what
   improved.
