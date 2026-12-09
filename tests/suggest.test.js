const test = require("node:test");
const assert = require("node:assert");
const suggest = require("../extension/suggest");

test("a suggestion is at most three lines, without fences or commentary", () => {
  const reply = "```python\n    if x:\n        a = 1\n        b = 2\n        c = 3\n```";
  assert.strictEqual(suggest.clean(reply, "    "), "    if x:\n        a = 1\n        b = 2");
});

test("a line the learner already typed is not repeated", () => {
  assert.strictEqual(suggest.clean("total = 0\nfor n in nums:", "total = 0"), "for n in nums:");
});

test("code that touches files, the system or eval is refused", () => {
  for (const bad of ["import os", "from subprocess import run", "data = open('f').read()", "eval(x)", "__import__('os')"]) {
    assert.strictEqual(suggest.clean(bad, ""), "", bad);
  }
});

test("an empty or prose-only reply gives nothing", () => {
  assert.strictEqual(suggest.clean("", ""), "");
  assert.strictEqual(suggest.clean("NONE", ""), "");
});
