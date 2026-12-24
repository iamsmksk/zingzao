"""Data shapes, eligibility, costs and role assignment (spec rules MM-01 to MM-04, MM-07, MM-08, MM-21)."""

from dataclasses import dataclass

import numpy as np

from matchmaker.teams import ROLES, split_teams

PING_CAP = 60  # ms; a player at or above it is never assigned
SKILL_SCALE = 1000  # MMR distance from the pool mean that costs the full skill term
MAX_SPREAD = 600  # MMR; no two players in one match are further apart (MM-21)
DEFAULT_WEIGHTS = (1 / 3, 1 / 3, 1 / 3)  # skill, ping, comfort
MATCH_SIZE = 2 * len(ROLES)


@dataclass
class Player:
    id: str
    mmr: float
    ping_ms: float | None
    comfort: dict  # role -> 0..1
    queued_at: float = 0.0


@dataclass
class Match:
    slots: dict  # (team, role) -> Player, team 0 or 1
    costs: dict  # (team, role) -> assignment cost of that player in that role
    # Filled in by the simulator: the result's match_id, and the bandit's choice if it has one.
    id: str | None = None
    context: list | None = None
    arm: int | None = None
    propensity: float | None = None


@dataclass
class NoMatch:
    reason: str  # "not_enough_players" or "no_legal_assignment"


def is_eligible(player):
    ping = player.ping_ms
    return ping is not None and 0 <= ping < PING_CAP  # NaN fails both comparisons


def slot_cost(player, role, weights, mean_mmr):
    skill_weight, ping_weight, comfort_weight = weights
    return (
        skill_weight * min(abs(player.mmr - mean_mmr) / SKILL_SCALE, 1)
        + ping_weight * (player.ping_ms / PING_CAP)
        + comfort_weight * (1 - player.comfort[role])
    )


def make_match(players, weights=DEFAULT_WEIGHTS, affinity=None):
    """Pick 10 players from the queue at minimum total cost and split them into two teams.

    Returns a Match or a NoMatch. The queue passed in is never modified.
    Raises ValueError on duplicate player ids.
    """
    # Imported here because SciPy is slow to load, and most importers of this module (the
    # simulator's features, the bandit context) never solve an assignment.
    from scipy.optimize import linear_sum_assignment

    players = list(players)
    if len({p.id for p in players}) != len(players):
        raise ValueError("duplicate player id")
    if len(players) < MATCH_SIZE:
        return NoMatch("not_enough_players")

    # The cap is applied by leaving players out of the matrix, never by a high cost.
    eligible = sorted(filter(is_eligible, players), key=lambda p: (p.queued_at, p.id))
    if len(eligible) < MATCH_SIZE:
        return NoMatch("no_legal_assignment")

    # MM-21: one pool per player (them and everyone up to MAX_SPREAD above), each solved on its own.
    by_skill = sorted(eligible, key=lambda p: (p.mmr, p.id))
    slot_roles = [role for role in ROLES for _ in range(2)]
    best = None
    seen = set()
    for anchor in by_skill:
        pool = [p for p in by_skill if anchor.mmr <= p.mmr <= anchor.mmr + MAX_SPREAD]
        key = tuple(p.id for p in pool)
        if len(pool) < MATCH_SIZE or key in seen:
            continue
        seen.add(key)
        mean_mmr = sum(p.mmr for p in pool) / len(pool)
        # The pool keeps the queue order, so equal costs break the same way as before (MM-07).
        pool = sorted(pool, key=lambda p: (p.queued_at, p.id))
        matrix = np.array(
            [[slot_cost(p, role, weights, mean_mmr) for role in slot_roles] for p in pool]
        )
        rows, columns = linear_sum_assignment(matrix)
        total = float(matrix[rows, columns].sum())
        if best is None or total < best[0] - 1e-12:
            best = (total, pool, matrix, rows, columns)
    if best is None:
        return NoMatch("no_legal_assignment")
    _, eligible, matrix, rows, columns = best

    role_pairs = {role: [] for role in ROLES}
    cost_of = {}
    for row, column in zip(rows, columns):
        role_pairs[slot_roles[column]].append(eligible[row])
        cost_of[eligible[row].id] = float(matrix[row, column])

    teams = split_teams(role_pairs, affinity or {})
    slots = {(team, role): teams[team][role] for team in (0, 1) for role in ROLES}
    return Match(slots, {key: cost_of[player.id] for key, player in slots.items()})
