"""UI demo endpoints: POST /api/demo/players and /api/demo/play, and what must hold after them."""

import api_support as a
import pytest
import support as s

PLAYERS = "/api/demo/players"
PLAY = "/api/demo/play"


def add(service, **request):
    return a.ok(service.client.post(PLAYERS, json=request))


def play(service, ticks):
    return a.ok(service.client.post(PLAY, json={"ticks": ticks}))


def state(service):
    return a.ok(service.client.get("/api/state"))


def drawn(service):
    """What the queued players look like, without their ids."""
    return sorted((p["mmr"], p["ping_ms"]) for p in state(service)["queue"])


@pytest.mark.parametrize("count", [1, 10, 50])
def test_demo_players_queues_that_many_new_players(count):
    service = a.Service()

    reply = add(service, count=count, seed=5)

    assert set(reply) == {"added"}
    assert len(set(reply["added"])) == len(reply["added"]) == count
    assert sorted(p["id"] for p in state(service)["queue"]) == sorted(reply["added"])


def test_demo_players_can_be_added_again_with_the_same_seed_without_losing_any():
    service = a.Service()
    service.join_all(a.good_records(3))

    first = add(service, count=10, seed=5)["added"]
    second = add(service, count=10, seed=5)["added"]

    everyone = [r["id"] for r in a.good_records(3)] + first + second
    assert len(set(everyone)) == 23
    assert sorted(p["id"] for p in state(service)["queue"]) == sorted(everyone)


def test_demo_players_with_the_same_seed_are_the_same_players():
    first = a.Service()
    add(first, count=20, seed=11)
    one = drawn(first)

    second = a.Service()
    add(second, count=20, seed=11)

    assert drawn(second) == one


def test_demo_players_with_another_seed_are_other_players():
    first = a.Service()
    add(first, count=20, seed=11)
    one = drawn(first)

    second = a.Service()
    add(second, count=20, seed=12)

    assert drawn(second) != one


def test_demo_players_does_not_need_a_seed():
    service = a.Service()

    assert len(add(service, count=4)["added"]) == 4


def test_demo_players_join_like_post_queue():
    service = a.Service()
    player_id = add(service, count=1, seed=1)["added"][0]

    assert service.leave(player_id).is_success
    assert state(service)["queue"] == []


@pytest.mark.parametrize(
    "request_body",
    [{"count": 0}, {"count": 51}, {"count": -1}, {"count": 2.5}, {"count": "ten"}, {}],
)
def test_demo_players_rejects_a_bad_count_with_422_and_adds_nobody(request_body):
    service = a.Service()

    response = service.client.post(PLAYERS, json=request_body)

    assert response.status_code == 422, response.text
    assert a.database(service.redis) == {}


@pytest.mark.parametrize(
    "request_body",
    [{"ticks": 0}, {"ticks": 201}, {"ticks": -1}, {"ticks": 1.5}, {"ticks": "one"}, {}],
)
def test_demo_play_rejects_bad_ticks_with_422_and_runs_nothing(request_body):
    service = a.Service()

    response = service.client.post(PLAY, json=request_body)

    assert response.status_code == 422, response.text
    assert a.database(service.redis) == {}


def test_demo_play_one_tick_is_accepted():
    service = a.Service()

    reply = play(service, 1)

    assert set(reply) == {"ticks", "matches", "finished", "disconnected"}
    assert reply["ticks"] == 1
    assert reply["matches"] == state(service)["counters"]["matches"]


def test_demo_play_200_ticks_reports_what_happened():
    service = a.Service()

    reply = play(service, 200)

    counters = state(service)["counters"]
    learned = a.ok(service.client.get("/api/bandit"))
    assert reply["ticks"] == 200
    assert reply["matches"] > 0
    assert reply["finished"] + reply["disconnected"] == reply["matches"]
    for key in ("matches", "finished", "disconnected"):
        assert counters[key] == reply[key]
    assert learned["updates"] == reply["finished"]
    assert 0 < len(learned["history"]) <= 200
    assert set(learned["history"]) <= {0, 1, 2, 3}


def test_demo_play_only_reports_and_closes_its_own_matches():
    service = a.Service()
    earlier, _ = service.one_match()
    add(service, count=50, seed=2)

    reply = play(service, 5)

    seen = state(service)
    statuses = {m["id"]: m["status"] for m in seen["matches"]}
    assert seen["counters"]["matches"] == reply["matches"] + 1
    assert statuses[earlier] in ("pending", "waiting")


def test_after_demo_play_no_player_is_lost_or_duplicated_and_the_ping_cap_holds():
    service = a.Service()
    joins = []
    app = service.api.create_app(a.recording_redis(joins), seed=0, clock=service.clock)
    client = service.new_client(app)
    service.client = client

    over_cap = [s.record(1, ping_ms=60.0), s.record(2, ping_ms=200.0), s.record(3, ping_ms=None)]
    service.join_all(over_cap)
    added = []
    for seed in range(4):
        added += add(service, count=50, seed=seed)["added"]
    before_play = len(joins)

    reply = play(service, 50)

    assert len(joins) > before_play, "no player arrived during play"
    joined = {record["id"]: record for record in joins}
    assert len(joined) == len(joins), "an id joined the queue twice"
    assert {r["id"] for r in over_cap} | set(added) <= set(joined)

    seen = state(service)
    queued = [p["id"] for p in seen["queue"]]
    matched = []
    for match_id in a.match_ids(service.redis):
        matched += service.players_of(match_id)
    assert reply["matches"] > 0
    assert len(matched) == 10 * reply["matches"]
    assert len(set(matched)) == len(matched), "a player is in two matches"
    assert not set(matched) & set(queued), "a player is both queued and matched"
    assert sorted(matched + queued) == sorted(joined), "a player was lost or invented"

    for player_id in matched:
        ping = joined[player_id]["ping_ms"]
        assert ping is not None and 0 <= ping < s.PING_CAP, (player_id, ping)
    assert {r["id"] for r in over_cap} <= set(queued)
    assert seen["counters"]["ping_cap_violations"] == 0
    assert seen["counters"]["queued"] == len(queued)
