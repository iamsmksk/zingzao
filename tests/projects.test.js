const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const P = require("../extension/projects");

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "zing-proj-"));

test("only plain relative file names are accepted", () => {
  for (const ok of ["main.py", "utils/helpers.py", "data/items.json", "README.md", "a/b/c.txt"]) assert.strictEqual(P.safeFile(ok), ok);
  assert.strictEqual(P.safeFile("utils\\x.py"), "utils/x.py");
  for (const bad of ["../x.py", "a/../../x.py", "/etc/x.py", "C:/x.py", "x.exe", "run.bat", "a b;rm.py", "a/b/c/d/e.py", ".env", "-x.py", ""]) {
    assert.strictEqual(P.safeFile(bad), null, bad);
  }
});

test("creating a project writes notes, not code, and never overwrites", () => {
  const root = temp();
  const made = P.create(root, "To-Do List!", {
    files: [{ path: "todo/storage.py", purpose: 'Save tasks.\n"""\nimport os' }, { path: "../evil.py", purpose: "x" }],
    steps: ["Make a list", "Add a task"],
  });
  assert.strictEqual(made.name, "to-do-list");
  assert.deepStrictEqual(P.list(root, made.name), ["README.md", "main.py", "todo/__init__.py", "todo/storage.py"]);
  const storage = fs.readFileSync(path.join(root, "projects", made.name, "todo/storage.py"), "utf8");
  assert.ok(storage.split("\n").every((l) => l === "" || l.startsWith("#")), storage);
  assert.match(fs.readFileSync(path.join(root, "projects", made.name, "README.md"), "utf8"), /1\. Make a list/);
  assert.ok(!fs.existsSync(path.join(root, "evil.py")) && !fs.existsSync(path.join(root, "projects", "evil.py")));
  assert.throws(() => P.create(root, "to do list", { files: [] }), /already/);
  assert.deepStrictEqual(P.all(root), ["to-do-list"]);
});

test("adding a file creates its folders and keeps existing work", () => {
  const root = temp();
  P.create(root, "game", {});
  const file = P.add(root, "game", "logic/rules.py");
  fs.writeFileSync(file, "x = 1\n");
  assert.strictEqual(P.add(root, "game", "logic/rules.py"), file);
  assert.strictEqual(fs.readFileSync(file, "utf8"), "x = 1\n");
  assert.throws(() => P.add(root, "game", "../x.py"), /name/);
  assert.throws(() => P.add(root, "..", "x.py"), /project/);
});

test("a file path tells which project it belongs to", () => {
  const root = temp();
  assert.strictEqual(P.of(path.join(root, "projects", "game", "a", "b.py"), root), "game");
  assert.strictEqual(P.of(path.join(root, "exercises", "x", "solution.py"), root), null);
  assert.strictEqual(P.of(path.join(root, "projects", "loose.py"), root), null);
});

test("the tutor sees the tree and the files, open one first, within a size limit", () => {
  const root = temp();
  P.create(root, "big", {});
  fs.writeFileSync(P.add(root, "big", "a.py"), "A".repeat(50000));
  fs.writeFileSync(P.add(root, "big", "z.py"), "OPEN_FILE = 1\n");
  const text = P.context(root, "big", "z.py");
  assert.ok(text.includes("a.py") && text.includes("OPEN_FILE"));
  assert.ok(text.length < 14000);
});

test("the folder map is an ASCII tree with each file's note", () => {
  const root = temp();
  P.create(root, "shop", { files: [{ path: "store/items.py", purpose: "Keep the list of items.\nMore detail." }, { path: "bill.py", purpose: "Add up the total." }] });
  assert.strictEqual(P.tree(root, "shop"), [
    "shop/",
    "|-- store/",
    "|   |-- __init__.py",
    "|   `-- items.py      # Keep the list of items.",
    "|-- README.md",
    "|-- bill.py           # Add up the total.",
    "`-- main.py           # Start here. Run project...",
  ].join("\n"));
  assert.ok(fs.readFileSync(path.join(root, "projects", "shop", "README.md"), "utf8").includes("|-- store/"));
});
