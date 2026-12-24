"""MM-21: players in one match are within 600 MMR of each other."""

import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None, max_examples=40)


def players(*mmrs):
    return s.build([s.record(i, mmr=m) for i, m in enumerate(mmrs)])


def spread(match):
    values = [p.mmr for p in match.slots.values()]
    return max(values) - min(values)


def test_mm21_two_separate_skill_groups_are_never_mixed():
    core = s.load("core")
    queue = players(*([500] * 10 + [3000] * 10))

    first = core.make_match(queue)
    assert spread(first) == 0
    taken = {p.id for p in first.slots.values()}
    second = core.make_match([p for p in queue if p.id not in taken])

    assert spread(second) == 0
    assert {p.mmr for p in first.slots.values()} != {p.mmr for p in second.slots.values()}


def test_mm21_ten_players_spread_wider_than_600_are_no_match():
    core = s.load("core")
    result = core.make_match(players(*([1000] * 5 + [1601] * 5)))

    assert isinstance(result, core.NoMatch)
    assert result.reason == "no_legal_assignment"


def test_mm21_exactly_600_apart_is_allowed():
    core = s.load("core")

    assert not isinstance(core.make_match(players(*([1000] * 5 + [1600] * 5))), core.NoMatch)


def test_mm21_a_lone_outlier_is_left_in_the_queue():
    core = s.load("core")
    queue = players(*([1500] * 10 + [9000]))

    match = core.make_match(queue)

    assert spread(match) == 0
    assert all(p.mmr == 1500 for p in match.slots.values())


@common
@given(mmrs=st.lists(st.integers(0, 4000), min_size=10, max_size=24))
def test_mm21_every_match_is_within_the_spread_and_none_is_missed(mmrs):
    core = s.load("core")
    queue = players(*mmrs)

    result = core.make_match(queue)

    if isinstance(result, core.NoMatch):
        assert not s.pools(queue)
    else:
        assert spread(result) <= s.MAX_SPREAD
        assert s.pools(queue)


@common
@given(mmrs=st.lists(st.integers(0, 4000), min_size=10, max_size=24))
def test_mm21_the_chosen_pool_has_the_lowest_total_cost(mmrs):
    core = s.load("core")
    queue = players(*mmrs)
    result = core.make_match(queue)
    if isinstance(result, core.NoMatch):
        return

    total = sum(result.costs.values())

    assert abs(total - s.lowest_cost(queue, core.DEFAULT_WEIGHTS)) < 1e-9


def test_mm21_a_tick_with_enough_players_too_far_apart_changes_nothing():
    import api_support as a

    service = a.Service()
    service.join_all([s.record(i, mmr=500 if i < 5 else 3000) for i in range(10)])

    report = service.tick()

    assert report["matches"] == []
    assert len(service.redis.hkeys("mm:queue")) == 10
