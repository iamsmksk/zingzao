// Beads tasks as tickets: claimed when given to the agents, closed on approval, unlocking what waited for them.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const trail = require("../extension/trail");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");
let beads = null; try { beads = require("../extension/beads"); } catch (_) {}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "beads-"));
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0" };
const noBd = beads && !beads.installed() && "beads (bd) is not installed on this machine";
const opts = { skip: noBd, timeout: 240000 };
const runOpts = { skip: noBd || (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 240000 };
test.afterEach(() => swarm.stopAll());
const exited = (child) => new Promise((s) => (child.exitCode !== null || child.signalCode !== null ? s() : child.once("exit", s)));
async function until(d, id, ok) {
  for (let i = 0; i < 300; i++) { const r = swarm.read(d, id); if (ok(r)) return r; await new Promise((s) => setTimeout(s, 300)); }
  assert.fail("never got there: " + JSON.stringify(swarm.read(d, id)).slice(0, 1500));
}
const make = async () => { const d = path.join(tmp(), "p"); await demo.create(d); beads.setup(d); return d; };
const get = (d, id) => beads.list(d).find((b) => b.id === id);

test("a task that waits for another is blocked until that one is closed", opts, async () => {
  const d = await make();
  const a = beads.create(d, { title: "Database" }), b = beads.create(d, { title: "Login page", after: [a] });
  assert.deepStrictEqual(get(d, b).blockedBy, [a]);
  assert.deepStrictEqual(get(d, a).blockedBy, []);
  beads.close(d, a, "you", "done by hand");
  assert.deepStrictEqual(get(d, b).blockedBy, []);
  assert.strictEqual(get(d, a).status, "closed");
});

test("one agent per task, and giving it back frees it", opts, async () => {
  const d = await make(), a = beads.create(d, { title: "one" });
  beads.claim(d, a, "swarm");
  assert.throws(() => beads.claim(d, a, "other"), /already claimed by swarm/);
  beads.unclaim(d, a, "swarm");
  beads.claim(d, a, "other");
  assert.strictEqual(get(d, a).holder, "other");
});

test("a title is only ever text: nothing in it runs or is read as an option", opts, async () => {
  const d = await make(), marker = path.join(d, "owned.txt");
  const title = '--help & echo x > owned.txt | "quoted" $(echo no) %PATH%';
  const id = beads.create(d, { title, text: "-rf ; del *" });
  assert.strictEqual(get(d, id).title, title);
  assert.ok(!fs.existsSync(marker));
  assert.throws(() => beads.claim(d, "--force", "swarm"), /not a task id/);
});

test("tasks are not stamped with the email from your git settings", opts, async () => {
  const d = await make();
  beads.create(d, { title: "private" });
  const raw = JSON.stringify(beads.raw(d));
  const mine = (() => { try { return require("child_process").execFileSync("git", ["config", "--global", "user.email"]).toString().trim(); } catch (_) { return ""; } })();
  if (mine) assert.ok(!raw.toLowerCase().includes(mine.toLowerCase()), "found the global git email in the task");
});

test("approving the agents' work closes the task and unlocks the next; undo reopens it", runOpts, async () => {
  const d = await make();
  const a = beads.create(d, { title: "there is no way to clear ticked todos", text: "Add clearDone, with a test." }), b = beads.create(d, { title: "a button for it", after: [a] });
  assert.throws(() => swarm.give(d, b, "practice", env), /waiting for/);
  const s = swarm.give(d, a, "practice", env);
  assert.strictEqual(get(d, a).holder, "swarm");
  const r = await until(d, s.id, (x) => x.status === "waiting");
  assert.match(r.goal, /Add clearDone, with a test/);
  assert.strictEqual(r.ticket, a);
  swarm.settle(d);
  assert.strictEqual(get(d, a).status, "in_progress");
  swarm.decide(d, s.id, "approve", "", env);
  await exited(s.child);
  swarm.settle(d);
  assert.strictEqual(get(d, a).status, "closed");
  assert.deepStrictEqual(get(d, b).blockedBy, []);
  assert.ok(trail.list(d, { ref: "bead:" + a }).length, "and the harness trail says who did it");
  swarm.undo(d, s.id);
  swarm.settle(d);
  assert.strictEqual(get(d, a).status, "open");
  assert.strictEqual(get(d, a).holder, "");
});

test("rejecting puts the task back, free for anyone", runOpts, async () => {
  const d = await make(), a = beads.create(d, { title: "clear ticked todos" });
  const s = swarm.give(d, a, "practice", env);
  await until(d, s.id, (x) => x.status === "waiting");
  swarm.decide(d, s.id, "reject", "", env);
  await exited(s.child);
  swarm.settle(d);
  assert.strictEqual(get(d, a).status, "open");
  assert.strictEqual(get(d, a).holder, "");
});

test("a task can be tried again differently and closes with the version that is kept", runOpts, async () => {
  const d = await make(), a = beads.create(d, { title: "clear ticked todos" });
  const s = swarm.give(d, a, "practice", env);
  await until(d, s.id, (x) => x.status === "waiting");
  const t = swarm.whatif(d, s.id, { agent: "builder", note: "shorter" }, env);
  await until(d, t.id, (x) => x.status === "waiting");
  swarm.decide(d, t.id, "approve", "", env);
  await exited(t.child);
  swarm.settle(d);
  await exited(s.child);
  swarm.settle(d);
  assert.strictEqual(get(d, a).status, "closed");
});

test("the agents never get the task database, so an approval cannot write an old copy of it back", runOpts, async () => {
  const d = await make(); beads.create(d, { title: "x" });
  const s = swarm.start(d, "Add a clearDone function, with a test", "practice", env);
  const r = await until(d, s.id, (x) => x.status === "waiting");
  assert.ok(!fs.existsSync(path.join(r.workDir, ".beads")));
  assert.ok(!r.approval.files.some((f) => /beads|dolt/.test(f.file)));
});

test("chat agents are told the folder uses beads", opts, async () => {
  const d = await make();
  assert.match(trail.activeText(d), /bd ready/);
});
