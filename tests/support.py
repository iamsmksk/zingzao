"""Shared helpers, reference oracles and Hypothesis strategies for the spec rules.

MM-18 and MM-19 are new with the stable team split; spec.md gets them when it is built.

spec.md names the modules and rules but no functions, so these tests fix this interface:

    matchmaker.core
        ROLES = ("top", "jungle", "mid", "adc", "support")
        Player(id, mmr, ping_ms, comfort, queued_at)
            comfort: dict of role -> float in [0, 1]; ping_ms may be None (missing)
        make_match(players, weights, affinity) -> Match | NoMatch
            weights: (skill, ping, comfort)
            affinity: dict of frozenset({id_a, id_b}) -> float in [-1, 1]; absent means 0
            raises ValueError on duplicate player ids
        Match.slots: dict of (team, role) -> Player, with team 0 or 1
        NoMatch.reason: "not_enough_players" | "no_legal_assignment"
    matchmaker.teams
        split_teams(role_pairs, affinity) -> (team_a, team_b)
            role_pairs: dict of role -> (Player, Player); each team: dict of role -> Player
    matchmaker.stable
        stable_teams(role_pairs) -> (team_a, team_b)
            same shapes as split_teams; no affinity. A player prefers the team that gives the
            smaller team MMR-sum gap, then the smaller team ping-sum gap.
    matchmaker.sim
        generate_players(n, seed) -> list of Player
    matchmaker.simulator
        Simulator(seed, arrivals_per_tick, tick_seconds, disconnect_rate=<small default>)
            now: seconds, starts at 0; queue: the players waiting (any order)
            add(players): queue these Players as given, keeping their id and queued_at
            leave(player_id): remove that player from the queue
            tick() -> TickReport. In this order: now += tick_seconds; `arrivals_per_tick` new
                players join with queued_at = now and an id never used before; features are
                measured; matches are formed until no legal 10 is left; matched players leave
                the queue; each match gets one simulated result.
        TickReport.now, .arrived (list of Player), .features, .matches (list of core.Match),
            .results (list of dict, results[i] belongs to matches[i])
        features.depth, .mmr_variance, .average_wait: raw values for the whole queue (over-cap
            players too). Population variance, 0 below 2 players. Waits are in seconds, 0 for an
            empty queue.
        simulate_outcome(match, match_id, rng, disconnect_rate=<small default>) -> result
            rng: random.Random
        result: {"match_id": str, "rankings": {player id: [first, second]},
                 "disconnected": [player id, ...]}
            All 10 players rank RANKING_ITEMS, also in a game with a disconnect.
            disconnect_rate 0 means never, 1 means every game has at least one.
    matchmaker.bandit
        ARMS: the four weight vectors of spec.md, in order
        context(features) -> the 4 numbers x, from a simulator Features
        best_arm(scores) -> index of the highest score, the lowest index on a tie
        ips_weight(propensity) -> min(1 / propensity, 10)
        reward(rankings) -> (k + 1) / (n + 2) over the valid rankings, or None if none is valid.
            rankings: {player id: ranking}; valid means both RANKING_ITEMS exactly once
        Bandit(seed): one linear model per arm
            A: shape (4, 4, 4), A[arm] starts as I; b: shape (4, 4), b[arm] starts as 0
            choose(x) -> object with .arm, .weights, .propensity
            propensity(x, arm) -> share of 1000 seeded draws the arm wins, at least 0.01
            register(match_id, x, arm, propensity): remember a match awaiting its result
            record(result) -> True if A and b were updated, else False
    matchmaker.simulator, with the bandit
        Simulator(..., bandit=None): without a bandit, ticks behave as above. With one, each
            tick calls choose once on context(features), even if no match follows; every match of
            the tick uses those weights; each match is registered and its result recorded.
        TickReport.arm, .propensity: the tick's choice, both None without a bandit
        core.Match.id (the result's match_id), .context, .arm, .propensity

`matchmaker` is imported inside each test (through `load`) so collection works before it exists.
"""

import importlib
import math
from itertools import combinations

import numpy as np
from hypothesis import strategies as st

ROLES = ("top", "jungle", "mid", "adc", "support")

# (skill parity, ping, role comfort), the four arms in spec.md.
ARMS = [(1 / 3, 1 / 3, 1 / 3), (0.6, 0.2, 0.2), (0.2, 0.6, 0.2), (0.2, 0.2, 0.6)]

PING_CAP = 60
# The two items each player ranks, from spec.md "Reward".
RANKING_ITEMS = ("this match", "a fair match")
NO_MATCH_REASONS = {"not_enough_players", "no_legal_assignment"}
INELIGIBLE_PINGS = [None, math.nan, -1.0, -0.001, 60.0, 60.001, 500.0, math.inf]
# Multiples of 0.25 add exactly in binary, so affinity ties are real ties.
AFFINITY_STEPS = [-1.0, -0.75, -0.5, -0.25, 0.0, 0.25, 0.5, 0.75, 1.0]


def load(name):
    return importlib.import_module(f"matchmaker.{name}")


# ---------------------------------------------------------------- building data


def record(index, mmr=1500, ping_ms=20.0, comfort=None, queued_at=0.0):
    return {
        "id": f"p{index:02d}",
        "mmr": mmr,
        "ping_ms": ping_ms,
        "comfort": dict(comfort) if comfort else {role: 0.5 for role in ROLES},
        "queued_at": queued_at,
    }


def build(records):
    core = load("core")
    return [core.Player(**{**r, "comfort": dict(r["comfort"])}) for r in records]


def snapshot(players):
    """Comparable copy of players; repr makes a NaN ping equal to itself."""
    return [
        repr((p.id, p.mmr, p.ping_ms, sorted(p.comfort.items()), p.queued_at)) for p in players
    ]


def slot_ids(match):
    return {key: player.id for key, player in match.slots.items()}


def match_teams(match):
    return tuple({role: match.slots[(team, role)] for role in ROLES} for team in (0, 1))


def match_role_pairs(match):
    return {role: (match.slots[(0, role)], match.slots[(1, role)]) for role in ROLES}


# ---------------------------------------------------------------- oracles


def eligible(player):
    ping = player.ping_ms
    return ping is not None and 0 <= ping < PING_CAP  # NaN fails both comparisons


def cost(player, role, weights, mean_mmr):
    skill_weight, ping_weight, comfort_weight = weights
    return (
        skill_weight * min(abs(player.mmr - mean_mmr) / 1000, 1)
        + ping_weight * (player.ping_ms / PING_CAP)
        + comfort_weight * (1 - player.comfort[role])
    )


def eligible_mean_mmr(players):
    mmrs = [p.mmr for p in players if eligible(p)]
    return sum(mmrs) / len(mmrs)


def pools(players):
    """The skill pools of MM-21: each eligible player and everyone up to MAX_SPREAD above them."""
    good = [p for p in players if eligible(p)]
    found = [[q for q in good if p.mmr <= q.mmr <= p.mmr + MAX_SPREAD] for p in good]
    return [pool for pool in found if len(pool) >= 2 * len(ROLES)]


def pool_cost(pool, weights):
    """Exact minimum total cost of filling 10 slots from one pool: DP over filled role slots."""
    mean_mmr = eligible_mean_mmr(pool)
    best = {(0,) * len(ROLES): 0.0}
    for player in pool:
        nxt = dict(best)  # leaving this player out
        for filled, total in best.items():
            for i, role in enumerate(ROLES):
                if filled[i] < 2:
                    key = filled[:i] + (filled[i] + 1,) + filled[i + 1 :]
                    value = total + cost(player, role, weights, mean_mmr)
                    if value < nxt.get(key, math.inf):
                        nxt[key] = value
        best = nxt
    return best[(2,) * len(ROLES)]


def lowest_cost(players, weights):
    """Exact minimum total cost over all pools."""
    return min(pool_cost(pool, weights) for pool in pools(players))


def pair_affinity(affinity, a, b):
    return affinity.get(frozenset((a.id, b.id)), 0.0)


def total_affinity(team_a, team_b, affinity):
    return sum(
        pair_affinity(affinity, a, b)
        for team in (team_a, team_b)
        for a, b in combinations(team.values(), 2)
    )


def envious_roles(team_a, team_b, affinity):
    """Roles whose two players would BOTH strictly gain by swapping teams (MM-05)."""

    def score(player, teammates):
        return sum(pair_affinity(affinity, player, mate) for mate in teammates)

    found = []
    for role in ROLES:
        a, b = team_a[role], team_b[role]
        mates_a = [p for r, p in team_a.items() if r != role]
        mates_b = [p for r, p in team_b.items() if r != role]
        if score(a, mates_b) > score(a, mates_a) and score(b, mates_a) > score(b, mates_b):
            found.append(role)
    return found


def all_splits(role_pairs):
    """The 16 unlabelled splits: the first role's players are fixed, the other four can flip."""
    for mask in range(16):
        team_a, team_b = {}, {}
        for i, role in enumerate(ROLES):
            first, second = role_pairs[role]
            if i and mask >> (i - 1) & 1:
                first, second = second, first
            team_a[role], team_b[role] = first, second
        yield team_a, team_b


def best_split(role_pairs, affinity):
    """MM-06: most affinity, then smallest team MMR gap, then lowest sorted player ids."""

    def key(split):
        team_a, team_b = split
        gap = abs(sum(p.mmr for p in team_a.values()) - sum(p.mmr for p in team_b.values()))
        # "Lowest sorted ids": compare the splits by their lexicographically smaller team.
        ids = min(sorted(p.id for p in team_a.values()), sorted(p.id for p in team_b.values()))
        return (-total_affinity(team_a, team_b, affinity), gap, ids)

    return unordered(*min(all_splits(role_pairs), key=key))


def unordered(team_a, team_b):
    return frozenset(frozenset(p.id for p in team.values()) for team in (team_a, team_b))


def team_gap(team_a, team_b, field):
    """Absolute difference between the two teams' sums of `field` ("mmr" or "ping_ms")."""
    return abs(
        sum(getattr(p, field) for p in team_a.values())
        - sum(getattr(p, field) for p in team_b.values())
    )


def swap_envious_roles(team_a, team_b):
    """Roles whose two players would both prefer to swap teams (MM-18).

    A swap moves one player each way, so both players judge it by the same two numbers: the
    MMR gap first, and the ping gap only when the MMR gap stays the same.
    """

    def gaps(a, b):
        return team_gap(a, b, "mmr"), team_gap(a, b, "ping_ms")

    return [
        role
        for role in ROLES
        if gaps({**team_a, role: team_b[role]}, {**team_b, role: team_a[role]})
        < gaps(team_a, team_b)
    ]


# ---------------------------------------------------------------- bandit


def expected_reward(first_places, rankings=10):
    return (first_places + 1) / (rankings + 2)


def bandit_result(match_id, first_places, rankings=10, disconnected=()):
    """A result in which `first_places` of `rankings` players put "this match" first."""
    this, fair = RANKING_ITEMS
    return {
        "match_id": match_id,
        "rankings": {
            f"p{i:02d}": [this, fair] if i < first_places else [fair, this]
            for i in range(rankings)
        },
        "disconnected": list(disconnected),
    }


def model(bandit):
    """Copies of the learned state, so later updates cannot change them."""
    return np.array(bandit.A, dtype=float), np.array(bandit.b, dtype=float)


def same_model(first, second):
    """Exactly equal, not just close."""
    return all(np.array_equal(x, y) for x, y in zip(first, second))


unit = st.one_of(st.sampled_from([0.0, 1.0]), st.floats(0, 1))
contexts = st.tuples(st.just(1.0), unit, unit, unit).map(list)
arm_indexes = st.integers(0, len(ARMS) - 1)
propensities = st.one_of(st.sampled_from([0.01, 0.1, 1.0]), st.floats(0.01, 1))


# ---------------------------------------------------------------- strategies

# Within 600 of each other, so one pool holds everybody (MM-21 has its own tests with wide spreads).
mmrs = st.one_of(st.sampled_from([1000, 1500]), st.integers(1000, 1600))
MAX_SPREAD = 600
comforts = st.fixed_dictionaries(
    {role: st.one_of(st.sampled_from([0.0, 0.5, 1.0]), st.floats(0, 1)) for role in ROLES}
)
queue_times = st.one_of(st.just(0.0), st.floats(0, 600))
eligible_pings = st.one_of(
    st.sampled_from([0.0, 30.0, 59.999]), st.floats(0, PING_CAP, exclude_max=True)
)
ineligible_pings = st.sampled_from(INELIGIBLE_PINGS)
arms = st.sampled_from(ARMS)


def _records(pings):
    return st.fixed_dictionaries(
        {"mmr": mmrs, "ping_ms": pings, "comfort": comforts, "queued_at": queue_times}
    )


@st.composite
def _queue(draw, good, bad):
    """A shuffled queue with `good` eligible and `bad` ineligible players and unique ids."""
    players = draw(st.lists(_records(eligible_pings), min_size=good, max_size=good))
    players += draw(st.lists(_records(ineligible_pings), min_size=bad, max_size=bad))
    players = draw(st.permutations(players))
    return [{"id": f"p{i:02d}", **p} for i, p in enumerate(players)]


@st.composite
def feasible_queues(draw):
    return draw(_queue(draw(st.integers(10, 14)), draw(st.integers(0, 4))))


@st.composite
def infeasible_queues(draw):
    """Fewer than 10 eligible players; the queue itself may hold 10 or more."""
    return draw(_queue(draw(st.integers(0, 9)), draw(st.integers(0, 8))))


@st.composite
def boundary_queues(draw):
    """Nine good players plus one on the ping edge, so that player decides the outcome."""
    edge = draw(st.sampled_from([0.0, 59.999, *INELIGIBLE_PINGS]))
    players = draw(st.lists(_records(eligible_pings), min_size=9, max_size=9))
    players.append(draw(_records(st.just(edge))))
    players = draw(st.permutations(players))
    return [{"id": f"p{i:02d}", **p} for i, p in enumerate(players)]


def affinities(size):
    """Sparse affinity between players p00 .. p<size-1>."""
    pairs = [frozenset(pair) for pair in combinations([f"p{i:02d}" for i in range(size)], 2)]
    return st.dictionaries(st.sampled_from(pairs), st.sampled_from(AFFINITY_STEPS), max_size=45)


@st.composite
def split_inputs(draw):
    """Ten player records (two per role, in role order) and an affinity table for them."""
    ids = draw(st.permutations([f"p{i:02d}" for i in range(10)]))
    records = [{**record(0, mmr=draw(mmrs)), "id": player_id} for player_id in ids]
    pairs = [frozenset(pair) for pair in combinations(sorted(ids), 2)]
    values = draw(
        st.one_of(
            st.just([0.0] * len(pairs)),
            st.lists(st.sampled_from(AFFINITY_STEPS), min_size=len(pairs), max_size=len(pairs)),
        )
    )
    return records, dict(zip(pairs, values))


# Multiples of 0.25 ms add exactly in binary, so ping ties and ping gaps are exact.
stable_pings = st.one_of(
    st.sampled_from([10.0, 20.0, 30.0]), st.integers(0, 4 * PING_CAP - 1).map(lambda n: n / 4)
)


@st.composite
def stable_inputs(draw):
    """Ten eligible player records (two per role, in role order) with varied MMR and ping."""
    ids = draw(st.permutations([f"p{i:02d}" for i in range(10)]))
    return [
        {**record(0, mmr=draw(mmrs), ping_ms=draw(stable_pings)), "id": player_id}
        for player_id in ids
    ]


def role_pairs_from(players):
    return {role: (players[2 * i], players[2 * i + 1]) for i, role in enumerate(ROLES)}
