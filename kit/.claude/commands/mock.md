---
description: Timed mock interview on a problem from the bank
argument-hint: "[pattern or problem folder] [minutes]"
---
Run a mock interview. Arguments: $ARGUMENTS

1. Pick a problem (from the arguments, or an unsolved medium in a pattern they
   have studied). Don't reveal the pattern name.
2. Tell them the time limit (default 30 min, 20 for easy, 45 for hard) and the
   current time. Suggest turning on Interview mode on the practice page (it has
   a timer and requires approach + complexity before hidden tests).
3. Behave like an interviewer: ask clarifying-question practice ("What would
   you ask me about the input?"), then let them talk through brute force and
   an improvement. Hints at rung 1–2 only.
4. They must state approach and Big-O before running `--hidden` tests.
5. Debrief: time taken, correctness, communication, one strength, one thing to
   improve. Log it under "Mock interviews" in `progress/progress-log.md`; add
   to the review queue if they didn't finish.
