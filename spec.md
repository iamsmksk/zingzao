# Matchmaker spec

The rules the matching core must always keep. `README.md` has the idea. Values marked
**chosen** are not in `README.md`.

## Status

- **Built:** MM-01 to MM-08 (`core.py`, `teams.py`, `sim.py`, `demo.py`), MM-09 to MM-15
  (`bandit.py`, `simulator.py`), MM-18 and MM-19 (`stable.py`, `demo.py`), MM-16 in the
  simulator (`simulator.py`), and the service with MM-17 (`api.py`).

## Modules

| Module | Job |
|---|---|
| `matchmaker/core.py` | Data shapes, constants, eligibility, costs, role assignment (SciPy Hungarian) |
| `matchmaker/teams.py` | Split into two teams by affinity, used by `make_match` |
| `matchmaker/stable.py` | Split into two teams by MMR, then ping: `stable_teams(role_pairs)` |
| `matchmaker/sim.py` | Seeded simulated players |
| `matchmaker/simulator.py` | Tick-based queue, features, simulated results, summary table; uses the bandit if given one |
| `matchmaker/demo.py` | Prints a queue, the chosen 10 as Team A and Team B (stable split), average MMR, roles and costs |
| `matchmaker/bandit.py` | Context, arm choice, propensity, reward, update |
| `matchmaker/bandit_demo.py` | Synthetic run with a planted best arm, against fixed weights |
| `matchmaker/api.py` | FastAPI and Redis: queue, tick, matches, feedback, results |
| `matchmaker/load_demo.py` | Sends simulated players to the running API |

`sim.py` makes players only. `simulator.py` makes the rankings and disconnects.

## Data shapes

- **Player:** `id`, `mmr`, `ping_ms` (may be missing), `comfort` (role to 0..1), `queued_at`.
- **Affinity:** one value from -1 to 1 per pair of players, the same both ways, 0 if unknown
  (**chosen**).
- **Match:** `slots`, `(team, role)` to player, and `costs`, `(team, role)` to assignment cost.
  The simulator also sets `id` (the result's `match_id`) and, with a bandit, `context`, `arm` and
  `propensity`. Without a bandit these three are `None`.
- **NoMatch:** `reason`, `not_enough_players` (queue under 10) or `no_legal_assignment`
  (10 or more queued, but fewer than 10 under the ping cap).

- **Result:** `{"match_id": str, "rankings": {player id: [first, second]},
  "disconnected": [player id, ...]}`.

- **Bandit state:** one matrix `A` and vector `b` per arm, seeded random generators, matches
  awaiting a result, and ids of the last 200 matches closed (MM-23). `to_state` and `from_state` turn it into
  JSON and back.
- **Stored match (API):** `teams`, a list of two role to player id maps, and `status`:
  `pending`, `finished` or `disconnected`.

## Service

All state is in Redis: the queue, the matches, their feedback and the bandit. The endpoints and
run steps are in `matchmaker/README.md`. All the choices here are **chosen**.

- **Ticks:** only `POST /tick`; there is no background loop. A tick with fewer than 10 eligible
  players does not ask the bandit. Otherwise it chooses once and forms every match it can.
- **Teams:** `make_match` picks the players and roles, then `stable_teams` splits them.
- **Learning:** on the `finished` report, from the rankings received by then, not on the tenth
  ranking. A player's later ranking replaces the earlier one. With no ranking the match stays
  `pending`.
- **Concurrency (MM-17):** writes use Redis `WATCH`/`MULTI` and are retried; a request that keeps
  losing gets 409. A tick watches removals from the queue and the bandit, not joins.
- **Input:** MMR 0 to 100000, comfort 0 to 1 for all five roles, ping finite or null, ids of 1 to
  64 characters with no `/`.

## Numbers

- A match has 10 players and 5 roles: top, jungle, mid, adc, support. Each role has 2 slots,
  1 per team.
- A player is eligible only if `0 <= ping_ms < 60`. Exactly 60 is rejected.
- Ping is one value per player, to a single server (**chosen**).
- Cost of a player in a slot is `w_skill * skill + w_ping * ping + w_role * (1 - comfort)`, where
  (**chosen**):
  - `skill = min(|mmr - mean MMR of the pool| / 1000, 1)`, where the pool is defined next
- **Skill spread (MM-21, chosen):** every player in one match is within 600 MMR of every other
  (`MAX_SPREAD`). `make_match` builds one pool per eligible player: that player and every eligible
  player with MMR from theirs up to 600 above. It solves each pool with at least 10 players, using
  the pool's own mean MMR, and keeps the pool with the lowest total cost. Equal costs go to the
  pool whose lowest-MMR player sorts first by (`mmr`, `id`). With no such pool, NoMatch. A queue
  of 10 players at 500 and 10 at 3000 therefore makes two matches, never a mixed one.
  - `ping = ping_ms / 60`
- The default weights are (1/3, 1/3, 1/3) (**chosen**). This is the first arm below.

## Bandit

A Linear Thompson Sampling contextual bandit picks one arm per tick, and the arm's weights are
used for the assignment. Each arm has its own `A` and `b`. All the values here are **chosen**.

- **Arms:** 4 weight vectors for (skill parity, ping, role comfort):

  | Arm | Weights |
  |---|---|
  | 0 | (1/3, 1/3, 1/3) |
  | 1 | (0.6, 0.2, 0.2) |
  | 2 | (0.2, 0.6, 0.2) |
  | 3 | (0.2, 0.2, 0.6) |

- **Context:** `x = [1, min(depth/100, 1), min(MMR variance/250000, 1), min(average wait s/300, 1)]`,
  where depth is the queue depth. Variance is the population variance, and is 0 for fewer than 2
  players.
- **Start:** `A = I`, `b = 0`, sampling scale 1.
- **Choice:** sample `θ ~ N(A⁻¹b, A⁻¹)` for each arm and take the highest `x·θ`. The code samples
  the score `x·θ` directly, which has the same distribution.
- **Propensity:** the share of 1000 seeded draws in which the arm wins, raised to the floor of
  0.01 (`p >= 0.01`). The same draws are used every time, so it is repeatable. It is logged on the
  tick report and on each match.
- **IPS weight:** `w = min(1/p, clip)`. The clip is `Bandit(seed, max_weight=...)`, 10 by
  default, so `w` is always at most the clip.
- **Reward:** each player ranks two items, "this match" and "a fair match". With `n` valid
  rankings and `k` of them placing this match first, `r = (k+1)/(n+2)`. This is Plackett-Luce with
  two items, scored with one added win for each item, not fitted iteratively.
- **Update:** `A += w·x·xᵀ` and `b += w·r·x`, for the chosen arm only.
- **Disconnects:** a result with any disconnected player never changes `A` or `b`. It closes the
  match, so sending it again without the disconnect does not count either.
- **Positive definite:** `A` starts as `I` and only gains `w·x·xᵀ` with `w > 0`, so the posterior
  stays positive definite. `register` rejects contexts outside 0 to 1, which keeps the numbers
  well conditioned.
- **No valid ranking:** no update, and the match keeps waiting for a result.

## Rules

Tests are in `tests/`. "Property" means a Hypothesis test.

| Id | Rule | Test type and name |
|---|---|---|
| MM-01 | A match has exactly 10 different players, 2 per role and exactly one top, jungle, mid, adc and support on each team. | Property: `test_mm01_match_shape` |
| MM-02 | No player in a match has a missing, NaN, negative or 60 ms or higher ping. The cap is an exclusion, not a high cost, and is never relaxed. | Property: `test_mm02_ping_cap` |
| MM-03 | With no legal 10, return NoMatch and leave the queue unchanged. No partial match. | Property: `test_mm03_all_or_nothing` |
| MM-04 | Within each pool (see Skill spread), the role assignment has the lowest possible total cost under the given weights, and the pool with the lowest total is the one chosen. | Property, against brute force: `test_mm04_min_cost` |
| MM-05 | No two players of the same role would both strictly gain by swapping teams. A player's score is the sum of affinity with their 4 teammates. | Property: `test_mm05_envy_free` |
| MM-06 | The split is the one of 16 with the highest total within-team affinity. Ties go to the smallest team MMR gap, then the lowest sorted player ids. | Property, against all 16: `test_mm06_best_split` |
| MM-07 | Players are sorted by (`queued_at`, `id`) before solving. The same players and seed in any input order give the same output. | Property: `test_mm07_deterministic` |
| MM-08 | Duplicate player ids are rejected with `ValueError`. | Plain: `test_mm08_duplicate_id` |
| MM-09 | Propensity is seeded, repeatable, and within 0.01 to 1. | Property: `test_mm09_propensity` |
| MM-10 | The IPS weight `min(1/p, clip)` is finite and never above the clip (10 by default). | Property: `test_mm10_weight_clip` |
| MM-11 | Reward is within 0 to 1. Tied, incomplete or repeated rankings from a player are ignored. With none valid, there is no update. | Property: `test_mm11_reward` |
| MM-12 | The bandit matrix `A` stays symmetric and positive definite. | Property: `test_mm12_posterior_valid` |
| MM-13 | Equal arm scores go to the lowest arm index. | Plain and property: `test_mm13_arm_tie` |
| MM-14 | A game with any disconnect leaves `A` and `b` exactly unchanged. | Property: `test_mm14_disconnect_no_update` |
| MM-15 | A match result updates the bandit at most once. An unknown match id changes nothing. | Property and plain: `test_mm15_result_once`, `test_mm15_an_unknown_match_id_changes_nothing` |
| MM-16 | A player who leaves before assignment is not matched. | Plain and property: `test_mm16_a_player_who_leaves_is_not_matched`, `test_mm16_leaving_can_leave_too_few_for_a_match` |
| MM-17 | Concurrent ticks never put one player in two matches. | Plain: `test_concurrent_ticks`, `test_mm17_ticks_from_separate_app_instances_never_share_a_player` |
| MM-18 | In the `stable_teams` split, no two players of the same role would both prefer to swap teams. A player prefers the smaller team MMR-sum gap, then the smaller team ping-sum gap. | Property: `test_mm18_no_same_role_pair_wants_to_swap` |
| MM-19 | In the `stable_teams` split, the team MMR-sum gap is at most the largest MMR difference between two players of the same role. The gap between team averages is at most a fifth of that. | Property: `test_mm19_mmr_gap_is_bounded_by_the_largest_same_role_difference` |
| MM-21 | No two players in one match differ by more than 600 MMR. Ten eligible players spread wider than that are NoMatch, and a queue with two separate skill groups never mixes them. | Property and plain: `test_mm21_*` in `tests/test_spread.py` |
| MM-22 | A player in a match that is still open cannot join the queue; the join gets 409. Once the match closes (finished, or disconnected), they can join again. A leave for someone not queued is 404 and does not count as a removal. | Plain: `test_mm22_*` and `test_mm16_leaving_when_not_queued_*` in `tests/test_in_match.py` |
| MM-23 | The saved bandit state keeps at most 200 closed match ids, the latest ones, so its size does not grow with the number of closed matches. A result for an older closed match still changes nothing. | Plain: `test_mm23_*` in `tests/test_bandit_size.py` |
| MM-20 | A player who cannot be matched (missing, NaN, negative or 60 ms or higher ping) and has waited more than the waiting limit (600 s by default) is removed from the queue by the next tick, which reports their ids as `expired`. A player who can be matched is never removed for waiting, and nobody is removed at or before the limit. Removing a player never changes the bandit. | Plain: `test_mm20_*` in `tests/test_expiry.py` |

## Stable split

`stable_teams` takes the two players per role and checks all 16 splits. It takes the smallest team
MMR-sum gap, then the smallest ping-sum gap, then the lowest sorted player ids. Team A is the team
with the lower sorted ids. It also keeps MM-01 (one of each role per team) and MM-07 (input order
does not matter).

- **Why it is stable (MM-18):** a same-role swap turns one split into another of the 16. Both
  players judge it by the same two gaps, and no split has smaller gaps than the chosen one.
- **Why the gap is bounded (MM-19):** if one team is ahead by D > 0, some role has its stronger
  player on that team, by d > 0. Swapping that role leaves a gap of |D - 2d|, which is smaller
  than D if d < D. A stable split has no such swap, so D <= d.
- **No Gale-Shapley loop:** the task asked for a Gale-Shapley style procedure. Gale-Shapley matches
  two sides that each rank the other. Here there are only two teams, and each player's preference
  depends on where all the others are. A search over 16 splits is exact and gives a stable result.
- **`make_match` is unchanged:** it still splits by affinity (MM-05, MM-06), so MM-18 and MM-19
  do not hold for its teams. The demo takes its role pairs and splits them with `stable_teams`.

## Simulator

`Simulator(seed, arrivals_per_tick, tick_seconds, disconnect_rate, bandit=None, outcome=...)`.
All the values here are **chosen**.

- **A tick:** the clock advances, new players arrive, the features are measured, `make_match` runs
  with no affinity until it returns NoMatch, and each match gets a result.
- **Weights:** without a bandit, the default weights. With one, it chooses once per tick (even if
  no match follows), every match of the tick uses those weights, and each result is recorded at
  once.
- **Outcome:** `simulate_outcome` by default. The bandit demo passes its own.
- **Features:** queue depth, MMR variance and average wait in seconds, raw, over the whole queue
  (players over the ping cap too). The bandit context scales these.
- **Waiting:** a player's wait is `now - queued_at`. Unmatched players stay queued.
- **Rankings:** Plackett-Luce over "this match" and "a fair match". The strength of "a fair match"
  is 0.5. The strength of "this match" is `exp(-(gap/100 + cost))`, where `gap` is the difference
  between the team average MMRs and `cost` is the player's assignment cost.
- **Disconnects:** 5% of games by default, one player each. All 10 still rank, and nobody is
  requeued.

## Edge cases

- **Fewer than 10 players,** including none: NoMatch (MM-03).
- **10 or more queued, fewer than 10 eligible:** NoMatch (MM-03).
- **Ping:** 59.999 passes. 60, 60.001, NaN, negative and missing are rejected (MM-02).
- **Ties:** equal costs (MM-07), equal splits (MM-06), equal arm scores (MM-13), tied rankings
  (MM-11).
- **Disconnects:** leaving the queue removes the player (MM-16); leaving mid-game skips the bandit
  update (MM-14) and requeues nobody.

## Notes

- **An envy-free split always exists:** if two same-role players both gain by swapping, total
  within-team affinity rises by the sum of their gains. So the split with the highest total has
  no such pair. This needs affinity to be symmetric.
- **Departure from the README:** a search over all 16 splits replaces Gale-Shapley.
- **Affinity outranks balance:** a split with slightly more affinity wins even if its MMR gap is
  much larger. With no affinity data, the MMR gap decides.
- **Long waiters can starve:** waiting time only fixes the input order for ties.
- **The simulated reward depends on the weights:** `simulate_outcome` uses each player's
  assignment cost, which is computed with the arm's own weights. So arm shares from the simulator
  do not show which weights are fairest.
- **The bandit demo is synthetic:** its best arm is planted. It shows only that the bandit can
  find a better arm.
- **Test inputs:** property tests need generators that deliberately produce feasible, infeasible
  and boundary-ping queues. Random queues alone could pass without reaching those cases.

## Open questions

The spec uses the defaults above until these are answered.

1. **Where does affinity come from?** The README gives no preference model. If it is all 0, every
   split is envy-free and the team MMR gap decides.
2. **Should affinity outrank balance?** As written, it does.
3. **What do players actually rank?** "This match" against "a fair match" is a placeholder for the
   README's ordinal fairness ranking.
4. **Should long waiters get priority?** As written, they can starve.
5. **Is ping one value per player?** This assumes a single server. The matching-core task said
   "per region or server".

## Run it

- Needs `numpy` and `scipy`; the service also needs `fastapi`, `pydantic`, `redis` and
  `uvicorn`; the tests also need `pytest`, `hypothesis` and `httpx`.
- The tests need a running Redis. They use `REDIS_URL` (default `redis://127.0.0.1:6379/15`,
  a database only for tests) and erase that database. If Redis cannot be reached, they fail.
- Service: `uvicorn --factory matchmaker.api:app_from_env`, then
  `python -m matchmaker.load_demo` (see `matchmaker/README.md`)
- Demo: `python -m matchmaker.demo`
- Simulator: `python -m matchmaker.simulator --seed 7 --ticks 100`
- Bandit demo (arm share per block of ticks against fixed weights):
  `python -m matchmaker.bandit_demo --seed 7 --ticks 500`
- Tests: `python -m pytest`
- Lint: `ruff check`
