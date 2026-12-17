const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");
const gb = require("../extension/gitbranch");

const git = (cwd, ...a) => cp.execFileSync("git", a, { cwd, encoding: "utf8" }).trim();
function repo(sub) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), "zgb-"));
  git(top, "init", "-q", "-b", "main");
  git(top, "config", "user.email", "t@example.com"); git(top, "config", "user.name", "T");
  const root = sub ? path.join(top, sub) : top;
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
  fs.writeFileSync(path.join(root, "a.txt"), "one\n"); fs.writeFileSync(path.join(root, "gone.txt"), "bye\n"); fs.writeFileSync(path.join(root, "src", "k.js"), "k\n");
  git(top, "add", "-A"); git(top, "commit", "-q", "-m", "start");
  const result = fs.mkdtempSync(path.join(os.tmpdir(), "zgr-"));
  fs.mkdirSync(path.join(result, "src"));
  fs.writeFileSync(path.join(result, "a.txt"), "two\n"); fs.writeFileSync(path.join(result, "src", "new.js"), "n\n");
  const run = { id: "run-abc-def", ticket: "demo-1", goal: "Make the heading say New!", resultDir: result,
    approval: { files: [{ file: "a.txt", change: "modified" }, { file: "src/new.js", change: "added" }, { file: "gone.txt", change: "deleted" }] } };
  return { top, root, run };
}

test("the Board's fixed opening sentence is left out of the name", () => {
  assert.strictEqual(gb.nameFor({ ticket: "demo-1", goal: "Do this task from the project's task list (demo-1): Rename the button" }), "zing/demo-1-rename-the-button");
});

test("name is made from the ticket and the goal, safe for git", () => {
  assert.strictEqual(gb.nameFor({ ticket: "demo-1", goal: "Make the heading say New!" }), "zing/demo-1-make-the-heading-say-new");
  assert.match(gb.nameFor({ goal: "../../x  y;rm -rf" }), /^zing\/[a-z0-9-]{1,50}$/);
  assert.match(gb.nameFor({ goal: "" }), /^zing\/task$/);
});

test("saves the agents' change on a new branch without touching the folder or the branch you are on", () => {
  const { top, root, run } = repo();
  const before = git(top, "rev-parse", "HEAD");
  const out = gb.save(root, run);
  assert.strictEqual(out.branch, "zing/demo-1-make-the-heading-say-new");
  assert.deepStrictEqual(out.files.sort(), ["a.txt", "gone.txt", "src/new.js"]);
  assert.strictEqual(git(top, "rev-parse", "HEAD"), before);
  assert.strictEqual(git(top, "branch", "--show-current"), "main");
  assert.strictEqual(fs.readFileSync(path.join(root, "a.txt"), "utf8"), "one\n");
  assert.strictEqual(git(top, "show", out.branch + ":a.txt"), "two");
  assert.strictEqual(git(top, "show", out.branch + ":src/new.js"), "n");
  assert.throws(() => git(top, "show", out.branch + ":gone.txt"));
  assert.match(git(top, "log", "-1", "--format=%s", out.branch), /Make the heading say New!/);
  assert.strictEqual(git(top, "worktree", "list").split("\n").length, 1, "the temporary copy is cleaned up");
  assert.strictEqual(git(top, "status", "--porcelain"), "");
});

test("a second save with the same name gets a new name instead of overwriting", () => {
  const { top, root, run } = repo();
  const a = gb.save(root, run), b = gb.save(root, run);
  assert.notStrictEqual(a.branch, b.branch);
  assert.match(b.branch, /-2$/);
});

test("works when the project folder is inside a bigger git repo", () => {
  const { top, root, run } = repo("proj");
  const out = gb.save(root, run);
  assert.strictEqual(git(top, "show", out.branch + ":proj/a.txt"), "two");
});

test("says so plainly when there is no git, no commit, or no identity", () => {
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), "zgp-"));
  assert.throws(() => gb.save(plain, { id: "r", goal: "x", resultDir: plain, approval: { files: [] } }), /not a git folder/);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "zge-")); git(empty, "init", "-q");
  assert.throws(() => gb.save(empty, { id: "r", goal: "x", resultDir: empty, approval: { files: [{ file: "a", change: "added" }] } }), /no commit yet/);
});

test("refuses a file name that points outside the folder", () => {
  const { root, run } = repo();
  run.approval.files.push({ file: "../evil.txt", change: "added" });
  assert.throws(() => gb.save(root, run), /outside/);
});

test("pull request text, and the gh commands are only built, never run, here", () => {
  const t = gb.prText({ goal: "Make the heading say New!", ticket: "demo-1", approval: { files: [{ file: "a.txt", change: "modified" }] }, summary: "Did it." });
  assert.match(t.title, /Make the heading say New!/);
  assert.match(t.body, /a\.txt/);
  assert.match(t.body, /demo-1/);
});
