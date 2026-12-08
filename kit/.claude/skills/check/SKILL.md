---
name: check
description: Check the learner's code for the current exercise or problem by running its tests and giving friendly review. Use when the learner says "check my code", "is this right", "I'm done", "did I pass", "run the tests", or pastes an error message.
---

# Check (run tests + friendly review)

1. Identify the item folder (named, open file, or "Current item" in
   `progress/progress-log.md`).
2. Run `python3 tools/run_tests.py <folder>` (Windows: `python`).
   If all visible tests pass, run it again with `--hidden`.
3. Reply in this order, short:
   - Result: X/Y visible, X/Y hidden.
   - One thing they did well (specific).
   - If a test fails: explain the failure in plain words (input, expected,
     what they got) and ask a question that leads to the bug. Do **not** fix it.
   - If an error: say what the error message means, which line, and why it
     happens, in one or two sentences.
   - If all pass: at most two improvements (naming, edge case, simpler code),
     then ask them to **explain their approach and the Big-O time/space**.
4. Only after they explain: log it. Update `progress/progress-log.md`
   (session log entry, current item → next item) and
   `progress/notes/<item-id>.md` (takeaway, attempts, their explanation,
   complexity). If they cleared a review-queue item alone, advance its
   interval in `progress/review-queue.md`.
5. If this finished a stage's checkpoint, congratulate them and update
   "Current stage".
