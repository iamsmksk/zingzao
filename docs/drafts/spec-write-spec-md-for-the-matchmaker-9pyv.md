For: Build this plan item from the project's trail (SPC-0001): Write spec.md for the matchmaker

Write the spec for this project (README.md has the idea): every mathematical invariant as a numbered rule (MM-01, MM-02...), the data shapes, the module layout (matchmaker/core.py, teams.py, sim.py, bandit.py, api.py), and for each rule how it is checked (a Hypothesis property test or a plain test). Be exact about numbers (ping cap 60 ms, 2 per role, clip value).

It is done when:
- spec.md lists every rule with an id and how it is tested
- The five modules are named
Only change these files: spec.md

It is done when:
- Every rule has an id and a stated test
- Layout names the five modules
- Edge cases listed: fewer than 10 players, ping over the cap, disconnects, ties
Do not change or break:
- Write any code

Ideas:

Brainstormer: simplest:
- **One file, `spec.md`:** short sections for data shapes, the five modules (`matchmaker/core.py`, `teams.py`, `sim.py`, `bandit.py`, `api.py`), numbered rules and edge cases. Write the rules as a table of `id | invariant | test type | test name`, so no rule can lack a test. Put no code or stubs in it.
- **Pin the numbers and mark the chosen ones:** 10 players, 5 roles, exactly 2 slots per role. The README says "under 60 ms", so use `ping < 60` and state that exactly 60 is rejected. The README gives no clip value, so choose one (for example, IPS weight `min(1/p, 10)`) and label it a spec decision.
- **Define "envy-free" so it can be tested:** each team gets one player per role. Give an exact preference score per player and the rule "no same-role pair both strictly gain by swapping", judged against the teams as they stand. Plain Gale-Shapley doesn't automatically guarantee this when preferences depend on who is on the team, so state the rule as the property and don't assume the algorithm delivers it.
- **Make the bandit's propensity exact:** use a small fixed set of weight vectors as arms. Linear Thompson Sampling has no closed-form propensity, so specify a seeded Monte Carlo estimate with a fixed sample count and a floor above 0. Also define how the 10 Plackett-Luce rankings become one reward in [0,1].
- **Give each edge case its own rule, outcome and test:** fewer than 10 players, or no feasible role assignment under the cap, means no match and the queue is unchanged. Ping at or over 60 is never assigned. A disconnected game gets no bandit update. Ties (in cost, preference or arm score) break deterministically by player ID or arm index.

Brainstormer: user:
- **Ping boundary:** The README says "under 60 ms" and the task says "ping cap 60 ms", so the rule must say whether exactly 60 passes (I'd use `ping < 60`). It should also cover missing or stale ping, and apply the cap as a hard exclusion rather than a large cost the solver can still pick.
- **No-match outcomes:** With fewer than 10 players, or 10 or more with no legal assignment (ping or roles), the result should be an explicit "no match" with a reason. Nobody gets partially matched or dropped from the queue. State whether long waiters get priority, or admit they can starve, and never relax the cap for them.
- **"Envy-free" needs a definition:** Say what makes a player prefer a team, because the two players in a role are always on opposite teams. A split with no mutually preferred swap may not exist under every preference model, so the spec needs either a proof or a stated fallback. A small exhaustive test over all 16 splits can check it.
- **Ties and disconnects:** "Ties" can mean equal assignment costs, equal preferences or tied fairness ranks, so cover all three, with a fixed tie-break (e.g. queue time, then player id) and a seeded RNG so the same input gives the same teams. For disconnects, separate leaving the queue from leaving mid-game: say who gets requeued, and that the bandit is not updated for a disconnected game.
- **Numbers and tests the reader can trust:** The README gives no clip value, so pick one, state exactly what is clipped (propensity floor or weight cap), and say how propensity is estimated, since Thompson Sampling has no simple closed form. "2 per role" means 2 per match and 1 per team. Give each MM-xx a named test marked "planned", as no code or tests exist yet.

Brainstormer: risks:
- **Ping cap boundary:** the README says "under 60 ms", so write `ping < 60`, and 60.0 is rejected. A big-M cost can silently assign an over-cap player, while `inf` makes SciPy raise `ValueError` when no full assignment exists. With fewer than 10 players it can also return a partial assignment without complaint. The rule should be "10 valid players or no match, queue unchanged". Test 59.999, 60, 60.001, NaN, negative ping, 0–9 players, and a queue of 10 or more with one role slot that nobody can fill. Check small cases against brute force.
- **Envy-freeness is undefined:** the spec needs a per-player utility for being on a team, or "both prefer to swap" can't be tested. Textbook Gale-Shapley doesn't obviously fit two same-role players choosing between teams, and a stable split may not exist if preferences depend on teammates. With 2 per role there are only 32 labelled splits. Specify an exhaustive check over them, a stated fallback when none is stable, and a Hypothesis test that no same-role pair both gain by swapping.
- **Bandit numbers are missing:** the README gives no clip value, so pick one and mark it as chosen (e.g. IPS weight `min(1/p, 10)`). Thompson Sampling has no closed-form propensity, so define discrete arms, a seeded Monte Carlo estimate and a floor with `p > 0`. Property tests: the weight is finite and no larger than the clip, and the posterior precision stays positive definite. Plain test: a disconnected game leaves the posterior exactly unchanged, including when the result is delivered late or twice.
- **Ties and determinism:** equal costs, equal MMR and tied fairness rankings need stated rules (e.g. longest wait, then player id; Plackett-Luce doesn't handle ties by itself). Test that shuffling the input order or repeating with the same seed gives the same teams. Also cover duplicate player ids, and queue variance with 0 or 1 players.
- **Tests that pass without testing anything:** random Hypothesis queues may rarely hit a feasible match or the cap edge. Require dedicated strategies for feasible, infeasible and boundary queues. Add a plain `api.py` test that two concurrent ticks can't put the same player in two matches, and that a player who disconnects between queueing and assignment isn't matched.

The brainstormers then answered each other (their ideas are anonymous). Where they disagreed matters most.

Idea A after the debate: Write only spec.md: data shapes, the five modules, edge cases, and a table of `id | invariant | test type | planned test name`, with `ping < 60`, 1 player per role per team, and a chosen weight clip `min(1/p, 10)` backed by a seeded Monte Carlo propensity with p > 0. The README gives no source of team preference, so define one as a marked spec decision: symmetric pairwise teammate affinity, which guarantees an envy-free split exists. Select it from the 16 splits with a deterministic tie-break, flag the departure from textbook Gale-Shapley, and include a must-reject test so the envy rule isn't vacuous. No match, disconnects (idempotent, no bandit update), ties and concurrent ticks each get their own rule and test.
  Disagrees: 'Define a per-player utility' is not enough, because some natural utilities make the rule vacuous. If every player just prefers stronger teammates (summed MMR of the other four), A gains from a swap only if B's side is stronger, and B gains only if A's side is stronger. Both can never gain, so any split passes. The spec needs preferences that can actually conflict, plus a plain test with a split that must be rejected.
  Disagrees: 'A stable split may not exist' depends on the model, so the spec should choose a model where existence is provable instead of writing a fallback by default. With symmetric additive teammate affinity, every mutually wanted swap strictly raises total within-team affinity, so the split that maximises it is always envy-free. Asymmetric preferences lose that guarantee.
  Disagrees: Don't add stale-ping expiry or a long-waiter priority policy. The README gives no basis or number for either. State that missing ping is ineligible and that starvation is possible and out of scope.
  Disagrees: Gale-Shapley should not be silently replaced by exhaustive search, since the README names it. The rule should state the envy-free property. If the spec uses a 16-split search to get it, it should say plainly that this departs from the README and why.
  Checked files: README.md, pyproject.toml, AGENTS.md

Idea B after the debate: Write only `spec.md`, with data shapes, the five modules under `matchmaker/`, a table of MM rules each with a planned test, and edge cases for fewer than 10 players, ping at or over 60, disconnects and ties. Make the match all-or-nothing with `ping < 60`, 2 slots per role (1 per team) and canonical input ordering. Define envy with player-specific teammate preferences so it can actually fail, check all 16 splits, and state the fallback when none is stable. Label the chosen numbers (floor 0.01, clip 10, seeded Monte Carlo propensity) as spec decisions, and say whether long waiters can starve.
  Disagrees: All three ideas ask for a per-player preference but miss that the obvious ones make the envy rule vacuous. If both same-role players rank teams by teammate strength or by win chance, one gains from a swap only when the other loses, so every split passes and so does a test of it. The spec needs player-specific preferences (e.g. a per-player score over each possible teammate, marked as a spec decision because the README gives none). It also needs a test showing that some split is rejected.
  Disagrees: With personal preferences, a stable split should not be assumed to exist, and Gale-Shapley should not be assumed to find one. State the rule as: enumerate the 16 unordered splits and pick a stable one by a fixed order. If none is stable, return no match or a named fallback with the fewest blocking pairs. I would choose the fallback and say that envy-freeness is then not guaranteed.
  Disagrees: A propensity floor and a clip of 10 cannot be picked independently. If the floor is 0.1 or higher, the clip never activates and its test checks nothing. The floor must be below 1/clip (e.g. floor 0.01, clip 10), and a plain test should hit a clipped weight.
  Disagrees: Tie-breaking by player ID is not something `linear_sum_assignment` provides. The spec should require a canonical input order (queue time, then ID) and test that shuffled input gives the same output. It should not promise that the longest waiter wins every equal-cost tie unless an explicit rule enforces that.
  Checked files: README.md, pyproject.toml, AGENTS.md

Idea C after the debate: Write only spec.md: data shapes, the five modules, edge cases, and one rule table with a planned test per MM id. Pin the numbers (`ping < 60` as a hard exclusion, 2 per role meaning 1 per team, IPS weight `min(1/p, 10)` as a chosen value, a seeded Monte Carlo propensity with a floor, and a reward in [0,1] from the rankings). Define envy with player-specific preferences that can actually be violated, search all splits exhaustively with a stated fallback, and break ties by wait then player id. Fewer than 10 players or no legal assignment returns a reason and leaves the queue unchanged, and tests use dedicated feasible, infeasible and boundary generators.
  Disagrees: A's 'exact preference score per player' is not enough. If both players value a team by shared strength (teammate MMR sum or win probability), one gains from a swap exactly when the other loses. Every split is then envy-free and the Hypothesis test can never fail. The spec needs player-specific preferences, plus a plain test with a split that does violate the rule.
  Disagrees: A breaks ties by player ID or arm index. For cost ties between players, ID alone permanently favours low IDs, so use longest wait, then ID. SciPy's `linear_sum_assignment` takes no tie-break rule, so the spec must fix the row and column order before solving, or add a secondary solve. A test should shuffle the queue and expect the same result.
  Disagrees: B's 'give long waiters priority or admit they can starve' should not become a priority mechanism in this spec. The README asks for a minimum-cost assignment and gives no aging term. State that starvation is possible and use wait time only to break ties.
  Disagrees: Keeping 'Gale-Shapley stable split' as the method, as the README words it, shouldn't be assumed to work. Here the two players of a role are always on opposite teams and preferences may depend on teammates. The spec should make the swap property the rule and name an exhaustive search (16 unlabelled splits, 32 with team labels) as the method, noting this departs from the README.
  Checked files: README.md, AGENTS.md, pyproject.toml

---

Plan:

Write only spec.md, with no code. The brainstormers disagreed on whether an envy-free split might not exist (B, C: add a fallback) or can be guaranteed (A); I side with A because with symmetric teammate affinity every mutually wanted swap raises total within-team affinity, so the highest-total split is always envy-free (I checked the algebra). The README gives no preference model or clip value, so the spec will mark affinity, clip 10 and floor 0.01 as chosen, and flag that a 16-split search replaces Gale-Shapley.

- spec.md: data shapes, five modules (core, teams, sim, bandit, api), and exact constants: ping < 60, 2 per role (1 per team), clip 10, floor 0.01 (spec.md)
- spec.md: MM rules for assignment and teams, each with a named planned test: all-or-nothing match, symmetric affinity, 16-split envy-free pick, tie-breaks (spec.md)
- spec.md: MM rules for bandit and API: seeded propensity, weight min(1/p,10), reward in [0,1], disconnects, no double-matching, each with a planned test (spec.md)
- spec.md: edge cases (under 10 players, ping at or over 60 or missing, disconnects, ties), then check every MM id has a test and all five modules are named (spec.md)

---

Spec:

# Spec: write `spec.md` for the matchmaker (SPC-0001)

## Goal
Write one document, `spec.md`, that turns the idea in `README.md` into numbered, testable rules. It covers the data shapes, the module layout, the exact numbers, the edge cases and the test for each rule. Nothing is built yet.

## What it must do

### Module layout
| Module | Job |
|---|---|
| `matchmaker/core.py` | Data shapes, constants, who is eligible, costs, role assignment (SciPy Hungarian) |
| `matchmaker/teams.py` | Split into two teams |
| `matchmaker/sim.py` | Seeded fake players, pings, rankings and disconnects |
| `matchmaker/bandit.py` | Arm choice, propensity, reward, update |
| `matchmaker/api.py` | FastAPI and Redis: queue, tick, results |

### Data shapes
- **Player:** id, MMR, ping in ms, comfort for each of the 5 roles (0 to 1), time queued.
- **Affinity:** one value from -1 to 1 for each pair of players, the same in both directions, 0 if unknown.
- **Match:** id, each player's role and team, context, arm, propensity, status.
- **NoMatch:** a reason (`not_enough_players` or `no_legal_assignment`).
- **Result:** match id, submitted rankings, ids of disconnected players.
- **BanditState:** matrix `A`, vector `b`, random seed state, ids of matches already processed.

### Exact numbers
Values marked **chosen** are not in `README.md`. `spec.md` must mark them the same way.
- A match has 10 players and 5 roles (top, jungle, mid, adc, support). Each role has 2 players, 1 per team.
- A player is eligible only if `0 <= ping_ms < 60`. Exactly 60 is rejected.
- **Chosen:** the IPS weight is `min(1/p, 10)`, and the propensity floor is `p >= 0.01`.
- **Chosen:** there are 4 arms, as weights for (skill parity, ping, role comfort): (1/3, 1/3, 1/3), (0.6, 0.2, 0.2), (0.2, 0.6, 0.2), (0.2, 0.2, 0.6).
- **Chosen:** each cost term is scaled to 0–1:
  - skill: `min(|MMR - mean eligible MMR| / 1000, 1)`
  - ping: `ping_ms / 60`
  - comfort: `1 - comfort`
- **Chosen:** the context is `[1, min(depth/100, 1), min(MMR variance/250000, 1), min(average wait s/300, 1)]`. Variance is the population variance, and is 0 for fewer than 2 players.
- **Chosen:** the bandit starts at `A = I`, `b = 0`, with sampling scale 1. Propensity is the share of 1000 seeded draws in which the arm wins, raised to the floor.
- **Chosen:** the update is `A += w·x·xᵀ` and `b += w·r·x`, where `w` is the clipped weight, `r` the reward and `x` the context.
- **Chosen:** each player ranks two items, "this match" and "a fair match". With `n` valid rankings and `k` of them placing this match first, reward is `r = (k+1)/(n+2)`. This is Plackett-Luce with two items.

### Rules
Each rule goes in `spec.md` with its id, test type and test name. All tests are marked **planned**. "Property" means a Hypothesis test.

| Id | Rule | Test type: planned name |
|---|---|---|
| MM-01 | A match has exactly 10 different players, 2 per role and 1 per role on each team. | Property: `test_match_shape` |
| MM-02 | No assigned player has a missing, NaN, negative or ≥ 60 ms ping. The cap is an exclusion, not a high cost. | Property: `test_ping_cap` |
| MM-03 | With fewer than 10 eligible players, or no legal assignment, return NoMatch and leave the queue unchanged. No partial match. | Property: `test_all_or_nothing` |
| MM-04 | The assignment has the lowest total cost under the chosen arm. | Property, against brute force on reduced sizes: `test_min_cost` |
| MM-05 | No two players of the same role would both strictly gain by swapping teams. A player's score is the sum of affinity with their 4 teammates. | Property: `test_envy_free` |
| MM-06 | The split is the one of 16 with the highest total within-team affinity. Ties go to the smallest team MMR gap, then the lowest sorted player ids. | Property, against all 16: `test_best_split` |
| MM-07 | Players are sorted by (time queued, id) before solving. The same players, state and seed in any input order give the same output. | Property: `test_deterministic` |
| MM-08 | Duplicate player ids are rejected. | Plain: `test_duplicate_id` |
| MM-09 | Propensity is seeded, repeatable, and within 0.01 to 1. | Property: `test_propensity` |
| MM-10 | The IPS weight is finite and never above 10. | Property: `test_weight_clip` |
| MM-11 | Reward is within 0 to 1. Tied, incomplete or repeated rankings from a player are ignored. With none valid, there is no update. | Property: `test_reward` |
| MM-12 | `A` stays symmetric and positive definite. | Property: `test_posterior_valid` |
| MM-13 | Equal arm scores go to the lowest arm index. | Plain: `test_arm_tie` |
| MM-14 | A game with any disconnect leaves `A` and `b` exactly unchanged. | Plain: `test_disconnect_no_update` |
| MM-15 | A match result updates the bandit at most once. An unknown match id changes nothing. | Plain: `test_result_once` |
| MM-16 | A player who leaves before assignment is not matched. | Plain: `test_left_queue` |
| MM-17 | Concurrent ticks never put one player in two matches. | Plain: `test_concurrent_ticks` |

### Edge cases to list
Each one names its outcome and MM ids.
- **Fewer than 10 players,** including 0: NoMatch (MM-03).
- **10 or more players but no legal assignment:** NoMatch (MM-03).
- **Ping:** 59.999 passes. 60, 60.001, NaN, negative and missing are rejected (MM-02).
- **Disconnects:**
  - Leaving the queue removes the player (MM-16).
  - Leaving mid-game skips the bandit update (MM-14). **Chosen:** no one is requeued automatically.
- **Ties:** equal costs (MM-07), equal splits (MM-06), equal arm scores (MM-13), tied rankings (MM-11).

### Notes to include
- **Why an envy-free split always exists:** if two same-role players both gain by swapping, total within-team affinity rises by the sum of their gains. So the split with the highest total has no such pair. This depends on affinity being symmetric.
- **A departure from the README:** a search over all 16 splits replaces Gale-Shapley.
- **Test inputs:** the property tests need generators that deliberately produce feasible, infeasible and boundary-ping queues. Random queues alone could pass without reaching those cases.

## What it must not do
- Write any code, stubs or test files.
- Change any file other than `spec.md`. Harness trail entries go through its own command, never by hand-editing.
- Present a chosen value as if it came from `README.md`.
- Relax the ping cap for anyone, including long waiters.

## How we will know it is done
Run these in PowerShell from the project folder.
- **Rule ids:** `Select-String -Path spec.md -Pattern '^\| MM-\d\d '` shows MM-01 to MM-17, each once. Each row has a test type and a test name.
- **Modules:** `Select-String -Path spec.md -SimpleMatch 'core.py','teams.py','sim.py','bandit.py','api.py'` finds all five.
- **Numbers:** reading the file shows ping `< 60`, 2 per role, weight clip 10 and floor 0.01, with chosen values marked.
- **Edge cases:** fewer than 10 players, ping over the cap, disconnects and ties each have a stated outcome.
- **No code:** no code blocks or new `.py` files exist.

## Files likely involved
- `spec.md` (new, the only deliverable)
- `README.md` (read only)

## Open questions
None of these blocks writing `spec.md`. It uses the defaults above and lists these.
1. **Where does affinity come from?** The README gives no preference model. If it is all 0, every split is envy-free and team MMR gap decides.
2. **Should affinity outrank balance?** As written, a split with slightly higher affinity wins even if its MMR gap is much larger.
3. **What do players actually rank?** "This match" against "a fair match" is a placeholder for the README's ordinal fairness ranking.
4. **Should long waiters get priority?** As written they can starve, because waiting only breaks ties through input order.
5. **Is ping one value per player?** This assumes a single server.
