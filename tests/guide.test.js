const test = require("node:test");
const assert = require("node:assert");
const G = require("../extension/guide");

test("level rises on clean finishes, falls on struggle, stays within 1..4, per skill", () => {
  const ev = (right, pattern = "loops") => ({ type: "guided", pattern, right });
  assert.strictEqual(G.level([], "loops"), 1);
  assert.strictEqual(G.level([ev(true), ev(true)], "loops"), 3);
  assert.strictEqual(G.level([ev(true), ev(false), ev(false)], "loops"), 1);
  assert.strictEqual(G.level(Array(9).fill(ev(true)), "loops"), 4);
  assert.strictEqual(G.level([ev(true, "other")], "loops"), 1);
});

test("hasLines needs every line, in order, ignoring spacing and comments", () => {
  const code = "def f(a):\n    # note\n    total = 0\n    for x in a:\n        total  +=  x\n";
  assert.ok(G.hasLines(code, "total = 0\nfor x in a:"));
  assert.ok(G.hasLines(code, "    total += x"));
  assert.ok(!G.hasLines(code, "for x in a:\ntotal = 0"));
  assert.ok(!G.hasLines(code, "return total"));
});

test("a drill answer ignores quote style and trailing space, not indentation", () => {
  const d = G.DRILLS.find((x) => x.id === "if-else");
  assert.ok(G.drillRight(d, d.answer + "   \n\n"));
  assert.ok(!G.drillRight(d, d.answer.replace(/\n {4}/g, "\n")));
  assert.ok(G.drillRight({ answer: "print('hi')" }, 'print("hi")'));
});

test("every drill is a distinct, non-empty pattern", () => {
  assert.ok(G.DRILLS.length >= 12);
  assert.strictEqual(new Set(G.DRILLS.map((d) => d.id)).size, G.DRILLS.length);
  assert.ok(G.DRILLS.every((d) => d.task && d.meaning && d.answer.trim()));
});

test("missed drills come back today, known ones later, set is capped at five", () => {
  const [a, b] = G.DRILLS;
  const ev = [{ type: "drill", drill: a.id, right: true, date: "2026-12-08" }, { type: "drill", drill: b.id, right: false, date: "2026-12-08" }];
  const today = G.dueDrills(ev, "2026-12-08").map((d) => d.id);
  assert.strictEqual(today.length, 5);
  assert.strictEqual(today[0], b.id);
  assert.ok(!today.includes(a.id));
  assert.ok(G.dueDrills(ev, "2026-12-09").some((d) => d.id === a.id));
});
