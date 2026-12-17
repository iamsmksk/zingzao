// A spending limit: for one task, and for a whole day. Practice agents stand in for money with ZING_SWARM_PRACTICE_COST.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");
const trail = require("../extension/trail");
const demo = require("../extension/demo");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "budget-"));
const base = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0", ZING_SWARM_LOOK: "0" };
const here = (swarm.ready() ? {} : { skip: "LangGraph is not set up" });
async function waitFor(d, id, want, ms = 120000) {
  for (let t = 0; t < ms; t += 300) {
    const r = swarm.read(d, id);
    if (want.includes(r.status)) return r;
    await new Promise((x) => setTimeout(x, 300));
  }
  assert.fail("run " + id + " never reached " + want.join("/") + ": " + swarm.read(d, id).status);
}
const settings = (home, j) => { fs.mkdirSync(path.join(home, ".zingzao"), { recursive: true }); fs.writeFileSync(path.join(home, ".zingzao", "settings.json"), JSON.stringify(j)); };

test("the limits are read from the Board's settings, and nonsense means no limit", () => {
  const home = tmp();
  assert.deepStrictEqual(swarm.limits(home), { run: 0, day: 0 });
  settings(home, { budget: { run: 2.5, day: "10" } });
  assert.deepStrictEqual(swarm.limits(home), { run: 2.5, day: 10 });
  settings(home, { budget: { run: -4, day: "lots" } });
  assert.deepStrictEqual(swarm.limits(home), { run: 0, day: 0 });
  settings(home, { budget: { run: 5000 } });
  assert.strictEqual(swarm.limits(home).run, 0);
  assert.strictEqual(swarm.budgetEnv(home), undefined);
  settings(home, { budget: { run: 1.25 } });
  assert.strictEqual(swarm.budgetEnv(home), "1.25");
});

test("what a run cost is added up, and with a limit the run stops and can be retried after raising it", here, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const a = trail.add(d, { kind: "bug", title: "no clear", text: "Add clearDone, with a test.", by: "you" }).id;
  const one = swarm.give(d, a, "practice", { ...base, ZING_SWARM_PRACTICE_COST: "0.3", ZING_SWARM_BUDGET: "0.5" }, { quick: true });
  const r = await waitFor(d, one.id, ["failed"]);
  assert.match(r.error, /spending limit/);
  assert.strictEqual(r.errorKind, "budget");
  assert.ok(r.retryable);
  assert.ok(r.spent >= 0.6 && r.spent < 0.7, "spent " + r.spent);
});

test("a run with no limit still reports what it cost", here, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const a = trail.add(d, { kind: "bug", title: "no clear", text: "Add clearDone, with a test.", by: "you" }).id;
  const one = swarm.give(d, a, "practice", { ...base, ZING_SWARM_PRACTICE_COST: "0.01" }, { quick: true });
  const r = await waitFor(d, one.id, ["waiting"]);
  assert.ok(r.spent > 0.02, "spent " + r.spent);
  swarm.decide(d, one.id, "reject", "", base);
  await waitFor(d, one.id, ["rejected"]);
});

test("once the day's limit is used no new run starts, and the message says how much was used", here, async () => {
  const d = path.join(tmp(), "p"), home = tmp();
  await demo.create(d);
  settings(home, { budget: { day: 0.5 } });
  const a = trail.add(d, { kind: "bug", title: "no clear", text: "Add clearDone, with a test.", by: "you" }).id;
  const b = trail.add(d, { kind: "bug", title: "again", text: "Add clearDone, with a test.", by: "you" }).id;
  const one = swarm.give(d, a, "practice", { ...base, ZING_SWARM_PRACTICE_COST: "0.3", ZING_SWARM_BUDGET: "0.5" }, { quick: true, home });
  await waitFor(d, one.id, ["failed"]);
  assert.ok(swarm.spentToday(d) >= 0.6);
  assert.throws(() => swarm.give(d, b, "practice", base, { quick: true, home }), /today's spending limit/i);
  settings(home, { budget: { day: 50 } });
  const two = swarm.give(d, b, "practice", base, { quick: true, home });
  await waitFor(d, two.id, ["waiting"]);
  swarm.decide(d, two.id, "reject", "", base);
  await waitFor(d, two.id, ["rejected"]);
});
