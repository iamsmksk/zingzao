"""API: feedback, results, the bandit state in Redis and concurrent ticks.

Covers MM-10, MM-11, MM-14, MM-15 and MM-17 through the service. The interface is described in
api_support.py.
"""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import api_support as a
import numpy as np
import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None, max_examples=25)
seeds = st.integers(0, 2**32 - 1)
disconnect_positions = st.lists(st.integers(0, 9), min_size=1, max_size=3, unique=True)

# Rankings that are tied, incomplete, repeated or unknown.
INVALID_RANKINGS = [
    [],
    [a.THIS],
    [a.FAIR],
    [a.THIS, a.THIS],
    [a.FAIR, a.FAIR],
    [a.THIS, a.FAIR, a.THIS],
    [[a.THIS, a.FAIR]],
    [a.THIS, "another match"],
]


def pristine():
    return np.stack([np.eye(4)] * 4), np.zeros((4, 4))


def assert_one_update(model, report, first_places, rankings=10):
    """A = I + w x x^T and b = w r x for the chosen arm; the other arms are untouched."""
    A, b = model
    arm = report["arm"]
    for other in set(range(4)) - {arm}:
        assert np.array_equal(A[other], np.eye(4))
        assert np.array_equal(b[other], np.zeros(4))
    added = A[arm] - np.eye(4)
    weight = min(1 / report["propensity"], 10)
    assert np.isclose(added[0, 0], weight)  # x starts with 1, so this is w
    x = added[0] / weight
    assert np.allclose(added, weight * np.outer(x, x))
    assert np.allclose(b[arm], weight * s.expected_reward(first_places, rankings) * x)


def test_the_stored_bandit_starts_as_identity_and_zero():
    service = a.Service()

    assert s.same_model(service.model(), pristine())


@common
@given(seed=seeds, first_places=st.integers(0, 10))
def test_mm11_a_finished_match_teaches_the_chosen_arm(seed, first_places):
    service = a.Service(seed=seed)
    match_id, report = service.one_match()
    service.rank_all(match_id, first_places)
    assert s.same_model(service.model(), pristine())  # nothing until the result

    assert service.finish(match_id).is_success

    assert_one_update(service.model(), report, first_places)


def test_mm10_the_context_and_clipped_weight_come_from_the_queue_at_the_tick():
    service = a.Service()
    records = a.good_records(10)
    service.join_all(records)
    service.clock.now += 60
    report = service.tick()
    (match_id,) = report["matches"]
    service.rank_all(match_id, 10)

    service.finish(match_id)

    variance = np.var([r["mmr"] for r in records])
    x = np.array([1, 10 / 100, variance / 250_000, 60 / 300])
    weight = min(1 / report["propensity"], 10)
    A, _ = service.model()
    assert np.allclose(A[report["arm"]], np.eye(4) + weight * np.outer(x, x))


@common
@given(
    seed=seeds,
    valid=st.lists(st.booleans(), max_size=7),
    invalid=st.lists(st.sampled_from(INVALID_RANKINGS), max_size=3),
)
def test_mm11_only_valid_rankings_count(seed, valid, invalid):
    service = a.Service(seed=seed)
    match_id, report = service.one_match()
    players = service.players_of(match_id)
    for player_id, this_first in zip(players, valid):
        ranking = [a.THIS, a.FAIR] if this_first else [a.FAIR, a.THIS]
        assert service.feedback(match_id, player_id, ranking).is_success
    for player_id, ranking in zip(players[len(valid) :], invalid):
        # Accepting and ignoring it, or rejecting it, are both fine.
        assert service.feedback(match_id, player_id, ranking).status_code < 500

    assert service.finish(match_id).status_code < 500

    if valid:
        assert_one_update(service.model(), report, sum(valid), len(valid))
    else:
        assert s.same_model(service.model(), pristine())


def test_mm11_a_player_who_sends_feedback_twice_counts_once():
    service = a.Service()
    match_id, report = service.one_match()
    first, second = service.players_of(match_id)[:2]
    for _ in range(3):
        service.feedback(match_id, first, [a.THIS, a.FAIR])
    service.feedback(match_id, second, [a.FAIR, a.THIS])

    service.finish(match_id)

    assert_one_update(service.model(), report, 1, 2)


def test_mm11_feedback_from_outside_the_match_is_rejected_and_does_not_count():
    service = a.Service()
    match_id, _ = service.one_match()

    response = service.feedback(match_id, "stranger", [a.THIS, a.FAIR])

    assert 400 <= response.status_code < 500
    service.finish(match_id)
    assert s.same_model(service.model(), pristine())


def test_mm11_a_match_with_no_ranking_keeps_waiting_for_a_result():
    service = a.Service()
    match_id, report = service.one_match()
    assert service.finish(match_id).status_code < 500
    assert s.same_model(service.model(), pristine())

    service.rank_all(match_id, 7)
    assert service.finish(match_id).is_success

    assert_one_update(service.model(), report, 7)


@common
@given(seed=seeds, first_places=st.integers(0, 10), gone=disconnect_positions)
def test_mm14_a_disconnect_never_updates_the_bandit(seed, first_places, gone):
    service = a.Service(seed=seed)
    match_id, _ = service.one_match()
    players = service.players_of(match_id)
    service.rank_all(match_id, first_places)

    assert service.disconnect(match_id, [players[i] for i in gone]).is_success
    assert s.same_model(service.model(), pristine())

    # The match is closed: neither later feedback nor a "finished" report counts.
    service.feedback(match_id, players[0], [a.THIS, a.FAIR])
    assert service.finish(match_id).status_code < 500
    assert s.same_model(service.model(), pristine())


@common
@given(seed=seeds, repeats=st.lists(st.booleans(), min_size=1, max_size=4), restart=st.booleans())
def test_mm15_result_once(seed, repeats, restart):
    service = a.Service(seed=seed)
    match_id, report = service.one_match()
    service.rank_all(match_id, 6)
    service.finish(match_id)
    learned = service.model()
    assert_one_update(learned, report, 6)
    if restart:
        service.client = service.new_client()

    for disconnected in repeats:
        if disconnected:
            response = service.disconnect(match_id, service.players_of(match_id)[:1])
        else:
            response = service.finish(match_id)
        assert response.status_code < 500

    assert s.same_model(service.model(), learned)


def test_mm15_an_unknown_match_id_changes_nothing():
    service = a.Service()
    match_id, report = service.one_match()
    service.rank_all(match_id, 4)

    assert service.finish("nope").status_code == 404
    assert service.disconnect("nope", ["p00"]).status_code == 404
    assert service.feedback("nope", "p00", [a.THIS, a.FAIR]).status_code == 404
    assert s.same_model(service.model(), pristine())

    # The real match is untouched.
    service.finish(match_id)
    assert_one_update(service.model(), report, 4)


def test_pending_matches_and_feedback_survive_a_restart():
    service = a.Service()
    match_id, report = service.one_match()
    service.rank_all(match_id, 9)

    service.client = service.new_client()
    assert service.finish(match_id).is_success

    assert_one_update(service.model(), report, 9)


def test_the_bandits_random_generator_is_kept_in_redis():
    def arms(restart):
        service = a.Service(seed=3)
        chosen = []
        for i in range(12):
            if restart:
                service.client = service.new_client()
            _, report = service.one_match(a.good_records(10, start=10 * i))
            chosen.append(report["arm"])
        return chosen

    unbroken = arms(restart=False)

    assert arms(restart=True) == unbroken


# ---------------------------------------------------------------- MM-17


def race(service, clients):
    """Tick on every client at the same moment; return the ids of the matches formed."""
    start = Barrier(len(clients))

    def tick(client):
        start.wait(timeout=10)
        return client.post("/tick")

    with ThreadPoolExecutor(len(clients)) as pool:
        responses = list(pool.map(tick, clients))

    formed = []
    for response in responses:
        assert response.status_code in (200, 409), response.text
        if response.status_code == 200:
            formed += response.json()["matches"]
    return formed


def assert_nobody_matched_twice(service, formed):
    assert formed, "no tick formed a match"
    assert len(set(formed)) == len(formed)
    players = [pid for match_id in formed for pid in service.players_of(match_id)]
    assert len(set(players)) == len(players)


def test_concurrent_ticks():
    """MM-17: two ticks racing on one app never put a player in two matches."""
    for _ in range(3):
        service = a.Service(delay=0.005)
        service.join_all(a.good_records(14))  # enough for one match, not two
        app = service.new_app()

        formed = race(service, [service.new_client(app) for _ in range(4)])

        assert_nobody_matched_twice(service, formed)


def test_mm17_ticks_from_separate_app_instances_never_share_a_player():
    """Two processes share only Redis, so a lock held in memory is not enough."""
    for _ in range(3):
        service = a.Service(delay=0.005)
        service.join_all(a.good_records(14))

        formed = race(service, [service.new_client() for _ in range(4)])

        assert_nobody_matched_twice(service, formed)
