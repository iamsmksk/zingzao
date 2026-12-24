"""Helpers for the API tests.

spec.md names `matchmaker/api.py` but no functions or request shapes, so these tests fix them:

    matchmaker.api
        create_app(redis, *, seed=0, clock=time.time) -> FastAPI
            redis: a synchronous redis-py client (responses are bytes). All state lives there: the
            queue, the matches and the bandit, including its random generator. Apps built on the
            same server share it, and a new app carries on where the old one stopped.
            clock: returns the time in seconds; used for queued_at and the average wait.
        load_bandit(redis) -> object with .A (4, 4, 4) and .b (4, 4) as stored; I and 0 at first

    POST /queue                 {"id", "mmr", "ping_ms" (may be null), "comfort": {role: 0..1}}
                                2xx; 409 if the id is already queued; 422 if the body is invalid
    DELETE /queue/{id}          2xx; an id that is not queued gives 2xx or 404
    POST /tick                  200 {"matches": [match id, ...], "arm": 0..3, "propensity": p}
                                forms every match it can; arm and propensity are only required
                                when a match was formed. A tick that loses a race may give 409.
    GET /matches/{id}           200 {"match_id", "teams": [{role: player id}, {role: player id}]}
                                404 if unknown
    POST /matches/{id}/feedback {"player_id", "ranking": [first, second]}
                                the ranking has the shape of one simulator ranking; 404 for an
                                unknown match, 4xx for a player who is not in it
    POST /matches/{id}/result   {"status": "finished"} or
                                {"status": "disconnected", "disconnected": [player id, ...]}
                                404 for an unknown match

The bandit learns when "finished" is reported, from the rankings received by then. With no valid
ranking there is no update and the match stays waiting.

The tests use a real Redis server: REDIS_URL, or database 15 on this computer. That database is
emptied every time a Service is created, so never point REDIS_URL at data you want to keep, and
do not run two test runs against one database at once. If Redis cannot be reached the tests fail.

`matchmaker.api` is loaded before FastAPI's test client and redis, so while the module is
missing that is the only reason a test fails.
"""

import json
import math
import os
import time
from types import SimpleNamespace

import support as s
from hypothesis import strategies as st

THIS, FAIR = s.RANKING_ITEMS

DEFAULT_REDIS_URL = "redis://127.0.0.1:6379/15"


def redis_url():
    return os.environ.get("REDIS_URL", DEFAULT_REDIS_URL)


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def connect(client_class=None):
    """A new client, with its own connections, on the test database."""
    import redis

    return (client_class or redis.Redis).from_url(redis_url(), socket_connect_timeout=2)


def empty_database(client):
    """Flush the test database, or fail the test if Redis cannot be used."""
    import pytest
    from redis.exceptions import RedisError

    # The service you run by hand uses database 0, so wiping it would delete real data.
    database = client.connection_pool.connection_kwargs.get("db", 0)
    if database == 0 and not os.environ.get("MATCHMAKER_TESTS_MAY_WIPE_DB0"):
        pytest.fail(
            f"Refusing to wipe Redis database 0 ({redis_url()}): the running service uses it. "
            "Point REDIS_URL at another database, such as redis://127.0.0.1:6379/15, or set "
            "MATCHMAKER_TESTS_MAY_WIPE_DB0=1 if you really mean it.",
            pytrace=False,
        )
    try:
        client.flushdb()
    except RedisError as error:
        pytest.fail(
            f"Cannot reach Redis at {redis_url()}: {error}. "
            "Start Redis (for example `docker run --rm -p 6379:6379 redis:7`) "
            "or set REDIS_URL to a running server.",
            pytrace=False,
        )


def slow_redis(delay):
    """A client that pauses after every round trip, so that racing requests really overlap."""
    import redis

    def pausing(call):
        def wrapped(*args, **kwargs):
            result = call(*args, **kwargs)
            time.sleep(delay)
            return result

        return wrapped

    class SlowRedis(redis.Redis):
        def execute_command(self, *args, **options):
            return pausing(super().execute_command)(*args, **options)

        def pipeline(self, *args, **kwargs):
            pipe = super().pipeline(*args, **kwargs)
            pipe.execute = pausing(pipe.execute)
            pipe.immediate_execute_command = pausing(pipe.immediate_execute_command)
            return pipe

    return connect(SlowRedis)


class Service:
    """An emptied Redis database and the apps running against it."""

    def __init__(self, seed=0, delay=0.0):
        self.api = s.load("api")  # first: the module under test

        self.seed = seed
        self.delay = delay
        self.clock = Clock()
        self.redis = connect()
        empty_database(self.redis)
        self.client = self.new_client()

    def new_app(self):
        redis = slow_redis(self.delay) if self.delay else connect()
        return self.api.create_app(redis, seed=self.seed, clock=self.clock)

    def new_client(self, app=None):
        from fastapi.testclient import TestClient

        return TestClient(app if app is not None else self.new_app())

    def model(self):
        return s.model(self.api.load_bandit(self.redis))

    def join(self, record):
        return self.client.post("/queue", json=body(record))

    def join_all(self, records):
        for record in records:
            response = self.join(record)
            assert response.is_success, response.text

    def leave(self, player_id):
        return self.client.delete(f"/queue/{player_id}")

    def tick(self):
        response = self.client.post("/tick")
        assert response.status_code == 200, response.text
        return response.json()

    def match(self, match_id):
        response = self.client.get(f"/matches/{match_id}")
        assert response.status_code == 200, response.text
        return response.json()

    def players_of(self, match_id):
        return [pid for team in self.match(match_id)["teams"] for pid in team.values()]

    def matched(self, report):
        """Every player id in the tick's matches, repeats kept."""
        return [pid for match_id in report["matches"] for pid in self.players_of(match_id)]

    def feedback(self, match_id, player_id, ranking):
        return self.client.post(
            f"/matches/{match_id}/feedback", json={"player_id": player_id, "ranking": ranking}
        )

    def rank_all(self, match_id, first_places):
        """All 10 players rank; `first_places` of them put "this match" first."""
        for i, player_id in enumerate(self.players_of(match_id)):
            ranking = [THIS, FAIR] if i < first_places else [FAIR, THIS]
            response = self.feedback(match_id, player_id, ranking)
            assert response.is_success, response.text

    def finish(self, match_id):
        return self.client.post(f"/matches/{match_id}/result", json={"status": "finished"})

    def disconnect(self, match_id, player_ids):
        return self.client.post(
            f"/matches/{match_id}/result",
            json={"status": "disconnected", "disconnected": list(player_ids)},
        )

    def one_match(self, records=None):
        """Queue the records (10 good players by default) and tick once: (match id, report)."""
        self.join_all(records if records is not None else good_records(10))
        report = self.tick()
        (match_id,) = report["matches"]
        return match_id, report


# ---------------------------------------------------------------- UI endpoints (docs/ui-spec.md)


def ok(response):
    """The JSON of a 200 response. The UI tests call this before they check anything else."""
    assert response.status_code == 200, (
        f"{response.request.method} {response.request.url.path} -> "
        f"{response.status_code}: {response.text}"
    )
    return response.json()


def database(client):
    """Every key in the test database with its value, to show that a request changed nothing."""
    read = {
        b"string": client.get,
        b"hash": client.hgetall,
        b"set": client.smembers,
        b"list": lambda key: client.lrange(key, 0, -1),
        b"zset": lambda key: client.zrange(key, 0, -1, withscores=True),
        b"stream": client.xrange,
    }
    return {key: (kind, read[kind](key)) for key in client.scan_iter() for kind in [client.type(key)]}


def match_ids(client):
    """The id of every match stored, not only the 20 that /api/state shows."""
    return [key.decode().removeprefix("mm:match:") for key in client.scan_iter("mm:match:*")]


def recording_redis(joins):
    """A client that appends to `joins` every player record written into the queue hash."""
    import redis

    def text(value):
        return value.decode() if isinstance(value, bytes) else str(value)

    def note(args, result):
        command = text(args[0]).upper()
        if command not in ("HSET", "HSETNX", "HMSET") or text(args[1]) != "mm:queue":
            return
        if command == "HSETNX" and not result:
            return  # refused: the id was already queued
        joins.extend(json.loads(value) for value in args[3::2])

    class RecordingRedis(redis.Redis):
        def execute_command(self, *args, **options):
            result = super().execute_command(*args, **options)
            note(args, result)
            return result

        def pipeline(self, *args, **kwargs):
            pipe = super().pipeline(*args, **kwargs)
            execute = pipe.execute

            def recording_execute(*a, **k):
                commands = [command[0] for command in pipe.command_stack]
                results = execute(*a, **k)
                for command, result in zip(commands, results):
                    note(command, result)
                return results

            pipe.execute = recording_execute
            return pipe

    return connect(RecordingRedis)


def body(record):
    return {key: record[key] for key in ("id", "mmr", "ping_ms", "comfort")}


def good_records(count, start=0):
    return [s.record(i, mmr=1400 + 20 * (i % 10)) for i in range(start, start + count)]


def as_players(records):
    """Objects the oracles in support.py accept, without importing the library."""
    return [SimpleNamespace(**r) for r in records]


def _sendable(records):
    """JSON has no NaN or infinity, so those pings become null."""
    return [
        {**r, "ping_ms": None}
        if r["ping_ms"] is not None and not math.isfinite(r["ping_ms"])
        else r
        for r in records
    ]


feasible_queues = s.feasible_queues().map(_sendable)
infeasible_queues = s.infeasible_queues().map(_sendable)
queues = st.one_of(feasible_queues, infeasible_queues, s.boundary_queues().map(_sendable))
