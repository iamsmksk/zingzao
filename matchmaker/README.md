# Running the matchmaker service

The service is `matchmaker/api.py`. It keeps the queue, the matches and the bandit in Redis.
Run every command from the project root (the folder that holds `matchmaker/`).

## Install

```
python -m pip install numpy scipy fastapi pydantic redis uvicorn
```

The tests also need `pytest hypothesis httpx`, and a running Redis (see below). They use
`REDIS_URL`, or `redis://127.0.0.1:6379/15` if it is not set, and **erase that database**. If
`REDIS_URL` is set for the service, unset it or point it at a spare database before testing.
If Redis cannot be reached, the API tests fail.

## Start Redis

Any local Redis on port 6379 works. With Docker:

```
docker run --rm -p 6379:6379 redis
```

## Start the API

```
uvicorn --factory matchmaker.api:app_from_env
```

It listens on `http://127.0.0.1:8000`; `/docs` shows the request shapes. Settings:

| Variable | Default | Meaning |
|---|---|---|
| `REDIS_URL` | `redis://localhost:6379/0` | Which Redis to use |
| `MATCHMAKER_SEED` | `0` | Seed of a new bandit; a stored bandit keeps its own |

The service has no login: anyone who can reach it can join, leave, tick and report results, and
send feedback as any player. Keep it on your own computer.

## Watch in the browser

Open `http://127.0.0.1:8000/ui`. The tabs are Live, Bandit, Rules and Build, and the buttons on
Live add simulated players and run ticks. Rules and Build read `spec.md`, `tests/` and
`.zing/trail/trail.jsonl` from `MATCHMAKER_ROOT`, or from the folder the service was started in.

The page's endpoints are `GET /api/state`, `/api/bandit`, `/api/rules` and `/api/build`, and
`POST /api/demo/players` (`{"count": 1..50, "seed"}`) and `/api/demo/play` (`{"ticks": 1..200}`).
The page counts only matches made since these endpoints were added.

## Watch matches form

In a second terminal:

```
python -m matchmaker.load_demo --rounds 10
```

Simulated players join, a tick runs each round, and each match gets rankings and a result. Players
with a ping of 60 ms or more stay queued. The rankings are random, so what the bandit learns from
the demo means nothing. To start over, empty that Redis database (`redis-cli flushdb` erases
everything in it).

## Endpoints

| Request | Body | Reply |
|---|---|---|
| `POST /queue` | `{"id", "mmr", "ping_ms", "comfort": {role: 0..1}}` | 201; 409 if already queued |
| `DELETE /queue/{id}` | | 200; 404 if not queued |
| `POST /tick` | | `{"matches": [id], "arm", "propensity"}` |
| `GET /matches/{id}` | | `{"match_id", "teams": [{role: id}, {role: id}], "status"}` |
| `POST /matches/{id}/feedback` | `{"player_id", "ranking": [first, second]}` | 403 outside the match; 409 once closed |
| `POST /matches/{id}/result` | `{"status": "finished"}` or `{"status": "disconnected", "disconnected": [id]}` | `{"match_id", "status", "updated"}` |

- A ranking holds `"this match"` and `"a fair match"`, best first.
- `ping_ms` must be sent, but may be `null`.
- Invalid input gives 422, and an unknown match 404.
- There is no background loop: something has to call `POST /tick`.
- The bandit learns when `finished` is reported, from the rankings received by then. Send the
  feedback first. With no ranking, the match stays `pending` and can be reported again.
