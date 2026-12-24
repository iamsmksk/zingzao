"""MM-23: the bandit's saved state stays small however many matches have closed."""

import json

import support as s


def close_many(bandit, count):
    for i in range(count):
        match_id = f"m{i:05d}"
        bandit.register(match_id, [0.5, 0.5, 0.5, 0.5], 0, 1.0)
        bandit.record({"match_id": match_id, "rankings": {}, "disconnected": ["p01"]})


def test_mm23_the_saved_state_does_not_grow_with_closed_matches():
    bandit = s.load("bandit").Bandit(0)
    close_many(bandit, 300)
    size_after_300 = len(json.dumps(bandit.to_state()))

    close_many_more = range(300, 3000)
    for i in close_many_more:
        match_id = f"m{i:05d}"
        bandit.register(match_id, [0.5, 0.5, 0.5, 0.5], 0, 1.0)
        bandit.record({"match_id": match_id, "rankings": {}, "disconnected": ["p01"]})

    assert len(json.dumps(bandit.to_state())) <= size_after_300 + 200
    assert len(bandit.to_state()["closed"]) <= 200


def test_mm23_a_recently_closed_id_is_still_refused_and_an_old_one_changes_nothing():
    bandit = s.load("bandit").Bandit(0)
    close_many(bandit, 400)

    for recent in ("m00399", "m00300"):
        try:
            bandit.register(recent, [0.5, 0.5, 0.5, 0.5], 0, 1.0)
        except ValueError:
            continue
        raise AssertionError(recent + " was accepted again")

    before = json.dumps(bandit.to_state())
    rankings = {"p01": ["this", "fair"]}
    assert bandit.record({"match_id": "m00000", "rankings": rankings, "disconnected": []}) is False
    assert json.dumps(bandit.to_state()) == before


def test_mm23_the_closed_ids_survive_a_save_and_load_in_order():
    bandit = s.load("bandit").Bandit(0)
    close_many(bandit, 250)

    again = s.load("bandit").Bandit.from_state(json.loads(json.dumps(bandit.to_state())))

    assert again.to_state()["closed"] == bandit.to_state()["closed"]
