"""How many times the agents go round (fix, check, fix again) before they stop, and when to stop sooner.

Two limits, like any loop that must not run away: a number of rounds (the card can ask for more or fewer than the usual
two, from 1 to 6), and no progress: a round in which the fixing agent changed no file cannot help the next round either.
"""
LOWEST, HIGHEST = 1, 6


def limit(run_dir, default):
    try:
        n = int((run_dir / "fix-rounds.txt").read_text(encoding="utf-8").strip())
    except (OSError, ValueError):
        return default
    return max(LOWEST, min(HIGHEST, n))


def next_step(fixes, cap, stalled):
    return "bugfixer" if fixes < cap and not stalled else "give_up"


def why_stopped(fixes, cap, stalled):
    if stalled:
        return "The agents stopped after %d %s: the last one changed nothing, so another round would not help." % (fixes, "round" if fixes == 1 else "rounds")
    return "The agents stopped after %d %s and it still was not right." % (cap, "round" if cap == 1 else "rounds")
