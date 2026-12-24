"""Simulated match results: rankings and disconnects.

These check only the data the bandit will consume (MM-11, MM-14), not its update, which is not
built. MM-07 covers repeatability. The interface is described in support.py.
"""

import json
import random

import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None, max_examples=50)
seeds = st.integers(0, 2**32 - 1)
rates = st.one_of(st.sampled_from([0.0, 1.0]), st.floats(0, 1))


def a_match():
    players = s.build([s.record(i) for i in range(10)])
    return s.load("core").make_match(players, s.ARMS[0], {})


def outcome(match, seed, match_id="m1", **options):
    simulator = s.load("simulator")
    return simulator.simulate_outcome(match, match_id, random.Random(seed), **options)


def player_ids(match):
    return {p.id for p in match.slots.values()}


def assert_valid_result(result, match):
    assert set(result) == {"match_id", "rankings", "disconnected"}
    assert isinstance(result["match_id"], str)
    assert set(result["rankings"]) == player_ids(match)
    for ranking in result["rankings"].values():
        # Complete, untied and without repeats, so MM-11 will count every one.
        assert isinstance(ranking, list)
        assert sorted(ranking) == sorted(s.RANKING_ITEMS)
    assert isinstance(result["disconnected"], list)
    assert len(set(result["disconnected"])) == len(result["disconnected"])
    assert set(result["disconnected"]) <= player_ids(match)


@common
@given(seed=seeds, rate=rates)
def test_mm11_all_ten_players_give_a_complete_ranking(seed, rate):
    match = a_match()

    result = outcome(match, seed, disconnect_rate=rate)

    assert result["match_id"] == "m1"
    assert_valid_result(result, match)


@common
@given(seed=seeds, rate=rates)
def test_result_survives_a_json_round_trip(seed, rate):
    result = outcome(a_match(), seed, disconnect_rate=rate)

    assert json.loads(json.dumps(result, allow_nan=False)) == result


@common
@given(seed=seeds, rate=rates)
def test_mm07_the_same_seed_gives_the_same_result(seed, rate):
    match = a_match()

    random.seed(1)
    first = outcome(match, seed, disconnect_rate=rate)
    random.seed(2)  # the global generator must not matter
    second = outcome(match, seed, disconnect_rate=rate)

    assert first == second


@common
@given(seed=seeds)
def test_mm14_rate_zero_never_disconnects(seed):
    assert outcome(a_match(), seed, disconnect_rate=0.0)["disconnected"] == []


@common
@given(seed=seeds)
def test_mm14_rate_one_always_reports_who_disconnected(seed):
    match = a_match()

    disconnected = outcome(match, seed, disconnect_rate=1.0)["disconnected"]

    assert disconnected
    assert set(disconnected) <= player_ids(match)


def test_mm14_by_default_a_disconnect_happens_but_rarely():
    simulator = s.load("simulator")
    match = a_match()
    rng = random.Random(0)
    games = 2000

    broken = sum(
        bool(simulator.simulate_outcome(match, f"m{i}", rng)["disconnected"])
        for i in range(games)
    )

    assert 0 < broken <= 0.2 * games  # "small" is taken to mean at most 1 game in 5


def test_mm11_simulated_players_do_not_all_rank_alike():
    simulator = s.load("simulator")
    match = a_match()
    rng = random.Random(0)

    firsts = {
        ranking[0]
        for i in range(50)
        for ranking in simulator.simulate_outcome(match, f"m{i}", rng)["rankings"].values()
    }

    assert firsts == set(s.RANKING_ITEMS)


# ---------------------------------------------------------------- inside the simulator


def new_sim(seed, arrivals, **options):
    return s.load("simulator").Simulator(
        seed=seed, arrivals_per_tick=arrivals, tick_seconds=5.0, **options
    )


@common
@given(seed=seeds, arrivals=st.integers(0, 30), rate=rates)
def test_mm11_every_match_gets_its_own_result(seed, arrivals, rate):
    sim = new_sim(seed, arrivals, disconnect_rate=rate)
    match_ids = []

    for _ in range(6):
        report = sim.tick()

        assert len(report.results) == len(report.matches)
        for match, result in zip(report.matches, report.results):
            assert_valid_result(result, match)
            match_ids.append(result["match_id"])

    assert len(set(match_ids)) == len(match_ids)


@common
@given(seed=seeds, rate=st.sampled_from([0.0, 1.0]))
def test_mm14_the_disconnect_rate_applies_to_simulator_matches(seed, rate):
    sim = new_sim(seed, 0, disconnect_rate=rate)
    sim.add(s.build([s.record(i) for i in range(20)]))

    report = sim.tick()

    assert len(report.results) == 2
    assert all(bool(result["disconnected"]) == (rate == 1.0) for result in report.results)


def test_mm14_a_disconnect_requeues_nobody():
    sim = new_sim(0, 0, disconnect_rate=1.0)
    sim.add(s.build([s.record(i) for i in range(10)]))

    assert sim.tick().results[0]["disconnected"]
    assert list(sim.queue) == []
    assert sim.tick().matches == []
