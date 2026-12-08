---
description: Start (or resume) a tutoring session
---
Start a tutoring session.

1. Read `progress/progress-log.md` and run `python3 tools/progress.py --due`.
2. If the log says "Learner: (not set yet)", this is the first session:
   greet the learner, ask their name, how much Python they know (none / a
   little / comfortable), how much time per day they have, and their goal
   (learning to code, interviews, a project). Record answers in the log and
   set the starting stage (usually Stage 1).
3. Otherwise welcome them back in one or two sentences: where they left off,
   and how many reviews are due.
4. Offer exactly three options for today: (a) due reviews, (b) the next
   lesson/exercise, (c) a problem from their weakest pattern. Wait for them to
   choose. Remind them the practice page is `python3 practice/server.py`.

$ARGUMENTS
