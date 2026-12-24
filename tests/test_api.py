"""API: joining, leaving, ticking and reading matches.

Covers MM-01, MM-02, MM-03, MM-04, MM-08, MM-09 and MM-16 through the service. The interface is
described in api_support.py.
"""

import math

import api_support as a
import pytest
import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None, max_examples=25)
seeds = st.integers(0, 2**32 - 1)


@common
@given(records=a.feasible_queues)
def test_mm01_a_match_read_from_the_api_has_two_full_teams(records):
    service = a.Service()
    service.join_all(records)

    report = service.tick()

    (match_id,) = report["matches"]  # at most 14 eligible players, so exactly one match
    match = service.match(match_id)
    assert match["match_id"] == match_id
    first, second = match["teams"]
    assert set(first) == set(second) == set(s.ROLES)
    ids = [*first.values(), *second.values()]
    assert len(set(ids)) == 10
    assert set(ids) <= {r["id"] for r in records}


def test_mm01_one_tick_forms_every_match_it_can():
    service = a.Service()
    service.join_all(a.good_records(23))

    report = service.tick()

    assert len(set(report["matches"])) == len(report["matches"]) == 2
    assert len(set(service.matched(report))) == 20


def test_mm01_matched_players_leave_the_queue():
    service = a.Service()
    service.one_match()

    assert service.tick()["matches"] == []


@common
@given(records=a.queues)
def test_mm02_players_at_or_over_the_ping_cap_are_never_matched(records):
    service = a.Service()
    service.join_all(records)
    allowed = {p.id for p in a.as_players(records) if s.eligible(p)}

    report = service.tick()

    assert set(service.matched(report)) <= allowed
    assert len(report["matches"]) == len(allowed) // 10


@common
@given(records=a.infeasible_queues)
def test_mm03_with_no_legal_ten_nothing_is_matched_and_the_queue_is_kept(records):
    service = a.Service()
    service.join_all(records)

    assert service.tick()["matches"] == []

    # Top the eligible players up to exactly 10: a match then needs every one who was waiting.
    waiting = [p.id for p in a.as_players(records) if s.eligible(p)]
    extra = a.good_records(10 - len(waiting), start=50)
    service.join_all(extra)
    report = service.tick()

    assert sorted(service.matched(report)) == sorted(waiting + [r["id"] for r in extra])


@common
@given(records=a.feasible_queues, seed=seeds)
def test_mm04_the_tick_uses_the_weights_of_the_chosen_arm(records, seed):
    service = a.Service(seed=seed)
    match_id, report = service.one_match(records)
    players = a.as_players(records)
    by_id = {p.id: p for p in players}
    weights = s.ARMS[report["arm"]]
    placed = {
        (role, player_id)
        for team in service.match(match_id)["teams"]
        for role, player_id in team.items()
    }
    chosen = {player_id for _, player_id in placed}

    # Costs are measured against the mean of the skill pool the match came from (MM-21).
    totals = [
        sum(s.cost(by_id[player_id], role, weights, s.eligible_mean_mmr(pool)) for role, player_id in placed)
        for pool in s.pools(players)
        if chosen <= {p.id for p in pool}
    ]

    assert any(math.isclose(t, s.lowest_cost(players, weights), abs_tol=1e-9) for t in totals)


@common
@given(seed=seeds)
def test_mm09_a_tick_reports_the_arm_and_its_propensity(seed):
    service = a.Service(seed=seed)

    _, report = service.one_match()

    assert report["arm"] in range(4)
    assert 0.01 <= report["propensity"] <= 1


def test_mm08_an_id_already_queued_is_rejected_and_the_first_entry_kept():
    service = a.Service()
    records = a.good_records(10)
    service.join_all(records)

    response = service.join({**records[0], "ping_ms": 500.0})

    assert response.status_code == 409
    (match_id,) = service.tick()["matches"]
    assert sorted(service.players_of(match_id)) == [r["id"] for r in records]


def _without(key):
    return {k: v for k, v in a.body(s.record(0)).items() if k != key}


@pytest.mark.parametrize(
    "body",
    [
        _without("id"),
        _without("mmr"),
        _without("comfort"),
        {**a.body(s.record(0)), "mmr": "high"},
        {**a.body(s.record(0)), "comfort": {"top": 0.5}},
        {**a.body(s.record(0)), "comfort": {role: 1.5 for role in s.ROLES}},
        {**a.body(s.record(0)), "comfort": {role: -0.1 for role in s.ROLES}},
    ],
)
def test_a_bad_join_is_rejected_and_queues_nobody(body):
    service = a.Service()

    response = service.client.post("/queue", json=body)

    assert response.status_code == 422
    # 9 more good players are still one short.
    service.join_all(a.good_records(9, start=1))
    assert service.tick()["matches"] == []


@common
@given(records=a.feasible_queues, data=st.data())
def test_mm16_a_player_who_leaves_is_not_matched(records, data):
    service = a.Service()
    service.join_all(records)
    gone = data.draw(st.sampled_from([r["id"] for r in records]))

    assert service.leave(gone).is_success
    report = service.tick()

    assert gone not in service.matched(report)


def test_mm16_leaving_can_leave_too_few_for_a_match():
    service = a.Service()
    service.join_all(a.good_records(10))

    assert service.leave("p03").is_success

    assert service.tick()["matches"] == []


def test_mm16_a_player_can_join_again_after_leaving():
    service = a.Service()
    service.join_all(a.good_records(10))
    service.leave("p03")

    service.join_all(a.good_records(1, start=3))

    assert len(service.tick()["matches"]) == 1


def test_leaving_when_not_queued_changes_nothing():
    service = a.Service()
    service.join_all(a.good_records(10))

    assert service.leave("nobody").status_code in (200, 202, 204, 404)

    assert len(service.tick()["matches"]) == 1


def test_an_unknown_match_is_not_found():
    service = a.Service()

    assert service.client.get("/matches/nope").status_code == 404


def test_the_queue_and_matches_are_shared_through_redis():
    service = a.Service()
    service.join_all(a.good_records(10))

    service.client = service.new_client()  # a second app, as after a restart
    (match_id,) = service.tick()["matches"]
    teams = service.match(match_id)["teams"]

    service.client = service.new_client()
    assert service.match(match_id)["teams"] == teams
    assert service.tick()["matches"] == []


def test_match_ids_are_never_reused_after_a_restart():
    service = a.Service()
    first, _ = service.one_match()

    service.client = service.new_client()
    second, _ = service.one_match(a.good_records(10, start=20))

    assert first != second
