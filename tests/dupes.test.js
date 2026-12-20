// A new task with the same title as an open one gives back the existing card. Several cards can be changed at once, each by the usual rules.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cm = require("../extension/cardmeta");
const dupes = require("../extension/dupes");
const bulk = require("../extension/bulk");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bulk-"));
const cols = (spec) => Object.entries(spec).map(([id, cards]) => ({ id, cards }));

test("titles match without capitals, extra spaces or end punctuation", () => {
  const c = cols({ todo: [{ id: "T-1", title: "Add a  Dark mode switch." }], done: [{ id: "T-2", title: "Old thing" }] });
  assert.strictEqual(dupes.findOpen(c, "add a dark mode switch").id, "T-1");
  assert.strictEqual(dupes.findOpen(c, "  ADD A DARK MODE SWITCH!! ").id, "T-1");
  assert.strictEqual(dupes.findOpen(c, "add a dark mode"), null, "a different title is not a duplicate");
  assert.strictEqual(dupes.findOpen(c, ""), null);
});

test("a finished card does not count: the same title there is a new task", () => {
  const c = cols({ todo: [], done: [{ id: "T-2", title: "Old thing" }] });
  assert.strictEqual(dupes.findOpen(c, "old thing"), null);
});

test("it finds the card in any open column, and says which", () => {
  const c = cols({ todo: [], blocked: [{ id: "T-3", title: "Waits" }], doing: [{ id: "T-4", title: "Busy" }] });
  assert.deepStrictEqual(dupes.findOpen(c, "busy"), { id: "T-4", title: "Busy", column: "doing" });
  assert.strictEqual(dupes.findOpen(c, "waits").column, "blocked");
});

const board = (map) => ({ find: (id) => map[id] || null });
const card = (extra = {}) => ({ x: { held: false, parked: false, snoozed: "", ...extra }, col: "todo" });

test("bulk priority changes every card and refuses a made-up priority", () => {
  const d = tmp();
  const r = bulk.apply(d, board({ A: card(), B: card() }), ["A", "B"], "priority", "high");
  assert.deepStrictEqual(r.done, ["A", "B"]);
  assert.strictEqual(cm.get(d, "A").priority, "high");
  assert.throws(() => bulk.apply(d, board({ A: card() }), ["A"], "priority", "urgent!!"), /priority/i);
});

test("bulk snooze and hold only touch cards waiting to start; the others are skipped with a reason", () => {
  const d = tmp();
  const b = board({ A: card(), B: { x: {}, col: "doing" }, C: card() });
  const r = bulk.apply(d, b, ["A", "B", "C", "GONE"], "hold", "");
  assert.deepStrictEqual(r.done, ["A", "C"]);
  assert.deepStrictEqual(r.skipped.map((s) => s.id).sort(), ["B", "GONE"]);
  assert.ok(r.skipped.every((s) => s.why.length > 5));
  const s = bulk.apply(d, board({ A: card() }), ["A"], "snooze", "2099-01-01");
  assert.deepStrictEqual(s.done, ["A"]);
});

test("bulk release lets held cards go and skips cards that were not held", () => {
  const d = tmp();
  cm.hold(d, "A");
  const r = bulk.apply(d, board({ A: card({ held: true }), B: card() }), ["A", "B"], "release", "");
  assert.deepStrictEqual(r.done, ["A"]);
  assert.strictEqual(r.skipped[0].id, "B");
});

test("bulk asks for at least one card, drops repeats, and caps the number", () => {
  const d = tmp();
  assert.throws(() => bulk.apply(d, board({}), [], "hold", ""), /at least one/);
  assert.throws(() => bulk.apply(d, board({}), ["A"], "delete", ""), /not something/);
  const r = bulk.apply(d, board({ A: card() }), ["A", "A", "A"], "priority", "low");
  assert.deepStrictEqual(r.done, ["A"]);
  const many = Array.from({ length: 300 }, (_, i) => "X" + i);
  assert.strictEqual(bulk.apply(d, board({}), many, "hold", "").skipped.length, 100);
});
