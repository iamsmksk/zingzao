"""The bandit inside the simulator: choose each tick, match with the arm, log and learn.

Covers MM-02, MM-04, MM-07, MM-09 and MM-14 end to end. The interface is described in support.py.
"""

import math

import numpy as np
import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None, max_examples=25)
seeds = st.integers(0, 2**32 - 1)


def new_sim(seed=0, arrivals=12, **options):
    bandit = s.load("bandit").Bandit(seed=seed)  # loaded first: the module under test
    sim = s.load("simulator").Simulator(
        seed=seed, arrivals_per_tick=arrivals, tick_seconds=5.0, bandit=bandit, **options
    )
    return sim, bandit


@common
@given(seed=seeds, arrivals=st.integers(0, 25))
def test_mm09_every_tick_logs_the_arm_context_and_propensity(seed, arrivals):
    sim, _ = new_sim(seed, arrivals)
    context = s.load("bandit").context

    for _ in range(5):
        report = sim.tick()

        assert report.arm in range(4)
        assert 0.01 <= report.propensity <= 1
        for match, result in zip(report.matches, report.results):
            assert match.id == result["match_id"]
            assert match.arm == report.arm
            assert match.propensity == report.propensity
            assert np.allclose(match.context, context(report.features))


@common
@given(records=s.feasible_queues(), seed=seeds)
def test_mm04_the_matcher_uses_the_weights_of_the_chosen_arm(records, seed):
    players = s.build([{**r, "queued_at": 0.0} for r in records])
    sim, _ = new_sim(seed, arrivals=0)
    sim.add(players)

    report = sim.tick()

    (match,) = report.matches
    weights = s.ARMS[report.arm]
    # The costs are measured against the mean of the skill pool the match came from (MM-21).
    chosen = {p.id for p in match.slots.values()}
    pool_means = [
        s.eligible_mean_mmr(pool) for pool in s.pools(players) if chosen <= {p.id for p in pool}
    ]
    total = sum(match.costs.values())
    assert any(
        math.isclose(
            total,
            sum(s.cost(p, role, weights, mean) for (_, role), p in match.slots.items()),
            abs_tol=1e-9,
        )
        for mean in pool_means
    )
    assert math.isclose(total, s.lowest_cost(players, weights), abs_tol=1e-9)


def test_the_simulator_samples_a_new_arm_each_tick():
    sim, _ = new_sim(arrivals=0)

    assert len({sim.tick().arm for _ in range(40)}) == 4


@common
@given(seed=seeds)
def test_every_simulated_result_updates_the_arm_that_made_the_match(seed):
    sim, bandit = new_sim(seed, arrivals=23, disconnect_rate=0)
    A, b = s.model(bandit)
    reward = s.load("bandit").reward

    for _ in range(5):
        report = sim.tick()
        for match, result in zip(report.matches, report.results):
            x = np.array(match.context)
            w = min(1 / match.propensity, 10)
            A[match.arm] += w * np.outer(x, x)
            b[match.arm] += w * reward(result["rankings"]) * x

    new_A, new_b = s.model(bandit)
    assert np.allclose(new_A, A)
    assert np.allclose(new_b, b)


@common
@given(seed=seeds)
def test_mm14_games_with_a_disconnect_teach_the_bandit_nothing(seed):
    sim, bandit = new_sim(seed, arrivals=23, disconnect_rate=1)
    before = s.model(bandit)

    reports = [sim.tick() for _ in range(5)]

    assert any(report.matches for report in reports)
    assert s.same_model(s.model(bandit), before)


def test_mm02_the_ping_cap_holds_whichever_arm_is_chosen():
    sim, _ = new_sim(arrivals=23)
    arms = set()

    for _ in range(30):
        report = sim.tick()
        for match in report.matches:
            arms.add(match.arm)
            assert all(s.eligible(p) for p in match.slots.values())

    assert len(arms) > 1  # the cap was checked under more than one set of weights


@common
@given(seed=seeds)
def test_mm07_the_same_seed_gives_the_same_bandit_run(seed):
    def trace():
        sim, bandit = new_sim(seed)
        reports = [sim.tick() for _ in range(5)]
        steps = [
            (r.arm, r.propensity, [s.slot_ids(m) for m in r.matches], r.results) for r in reports
        ]
        return steps, s.model(bandit)

    (first, first_model), (second, second_model) = trace(), trace()

    assert first == second
    assert s.same_model(first_model, second_model)


def test_without_a_bandit_nothing_is_logged():
    s.load("bandit")
    sim = s.load("simulator").Simulator(seed=0, arrivals_per_tick=12, tick_seconds=5.0)

    report = sim.tick()

    assert report.arm is None
    assert report.propensity is None
