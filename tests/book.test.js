const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const book = require("../extension/book");

const root = () => fs.mkdtempSync(path.join(os.tmpdir(), "zing-book-"));
const walk = (name, line) => ({ approach: { name, cost: "O(n) time" }, understand: "u", example: "e", pattern: { name: "loops", spot: "s" },
  plan: ["p1"], lines: [{ code: line, note: "why <b>" }], recall: ["q?"], diagram: "<svg><script>alert(1)</script></svg>" });
const q = { item: "x/y", title: "Reverse <it>" };

test("methods accumulate per question; the same method is replaced, not repeated", () => {
  const r = root();
  book.addWalk(r, q, walk("Two pointers", "a = 1"), "2026-12-08");
  book.addWalk(r, q, walk("New list", "b = 2"), "2026-12-09");
  book.addWalk(r, q, walk("two pointers", "a = 3"), "2026-12-10");
  const methods = book.read(r).questions["x/y"].methods;
  assert.deepStrictEqual(methods.map((m) => m.lines[0].code), ["a = 3", "b = 2"]);
  assert.deepStrictEqual(book.methodNames(r, "x/y"), ["two pointers", "New list"]);
});

test("tutor diagrams are kept once; answers without diagrams add nothing", () => {
  const r = root();
  const reply = "Look:\n```svg\n<svg></svg>\n```\nand\n```mermaid\ngraph TD; A-->B\n```";
  assert.strictEqual(book.addDiagrams(r, q, "show me", reply, "2026-12-08"), 2);
  assert.strictEqual(book.addDiagrams(r, q, "again", reply, "2026-12-08"), 0);
  assert.strictEqual(book.addDiagrams(r, { item: "z", title: "z" }, "hi", "no picture", "2026-12-08"), 0);
  assert.deepStrictEqual(Object.keys(book.read(r).questions), ["x/y"]);
});

test("nothing the AI wrote can run inside the book", () => {
  const r = root();
  book.addWalk(r, q, walk("A", 'print("</pre><script>x()</script>")'), "2026-12-08");
  const html = book.html(book.read(r), "file:///mermaid.js");
  assert.ok(!html.includes("<script>x()") && !html.includes("<script>alert") && !html.includes("<b>"));
  assert.ok(html.includes("Reverse &#60;it&#62;"));
  assert.ok(html.includes('src="data:image/svg+xml'));
});

test("the book prints to a PDF", { skip: !book.browser() }, async () => {
  const r = root();
  book.addWalk(r, q, walk("A", "a = 1"), "2026-12-08");
  const file = await book.pdf(r);
  assert.strictEqual(fs.readFileSync(file).subarray(0, 4).toString(), "%PDF");
});
