# Bugs

Newest first. Full details; the index is in TRAIL.md.

### BUG-0005 · 2026-12-24T15:51:39+05:30 · claude
**Bandit state grows without limit and is rewritten on every tick and result**

closed ids and pending matches are never pruned. Measured 180 KB of state after 5000 closed matches. Matches with no ranking stay pending for ever.

Refs: file:matchmaker/bandit.py

hash: `06c82c25b3e5`

### BUG-0004 · 2026-12-24T15:51:38+05:30 · claude
**A player in a pending match can queue again and be matched twice**

Found by reading, not run (Redis unavailable). POST /queue only checks the queue hash (hsetnx), not pending matches.

Refs: file:matchmaker/api.py

hash: `5cd4d8f01fdf`

### BUG-0003 · 2026-12-24T15:51:36+05:30 · claude
**Build tab never shows trail status changes**

ui_api._build reads entry['status']; the trail writes status changes as separate entries with 'updates' and 'state'. Reproduced: BUG-0001 shows empty status though STA-0004 marks it fixed. The fixture in tests/test_ui_project.py uses the wrong shape, so tests miss it.

Refs: file:matchmaker/ui_api.py, file:tests/test_ui_project.py

hash: `b7fd2e445008`

### BUG-0002 · 2026-12-24T15:51:35+05:30 · claude
**Matching mixes far-apart skill groups even when each group could fill a match**

Reproduced with make_match: 10 players at MMR 500 and 10 at 3000, same ping and comfort, gives a match with 5 of each. Cause: skill cost is distance from the whole queue's mean, capped at 1000, so everyone costs the same. Code follows spec.md, so the spec needs changing.

Refs: file:matchmaker/core.py

hash: `14e4c3835858`

### BUG-0001 · 2026-12-22T22:55:15+05:30 · you
**Tests use fakeredis, not a real Redis**

tests/api_support.py builds the API tests on fakeredis. This is a serious service: the tests must use a real Redis server. One is running at redis://127.0.0.1:6379 (version 7). Use REDIS_URL from the environment, default redis://127.0.0.1:6379/15 (database 15 is only for tests). Empty that database (flushdb) when a Service is created. The slow-client test helper must subclass redis.Redis instead. If Redis cannot be reached the tests must FAIL with a clear message saying to start Redis (never skip). Remove every mention of fakeredis from tests, README and spec.md and say the tests need a running Redis. The matchmaker/ code must not change unless a test proves a real bug; if one does, stop and say so.

hash: `c2bdf29414f3`
