"""Seeded player generator (MM-07) and simulated players through the matcher (MM-01, MM-02)."""

import math
import random

import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None)
seeds = st.integers(0, 2**32 - 1)


def generate(n, seed):
    return s.load("sim").generate_players(n, seed)


@common
@given(n=st.integers(0, 60), seed=seeds)
def test_mm07_generator_is_repeatable_for_a_seed(n, seed):
    random.seed(1)
    first = generate(n, seed)
    random.seed(2)  # the global generator must not matter
    second = generate(n, seed)

    assert s.snapshot(first) == s.snapshot(second)


def test_mm07_generator_output_depends_on_the_seed():
    assert s.snapshot(generate(10, 1)) != s.snapshot(generate(10, 2))


@common
@given(n=st.integers(0, 60), seed=seeds)
def test_mm08_generated_players_are_distinct_and_complete(n, seed):
    players = generate(n, seed)

    assert len(players) == n
    assert len({p.id for p in players}) == n
    for p in players:
        assert math.isfinite(p.mmr)
        assert math.isfinite(p.ping_ms) and p.ping_ms >= 0
        assert math.isfinite(p.queued_at)
        assert set(p.comfort) == set(s.ROLES)
        assert all(0 <= value <= 1 for value in p.comfort.values())


@common
@given(seed=seeds)
def test_mm01_mm02_ten_simulated_players_with_good_ping_make_two_teams(seed):
    core = s.load("core")
    players = [
        core.Player(id=p.id, mmr=min(max(p.mmr, 1200), 1800), ping_ms=20.0, comfort=p.comfort, queued_at=p.queued_at)
        for p in generate(10, seed)
    ]

    result = core.make_match(players, s.ARMS[0], {})

    assert not isinstance(result, core.NoMatch)
    team_a, team_b = s.match_teams(result)
    assert set(team_a) == set(team_b) == set(s.ROLES)
    everyone = [p.id for p in (*team_a.values(), *team_b.values())]
    assert sorted(everyone) == sorted(p.id for p in players)


@common
@given(seed=seeds, weights=s.arms)
def test_mm01_mm02_a_large_simulated_queue_yields_a_legal_match(seed, weights):
    core = s.load("core")

    result = core.make_match(generate(200, seed), weights, {})

    assert not isinstance(result, core.NoMatch)
    assert len({p.id for p in result.slots.values()}) == 10
    assert all(s.eligible(p) for p in result.slots.values())
