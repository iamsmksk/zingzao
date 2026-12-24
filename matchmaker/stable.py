"""Split two players per role into two stable, MMR-balanced teams (spec rules MM-18, MM-19)."""

import math
from itertools import product

from matchmaker.teams import ROLES


def stable_teams(role_pairs):
    """Return (team_a, team_b), each a dict of role -> player. Every player needs a ping.

    Checks all 16 splits and takes the one with the smallest team MMR-sum gap, then the smallest
    ping-sum gap, then the lowest sorted player ids. A same-role swap turns one of the 16 splits
    into another, so no swap can improve on the best one: no pair both prefer to trade teams.
    `team_a` is the team with the lower sorted ids, so the order of the input never matters.
    """
    pairs = [role_pairs[role] for role in ROLES]
    best_key = best = None
    # The first role never flips: flipping every role only renames the two teams.
    for flips in product((False, True), repeat=len(ROLES) - 1):
        oriented = [pairs[0]] + [
            pair[::-1] if flip else pair for pair, flip in zip(pairs[1:], flips)
        ]
        teams = sorted(
            (dict(zip(ROLES, side)) for side in zip(*oriented)),
            key=_sorted_ids,
        )
        key = (_gap(*teams, "mmr"), _gap(*teams, "ping_ms"), _sorted_ids(teams[0]))
        if best_key is None or key < best_key:
            best_key, best = key, tuple(teams)
    return best


def _sorted_ids(team):
    return sorted(p.id for p in team.values())


def _gap(team_a, team_b, field):
    """Absolute difference between the two teams' sums of `field`."""
    return abs(
        math.fsum(
            [getattr(p, field) for p in team_a.values()]
            + [-getattr(p, field) for p in team_b.values()]
        )
    )
