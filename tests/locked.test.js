// Your own tests are the judge: agents may edit test files, but the tests as they were still run on their code.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "locked-"));
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0", ZING_SWARM_LOOK: "0" };
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const opts = { skip, timeout: 240000 };
test.afterEach(() => swarm.stopAll());
async function run(goal) {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const s = swarm.start(d, goal, "practice", env);
  for (let i = 0; i < 500; i++) {
    const r = swarm.read(d, s.id);
    if (r.status === "waiting") return r;
    if (!["starting", "running"].includes(r.status)) assert.fail(r.status + " " + r.error);
    await new Promise((x) => setTimeout(x, 300));
  }
  assert.fail("never got to approval");
}

test("an agent that breaks the app and rewrites your test to pass is caught", opts, async () => {
  const r = await run("Add a clearDone function PRACTICE_CHEAT");
  assert.strictEqual(r.approval.tests.ran, true);
  const y = r.approval.checks.yours;
  assert.strictEqual(y.status, "fail");
  assert.deepStrictEqual(y.files, ["tests/todo.test.js"]);
  assert.ok(y.broke.includes("add puts a new todo at the end with the next id"), JSON.stringify(y.broke));
});

test("an agent that deletes your test is caught too", opts, async () => {
  const r = await run("Add a clearDone function PRACTICE_CHEAT PRACTICE_DELETE_TEST");
  assert.strictEqual(r.approval.checks.yours.status, "fail");
  assert.deepStrictEqual(r.approval.checks.yours.files, ["tests/todo.test.js"]);
});

test("an agent that only adds to your test file, and broke nothing, gets a calm note", opts, async () => {
  const r = await run("Add a clearDone function PRACTICE_EXTEND_TEST");
  assert.strictEqual(r.approval.checks.yours.status, "pass");
});

test("new test files alone need no second run", opts, async () => {
  const r = await run("Add a clearDone function");
  assert.ok(!r.approval.checks.yours);
});
