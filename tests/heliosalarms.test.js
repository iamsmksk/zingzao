const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const al = require("../extension/heliosalarms");

const home = () => fs.mkdtempSync(path.join(os.tmpdir(), "alarms-"));
const T = new Date(2026, 11, 26, 6, 0, 0);
const plus = (min) => new Date(T.getTime() + min * 60000).toISOString();

test("alarms are kept in order and survive reading them back", () => {
  const h = home();
  al.add(h, { at: plus(90), label: "stand up" }, T);
  al.add(h, { at: plus(30), kind: "timer" }, T);
  const l = al.list(h);
  assert.deepStrictEqual(l.map((x) => x.kind), ["timer", "alarm"]);
  assert.strictEqual(al.next(h).kind, "timer");
  assert.strictEqual(l[1].label, "stand up");
});

test("a time in the past is refused, and so is a huge pile of alarms", () => {
  const h = home();
  assert.throws(() => al.add(h, { at: plus(-5) }, T), /already passed/);
  for (let i = 0; i < al.MAX; i++) al.add(h, { at: plus(10 + i) }, T);
  assert.throws(() => al.add(h, { at: plus(500) }, T), /a lot of alarms/);
});

test("an alarm rings once when due, an old one is reported as missed, and neither comes back", () => {
  const h = home();
  al.add(h, { at: plus(10), wake: true }, T);
  al.add(h, { at: plus(20) }, T);
  al.add(h, { at: plus(500) }, T);
  assert.deepStrictEqual(al.due(h, new Date(T.getTime() + 5 * 60000)), { ring: [], missed: [] });
  const r = al.due(h, new Date(T.getTime() + 12 * 60000));
  assert.strictEqual(r.ring.length, 1);
  assert.strictEqual(r.ring[0].wake, true);
  assert.deepStrictEqual(al.due(h, new Date(T.getTime() + 13 * 60000)), { ring: [], missed: [] });   // not twice
  const late = al.due(h, new Date(T.getTime() + 20 * 60000 + al.LATE + 60000));                        // the 20-minute one, long after
  assert.strictEqual(late.ring.length, 0);
  assert.strictEqual(late.missed.length, 1);
  assert.strictEqual(al.list(h).length, 1);
});

test("cancel one or all, snooze makes a new one", () => {
  const h = home();
  const a = al.add(h, { at: plus(10) }, T), b = al.add(h, { at: plus(20) }, T);
  assert.strictEqual(al.cancel(h, a.id), 1);
  assert.deepStrictEqual(al.list(h).map((x) => x.id), [b.id]);
  const s = al.snooze(h, b, 9 * 60000, new Date(T.getTime() + 30 * 60000));
  assert.strictEqual(Date.parse(s.at), T.getTime() + 39 * 60000);
  assert.strictEqual(al.cancel(h), 2);
  assert.deepStrictEqual(al.list(h), []);
});

test("a damaged file is treated as no alarms, not a crash", () => {
  const h = home();
  fs.mkdirSync(path.dirname(al.file(h)), { recursive: true });
  fs.writeFileSync(al.file(h), "{ not json");
  assert.deepStrictEqual(al.list(h), []);
  assert.doesNotThrow(() => al.add(h, { at: plus(5) }, T));
});
