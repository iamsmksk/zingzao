"""Split two players per role into two envy-free teams (spec rules MM-05 to MM-07)."""

import math
from itertools import combinations, product

ROLES = ("top", "jungle", "mid", "adc", "support")


def split_teams(role_pairs, affinity):
    """Return (team_a, team_b), each a dict of role -> player.

    Checks all 16 splits and takes the one with the most within-team affinity, then the smallest
    MMR gap, then the lowest sorted player ids. `team_a` is the team with the lower sorted ids,
    so the order of the input never matters.
    """
    pairs = [sorted(role_pairs[role], key=lambda p: p.id) for role in ROLES]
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
        key = (-_total_affinity(teams, affinity), _mmr_gap(*teams), _sorted_ids(teams[0]))
        if best_key is None or key < best_key:
            best_key, best = key, tuple(teams)
    return best


def _sorted_ids(team):
    return sorted(p.id for p in team.values())


def _total_affinity(teams, affinity):
    return math.fsum(
        affinity.get(frozenset((a.id, b.id)), 0.0)
        for team in teams
        for a, b in combinations(team.values(), 2)
    )


def _mmr_gap(team_a, team_b):
    return abs(math.fsum([p.mmr for p in team_a.values()] + [-p.mmr for p in team_b.values()]))
