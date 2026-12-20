// Parallel builders in the normal swarm: the job is split, each piece is built in its own copy, the pieces are merged and tested.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");
const cardmeta = require("../extension/cardmeta");
const Module = require("module"), orig = Module._load;
Module._load = function (r, ...a) { return r === "vscode" ? {} : orig.call(this, r, ...a); };

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "par-"));
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const opts = { skip, timeout: 240000 };
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0" };
test.afterEach(() => swarm.stopAll());

const make = async () => { const d = path.join(tmp(), "p"); await demo.create(d); return d; };
const get = (d, rel) => fs.readFileSync(path.join(d, rel), "utf8");
const exited = (child) => new Promise((s) => (child.exitCode !== null || child.signalCode !== null ? s() : child.once("exit", s)));
async function settle(d, id) {
  for (let i = 0; i < 480; i++) {
    const r = swarm.read(d, id);
    if (r.status === "waiting" || !r.active) return r;
    await new Promise((x) => setTimeout(x, 250));
  }
  assert.fail("timed out");
}
async function go(d, goal, builders, e = env, extra = {}) {
  const r = swarm.start(d, goal, "practice", e, { cardBuilders: builders, ...extra });
  return { id: r.id, r: await settle(d, r.id), child: r.child };
}
const parts = (r) => r.agents.filter((a) => /^builder:part:\d+$/.test(a.agent));
const log = (r) => r.agents.map((a) => a.log.join("\n")).join("\n");

test("with 3 builders the job is split, built at the same time in separate copies, and put together", opts, async () => {
  const d = await make();
  const { id, r, child } = await go(d, "Write three notes", 3);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.deepStrictEqual(r.approval.files.map((f) => f.file).filter((f) => f.startsWith("notes/")), ["notes/one.txt", "notes/three.txt", "notes/two.txt"]);
  const ps = parts(r);
  assert.strictEqual(ps.length, 3);
  assert.ok(Math.max(...ps.map((a) => a.start)) < Math.min(...ps.map((a) => a.end)), "they overlapped");
  assert.ok(!fs.existsSync(path.join(d, "notes")), "nothing is in the project before you approve");
  assert.ok(r.agents.some((a) => a.agent === "tester"), "the tests still run on the merged result");
  assert.ok(r.agents.some((a) => a.agent === "reviewer"), "and so does the review");
  assert.ok(!r.agents.some((a) => a.agent === "builder" && a.log.some((l) => /Making the change/.test(l))), "the single builder did not also run");
  assert.ok(!fs.existsSync(path.join(d, ".zing", "swarm", id, "parallel.json")), "the ledger is gone once the builders are done");
  swarm.decide(d, id, "approve");
  await exited(child);
  assert.strictEqual(swarm.read(d, id).status, "deployed");
  assert.match(get(d, "notes/two.txt"), /^two saw: /);
});

test("a piece that needs another waits for it, and sees its work", opts, async () => {
  const d = await make();
  const { r } = await go(d, "PRACTICE_DEPS write three notes", 3);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.match(log(r), /2 rounds|in 2 rounds/);
  const by = Object.fromEntries(parts(r).map((a) => [a.agent, a]));
  assert.ok(by["builder:part:2"].start >= Math.max(by["builder:part:0"].end, by["builder:part:1"].end), "the third started after the first two finished");
  assert.ok(Math.max(by["builder:part:0"].start, by["builder:part:1"].start) < Math.min(by["builder:part:0"].end, by["builder:part:1"].end), "the first two ran together");
  const dir = path.join(d, ".zing", "swarm");
  const three = r.approval.files.find((f) => f.file === "notes/three.txt");
  assert.ok(three, "the dependent piece's file is in the result");
  const work = swarm.read(d, r.id).resultDir;
  assert.strictEqual(get(work, "notes/three.txt"), "three saw: one.txt,two.txt\n", "it saw the work of both pieces it waited for");
  assert.strictEqual(get(work, "notes/one.txt"), "one saw: \n", "an independent piece did not see another's");
});

test("never more builders than the person chose: extra pieces are folded together", opts, async () => {
  const d = await make();
  const { r } = await go(d, "PRACTICE_MANY write five notes", 3);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.strictEqual(parts(r).length, 3);
  const files = r.approval.files.map((f) => f.file).filter((f) => f.startsWith("notes/"));
  assert.strictEqual(files.length, 3, "folded pieces keep their files in the surviving piece's list");
});

test("pieces that wait for each other in a circle are still built, one at a time", opts, async () => {
  const d = await make();
  const { r } = await go(d, "PRACTICE_CYCLE two notes", 3);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.match(log(r), /wait for each other in a circle/);
  assert.strictEqual(parts(r).length, 2);
  const ps = parts(r).sort((a, b) => a.start - b.start);
  assert.ok(ps[1].start >= ps[0].end, "one after the other");
});

test("if one builder fails, Retry reruns only that builder", opts, async () => {
  const d = await make();
  const { id, r } = await go(d, "Write three notes", 3, { ...env, ZING_SWARM_FAIL: JSON.stringify({ agent: "builder:part:1", error: "something odd happened", times: 1 }) });
  assert.strictEqual(r.status, "failed");
  assert.ok(r.canRetry);
  const again = swarm.retry(d, id, env); let how = ""; again.on("exit", (c, sig) => { how = "exit " + c + " " + sig; });
  for (let i = 0; i < 120 && !["running", "waiting"].includes(swarm.read(d, id).status); i++) await new Promise((x) => setTimeout(x, 250));
  const after = await settle(d, id);
  assert.strictEqual(after.status, "waiting", after.status + " (" + how + "): " + after.error + " | pid " + after.pid + " | " + fs.readFileSync(path.join(d, ".zing", "swarm", id, "events.jsonl"), "utf8").trim().split("\n").slice(-6).map((l) => l.slice(0, 110)).join(" // ") + " | " + (fs.existsSync(path.join(d, ".zing", "swarm", id, "process.log")) ? fs.readFileSync(path.join(d, ".zing", "swarm", id, "process.log"), "utf8").slice(-800) : ""));
  const count = (k) => after.agents.filter((a) => a.agent === "builder:part:" + k && a.status === "done").length;
  assert.deepStrictEqual([count(0), count(1), count(2)], [1, 1, 1]);
  assert.strictEqual(after.agents.filter((a) => a.agent === "builder:part:1").length, 2, "builder 2 ran twice, the others once");
  assert.strictEqual(after.agents.filter((a) => a.agent === "builder:part:0").length, 1);
});

test("without the setting there is one builder, and a workflow or a single agent ignores it", opts, async () => {
  const d = await make();
  const one = await go(d, "Add clearDone", 0);
  assert.strictEqual(parts(one.r).length, 0);
  assert.ok(one.r.agents.some((a) => a.agent === "builder"));
  const d2 = await make();
  const solo = await go(d2, "Add clearDone", 3, env, { quick: true });
  assert.ok(parts(solo.r).length > 0, "the short team can use parallel builders too");
});

test("the builder count is kept on the card, limited to 2 to 6, and reaches the run", opts, async () => {
  const d = await make();
  assert.throws(() => cardmeta.set(d, "T-1", { builders: 1 }), /2 to 6/);
  assert.throws(() => cardmeta.set(d, "T-1", { builders: 7 }), /2 to 6/);
  assert.throws(() => cardmeta.set(d, "T-1", { builders: "lots" }), /2 to 6/);
  cardmeta.set(d, "T-1", { builders: "3" });
  assert.strictEqual(cardmeta.get(d, "T-1").builders, 3);
  cardmeta.set(d, "T-1", { builders: "" });
  assert.strictEqual(cardmeta.get(d, "T-1").builders, 0);
  const s = swarm.start(d, "x", "practice", env, { cardBuilders: 4 });
  assert.strictEqual(fs.readFileSync(path.join(d, ".zing", "swarm", s.id, "builders.txt"), "utf8"), "4");
  swarm.stopAll();
  const d2 = await make();
  const s2 = swarm.start(d2, "x", "practice", env, { cardBuilders: 9 });
  assert.ok(!fs.existsSync(path.join(d2, ".zing", "swarm", s2.id, "builders.txt")), "an out-of-range value is ignored");
  swarm.stopAll();
});

test("the price preview comes from what a builder call cost in your own runs", () => {
  const d = tmp();
  assert.deepStrictEqual(swarm.buildCost(d, 1), { perCall: null, runs: 0 });
  const dir = path.join(d, ".zing", "swarm", "run-aaaaaa");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "events.jsonl"), [
    { t: 1, type: "run-start", goal: "x", runner: "claude", pid: 1 },
    { t: 2, type: "cost", agent: "builder", usd: 0.2, total: 0.2, tin: 10, tout: 5, secs: 3 },
    { t: 3, type: "cost", agent: "builder", usd: 0.4, total: 0.6, tin: 10, tout: 5, secs: 3 },
    { t: 4, type: "cost", agent: "tester", usd: 0.9, total: 1.5, tin: 10, tout: 5, secs: 3 },
    { t: 5, type: "run-end", status: "waiting" },
  ].map((e) => JSON.stringify(e)).join("\n") + "\n");
  const c = swarm.buildCost(d, 100000);
  assert.strictEqual(c.runs, 1);
  assert.ok(Math.abs(c.perCall - 0.3) < 1e-9, "the average of that run's builder calls: " + c.perCall);
});
