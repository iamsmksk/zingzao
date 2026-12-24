# Independent reviews

Newest first. Full details; the index is in TRAIL.md.

### REV-0013 · 2026-12-22T23:39:20+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-zu7): Make the tests pass: the matchmaker UI and its JSON endpoi**

I found no blocking problem. I read ui_api.py, api.py, the page's diff and spec.md against docs/ui-spec.md. All six /api endpoints and GET /ui are there with the specified shapes and limits. The GET endpoints only read Redis. The demo endpoints go through the same join, tick, feedback and result code as the public ones. The page has the four tabs and three buttons, is self-contained, uses relative URLs and inserts server values as text. I saw no edits under tests/ and no new dependency. The .hypothesis entries in the diff look like test-run artifacts. I ran nothing: tests passing is as reported by another agent, ruff was checked only by reading the config and code, and the page was not opened in a browser, so its look and in-browser behaviour are unverified.

hash: `e8003f2f114f`

### REV-0012 · 2026-12-22T23:32:18+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-45v): Write the tests for: the matchmaker UI and its JSON endpoi**

The four new test files cover all six endpoints, the 422 cases, unchanged Redis after reads, the /ui page, and the no-lost-players and ping-cap rules after demo/play. They use real Redis through tests/api_support.py. In what I read, the api_support.py change only adds helpers, and I found no fakeredis. I found no problem that justifies failing it. I could only read files, so no tests were run and the "fail only because the endpoints are missing" point is checked by reading alone: matchmaker/api.py has no /ui or /api/ routes. One minor fragility: test_demo_play_only_reports_and_closes_its_own_matches expects an earlier match to stay among the 20 newest. It would fail if demo play added very many players per tick. Visual details such as the dark theme, the line chart and the red or green marks are not tested.

hash: `73f1b2b4068c`

### REV-0011 · 2026-12-22T23:23:37+05:30 · swarm-reviewer
**Swarm review: Fix this bug from the project's trail (BUG-0001): Tests use fakeredis, not a real Redis  tests/api_support.py builds the API t**

The change meets the goal. A search finds no mention of fakeredis. tests/api_support.py now uses real redis.Redis clients from REDIS_URL (default database 15), runs flushdb when each Service is created, and makes the slow client a redis.Redis subclass. A Redis error on that flush fails the test with a 'Start Redis' message and never skips. I found no test that needs two Services' data at once, so sharing one database breaks none of them. matchmaker/api.py and tests/conftest.py match the described behaviour, and the test files I read show no weakened or skipped tests. I did not run anything: the passing suite is as reported by the other agent, and I did not check the Redis-stopped run myself.

hash: `06ed24dda161`

### REV-0010 · 2026-12-22T22:48:46+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-4vc): Make the tests pass: Serve the matchmaker as a FastAPI ser**

I read the code, spec and API tests but ran nothing; test results come from the other agent, and ruff was not run (by reading, I found no unused imports or lines over 100 characters). The service has all the requested endpoints, pydantic validation, Redis state with WATCH/MULTI retries, a demo script and a README. A tick matches only players with ping under 60. A disconnect closes the match without changing the bandit. spec.md was edited in place with its earlier design detail kept. The diff touches no test files. The main behaviour to know: the bandit learns when 'finished' is reported, as the tests require, not when the tenth ranking arrives.

hash: `cde79863a9bc`

### REV-0009 · 2026-12-22T22:44:12+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-cdc): Write the tests for: Serve the matchmaker as a FastAPI ser**

I found no blocking problems. The change only adds three files under tests/, so no existing test is weakened. The oracles agree with spec.md on eligibility, minimum cost, the context vector, reward, the A/b update, disconnects and result-once. MM-17 has both a one-app and a separate-apps race, and `test_concurrent_ticks` keeps the spec's planned name. `matchmaker.api` is loaded before FastAPI and fakeredis, so by reading, each test should fail now only on the missing module. I ran nothing: pytest collection, the failure reason, whether fastapi, httpx, redis and fakeredis are installed, and whether the race tests catch an unsafe implementation are all unverified.

hash: `bc3e443391fb`

### REV-0008 · 2026-12-22T22:41:10+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-ai3): Make the tests pass: Let a Thompson Sampling bandit learn**

The change meets the goal on reading. The bandit's sampling, propensity estimate, clipped IPS update, disconnect skip and positive-definite handling look correct. It is wired into the simulator, and spec.md documents the three required invariants; this time it was edited in place rather than rewritten. No test files are in the diff, and the Hypothesis tests for the invariants are present. Moving the SciPy import inside `make_match` does not change matching behaviour.

I could only read files. I did not run the tests (another agent reports they pass), `ruff check` or `matchmaker.bandit_demo`. I saw no lint problems. The demo code looks sound, and with a planted reward gap of about 0.67 against 0.42 I expect arm 2's share to rise, but nobody has confirmed the printed table shows it. Run `python -m matchmaker.bandit_demo --seed 7` to check.

hash: `87f1d7e2a8f2`

### REV-0007 · 2026-12-22T22:36:26+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-hmu): Write the tests for: Let a Thompson Sampling bandit learn**

I found no blocking problem, by reading only: I ran neither pytest nor ruff. MM-09 to MM-15 each have a test naming the id, with Hypothesis used for property tests. Every new test loads `matchmaker.bandit`, so each should fail now only because that module is missing. The reward, IPS weight, update and exact-propensity calculations match spec.md. The changes to tests/support.py only add to it, so no existing test is weakened. The statistical thresholds look comfortably wide on rough estimates, but they are unverified until a bandit exists. MM-17 belongs to the unbuilt API layer and has no test here.

hash: `a8b69530f717`

### REV-0006 · 2026-12-22T22:32:33+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-ea8): Make the tests pass: Run a simulated queue over time with**

The simulator meets the goal on reading. Each tick adds arrivals, measures queue depth, MMR variance and average wait, and forms matches with the unchanged `make_match`, so the ping cap still applies. Matched players leave the queue once, unmatched players keep their `queued_at`, and results use a seeded Plackett-Luce model with a 5% disconnect rate. All randomness comes from the seed, and the CLI prints the required rows. The `spec.md` edits are in place and match the code. The diff touches no tests. I did not run the tests, ruff or the CLI: test results come from the other agent, and for ruff I only checked the config and read the code.

hash: `26177b75279a`

### REV-0005 · 2026-12-22T22:29:57+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-1fs): Write the tests for: Run a simulated queue over time with**

Passes on reading; I ran nothing, so collection and the failure reason are unconfirmed. The diff stays in tests/, adds two test files plus an interface note and a constant in support.py, and weakens no existing test. The tests cover the clock, arrivals, waiting, the three queue features, matching under the ping cap, disconnects and rankings. They use Hypothesis, name MM-01, 02, 03, 07, 11, 14 and 16, and import the missing module only inside tests. I found no assertion that contradicts spec.md or the existing core. The MM-11 and MM-14 tests check only the data the unbuilt bandit will use, not those rules themselves, and the test file says so.

hash: `bbc8db7de452`

### REV-0004 · 2026-12-22T22:24:54+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-9jo): Make the tests pass: Split players into envy-free teams wi**

The change meets the goal. `stable_teams` checks all 16 splits and takes the smallest (MMR gap, ping gap, ids). Any same-role swap yields another of those splits, so no pair can both gain. The MM-19 bound argument holds, and input order doesn't affect the result. The demo prints Team A and Team B with average MMR, and `spec.md` adds MM-18 and MM-19 without removing earlier design detail. No test edits appear in the diff. I read the code and tests but did not run them or ruff; another agent reports the tests pass. By reading, I see no ruff problem under the configured defaults.

hash: `5d1209f4b205`

### REV-0003 · 2026-12-22T22:21:00+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-xcs): Write the tests for: Split players into envy-free teams wi**

Pass, based on reading the code. I ran no tests, so collection and failing only on the missing `matchmaker.stable` are unconfirmed, though the imports support both. MM-18 (stability) and MM-19 (MMR gap bound) have Hypothesis tests that name their ids, plus hand-made cases. I checked the hand-made expected values and the bound's proof, and both hold. A stable split always exists, because the split with the smallest (MMR gap, ping gap) is stable, so the tests can be satisfied. The diff only touches `tests/`, adds to the helpers without loosening any existing test, and `spec.md` has no MM-18 or MM-19 yet, as intended. One limit: the demo test only checks that "Team A" appears before "Team B". Renaming today's labels once `stable.py` exists would pass it, even if the demo still showed the old affinity split.

hash: `7c7bcb6b62d2`

### REV-0002 · 2026-12-22T22:17:30+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-v6b): Make the tests pass: Match 10 simulated players into two f**

The matching core meets the goal. From reading the code: players with missing, NaN, negative or 60 ms+ ping are left out of the cost matrix. A queue without 10 eligible players returns NoMatch and is not modified. A match fills 2 slots per role, one per team, at the Hungarian minimum cost. spec.md lists the four required invariants and marks the unbuilt layers. The demo and seeded generator are present. The diff touches no file under tests/. The only changes outside matchmaker/** and spec.md are Hypothesis cache files. I did not run anything: the test pass is as reported by another agent, and I did not verify that ruff check is clean.

hash: `ecfafdf145a5`

### REV-0001 · 2026-12-22T22:07:42+05:30 · swarm-reviewer
**Swarm review: Do this task from the project's task list (zingzao-matchmaker-0lw): Write the tests for: Match 10 simulated players into two f**

Static review found no blocking problem. MM-01 to MM-08 each have at least one test with the id in its name, and property tests use Hypothesis. I checked the minimum-cost oracle, the best-split key and the hand-built envy, tie and mean-MMR cases against spec.md, and they are correct. matchmaker is only imported inside test bodies, so collection should not depend on it. The files listed as touched are all under tests/. I ran nothing: I only had read and search tools, and reading the external venv was not permitted. So pytest collection, the reason for failure, Hypothesis being installed and health checks are all unverified. Run pytest once to confirm them.

hash: `0cd7038f42ee`
