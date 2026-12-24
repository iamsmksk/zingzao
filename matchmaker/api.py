"""FastAPI service over the matching core, with all state in Redis (spec rule MM-17).

    uvicorn --factory matchmaker.api:app_from_env

Every change that depends on what was read is made with WATCH and MULTI, and retried if another
request got there first. So separate processes sharing one Redis are safe.

Keys:
    mm:queue          hash: player id -> player JSON
    mm:removals       counter, bumped whenever players are taken out of the queue
    mm:bandit         bandit state JSON
    mm:match:<id>     match JSON: teams and status
    mm:feedback:<id>  hash: player id -> ranking JSON
    mm:inmatch        set: players in a match that is still open (MM-22)

The page and its /api endpoints are in `ui_api.py`, which lists the keys it adds.
"""

import json
import os
import time
import uuid
from dataclasses import asdict
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator
from redis import Redis
from redis.exceptions import WatchError

from matchmaker import ui_api
from matchmaker.bandit import RANKING_ITEMS, Bandit, context
from matchmaker.core import MATCH_SIZE, ROLES, Match, NoMatch, Player, is_eligible, make_match
from matchmaker.simulator import queue_features
from matchmaker.stable import stable_teams

QUEUE = "mm:queue"
REMOVALS = "mm:removals"
BANDIT = "mm:bandit"
INMATCH = "mm:inmatch"  # set: players in a match that is still open (MM-22)
ATTEMPTS = 50  # tries before a request that keeps losing the race gets a 409
MAX_MMR = 100_000
MAX_WAIT_S = 600  # a player who cannot be matched stops waiting after this long (MM-20)


def _match_key(match_id):
    return f"mm:match:{match_id}"


def _feedback_key(match_id):
    return f"mm:feedback:{match_id}"


class Comfort(BaseModel):
    model_config = ConfigDict(extra="forbid")

    top: float = Field(ge=0, le=1, strict=True)
    jungle: float = Field(ge=0, le=1, strict=True)
    mid: float = Field(ge=0, le=1, strict=True)
    adc: float = Field(ge=0, le=1, strict=True)
    support: float = Field(ge=0, le=1, strict=True)


class JoinRequest(BaseModel):
    # An id is used in URL paths, so it cannot hold a slash.
    id: str = Field(min_length=1, max_length=64, pattern=r"^[^/]+$")
    mmr: float = Field(ge=0, le=MAX_MMR, strict=True)
    # Any finite ping is accepted; one that is missing or outside 0 to under 60 just waits.
    ping_ms: Annotated[float, Field(allow_inf_nan=False, strict=True)] | None
    comfort: Comfort

    @field_validator("id")
    @classmethod
    def not_a_dot_segment(cls, value):
        if value in (".", ".."):
            raise ValueError("id cannot be . or ..")
        return value


class FeedbackRequest(BaseModel):
    player_id: str
    ranking: list[Literal[RANKING_ITEMS]] = Field(min_length=2, max_length=2)

    @field_validator("ranking")
    @classmethod
    def both_items(cls, value):
        if len(set(value)) != 2:
            raise ValueError("a ranking lists each item exactly once")
        return value


class ResultRequest(BaseModel):
    status: Literal["finished", "disconnected"]
    disconnected: list[str] = Field(default_factory=list, max_length=MATCH_SIZE)


def load_bandit(redis, seed=0):
    """The bandit as stored, or a new one if nothing is stored yet."""
    stored = redis.get(BANDIT)
    return Bandit(seed) if stored is None else Bandit.from_state(json.loads(stored))


def _transaction(redis, keys, body):
    """Run `body(pipe)` with `keys` watched, again if one of them changed before the writes.

    `body` reads first, then calls `pipe.multi()` and queues its writes.
    """
    for _ in range(ATTEMPTS):
        with redis.pipeline() as pipe:
            try:
                pipe.watch(*keys)
                answer = body(pipe)
                pipe.execute()
                return answer
            except WatchError:
                continue
    raise HTTPException(409, "too many concurrent changes, try again")


def _read_match(pipe_or_redis, match_id):
    stored = pipe_or_redis.get(_match_key(match_id))
    if stored is None:
        raise HTTPException(404, "unknown match")
    return json.loads(stored)


def _players_in(match):
    return {player_id for team in match["teams"] for player_id in team.values()}


def create_app(redis, *, seed=0, clock=time.time, max_wait=MAX_WAIT_S):
    """The service on a synchronous redis-py client. `seed` only matters for a new bandit.

    A player who can never be matched and has waited more than `max_wait` seconds is dropped
    by the next tick (MM-20).
    """
    app = FastAPI(title="Matchmaker")

    @app.exception_handler(RequestValidationError)
    def invalid(request, error):
        # The default reply repeats the input, which fails to encode for NaN or infinity.
        detail = [{"loc": list(e["loc"]), "msg": e["msg"]} for e in error.errors()]
        return JSONResponse({"detail": detail}, status_code=422)

    # The handlers are plain functions, so FastAPI runs them in threads: the client blocks.

    def enqueue(request):
        """Put the player in the queue. False if the id is already there."""
        if redis.sismember(INMATCH, request.id):
            return False
        player = Player(**request.model_dump(), queued_at=clock())
        added = bool(redis.hsetnx(QUEUE, player.id, json.dumps(asdict(player))))
        if added and redis.sismember(INMATCH, player.id):
            redis.hdel(QUEUE, player.id)  # a tick put them in a match while they were joining
            return False
        return added

    @app.post("/queue", status_code=201)
    def join(request: JoinRequest):
        if not enqueue(request):
            raise HTTPException(409, "already queued or in a match")
        return {"id": request.id}

    @app.delete("/queue/{player_id}")
    def leave(player_id: str):
        def body(pipe):
            if not pipe.hexists(QUEUE, player_id):
                raise HTTPException(404, "not queued")
            pipe.multi()
            pipe.hdel(QUEUE, player_id)
            pipe.incr(REMOVALS)  # only when someone really left, or ticks would retry for nothing
            return {"id": player_id}

        return _transaction(redis, [QUEUE], body)

    def run_tick():
        """The reply of POST /tick, and the matches formed as id -> Match with the final teams."""

        def body(pipe):
            queue = [Player(**json.loads(value)) for value in pipe.hvals(QUEUE)]
            now = clock()
            expired = sorted(
                p.id for p in queue if not is_eligible(p) and now - p.queued_at > max_wait
            )
            queue = [p for p in queue if p.id not in expired]
            if sum(map(is_eligible, queue)) < MATCH_SIZE:
                if expired:
                    pipe.multi()
                    pipe.hdel(QUEUE, *expired)
                    pipe.incr(REMOVALS)
                    ui_api.record_expired(pipe, len(expired))
                return {"matches": [], "arm": None, "propensity": None, "expired": expired}, {}

            bandit = load_bandit(pipe, seed)
            x = context(queue_features(queue, clock()))
            choice = bandit.choose(x)

            matches, formed, taken = {}, {}, []
            while True:
                match = make_match(queue, choice.weights)
                if isinstance(match, NoMatch):
                    break
                role_pairs = {
                    role: (match.slots[(0, role)], match.slots[(1, role)]) for role in ROLES
                }
                split = stable_teams(role_pairs)
                teams = [{role: player.id for role, player in team.items()} for team in split]
                match_id = uuid.uuid4().hex
                # The stable split moves players between teams, never between roles.
                cost_of = {match.slots[slot].id: cost for slot, cost in match.costs.items()}
                slots = {(n, role): split[n][role] for n in (0, 1) for role in ROLES}
                formed[match_id] = Match(slots, {s: cost_of[p.id] for s, p in slots.items()})
                bandit.register(match_id, x, choice.arm, choice.propensity)
                matches[match_id] = {"teams": teams, "status": "pending"}
                chosen = {player.id for player in match.slots.values()}
                taken.extend(chosen)
                queue = [p for p in queue if p.id not in chosen]

            pipe.multi()
            if taken or expired:  # no match is possible when the players are too far apart in skill
                pipe.hdel(QUEUE, *taken, *expired)
                pipe.incr(REMOVALS)
            if taken:
                pipe.sadd(INMATCH, *taken)
            pipe.set(BANDIT, json.dumps(bandit.to_state()))
            for match_id, stored in matches.items():
                pipe.set(_match_key(match_id), json.dumps(stored))
            ui_api.record_tick(pipe, choice.arm, formed)
            ui_api.record_expired(pipe, len(expired))
            reply = {
                "matches": list(matches),
                "arm": choice.arm,
                "propensity": choice.propensity,
                "expired": expired,
            }
            return reply, formed

        # Joins are not watched, so a busy queue cannot keep a tick from finishing.
        return _transaction(redis, [REMOVALS, BANDIT], body)

    @app.post("/tick")
    def tick():
        return run_tick()[0]

    @app.get("/matches/{match_id}")
    def read_match(match_id: str):
        return {"match_id": match_id, **_read_match(redis, match_id)}

    @app.post("/matches/{match_id}/feedback")
    def feedback(match_id: str, request: FeedbackRequest):
        def body(pipe):
            match = _read_match(pipe, match_id)
            if request.player_id not in _players_in(match):
                raise HTTPException(403, "player is not in this match")
            if match["status"] != "pending":
                raise HTTPException(409, "match is closed")
            pipe.multi()
            pipe.hset(_feedback_key(match_id), request.player_id, json.dumps(request.ranking))
            return {"match_id": match_id}

        # Only the match is watched, so players of one match do not get in each other's way.
        return _transaction(redis, [_match_key(match_id)], body)

    @app.post("/matches/{match_id}/result")
    def result(match_id: str, request: ResultRequest):
        def body(pipe):
            match = _read_match(pipe, match_id)
            gone = request.disconnected
            if (request.status == "disconnected") != bool(gone):
                raise HTTPException(422, "list disconnected players only for a disconnect")
            if not set(gone) <= _players_in(match):
                raise HTTPException(422, "a disconnected player is not in this match")
            if match["status"] != "pending":
                return {"match_id": match_id, "status": match["status"], "updated": False}

            rankings = {
                player_id.decode(): json.loads(ranking)
                for player_id, ranking in pipe.hgetall(_feedback_key(match_id)).items()
            }
            bandit = load_bandit(pipe, seed)
            updated = bandit.record(
                {"match_id": match_id, "rankings": rankings, "disconnected": gone}
            )
            # A finished match with no ranking yet stays pending, so it can be reported again.
            if updated or gone:
                match["status"] = request.status
                pipe.multi()
                pipe.set(BANDIT, json.dumps(bandit.to_state()))
                pipe.set(_match_key(match_id), json.dumps(match))
                pipe.srem(INMATCH, *_players_in(match))
                ui_api.record_close(pipe, request.status, updated)
            return {"match_id": match_id, "status": match["status"], "updated": updated}

        keys = [_match_key(match_id), _feedback_key(match_id), BANDIT]
        return _transaction(redis, keys, body)

    ui_api.add_routes(
        app,
        redis,
        clock=clock,
        join=lambda record: enqueue(JoinRequest(**record)),
        tick=run_tick,
        feedback=lambda match_id, player_id, ranking: feedback(
            match_id, FeedbackRequest(player_id=player_id, ranking=ranking)
        ),
        result=lambda match_id, status, gone: result(
            match_id, ResultRequest(status=status, disconnected=gone)
        ),
    )
    return app


def app_from_env():
    """For uvicorn: REDIS_URL picks the server, MATCHMAKER_SEED seeds a new bandit."""
    redis = Redis.from_url(os.environ.get("REDIS_URL", "redis://localhost:6379/0"))
    return create_app(redis, seed=int(os.environ.get("MATCHMAKER_SEED", "0")))
