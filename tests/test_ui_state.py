"""UI read endpoints: GET /api/state and GET /api/bandit (docs/ui-spec.md)."""

from dataclasses import replace
from statistics import fmean

import api_support as a
import pytest
import support as s

COUNTERS = ("queued", "matches", "finished", "disconnected", "ping_cap_violations", "expired")


def state(service):
    return a.ok(service.client.get("/api/state"))


def bandit(service):
    return a.ok(service.client.get("/api/bandit"))


def weights_of(arm):
    return pytest.approx(dict(zip(("skill", "ping", "role"), s.ARMS[arm])))


def test_state_of_an_empty_service():
    service = a.Service()

    assert state(service) == {
        "queue": [],
        "matches": [],
        "counters": dict.fromkeys(COUNTERS, 0),
    }


def test_state_lists_the_queue_with_waits_and_the_over_cap_mark():
    service = a.Service()
    records = [
        s.record(0, mmr=1200, ping_ms=59.999),
        s.record(1, mmr=1300, ping_ms=60.0),
        s.record(2, mmr=1400, ping_ms=None),
        s.record(3, mmr=1500, ping_ms=140.0),
    ]
    service.join_all(records)
    service.clock.now += 42

    queue = {player["id"]: player for player in state(service)["queue"]}

    assert set(queue) == {r["id"] for r in records}
    for r in records:
        player = queue[r["id"]]
        assert set(player) == {"id", "mmr", "ping_ms", "wait_s", "over_cap"}
        assert (player["mmr"], player["ping_ms"]) == (r["mmr"], r["ping_ms"])
        assert player["wait_s"] == pytest.approx(42)
        assert isinstance(player["over_cap"], bool)
    assert queue["p00"]["over_cap"] is False
    assert queue["p01"]["over_cap"] is True
    assert queue["p03"]["over_cap"] is True


def test_state_shows_a_match_with_teams_averages_gap_and_the_chosen_weights():
    service = a.Service()
    records = [s.record(i, mmr=1000 + 55 * i) for i in range(10)]
    match_id, report = service.one_match(records)
    mmr = {r["id"]: r["mmr"] for r in records}

    (match,) = state(service)["matches"]

    assert set(match) == {"id", "status", "teams", "avg_mmr", "mmr_gap", "arm", "weights"}
    assert match["id"] == match_id
    assert match["status"] in ("pending", "waiting")
    assert match["teams"] == service.match(match_id)["teams"]
    averages = [fmean(mmr[pid] for pid in team.values()) for team in match["teams"]]
    assert match["avg_mmr"] == pytest.approx(averages)
    assert match["mmr_gap"] == pytest.approx(abs(averages[0] - averages[1]))
    assert match["arm"] == report["arm"]
    assert match["weights"] == weights_of(report["arm"])


def test_state_counts_matches_by_status():
    service = a.Service()
    service.join_all(a.good_records(32))
    finished, disconnected, waiting = service.tick()["matches"]
    service.rank_all(finished, 6)
    assert service.finish(finished).is_success
    gone = service.players_of(disconnected)[:1]
    assert service.disconnect(disconnected, gone).is_success

    seen = state(service)

    assert seen["counters"] == {
        "queued": 2,
        "matches": 3,
        "finished": 1,
        "disconnected": 1,
        "ping_cap_violations": 0,
        "expired": 0,
    }
    statuses = {m["id"]: m["status"] for m in seen["matches"]}
    assert statuses[finished] == "finished"
    assert statuses[disconnected] == "disconnected"
    assert statuses[waiting] in ("pending", "waiting")
    assert len(seen["queue"]) == 2


def test_state_shows_the_20_newest_matches_first_and_counts_all_of_them():
    service = a.Service()
    created = []
    for i in range(22):
        service.clock.now += 1
        match_id, _ = service.one_match(a.good_records(10, start=10 * i))
        created.append(match_id)

    seen = state(service)

    assert [m["id"] for m in seen["matches"]] == created[::-1][:20]
    assert seen["counters"]["matches"] == 22


def test_state_counts_a_match_that_breaks_the_ping_cap(monkeypatch):
    """Fakes a broken matching library, so that the counter cannot simply always be 0."""
    service = a.Service()
    real_make_match = service.api.make_match

    def ignores_the_cap(players, *args, **kwargs):
        players = list(players)
        original = {p.id: p for p in players}
        pool = sorted(players, key=lambda p: p.id != "bad")
        pool = [replace(p, ping_ms=1.0) if p.id == "bad" else p for p in pool[:10]]
        match = real_make_match(pool, *args, **kwargs)
        if hasattr(match, "slots"):
            match.slots = {slot: original[p.id] for slot, p in match.slots.items()}
        return match

    monkeypatch.setattr(service.api, "make_match", ignores_the_cap)
    service.join_all([*a.good_records(10), {**s.record(99, ping_ms=60.0), "id": "bad"}])
    (match_id,) = service.tick()["matches"]
    assert "bad" in service.players_of(match_id)

    assert state(service)["counters"]["ping_cap_violations"] == 1


def test_bandit_of_an_empty_service():
    service = a.Service()

    seen = bandit(service)

    assert set(seen) == {"arms", "updates", "history"}
    assert [arm["index"] for arm in seen["arms"]] == [0, 1, 2, 3]
    for index, arm in enumerate(seen["arms"]):
        assert set(arm) == {"index", "weights", "pulls", "share"}
        assert arm["weights"] == weights_of(index)
        assert (arm["pulls"], arm["share"]) == (0, 0)
    assert seen["updates"] == 0
    assert seen["history"] == []


def test_bandit_reports_pulls_shares_and_history_in_tick_order():
    service = a.Service(seed=3)
    chosen = [service.one_match(a.good_records(10, start=10 * i))[1]["arm"] for i in range(12)]

    seen = bandit(service)

    assert seen["history"] == chosen
    for arm in seen["arms"]:
        assert arm["pulls"] == chosen.count(arm["index"])
        assert arm["share"] == pytest.approx(chosen.count(arm["index"]) / len(chosen))


def test_bandit_updates_count_finished_matches_and_never_disconnected_ones():
    service = a.Service()
    service.join_all(a.good_records(30))
    finished, disconnected, _ = service.tick()["matches"]
    assert bandit(service)["updates"] == 0

    service.rank_all(finished, 6)
    assert service.finish(finished).is_success
    assert bandit(service)["updates"] == 1

    service.rank_all(disconnected, 6)
    assert service.disconnect(disconnected, service.players_of(disconnected)[:1]).is_success
    assert service.finish(disconnected).is_success
    assert bandit(service)["updates"] == 1


def test_bandit_history_keeps_only_the_last_200_ticks():
    service = a.Service()
    chosen = [service.one_match(a.good_records(10, start=10 * i))[1]["arm"] for i in range(205)]

    seen = bandit(service)

    assert seen["history"] == chosen[-200:]
    assert sum(arm["pulls"] for arm in seen["arms"]) == 205


@pytest.mark.parametrize("path", ["/api/state", "/api/bandit"])
def test_reading_an_empty_service_does_not_change_redis(path):
    service = a.Service()

    a.ok(service.client.get(path))

    assert a.database(service.redis) == {}


@pytest.mark.parametrize("path", ["/api/state", "/api/bandit"])
def test_reading_a_busy_service_does_not_change_redis(path):
    service = a.Service()
    service.join_all(a.good_records(23))
    finished, pending = service.tick()["matches"]
    service.rank_all(finished, 4)
    assert service.finish(finished).is_success
    service.rank_all(pending, 4)
    before = a.database(service.redis)

    a.ok(service.client.get(path))
    a.ok(service.client.get(path))

    assert a.database(service.redis) == before


def test_expired_counter_counts_players_dropped_by_the_waiting_limit():
    service = a.Service()
    service.join(s.record(1, ping_ms=75.0))
    service.join(s.record(2, ping_ms=80.0))
    service.clock.now += 601

    assert service.tick()["expired"] == ["p01", "p02"]

    seen = state(service)
    assert seen["counters"]["expired"] == 2
    assert seen["counters"]["queued"] == 0
    service.tick()
    assert state(service)["counters"]["expired"] == 2
