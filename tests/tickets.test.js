// Trail items as tickets: one agent per claim even when they ask at once, claims that expire, and handing a ticket to the swarm.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");
const trail = require("../extension/trail");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "tick-"));
const make = async () => { const d = path.join(tmp(), "p"); await demo.create(d); return d; };
const bug = (d, title = "clearing ticked todos does nothing") => trail.add(d, { kind: "bug", title, by: "you" }).id;
const MIN = 60000;

// ---- the double claim
test("six agents asking for the same ticket at the same instant: exactly one gets it", { timeout: 180000 }, async () => {
  for (let round = 0; round < 4; round++) {
    const d = await make(), id = bug(d);
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    const won = await Promise.all([..."abcdef"].map((n) => new Promise((ok) =>
      cp.execFile(process.execPath, [path.join(d, ".zing", "trail.js"), "claim", id, "--by", "agent-" + n], { cwd: d, env }, (e) => ok(!e)))));
    assert.strictEqual(won.filter(Boolean).length, 1, "round " + (round + 1));
    assert.strictEqual(trail.claims(d).filter((c) => c.target === id).length, 1);
    assert.ok(trail.verify(d).ok);
  }
});

// ---- expiry
test("a claim by an agent that went quiet for over an hour is free again", async () => {
  const d = await make(), id = bug(d);
  trail.claim(d, id, "agent-a");
  const t0 = Date.now();
  assert.strictEqual(trail.claims(d, t0 + 55 * MIN).length, 1);
  assert.strictEqual(trail.claims(d, t0 + 65 * MIN).length, 0);
  assert.throws(() => trail.claim(d, id, "agent-b", "build", t0 + 55 * MIN), /already claimed by agent-a/);
  trail.claim(d, id, "agent-b", "build", t0 + 65 * MIN);
  assert.deepStrictEqual(trail.claims(d).map((c) => c.by), ["agent-b"], "and the old claim does not come back beside the new one");
});

test("an agent that keeps logging keeps its claim", async () => {
  const d = await make(), id = bug(d);
  const c = trail.claim(d, id, "agent-a");
  await new Promise((r) => setTimeout(r, 2500));
  trail.add(d, { kind: "note", title: "still on it", by: "agent-a" });
  assert.strictEqual(trail.claims(d, Date.parse(c.ts) + 60 * MIN + 1500).length, 1);
});

test("an agent that keeps editing files keeps its claim, even without logging", async () => {
  const d = await make(), id = bug(d);
  trail.claim(d, id, "agent-a");
  trail.setEnforce(d, true);
  const t0 = Date.now();
  assert.ok(trail.guard(d, d, { tool_input: { file_path: path.join(d, "todo.js") } }).allow);
  const beat = path.join(d, ".zing", "trail", "alive", "agent-a");
  fs.utimesSync(beat, (t0 + 50 * MIN) / 1000, (t0 + 50 * MIN) / 1000);
  assert.strictEqual(trail.claims(d, t0 + 90 * MIN).length, 1);
  assert.strictEqual(trail.claims(d, t0 + 120 * MIN).length, 0);
});

test("the time can be changed or switched off in harness.json, and the swarm's claims never expire", async () => {
  const d = await make(), a = bug(d), b = bug(d, "another one");
  trail.claim(d, a, "agent-a");
  trail.claim(d, b, "swarm");
  const later = Date.now() + 3 * 24 * 60 * MIN;
  assert.deepStrictEqual(trail.claims(d, later).map((c) => c.by), ["swarm"], "it may be waiting for your approval for days");
  const file = path.join(d, ".zing", "harness.json"), cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ ...cfg, claimExpiresMinutes: 0 }));
  assert.strictEqual(trail.claims(d, later).length, 2);
});

// ---- projects that already exist have their own copy of trail.js
test("an old copy of trail.js in a project is brought up to date; anything else is left alone", async () => {
  const d = await make(), copy = path.join(d, ".zing", "trail.js"), mine = fs.readFileSync(require.resolve("../extension/trail"), "utf8");
  fs.writeFileSync(copy, "// The harness trail: an older version\n");
  assert.ok(trail.refreshCopy(d));
  assert.strictEqual(fs.readFileSync(copy, "utf8"), mine);
  assert.ok(!trail.refreshCopy(d), "nothing to do the second time");
  fs.writeFileSync(copy, "// The harness trail:\nconst SCRIPT_VERSION = 999;\n");
  assert.ok(!trail.refreshCopy(d), "never replaces a newer one");
  fs.writeFileSync(copy, "// my own script that happens to have this name\n");
  assert.ok(!trail.refreshCopy(d));
  assert.ok(!trail.refreshCopy(tmp()), "and it never creates one");
});

// ---- give a ticket to the swarm
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const opts = { skip, timeout: 180000 };
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0" };
test.afterEach(() => swarm.stopAll());
const exited = (child) => new Promise((s) => (child.exitCode !== null || child.signalCode !== null ? s() : child.once("exit", s)));
async function until(d, id, ok) {
  for (let i = 0; i < 300; i++) { const r = swarm.read(d, id); if (ok(r)) return r; await new Promise((s) => setTimeout(s, 300)); }
  assert.fail("never got there: " + JSON.stringify(swarm.read(d, id)).slice(0, 1500));
}
const state = (d, id) => trail.states(d)[id];

test("giving a bug to the agents claims it, and approving their work closes it; undo reopens it", opts, async () => {
  const d = await make();
  const id = trail.add(d, { kind: "bug", title: "there is no way to clear ticked todos", text: "Add clearDone, with a test.", by: "you" }).id;
  const s = swarm.give(d, id, "practice", env);
  assert.deepStrictEqual(trail.claims(d).map((c) => [c.target, c.by]), [[id, "swarm"]]);
  let r = await until(d, s.id, (x) => x.status === "waiting");
  assert.match(r.goal, new RegExp(id));
  assert.match(r.goal, /no way to clear ticked todos/);
  assert.match(r.goal, /Add clearDone, with a test/);
  assert.strictEqual(r.ticket, id);
  swarm.settle(d);
  assert.strictEqual(trail.claims(d).length, 1, "still held while it waits for you");
  assert.strictEqual(state(d, id), "open");
  swarm.decide(d, s.id, "approve", "", env);
  await exited(s.child);
  swarm.settle(d);
  assert.strictEqual(state(d, id), "fixed");
  assert.strictEqual(trail.claims(d).length, 0);
  const n = trail.list(d, { limit: 500 }).length;
  swarm.settle(d);
  assert.strictEqual(trail.list(d, { limit: 500 }).length, n, "settling twice logs nothing new");
  swarm.undo(d, s.id);
  swarm.settle(d);
  assert.strictEqual(state(d, id), "open");
});

test("rejecting their work puts the ticket back, still open", opts, async () => {
  const d = await make(), id = bug(d);
  const s = swarm.give(d, id, "practice", env);
  await until(d, s.id, (x) => x.status === "waiting");
  swarm.decide(d, s.id, "reject", "", env);
  await exited(s.child);
  swarm.settle(d);
  assert.strictEqual(state(d, id), "open");
  assert.strictEqual(trail.claims(d).length, 0);
});

test("a run that failed but can be retried keeps the ticket", opts, async () => {
  const d = await make(), id = bug(d);
  const s = swarm.give(d, id, "practice", { ...env, ZING_SWARM_FAIL: JSON.stringify({ agent: "reviewer", error: "something odd happened", times: 1 }) });
  await exited(s.child);
  assert.ok(swarm.read(d, s.id).canRetry);
  swarm.settle(d);
  assert.strictEqual(trail.claims(d).length, 1);
});

test("a plan item that is approved gets its implementation logged against it", opts, async () => {
  const d = await make();
  const id = trail.addPlanItem(d, { title: "Clear ticked todos", by: "you", contract: { acceptance: ["clearDone removes ticked todos"], gate: "tests" } }).id;
  const s = swarm.give(d, id, "practice", env);
  const r = await until(d, s.id, (x) => x.status === "waiting");
  assert.match(r.goal, /clearDone removes ticked todos/, "the agents are told what done means");
  swarm.decide(d, s.id, "approve", "", env);
  await exited(s.child);
  swarm.settle(d);
  assert.ok(trail.list(d, { kind: "impl", ref: id }).length);
  assert.strictEqual(trail.claims(d).length, 0);
});

test("a ticket someone else holds, or one that is closed, cannot be given away; a run that cannot start gives it back", opts, async () => {
  const d = await make(), a = bug(d), b = bug(d, "second"), c = bug(d, "third");
  trail.claim(d, a, "agent-a");
  assert.throws(() => swarm.give(d, a, "practice", env), /already claimed by agent-a/);
  trail.setStatus(d, b, "fixed", "", "you");
  assert.throws(() => swarm.give(d, b, "practice", env), /not open/);
  assert.throws(() => swarm.give(d, c, "nonsense", env), /Unknown runner/);
  assert.ok(!trail.claims(d).some((x) => x.target === c));
});
