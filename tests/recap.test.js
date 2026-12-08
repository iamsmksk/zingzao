const test = require("node:test");
const assert = require("node:assert");
const { recap } = require("../extension/recap");

test("recap lists what was used and what tripped the learner up, for this item only", () => {
  const code = "def f(a):\n    total = 0\n    for x in a:\n        if x > 0:\n            total += x\n    return total\n";
  const events = [
    { item: "a", type: "run", passed: 0, total: 3 },
    { item: "a", type: "hint", rung: 2 },
    { item: "a", type: "error", note: "This line needs a colon (:) at the end." },
    { item: "b", type: "run", passed: 0, total: 3 },
    { item: "a", type: "run", passed: 3, total: 3 },
  ];
  const r = recap(code, events, "a");
  assert.deepStrictEqual(r.used, ["function (def)", "for loop", "if", "return"]);
  assert.strictEqual(r.runs, 2);
  assert.strictEqual(r.hints, 1);
  assert.deepStrictEqual(r.tripped, ["This line needs a colon (:) at the end."]);
});

test("words inside comments and text do not count", () => {
  assert.deepStrictEqual(recap('# for if\nprint("while")\n', [], "a").used, ["print"]);
});
