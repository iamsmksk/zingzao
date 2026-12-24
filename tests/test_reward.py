"""The scalar fairness reward from the Plackett-Luce rankings (MM-11).

The interface is described in support.py.
"""

import math

import support as s
from hypothesis import given
from hypothesis import strategies as st

THIS, FAIR = s.RANKING_ITEMS
VALID = [[THIS, FAIR], [FAIR, THIS]]
INVALID = [
    [],  # incomplete
    [THIS],  # incomplete
    [FAIR],  # incomplete
    [THIS, THIS],  # repeated
    [FAIR, FAIR],  # repeated
    [THIS, FAIR, THIS],  # repeated
    [[THIS, FAIR]],  # tied for first place
    [THIS, "another match"],  # one of the two items is missing
    None,
]


def reward(rankings):
    return s.load("bandit").reward(rankings)


def by_player(rankings):
    return {f"p{i:02d}": ranking for i, ranking in enumerate(rankings)}


@given(
    valid=st.lists(st.sampled_from(VALID), max_size=10),
    invalid=st.lists(st.sampled_from(INVALID), max_size=10),
    data=st.data(),
)
def test_mm11_reward(valid, invalid, data):
    rankings = data.draw(st.permutations(valid + invalid))

    value = reward(by_player(rankings))

    if not valid:
        assert value is None
    else:
        k = sum(ranking[0] == THIS for ranking in valid)
        assert 0 <= value <= 1
        assert math.isclose(value, s.expected_reward(k, len(valid)))


@given(first_places=st.integers(0, 9))
def test_mm11_reward_rises_with_each_player_who_ranks_this_match_first(first_places):
    fewer = reward(s.bandit_result("m1", first_places)["rankings"])
    more = reward(s.bandit_result("m1", first_places + 1)["rankings"])

    assert 0 < fewer < more < 1


@given(invalid=st.lists(st.sampled_from(INVALID), max_size=10))
def test_mm11_with_no_valid_ranking_there_is_no_update(invalid):
    bandit = s.load("bandit").Bandit(seed=0)
    bandit.register("m1", [1.0, 0.5, 0.5, 0.5], 0, 0.5)
    before = s.model(bandit)
    result = {"match_id": "m1", "rankings": by_player(invalid), "disconnected": []}

    assert bandit.record(result) is False
    assert s.same_model(s.model(bandit), before)
