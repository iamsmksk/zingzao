const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const watch = require("../extension/watch");
const learner = require("../extension/learner");

const data = { lines: [{ code: "def f(a):", note: "t1" }, { code: "    total = a", note: "t2" }, { code: "    return total", note: "t3" }] };

test("each step adds exactly one line, keeping indentation", () => {
  assert.strictEqual(watch.piece(data, 0), "def f(a):");
  assert.strictEqual(watch.piece(data, 1), "\n    total = a");
  const all = [0, 1, 2].map((i) => watch.piece(data, i)).join("");
  assert.strictEqual(all, "def f(a):\n    total = a\n    return total");
});

test("a watched question comes back tomorrow to be done from memory, once", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zing-watch-"));
  fs.mkdirSync(path.join(root, "progress"));
  fs.writeFileSync(path.join(root, "progress", "review-queue.md"), "| Item | Pattern | Reason | Added | Next review | Interval | Status |\n|---|---|---|---|---|---|---|\n");
  learner.record(root, { item: "x/y", pattern: "loops", type: "watched" }, "2026-12-08");
  learner.record(root, { item: "x/y", pattern: "loops", type: "watched" }, "2026-12-08");
  assert.deepStrictEqual(learner.due(root, "2026-12-09").map((d) => d.item), ["x/y"]);
  assert.strictEqual(learner.due(root, "2026-12-08").length, 0);
});

const target = ["def f(a):", "    total = 0", "", "    # add them", "    for x in a:", "        total += x", "    return total"];

test("typed lines match despite spacing, quotes, blank lines and comments", () => {
  const typed = ["def f( a ):", "    total=0", "    for x in a:", "", "        total+=x", "    return total", ""];
  assert.deepStrictEqual(watch.check(target, typed, 6), { wrong: [], matched: 5, total: 5, done: true });
  assert.strictEqual(watch.check(["x = 'a b'"], ['x = "a b"'], 0).done, true);
  assert.strictEqual(watch.check(["x = 'a b'"], ['x = "a  b"'], 5).done, false);
});

test("mistakes point at the line; a half-typed line is left alone", () => {
  const bad = watch.check(target, ["def f(a):", "total = 0", "    for y in a:", "        tot"], 3);
  assert.deepStrictEqual(bad.wrong.map((w) => [w.line, w.text]), [[2, "check the indentation"], [3, "this line is different"]]);
  assert.strictEqual(bad.matched, 1);
  assert.strictEqual(watch.check(["a = 1"], ["a = 1", "b = 2"], 0).wrong[0].text, "one line too many");
});

test("each round hides more, the first line last", () => {
  const count = (round) => watch.shown(target, round).filter((l) => l.hidden).length;
  assert.deepStrictEqual([0, 1, 2, 3].map(count), [0, 2, 4, 5]);
  assert.strictEqual(watch.shown(target, 2)[0].hidden, false);
  assert.strictEqual(watch.shown(target, 0).length, 5);
});
