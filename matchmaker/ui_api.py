"""The page at GET /ui and the JSON endpoints behind it (docs/ui-spec.md).

`api.py` owns every change to the queue, the matches and the bandit. It passes those actions in
here, so the demo endpoints go through the same code as the public ones. What the page needs on
top is kept in separate keys, written by `record_tick` and `record_close` inside the transactions
of `api.py`:

    mm:matches   list: match ids, newest first
    mm:details   hash: match id -> {"arm", "avg_mmr"} JSON
    mm:history   list: the arm of each tick that chose one, newest last, at most 200
    mm:pulls     hash: arm -> times picked
    mm:counts    hash: finished, disconnected, updates, violations, expired
    mm:demo_ids  counter behind the ids of simulated players
"""

import ast
import json
import os
import random
import re
from pathlib import Path
from statistics import fmean
from typing import Annotated

from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from matchmaker.bandit import ARMS
from matchmaker.core import PING_CAP, is_eligible
from matchmaker.sim import generate_players
from matchmaker.simulator import simulate_outcome

MATCHES = "mm:matches"
DETAILS = "mm:details"
HISTORY = "mm:history"
PULLS = "mm:pulls"
COUNTS = "mm:counts"
DEMO_IDS = "mm:demo_ids"

PAGE = Path(__file__).resolve().parent / "ui" / "index.html"
HISTORY_SIZE = 200
SHOWN_MATCHES = 20
ARRIVALS = 6  # simulated players who arrive before each demo tick
RULE_ID = re.compile(r"MM-(\d+)")


class PlayersRequest(BaseModel):
    count: int = Field(ge=1, le=50, strict=True)
    seed: Annotated[int, Field(strict=True)] | None = None


class PlayRequest(BaseModel):
    ticks: int = Field(ge=1, le=200, strict=True)


def _team_mmr(match, team):
    return fmean(player.mmr for (side, _), player in match.slots.items() if side == team)


def record_tick(pipe, arm, formed):
    """Queue the page's writes for a tick that chose `arm` and formed `formed` (id -> Match)."""
    pipe.rpush(HISTORY, arm)
    pipe.ltrim(HISTORY, -HISTORY_SIZE, -1)
    pipe.hincrby(PULLS, arm, 1)
    violations = 0
    for match_id, match in formed.items():
        details = {"arm": arm, "avg_mmr": [_team_mmr(match, 0), _team_mmr(match, 1)]}
        pipe.hset(DETAILS, match_id, json.dumps(details))
        pipe.lpush(MATCHES, match_id)
        violations += any(not is_eligible(player) for player in match.slots.values())
    if violations:
        pipe.hincrby(COUNTS, "violations", violations)


def record_expired(pipe, count):
    """Queue the page's count of players dropped by the waiting limit."""
    if count:
        pipe.hincrby(COUNTS, "expired", count)


def record_close(pipe, status, updated):
    """Queue the page's writes for a match that has just closed with `status`."""
    pipe.hincrby(COUNTS, status, 1)
    if updated:
        pipe.hincrby(COUNTS, "updates", 1)


def _weights(arm):
    return dict(zip(("skill", "ping", "role"), ARMS[arm]))


def _counts(stored):
    return {key.decode(): int(value) for key, value in stored.items()}


def _state(redis, now):
    with redis.pipeline() as pipe:
        pipe.hvals("mm:queue")
        pipe.lrange(MATCHES, 0, SHOWN_MATCHES - 1)
        pipe.llen(MATCHES)
        pipe.hgetall(COUNTS)
        waiting, ids, total, stored_counts = pipe.execute()

    queue = []
    for player in sorted(map(json.loads, waiting), key=lambda p: (p["queued_at"], p["id"])):
        ping = player["ping_ms"]
        queue.append(
            {
                "id": player["id"],
                "mmr": player["mmr"],
                "ping_ms": ping,
                "wait_s": max(now - player["queued_at"], 0),
                "over_cap": ping is not None and ping >= PING_CAP,
            }
        )

    matches = []
    if ids:
        ids = [match_id.decode() for match_id in ids]
        with redis.pipeline() as pipe:
            pipe.mget([f"mm:match:{match_id}" for match_id in ids])
            pipe.hmget(DETAILS, ids)
            stored_matches, stored_details = pipe.execute()
        for match_id, stored, details in zip(ids, stored_matches, stored_details):
            match, details = json.loads(stored), json.loads(details)
            first, second = details["avg_mmr"]
            matches.append(
                {
                    "id": match_id,
                    "status": "waiting" if match["status"] == "pending" else match["status"],
                    "teams": match["teams"],
                    "avg_mmr": [first, second],
                    "mmr_gap": abs(first - second),
                    "arm": details["arm"],
                    "weights": _weights(details["arm"]),
                }
            )

    counts = _counts(stored_counts)
    counters = {
        "queued": len(queue),
        "matches": total,
        "finished": counts.get("finished", 0),
        "disconnected": counts.get("disconnected", 0),
        "ping_cap_violations": counts.get("violations", 0),
        "expired": counts.get("expired", 0),
    }
    return {"queue": queue, "matches": matches, "counters": counters}


def _bandit(redis):
    with redis.pipeline() as pipe:
        pipe.hgetall(PULLS)
        pipe.hgetall(COUNTS)
        pipe.lrange(HISTORY, 0, -1)
        stored_pulls, stored_counts, history = pipe.execute()

    pulls = _counts(stored_pulls)
    total = sum(pulls.values())
    arms = [
        {
            "index": arm,
            "weights": _weights(arm),
            "pulls": pulls.get(str(arm), 0),
            "share": pulls.get(str(arm), 0) / total if total else 0,
        }
        for arm in range(len(ARMS))
    ]
    return {
        "arms": arms,
        "updates": _counts(stored_counts).get("updates", 0),
        "history": [int(arm) for arm in history],
    }


def _project_root():
    return Path(os.environ.get("MATCHMAKER_ROOT") or ".")


def _read(path):
    """The text of a project file, or an empty string if there is no such file."""
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except FileNotFoundError:
        return ""


def _test_functions(folder):
    """(name, source) of every test function in the Python files under `folder`."""
    for path in sorted(folder.rglob("*.py")):
        source = _read(path)
        try:
            tree = ast.parse(source)
        except (SyntaxError, ValueError):
            continue
        lines = source.split("\n")
        for node in ast.walk(tree):
            is_function = isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
            if is_function and node.name.startswith("test"):
                yield node.name, "\n".join(lines[node.lineno - 1 : node.end_lineno])


def _rules(root):
    functions = list(_test_functions(root / "tests"))
    rules = []
    for line in _read(root / "spec.md").splitlines():
        # A rule is a table row: | MM-01 | words | how it is tested |
        cells = [cell.strip().replace("\\|", "|") for cell in re.split(r"(?<!\\)\|", line)]
        if len(cells) < 5 or not (found := RULE_ID.fullmatch(cells[1])):
            continue
        # Matches MM-01, mm01 and mm_01, and never takes MM-1 for part of MM-10.
        mention = re.compile(rf"(?<![a-z])mm[-_]?0*{int(found[1])}(?!\d)", re.IGNORECASE)
        tests = sorted({name for name, source in functions if mention.search(source)})
        rules.append(
            {
                "id": cells[1],
                "text": cells[2],
                "how_tested": cells[3],
                "tests": tests,
                "covered": bool(tests),
            }
        )
    return rules


def _build(root):
    """One card per id, in the order the ids first appear. Later status lines change the status."""
    cards = {}
    for line in _read(root / ".zing" / "trail" / "trail.jsonl").splitlines():
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        if not isinstance(entry, dict) or not entry.get("id"):
            continue
        card = cards.setdefault(
            str(entry["id"]),
            {"id": str(entry["id"]), "kind": "", "title": "", "status": "", "ts": ""},
        )
        for key in ("kind", "title", "ts"):
            card[key] = card[key] or entry.get(key) or ""
        card["status"] = entry.get("status") or card["status"]
        # The trail records a change as its own line: kind "status", `updates` names the task and
        # `state` is the new state. The latest one wins.
        target = cards.get(str(entry.get("updates") or ""))
        if entry.get("kind") == "status" and target is not None and entry.get("state"):
            target["status"] = str(entry["state"])
    return list(cards.values())


def add_routes(app, redis, *, clock, join, tick, feedback, result):
    """Add the page and its endpoints to `app`.

    join(record) is False if the id is already queued. tick() returns the reply of POST /tick and
    the matches it formed, as id -> Match. feedback and result do what their endpoints do.
    """

    def add_players(count, seed):
        added = []
        for player in generate_players(count, seed):
            record = {
                "mmr": player.mmr,
                "ping_ms": player.ping_ms,
                "comfort": player.comfort,
            }
            while True:
                player_id = f"demo-{redis.incr(DEMO_IDS):05d}"
                if join({"id": player_id, **record}):
                    break
            added.append(player_id)
        return added

    @app.get("/ui")
    def page():
        return FileResponse(PAGE, media_type="text/html")

    @app.get("/api/state")
    def state():
        return _state(redis, clock())

    @app.get("/api/bandit")
    def bandit():
        return _bandit(redis)

    @app.post("/api/demo/players")
    def demo_players(request: PlayersRequest):
        seed = random.getrandbits(64) if request.seed is None else request.seed
        return {"added": add_players(request.count, seed)}

    @app.post("/api/demo/play")
    def demo_play(request: PlayRequest):
        rng = random.Random()
        totals = {"ticks": request.ticks, "matches": 0, "finished": 0, "disconnected": 0}
        for _ in range(request.ticks):
            add_players(ARRIVALS, rng.getrandbits(64))
            _, formed = tick()
            for match_id, match in formed.items():
                outcome = simulate_outcome(match, match_id, rng)
                for player_id, ranking in outcome["rankings"].items():
                    feedback(match_id, player_id, ranking)
                gone = outcome["disconnected"]
                status = result(match_id, "disconnected" if gone else "finished", gone)["status"]
                totals["matches"] += 1
                if status in totals:
                    totals[status] += 1
        return totals

    @app.get("/api/rules")
    def rules():
        return _rules(_project_root())

    @app.get("/api/build")
    def build():
        return _build(_project_root())
