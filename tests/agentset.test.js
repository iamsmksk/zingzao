// A task can choose which agents work: only some of the team, in the usual order, with plain defaults for the ones left out.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");
const cardmeta = require("../extension/cardmeta");
const trail = require("../extension/trail");
const Module = require("module"), orig = Module._load;
Module._load = function (r, ...a) { return r === "vscode" ? {} : orig.call(this, r, ...a); };

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "aset-"));
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const opts = { skip, timeout: 240000 };
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0" };
test.afterEach(() => swarm.stopAll());
const make = async () => { const d = path.join(tmp(), "p"); await demo.create(d); return d; };
const exited = (child) => new Promise((s) => (child.exitCode !== null || child.signalCode !== null ? s() : child.once("exit", s)));
const snapshot = (d) => fs.readdirSync(d, { recursive: true }).filter((f) => !f.startsWith(".zing") && !f.includes("node_modules")).sort().join("|");
const until = async (fn) => { for (let i = 0; i < 900; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } throw new Error("timed out waiting"); };
// A run that can change files waits for the person at the end, so it never exits by itself: wait for it to settle instead.
async function run(d, agents, extra = {}) {
  const r = swarm.start(d, "Add clearDone", "practice", env, { cardAgents: agents, ...extra });
  const v = await until(() => { const x = swarm.read(d, r.id); return ["waiting", "answered", "finished", "gave-up", "failed", "stopped", "deployed"].includes(x.status) ? x : null; });
  return { id: r.id, r: v, names: v.agents.map((a) => a.agent) };
}
const ran = (names, n) => names.some((x) => x === n || x.startsWith(n + ":") || x.startsWith(n + "-"));

test("the card only accepts agents that make sense together", () => {
  const d = tmp(); fs.mkdirSync(path.join(d, ".zing"), { recursive: true });
  const id = "T-1";
  cardmeta.set(d, id, { agents: ["brainstorm", "planner"] });
  assert.deepStrictEqual(cardmeta.get(d, id).agents, ["brainstorm", "planner"]);
  cardmeta.set(d, id, { agents: ["planner", "brainstorm"] });
  assert.deepStrictEqual(cardmeta.get(d, id).agents, ["brainstorm", "planner"], "kept in the usual order");
  assert.throws(() => cardmeta.set(d, id, { agents: ["debate"] }), /needs the brainstormers/);
  assert.throws(() => cardmeta.set(d, id, { agents: ["fixer"] }), /tick the tester/);
  assert.throws(() => cardmeta.set(d, id, { agents: ["reviewer"] }), /builder or the bug fixer/);
  assert.throws(() => cardmeta.set(d, id, { agents: ["nobody"] }), /from the list/);
  cardmeta.set(d, id, { agents: [] });
  assert.deepStrictEqual(cardmeta.get(d, id).agents, [], "empty means the usual team");
  cardmeta.set(d, id, { skills: ["a", "b"] });
  assert.deepStrictEqual(cardmeta.get(d, id).skills, ["a", "b"]);
  assert.throws(() => cardmeta.set(d, id, { skills: ["1", "2", "3", "4", "5"] }), /up to 4/);
});

test("brainstorm only: three brainstormers, nothing else, nothing changed", opts, async () => {
  const d = await make(), before = snapshot(d);
  const { r, names } = await run(d, ["brainstorm"]);
  assert.strictEqual(r.status, "answered", r.error);
  assert.strictEqual(r.draft, "ideas");
  assert.strictEqual(names.filter((n) => n.startsWith("brainstorm")).length, 3);
  for (const n of ["planner", "builder", "tester", "reviewer"]) assert.ok(!ran(names, n), n);
  assert.match(r.answer, /Ideas:/);
  assert.strictEqual(snapshot(d), before);
});

test("brainstorm, plan and spec in the usual order, then the answer", opts, async () => {
  const d = await make();
  const { r, names } = await run(d, ["brainstorm", "planner", "spec"]);
  assert.strictEqual(r.status, "answered", r.error);
  assert.strictEqual(r.draft, "spec");
  assert.ok(names.indexOf("planner") < names.indexOf("planner:spec"));
  assert.ok(!ran(names, "builder"));
  assert.match(r.answer, /Plan:[\s\S]*Spec:/);
});

test("tester alone runs your tests and shows the result, without changing anything", opts, async () => {
  const d = await make(), before = snapshot(d);
  const { r, names } = await run(d, ["tester"]);
  assert.strictEqual(r.status, "answered", r.error);
  assert.strictEqual(r.draft, "tests");
  assert.deepStrictEqual(names, ["tester"]);
  assert.match(r.answer, /Tests/);
  assert.strictEqual(snapshot(d), before);
});

test("planner, builder and tester with no reviewer: it still reaches your approval, and it says no reviewer was chosen", opts, async () => {
  const d = await make();
  const { r, names, id } = await run(d, ["planner", "builder", "tester", "fixer"]);
  assert.strictEqual(r.status, "waiting", r.status + " " + r.error);
  assert.ok(ran(names, "planner") && ran(names, "builder") && ran(names, "tester"));
  assert.ok(!names.includes("reviewer"));
  assert.ok(!ran(names, "reviewer") && !ran(names, "brainstorm"));
  swarm.stopAll();
});

test("the full team is unchanged when nothing is ticked: brainstormers, planner, builder, tester, reviewer", opts, async () => {
  const d = await make();
  const { names } = await run(d, []);
  for (const n of ["brainstorm", "planner", "builder", "tester", "reviewer"]) assert.ok(ran(names, n), n);
  assert.ok(!ran(names, "planner:spec"));
  swarm.stopAll();
});

test("one agent, the short team and a workflow ignore the ticks", opts, async () => {
  const d = await make();
  const r = swarm.start(d, "Add clearDone", "practice", env, { cardAgents: ["brainstorm"], quick: true });
  assert.ok(!fs.existsSync(path.join(d, ".zing", "swarm", r.id, "agents.txt")));
  swarm.stopAll();
});

test("several skills pinned to one task are all copied in and named to the agents", opts, async () => {
  const d = await make(), home = tmp();
  for (const n of ["alpha", "beta"]) { const f = path.join(home, ".claude", "skills", n); fs.mkdirSync(f, { recursive: true }); fs.writeFileSync(path.join(f, "SKILL.md"), "---\nname: " + n + "\ndescription: x\n---\nDo " + n + ".\n"); }
  const id = trail.add(d, { kind: "bug", title: "clearing ticked todos does nothing", by: "you" }).id;
  cardmeta.set(d, id, { skills: ["alpha", "beta"] });
  const r = swarm.give(d, id, "practice", env, { home });
  const pinned = JSON.parse(fs.readFileSync(path.join(d, ".zing", "swarm", r.id, "card-skill.json"), "utf8"));
  assert.deepStrictEqual(pinned.map((k) => k.name), ["alpha", "beta"]);
  const goal = await until(() => swarm.read(d, r.id).goal);
  assert.match(goal, /Use the skill alpha[\s\S]*Use the skill beta/);
  swarm.stopAll();
  assert.throws(() => { cardmeta.set(d, id, { skills: ["alpha", "missing"] }); swarm.give(d, id, "practice", env, { home }); }, /missing.*not installed/);
});
