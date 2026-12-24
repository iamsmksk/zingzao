"""Role assignment rules: MM-01, MM-02, MM-03, MM-04, MM-07, MM-08 (and MM-05/06 end to end)."""

from itertools import product

import pytest
import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None)


def make(players, weights=s.ARMS[0], affinity=None):
    return s.load("core").make_match(players, weights, affinity or {})


def assert_match(result):
    core = s.load("core")
    assert not isinstance(result, core.NoMatch), f"expected a match, got {result.reason}"


def assert_no_match(result):
    core = s.load("core")
    assert isinstance(result, core.NoMatch), "expected NoMatch"
    assert result.reason in s.NO_MATCH_REASONS


def flat_players(n, **overrides):
    return s.build([s.record(i, **overrides) for i in range(n)])


# ------------------------------------------------------------------ MM-01


@common
@given(records=s.feasible_queues(), weights=s.arms, affinity=s.affinities(18))
def test_mm01_match_shape(records, weights, affinity):
    players = s.build(records)
    result = make(players, weights, affinity)

    assert_match(result)
    assert set(result.slots) == set(product((0, 1), s.ROLES))
    ids = [p.id for p in result.slots.values()]
    assert len(set(ids)) == 10
    assert set(ids) <= {p.id for p in players}


def test_mm01_roles_are_the_five_from_the_spec():
    assert tuple(s.load("core").ROLES) == s.ROLES


# ------------------------------------------------------------------ MM-02


@common
@given(records=s.feasible_queues(), weights=s.arms)
def test_mm02_ping_cap(records, weights):
    result = make(s.build(records), weights)

    assert_match(result)
    assert all(s.eligible(p) for p in result.slots.values())


@common
@given(records=s.boundary_queues(), weights=s.arms)
def test_mm02_player_on_the_ping_edge_decides_the_match(records, weights):
    players = s.build(records)
    result = make(players, weights)

    if sum(map(s.eligible, players)) == 10:
        assert_match(result)
    else:
        assert_no_match(result)


@pytest.mark.parametrize("ping", [0.0, 59.999])
def test_mm02_ping_under_60_is_accepted(ping):
    players = s.build([s.record(i) for i in range(9)] + [s.record(9, ping_ms=ping)])

    assert_match(make(players))


@pytest.mark.parametrize("ping", s.INELIGIBLE_PINGS)
def test_mm02_bad_ping_is_rejected(ping):
    players = s.build([s.record(i) for i in range(9)] + [s.record(9, ping_ms=ping)])

    assert_no_match(make(players))


@pytest.mark.parametrize("ping", s.INELIGIBLE_PINGS)
def test_mm02_cap_is_an_exclusion_not_a_high_cost(ping):
    """The over-cap player is perfect otherwise, and ping has no weight at all."""
    nobody = {role: 0.0 for role in s.ROLES}
    everything = {role: 1.0 for role in s.ROLES}
    records = [s.record(i, comfort=nobody) for i in range(10)]
    records.append(s.record(10, ping_ms=ping, comfort=everything))

    result = make(s.build(records), (0.5, 0.0, 0.5))

    assert_match(result)
    assert "p10" not in s.slot_ids(result).values()


# ------------------------------------------------------------------ MM-03


@common
@given(records=s.infeasible_queues(), weights=s.arms)
def test_mm03_all_or_nothing(records, weights):
    players = s.build(records)
    queue = list(players)
    before = s.snapshot(players)

    result = make(queue, weights)

    assert_no_match(result)
    if len(players) < 10:
        assert result.reason == "not_enough_players"
    assert len(queue) == len(players)
    assert all(a is b for a, b in zip(queue, players))
    assert s.snapshot(queue) == before


@pytest.mark.parametrize("count", range(10))
def test_mm03_fewer_than_10_players_is_not_enough_players(count):
    result = make(flat_players(count))

    assert_no_match(result)
    assert result.reason == "not_enough_players"


@common
@given(records=s.feasible_queues(), weights=s.arms)
def test_mm03_a_successful_match_does_not_modify_the_input_queue(records, weights):
    players = s.build(records)
    queue = list(players)
    before = s.snapshot(players)

    assert_match(make(queue, weights))

    assert len(queue) == len(players)
    assert all(a is b for a, b in zip(queue, players))
    assert s.snapshot(queue) == before


# ------------------------------------------------------------------ MM-04


@common
@given(records=s.feasible_queues(), weights=s.arms)
def test_mm04_min_cost(records, weights):
    players = s.build(records)
    result = make(players, weights)

    assert_match(result)
    # Costs are measured against the chosen pool's own mean (MM-21), which the match records.
    actual = sum(result.costs.values())
    assert actual == pytest.approx(s.lowest_cost(players, weights), abs=1e-9)


@pytest.mark.parametrize("weights", s.ARMS)
def test_mm04_each_player_gets_their_only_comfortable_role(weights):
    records = [
        s.record(i, comfort={role: float(role == s.ROLES[i // 2]) for role in s.ROLES})
        for i in range(10)
    ]

    result = make(s.build(records), weights)

    assert_match(result)
    assert {p.id: role for (_, role), p in result.slots.items()} == {
        f"p{i:02d}": s.ROLES[i // 2] for i in range(10)
    }


def test_mm04_skill_mean_ignores_ineligible_players():
    """Eligible mean is about 1004.5, so p10 (900) beats p09 (1150).

    Counting the five over-cap players would move the mean to 1284 and reverse the choice.
    """
    records = [s.record(i, mmr=1000) for i in range(9)]
    records += [s.record(9, mmr=1150), s.record(10, mmr=900)]
    records += [s.record(i, mmr=1900, ping_ms=200.0) for i in range(11, 16)]

    result = make(s.build(records), (1.0, 0.0, 0.0))

    assert_match(result)
    assert set(s.slot_ids(result).values()) == {f"p{i:02d}" for i in (*range(9), 10)}


# ------------------------------------------------------------------ MM-05 / MM-06 end to end


@common
@given(records=s.feasible_queues(), weights=s.arms, affinity=s.affinities(18))
def test_mm05_match_teams_are_envy_free(records, weights, affinity):
    result = make(s.build(records), weights, affinity)

    assert_match(result)
    assert s.envious_roles(*s.match_teams(result), affinity) == []


@common
@given(records=s.feasible_queues(), weights=s.arms, affinity=s.affinities(18))
def test_mm06_match_teams_are_the_best_split(records, weights, affinity):
    result = make(s.build(records), weights, affinity)

    assert_match(result)
    expected = s.best_split(s.match_role_pairs(result), affinity)
    assert s.unordered(*s.match_teams(result)) == expected


# ------------------------------------------------------------------ MM-07


@common
@given(
    records=s.feasible_queues(),
    weights=s.arms,
    affinity=s.affinities(18),
    data=st.data(),
)
def test_mm07_deterministic(records, weights, affinity, data):
    shuffled = data.draw(st.permutations(records))

    first = make(s.build(records), weights, affinity)
    second = make(s.build(shuffled), weights, affinity)

    assert_match(first)
    assert_match(second)
    assert s.slot_ids(first) == s.slot_ids(second)


@common
@given(order=st.permutations(range(14)))
def test_mm07_all_tied_players_give_the_same_match_in_any_order(order):
    baseline = make(flat_players(14))
    shuffled = make(s.build([s.record(i) for i in order]))

    assert_match(baseline)
    assert_match(shuffled)
    assert s.slot_ids(baseline) == s.slot_ids(shuffled)


# ------------------------------------------------------------------ MM-08


@pytest.mark.parametrize("ping", [20.0, 200.0])
def test_mm08_duplicate_id(ping):
    core = s.load("core")
    records = [s.record(i) for i in range(10)] + [s.record(3, ping_ms=ping)]
    players = s.build(records)

    with pytest.raises(ValueError):
        core.make_match(players, s.ARMS[0], {})
