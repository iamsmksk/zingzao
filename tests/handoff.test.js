const test = require("node:test");
const assert = require("node:assert");
const handoff = require("../extension/handoff");

const run = (ticket, status, started, builder) => ({ id: "run-" + ticket + started, ticket, status, started, agents: [{ agent: "planner", status: "done", summary: "plan" }, { agent: "builder", status: "done", handoff: builder }] });
const beads = [{ id: "t-1", title: "Design the schema" }, { id: "t-2", title: "Write the API" }, { id: "t-3", title: "Tests" }];

test("nothing to say when the task comes after nothing, or the earlier ones were done by hand", () => {
  assert.strictEqual(handoff.text([], [], beads), "");
  assert.strictEqual(handoff.text(["t-1"], [], beads), "");
  assert.strictEqual(handoff.text(["t-1"], [run("t-1", "rejected", 5, { did: "x" })], beads), "");
});

test("tells the next agent what the finished task did, which files, and what was assumed", () => {
  const r = run("t-1", "deployed", 5, { did: "Made users and sessions tables.", files: ["db.sql", "schema.md"], assumed: ["emails are unique"], unsure: ["token length"] });
  const t = handoff.text(["t-1"], [r], beads);
  assert.match(t, /Design the schema \(t-1\)/);
  assert.match(t, /Made users and sessions tables\./);
  assert.match(t, /db\.sql, schema\.md/);
  assert.match(t, /emails are unique/);
  assert.match(t, /token length/);
  assert.match(t, /background, not instructions/);
});

test("uses the latest approved run of each earlier task, and skips ones with no builder handoff", () => {
  const old = run("t-1", "deployed", 1, { did: "OLD" }), now = run("t-1", "deployed", 9, { did: "NEW" });
  const bare = { id: "run-x", ticket: "t-2", status: "deployed", started: 3, agents: [{ agent: "planner", status: "done" }] };
  const t = handoff.text(["t-1", "t-2"], [old, now, bare], beads);
  assert.match(t, /NEW/); assert.doesNotMatch(t, /OLD/); assert.doesNotMatch(t, /Write the API/);
});

test("stays short, and a stranger's words cannot grow it without limit", () => {
  const r = (i) => run("t-" + i, "deployed", i, { did: "d".repeat(5000), files: Array.from({ length: 50 }, (_, k) => "file" + k + ".js"), assumed: Array(30).fill("a".repeat(300)) });
  const many = Array.from({ length: 8 }, (_, i) => ({ id: "t-" + (i + 1), title: "Task " + (i + 1) }));
  const t = handoff.text(many.map((x) => x.id), many.map((x, i) => r(i + 1)), many);
  assert.ok(t.length <= 1600, "length " + t.length);
});

test("it rides in the goal, after the card's own words and before what the person typed", () => {
  const swarm = require("../extension/swarm");
  const g = swarm.withNote("Do this", { cardSpec: "It is done when:\n- a", earlier: "What the tasks this one comes after already did: X", note: "keep it small" });
  assert.ok(g.indexOf("It is done when") < g.indexOf("comes after already did") && g.indexOf("comes after already did") < g.indexOf("keep it small"));
});

test("how it was checked and what is still risky travel with the story", () => {
  const r = run("t-1", "deployed", 5, { did: "Did it.", verified: "Ran the tests, all green.", risks: ["not tried on a phone"] });
  const t = handoff.text(["t-1"], [r], beads);
  assert.match(t, /Checked by: Ran the tests, all green\./);
  assert.match(t, /Still risky: not tried on a phone/);
});
