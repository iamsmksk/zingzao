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
