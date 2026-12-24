"""Linear Thompson Sampling: context, arm choice, propensity and update (MM-09, 10, 12 to 15).

The interface is described in support.py. The statistical tests use fixed seeds and wide margins.
"""

import math
import random
from collections import Counter
from statistics import NormalDist

import numpy as np
import pytest
import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None, max_examples=40)
seeds = st.integers(0, 2**32 - 1)
MIDDLE = [1.0, 0.5, 0.5, 0.5]
# (arm, context, propensity, players ranking "this match" first)
updates = st.lists(
    st.tuples(s.arm_indexes, s.contexts, s.propensities, st.integers(0, 10)), max_size=30
)


def load():
    return s.load("bandit")


def new_bandit(seed=0):
    return load().Bandit(seed=seed)


def apply(bandit, match_id, x, arm, propensity, first_places):
    bandit.register(match_id, x, arm, propensity)
    return bandit.record(s.bandit_result(match_id, first_places))


def train(bandit, history, prefix="m"):
    for number, step in enumerate(history):
        assert apply(bandit, f"{prefix}{number}", step[1], step[0], step[2], step[3]) is True


def features(depth=0, mmr_variance=0.0, average_wait=0.0):
    return s.load("simulator").Features(depth, mmr_variance, average_wait)


# ---------------------------------------------------------------- arms, context, start


def test_arms_are_the_four_weight_vectors_of_the_spec():
    assert np.allclose(load().ARMS, s.ARMS)


@given(
    depth=st.integers(0, 1000),
    variance=st.floats(0, 4_000_000),
    wait=st.floats(0, 3000),
)
def test_context_is_the_scaled_and_capped_queue_features(depth, variance, wait):
    bandit = load()

    x = bandit.context(features(depth, variance, wait))

    expected = [1, min(depth / 100, 1), min(variance / 250_000, 1), min(wait / 300, 1)]
    assert np.allclose(x, expected)


def test_every_arm_starts_with_the_identity_and_a_zero_vector():
    A, b = s.model(new_bandit())

    assert np.array_equal(A, np.stack([np.eye(4)] * 4))
    assert np.array_equal(b, np.zeros((4, 4)))


# ---------------------------------------------------------------- choosing


@common
@given(seed=seeds, x=s.contexts, history=updates)
def test_mm09_propensity(seed, x, history):
    first, second = new_bandit(seed), new_bandit(seed)
    train(first, history)
    train(second, history)

    random.seed(1)
    np.random.seed(1)
    one = [first.choose(x) for _ in range(3)]
    random.seed(2)  # the global generators must not matter
    np.random.seed(2)
    two = [second.choose(x) for _ in range(3)]

    assert [(c.arm, c.propensity) for c in one] == [(c.arm, c.propensity) for c in two]
    for choice in one:
        assert choice.arm in range(4)
        assert np.allclose(choice.weights, s.ARMS[choice.arm])
        assert 0.01 <= choice.propensity <= 1
    assert all(0.01 <= first.propensity(x, arm) <= 1 for arm in range(4))


def test_mm09_the_choices_depend_on_the_seed():
    first, second = new_bandit(1), new_bandit(2)

    assert [first.choose(MIDDLE).arm for _ in range(40)] != [
        second.choose(MIDDLE).arm for _ in range(40)
    ]


def test_mm09_choosing_does_not_update_the_model():
    bandit = new_bandit()
    before = s.model(bandit)

    for _ in range(10):
        bandit.choose(MIDDLE)

    assert s.same_model(s.model(bandit), before)


@pytest.mark.parametrize("seed", [0, 1, 2])
def test_an_untrained_bandit_explores_all_arms_about_equally(seed):
    bandit = new_bandit(seed)

    choices = [bandit.choose(MIDDLE) for _ in range(200)]

    counts = Counter(choice.arm for choice in choices)
    assert all(counts[arm] >= 25 for arm in range(4))  # 50 each expected
    assert all(0.18 <= choice.propensity <= 0.32 for choice in choices)


@pytest.mark.parametrize("seed", [0, 1, 2])
def test_mm09_propensity_is_the_chance_of_winning_at_sampling_scale_one(seed):
    bandit = new_bandit(seed)
    x = [1.0, 0.0, 0.0, 0.0]
    apply(bandit, "m1", x, 0, 1.0, 10)
    # Arm 0 now scores N(r/2, 1/2) and the other three N(0, 1).
    mine = NormalDist(s.expected_reward(10) / 2, math.sqrt(0.5))
    step = 0.01
    exact = sum(
        mine.pdf(v) * NormalDist().cdf(v) ** 3 * step for v in (i * step for i in range(-600, 600))
    )

    assert abs(bandit.propensity(x, 0) - exact) < 0.06


@pytest.mark.parametrize("seed", [0, 1, 2])
def test_mm09_an_arm_that_never_wins_gets_the_floor(seed):
    bandit = new_bandit(seed)
    train(bandit, [(arm, MIDDLE, 0.1, 10 if arm == 0 else 0) for arm in range(4)] * 200)

    assert bandit.propensity(MIDDLE, 0) == 1.0
    assert [bandit.propensity(MIDDLE, arm) for arm in (1, 2, 3)] == [0.01] * 3
    choice = bandit.choose(MIDDLE)
    assert (choice.arm, choice.propensity) == (0, 1.0)


@pytest.mark.parametrize("seed", [0, 1, 2])
def test_mm09_the_logged_propensity_belongs_to_the_chosen_arm(seed):
    bandit = new_bandit(seed)
    train(bandit, [(2, MIDDLE, 1.0, 10)] * 2)

    for _ in range(20):
        choice = bandit.choose(MIDDLE)

        assert abs(choice.propensity - bandit.propensity(MIDDLE, choice.arm)) < 0.1


@given(scores=st.lists(st.sampled_from([-1.0, 0.0, 0.5, 2.0]), min_size=4, max_size=4))
def test_mm13_the_highest_score_wins_and_ties_go_to_the_lowest_index(scores):
    assert load().best_arm(scores) == scores.index(max(scores))


def test_mm13_arm_tie():
    bandit = load()

    assert bandit.best_arm([0.0, 0.0, 0.0, 0.0]) == 0
    assert bandit.best_arm([0.1, 0.7, 0.2, 0.7]) == 1


# ---------------------------------------------------------------- IPS weight and update


@given(p=st.floats(0, 1, exclude_min=True))
def test_mm10_weight_clip(p):
    weight = load().ips_weight(p)

    assert math.isfinite(weight)
    assert 1 <= weight <= 10
    assert math.isclose(weight, min(1 / p, 10))


@common
@given(x=s.contexts, arm=s.arm_indexes, p=s.propensities, first_places=st.integers(0, 10))
def test_an_update_adds_the_weighted_context_and_reward_to_the_chosen_arm_only(
    x, arm, p, first_places
):
    bandit = new_bandit()
    A, b = s.model(bandit)
    w = min(1 / p, 10)

    assert apply(bandit, "m1", x, arm, p, first_places) is True

    A[arm] += w * np.outer(x, x)
    b[arm] += w * s.expected_reward(first_places) * np.array(x)
    new_A, new_b = s.model(bandit)
    assert np.allclose(new_A, A)
    assert np.allclose(new_b, b)


@common
@given(history=updates)
def test_mm12_posterior_valid(history):
    bandit = new_bandit()

    for number, (arm, x, p, first_places) in enumerate(history):
        apply(bandit, f"m{number}", x, arm, p, first_places)

        A, b = s.model(bandit)
        for matrix in A:
            assert np.allclose(matrix, matrix.T)
            assert np.linalg.eigvalsh(matrix).min() > 0
        assert np.isfinite(b).all()


@common
@given(
    x=s.contexts,
    arm=s.arm_indexes,
    first_places=st.integers(0, 10),
    gone=st.lists(st.integers(0, 9), min_size=1, max_size=10, unique=True),
)
def test_mm14_disconnect_no_update(x, arm, first_places, gone):
    bandit = new_bandit()
    train(bandit, [(arm, MIDDLE, 0.5, 7)], prefix="earlier")
    bandit.register("m1", x, arm, 0.25)
    before = s.model(bandit)
    result = s.bandit_result("m1", first_places, disconnected=[f"p{i:02d}" for i in gone])

    assert bandit.record(result) is False
    assert s.same_model(s.model(bandit), before)


@common
@given(x=s.contexts, arm=s.arm_indexes, again=st.integers(0, 10))
def test_mm15_result_once(x, arm, again):
    bandit = new_bandit()
    assert apply(bandit, "m1", x, arm, 0.5, 7) is True
    after_first = s.model(bandit)

    assert bandit.record(s.bandit_result("m1", again)) is False
    assert s.same_model(s.model(bandit), after_first)


def test_mm15_an_unknown_match_id_changes_nothing():
    bandit = new_bandit()
    bandit.register("m1", MIDDLE, 0, 0.5)
    before = s.model(bandit)

    assert bandit.record(s.bandit_result("nope", 10)) is False
    assert s.same_model(s.model(bandit), before)
    assert bandit.record(s.bandit_result("m1", 10)) is True


def test_mm15_each_match_is_updated_from_its_own_context_and_arm():
    bandit = new_bandit()
    first, second = [1.0, 1.0, 0.0, 0.0], [1.0, 0.0, 0.0, 1.0]
    bandit.register("m1", first, 1, 0.5)
    bandit.register("m2", second, 3, 0.25)

    bandit.record(s.bandit_result("m2", 10))  # results can arrive in any order
    bandit.record(s.bandit_result("m1", 0))

    A, b = s.model(bandit)
    assert np.allclose(A[1], np.eye(4) + 2 * np.outer(first, first))
    assert np.allclose(A[3], np.eye(4) + 4 * np.outer(second, second))
    assert np.allclose(b[1], 2 * s.expected_reward(0) * np.array(first))
    assert np.allclose(b[3], 4 * s.expected_reward(10) * np.array(second))


# ---------------------------------------------------------------- learning


def play(bandit, rounds, situations):
    """Cycle through (context, best arm) pairs; only the best arm is ranked as fair.

    Returns the arms chosen for each context.
    """
    chosen = [[] for _ in situations]
    for number in range(rounds):
        which = number % len(situations)
        x, best = situations[which]
        choice = bandit.choose(x)
        chosen[which].append(choice.arm)
        apply(
            bandit, f"m{number}", x, choice.arm, choice.propensity, 10 if choice.arm == best else 0
        )
    return chosen


@pytest.mark.parametrize("seed", [0, 1, 2])
@pytest.mark.parametrize("best", [0, 2, 3])
def test_the_bandit_learns_the_best_arm(seed, best):
    (chosen,) = play(new_bandit(seed), 300, [(MIDDLE, best)])

    assert chosen[-100:].count(best) >= 80


@pytest.mark.parametrize("seed", [0, 1, 2])
def test_the_bandit_learns_a_different_best_arm_for_each_context(seed):
    deep_queue, long_wait = [1.0, 1.0, 0.0, 0.0], [1.0, 0.0, 0.0, 1.0]

    first, second = play(new_bandit(seed), 800, [(deep_queue, 1), (long_wait, 2)])

    assert first[-100:].count(1) >= 70
    assert second[-100:].count(2) >= 70
