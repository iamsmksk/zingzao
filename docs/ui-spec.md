# UI spec: watch the matchmaker work

A page served by the same FastAPI app at `GET /ui`. One self-contained HTML file in `matchmaker/ui/index.html` (inline CSS and JavaScript, no CDN, no build step, works offline, dark theme, plain words). It calls the JSON endpoints below. State stays in Redis; the page keeps none of its own.

## Tabs
1. **Live**: the queue (id, MMR, ping, waiting seconds, a red "over 60 ms" mark), the latest matches (two teams side by side, one player per role, average MMR of each team, MMR gap, the weights the bandit picked, status finished / disconnected / waiting). Buttons: "Add 10 players", "Run one tick", "Play 50 ticks". Counters on top: queued, matches, finished, disconnected, ping-cap violations (must always show 0, green).
2. **Bandit**: one row per arm (weights skill / ping / role comfort, times picked, share of picks as a bar), the number of learning updates, and a line chart of the share of the best arm over the last ticks (draw with canvas or SVG).
3. **Rules**: every spec rule (MM-01 ...) with its words, how it is tested, and the names of the tests that mention it. A rule with no test is shown in red.
4. **Build**: how it was built, read from `.zing/trail/trail.jsonl` of the project folder: spec, tests-first cards, bugs, reviews, with ids, titles and status, newest last.

## Endpoints (all JSON, all new; existing endpoints do not change)
- `GET /api/state` -> `{"queue":[{"id","mmr","ping_ms","wait_s","over_cap":bool}], "matches":[{"id","status","teams":[{"top","jungle","mid","adc","support"},{...}],"avg_mmr":[a,b],"mmr_gap","arm":int,"weights":{"skill","ping","role"}}] (newest first, at most 20), "counters":{"queued","matches","finished","disconnected","ping_cap_violations","expired"}}`
- `GET /api/bandit` -> `{"arms":[{"index","weights":{...},"pulls","share"}],"updates":int,"history":[arm index per tick, at most the last 200]}`
- `POST /api/demo/players` body `{"count":1..50,"seed":int optional}` -> `{"added":[ids]}`; players come from the simulator and join through the same code as `POST /queue`. 422 for a count outside 1..50.
- `POST /api/demo/play` body `{"ticks":1..200}` -> `{"ticks","matches","finished","disconnected"}`. Each tick: simulated players arrive, a tick runs, every new match gets simulated outcome and Plackett-Luce rankings that are posted through the same code as the feedback and result endpoints, so the bandit learns. 422 outside 1..200.
- `GET /api/rules` -> `[{"id":"MM-01","text","how_tested","tests":[test function names that mention the id],"covered":bool}]`, read from `spec.md` and `tests/` under the project root (env `MATCHMAKER_ROOT`, default the current folder).
- `GET /api/build` -> `[{"id","kind","title","status","ts"}]` from `.zing/trail/trail.jsonl` under the same root; empty list if the file is missing.

## Must hold
- The UI endpoints never break an existing rule: no player is lost or duplicated, ping cap 60 ms is never broken, disconnected games never update the bandit.
- `ping_cap_violations` counts matches containing a player at or over 60 ms and is 0 whenever the library is correct.
- `expired` counts players the tick dropped for waiting longer than the waiting limit (MM-20).
- `GET /api/build` takes a card's status from the latest trail line of kind `status` whose `updates` names it (its `state` field), not from a `status` key on the card itself.
- Read-only endpoints do not change Redis.
- The page works with the API on any port: it calls relative URLs.
