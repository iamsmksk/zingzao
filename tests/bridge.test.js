const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { ensureServer, api, itemIdFor } = require("../extension/bridge");
const root = path.resolve(__dirname, "../kit");
const sol = path.join(root, "exercises/01_basics/01_hello_name/solution.py");

test("itemIdFor maps only exercise solution.py files", () => {
  assert.strictEqual(itemIdFor(sol, root), "exercises/01_basics/01_hello_name");
  assert.strictEqual(itemIdFor(sol.toUpperCase().replace("SOLUTION.PY", "solution.py"), root) !== null, process.platform === "win32");
  assert.strictEqual(itemIdFor(path.join(path.dirname(sol), "README.md"), root), null);
  assert.strictEqual(itemIdFor("C:/elsewhere/solution.py", root), null);
});

test("ensureServer twice reuses one server", async () => {
  const a = await ensureServer(root, 8791);
  const b = await ensureServer(root, 8791);
  assert.strictEqual(a.url, b.url);
  assert.strictEqual(a.token, b.token);
  assert.ok((await api(a, "/api/items")).items.length > 0);
  assert.strictEqual(b.child, undefined);
  a.child.kill();
});

test("bad Python path rejects with a message naming Python", async () => {
  await assert.rejects(ensureServer(root, 8792, "no-such-python-exe"), /Python/);
});

test("code sent by a panel is replaced with what the editor holds", async () => {
  const { withEditorCode } = require("../extension/bridge");
  const read = async (id) => `editor:${id}`;
  for (const route of ["/api/run", "/api/trace", "/api/runcode", "/api/save"]) {
    assert.strictEqual((await withEditorCode(route, { id: "x", code: "stale" }, read)).code, "editor:x");
  }
  assert.deepStrictEqual(await withEditorCode("/api/note", { id: "x", text: "t" }, read), { id: "x", text: "t" });
  assert.strictEqual(await withEditorCode("/api/items", undefined, read), undefined);
});

test("every extension script parses", () => {
  const { execFileSync } = require("child_process");
  for (const f of ["extension.js", "bridge.js", "tutor.js", "learner.js", "media/practice.js", "media/guide.js", "guide.js", "recap.js", "watch.js", "book.js", "suggest.js", "projects.js", "media/projects.js", "providers.js", "media/help.js", "marks.js", "media/layout.js", "media/shim.js", "media/sync.js"]) {
    execFileSync(process.execPath, ["--check", path.join(__dirname, "../extension", f)], { stdio: "pipe" });
  }
});

test("a server that dies is started again on the next request", async () => {
  const conn = await ensureServer(root, 8793);
  const gone = new Promise((r) => conn.child.on("exit", r));
  conn.child.kill();
  await gone;
  const both = await Promise.all([api(conn, "/api/items"), api(conn, "/api/items")]);
  assert.ok(both.every((r) => r.items.length > 0));
  conn.child.kill();
});
