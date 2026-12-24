"""MM-22: a player who is in an open match cannot join the queue again."""

import api_support as a
import support as s


def record_of(records, player_id):
    return next(r for r in records if r["id"] == player_id)


def test_mm22_a_player_in_an_open_match_cannot_queue_again():
    service = a.Service()
    records = a.good_records(10)
    match_id, _ = service.one_match(records)
    player = service.players_of(match_id)[0]

    response = service.join(record_of(records, player))

    assert response.status_code == 409
    assert service.redis.hlen("mm:queue") == 0


def test_mm22_after_a_ten_player_match_the_next_tick_never_reuses_anyone():
    service = a.Service()
    records = a.good_records(10)
    match_id, _ = service.one_match(records)
    for player in service.players_of(match_id):
        service.join(record_of(records, player))

    assert service.tick()["matches"] == []


def test_mm22_a_finished_match_lets_its_players_queue_again():
    service = a.Service()
    records = a.good_records(10)
    match_id, _ = service.one_match(records)
    players = service.players_of(match_id)
    service.rank_all(match_id, 5)
    assert service.finish(match_id).is_success

    for player in players:
        assert service.join(record_of(records, player)).status_code == 201


def test_mm22_a_disconnected_match_lets_its_players_queue_again():
    service = a.Service()
    records = a.good_records(10)
    match_id, _ = service.one_match(records)
    players = service.players_of(match_id)
    assert service.disconnect(match_id, players[:1]).is_success

    assert service.join(record_of(records, players[0])).status_code == 201


def test_mm22_a_match_with_no_ranking_yet_keeps_its_players_in_it():
    service = a.Service()
    records = a.good_records(10)
    match_id, _ = service.one_match(records)
    player = service.players_of(match_id)[0]
    service.finish(match_id)  # no rankings, so it stays pending

    assert service.join(record_of(records, player)).status_code == 409


def test_mm22_other_players_can_still_queue():
    service = a.Service()
    service.one_match(a.good_records(10))

    assert service.join(s.record(77)).status_code == 201


def test_mm16_leaving_when_not_queued_does_not_count_as_a_removal():
    service = a.Service()
    service.join_all(a.good_records(3))
    service.redis.delete("mm:removals")

    assert service.leave("nobody").status_code == 404

    assert service.redis.get("mm:removals") is None
    assert service.leave("p00").is_success
    assert int(service.redis.get("mm:removals")) == 1
