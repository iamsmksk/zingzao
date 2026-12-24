"""Tick-based queue simulator: arrivals, waiting and queue features.

spec.md has no rule ids of its own for the simulator, so these tests name the ones it must keep:
MM-01, MM-02, MM-03, MM-07 and MM-16. The features are the raw values behind the bandit context
in spec.md. The interface is described in support.py.
"""

import math
import random
from statistics import fmean, pvariance

import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None, max_examples=50)
seeds = st.integers(0, 2**32 - 1)
# Exact in binary, so the simulated clock can be compared with ==.
tick_lengths = st.sampled_from([1.0, 2.5, 5.0, 30.0])
arrival_counts = st.integers(0, 25)


def new_sim(seed=0, arrivals=0, tick=5.0, **options):
    return s.load("simulator").Simulator(
        seed=seed, arrivals_per_tick=arrivals, tick_seconds=tick, **options
    )


def good_players(n, start=0, **fields):
    return s.build([s.record(i, **fields) for i in range(start, start + n)])


def queued_at_zero(records):
    return [{**r, "queued_at": 0.0} for r in records]


def ids(players):
    return sorted(p.id for p in players)


def matched(report):
    return [p for match in report.matches for p in match.slots.values()]


def assert_features(features, queue, now):
    mmrs = [p.mmr for p in queue]
    waits = [now - p.queued_at for p in queue]
    variance = pvariance(mmrs) if len(mmrs) > 1 else 0
    average = fmean(waits) if waits else 0

    assert features.depth == len(queue)
    assert math.isclose(features.mmr_variance, variance, rel_tol=1e-9, abs_tol=1e-6)
    assert math.isclose(features.average_wait, average, rel_tol=1e-9, abs_tol=1e-6)


# ---------------------------------------------------------------- clock and arrivals


def test_new_simulator_starts_empty_at_time_zero():
    sim = new_sim()

    assert sim.now == 0
    assert list(sim.queue) == []


def test_tick_on_an_empty_queue_has_zero_features_and_no_match():
    report = new_sim().tick()

    assert report.features.depth == 0
    assert report.features.mmr_variance == 0
    assert report.features.average_wait == 0
    assert report.arrived == []
    assert report.matches == []
    assert report.results == []


@common
@given(seed=seeds, arrivals=arrival_counts, tick=tick_lengths)
def test_each_tick_advances_the_clock_and_adds_new_players(seed, arrivals, tick):
    sim = new_sim(seed, arrivals, tick)
    seen = set()

    for number in range(1, 5):
        report = sim.tick()

        assert sim.now == report.now == number * tick
        assert len(report.arrived) == arrivals
        assert all(p.queued_at == report.now for p in report.arrived)
        new_ids = {p.id for p in report.arrived}
        assert len(new_ids) == arrivals
        assert not new_ids & seen
        seen |= new_ids


# ---------------------------------------------------------------- features


@common
@given(records=st.one_of(s.feasible_queues(), s.infeasible_queues()), tick=tick_lengths)
def test_features_describe_the_whole_queue_before_matching(records, tick):
    players = s.build(queued_at_zero(records))
    sim = new_sim(tick=tick)
    sim.add(players)

    report = sim.tick()

    assert_features(report.features, players, report.now)


@common
@given(seed=seeds, arrivals=arrival_counts, tick=tick_lengths)
def test_features_stay_correct_over_many_ticks(seed, arrivals, tick):
    sim = new_sim(seed, arrivals, tick)

    for _ in range(8):
        before = list(sim.queue)
        report = sim.tick()

        assert_features(report.features, before + report.arrived, report.now)


# ---------------------------------------------------------------- waiting


@common
@given(ping=s.ineligible_pings, count=st.integers(1, 25), tick=tick_lengths)
def test_mm02_players_over_the_ping_cap_wait_and_their_wait_grows(ping, count, tick):
    players = good_players(count, ping_ms=ping)
    sim = new_sim(tick=tick)
    sim.add(players)

    for number in range(1, 6):
        report = sim.tick()

        assert report.matches == []
        assert report.results == []
        assert ids(sim.queue) == ids(players)
        assert report.features.average_wait == number * tick


def test_wait_is_counted_from_when_each_player_joined():
    sim = new_sim(tick=5.0)
    sim.add(good_players(2))
    sim.tick()
    sim.tick()
    sim.add(good_players(2, start=2, queued_at=sim.now))

    report = sim.tick()

    assert report.features.average_wait == 10.0  # waits of 15, 15, 5 and 5 seconds


@common
@given(records=s.infeasible_queues())
def test_mm03_with_no_legal_ten_the_queue_is_left_unchanged(records):
    players = s.build(queued_at_zero(records))
    before = sorted(s.snapshot(players))
    sim = new_sim()
    sim.add(players)

    for _ in range(3):
        report = sim.tick()

        assert report.matches == []
        assert sorted(s.snapshot(sim.queue)) == before


def test_mm03_waiting_players_are_matched_once_enough_have_arrived():
    sim = new_sim(tick=5.0)
    sim.add(good_players(9))
    assert sim.tick().matches == []

    sim.add(good_players(1, start=9, queued_at=sim.now))
    report = sim.tick()

    assert len(report.matches) == 1
    assert list(sim.queue) == []


# ---------------------------------------------------------------- matching


@common
@given(good=st.integers(0, 35), bad=st.integers(0, 8))
def test_mm01_mm02_a_tick_forms_every_match_it_can(good, bad):
    waiting = good_players(good) + good_players(bad, start=good, ping_ms=60.0)
    sim = new_sim()
    sim.add(waiting)

    report = sim.tick()

    assert len(report.matches) == good // 10
    for match in report.matches:
        assert set(match.slots) == {(team, role) for team in (0, 1) for role in s.ROLES}
    used = matched(report)
    assert len({p.id for p in used}) == len(used)
    assert all(s.eligible(p) for p in used)
    assert len(sim.queue) == good % 10 + bad
    assert ids(used + list(sim.queue)) == ids(waiting)


@common
@given(seed=seeds, arrivals=arrival_counts)
def test_mm01_mm02_nobody_is_lost_or_matched_twice_over_time(seed, arrivals):
    sim = new_sim(seed, arrivals)
    already_matched = set()

    for _ in range(8):
        before = list(sim.queue)
        report = sim.tick()
        used = matched(report)

        assert all(s.eligible(p) for p in used)
        assert all(len({p.id for p in m.slots.values()}) == 10 for m in report.matches)
        assert ids(used + list(sim.queue)) == ids(before + report.arrived)
        assert not already_matched & {p.id for p in used}
        already_matched |= {p.id for p in used}
        # Nothing more could be matched: fewer than 10 eligible, or too far apart in skill (MM-21).
        left = s.build([{**vars(p), "comfort": dict(p.comfort)} for p in sim.queue])
        assert not s.pools(left)


# ---------------------------------------------------------------- leaving


def test_mm16_a_player_who_leaves_is_not_matched():
    sim = new_sim()
    sim.add(good_players(11))

    sim.leave("p03")
    report = sim.tick()

    assert len(report.matches) == 1
    assert "p03" not in {p.id for p in matched(report)}
    assert list(sim.queue) == []


@common
@given(leaver=st.integers(0, 9))
def test_mm16_leaving_can_leave_too_few_for_a_match(leaver):
    sim = new_sim()
    sim.add(good_players(10))

    sim.leave(f"p{leaver:02d}")
    report = sim.tick()

    assert report.matches == []
    assert report.features.depth == 9
    assert f"p{leaver:02d}" not in {p.id for p in sim.queue}


# ---------------------------------------------------------------- repeatability


def trace(sim, ticks=6):
    """Everything a run produced, in a comparable form."""
    out = []
    for _ in range(ticks):
        report = sim.tick()
        out.append(
            (
                report.now,
                s.snapshot(report.arrived),
                (
                    report.features.depth,
                    # Rounded: summing in another order may change the last bit.
                    round(report.features.mmr_variance, 6),
                    round(report.features.average_wait, 6),
                ),
                [s.slot_ids(match) for match in report.matches],
                report.results,
            )
        )
    return out


@common
@given(seed=seeds, arrivals=arrival_counts)
def test_mm07_the_same_seed_gives_the_same_run(seed, arrivals):
    random.seed(1)
    first = trace(new_sim(seed, arrivals))
    random.seed(2)  # the global generator must not matter
    second = trace(new_sim(seed, arrivals))

    assert first == second


def test_mm07_the_run_depends_on_the_seed():
    assert trace(new_sim(1, arrivals=12)) != trace(new_sim(2, arrivals=12))


@common
@given(records=s.feasible_queues(), seed=seeds, data=st.data())
def test_mm07_the_order_players_are_added_in_does_not_matter(records, seed, data):
    records = queued_at_zero(records)
    shuffled = data.draw(st.permutations(records))
    first, second = new_sim(seed), new_sim(seed)
    first.add(s.build(records))
    second.add(s.build(shuffled))

    assert trace(first, ticks=2) == trace(second, ticks=2)
