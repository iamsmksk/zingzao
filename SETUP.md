# Setting this demo up on another device

This branch (`harness-demo`) holds a ready-made ZingZao harness demo: a small todo page with tests, a project knowledge map, and a finished, hash-chained trail (`.zing/`) that shows two agents (`builder` and `reviewer`) claiming items, a review, a question answered and one still waiting for you.

1. Install Node.js (nodejs.org) so `node` is on the PATH. The trail script, hooks and test gate need it.
2. Get the branch: `git clone --branch harness-demo --single-branch https://github.com/iamsmksk/zingzao.git zingzao-harness-demo`
3. Open that folder in ZingZao (File > Open Folder), then open the Agent hub and look at the **Harness** and **How it works** tabs.
4. Check it is intact: `node .zing/trail.js verify` should print `OK: 49 entries`.
5. Run its tests: `node --test`.

Read `README.md` next for the picture, the reading order and the section "Two agents on one project". The history was staged by a script (entries are marked `by: demo`, `builder`, `reviewer` or `you`); the hash chain and the test runs are real.

To try the multi-agent workspaces yourself, make the folder a git repository with a first commit (`git init`, `git add -A`, `git commit -m first`), then press **Start an agent workspace** in the Harness tab.

To try the **agent swarm** (ZingZao 0.48.0 or newer): open the Agent hub, click the **Agent swarm** tab, press **Set up LangGraph** once (needs Python 3.10+ and the internet), then **Run the demo (free)**. For real agents, install Claude Code and sign in on that device first.

You can also rebuild this folder anywhere with the **Create the demo project** button in the How it works tab. The ZingZao extension itself comes from the `main` branch.

To try **workflows**: in the same tab press **New workflow**, choose **race two ideas**, save it and run it with practice agents. If an earlier run is still waiting for Approve or Reject, answer that one first.

To try a **Try-out** (an experiment that checks an idea will work before anything is built): **New workflow** > **try before building** > save it and run it with real agents.

To try a **team build** (several builders at once): in the Agent swarm tab type `add a note to all 15 modules`, press **Use big job**, pick practice agents and press Run.

To try **giving a ticket to the agents**: in the Harness tab find an open follow-up, press **Give to agents** and pick practice agents.

To try **the same task two ways**: run the swarm, and when it waits for you click **Builder** in the graph, write what should be different and press **Try again**. Use real agents to see your sentence change the code.

To try **the Board and tasks that wait for each other**: install beads (`npm install -g @beads/bd`), open the Agent hub, click **Beads** and press **Set up beads in this folder**. Then add tasks on the **Board** tab. Beads is set up local-only, so tasks are not part of this branch.

To try **an idea turned into tasks**: on the **Board** tab, write your idea under *Have an idea, but not the tasks?* and press **Ask me questions** (needs Claude Code and beads). Pictures of the page on the Approve card need Microsoft Edge and Node.
