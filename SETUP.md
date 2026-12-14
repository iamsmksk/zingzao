# Setting this demo up on another device

This branch (`harness-demo`) holds a ready-made ZingZao harness demo: a small todo page with tests, a project knowledge map, and a finished, hash-chained trail (`.zing/`).

1. Install Node.js (nodejs.org) so `node` is on the PATH. The trail script, hooks and test gate need it.
2. Get the branch: `git clone --branch harness-demo --single-branch https://github.com/iamsmksk/zingzao.git zingzao-harness-demo`
3. Open that folder in ZingZao (File > Open Folder), then open the Agent hub and look at the **Harness** and **How it works** tabs.
4. Check it is intact: `node .zing/trail.js verify` should print `OK: 33 entries`.
5. Run its tests: `node --test`.

Read `README.md` next for the picture and the reading order. The history was staged by a script (entries are marked `by: demo`); the hash chain and the test runs are real.

You can also rebuild this folder anywhere with the **Create the demo project** button in the How it works tab.
