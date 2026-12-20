// A task that comes back by itself, only when the person turned that on for that card. Off for every other card.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cm = require("../extension/cardmeta");
const recur = require("../extension/recur");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "recur-"));
const day = (s) => new Date(s + "T12:00:00").getTime();
const fake = (closed, log = []) => ({
  isClosed: (root, id) => closed.has(id),
  reopen: (root, id) => { closed.delete(id); log.push("reopen " + id); },
  give: (root, id, agent) => { log.push("give " + id + " " + agent); },
  busy: () => false, log,
});

test("a card repeats only when asked, between 1 and 365 days, and the next day is worked out", () => {
  const d = tmp();
  assert.strictEqual(cm.get(d, "T-1").repeatEvery, 0);
  cm.set(d, "T-1", { repeatEvery: 7 }, day("2026-12-18"));
  const c = cm.get(d, "T-1");
  assert.deepStrictEqual([c.repeatEvery, c.repeatNext, c.repeatAuto, c.repeatAgent], [7, "2026-12-25", false, ""]);
  for (const bad of [366, -1, 1.5, "often"]) assert.throws(() => cm.set(d, "T-1", { repeatEvery: bad }), /1 and 365/);
  cm.set(d, "T-1", { repeatEvery: 0 });
  assert.deepStrictEqual([cm.get(d, "T-1").repeatEvery, cm.get(d, "T-1").repeatNext, cm.get(d, "T-1").repeatAuto], [0, "", false]);
});

test("a finished card that is due comes back to To do, with a note, and the next day moves on", () => {
  const d = tmp(), log = [];
  cm.set(d, "T-1", { repeatEvery: 7 }, day("2026-12-01"));
  const deps = fake(new Set(["T-1"]), log);
  recur.tick(d, deps, day("2026-12-07"));
  assert.deepStrictEqual(log, [], "not due yet");
  recur.tick(d, deps, day("2026-12-08"));
  assert.deepStrictEqual(log, ["reopen T-1"]);
  assert.strictEqual(cm.get(d, "T-1").repeatNext, "2026-12-15");
  assert.match(cm.get(d, "T-1").notes.map((n) => n.text).join(" "), /comes back every 7 days/);
  recur.tick(d, deps, day("2026-12-08"));
  assert.deepStrictEqual(log, ["reopen T-1"], "once only");
});

test("a card still open is left alone and not piled up", () => {
  const d = tmp(), log = [];
  cm.set(d, "T-1", { repeatEvery: 1 }, day("2026-12-01"));
  recur.tick(d, fake(new Set(), log), day("2026-12-20"));
  assert.deepStrictEqual(log, []);
  assert.strictEqual(cm.get(d, "T-1").repeatNext, "2026-12-02");
});

test("it starts by itself only with the second switch, with the chosen agent, and not while another run is busy", () => {
  const d = tmp(), log = [];
  cm.set(d, "T-1", { repeatEvery: 1, repeatAuto: true, repeatAgent: "My builder" }, day("2026-12-01"));
  cm.set(d, "T-2", { repeatEvery: 1 }, day("2026-12-01"));
  const closed = new Set(["T-1", "T-2"]);
  const deps = fake(closed, log);
  deps.busy = () => true;
  recur.tick(d, deps, day("2026-12-02"));
  assert.deepStrictEqual(log, ["reopen T-1", "reopen T-2"], "both come back; neither starts while busy");
  deps.busy = () => false;
  recur.tick(d, deps, day("2026-12-02"));
  assert.deepStrictEqual(log.slice(2), ["give T-1 My builder"], "only the one switched on starts, once");
  recur.tick(d, deps, day("2026-12-02"));
  assert.strictEqual(log.length, 3);
});

test("a start that fails is noted and does not stop the others or loop", () => {
  const d = tmp(), log = [];
  cm.set(d, "T-1", { repeatEvery: 1, repeatAuto: true }, day("2026-12-01"));
  const deps = fake(new Set(["T-1"]), log);
  deps.give = () => { throw new Error("Today's spending limit is used up"); };
  recur.tick(d, deps, day("2026-12-02"));
  recur.tick(d, deps, day("2026-12-02"));
  assert.strictEqual(cm.get(d, "T-1").notes.filter((n) => /could not start/i.test(n.text)).length, 1);
});

test("the brake: after 3 tries in a row that did not work out, it stops starting by itself and says so", () => {
  const d = tmp(), log = [];
  cm.set(d, "T-1", { repeatEvery: 1, repeatAuto: true }, day("2026-12-01"));
  const deps = { ...fake(new Set(["T-1"]), log), failStreak: () => 3 };
  recur.tick(d, deps, day("2026-12-02"));            // comes back, waits to start
  recur.tick(d, deps, day("2026-12-02"));            // would start: the brake holds
  assert.ok(!log.some((l) => l.startsWith("give")), "it must not be started");
  const c = cm.get(d, "T-1");
  assert.strictEqual(c.repeatAuto, false);
  assert.ok(c.repeatEvery === 1, "it still repeats");
  assert.match(c.notes.map((n) => n.text).join(" "), /last 3 tries in a row did not work out/);
});

test("the brake does not hold when the streak is short", () => {
  const d = tmp(), log = [];
  cm.set(d, "T-1", { repeatEvery: 1, repeatAuto: true }, day("2026-12-01"));
  const deps = { ...fake(new Set(["T-1"]), log), failStreak: () => 2 };
  recur.tick(d, deps, day("2026-12-02")); recur.tick(d, deps, day("2026-12-02"));
  assert.ok(log.some((l) => l.startsWith("give T-1")));
  assert.strictEqual(cm.get(d, "T-1").repeatAuto, true);
});

test("plan limit: a repeat that starts by itself waits while Claude's limit is nearly used, then starts after it resets", () => {
  const d = tmp(), log = [];
  cm.set(d, "T-1", { repeatEvery: 1, repeatAuto: true }, day("2026-12-01"));
  let high = true;
  const deps = { ...fake(new Set(["T-1"]), log), limitHigh: () => high };
  recur.tick(d, deps, day("2026-12-02"));                     // comes back, waits to start
  recur.tick(d, deps, day("2026-12-02")); recur.tick(d, deps, day("2026-12-02"));
  assert.ok(!log.some((l) => l.startsWith("give")), "it must not start near the limit");
  assert.strictEqual(cm.get(d, "T-1").repeatPending !== "", true, "it keeps waiting, it is not forgotten");
  assert.strictEqual(cm.get(d, "T-1").notes.length, 1, "and it does not fill the card with notes");
  high = false;
  recur.tick(d, deps, day("2026-12-02"));
  assert.ok(log.some((l) => l.startsWith("give T-1")));
});

// ---- checks with no AI
const checks = require("../extension/checks");
const checkDeps = (over = {}) => {
  const closed = new Set(over.closed || []), log = [];
  return {
    isClosed: (r, id) => closed.has(id), reopen: (r, id) => { closed.delete(id); log.push("reopen " + id); }, close: (r, id, why) => { closed.add(id); log.push("close " + id + " " + why); },
    give: (r, id) => { log.push("give " + id); }, busy: () => false, working: () => false, approved: () => over.approved !== false,
    runCheck: async (r, cmd) => { log.push("run " + cmd); return over.result || { ok: true, code: 0, secs: 1, tail: "all good" }; }, title: () => "Nightly tests", log,
  };
};

test("a check card runs its command when due: a pass keeps the task done and costs no agent", async () => {
  const d = tmp(); cm.set(d, "T-1", { repeatEvery: 1 }, day("2026-12-01")); cm.set(d, "T-1", { checkCmd: "npm test" });
  const deps = checkDeps();
  assert.deepStrictEqual(await Promise.all(recur.tick(d, deps, day("2026-12-01"))), [], "not due on the first day");
  await Promise.all(recur.tick(d, deps, day("2026-12-02")));
  assert.deepStrictEqual(deps.log, ["run npm test", "close T-1 its check passed"]);
  const c = cm.get(d, "T-1");
  assert.strictEqual(c.checks.length, 1);
  assert.strictEqual(c.checks[0].ok, true);
  assert.strictEqual(c.repeatNext, "2026-12-03", "the next check is a day later");
  assert.ok(!deps.log.some((l) => l.startsWith("give")), "no agent is involved when the check passes");
});

test("a failed check brings the task back with the output; agents start only if the person asked for that", async () => {
  const fail = { ok: false, code: 1, secs: 2, tail: "1 test failed: adds up" };
  const events = []; recur.onEvent((e) => events.push(e));
  const d = tmp(); cm.set(d, "T-1", { repeatEvery: 1 }, day("2026-12-01")); cm.set(d, "T-1", { checkCmd: "npm test" });
  const deps = checkDeps({ closed: ["T-1"], result: fail });
  await Promise.all(recur.tick(d, deps, day("2026-12-02")));
  assert.deepStrictEqual(deps.log, ["run npm test", "reopen T-1"]);
  assert.match(cm.get(d, "T-1").notes.map((n) => n.text).join(" "), /The check failed \(npm test\)[\s\S]*1 test failed: adds up/);
  assert.strictEqual(cm.get(d, "T-1").checks[0].ok, false);
  assert.ok(events.some((e) => e.type === "check-failed" && e.id === "T-1"), "the editor is told");
  await Promise.all(recur.tick(d, deps, day("2026-12-02")));
  assert.ok(!deps.log.some((l) => l.startsWith("give")), "start-by-itself is off, so the agents wait");
  const d2 = tmp(); cm.set(d2, "T-9", { repeatEvery: 1, repeatAuto: true }, day("2026-12-01")); cm.set(d2, "T-9", { checkCmd: "npm test" });
  const deps2 = checkDeps({ closed: ["T-9"], result: fail });
  await Promise.all(recur.tick(d2, deps2, day("2026-12-02")));
  await Promise.all(recur.tick(d2, deps2, day("2026-12-02")));
  assert.ok(deps2.log.includes("give T-9"), "with start-by-itself on, the agents try to fix it");
});

test("a check that was never approved on this computer does not run, and says so once", async () => {
  const d = tmp(); cm.set(d, "T-1", { repeatEvery: 1 }, day("2026-12-01")); cm.set(d, "T-1", { checkCmd: "some-unapproved-command" });
  const deps = checkDeps({ approved: false });
  for (let i = 0; i < 3; i++) await Promise.all(recur.tick(d, deps, day("2026-12-02")));
  assert.deepStrictEqual(deps.log, []);
  assert.strictEqual(cm.get(d, "T-1").notes.filter((n) => /not been approved/.test(n.text)).length, 1);
});

test("a check needs Repeat switched on, is one line, and goes away with the repeat", () => {
  const d = tmp();
  assert.throws(() => cm.set(d, "T-1", { checkCmd: "npm test" }), /Repeat this task first/);
  assert.throws(() => cm.set(d, "T-1", { checkCmd: "a\nb" }), /one line/);
  cm.set(d, "T-1", { repeatEvery: 3 }); cm.set(d, "T-1", { checkCmd: "  npm test  " });
  assert.strictEqual(cm.get(d, "T-1").checkCmd, "npm test");
  cm.set(d, "T-1", { repeatEvery: 0 });
  assert.strictEqual(cm.get(d, "T-1").checkCmd, "");
});

test("approval is per exact command, kept outside the project, and the real runner reports pass, fail and timeout", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "home-")), proj = tmp();
  assert.strictEqual(checks.isApproved(home, "node -v"), false);
  checks.approve(home, " node -v ");
  assert.strictEqual(checks.isApproved(home, "node -v"), true);
  assert.strictEqual(checks.isApproved(home, "node -v && echo more"), false, "a different command is not approved");
  assert.ok(fs.existsSync(path.join(home, ".zingzao", "approved-checks.json")));
  assert.ok(!fs.readFileSync(path.join(home, ".zingzao", "approved-checks.json"), "utf8").includes("node -v"), "only a fingerprint is kept");
  const ok = await checks.run(proj, "node -e \"console.log('fine')\"");
  assert.deepStrictEqual([ok.ok, ok.code], [true, 0]); assert.match(ok.tail, /fine/);
  const bad = await checks.run(proj, "node -e \"console.error('broken'); process.exit(3)\"");
  assert.deepStrictEqual([bad.ok, bad.code], [false, 3]); assert.match(bad.tail, /broken/);
  const slow = await checks.run(proj, "node -e \"setTimeout(()=>{},60000)\"", { timeoutSec: 1 });
  assert.strictEqual(slow.ok, false); assert.strictEqual(slow.timedOut, true);
  const none = await checks.run(proj, "definitely-not-a-command-xyz");
  assert.strictEqual(none.ok, false);
  process.env.ZING_TEST_API_KEY = "shh"; const env = await checks.run(proj, "node -e \"console.log(process.env.ZING_TEST_API_KEY||'hidden')\""); delete process.env.ZING_TEST_API_KEY;
  assert.match(env.tail, /hidden/, "secrets in the environment are not passed on");
});
