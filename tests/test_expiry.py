"""MM-20: a player who can never be matched stops waiting after the waiting limit."""

import api_support as a
import support as s

LIMIT = 600  # seconds, the default waiting limit


def stuck(index, ping_ms=75.0):
    return s.record(index, ping_ms=ping_ms)


def queue_ids(service):
    return set(service.redis.hkeys("mm:queue")) if service.redis.exists("mm:queue") else set()


def ids(raw):
    return {i.decode() if isinstance(i, bytes) else i for i in raw}


def test_mm20_a_stuck_player_is_removed_after_the_limit_and_reported():
    service = a.Service()
    service.join(stuck(1))
    service.clock.now += LIMIT + 1

    report = service.tick()

    assert report["expired"] == ["p01"]
    assert ids(queue_ids(service)) == set()


def test_mm20_nobody_is_removed_at_or_before_the_limit():
    service = a.Service()
    service.join(stuck(1))
    service.clock.now += LIMIT

    report = service.tick()

    assert report["expired"] == []
    assert ids(queue_ids(service)) == {"p01"}


def test_mm20_a_matchable_player_is_never_removed_for_waiting():
    service = a.Service()
    service.join_all(a.good_records(4))  # too few for a match, so they keep waiting
    service.clock.now += 10 * LIMIT

    report = service.tick()

    assert report["expired"] == []
    assert len(ids(queue_ids(service))) == 4


def test_mm20_stuck_players_are_removed_even_when_a_match_forms():
    service = a.Service()
    service.join(stuck(50))
    service.join_all(a.good_records(10))
    service.clock.now += LIMIT + 1

    report = service.tick()

    assert report["expired"] == ["p50"]
    assert len(report["matches"]) == 1
    assert "p50" not in ids(queue_ids(service))


def test_mm20_removing_a_player_does_not_touch_the_bandit():
    service = a.Service()
    service.join(stuck(1))
    before = service.redis.get("mm:bandit")
    service.clock.now += LIMIT + 1

    service.tick()

    assert service.redis.get("mm:bandit") == before
