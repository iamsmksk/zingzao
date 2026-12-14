const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");
const trail = require("../extension/trail");

const repo = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "pg-")); execFileSync("git", ["init", "-q"], { cwd: d }); trail.setup(d); return d; };
const setGate = (d, command) => { const c = trail.config(d); c.gates = [{ id: "t", name: "T", command }]; fs.writeFileSync(path.join(d, ".zing", "harness.json"), JSON.stringify(c)); };

test("push gate installs once, refuses a foreign hook and a non-repo", () => {
  const d = repo();
  assert.strictEqual(trail.pushGateState(d), "off");
  assert.strictEqual(trail.installPushGate(d), true);
  assert.strictEqual(trail.installPushGate(d), false);
  assert.strictEqual(trail.pushGateState(d), "on");
  const o = repo(); fs.writeFileSync(path.join(o, ".git", "hooks", "pre-push"), "#!/bin/sh\nexit 0\n");
  assert.throws(() => trail.installPushGate(o), /not ZingZao's/);
  assert.strictEqual(trail.pushGateState(o), "other");
  const n = fs.mkdtempSync(path.join(os.tmpdir(), "ng-"));
  assert.strictEqual(trail.pushGateState(n), "no-git");
  assert.throws(() => trail.installPushGate(n), /not a git repository/);
});

test("prePush logs every gate and fails when one fails", async () => {
  const d = repo();
  setGate(d, "node -e \"process.exit(0)\"");
  let r = await trail.prePush(d, "t"); assert.ok(r.ok);
  setGate(d, "node -e \"process.exit(3)\"");
  r = await trail.prePush(d, "t"); assert.ok(!r.ok);
  assert.strictEqual(trail.list(d, { kind: "gate", limit: 10 }).length, 2);
});

test("the real git hook blocks a push when a gate fails, and ZING_SKIP_PUSHGATE bypasses it", () => {
  const remote = fs.mkdtempSync(path.join(os.tmpdir(), "rm-")); execFileSync("git", ["init", "-q", "--bare"], { cwd: remote });
  const d = repo(); trail.installPushGate(d); setGate(d, "node -e \"process.exit(1)\"");
  const g = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: d, encoding: "utf8", env: { ...process.env, NODE_TEST_CONTEXT: "" } });
  execFileSync("git", ["remote", "add", "origin", remote], { cwd: d });
  g("add", "-A"); g("commit", "-q", "-m", "x");
  const blocked = g("push", "origin", "HEAD:main");
  assert.notStrictEqual(blocked.status, 0); assert.match(blocked.stderr + blocked.stdout, /Push blocked|FAIL/);
  const skipped = spawnSync("git", ["push", "origin", "HEAD:main"], { cwd: d, encoding: "utf8", env: { ...process.env, ZING_SKIP_PUSHGATE: "1" } });
  assert.strictEqual(skipped.status, 0, skipped.stderr);
  setGate(d, "node -e \"process.exit(0)\""); g("add", "-A"); g("commit", "-q", "-m", "y");
  assert.strictEqual(g("push", "origin", "HEAD:other").status, 0);
});
